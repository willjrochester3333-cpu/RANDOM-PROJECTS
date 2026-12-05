"""
pip_sim.py - physics sanity check for PIP in MuJoCo (planar, side-view model).

    pip install mujoco numpy
    python pip_sim.py            # prints the report and writes sim_report.md next to this file
    python pip_sim.py --search   # CMA-ES search for a scripted forward roll (about 10 min, 3 cores)

What it answers:
  1. mass and centre of mass, from the same component list as the BOM / build_pip.py
  2. holding: torque each leg servo needs standing and crouched, vs. its ratings
  3. hopping: the best hop from a crouch with the real servo torque-speed limits, for the
     STS3250 legs and for the cheaper STS3215 legs
  4. aerial flip: what it would need, and why serial-bus servos can't do it
  5. forward roll (the ground somersault): the energy barrier of going over the head for the
     shapes the real model allows, and the best scripted attempt

Model: the leg geometry is PIP's real one (bird-style legs: the knee sits behind the hip,
thigh 58.6 mm, shin 61.6 mm, ankle 31.5 mm above the floor).  Both legs are merged into one
(twice the mass, twice the torque) because a hop or a roll is symmetric.  The neck and the
head are separate bodies (neck-pitch and head-pitch servos), so the head can tuck.  Joint
motors follow a linear DC-motor envelope:  |tau| <= stall * (1 - |omega| / omega_no_load)
while driving, full stall torque while braking.  Gear-train inertia is added as joint armature.
Self-collision is not simulated; instead every joint target is clipped to the clearance limits
measured on the Blender model (see feasible()).
All numbers are millimetres / grams in the tables and SI units inside MuJoCo.
"""
import math
import os
import numpy as np
import mujoco

G = 9.81
KGCM = G / 100.0                         # 1 kg.cm in N.m
# Feetech STS3250 @ 12 V (leg pitch servos): 50 kg.cm peak stall, 16 kg.cm rated, 0.133 s / 60 deg
STALL = 50 * KGCM
RATED = 16 * KGCM
W0 = math.radians(60) / 0.133
# Feetech STS3215 @ 12 V (neck, and the budget option for the legs): 30 kg.cm stall, 0.222 s / 60 deg
STALL_N = 30 * KGCM
W0_N = math.radians(60) / 0.222
ARMATURE = 0.005                         # kg.m^2 reflected motor + gear inertia per servo (estimate)

# ------------------------------------------------------------ geometry (build_pip.py, mm)
# Blender frame: robot faces -y.  Here x = forward = -y_blender.  Origin of the torso body
# = the hip-pitch axis.
HIP = (-7.3, 137.1)                      # (y, z) of the hip-pitch axis, standing
KNEE = (23.9, 87.5)
ANKLE = (-1.8, 31.5)
NECK = (-37.9, 249.6)
HEADP = (-14.0, 315.4)
SOLE_Y, SOLE_HALF_L, SOLE_HALF_W, SOLE_H = -11.6, 37.5, 28.5, 15.0


def fwd(p, ref=HIP):
    """Blender (y, z) -> (x forward, z) relative to ref, metres"""
    return ((-(p[0]) + ref[0]) / 1000.0, (p[1] - ref[1]) / 1000.0)


# ------------------------------------------------------------ masses (g) at Blender (y, z)
TORSO_ITEMS = [
    ("hip roll servos STS3250 x2", 149, (-14.2, 128.5)), ("hip yaw servos STS3215 x2", 110, (1.2, 176.1)),
    ("arm servos STS3032 x2", 42, (8.0, 225.0)), ("Pi 5 + cooler + AI HAT+ 2", 116, (16.0, 220.0)),
    ("3S 2200 mAh LiPo", 185, (49.0, 149.5)), ("bus servo adapters x3", 36, (3.0, 210.0)),
    ("5 V buck + 6 V UBEC", 60, (35.0, 184.0)), ("WAGOs, fuse, switch, INA228, wiring", 70, (38.0, 185.0)),
    ("IMU, ultrasonic", 20, (-20.0, 195.0)), ("printed chest, nose, cradle, door", 175, (15.0, 205.0)),
    ("printed arms", 40, (8.0, 225.0)), ("roll brackets", 60, (-25.0, 135.0)), ("screws, horns, bearings", 70,
                                                                                   (0.0, 205.0)),
]
NECK_ITEMS = [("neck servos STS3215 x2", 110, (-26.0, 282.5)), ("neck brackets", 30, (-25.0, 290.0))]
HEAD_ITEMS = [("printed head: hood, face, bill, jaw", 170, (-24.0, 372.0)), ("AI Camera", 18, (-92.0, 384.0)),
              ("ReSpeaker Lite + Hack Pack speaker", 35, (-35.0, 400.0)),
              ("head servos STS3032 x3 (yaw, roll, jaw)", 63, (-5.0, 360.0)),
              ("LED ring + NeoDriver, laser + MOSFET, OLED", 25, (-60.0, 384.0))]
