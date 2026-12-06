"""
pip_sim.py - physics sanity check for PIP Mini in MuJoCo (planar, side-view model).

    pip install mujoco numpy
    python pip_sim.py            # prints the report and writes sim_report.md next to this file
    python pip_sim.py --search   # CMA-ES search for a scripted forward roll (about 10 min, 3 cores)

What it answers:
  1. mass and centre of mass, from the Blender model (pip_masses.json)
  2. holding: torque each leg servo needs standing and crouched, vs. a 9 g servo's stall torque
  3. walking: the torque on one foot, and on the hip-roll servo
  4. hopping: the best hop from a crouch with the real servo torque-speed limits
  5. aerial flip: what it would need
  6. forward roll (the ground somersault): the energy barrier of going over the head for the
     shapes the real model allows, and the best scripted attempt

Model: geometry and masses come from pip_masses.json, which `blender/build_pip.py --masses`
writes from the 3D model (every part's mass and position; printed parts from their volume).
Both legs are merged into one (twice the mass, twice the torque) because a hop or a roll is
symmetric.  The neck and the head are separate bodies (neck-pitch and head-pitch servos), so the
head can tuck.  Joint motors follow a linear DC-motor envelope:
|tau| <= stall * (1 - |omega| / omega_no_load) while driving, full stall torque while braking.
The gear train's reflected motor inertia is added as joint armature.  Self-collision is not
simulated; instead every joint target is clipped to the clearance limits measured on the
Blender model and to the servo's 180 degree travel (see feasible()).
All numbers are millimetres / grams in the tables and SI units inside MuJoCo.
"""
import json
import math
import os
import numpy as np
import mujoco

HERE = os.path.dirname(os.path.abspath(__file__))
G = 9.81
KGCM = G / 100.0                         # 1 kg.cm in N.m

# 9 g micro servos: stall torque (kg.cm) and speed (s per 60 deg, no load)
SERVO_MODELS = {
    "SG90": dict(stall=1.8, speed=0.10, extra_g=0.0, note="TowerPro SG90 datasheet, 4.8 V"),
    "SG90 clone": dict(stall=1.3, speed=0.12, extra_g=0.0, note="a typical unbranded 9 g servo"),
    "MG90S": dict(stall=2.2, speed=0.08, extra_g=4.4, note="metal gears, 6 V, 13.4 g"),
}
ARMATURE = 1.5e-4                        # kg.m^2 reflected motor inertia per servo (rotor ~5e-9 x ~180^2)
SAFE = 0.5                               # hold below about half the stall torque for long life

# ------------------------------------------------------------ geometry (pip_masses.json, mm)
# Blender frame: robot faces -y.  Here x = forward = -y_blender.  Origin of the torso body
# = the hip-pitch axis.
with open(os.path.join(HERE, "pip_masses.json")) as _f:
    DATA = json.load(_f)
_J = DATA["joints"]


def _yz(name):
    return (_J[name][1], _J[name][2])


HIP, KNEE, ANKLE = _yz("hip_pitch.L"), _yz("knee.L"), _yz("ankle.L")
NECK, HEADP = _yz("neck_pitch"), _yz("head_pitch")
ROLL_X = _J["hip_roll.L"][0]             # hip-roll axis, mm left of the centre line
FOOT_X = (DATA["shapes"]["foot"]["x"][0] + DATA["shapes"]["foot"]["x"][1]) / 2
SOLE_Y, SOLE_HALF_L, SOLE_HALF_W, SOLE_H = DATA["foot"]["y"], DATA["foot"]["half_length"], \
    DATA["foot"]["half_width"], 9.0
SHAPES = DATA["shapes"]
BODY_GROUPS = {"torso": ("torso", "hip", "arm"), "neck": ("neck",), "head": ("head",),
               "thigh": ("thigh",), "shin": ("shin",), "foot": ("foot",)}


def fwd(p, ref=HIP):
    """Blender (y, z) -> (x forward, z) relative to ref, metres"""
    return ((-(p[0]) + ref[0]) / 1000.0, (p[1] - ref[1]) / 1000.0)


def items(group):
    return [i for i in DATA["items"] if i["group"] in BODY_GROUPS[group]]


def lump(group, ref, extra_g=0.0):
    """mass (kg), centre (x, z in m, relative to ref) and inertia about the centre (kg.m^2) of a
    body.  extra_g is added to each leg servo (the heavier metal-gear option)."""
    pts = []
    for it in items(group):
        g = it["g"] + (extra_g if it["kind"] == "servo" and group in ("torso", "thigh", "shin")
                       and it["name"].startswith(("hip", "knee", "ankle")) else 0.0)
        x, z = fwd((it["y"], it["z"]), ref)
        pts.append((g / 1000.0, x, z, it["dy"] / 1000.0, it["dz"] / 1000.0))
    m = sum(p[0] for p in pts)
    xc = sum(p[0] * p[1] for p in pts) / m
    zc = sum(p[0] * p[2] for p in pts) / m
    iyy = sum(w * ((x - xc) ** 2 + (z - zc) ** 2 + (dy * dy + dz * dz) / 12) for w, x, z, dy, dz in pts)
    return m, xc, zc, iyy


def box_geom(name, shape, ref, z_range=None, y_range=None):
    s = SHAPES[shape]
    y0, y1 = y_range or s["y"]
    z0, z1 = z_range or s["z"]
    x, z = fwd(((y0 + y1) / 2, (z0 + z1) / 2), ref)
    hw = (s["x"][1] - s["x"][0]) / 2000.0
    return (f'<geom name="{name}" type="box" size="{(y1 - y0) / 2000:.4f} {hw:.4f} {(z1 - z0) / 2000:.4f}" '
            f'pos="{x:.4f} 0 {z:.4f}"/>')


