"""
pip3d.py - can PIP Mini get back up after a fall?  A 3-D MuJoCo check with all 16 servos.

    pip install mujoco numpy
    python pip3d.py              # checks the model, runs the falls and the get-ups, writes getup_report.md
    python pip3d.py --search     # CMA-ES search for a face-down get-up (about 6 min on 3 cores)

The model (pip3d.xml) comes from the Blender model through make_pip3d.py: every part's mass
and place, the rig's 16 joints with their real axes, and convex-hull collision shapes for
the shells.  This script first checks it against the Blender numbers (pip3d_ref.json).

Servos: each joint is one 9 g servo with its position loop (PD on the target angle) inside a
DC-motor envelope, |tau| <= stall * (1 - |omega| / omega_no_load) while driving and full stall
torque while braking, plus the gear train's reflected inertia (armature), as in pip_sim.py.
Self-collision: the legs, the arms, the head and the chest collide with each other, and the neck
has a hard stop where its links meet the chest.  The scripts keep every target inside the
clearance limits measured on the Blender model (feasible()), and the get-ups found here are
replayed on the Blender model (replay_getup.py), which checks every part against every other part.
"""
import json
import math
import os
import sys
import numpy as np
import mujoco

HERE = os.path.dirname(os.path.abspath(__file__))
XML = os.path.join(HERE, "pip3d.xml")
G = 9.81
KGCM = G / 100.0
SERVO_MODELS = {                       # stall torque (kg.cm), speed (s per 60 deg, no load)
    "SG90": dict(stall=1.8, speed=0.10),
    "SG90 clone": dict(stall=1.3, speed=0.12),
    "MG90S": dict(stall=2.2, speed=0.08),
    "2xSG90": dict(stall=3.6, speed=0.10),      # what-if: twice an SG90's torque at the same speed
}
KP, KD = 2.0, 0.02                     # N.m/rad, N.m.s/rad: full torque about 5 deg off target
TRAVEL = {"hip_yaw": (-25, 25), "hip_roll": (-20, 20), "hip_pitch": (-100, 80), "knee": (-130, 50),
          "ankle": (-70, 110), "arm": (-30, 150), "neck_pitch": (-40, 140), "head_pitch": (-50, 130),
          "head_yaw": (-80, 80), "jaw": (0, 25)}
# clearance limits measured on the Blender model (blender/check_clearance.py and replay_getup.py)
HEAD_TUCK_MAX, NECK_MAX, HEADP_MAX = 150.0, 110.0, 65.0
NECK_MIN = -15.0                       # further back, the neck links reach the chest
HIP_MIN, HIP_MAX = -95.0, 70.0         # at +75 the knee horns reach the chest

MODEL = mujoco.MjModel.from_xml_path(XML)
JOINTS = [MODEL.joint(i).name for i in range(MODEL.njnt) if MODEL.jnt_type[i] == mujoco.mjtJoint.mjJNT_HINGE]
STAND_Z = 0.0943                       # torso origin (hip-yaw axis height) when standing


def feasible(t):
    """clip a target pose (deg, full names) to the servo travel and the measured clearance limits"""
    t = dict(t)
    n, h = min(max(t["neck_pitch"], NECK_MIN), NECK_MAX), min(t["head_pitch"], HEADP_MAX)
    if n + h > HEAD_TUCK_MAX:
        k = HEAD_TUCK_MAX / (n + h)
        n, h = n * k, h * k
    t["neck_pitch"], t["head_pitch"] = n, h
    for s in ("L", "R"):
        hp, kn = f"hip_pitch.{s}", f"knee.{s}"
        t[hp] = min(max(t[hp], HIP_MIN), HIP_MAX)
        if t[hp] < -70.0:
            t[kn] = max(t[kn], -40.0)
        elif t[hp] < -40.0:
            t[kn] = max(t[kn], -70.0)
    for j in JOINTS:
        lo, hi = TRAVEL[j.split(".")[0]]
        t[j] = min(max(t[j], lo), hi)
    return t


def full(pose):
    """{'hip_pitch': a} -> both sides; missing joints are 0"""
    out = {j: 0.0 for j in JOINTS}
    for k, v in pose.items():
        if k in out:
            out[k] = v
        else:
            for s in ("L", "R"):
                if f"{k}.{s}" in out:
                    out[f"{k}.{s}"] = v
    return out


def quat_mul(a, b):
    w1, x1, y1, z1 = a
    w2, x2, y2, z2 = b
    return np.array([w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2, w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2,
                     w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2, w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2])


def axis_quat(axis, deg):
    a = math.radians(deg) / 2
    v = np.array(axis, dtype=float) / np.linalg.norm(axis)
    return np.array([math.cos(a), *(math.sin(a) * v)])