THIGH_G = 2 * (2 * 74.5 + 30)            # hip-pitch + knee servo bodies + thigh pod, both legs
SHIN_G = 2 * (74.5 + 20)                 # ankle servo + shin plate
FOOT_G = 2 * 40                          # foot tray, gussets, TPU sole


def lump(items, ref):
    m = sum(g for _, g, _ in items) / 1000.0
    pts = [(g / 1000.0, fwd(p, ref)) for _, g, p in items]
    xc = sum(w * x for w, (x, z) in pts) / m
    zc = sum(w * z for w, (x, z) in pts) / m
    iyy = sum(w * ((x - xc) ** 2 + (z - zc) ** 2 + 0.025 ** 2) for w, (x, z) in pts)
    return m, xc, zc, iyy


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
    kn = knee
    return dict(hip=math.degrees(th) - torso_pitch, knee=math.degrees(kn),
                ankle=-(math.degrees(th) + math.degrees(kn)))


def build_model():
    m_t, xt, zt, it = lump(TORSO_ITEMS, HIP)
    m_n, xn, zn, i_n = lump(NECK_ITEMS, NECK)
    m_h, xh, zh, ih = lump(HEAD_ITEMS, HEADP)
    kx, kz = fwd(KNEE)
    ax, az = fwd(ANKLE, KNEE)
    fx, fz = fwd(ANKLE, ANKLE)
    nx, nz = fwd(NECK)
    hx, hz = fwd(HEADP, NECK)
    sole_x = (-(SOLE_Y) + ANKLE[0]) / 1000.0            # sole centre ahead of the ankle
    chest = fwd((15.0, 212.45))
    door = fwd((49.75, 128.0))
    roll = fwd((-14.2, 128.5))
    hood = fwd((-20.9, 379.6), HEADP)
    xml = f"""
<mujoco model="pip_planar">
  <compiler angle="degree" inertiafromgeom="false"/>
  <option timestep="0.0005" gravity="0 0 -9.81" integrator="implicitfast"/>
  <default>
    <joint damping="0.02" armature="{2 * ARMATURE}"/>
    <geom friction="0.9 0.01 0.001" solref="0.004 1" condim="3" contype="2" conaffinity="1"/>
  </default>
  <worldbody>
    <geom name="floor" type="plane" size="5 1 0.1" contype="1" conaffinity="2"/>
    <body name="torso" pos="0 0 {HIP[1] / 1000:.4f}">
      <joint name="rootx" type="slide" axis="1 0 0" damping="0" armature="0"/>
      <joint name="rootz" type="slide" axis="0 0 1" damping="0" armature="0"/>
      <joint name="rooty" type="hinge" axis="0 1 0" damping="0" armature="0"/>
      <inertial pos="{xt:.4f} 0 {zt:.4f}" mass="{m_t:.4f}" diaginertia="{it:.5f} {it:.5f} {it * 0.6:.5f}"/>
      <geom name="chest" type="box" size="0.048 0.048 0.0505" pos="{chest[0]:.4f} 0 {chest[1]:.4f}"/>
      <geom name="door" type="box" size="0.0168 0.0205 0.035" pos="{door[0]:.4f} 0 {door[1]:.4f}"/>
      <geom name="hip_servos" type="box" size="0.0175 0.04 0.0226" pos="{roll[0]:.4f} 0 {roll[1]:.4f}"/>
      <body name="neck" pos="{nx:.4f} 0 {nz:.4f}">
        <joint name="neck" type="hinge" axis="0 1 0" range="-60 90" armature="{ARMATURE}"/>
        <inertial pos="{xn:.4f} 0 {zn:.4f}" mass="{m_n:.4f}" diaginertia="{i_n:.6f} {i_n:.6f} {i_n * 0.6:.6f}"/>
        <geom name="neck" type="capsule" fromto="0 0 0 {hx:.4f} 0 {hz:.4f}" size="0.02"/>
        <body name="head" pos="{hx:.4f} 0 {hz:.4f}">
          <joint name="headp" type="hinge" axis="0 1 0" range="-60 90" armature="{ARMATURE}"/>
          <inertial pos="{xh:.4f} 0 {zh:.4f}" mass="{m_h:.4f}" diaginertia="{ih:.6f} {ih:.6f} {ih * 0.6:.6f}"/>
          <geom name="hood" type="ellipsoid" size="0.086 0.064 0.041" pos="{hood[0]:.4f} 0 {hood[1]:.4f}"/>
        </body>
      </body>
      <body name="thigh">
        <joint name="hip" type="hinge" axis="0 1 0" range="-150 90"/>
        <inertial pos="{kx / 2:.4f} 0 {kz / 2:.4f}" mass="{THIGH_G / 1000:.4f}" diaginertia="0.0003 0.0003 0.0001"/>
        <geom name="thigh" type="capsule" fromto="0 0 0 {kx:.4f} 0 {kz:.4f}" size="0.022"/>
        <body name="shin" pos="{kx:.4f} 0 {kz:.4f}">
          <joint name="knee" type="hinge" axis="0 1 0" range="-150 60"/>
          <inertial pos="{ax / 2:.4f} 0 {az / 2:.4f}" mass="{SHIN_G / 1000:.4f}" diaginertia="0.0002 0.0002 0.0001"/>
          <geom name="shin" type="capsule" fromto="0 0 0 {ax:.4f} 0 {az:.4f}" size="0.017"/>
          <body name="foot" pos="{ax:.4f} 0 {az:.4f}">
            <joint name="ankle" type="hinge" axis="0 1 0" range="-90 90"/>
            <inertial pos="{sole_x:.4f} 0 -0.022" mass="{FOOT_G / 1000:.4f}" diaginertia="0.00006 0.00006 0.00006"/>
            <geom name="foot" type="box" size="{SOLE_HALF_L / 1000:.4f} {SOLE_HALF_W / 1000:.4f} {SOLE_H / 2000:.4f}"
                  pos="{sole_x:.4f} 0 {(SOLE_H / 2 - ANKLE[1]) / 1000:.4f}"/>
          </body>
        </body>
      </body>
    </body>
  </worldbody>
  <actuator>
    <motor name="hip" joint="hip" ctrllimited="true" ctrlrange="-{2 * STALL} {2 * STALL}"/>
    <motor name="knee" joint="knee" ctrllimited="true" ctrlrange="-{2 * STALL} {2 * STALL}"/>
    <motor name="ankle" joint="ankle" ctrllimited="true" ctrlrange="-{2 * STALL} {2 * STALL}"/>
    <motor name="neck" joint="neck" ctrllimited="true" ctrlrange="-{STALL_N} {STALL_N}"/>
    <motor name="headp" joint="headp" ctrllimited="true" ctrlrange="-{STALL_N} {STALL_N}"/>
  </actuator>
</mujoco>"""
    return mujoco.MjModel.from_xml_string(xml)