def leg_ik(dx=0.0, dz=0.0, torso_pitch=0.0):
    """same as Robot.leg_ik in build_pip.py, in the forward frame: (dx, dz) = ankle move (mm)
    relative to the hip (+dx forward, +dz up); returns hip, knee, ankle (deg), foot kept flat"""
    H = np.array(fwd(HIP)) * 1000
    K = np.array(fwd(KNEE)) * 1000
    A = np.array(fwd(ANKLE)) * 1000
    t0, s0 = K - H, A - K
    l1, l2 = np.linalg.norm(t0), np.linalg.norm(s0)
    tgt = (A - H) + np.array([dx, dz])
    d = max(min(np.linalg.norm(tgt), l1 + l2 - 1e-3), abs(l1 - l2) + 1e-3)
    beta = math.acos(max(-1.0, min(1.0, (d * d - l1 * l1 - l2 * l2) / (2 * l1 * l2))))

    # angle of a vector measured like a +y hinge turns it: from +x toward -z
    def ang(v):
        return math.atan2(-v[1], v[0])

    def rot(v, a):
        c, s = math.cos(a), math.sin(a)
        return np.array([v[0] * c + v[1] * s, -v[0] * s + v[1] * c])
    knee = -beta - (ang(s0) - ang(t0))            # same branch as the rest pose (knee behind the hip)
    th = ang(tgt) - ang(t0 + rot(s0, knee))
    return dict(hip=math.degrees(th) - torso_pitch, knee=math.degrees(knee),
                ankle=-(math.degrees(th) + math.degrees(knee)))


# each servo turns 180 deg; the horn is fitted so that these windows (deg from the rest pose)
# are reachable
TRAVEL = dict(hip=(-100.0, 80.0), knee=(-130.0, 50.0), ankle=(-70.0, 110.0), neck=(-40.0, 140.0),
              headp=(-50.0, 130.0))


def build_model(extra_g=0.0):
    m_t, xt, zt, it = lump("torso", HIP, extra_g)
    m_n, xn, zn, i_n = lump("neck", NECK)
    m_h, xh, zh, ih = lump("head", HEADP)
    m_th, xth, zth, ith = lump("thigh", HIP, extra_g)
    m_sh, xsh, zsh, ish = lump("shin", KNEE, extra_g)
    m_f, xf, zf, i_f = lump("foot", ANKLE)
    kx, kz = fwd(KNEE)
    ax, az = fwd(ANKLE, KNEE)
    nx, nz = fwd(NECK)
    hx, hz = fwd(HEADP, NECK)
    sole_x = (-(SOLE_Y) + ANKLE[0]) / 1000.0            # sole centre ahead of the ankle
    tr = TRAVEL
    xml = f"""
<mujoco model="pip_mini_planar">
  <compiler angle="degree" inertiafromgeom="false"/>
  <option timestep="0.0005" gravity="0 0 -9.81" integrator="implicitfast"/>
  <default>
    <joint damping="0.003" armature="{2 * ARMATURE}"/>
    <geom friction="0.9 0.01 0.001" solref="0.004 1" condim="3" contype="2" conaffinity="1"/>
  </default>
  <worldbody>
    <geom name="floor" type="plane" size="5 1 0.1" contype="1" conaffinity="2"/>
    <body name="torso" pos="0 0 {HIP[1] / 1000:.4f}">
      <joint name="rootx" type="slide" axis="1 0 0" damping="0" armature="0"/>
      <joint name="rootz" type="slide" axis="0 0 1" damping="0" armature="0"/>
      <joint name="rooty" type="hinge" axis="0 1 0" damping="0" armature="0"/>
      <inertial pos="{xt:.4f} 0 {zt:.4f}" mass="{m_t:.4f}" diaginertia="{it:.6f} {it:.6f} {it * 0.6:.6f}"/>
      {box_geom("chest", "chest", HIP)}
      {box_geom("nose", "nose", HIP)}
      {box_geom("pack", "pack", HIP)}
      {box_geom("hip_servos", "hip", HIP)}
      <body name="neck" pos="{nx:.4f} 0 {nz:.4f}">
        <joint name="neck" type="hinge" axis="0 1 0" range="{tr['neck'][0]} {tr['neck'][1]}" armature="{ARMATURE}"/>
        <inertial pos="{xn:.4f} 0 {zn:.4f}" mass="{m_n:.4f}" diaginertia="{i_n:.7f} {i_n:.7f} {i_n * 0.6:.7f}"/>
        <geom name="neck" type="capsule" fromto="0 0 0 {hx:.4f} 0 {hz:.4f}" size="0.011"/>
        <body name="head" pos="{hx:.4f} 0 {hz:.4f}">
          <joint name="headp" type="hinge" axis="0 1 0" range="{tr['headp'][0]} {tr['headp'][1]}"
                 armature="{ARMATURE}"/>
          <inertial pos="{xh:.4f} 0 {zh:.4f}" mass="{m_h:.4f}" diaginertia="{ih:.7f} {ih:.7f} {ih * 0.6:.7f}"/>
          {box_geom("head", "head", HEADP, y_range=(SHAPES["head"]["y"][0] + 1.4, SHAPES["head"]["y"][1]))}
        </body>
      </body>
      <body name="thigh">
        <joint name="hip" type="hinge" axis="0 1 0" range="{tr['hip'][0]} {tr['hip'][1]}"/>
        <inertial pos="{xth:.4f} 0 {zth:.4f}" mass="{m_th:.4f}" diaginertia="{ith:.7f} {ith:.7f} {ith * 0.6:.7f}"/>
        <geom name="thigh" type="capsule" fromto="0 0 0 {kx:.4f} 0 {kz:.4f}" size="0.016"/>
        <body name="shin" pos="{kx:.4f} 0 {kz:.4f}">
          <joint name="knee" type="hinge" axis="0 1 0" range="{tr['knee'][0]} {tr['knee'][1]}"/>
          <inertial pos="{xsh:.4f} 0 {zsh:.4f}" mass="{m_sh:.4f}" diaginertia="{ish:.7f} {ish:.7f} {ish * 0.6:.7f}"/>
          <geom name="shin" type="capsule" fromto="0 0 0 {ax:.4f} 0 {az:.4f}" size="0.011"/>
          <body name="foot" pos="{ax:.4f} 0 {az:.4f}">
            <joint name="ankle" type="hinge" axis="0 1 0" range="{tr['ankle'][0]} {tr['ankle'][1]}"/>
            <inertial pos="{xf:.4f} 0 {zf:.4f}" mass="{m_f:.4f}" diaginertia="{i_f:.7f} {i_f:.7f} {i_f * 0.6:.7f}"/>
            <geom name="foot" type="box" size="{SOLE_HALF_L / 1000:.4f} {SOLE_HALF_W / 1000:.4f} {SOLE_H / 2000:.4f}"
                  pos="{sole_x:.4f} 0 {(SOLE_H / 2 - ANKLE[1]) / 1000:.4f}"/>
          </body>
        </body>
      </body>
    </body>
  </worldbody>
  <actuator>
    <motor name="hip" joint="hip"/>
    <motor name="knee" joint="knee"/>
    <motor name="ankle" joint="ankle"/>
    <motor name="neck" joint="neck"/>
    <motor name="headp" joint="headp"/>
  </actuator>
</mujoco>"""
    return mujoco.MjModel.from_xml_string(xml)