class Sim:
    def __init__(self, servo="SG90", friction=1.0, dt=0.0005):
        self.m = mujoco.MjModel.from_xml_path(XML)
        self.m.opt.timestep = dt
        self.m.geom_friction[:, 0] *= friction
        self.d = mujoco.MjData(self.m)
        # servo: a model name for every joint, or "<default>+<model>@<joint>,<joint>" to give some
        # joints (by name without .L/.R) another model, e.g. "SG90+2xSG90@hip_pitch,neck_pitch"
        base, _, extra = servo.partition("+")
        per = {j: base for j in JOINTS}
        if extra:
            model, _, js = extra.partition("@")
            for j in JOINTS:
                if j.split(".")[0] in js.split(","):
                    per[j] = model
        self.stall = np.array([SERVO_MODELS[per[j]]["stall"] * KGCM for j in JOINTS])
        self.w0 = np.array([math.radians(60) / SERVO_MODELS[per[j]]["speed"] for j in JOINTS])
        self.qadr = np.array([self.m.joint(j).qposadr[0] for j in JOINTS])
        self.vadr = np.array([self.m.joint(j).dofadr[0] for j in JOINTS])
        self.act = np.array([self.m.actuator(j).id for j in JOINTS])
        self.torso = self.m.body("torso").id
        self.feet = [self.m.geom(f"ankle_{s}").id for s in ("L", "R")]
        self.foot_bodies = [self.m.body(f"ankle.{s}").id for s in ("L", "R")]
        self.t = 0.0
        self.peak = np.zeros(len(JOINTS))          # peak |torque| / stall per joint

    # -------------------------------------------------------------- state
    def place(self, pose, quat=(1, 0, 0, 0), xy=(0.0, 0.0)):
        """put PIP in a pose and attitude, resting just above the floor"""
        d = self.d
        mujoco.mj_resetData(self.m, d)
        p = full(pose)
        for a, j in zip(self.qadr, JOINTS):
            d.qpos[a] = math.radians(p[j])
        d.qpos[0:3] = (xy[0], xy[1], 1.0)
        d.qpos[3:7] = np.array(quat) / np.linalg.norm(quat)
        mujoco.mj_kinematics(self.m, d)
        d.qpos[2] -= self.lowest() - 0.0005
        mujoco.mj_forward(self.m, d)
        self.t = 0.0
        self.peak[:] = 0.0

    def lowest(self):
        m, d = self.m, self.d
        z = 1e9
        for g in range(m.ngeom):
            if m.geom_type[g] != mujoco.mjtGeom.mjGEOM_MESH:
                continue
            did = m.geom_dataid[g]
            v = m.mesh_vert[m.mesh_vertadr[did]:m.mesh_vertadr[did] + m.mesh_vertnum[did]]
            z = min(z, float((v @ d.geom_xmat[g].reshape(3, 3).T + d.geom_xpos[g])[:, 2].min()))
        return z

    def R(self):
        return self.d.xmat[self.torso].reshape(3, 3)

    def up(self):
        """how upright the torso is: its own up axis . world up (1 = standing, -1 = on its head)"""
        return float(self.R()[2, 2])

    def lying(self):
        """'standing', 'kneeling', 'face down', 'on its back', 'on its left side', 'on its right side'"""
        R = self.R()
        if R[2, 2] > 0.7:
            return "standing" if self.com()[2] > 0.13 else "kneeling"
        fwd, left = -R[:, 1], R[:, 0]          # robot forward = -y, robot left = +x
        cands = {"face down": -fwd[2], "on its back": fwd[2], "on its left side": -left[2],
                 "on its right side": left[2], "on its head": -R[2, 2]}
        return max(cands, key=cands.get)

    def com(self):
        return self.d.subtree_com[self.torso].copy()

    def feet_down(self):
        """both soles flat on the floor"""
        flat = all(self.d.xmat[b][8] > 0.95 for b in self.foot_bodies)   # (mesh geoms have their own frames)
        return flat and self.lowest_of(self.feet) < 0.002

    def lowest_of(self, geoms):
        m, d = self.m, self.d
        z = 1e9
        for g in geoms:
            did = m.geom_dataid[g]
            v = m.mesh_vert[m.mesh_vertadr[did]:m.mesh_vertadr[did] + m.mesh_vertnum[did]]
            z = min(z, float((v @ d.geom_xmat[g].reshape(3, 3).T + d.geom_xpos[g])[:, 2].min()))
        return z

    def angles(self):
        return {j: math.degrees(self.d.qpos[a]) for j, a in zip(JOINTS, self.qadr)}

    # -------------------------------------------------------------- control
    def step(self, target):
        """one physics step; target = array of joint angles (rad) in JOINTS order"""
        d = self.d
        q, w = d.qpos[self.qadr], d.qvel[self.vadr]
        tau = KP * (target - q) - KD * w
        lim = np.where(tau * w > 0, self.stall * np.maximum(0.0, 1.0 - np.abs(w) / self.w0), self.stall)
        tau = np.clip(tau, -lim, lim)
        d.ctrl[self.act] = tau
        self.peak = np.maximum(self.peak, np.abs(tau) / self.stall)
        mujoco.mj_step(self.m, d)
        self.t += self.m.opt.timestep

    def target(self, pose):
        p = feasible(full(pose))
        return np.radians([p[j] for j in JOINTS])

    def hold(self, pose, secs):
        tg = self.target(pose)
        for _ in range(int(round(secs / self.m.opt.timestep))):
            self.step(tg)

    def pitch(self):
        """forward pitch of the torso (deg), all the way round: 0 standing, 90 face down, -90 on its back"""
        R = self.R()
        return math.degrees(math.atan2(-R[1, 2], R[2, 2]))

    def play(self, script, record=None, every=0.02, after=None):
        """script: list of (seconds, pose) or (seconds, pose, flat).  Each pose is reached by a
        straight line in joint space over its seconds, from the previous one (or from where the
        joints are now).  flat (0..1) blends each ankle toward the angle that keeps that sole
        parallel to the floor, from the IMU pitch and the hip and knee angles (sole pitch = torso
        pitch + hip + knee + ankle).  after(sim) is called every step and may return a dict of
        extra degrees to add."""
        dt = self.m.opt.timestep
        start = full({j: v for j, v in self.angles().items()})
        nxt = self.t if record is not None and not record else self.t + every
        ank = [(JOINTS.index(f"ankle.{s}"), self.qadr[JOINTS.index(f"hip_pitch.{s}")],
                self.qadr[JOINTS.index(f"knee.{s}")]) for s in ("L", "R")]
        lo, hi = TRAVEL["ankle"]
        for item in script:
            secs, pose = item[0], item[1]
            flat = item[2] if len(item) > 2 else 0.0
            p = feasible(full(pose))
            a, b = np.array([start[j] for j in JOINTS]), np.array([p[j] for j in JOINTS])
            n = max(1, int(round(secs / dt)))
            for i in range(n):
                tgt = a + (b - a) * min(1.0, (i + 1) / n)
                if flat > 0.0:
                    pt = self.pitch()
                    for ia, qh, qk in ank:
                        want = -(pt + math.degrees(self.d.qpos[qh] + self.d.qpos[qk]))
                        want = (want + 180.0) % 360.0 - 180.0
                        tgt[ia] = (1.0 - flat) * tgt[ia] + flat * min(max(want, lo), hi)
                if after is not None:
                    extra = after(self)
                    if extra:
                        tgt = tgt + np.array([extra.get(j, 0.0) for j in JOINTS])
                self.step(np.radians(tgt))
                if record is not None and self.t >= nxt - 1e-9:
                    record.append(self.frame())
                    nxt += every
            start = p

    def frame(self):
        d = self.d
        return dict(t=round(self.t, 4), pos=[round(float(v), 5) for v in d.qpos[0:3]],
                    quat=[round(float(v), 5) for v in d.qpos[3:7]],
                    q={j: round(math.degrees(d.qpos[a]), 2) for j, a in zip(JOINTS, self.qadr)})


# ------------------------------------------------------------------ falls
PUSHES = {"front": (0.0, -0.6), "back": (0.0, 0.6), "left": (0.6, 0.0), "right": (-0.6, 0.0),
          "front-left": (0.3, -0.55), "back-right": (-0.3, 0.55)}


