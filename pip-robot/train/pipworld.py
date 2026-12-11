"""
pipworld.py - PIP Mini's training world: many simulated robots at once, each slightly different.

This is the "Isaac Sim" part of the project, built on MuJoCo (free, runs on a CPU).  It loads
the 3-D physics model (sim/pip3d.xml, exported from the Blender model) and:
- turns each joint into a 9 g servo with MuJoCo's own actuators: a position loop with the
  servo's stall torque as its limit, and the motor's back-EMF as joint damping, so torque
  falls off with speed (the same envelope as sim/pip3d.py, but fast enough to train with);
- adds the IMU (gyro and accelerometer where the MPU-6050 sits) and torque sensors;
- randomises every robot a little (domain randomisation): masses and balance point, floor grip,
  servo strength, stiffness and speed, horn misalignment, control delay, a tilted floor, IMU
  noise.  A walk that works across all of them has a fair chance on the real robot;
- steps hundreds of robots in parallel C threads with mujoco.rollout.

    world = VecWorld(n=64, nthread=3, seed=1)
    world.reset()
    obs = world.step(targets_deg)          # (n, 16) joint targets in degrees, config.JOINTS order
"""
import math
import os
import sys

import numpy as np
import mujoco
from mujoco import rollout

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "pi"))
from pipmini import config as C  # noqa: E402

XML = os.path.join(HERE, "..", "sim", "pip3d.xml")
DT = 0.002                       # physics step (s); the servos update every 10 steps (50 Hz)
SUB = int(round(1.0 / C.SERVO_HZ / DT))
KP = 2.0                         # N.m/rad: full stall torque about 5 deg off target (as sim/pip3d.py)
KD = 0.003                       # extra damping in the position loop (N.m.s/rad)

RAND = dict(                     # domain randomisation ranges (scale 1.0)
    friction=(0.5, 1.2), mass=0.08, com=0.004, stall=(0.75, 1.1), kp=(0.7, 1.4),
    emf=0.2, latency=(0, 6), offset=3.0, tilt=1.5,
    gyro_noise=2.0, gyro_bias=3.0, grav_noise=0.02, grav_bias=2.0)


def servo_numbers(model="SG90"):
    stall = C.STALL_NM[model]
    w0 = math.radians(60.0) / C.SPEED_S_PER_60[model]
    return stall, w0


def build_model(rng=None, scale=1.0, servo="SG90", dt=DT):
    """the 3-D model with servo actuators, IMU and torque sensors; randomised if rng is given"""
    spec = mujoco.MjSpec.from_file(XML)
    spec.option.timestep = dt
    stall, w0 = servo_numbers(servo)
    r = (lambda lo, hi: rng.uniform(lo, hi)) if rng is not None else (lambda lo, hi: 0.5 * (lo + hi))

    def around(x, frac):
        return x * (1.0 + (rng.uniform(-frac, frac) * scale if rng is not None else 0.0))

    def between(lo, hi, mid=1.0):
        if rng is None:
            return mid
        return mid + (rng.uniform(lo, hi) - mid) * scale

    st = stall * between(*RAND["stall"], mid=1.0)
    kp = KP * between(*RAND["kp"], mid=1.0)
    emf = around(stall / w0, RAND["emf"])
    for a in spec.actuators:
        a.trntype = mujoco.mjtTrn.mjTRN_JOINT
        a.gaintype = mujoco.mjtGain.mjGAIN_FIXED
        a.biastype = mujoco.mjtBias.mjBIAS_AFFINE
        a.gainprm[0] = kp
        a.biasprm[0], a.biasprm[1], a.biasprm[2] = 0.0, -kp, -KD
        a.forcelimited = 1
        a.forcerange = [-st, st]
        a.ctrllimited = 0
    for j in spec.joints:
        if j.type == mujoco.mjtJoint.mjJNT_HINGE:
            j.damping = [emf, 0.0, 0.0]
    torso = spec.body("torso")
    torso.add_site(name="imu_s", pos=[0, -0.0156, 0.0098], size=[0.003, 0, 0])
    for s in ("L", "R"):
        spec.body(f"ankle.{s}").add_site(name=f"sole_{s}", pos=[0, 0, 0], size=[0.003, 0, 0])
    spec.add_sensor(name="gyro", type=mujoco.mjtSensor.mjSENS_GYRO, objtype=mujoco.mjtObj.mjOBJ_SITE,
                    objname="imu_s")
    spec.add_sensor(name="accel", type=mujoco.mjtSensor.mjSENS_ACCELEROMETER,
                    objtype=mujoco.mjtObj.mjOBJ_SITE, objname="imu_s")
    for a in spec.actuators:
        spec.add_sensor(name=f"frc_{a.name}", type=mujoco.mjtSensor.mjSENS_ACTUATORFRC,
                        objtype=mujoco.mjtObj.mjOBJ_ACTUATOR, objname=a.name)
    for s in ("L", "R"):
        spec.add_sensor(name=f"sole_{s}", type=mujoco.mjtSensor.mjSENS_FRAMEPOS,
                        objtype=mujoco.mjtObj.mjOBJ_SITE, objname=f"sole_{s}")
    m = spec.compile()
    if rng is not None:
        m.geom_friction[:, 0] *= between(*RAND["friction"], mid=0.9) / 0.9
        for b in range(1, m.nbody):
            m.body_mass[b] = around(m.body_mass[b], RAND["mass"])
        tb = m.body("torso").id
        m.body_ipos[tb] += rng.uniform(-1, 1, 3) * RAND["com"] * scale
        tilt = math.radians(RAND["tilt"] * scale)
        gx, gy = rng.uniform(-tilt, tilt, 2)
        m.opt.gravity[:] = 9.81 * np.array([math.sin(gx), math.sin(gy), -math.cos(gx) * math.cos(gy)])
    return m