JOINTS = ("hip", "knee", "ankle", "neck", "headp")


class Sim:
    def __init__(self, servo="SG90"):
        sv = SERVO_MODELS[servo]
        self.servo = servo
        self.m = build_model(sv["extra_g"])
        self.d = mujoco.MjData(self.m)
        stall = sv["stall"] * KGCM
        w0 = math.radians(60) / sv["speed"]
        # legs: two servos per merged joint; neck and head: one servo each (always SG90 size)
        self.limits = {j: (2 * stall, w0) for j in ("hip", "knee", "ankle")}
        ns = SERVO_MODELS["SG90"]
        self.limits.update(neck=(ns["stall"] * KGCM, math.radians(60) / ns["speed"]),
                           headp=(ns["stall"] * KGCM, math.radians(60) / ns["speed"]))
        self.qadr = [self.m.joint(j).qposadr[0] for j in JOINTS]
        self.vadr = [self.m.joint(j).dofadr[0] for j in JOINTS]
        self.torso = self.m.body("torso").id
        self.foot = self.m.geom("foot").id

    def full(self, pose):
        p = dict(hip=0.0, knee=0.0, ankle=0.0, neck=0.0, headp=0.0)
        p.update(pose)
        return p

    def set_pose(self, pose, pitch=0.0):
        pose = self.full(pose)
        d = self.d
        mujoco.mj_resetData(self.m, d)
        for a, j in zip(self.qadr, JOINTS):
            d.qpos[a] = math.radians(pose[j])
        d.qpos[self.m.joint("rooty").qposadr[0]] = math.radians(pitch)
        mujoco.mj_forward(self.m, d)
        zmin = min(self.geom_bottom(g) for g in range(1, self.m.ngeom))
        d.qpos[self.m.joint("rootz").qposadr[0]] -= zmin - 0.0005
        mujoco.mj_forward(self.m, d)

    def geom_bottom(self, g):
        d, m = self.d, self.m
        p, R, s = d.geom_xpos[g], d.geom_xmat[g].reshape(3, 3), m.geom_size[g]
        t = m.geom_type[g]
        if t == mujoco.mjtGeom.mjGEOM_BOX:
            return min((p + R @ np.array([a * s[0], b * s[1], c * s[2]]))[2]
                       for a in (-1, 1) for b in (-1, 1) for c in (-1, 1))
        if t == mujoco.mjtGeom.mjGEOM_ELLIPSOID:
            return p[2] - math.sqrt(sum((R[2, i] * s[i]) ** 2 for i in range(3)))
        if t == mujoco.mjtGeom.mjGEOM_CAPSULE:
            return p[2] - abs(R[2, 2]) * s[1] - s[0]
        return p[2]

    def step(self, target, kp=4.0, kd=0.04):
        """one physics step with each servo's position loop: PD on the target angle, then the
        torque-speed envelope.  Hobby servos are stiff: they reach full torque a few degrees off."""
        d = self.d
        target = self.full(target)
        for i, (a, v) in enumerate(zip(self.qadr, self.vadr)):
            j = JOINTS[i]
            q, w = d.qpos[a], d.qvel[v]
            k_p, k_d = (kp, kd) if j in ("hip", "knee", "ankle") else (2.0, 0.03)
            tau = k_p * (math.radians(target[j]) - q) - k_d * w
            stall, w0 = self.limits[j]
            lim = stall * max(0.0, 1.0 - abs(w) / w0) if tau * w > 0 else stall
            d.ctrl[i] = max(-lim, min(lim, tau))
        mujoco.mj_step(self.m, d)

    def com(self):
        return self.d.subtree_com[self.torso].copy()

    def pitch(self):
        return math.degrees(self.d.qpos[self.m.joint("rooty").qposadr[0]])

    def foot_z(self):
        return self.geom_bottom(self.foot)

    def mass(self):
        return float(sum(self.m.body_mass))