_FALLEN = {}


def fallen(push, servo="SG90", friction=1.0, dt=0.0005, settle=2.5):
    """stand, then a shove (a sudden 0.6 m/s): PIP falls while its servos hold the standing pose,
    and lies still.  The fallen state is cached."""
    key = (str(push), servo, friction, dt, settle)
    s = Sim(servo=servo, friction=friction, dt=dt)
    if key not in _FALLEN:
        s.place({})
        s.hold({}, 0.3)
        vx, vy = PUSHES[push] if isinstance(push, str) else push
        s.d.qvel[0:3] = (vx, vy, 0.0)
        s.hold({}, settle)
        _FALLEN[key] = (s.d.qpos.copy(), s.d.qvel.copy())
    else:
        s.d.qpos[:], s.d.qvel[:] = _FALLEN[key]
        mujoco.mj_forward(s.m, s.d)
    s.t = 0.0
    s.peak[:] = 0.0
    return s


def tilt(sim):
    """torso lean (deg): forward (+ = toward the face) and left (+ = toward its left)"""
    R = sim.R()
    return (math.degrees(math.asin(max(-1.0, min(1.0, -R[1, 2])))),
            math.degrees(math.asin(max(-1.0, min(1.0, R[0, 2])))))


# ------------------------------------------------------------------ get-up scripts
# a script = K key poses (symmetric legs and arms for the front and back get-ups), each reached
# in its own time, then the standing pose with a lean feedback from the IMU (hip and ankle
# pitch follow the forward lean, hip roll the sideways lean)
KEY = [("hip_pitch", -95, 70), ("knee", -130, 50), ("ankle", -70, 110), ("arm", -30, 150),
       ("neck_pitch", -15, 110), ("head_pitch", -50, 65), ("hip_roll", -20, 20), ("secs", 0.12, 1.0),
       ("flat", 0.0, 1.0)]
FINAL = [("stand_secs", 0.3, 1.5), ("k_hip", -1.5, 1.5), ("k_ankle", -1.5, 1.5), ("k_roll", -1.0, 1.0),
         ("stand_flat", 0.0, 1.0)]
NKEY = 5
# the side roll: two asymmetric key poses, then the front get-up once PIP is face down
SIDE_KEY = [("hip_pitch.L", -95, 70), ("hip_pitch.R", -95, 70), ("knee.L", -130, 50), ("knee.R", -130, 50),
            ("hip_roll.L", -20, 20), ("hip_roll.R", -20, 20), ("arm.L", -30, 150), ("arm.R", -30, 150),
            ("neck_pitch", -15, 110), ("head_yaw", -80, 80), ("secs", 0.12, 1.0)]
NSIDE = 2
HOLD = 1.5


def unit(x, lo, hi):
    return lo + (hi - lo) * min(1.0, max(0.0, x))


def decode(x, kind="sym"):
    """normalised vector (0..1) -> (script, final settings)"""
    keys, n = (KEY, NKEY) if kind == "sym" else (SIDE_KEY, NSIDE)
    script, i = [], 0
    for _ in range(n):
        pose = {}
        for name, lo, hi in keys:
            pose[name] = unit(x[i], lo, hi)
            i += 1
        secs = pose.pop("secs")
        flat = pose.pop("flat", 0.0)
        item = (round(float(secs), 3), {k: round(float(v), 1) for k, v in pose.items()})
        script.append(item + (round(float(flat), 2),) if kind == "sym" else item)
    fin = {}
    if kind == "sym":
        for name, lo, hi in FINAL:
            fin[name] = round(float(unit(x[i], lo, hi)), 3)
            i += 1
    return script, fin


def size(kind):
    return len(KEY) * NKEY + len(FINAL) if kind == "sym" else len(SIDE_KEY) * NSIDE


def lean_feedback(fin):
    def fb(sim):
        f, l = tilt(sim)
        return {"hip_pitch.L": fin["k_hip"] * f, "hip_pitch.R": fin["k_hip"] * f,
                "ankle.L": fin["k_ankle"] * f, "ankle.R": fin["k_ankle"] * f,
                "hip_roll.L": fin["k_roll"] * l, "hip_roll.R": -fin["k_roll"] * l}
    return fb


def run_getup(sim, script, fin, record=None):
    """play a get-up script, then stand with lean feedback and hold.  Returns the best progress
    on the way (uprightness plus height of the centre of mass), for the search."""
    best = [-9.0]
    n = [0]

    def watch(s, fb=None):
        n[0] += 1
        if n[0] % 20 == 0:
            best[0] = max(best[0], s.up() + 3.0 * (s.com()[2] - 0.053))
        return fb(s) if fb else None
    sim.play(script, record=record, after=watch)
    fb = lean_feedback(fin)
    f = fin.get("stand_flat", 0.0)
    sim.play([(fin["stand_secs"], {}, f), (HOLD, {}, f)], record=record, after=lambda s: watch(s, fb))
    return best[0]


def score(sim):
    """0 = standing upright on both feet at full height; larger = worse"""
    c = 1.0 - sim.up()
    c += 4.0 * max(0.0, 0.150 - sim.com()[2])
    c += 0.0 if sim.feet_down() else 0.3
    return c


def stood(sim):
    return sim.up() > 0.95 and sim.feet_down() and sim.com()[2] > 0.15


# ------------------------------------------------------------------ search
# each candidate is tried on three falls: the plain shove, an angled shove on a slippery floor,
# and the plain shove on a grippy floor; its cost mixes the worst and the mean
VARIANTS = {"front": [("front", 1.0), ("front-left", 0.7), ("front", 1.3)],
            "back": [("back", 1.0), ("back-right", 0.7), ("back", 1.3)]}
SEARCH_DT = 0.002


def evaluate(kind, x, dt=SEARCH_DT, servo="SG90", variants=None):
    script, fin = decode(x)
    costs = []
    for push, fr in variants or VARIANTS[kind]:
        sim = fallen(push, servo=servo, friction=fr, dt=dt)
        prog = run_getup(sim, script, fin)
        costs.append(score(sim) - 0.25 * prog)
    out = np.clip(np.asarray(x), -0.5, 1.5)
    edge = float(np.sum(np.maximum(0.0, out - 1.0) + np.maximum(0.0, -out)))
    return 0.5 * max(costs) + 0.5 * float(np.mean(costs)) + 0.2 * edge


ROLL_VARIANTS = {"back_roll": [("back", 1.0), ("back-right", 0.7), ("back", 1.3)],
                 "side_roll": [("left", 1.0), ("left", 0.7), ((0.5, -0.3), 1.3)]}