JOINTS = ("hip", "knee", "ankle", "neck", "headp")
LIMITS = {"hip": (2 * STALL, W0), "knee": (2 * STALL, W0), "ankle": (2 * STALL, W0),
          "neck": (STALL_N, W0_N), "headp": (STALL_N, W0_N)}


class Sim:
    def __init__(self, legs="STS3250"):
        self.m = build_model()
        self.d = mujoco.MjData(self.m)
        self.limits = dict(LIMITS)
        if legs == "STS3215":                     # budget legs: same size, weaker and slower
            self.limits.update(hip=(2 * STALL_N, W0_N), knee=(2 * STALL_N, W0_N), ankle=(2 * STALL_N, W0_N))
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

    def step(self, target, kp=60.0, kd=1.2):
        d = self.d
        target = self.full(target)
        for i, (a, v) in enumerate(zip(self.qadr, self.vadr)):
            j = JOINTS[i]
            q, w = d.qpos[a], d.qvel[v]
            k_p, k_d = (kp, kd) if j in ("hip", "knee", "ankle") else (12.0, 0.25)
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


def hop(sim, crouch, push_ms, extend, kb=2.0, kp=400.0):
    """crouch -> full-effort extension along a straight joint-space path -> flight -> land.
    A simple balance term leans the hips against any torso tilt (kb deg of hip per deg of
    pitch), and the legs go back to a stable stance after the push or on take-off."""
    sim.set_pose(crouch)
    for _ in range(1600):
        sim.step(crouch)
    z0 = sim.com()[2]
    t, dt = 0.0, sim.m.opt.timestep
    apex, clear, airborne, t_air, flight = z0, 0.0, False, 0.0, 0.0
    stand = leg_ik(dz=15.0)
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
        sim.step(tgt, kp=kp, kd=2.0)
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
    for dz in (35.0, 55.0, 75.0):
        crouch = leg_ik(dz=dz)
        for push in (60, 90, 130, 180, 250):
            for toe in (0.0, 15.0, 30.0):
                for kb in (1.0, 2.0, 4.0):
                    ext = leg_ik(dz=-20.0)
                    ext["ankle"] += toe
                    r = hop(sim, crouch, push, ext, kb=kb)
                    r.update(dz=dz, push=push, toe=toe, kb=kb)
                    if abs(r["pitch"]) < 20 and (best is None or r["clearance"] > best["clearance"]):
                        best = r
    return best