def lerp(a, b, t):
    t = min(max(t, 0.0), 1.0)
    keys = set(a) | set(b)
    return {k: a.get(k, 0.0) + (b.get(k, 0.0) - a.get(k, 0.0)) * t for k in keys}


# ------------------------------------------------------------------ experiments
def hold(sim, pose, secs=2.0):
    sim.set_pose(pose)
    for _ in range(int(secs / sim.m.opt.timestep)):
        sim.step(pose)
    tau = [abs(sim.d.actuator_force[i]) / 2 for i in range(3)]      # per servo (two legs)
    return dict(zip(JOINTS[:3], tau)), sim.com()[2], abs(sim.pitch())


def hop(sim, crouch, push_ms, extend, kb=2.0, kp=25.0):
    """crouch -> full-effort extension along a straight joint-space path -> flight -> land.
    A simple balance term leans the hips against any torso tilt (kb deg of hip per deg of
    pitch), and the legs go back to a stable stance after the push or on take-off."""
    sim.set_pose(crouch)
    for _ in range(1600):
        sim.step(crouch)
    z0 = sim.com()[2]
    t, dt = 0.0, sim.m.opt.timestep
    apex, clear, airborne, t_air, flight = z0, 0.0, False, 0.0, 0.0
    stand = leg_ik(dz=8.0)
    t_push = push_ms / 1000.0
    while t < 1.2:
        if airborne:
            tgt = lerp(extend, stand, (t - t_air) / 0.08)
        elif t > t_push + 0.05:
            tgt = lerp(extend, stand, (t - t_push - 0.05) / 0.15)
        else:
            tgt = lerp(crouch, extend, t / t_push)
        tgt = dict(tgt)
        tgt["hip"] += kb * sim.pitch()
        sim.step(tgt, kp=kp, kd=0.12)
        t += dt
        fz = sim.foot_z()
        if not airborne and fz > 0.0015 and t > 0.02:
            airborne, t_air = True, t
        if airborne and flight == 0.0:                 # first flight only
            apex = max(apex, sim.com()[2])
            clear = max(clear, fz)
            if fz < 0.0006 and t - t_air > 0.01:
                flight = t - t_air
    return dict(rise=apex - z0, clearance=clear, flight=flight, pitch=sim.pitch())


def best_hop(sim):
    best = None
    for dz in (15.0, 25.0, 35.0):
        crouch = leg_ik(dz=dz)
        for push in (40, 60, 90, 130):
            for toe in (0.0, 15.0, 30.0):
                for kb in (1.0, 2.0, 4.0):
                    ext = leg_ik(dz=-8.0)
                    ext["ankle"] += toe
                    r = hop(sim, crouch, push, ext, kb=kb)
                    r.update(dz=dz, push=push, toe=toe, kb=kb)
                    if abs(r["pitch"]) < 20 and (best is None or r["clearance"] > best["clearance"]):
                        best = r
    return best


# ------------------------------------------------------------ forward roll (ground somersault)
# Clearance limits measured on the Blender model (triangle-overlap test, blender/check_clearance.py):
#   - the chin tuck (neck + head pitch) stops at 150 deg, where the eye ring / jaw reach the
#     ultrasonic cans (neck <= 110, head <= 65);
#   - the legs fold to hip -95 / knee -40 or hip -70 / knee -70; deeper folds put the ankle
#     servos or the feet into the chest.  The head does not limit the legs.
HEAD_TUCK_MAX, NECK_MAX, HEADP_MAX = 150.0, 110.0, 65.0
HIP_MIN = -95.0


def feasible(t):
    t = dict(t)
    n, h = min(t.get("neck", 0.0), NECK_MAX), min(t.get("headp", 0.0), HEADP_MAX)
    if n + h > HEAD_TUCK_MAX:
        k = HEAD_TUCK_MAX / (n + h)
        n, h = n * k, h * k
    t["neck"], t["headp"] = n, h
    t["hip"] = max(t.get("hip", 0.0), HIP_MIN)
    if t["hip"] < -70.0:
        t["knee"] = max(t.get("knee", 0.0), -40.0)
    elif t["hip"] < -40.0:
        t["knee"] = max(t.get("knee", 0.0), -70.0)
    for j, (lo, hi) in TRAVEL.items():                 # the servo's own 180 deg
        t[j] = min(max(t.get(j, 0.0), lo), hi)
    return t