ROLL_RELAX = 0.8


def roll_over(sim, script, record=None):
    """play an asymmetric roll script, then relax to the rest pose.  Returns how far toward face
    down it got on the way (+1 = face down, 0 = on a side, -1 = on its back)."""
    best, n = [-1.0], [0]

    def watch(s):
        n[0] += 1
        if n[0] % 20 == 0:
            best[0] = max(best[0], float(s.R()[2, 1]))
    sim.play(script, record=record, after=watch)
    sim.play([(0.3, {}), (ROLL_RELAX, {})], record=record, after=watch)
    return best[0]


def evaluate_roll(kind, x, dt=SEARCH_DT, servo="SG90", variants=None):
    """cost of a roll toward face down: 0 = lying face down, 2 = on its back"""
    script, _ = decode(x, "side")
    costs = []
    for push, fr in variants or ROLL_VARIANTS[kind]:
        sim = fallen(push, servo=servo, friction=fr, dt=dt)
        way = roll_over(sim, script)
        costs.append(1.0 - float(sim.R()[2, 1]) + 0.5 * (1.0 - way))   # torso +y (its back) up = face down
    out = np.clip(np.asarray(x), -0.5, 1.5)
    edge = float(np.sum(np.maximum(0.0, out - 1.0) + np.maximum(0.0, -out)))
    return 0.5 * max(costs) + 0.5 * float(np.mean(costs)) + 0.2 * edge


def _eval(args):
    if args[0].endswith("roll"):
        return evaluate_roll(*args)
    return evaluate(*args)


def cmaes(kind, gens=120, lam=16, seed=1, workers=3, x0=None, sigma=0.3, log=print, extra=(), dump=None):
    """plain CMA-ES (Hansen's purecma recipe) over the normalised box 0..1"""
    from multiprocessing import Pool
    n = size("side" if kind.endswith("roll") else "sym")
    rng = np.random.default_rng(seed)
    xmean = np.full(n, 0.5) if x0 is None else np.array(x0, dtype=float)
    mu = lam // 2
    w = np.log(mu + 0.5) - np.log(np.arange(1, mu + 1))
    w /= w.sum()
    mueff = 1.0 / np.sum(w ** 2)
    cc = (4 + mueff / n) / (n + 4 + 2 * mueff / n)
    cs = (mueff + 2) / (n + mueff + 5)
    c1 = 2 / ((n + 1.3) ** 2 + mueff)
    cmu = min(1 - c1, 2 * (mueff - 2 + 1 / mueff) / ((n + 2) ** 2 + mueff))
    damps = 1 + 2 * max(0.0, math.sqrt((mueff - 1) / (n + 1)) - 1) + cs
    chin = math.sqrt(n) * (1 - 1 / (4 * n) + 1 / (21 * n * n))
    pc, ps, B, D = np.zeros(n), np.zeros(n), np.eye(n), np.ones(n)
    C, isc = np.eye(n), np.eye(n)
    best = (1e9, None)
    with Pool(workers) as pool:
        for g in range(gens):
            zz = rng.standard_normal((lam, n))
            xs = xmean + sigma * (zz @ np.diag(D) @ B.T)
            f = np.array(pool.map(_eval, [(kind, list(x)) + tuple(extra) for x in xs]))
            idx = np.argsort(f)
            if f[idx[0]] < best[0]:
                best = (float(f[idx[0]]), xs[idx[0]].copy())
            xold = xmean
            xmean = w @ xs[idx[:mu]]
            yw = (xmean - xold) / sigma
            ps = (1 - cs) * ps + math.sqrt(cs * (2 - cs) * mueff) * (isc @ yw)
            hs = np.linalg.norm(ps) / math.sqrt(1 - (1 - cs) ** (2 * (g + 1))) / chin < 1.4 + 2 / (n + 1)
            pc = (1 - cc) * pc + hs * math.sqrt(cc * (2 - cc) * mueff) * yw
            art = (xs[idx[:mu]] - xold) / sigma
            C = ((1 - c1 - cmu) * C + c1 * (np.outer(pc, pc) + (1 - hs) * cc * (2 - cc) * C)
                 + cmu * art.T @ np.diag(w) @ art)
            sigma *= math.exp((cs / damps) * (np.linalg.norm(ps) / chin - 1))
            C = np.triu(C) + np.triu(C, 1).T
            d2, B = np.linalg.eigh(C)
            D = np.sqrt(np.maximum(d2, 1e-12))
            isc = B @ np.diag(1 / D) @ B.T
            if g % 5 == 0 or g == gens - 1:
                log(f"  {kind} gen {g:3d}: best {best[0]:.3f}, this gen {f[idx[0]]:.3f}, sigma {sigma:.3f}")
                if dump:
                    dump(best)
    return best


# ------------------------------------------------------------------ analyses for the report
def model_check():
    """compare the MuJoCo model with the Blender numbers in pip3d_ref.json"""
    with open(os.path.join(HERE, "pip3d_ref.json")) as f:
        ref = json.load(f)
    m = MODEL
    d = mujoco.MjData(m)
    mujoco.mj_forward(m, d)
    tb = m.body("torso").id
    out = dict(mass=m.body_subtreemass[tb] * 1000, mass_ref=ref["mass_g"],
               com=d.subtree_com[tb] * 1000, com_ref=np.array(ref["com_mm"]),       # standing, at rest
               hulls=len(ref["hulls"]), worst=0.0)
    J = ref["joint_mm"]
    local = {b: np.array(ref["rest_com_mm"][b]) - np.array(J[b]) for b in ref["rest_com_mm"]}
    for P in ref["poses"].values():
        mujoco.mj_resetData(m, d)
        d.qpos[2], d.qpos[3] = J["torso"][2] / 1000.0, 1.0
        for j, a in P["angles"].items():
            d.qpos[m.joint(j).qposadr[0]] = math.radians(a)
        mujoco.mj_kinematics(m, d)
        for b, c in P["com_mm"].items():
            bid = m.body(b).id
            w = d.xpos[bid] * 1000 + d.xmat[bid].reshape(3, 3) @ local[b]
            out["worst"] = max(out["worst"], float(np.linalg.norm(w - np.array(c))))
    out["poses"] = len(ref["poses"])
    return out