# ------------------------------------------------------------ forward roll (ground somersault)
# Clearance limits measured on the Blender model (triangle-overlap test, see sim/README.md):
#   - the chin tuck (neck + head pitch) stops at 155 deg, where the eye ring / jaw reach the
#     ultrasonic cans (neck <= 110, head <= 65);
#   - with the head tucked past 95 deg the feet would hit the hood, so the legs may not fold
#     forward (hip >= -25) until the head comes back up;
#   - otherwise the legs fold up to hip -95 deg; with the hip past -40 the knee stays above
#     -75 deg, or the feet hit the chest.
HEAD_TUCK_MAX, NECK_MAX, HEADP_MAX = 155.0, 110.0, 65.0
TUCKED_HIP_MIN, HIP_MIN, FOLDED_KNEE_MIN = -25.0, -95.0, -75.0


def feasible(t):
    t = dict(t)
    n, h = min(t.get("neck", 0.0), NECK_MAX), min(t.get("headp", 0.0), HEADP_MAX)
    if n + h > HEAD_TUCK_MAX:
        k = HEAD_TUCK_MAX / (n + h)
        n, h = n * k, h * k
    t["neck"], t["headp"] = n, h
    t["hip"] = max(t.get("hip", 0.0), TUCKED_HIP_MIN if n + h > 95.0 else HIP_MIN)
    if t["hip"] < -40.0:
        t["knee"] = max(t.get("knee", 0.0), FOLDED_KNEE_MIN)
    return t


# The roll is one continuous script of seven phases, switched by time and by how far the body
# has turned (IMU pitch).  Part A takes PIP over its head onto its back, part B back onto its feet.
ROLL_A = [
    ("s_dz", 20, 75), ("s_lean", 0, 60), ("s_ms", 150, 500),                     # set: crouch, lean, tuck chin
    ("d_dx", -40, 40), ("d_dz", -20, 40), ("d_lean", 20, 100), ("d_ms", 60, 300),  # dive: push off
    ("tuck_n", 30, 110), ("tuck_h", 20, 65),                                     # chin tuck while going over
    ("o_at", 40, 160), ("o_hip", -25, 100), ("o_knee", -110, 30), ("o_ankle", -60, 70),   # over the head
    ("f_at", 150, 240), ("f_n", -40, 45), ("f_h", -40, 50),                      # fall onto the back:
    ("f_hip", -110, 30), ("f_knee", -110, 0), ("f_ankle", -40, 70),              #   head up, legs in
]
ROLL_B = [
    ("b_wait", 0.0, 0.8),                                                        # lie still this long
    ("b1_ms", 80, 500), ("b1_hip", -130, 60), ("b1_knee", -120, 30), ("b1_ankle", -60, 70),
    ("b1_n", -40, 110), ("b1_h", -40, 65),                                       # curl
    ("b2_at", 290, 350), ("b2_hip", -130, 60), ("b2_knee", -120, 30), ("b2_ankle", -60, 70),
    ("b2_n", -40, 110), ("b2_h", -40, 65),                                       # rock up onto the feet
    ("b3_dz", 20, 75), ("b3_lean", -40, 40),                                     # stand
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
        sim.step(feasible(tgt), kp=150.0, kd=1.5)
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
    sim.set_pose(pose)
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
        sim.step(feasible(tgt), kp=150.0, kd=1.5)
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
             (0.4, crouch(70, 0, neck=90, headp=65)),
             (1.0, crouch(70, 40, neck=90, headp=65)),
             (1.8, crouch(-20, 80, neck=90, headp=65)),
             (2.4, crouch(-30, 100, neck=-40, headp=-40)),
             (3.2, dict(hip=-95, knee=-65, ankle=60, neck=0.0, headp=0.0))]