# The roll is one continuous script of seven phases, switched by time and by how far the body
# has turned (IMU pitch).  Part A takes PIP over its head onto its back, part B back onto its feet.
ROLL_A = [
    ("s_dz", 10, 45), ("s_lean", 0, 60), ("s_ms", 150, 500),                     # set: crouch, lean, tuck chin
    ("d_dx", -25, 25), ("d_dz", -8, 25), ("d_lean", 20, 100), ("d_ms", 60, 300),  # dive: push off
    ("tuck_n", 30, 110), ("tuck_h", 20, 65),                                     # chin tuck while going over
    ("o_at", 40, 160), ("o_hip", -25, 80), ("o_knee", -110, 30), ("o_ankle", -60, 70),    # over the head
    ("f_at", 150, 240), ("f_n", -40, 45), ("f_h", -40, 50),                      # fall onto the back:
    ("f_hip", -100, 30), ("f_knee", -110, 0), ("f_ankle", -40, 70),              #   head up, legs in
]
ROLL_B = [
    ("b_wait", 0.0, 0.8),                                                        # lie still this long
    ("b1_ms", 80, 500), ("b1_hip", -100, 60), ("b1_knee", -120, 30), ("b1_ankle", -60, 70),
    ("b1_n", -40, 110), ("b1_h", -40, 65),                                       # curl
    ("b2_at", 290, 350), ("b2_hip", -100, 60), ("b2_knee", -120, 30), ("b2_ankle", -60, 70),
    ("b2_n", -40, 110), ("b2_h", -40, 65),                                       # rock up onto the feet
    ("b3_dz", 10, 45), ("b3_lean", -40, 40),                                     # stand
]


def roll(sim, p, secs=5.0, part="AB", trace=None):
    """run the scripted forward roll; returns how far the body turned and how it ended"""
    z = dict(hip=0.0, knee=0.0, ankle=0.0, neck=0.0, headp=0.0)
    chin = dict(neck=p["tuck_n"], headp=p["tuck_h"])
    S = dict(leg_ik(dz=p["s_dz"], torso_pitch=p["s_lean"]), **chin)
    D = dict(leg_ik(dx=p["d_dx"], dz=p["d_dz"], torso_pitch=p["d_lean"]), **chin)
    O = dict(hip=p["o_hip"], knee=p["o_knee"], ankle=p["o_ankle"], **chin)
    F = dict(hip=p["f_hip"], knee=p["f_knee"], ankle=p["f_ankle"], neck=p["f_n"], headp=p["f_h"])
    if "B" in part:
        B1 = dict(hip=p["b1_hip"], knee=p["b1_knee"], ankle=p["b1_ankle"], neck=p["b1_n"], headp=p["b1_h"])
        B2 = dict(hip=p["b2_hip"], knee=p["b2_knee"], ankle=p["b2_ankle"], neck=p["b2_n"], headp=p["b2_h"])
        UP = dict(leg_ik(dz=p["b3_dz"], torso_pitch=p["b3_lean"]), neck=0.0, headp=0.0)
    sim.set_pose(z)
    t, dt, total, peak, hit = 0.0, sim.m.opt.timestep, 0.0, 0.0, 0.0
    last = sim.pitch()
    phase, t0 = "set", 0.0
    feet_since = None
    while t < secs:
        if phase == "set":
            tgt = lerp(z, S, t / (p["s_ms"] / 1000.0))
            if t >= p["s_ms"] / 1000.0:
                phase, t0 = "dive", t
        elif phase == "dive":
            tgt = lerp(S, D, (t - t0) / (p["d_ms"] / 1000.0))
            if total > p["o_at"]:
                phase = "over"
        elif phase == "over":
            tgt = O
            if total > p["f_at"]:
                phase, t0 = "fall", t
        elif phase == "fall":
            tgt = F
            if "B" in part and t - t0 > p["b_wait"]:
                phase, t0 = "curl", t
        elif phase == "curl":
            tgt = lerp(F, B1, (t - t0) / (p["b1_ms"] / 1000.0))
            if t - t0 > p["b1_ms"] / 1000.0:
                phase, t0 = "rock", t
        elif phase == "rock":
            tgt = B2
            if total > p["b2_at"] or t - t0 > 0.8:
                phase = "up"
        else:
            tgt = UP
        sim.step(feasible(tgt), kp=10.0, kd=0.1)
        t += dt
        pch = sim.pitch()
        dp = pch - last
        dp -= 360 if dp > 180 else 0
        dp += 360 if dp < -180 else 0
        total += dp
        last = pch
        peak = max(peak, total)
        for i in range(sim.d.ncon):                    # biggest impact on anything but the feet
            c = sim.d.contact[i]
            if sim.foot not in (c.geom1, c.geom2):
                f6 = np.zeros(6)
                mujoco.mj_contactForce(sim.m, sim.d, i, f6)
                hit = max(hit, abs(f6[0]))
        on_feet = sim.foot_z() < 0.004 and abs(((total + 180) % 360) - 180) < 30
        feet_since = (feet_since if feet_since is not None else t) if on_feet else None
        if trace is not None and int(round(t / dt)) % 40 == 0:
            trace.append((round(t, 3), phase, round(total, 1), sim.d.qpos.copy()))
    upright = feet_since is not None and t - feet_since > 0.5 and 300 < total < 420
    return dict(rotation=total, peak=peak, upright=upright, hit=hit, phase=phase,
                x=sim.d.qpos[sim.m.joint("rootx").qposadr[0]])


def cost_a(r):
    """part A: get over the head and come to rest on the back (about 270 deg)"""
    return (270.0 - min(r["peak"], 270.0)) + 0.3 * abs(r["rotation"] - 270.0)


def cost_b(r):
    """whole roll: end upright on the feet after one full turn"""
    return abs(r["rotation"] - 360.0) + (0.0 if r["upright"] else 60.0)


def decode(x, spec):
    return {k: lo + (hi - lo) * min(max(v, 0.0), 1.0) for (k, lo, hi), v in zip(spec, x)}


_SIM, _CTX = None, {}