def floor_parts(sim):
    """which parts of PIP touch the floor"""
    mujoco.mj_forward(sim.m, sim.d)
    names = set()
    for c in sim.d.contact[:sim.d.ncon]:
        g1, g2 = sim.m.geom(c.geom1).name, sim.m.geom(c.geom2).name
        if "floor" not in (g1, g2):
            continue
        n = g2 if g1 == "floor" else g1
        n = {"torso_pack": "battery door", "torso_chest": "chest", "torso_nose": "nose",
             "torso_us_cans": "chest front", "torso_pelvis": "pelvis", "head_yaw": "head",
             "head_pitch": "head", "jaw": "jaw", "neck_pitch": "neck"}.get(n, n)
        if n.startswith(("hip_pitch", "knee", "hip_roll", "hip_yaw")):
            n = "legs"
        elif n.startswith("ankle"):
            n = "feet"
        elif n.startswith("arm"):
            n = "arms"
        names.add(n)
    return sorted(names)


def falls():
    out = []
    for push in ("front", "front-left", "left", "back-right", "back", "right"):
        s = fallen(push)
        out.append(dict(push=push, lands=s.lying(), touching=floor_parts(s), com=s.com()[2] * 1000))
    return out


def roll_landscape(pose=None, step=5):
    """centre-of-mass height (mm) of PIP frozen in a pose and resting on the floor, for every
    angle of roll about its long axis (0 = on its back, 90 = on its left side, 180 = face down,
    270 = on its right side); at each roll angle it settles to its lowest pitch"""
    s = Sim()
    s.place(pose or {})
    m, d = s.m, s.d
    mujoco.mj_forward(m, d)
    Rt, pt = d.xmat[s.torso].reshape(3, 3), d.xpos[s.torso]
    V = []
    for g in range(m.ngeom):
        if m.geom_type[g] != mujoco.mjtGeom.mjGEOM_MESH:
            continue
        did = m.geom_dataid[g]
        v = m.mesh_vert[m.mesh_vertadr[did]:m.mesh_vertadr[did] + m.mesh_vertnum[did]]
        V.append((v @ d.geom_xmat[g].reshape(3, 3).T + d.geom_xpos[g] - pt) @ Rt)
    V = np.vstack(V)
    c = (d.subtree_com[s.torso] - pt) @ Rt

    def rot(axis, a):
        q = axis_quat(axis, a)
        mq = np.zeros(9)
        mujoco.mju_quat2Mat(mq, q)
        return mq.reshape(3, 3)
    lie = rot((1, 0, 0), -90)                        # standing -> on its back
    angles = np.arange(0, 361, step)
    h = []
    for phi in angles:
        Rr = lie @ rot((0, 0, 1), phi)
        best = 1e9
        for th in range(-60, 61, 3):
            Rw = rot((1, 0, 0), th) @ Rr
            best = min(best, (Rw @ c)[2] - (V @ Rw.T)[:, 2].min())
        h.append(best * 1000)
    return angles, np.array(h)


def upper_body_budget(servo="SG90"):
    """the hip-pitch servos lifting everything above them: torque to hold it level vs stall"""
    s = Sim(servo=servo)
    m, d = s.m, s.d
    legs = {m.body(n).id for n in ("hip_pitch.L", "knee.L", "ankle.L", "hip_pitch.R", "knee.R", "ankle.R")}
    rows = []
    for label, pose in (("head up", {}), ("chin tucked 90° + 60°", {"neck_pitch": 90, "head_pitch": 60})):
        s.place(pose)
        mujoco.mj_forward(m, d)
        M, C = 0.0, np.zeros(3)
        for b in range(1, m.nbody):
            if b not in legs:
                M += m.body_mass[b]
                C += m.body_mass[b] * d.xipos[b]
        C /= M
        v = C - d.xanchor[m.joint("hip_pitch.L").id]
        lever = math.hypot(v[1], v[2])
        need = M * G * lever
        have = s.stall[JOINTS.index("hip_pitch.L")] * 2
        rows.append(dict(label=label, mass=M * 1000, lever=lever * 1000, need=need, have=have,
                         max_lean=math.degrees(math.asin(min(1.0, have / need)))))
    return rows


def mirror(pose):
    """the same move for the other side: swap left and right, turn the head the other way"""
    out = {}
    for k, v in pose.items():
        if k.endswith(".L"):
            out[k[:-2] + ".R"] = v
        elif k.endswith(".R"):
            out[k[:-2] + ".L"] = v
        elif k == "head_yaw":
            out[k] = -v
        else:
            out[k] = v
    return out


def foot_offset(sim):
    """centre of mass ahead of the middle of the soles (mm, along the robot's forward direction)"""
    sole = np.array([0.0, 0.0071, -0.0189])          # sole centre from the ankle axis, foot frame
    R = sim.R()
    f = -R[:, 1]
    f[2] = 0.0
    f /= np.linalg.norm(f)
    sc = np.mean([sim.d.xpos[b] + sim.d.xmat[b].reshape(3, 3) @ sole for b in sim.foot_bodies], axis=0)
    return float((sim.com() - sc) @ f) * 1000


def crouch_map(leans=(0, 20, 35, 50), knees=(-20, -40, -60, -80)):
    """for a torso lean and knee bend, find the hip angle that puts the centre of mass over the
    soles (ankles keep the soles flat), hold that crouch, then try to stand up from it"""
    out = {}
    for lean in leans:
        for k in knees:
            s = Sim()

            def err(h):
                s.place({"hip_pitch": h, "knee": k, "ankle": -(lean + h + k)}, quat=axis_quat((1, 0, 0), lean))
                return foot_offset(s)
            lo, hi = HIP_MIN, HIP_MAX
            elo, ehi = err(lo), err(hi)
            if elo * ehi > 0:
                out[(lean, k)] = "no crouch"
                continue
            for _ in range(28):
                mid = (lo + hi) / 2
                e = err(mid)
                if e * elo > 0:
                    lo, elo = mid, e
                else:
                    hi = mid
            h = (lo + hi) / 2
            pose = {"hip_pitch": h, "knee": k, "ankle": -(lean + h + k)}
            if any(abs(feasible(full(pose))[j] - full(pose)[j]) > 0.5 for j in JOINTS):
                out[(lean, k)] = "parts collide"
                continue
            s.place(pose, quat=axis_quat((1, 0, 0), lean))
            s.hold(pose, 0.5)
            if not (s.feet_down() and s.up() > 0.5):
                out[(lean, k)] = "falls"
                continue
            s.play([(1.0, {}), (1.5, {})])
            out[(lean, k)] = "stands up" if stood(s) else "holds, falls standing up"
    return out