def quat_to_mat(q):
    """(n, 4) w,x,y,z -> (n, 3, 3) body-to-world"""
    w, x, y, z = q[:, 0], q[:, 1], q[:, 2], q[:, 3]
    return np.stack([
        np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)], -1),
        np.stack([2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)], -1),
        np.stack([2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)], -1)], 1)


class VecWorld:
    """n simulated PIPs stepped together at 50 Hz"""

    def __init__(self, n=64, nthread=3, seed=0, randomize=True, scale=1.0, pool=32, servo="SG90"):
        self.n, self.rng, self.scale = n, np.random.default_rng(seed), scale
        self.randomize = randomize
        if randomize:
            self.pool = [build_model(self.rng, scale, servo) for _ in range(pool)]
        else:
            self.pool = [build_model(None, servo=servo)]
        m0 = self.pool[0]
        self.m0 = m0
        self.nstate = mujoco.mj_stateSize(m0, mujoco.mjtState.mjSTATE_FULLPHYSICS)
        self.nthread = nthread
        self.runner = rollout.Rollout(nthread=nthread)
        self.datas = [mujoco.MjData(m0) for _ in range(max(1, nthread))]
        self.qadr = np.array([m0.joint(j).qposadr[0] for j in C.JOINTS])
        self.vadr = np.array([m0.joint(j).dofadr[0] for j in C.JOINTS])
        sens = {m0.sensor(i).name: (m0.sensor_adr[i], m0.sensor_dim[i]) for i in range(m0.nsensor)}
        self.s_gyro = slice(sens["gyro"][0], sens["gyro"][0] + 3)
        self.s_acc = slice(sens["accel"][0], sens["accel"][0] + 3)
        self.s_frc = np.array([sens[f"frc_{j}"][0] for j in C.JOINTS])
        self.s_sole = [slice(sens[f"sole_{s}"][0], sens[f"sole_{s}"][0] + 3) for s in ("L", "R")]
        self.stall = np.array([-m.actuator_forcerange[:, 0] for m in self.pool])     # (pool, 16)
        # the rest pose standing on the floor
        d = mujoco.MjData(m0)
        mujoco.mj_forward(m0, d)
        self.home = np.zeros(self.nstate)
        mujoco.mj_getState(m0, d, self.home, mujoco.mjtState.mjSTATE_FULLPHYSICS)
        self.state = np.tile(self.home, (n, 1))
        self.model_idx = np.zeros(n, dtype=int)
        self.offset = np.zeros((n, 16))           # horn misalignment (deg)
        self.latency = np.zeros(n, dtype=int)     # substeps the old target is still applied
        self.gyro_bias = np.zeros((n, 3))
        self.grav_bias = np.zeros((n, 3))
        self.prev_ctrl = np.zeros((n, 16))
        self.sens = np.zeros((n, SUB, m0.nsensordata))
        self._st_out = np.zeros((n, SUB, self.nstate))
        self._chunk = max(1, n // (max(1, nthread) * 4))
        self.t = np.zeros(n)

    # -------------------------------------------------------------- state access
    def qpos(self):
        return self.state[:, 1:1 + self.m0.nq]

    def qvel(self):
        return self.state[:, 1 + self.m0.nq:1 + self.m0.nq + self.m0.nv]

    def joint_deg(self):
        return np.degrees(self.qpos()[:, self.qadr])

    def rot(self):
        return quat_to_mat(self.qpos()[:, 3:7])

    # -------------------------------------------------------------- episodes
    def reset(self, idx=None, pose_deg=None, jitter=2.0, yaw=True):
        """put robots idx (default all) back in the rest pose, with new random differences"""
        idx = np.arange(self.n) if idx is None else np.asarray(idx)
        if len(idx) == 0:
            return
        st = np.tile(self.home, (len(idx), 1))
        nq = self.m0.nq
        q = st[:, 1:1 + nq]
        if pose_deg is not None:
            q[:, self.qadr] = np.radians(pose_deg)
        if jitter:
            q[:, self.qadr] += np.radians(self.rng.uniform(-jitter, jitter, (len(idx), 16)))
        if yaw:
            a = self.rng.uniform(-math.pi, math.pi, len(idx))
            q[:, 3], q[:, 6] = np.cos(a / 2), np.sin(a / 2)
        st[:, 0] = 0.0
        self.state[idx] = st
        self.t[idx] = 0.0
        if self.randomize:
            sc = self.scale
            self.model_idx[idx] = self.rng.integers(0, len(self.pool), len(idx))
            self.offset[idx] = self.rng.uniform(-1, 1, (len(idx), 16)) * RAND["offset"] * sc
            lo, hi = RAND["latency"]
            self.latency[idx] = self.rng.integers(lo, int(round(lo + (hi - lo) * sc)) + 1, len(idx))
            self.gyro_bias[idx] = self.rng.uniform(-1, 1, (len(idx), 3)) * RAND["gyro_bias"] * sc
            self.grav_bias[idx] = self.rng.uniform(-1, 1, (len(idx), 3)) * math.radians(RAND["grav_bias"]) * sc
        start = pose_deg if pose_deg is not None else np.zeros(16)
        self.prev_ctrl[idx] = np.radians(np.broadcast_to(start, (len(idx), 16)) + self.offset[idx])

    def push(self, idx, dv):
        """sudden sideways/forward velocity change (m/s) of the torso: a shove"""
        idx = np.asarray(idx)
        if len(idx):
            self.state[idx, 1 + self.m0.nq:1 + self.m0.nq + 2] += dv

    def step(self, targets_deg):
        """apply joint targets (n, 16) for one 20 ms servo period; returns nothing, read state"""
        ctrl = np.radians(np.asarray(targets_deg) + self.offset)
        u = np.repeat(ctrl[:, None, :], SUB, axis=1)
        if self.latency.any():
            mask = np.arange(SUB)[None, :] < self.latency[:, None]
            u[mask] = np.repeat(self.prev_ctrl[:, None, :], SUB, axis=1)[mask]
        models = [self.pool[i] for i in self.model_idx]
        self.runner.rollout(models, self.datas, np.ascontiguousarray(self.state), np.ascontiguousarray(u),
                            control_spec=mujoco.mjtState.mjSTATE_CTRL.value, skip_checks=True, nstep=SUB,
                            initial_warmstart=None, state=self._st_out, sensordata=self.sens,
                            chunk_size=self._chunk)
        self.state = self._st_out[:, -1].copy()
        self.prev_ctrl = ctrl
        self.t += SUB * DT
        bad = ~np.isfinite(self.state).all(1)
        if bad.any():                     # an unstable robot: put it back (counts as a fall)
            self.state[bad] = self.home
        return bad

    # -------------------------------------------------------------- what the robot can sense
    def imu(self, noisy=True):
        """(gravity in the body frame (n, 3), gyro rad/s (n, 3)) as the Pi's IMU filter sees them"""
        R = self.rot()
        g = -R[:, 2, :]                                     # world down in body axes
        gyro = self.sens[:, -1, self.s_gyro].copy()
        if noisy and self.randomize:
            gyro += np.radians(self.gyro_bias + self.rng.normal(0, RAND["gyro_noise"] * self.scale, gyro.shape))
            g = g + self.grav_bias + self.rng.normal(0, RAND["grav_noise"] * self.scale, g.shape)
            g /= np.linalg.norm(g, axis=1, keepdims=True)
        return g, gyro

    def torque_use(self):
        """peak |torque| / stall over the last period, (n, 16)"""
        frc = np.abs(self.sens[:, :, self.s_frc]).max(axis=1)
        return frc / self.stall[self.model_idx]

    def sole_heights(self):
        return np.stack([self.sens[:, -1, s][:, 2] for s in self.s_sole], 1)

    def heading_velocity(self):
        """(forward m/s, left m/s, turn rate rad/s) in the robot's own heading frame"""
        R = self.rot()
        v = self.qvel()[:, 0:3]
        fwd = -R[:, :, 1]                                   # body -y in world
        fwd[:, 2] = 0.0
        fwd /= np.maximum(np.linalg.norm(fwd, axis=1, keepdims=True), 1e-6)
        left = np.stack([-fwd[:, 1], fwd[:, 0], np.zeros(self.n)], 1)
        w_world = np.einsum("nij,nj->ni", R, self.qvel()[:, 3:6])
        return (v * fwd).sum(1), (v * left).sum(1), w_world[:, 2]

    def upright(self):
        """cosine of the torso's tilt from vertical (1 = upright)"""
        return self.rot()[:, 2, 2]

    def height(self):
        return self.qpos()[:, 2]


def tilt_deg(g):
    """IMU gravity (n, 3) -> (lean forward, lean left) in degrees"""
    fwd = np.degrees(np.arcsin(np.clip(-g[:, 1], -1, 1)))
    left = np.degrees(np.arcsin(np.clip(g[:, 0], -1, 1)))
    return fwd, left


def rates_deg(gyro):
    """body gyro (n, 3) -> (pitch rate forward +, roll rate left +) in deg/s"""
    # body x = left: rotation about +x tips the top toward -y (forward), so forward = +wx
    # body y = back: rotation about +y tips the top toward +x (left), so left = +wy
    return np.degrees(gyro[:, 0]), np.degrees(gyro[:, 1])