def _eval(args):
    global _SIM
    stage, x, fixed = args
    if _SIM is None:
        _SIM = Sim()
    x = np.asarray(x)
    out = np.sum(np.clip(-x, 0, None) ** 2 + np.clip(x - 1, 0, None) ** 2) * 400.0
    if stage == "A":
        r = roll(_SIM, decode(x, ROLL_A), secs=2.6, part="A")
        return cost_a(r) + out
    p = dict(fixed)
    p.update(decode(x, ROLL_B))
    return cost_b(roll(_SIM, p, secs=5.0, part="AB")) + out


def cmaes(stage, n, fixed=None, gens=60, lam=16, seed=1, workers=3, x0=None, sigma=0.3, log=print):
    """plain CMA-ES (Hansen's purecma recipe) over a box normalised to 0..1"""
    from multiprocessing import Pool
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
            f = np.array(pool.map(_eval, [(stage, list(x), fixed) for x in xs]))
            idx = np.argsort(f)
            if f[idx[0]] < best[0]:
                best = (f[idx[0]], xs[idx[0]].copy())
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
                log(f"  [{stage}] gen {g:3d}  best {best[0]:7.2f}  sigma {sigma:.3f}")
    return best


def search_roll(seeds=(1, 2), gens_a=60, gens_b=90, workers=3):
    """two-stage search: part A (over the head) first, then part B (back onto the feet)"""
    best_a = min((cmaes("A", len(ROLL_A), gens=gens_a, seed=s, workers=workers) for s in seeds),
                 key=lambda r: r[0])
    pa = decode(best_a[1], ROLL_A)
    print(f"part A cost {best_a[0]:.1f}: " + ", ".join(f'"{k}": {v:.1f}' for k, v in pa.items()), flush=True)
    best_b = min((cmaes("B", len(ROLL_B), fixed=pa, gens=gens_b, seed=s, workers=workers) for s in seeds),
                 key=lambda r: r[0])
    p = dict(pa)
    p.update(decode(best_b[1], ROLL_B))
    print(f"part B cost {best_b[0]:.1f}")
    print("best parameters: {" + ", ".join(f'"{k}": {v:.1f}' for k, v in p.items()) + "}", flush=True)
    return p


# ------------------------------------------------------------ the roll's energy barrier
def outline(sim):
    """sagittal outline of the robot (x, z points, metres) in its current pose"""
    m, d = sim.m, sim.d
    pts = []
    for g in range(1, m.ngeom):
        p, R, sz, t = d.geom_xpos[g], d.geom_xmat[g].reshape(3, 3), m.geom_size[g], m.geom_type[g]
        if t == mujoco.mjtGeom.mjGEOM_BOX:
            pts += [tuple((p + R @ np.array([a * sz[0], 0, c * sz[2]]))[[0, 2]]) for a in (-1, 1) for c in (-1, 1)]
        elif t == mujoco.mjtGeom.mjGEOM_ELLIPSOID:
            pts += [tuple((p + R @ np.array([sz[0] * math.cos(u), 0, sz[2] * math.sin(u)]))[[0, 2]])
                    for u in np.linspace(0, 2 * math.pi, 72, endpoint=False)]
        elif t == mujoco.mjtGeom.mjGEOM_CAPSULE:
            ax = R[:, 2] * sz[1]
            pts += [(e[0] + sz[0] * math.cos(u), e[2] + sz[0] * math.sin(u))
                    for e in (p - ax, p + ax) for u in np.linspace(0, 2 * math.pi, 24, endpoint=False)]
    return np.array(pts)


def barrier(pose):
    """centre-of-mass height above the floor (mm) when the robot, frozen in `pose`, rests on its
    outline at each body pitch 0..355 deg (pitch forward = positive).  Rolling a rigid body over
    means lifting the centre of mass over the highest point of this curve."""
    sim = Sim()
    sim.set_pose(feasible(pose) if pose else pose)
    P = outline(sim) - sim.com()[[0, 2]]
    out = {}
    for th in range(0, 360, 5):
        a = math.radians(th)
        out[th] = -(-P[:, 0] * math.sin(a) + P[:, 1] * math.cos(a)).min() * 1000.0
    return out


# ------------------------------------------------------------ hand-written roll attempt
def keyframe_roll(sim, keys, secs):
    """play (time, joint targets) keyframes with linear blends, clipped to the clearance limits"""
    sim.set_pose(feasible(keys[0][1]))
    t, dt, total, peak, last = 0.0, sim.m.opt.timestep, 0.0, 0.0, sim.pitch()
    while t < secs:
        k = max(i for i in range(len(keys)) if keys[i][0] <= t)
        if k + 1 < len(keys):
            (t0, a), (t1, b) = keys[k], keys[k + 1]
            tgt = lerp(a, b, (t - t0) / (t1 - t0))
        else:
            tgt = keys[-1][1]
        sim.step(feasible(tgt), kp=10.0, kd=0.1)
        t += dt
        pch = sim.pitch()
        dp = pch - last
        dp -= 360 if dp > 180 else 0
        dp += 360 if dp < -180 else 0
        total += dp
        last = pch
        peak = max(peak, total)
    return peak, total


def crouch(dz, lean=0.0, **head):
    return dict(leg_ik(dz=dz, torso_pitch=lean), **head)