def one_move_sweep(push):
    """every combination of a simple one-move roll (upper leg swing, both arms, head turn, nod,
    hip roll of each leg): where does PIP end up?"""
    import itertools
    from collections import Counter
    out = Counter()
    for hp, arm, hy, neck, rl, rr in itertools.product((-95, -60, 0, 40, 70), (-30, 60, 150), (-80, 0, 80),
                                                       (0, 60, 110), (-20, 20), (-20, 20)):
        s = fallen(push, dt=0.001)
        pose = {"hip_pitch.R": hp, "knee.R": -40 if hp < -70 else 0, "arm.R": arm, "arm.L": arm,
                "head_yaw": hy, "neck_pitch": neck, "hip_roll.L": rl, "hip_roll.R": rr}
        s.play([(0.4, pose), (0.6, pose), (0.3, {}), (0.8, {})])
        out[s.lying()] += 1
    return out


def lateral_reach():
    """how far sideways PIP can move its centre of mass by itself (mm, at rest it is 0.4 mm right)"""
    s = Sim()
    best = 0.0
    for hy in (-80, 80):
        for rl in (-20, 20):
            for hp in (-95, 0, 70):
                for arm in (-30, 150):
                    pose = {"head_yaw": hy, "hip_roll.L": rl, "hip_roll.R": -rl, "hip_pitch.L": hp,
                            "arm.L": arm, "neck_pitch": 110}
                    s.place(pose)
                    mujoco.mj_forward(s.m, s.d)
                    c = (s.com() - s.d.xpos[s.torso]) @ s.R()
                    best = max(best, abs(c[0]) * 1000)
    return best


HEAD_PROP = [(0.6, {"hip_pitch": -95, "knee": -40, "ankle": 45, "neck_pitch": 110, "head_pitch": 40}, 0.0),
             (1.5, {"hip_pitch": -95, "knee": -40, "neck_pitch": 110, "head_pitch": 40, "arm": 150}, 1.0),
             (2.0, {"hip_pitch": -40, "knee": -40, "neck_pitch": 110, "head_pitch": 40, "arm": 150}, 1.0)]


def head_prop(servo="SG90"):
    """from face down: legs folded, soles flat, chin tucked to the limit, body propped on the head.
    Returns the least lean from upright reached with both soles flat on the floor."""
    s = fallen("front", servo=servo)
    best = [180.0]

    def watch(x):
        if x.feet_down():
            best[0] = min(best[0], lean_deg(x.up()))
    s.play(HEAD_PROP, after=watch)
    return best[0]


def run_back_kick(push, friction=1.0, record=None, secs=None):
    """from its back: one fast kick of the right leg with the chin tucked (secs: how long the kick takes)"""
    with open(os.path.join(HERE, "getup_scripts.json")) as f:
        sc = [tuple(k) for k in json.load(f)["back_kick"]["script"]]
    if secs is not None:
        sc[0] = (secs, sc[0][1])
    s = fallen(push, friction=friction)
    start = s.lying()
    if record is not None:
        record.append(s.frame())
    s.play(sc, record=record)
    return start, s


def run_side_roll(push, friction=1.0, record=None, servo="SG90"):
    with open(os.path.join(HERE, "getup_scripts.json")) as f:
        sc = json.load(f)["side_roll"]["script"]
    s = fallen(push, friction=friction, servo=servo)
    start = s.lying()
    if record is not None:
        record.append(s.frame())
    if start == "on its right side":
        sc = [(t, mirror(p)) for t, p in sc]
    s.play([tuple(k) for k in sc], record=record)
    return start, s


def run_face_down(push, friction=1.0, record=None, which="face_down"):
    with open(os.path.join(HERE, "getup_scripts.json")) as f:
        g = json.load(f)[which]
    s = fallen(push, friction=friction, servo=g.get("servo", "SG90"))
    if record is not None:
        record.append(s.frame())
    best = [-2.0, 0.0]

    def watch(x):
        if x.up() > best[0]:
            best[0], best[1] = x.up(), x.com()[2]
    script = [tuple(k) for k in g["script"]]
    s.play(script, record=record, after=watch)
    fb = lean_feedback(g["final"])
    f = g["final"].get("stand_flat", 0.0)
    s.play([(g["final"]["stand_secs"], {}, f), (HOLD, {}, f)], record=record,
           after=lambda x: (watch(x), fb(x))[1])
    return s, best


def lean_deg(up):
    return math.degrees(math.acos(max(-1.0, min(1.0, up))))