# ------------------------------------------------------------------ report
def hop_speed_limit(dz):
    """fastest the hip can rise from a crouch of dz mm when the busiest joint runs at no-load speed"""
    a, b = leg_ik(dz=dz), leg_ik(dz=dz - 1.0)
    deg_per_mm = max(abs(b[j] - a[j]) for j in ("hip", "knee", "ankle"))
    return math.degrees(W0) / deg_per_mm / 1000.0          # m/s


def main():
    m_t = sum(g for _, g, _ in TORSO_ITEMS) / 1000.0
    m_n = sum(g for _, g, _ in NECK_ITEMS) / 1000.0
    m_h = sum(g for _, g, _ in HEAD_ITEMS) / 1000.0
    m_l = (THIGH_G + SHIN_G + FOOT_G) / 1000.0
    total = m_t + m_n + m_h + m_l
    out = []
    P = out.append
    P("# PIP physics check (MuJoCo, planar model)\n")
    P("Generated by `sim/pip_sim.py`; see `sim/README.md` for the method.  Both legs are merged into one "
      "(a hop and a roll are symmetric), so this is a 2-D (side view) model.\n")
    P(f"- total mass: **{total:.2f} kg** (torso {m_t:.2f} kg, neck {m_n:.2f} kg, head {m_h:.2f} kg, "
      f"both legs below the hip-pitch joints {m_l:.2f} kg)")
    P(f"- leg servo model (STS3250 @ 12 V): stall {STALL:.2f} N·m, rated {RATED:.2f} N·m, "
      f"no-load {W0:.2f} rad/s ({W0 * 60 / (2 * math.pi):.0f} rpm)")
    P(f"- budget option (STS3215 @ 12 V in the legs): stall {STALL_N:.2f} N·m, no-load {W0_N:.2f} rad/s "
      f"({W0_N * 60 / (2 * math.pi):.0f} rpm)\n")

    P("## 1. Holding a pose\n")
    P("| pose | hip | knee | ankle | centre of mass height |")
    P("|---|---|---|---|---|")
    sim = Sim()
    z_stand = None
    for name, pose in (("standing (rest pose)", {}), ("crouch, 40 mm lower", leg_ik(dz=40.0)),
                       ("deep crouch, 75 mm lower", leg_ik(dz=75.0))):
        tau, zc, tilt = hold(sim, pose)
        z_stand = zc if z_stand is None else z_stand
        cells = " | ".join(f"{tau[j] / KGCM:.1f} kg·cm ({100 * tau[j] / RATED:.0f} % of rated)" for j in JOINTS[:3])
        P(f"| {name} | {cells} | {zc * 1000:.0f} mm |")
    P("\nTorques are per servo with both feet on the floor.  On one foot (walking) they roughly double.  "
      "The STS3250 is rated 16 kg·cm continuous (50 kg·cm peak), so standing and walking leave a big margin; "
      "the cheaper STS3215 (30 kg·cm peak) also holds every pose.\n")

    P("## 2. Hopping\n")
    rows = []
    for legs in ("STS3250", "STS3215"):
        b = best_hop(Sim(legs))
        rows.append((legs, b))
    P("Searched crouch depth × push time × toe push × balance gain, full effort on the real torque–speed "
      "limits; a hop only counts if PIP is still upright (within 20°) a second later.\n")
    P("| leg servos | best hop | feet clear the floor by | time in the air | body's own flight height |")
    P("|---|---|---|---|---|")
    for legs, b in rows:
        P(f"| {legs} | crouch {b['dz']:.0f} mm, push {b['push']:.0f} ms | **{b['clearance'] * 1000:.0f} mm** | "
          f"{b['flight'] * 1000:.0f} ms | {G * b['flight'] ** 2 / 8 * 1000:.1f} mm |")
    P("\nMost of the foot clearance comes from snapping the feet up at take-off; the body itself barely "
      "leaves the ground (ballistic height = g·t²/8).")
    v = hop_speed_limit(35.0)
    P(f"\nWhy so small: from a 35 mm crouch the knee has to turn the most, and at its no-load speed of "
      f"{W0 * 60 / (2 * math.pi):.0f} rpm it can raise the hips at no more than {v:.2f} m/s, which is a jump of "
      f"{v ** 2 / (2 * G) * 1000:.0f} mm even with no load.  Servos this strong are geared for torque, not "
      "speed.  So PIP's \"jump\" is a hop: the feet clear the floor by a few millimetres, enough for a "
      "bouncy hop in place and to look lively; big jumps need faster leg actuators.\n")

    P("## 3. What an aerial flip would need\n")
    i_tuck = total * 0.09 ** 2
    for wspin in (10.0, 14.0):
        T = 2 * math.pi / wspin
        h = G * T * T / 8
        P(f"- spinning at {wspin:.0f} rad/s takes {T * 1000:.0f} ms per turn → needs a **{h * 100:.0f} cm** jump "
          f"(take-off speed {math.sqrt(2 * G * h):.1f} m/s) and {i_tuck * wspin:.2f} kg·m²/s of spin")
    P(f"- PIP's legs reach about {v:.1f} m/s, less than a fifth of that, so an aerial flip is out of reach for serial-bus "
      "servos (it needs brushless quasi-direct-drive leg actuators).  The somersault to aim for is the ground "
      "roll below.\n")

    P("## 4. Forward roll (the ground somersault)\n")
    P("To roll over, the centre of mass has to be lifted over the highest point of the robot's outline.  "
      "The table freezes PIP in a shape and measures its centre-of-mass height at every body angle "
      "(0° = standing, 90° = face down, 180° = upside down).  Shapes are limited to what the real model "
      "allows: the Blender clearance check (`blender/check_clearance.py`) stops the chin tuck "
      f"(neck + head pitch) at {HEAD_TUCK_MAX:.0f}°, and with the chin tucked past 95° the legs cannot fold "
      "forward because the feet would hit the hood.\n")
    P("| shape | lying face down | highest point going over the head | energy to get over from face down |")
    P("|---|---|---|---|")
    shapes = [("standing straight", {}),
              ("chin tucked 95°, legs folded (the motion-study poses)", dict(hip=-95, knee=-65, ankle=60, neck=45,
                                                                           headp=50)),
              (f"chin tucked {HEAD_TUCK_MAX:.0f}° (the limit), legs straight", dict(neck=90, headp=65)),
              ("*chin tucked 180°, legs folded (not possible on this design)*", dict(hip=-95, knee=-65, ankle=60,
                                                                                     neck=90, headp=90))]
    for name, pose in shapes:
        bb = barrier(pose)
        low = min(bb[a] for a in range(45, 100, 5))
        top_a = max(range(90, 200, 5), key=lambda a: bb[a])
        e = total * G * (bb[top_a] - low) / 1000.0
        P(f"| {name} | {low:.0f} mm | {bb[top_a]:.0f} mm at {top_a}° | {e:.1f} J |")
    P(f"\nStanding, PIP's centre of mass is {z_stand * 1000:.0f} mm up.  Falling forward turns that height into "
      "speed, but most of it is lost when the hood meets the floor, and after about 100° the legs can no "
      "longer reach the floor to push.\n")
    peak, end = keyframe_roll(Sim(), ROLL_KEYS, 4.5)
    P(f"Best scripted attempt (crouch low, chin tucked to the limit, lean onto the hood, push the hips up "
      f"with the legs, then lever the body over with the neck servos): the body turns **{peak:.0f}°** at "
      f"most and settles back face down at {end:.0f}°.  A 19-parameter CMA-ES search over a seven-phase "
      "script (`python pip_sim.py --search`) did no better.\n")
    P("**Verdict.** In this 2-D model a scripted straight-over-the-head roll does not make it: the head is "
      "big and the slow, strong servos cannot throw the body over the barrier.  The real Microduck does its "
      "rolls with a whole-body policy learned in 3-D simulation, where it can also tip slightly sideways and "
      "roll over a shoulder, which a side-view model cannot try.  PIP's plan is the same: train the roll and "
      "the get-up as reinforcement-learning skills in a full 3-D model, using the limits above "
      "(see docs/DESIGN.md).  Design levers if the 3-D training also comes up short: let the chin tuck "
      "further (recess the ultrasonic cans and nose), make the head lighter, or give the arms a longer "
      "reach so they can push off the floor.")
    txt = "\n".join(out)
    print(txt)
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "sim_report.md"), "w") as f:
        f.write(txt + "\n")


if __name__ == "__main__":
    import sys
    if "--search" in sys.argv:
        search_roll()
    else:
        main()