Z = dict(hip=0.0, knee=0.0, ankle=0.0, neck=0.0, headp=0.0)
# best of the hand-written tries: crouch low with the chin tucked to the limit, lean until the
# hood touches, push the hips up with the legs, then lever the body over with the neck servos
ROLL_KEYS = [(0.0, Z),
             (0.4, crouch(40, 0, neck=90, headp=60)),
             (1.0, crouch(40, 40, neck=90, headp=60)),
             (1.8, crouch(-8, 80, neck=90, headp=60)),
             (2.4, crouch(-8, 100, neck=-40, headp=-40)),
             (3.2, dict(hip=-95, knee=-40, ankle=60, neck=0.0, headp=0.0))]


# ------------------------------------------------------------------ report
def hop_speed_limit(dz, w0):
    """fastest the hip can rise from a crouch of dz mm when the busiest joint runs at no-load speed"""
    a, b = leg_ik(dz=dz), leg_ik(dz=dz - 1.0)
    deg_per_mm = max(abs(b[j] - a[j]) for j in ("hip", "knee", "ankle"))
    return math.degrees(w0) / deg_per_mm / 1000.0          # m/s


def group_mass(*groups):
    return sum(i["g"] for i in DATA["items"] if i["group"] in groups) / 1000.0


def main():
    sv = SERVO_MODELS["SG90"]
    stall = sv["stall"]
    w0 = math.radians(60) / sv["speed"]
    m_t, m_n, m_h = group_mass("torso", "hip", "arm"), group_mass("neck"), group_mass("head")
    m_l = group_mass("thigh", "shin", "foot")
    total = m_t + m_n + m_h + m_l
    allg = [(i["g"], i["x"], i["y"], i["z"]) for i in DATA["items"]]
    com = [sum(g * c[k] for g, *c in allg) / sum(g for g, *_ in allg) for k in range(3)]
    out = []
    P = out.append
    P("# PIP Mini physics check (MuJoCo, planar model)\n")
    P("Generated by `sim/pip_sim.py` from the 3D model's parts list (`sim/pip_masses.json`); see "
      "`sim/README.md` for the method.  Both legs are merged into one (a hop and a roll are symmetric), "
      "so this is a 2-D (side view) model.\n")
    P(f"- total mass: **{total * 1000:.0f} g** (torso, hips and arms {m_t * 1000:.0f} g, neck {m_n * 1000:.0f} g, "
      f"head {m_h * 1000:.0f} g, both legs below the hip-pitch joints {m_l * 1000:.0f} g); centre of mass "
      f"{com[2]:.0f} mm up")
    for name, s in SERVO_MODELS.items():
        P(f"- {name} ({s['note']}): stall {s['stall']:.1f} kg·cm ({s['stall'] * KGCM:.3f} N·m), "
          f"{s['speed']:.2f} s per 60° ({math.radians(60) / s['speed']:.1f} rad/s) with no load")
    P("")

    P("## 1. Holding a pose\n")
    P("| pose | hip pitch | knee | ankle | centre of mass height |")
    P("|---|---|---|---|---|")
    sim = Sim()
    z_stand, worst = None, {}
    for name, pose in (("standing (rest pose)", {}), ("crouch, 15 mm lower", leg_ik(dz=15.0)),
                       ("deep crouch, 30 mm lower", leg_ik(dz=30.0))):
        tau, zc, tilt = hold(sim, pose)
        z_stand = zc if z_stand is None else z_stand
        worst[name] = tau
        cells = " | ".join(f"{tau[j] / KGCM:.2f} kg·cm ({100 * tau[j] / (stall * KGCM):.0f} %)" for j in JOINTS[:3])
        P(f"| {name} | {cells} | {zc * 1000:.0f} mm |")
    st = worst["standing (rest pose)"]
    P(f"\nTorques are per servo with both feet on the floor; the percentages are of an SG90's "
      f"{stall:.1f} kg·cm stall torque.  A hobby servo lasts longest held below about half its stall "
      "torque, so standing and shallow crouches are comfortable.  Deep crouches are for short moments.\n")

    P("## 2. Walking\n")
    knee1 = 2 * st["knee"] / KGCM
    hip1 = 2 * st["hip"] / KGCM
    ank1 = 2 * st["ankle"] / KGCM
    m_up = total - group_mass("thigh", "shin", "foot") / 2           # everything above one stance hip
    lever_c = abs(FOOT_X - ROLL_X)
    roll_c = m_up * lever_c / 10.0
    P(f"Walking puts PIP on one foot for half of every step.  Standing on one foot doubles the leg "
      f"torques above: knee **{knee1:.2f} kg·cm** ({100 * knee1 / stall:.0f} % of stall), hip pitch "
      f"{hip1:.2f} kg·cm, ankle {ank1:.2f} kg·cm, before any speed-up or slow-down of the body.\n")
    P(f"The hip-roll servo carries the most on one foot.  It holds the {m_up * 1000:.0f} g above it, and "
      f"its axis is {ROLL_X:.0f} mm from the centre line.  The foot's centre is {FOOT_X:.0f} mm out, so "
      f"with the centre of mass over the middle of the foot the roll servo needs {roll_c:.2f} kg·cm "
      f"({100 * roll_c / stall:.0f} % of stall).  With the centre of mass kept over the inner half of the "
      f"foot, close to the roll axis, it needs almost nothing.\n")
    P("**Verdict:** the torques leave room for walking with 9 g servos, but expect it to be slow: short "
      "steps of a few centimetres, about one a second, with the body swaying over each foot, the way small "
      "hobby-servo bipeds walk.  The margin goes into speeding up and stopping the body, so faster gaits "
      "will stall the servos.  Metal-gear MG90S servos in the hips and knees give more margin and survive "
      "falls better.\n")

    P("## 3. Hopping\n")
    rows = []
    for name in SERVO_MODELS:
        b = best_hop(Sim(name))
        rows.append((name, b))
    P("Searched crouch depth × push time × toe push × balance gain, full effort on the real torque–speed "
      "limits; a hop only counts if PIP is still upright (within 20°) a second later.\n")
    P("| leg servos | best hop | feet clear the floor by | time in the air |")
    P("|---|---|---|---|")
    for name, b in rows:
        if b is None or b["clearance"] < 0.0015:
            P(f"| {name} | — | **does not leave the floor** | — |")
        else:
            P(f"| {name} | crouch {b['dz']:.0f} mm, push {b['push']:.0f} ms | **{b['clearance'] * 1000:.0f} mm** | "
              f"{b['flight'] * 1000:.0f} ms |")
    v = hop_speed_limit(20.0, w0)
    m_legs_up = total - group_mass("foot")
    knee_deep = 2 * worst["deep crouch, 30 mm lower"]["knee"] / KGCM
    P(f"\nWhy: 9 g servos are quick (from a 20 mm crouch the hips could rise at {v:.2f} m/s if the "
      f"joints ran at no-load speed) but weak.  Two knee servos give {2 * stall:.1f} kg·cm together at "
      f"stall.  Holding the {m_legs_up * 1000:.0f} g above the feet in a 30 mm crouch already takes "
      f"{knee_deep:.1f} kg·cm of that ({100 * knee_deep / (2 * stall):.0f} %), and a servo's torque falls as "
      "it speeds up, so little is left to speed the body up.  PIP Mini's \"jump\" is a bounce: a quick dip "
      "and push that lifts the feet a little or not at all.  Real jumps need much stronger leg servos.\n")

    P("## 4. What an aerial flip would need\n")
    i_tuck = total * 0.05 ** 2
    for wspin in (12.0, 16.0):
        T = 2 * math.pi / wspin
        h = G * T * T / 8
        P(f"- spinning at {wspin:.0f} rad/s takes {T * 1000:.0f} ms per turn → needs a **{h * 100:.0f} cm** jump "
          f"(take-off speed {math.sqrt(2 * G * h):.1f} m/s) and {i_tuck * wspin:.3f} kg·m²/s of spin")
    P("- PIP Mini's feet barely leave the floor, so an aerial flip is far out of reach.  The somersault to "
      "aim for is the ground roll below.\n")

    P("## 5. Forward roll (the ground somersault)\n")
    P("To roll over, the centre of mass has to be lifted over the highest point of the robot's outline.  "
      "The table freezes PIP in a shape and measures its centre-of-mass height at every body angle "
      "(0° = standing, 90° = face down, 180° = upside down).  Shapes are limited to what the real model "
      "allows: the Blender clearance check (`blender/check_clearance.py`) stops the chin tuck "
      f"(neck + head pitch) at {HEAD_TUCK_MAX:.0f}°, and each servo turns 180°.\n")
    P("| shape | lying face down | highest point going over the head | energy to get over from face down |")
    P("|---|---|---|---|")
    shapes = [("standing straight", {}),
              ("chin tucked 95°, legs folded", dict(hip=-95, knee=-40, ankle=60, neck=45, headp=50)),
              (f"chin tucked {HEAD_TUCK_MAX:.0f}° (the limit), legs straight", dict(neck=90, headp=60)),
              (f"chin tucked {HEAD_TUCK_MAX:.0f}°, legs folded", dict(hip=-95, knee=-40, ankle=60, neck=90,
                                                                     headp=60))]
    bars = {}
    for name, pose in shapes:
        bb = barrier(pose)
        low = min(bb[a] for a in range(45, 100, 5))
        top_a = max(range(90, 200, 5), key=lambda a: bb[a])
        e = total * G * (bb[top_a] - low) / 1000.0
        bars[name] = (low, bb[top_a], top_a, e)
        P(f"| {name} | {low:.0f} mm | {bb[top_a]:.0f} mm at {top_a}° | {e * 1000:.0f} mJ |")
    P(f"\nStanding, PIP's centre of mass is {z_stand * 1000:.0f} mm up.  Falling forward turns that height into "
      "speed, but most of it is lost when the head meets the floor, and after about 100° the legs can no "
      "longer reach the floor to push.\n")
    peak, end = keyframe_roll(Sim(), ROLL_KEYS, 4.5)
    P(f"Best scripted attempt (crouch low, chin tucked to the limit, lean onto the head, push the hips up "
      f"with the legs, then lever the body over with the neck servos): the body turns **{peak:.0f}°** at "
      f"most and settles at {end:.0f}°.\n")
    if peak >= 300:
        P("**Verdict.** In this 2-D model the scripted roll goes over the head.  Expect to tune it on the "
          "real robot: the 9 g servos run near their limits while the neck levers the body over.")
    else:
        P("**Verdict.** In this 2-D model a scripted straight-over-the-head roll does not make it: the 9 g neck "
          "servos cannot lever the body over the head.  Two things could still get PIP Mini over: a whole-body "
          "motion learned in 3-D simulation that tips sideways and rolls over a shoulder, as the Microduck "
          "does, and a lighter head.  Treat the somersault as a stretch goal for this budget build; walking, "
          "looking, listening, talking and dancing are the realistic skills.")
    txt = "\n".join(out)
    print(txt)
    with open(os.path.join(HERE, "sim_report.md"), "w") as f:
        f.write(txt + "\n")


if __name__ == "__main__":
    import sys
    if "--search" in sys.argv:
        search_roll()
    else:
        main()