def report(runs=None):
    L = []
    w = L.append
    mc = model_check()
    w("# PIP Mini get-up check (MuJoCo, full 3-D model)\n")
    w("Generated by `sim/pip3d.py` from `sim/pip3d.xml`, the 3-D model that `sim/make_pip3d.py` exports from "
      "the Blender model; see `sim/README.md` for the method.\n")
    # ---- 1
    w("## 1. The model\n")
    w(f"- **Bodies and joints:** the torso and one body per servo: 17 bodies and 16 joints, at the rig's own "
      f"joint positions and axes.")
    w(f"- **Mass:** {mc['mass']:.1f} g (Blender model: {mc['mass_ref']:.1f} g).  Centre of mass "
      f"({mc['com'][0]:.1f}, {mc['com'][1]:.1f}, {mc['com'][2]:.1f}) mm; Blender: "
      f"({mc['com_ref'][0]:.1f}, {mc['com_ref'][1]:.1f}, {mc['com_ref'][2]:.1f}) mm.")
    w(f"- **Joints:** posed in {mc['poses']} test poses that move all 16 joints, every body's centre of "
      f"mass lands within {mc['worst']:.3f} mm of the Blender model's, so every joint turns the same way.")
    w(f"- **Shapes:** {mc['hulls']} convex hulls of the printed shells and servos touch the floor.  The legs, "
      f"arms, head and chest also collide with each other, and the neck stops at -18° where its links "
      f"meet the chest.")
    w("- **Servos:** every joint is a 9 g SG90 (1.8 kg·cm stall, 0.10 s per 60°), with its position loop "
      "and its torque falling with speed, as in `pip_sim.py`.  Floor friction 0.9 for the TPU soles, "
      "0.8 for the mitten pads and 0.5 for printed PLA; the falls and get-ups are also tried at 0.7×, 1.3× "
      "and 0.5× that.\n")
    # ---- 2
    w("## 2. How PIP falls\n")
    w("A sudden 0.6 m/s shove while PIP stands still, holding its standing pose:\n")
    w("| shove toward | lands | touching the floor | centre of mass |")
    w("|---|---|---|---|")
    for r in falls():
        w(f"| {r['push'].replace('-', ' and ')} | {r['lands']} | {', '.join(r['touching'])} | {r['com']:.0f} mm up |")
    w("\nOn its back only the flat battery door touches the floor, so PIP lies on it like a tray and its "
      "head and legs wave in the air.  Face down it rests on its face, its hips and its feet: the head "
      "sticks out 35 mm further forward than the chest.\n")
    # ---- 3
    ang, h = roll_landscape()
    hv = dict(zip(ang.tolist(), h.tolist()))
    side_l = min(hv[a] for a in range(40, 95, 5))
    side_r = min(hv[a] for a in range(265, 325, 5))
    ridge_l = max(hv[a] for a in range(95, 180, 5))
    ridge_r = max(hv[a] for a in range(185, 270, 5))
    bump = max(hv[a] for a in range(5, 45, 5))
    w("## 3. Rolling over\n")
    w("PIP frozen in its standing pose and laid on the floor at every angle of roll about its long axis "
      "(it settles to its lowest tilt at each angle).  The table gives the height of its centre of mass; "
      "rolling from one place to another means lifting it over every height on the way.\n")
    w("| roll | 0° on its back | 30° | 60° | 90° left side | 115° | 140° | 165° | 180° face down |")
    w("|---|---|---|---|---|---|---|---|---|")
    w("| centre of mass | " + " | ".join(f"{hv[a]:.0f} mm" for a in (0, 30, 60, 90, 115, 140, 165, 180)) + " |")
    w(f"\n- **Back to side:** only {bump - hv[0]:.0f} mm uphill, then down to {side_l:.0f} mm, the lowest "
      f"place there is.  Lying on a side, PIP settles part-way toward its back.")
    w(f"- **Side to face down:** {ridge_l - side_l:.0f} mm uphill (to {ridge_l:.0f} mm).  The big head is "
      f"what PIP has to roll over.")
    w(f"- The right side is the same: {side_r:.0f} mm in the valley, {ridge_r:.0f} mm on the ridge.\n")
    # ---- 4
    w("## 4. Getting up\n")
    w("### From its back: a kick rolls it onto a side\n")
    rows = []
    for push in ("back", "back-right"):
        for fr in (1.0, 0.7, 1.3, 0.5):
            start, s = run_back_kick(push, fr)
            rows.append((push, fr, start, s.lying()))
    ok = sum(1 for r in rows if "side" in r[3])
    w("One kick, 0.4 s: swing the right leg up to 70° with the knee straight and the chin tucked, hold "
      f"it for 0.6 s, then relax.  It worked on **{ok} of {len(rows)}** falls:\n")
    w("| fall | floor grip | lying | after the kick |")
    w("|---|---|---|---|")
    for push, fr, start, end in rows:
        w(f"| shove {push.replace('-', ' and ')} | {fr:.1f}× | {start} | {end} |")
    _, slow = run_back_kick("back", secs=2.0)
    reach = lateral_reach()
    w(f"\nIt is the swing that throws PIP over the edge of the battery door, not where the leg ends up: "
      f"the same move made slowly, over 2 s, leaves it {slow.lying()}.  Leaning alone (head turned, hips "
      f"rolled, an arm and a leg out to one side) moves its centre of mass only {reach:.0f} mm sideways.  "
      f"It cannot sit up either: that needs the hip servos to lift the whole body (below).\n")
    w("### From a side: rolls onto its back, never onto its front\n")
    rows = []
    for push, fr in (("left", 1.0), ("left", 0.7), ("left", 1.3), ("right", 1.0), ("right", 0.7), ("right", 1.3)):
        start, s = run_side_roll(push, fr)
        rows.append((push, fr, start, s.lying()))
    ok = sum(1 for r in rows if r[3] == "on its back")
    w("One move, half a second: kick the upper leg back, swing the upper arm back and turn the head "
      f"up and away; then relax.  It worked on **{ok} of {len(rows)}** falls:\n")
    w("| fall | floor grip | lying | after the move |")
    w("|---|---|---|---|")
    for push, fr, start, end in rows:
        w(f"| shove {push} | {fr:.1f}× | {start} | {end} |")
    sw = one_move_sweep("left")
    n = sum(sw.values())
    w(f"\nThe roll that would help, from a side onto its face, is uphill all the way to the head "
      f"(section 3).  Of {n} simple one-move tries from its left side (every combination of upper-leg "
      f"swing, arm swing, head turn, nod and hip roll), {sw.get('face down', 0)} ended face down: "
      + ", ".join(f"{v} {k}" for k, v in sw.most_common()) + ".\n")
    w("### From face down: up onto its knees, not its feet\n")
    rows = []
    for push, fr in (("front", 1.0), ("front-left", 0.7), ("front", 1.3), ("front", 0.5)):
        s, best = run_face_down(push, fr)
        rows.append((push, fr, s.lying(), s.up(), s.com()[2]))
    w("The best move from several CMA-ES searches (five key poses, then a standing phase with tilt "
      "feedback; each candidate tried on three falls): fold the legs, tuck the chin, push up onto the "
      "head and knees, then rock back.\n")
    w("| fall | floor grip | ends | body lean from upright | centre of mass |")
    w("|---|---|---|---|---|")
    for push, fr, end, up, cz in rows:
        w(f"| shove {push.replace('-', ' and ')} | {fr:.1f}× | {end} | {lean_deg(up):.0f}° | {cz * 1000:.0f} mm up (161 standing) |")
    w("\nIt ends kneeling on its thigh pods with its head on the floor in front, leaning about 33° "
      "from upright: its feet are behind it, not under it.  No search found a way from there, or "
      "from any other pose, onto its feet.  Two numbers explain why.\n")
    w("**The hip servos can barely hold the body up, let alone swing it.**  Everything above the hip "
      "joints weighs 606 g:\n")
    w("| head | centre of mass from the hip axis | torque to hold it level | two SG90s give | they can hold it up to |")
    w("|---|---|---|---|---|")
    for r in upper_body_budget():
        w(f"| {r['label']} | {r['lever']:.0f} mm | {r['need'] / KGCM:.1f} kg·cm | {r['have'] / KGCM:.1f} kg·cm | "
          f"{r['max_lean']:.0f}° from upright |")
    w("\n**Its legs are short for its height.**  For a lean and a knee bend, the hip angle that puts "
      "the centre of mass over the soles (soles flat), then a try at standing up from there:\n")
    cm = crouch_map()
    knees = sorted({k for _, k in cm}, reverse=True)
    w("| body lean | " + " | ".join(f"knee {k}°" for k in knees) + " |")
    w("|---|" + "---|" * len(knees))
    for lean in sorted({a for a, _ in cm}):
        w(f"| {lean}° | " + " | ".join(cm[(lean, k)] for k in knees) + " |")
    prop = head_prop()
    w(f"\nSo PIP can rise only from a crouch with its body near upright.  Propped on its head with its "
      f"legs folded and its soles flat, then pushing its hips up, it gets to {prop:.0f}° from upright "
      f"with the chin tucked to its limit (150°, where the face meets the chest).  Nothing carries it "
      f"on from there: its centre of mass is still ahead of its feet, so as soon as the head lifts it "
      f"tips forward again, and the hips are too weak to swing the body upright faster than it tips.\n")
    w("### Where each fall leaves it\n")
    w("- **Onto its back or a side:** it can kick from its back onto a side and roll from a side onto "
      "its back, but it cannot reach its front, so it cannot even kneel.")
    w("- **Onto its front:** it gets onto its knees and head (on three of the four floors), then stops.")
    w("- **Back on its feet:** not from any of the falls tried.\n")
    w("### What-if: stronger servos\n")
    s, best = run_face_down("front", which="face_down_strong")
    prop2 = head_prop("SG90+2xSG90@hip_pitch,neck_pitch,head_pitch")
    w(f"Hip, neck and head servos twice as strong (3.6 kg·cm, a hypothetical servo): the head prop "
      f"reaches {prop2:.0f}° from upright, and the best move from a shorter CMA-ES search ended "
      f"{s.lying()}.  More torque alone is not a quick fix, though these tests do not prove it "
      f"impossible.\n")
    # ---- 5
    w("## 5. Clearance\n")
    w("`replay_getup.py` replays the three moves above on the Blender model every 20 ms and tests every "
      "printed part and servo against every part of the other joints, triangle by triangle.\n")
    cl = os.path.join(HERE, "getup_clearance.json")
    if os.path.exists(cl) and runs is not None:
        with open(cl) as f:
            c = json.load(f)
        w("| move | parts that touch | deepest press of the physics shapes |")
        w("|---|---|---|")
        for name, hits in c.items():
            deep, _ = self_contact(runs[name])
            w(f"| {name} | {touches(hits)} | {deep:.1f} mm |")
        w("\nNo part passes through another.  Where parts touch, they are parts that also collide in the "
          "physics model, so they meet and push against each other as a stop: the head bent back onto "
          "the chest as it lands, the knees and the jaw against the chest as PIP rocks back.  The physics "
          "shapes are a little simpler than the parts (at most 120 points each), so they press up to the "
          "depth in the last column into each other, and the real parts can touch a moment early.  The "
          "neck links' stop against the chest (-18°) is a joint limit, because their shapes overlap the "
          "chest at every angle.\n")
    else:
        w("Run `replay_getup.py` (Blender) to replay these moves on the 3D model and check them.\n")
    return "\n".join(L)


PART_WORDS = {"bill_tray": "head", "jaw": "jaw", "chest": "chest", "chest_vents": "chest",
              "neck_link": "neck links", "knee_servo": "knee servo", "knee_servo_horn": "knee servo",
              "shin_plate": "shins", "us_can": "ultrasonic sensor", "us_mesh": "ultrasonic sensor"}


def touches(hits):
    """replay_getup.py's touching part pairs, in words, merged left/right, with their times"""
    import re
    if not hits:
        return "none"
    merged = {}
    for k, (t0, t1, _) in hits.items():
        words = []
        for part in k.split(" x "):
            base = re.sub(r"_(L|R|\d)(?=_|$)", "", part)
            words.append(PART_WORDS.get(base, base.replace("_", " ")))
        if words[0] == "chest":
            words.reverse()
        key = f"{words[0]} on the {words[1]}"
        a, b = merged.get(key, (t0, t1))
        merged[key] = (min(a, t0), max(b, t1))
    return "; ".join(f"{k} ({a:.2f}–{b:.2f} s)" for k, (a, b) in sorted(merged.items(), key=lambda kv: kv[1]))


def self_contact(run):
    """the deepest that PIP's own collision shapes press into each other over a recorded move (mm),
    and which bodies those are"""
    s = Sim()
    deep, pairs = 0.0, set()
    for fr in run["frames"]:
        s.d.qpos[0:3] = fr["pos"]
        s.d.qpos[3:7] = fr["quat"]
        for a, j in zip(s.qadr, JOINTS):
            s.d.qpos[a] = math.radians(fr["q"][j])
        mujoco.mj_forward(s.m, s.d)
        for c in s.d.contact[:s.d.ncon]:
            b1, b2 = s.m.geom_bodyid[c.geom1], s.m.geom_bodyid[c.geom2]
            if 0 in (b1, b2):
                continue                                   # the floor
            deep = max(deep, -c.dist * 1000)
            pairs.add(" and ".join(sorted((s.m.body(b1).name, s.m.body(b2).name))))
    return deep, pairs


def frames():
    """recorded moves for replay_getup.py"""
    out = {}
    rec = []
    run_back_kick("back", record=rec)
    out["back kick"] = {"title": "From its back: a kick rolls it onto a side (0.4 s kick)",
                        "keys": [0.0, 0.2, 0.4, 0.7, 2.1], "frames": rec}
    rec = []
    run_side_roll("left", record=rec)
    out["side roll"] = {"title": "From its side: rolls onto its back (0.5 s move)",
                        "keys": [0.0, 0.25, 0.5, 0.8, 1.5], "frames": rec}
    rec = []
    run_face_down("front", record=rec)
    out["face down"] = {"title": "From face down: up onto its knees and head, not its feet",
                        "keys": [0.0, 0.6, 1.2, 1.9, 2.6, 4.5], "frames": rec}
    return out


def main():
    if "--search" in sys.argv:
        best = cmaes("front", gens=150, seed=1, workers=3)
        script, fin = decode(best[1])
        with open(os.path.join(HERE, "getup_search.json"), "w") as f:
            json.dump({"cost": best[0], "script": script, "final": fin}, f, indent=1)
        print("best face-down get-up written to getup_search.json (cost", round(best[0], 3), ")")
        return
    runs = frames()
    with open(os.path.join(HERE, "getup_frames.json"), "w") as f:
        json.dump(runs, f)
    text = report(runs)
    with open(os.path.join(HERE, "getup_report.md"), "w") as f:
        f.write(text + "\n")
    print(text)


if __name__ == "__main__":
    main()
