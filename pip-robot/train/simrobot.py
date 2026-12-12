"""
simrobot.py - a whole simulated PIP for testing the complete brain (pi/pipmini/brain.py)

    robot = SimRobot(seed=1)            # or pipmini.hw.open_robot("sim")
    brain = Brain(robot, clock=robot.clock)
    robot.say_to_pip("hey pip walk forward", at=2.0)
    while robot.t < 20: brain.sim_step()

What is simulated:
  body      MuJoCo physics of PIP (pipworld.py: 9 g servos with stall torque and back-EMF, IMU)
  eye       a randomised room (visionsim.py) rendered from the head's real pose; PIP's body
            moves through the room as it walks; people are photos of real faces (LFW) at head
            height, drawn where they stand; simple auto exposure; the camera's frame metadata
  laser     the dot drawn where the beam meets the room (as test_depth.py)
  sonar     rays from the chest in a 24 degree cone
  ears      a microphone stream: room noise, things said to PIP (synthetic voices with room
            echo), and PIP's own voice coming back from its speaker
  leds, speaker, screen: recorded
"""
import math
import os
import sys

os.environ.setdefault("MUJOCO_GL", "egl")         # before mujoco is imported: render without a screen
for _v in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS"):           # as pipmini does on the robot
    os.environ.setdefault(_v, "1")
import numpy as np  # noqa: E402
import mujoco  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "pi"))
sys.path.insert(0, HERE)
from pipmini import config as C  # noqa: E402
from pipmini.hw.mock import MockLeds, MockScreen  # noqa: E402
import pipworld as PW  # noqa: E402

EYE_OFFSET = np.array([0.0, -0.040, 0.024])     # the lens, in the head_yaw body's frame
CHEST_DROP = 0.12                               # sonar sits this far below the eye
FW, FH = C.CAMERA_SIZE
FACE_W = 0.15


def rotz(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.0]])


# ------------------------------------------------------------------------------ parts
class SimServos:
    def __init__(self, robot):
        self.r = robot
        self.targets = {j: 0.0 for j in C.JOINTS}
        self.limp = False

    def move(self, targets, dt=None):
        self.targets.update({k: float(v) for k, v in targets.items() if k in self.targets})
        if self.limp:
            self.r._set_limp(False)
        self.limp = False

    def relax(self):
        self.limp = True
        self.r._set_limp(True)

    def close(self):
        pass


class SimIMU:
    def __init__(self, robot):
        self.r = robot
        self.g = np.array([0.0, 0.0, -1.0])
        self.gyro = np.zeros(3)
        self.acc = np.array([0.0, 0.0, 1.0])

    def update(self):
        m, d = self.r.m, self.r.d
        R = d.xmat[self.r.torso].reshape(3, 3)
        self.g = R.T @ np.array([0.0, 0.0, -1.0])
        self.gyro = d.sensordata[self.r.s_gyro].copy()
        self.acc = d.sensordata[self.r.s_acc] / 9.81
        if self.r.t < self.r.held_until:     # a hand holds PIP: it feels 1 g, not the free fall the
            self.acc = R.T @ np.array([0.0, 0.0, 1.0]) + self.r.rng.normal(0, 0.02, 3)   # pinned body reads
        return self.g, self.gyro

    def lean(self):
        return (math.degrees(math.asin(np.clip(-self.g[1], -1, 1))), math.degrees(math.asin(np.clip(self.g[0], -1, 1))))

    def shake(self):
        return abs(float(np.linalg.norm(self.acc)) - 1.0)


class SimSonar:
    def __init__(self, robot, max_range=4.0):
        self.r, self.max_range = robot, max_range

    def read(self):
        r = self.r
        if r.room is None:
            return None
        pos, R = r.eye_pose()
        fwd = r.body_forward()
        origin = pos - np.array([0, 0, CHEST_DROP])
        side = np.cross(fwd, [0, 0, 1.0])
        best = None
        for az in np.linspace(-12, 12, 7):
            for el in np.linspace(-12, 12, 5):
                a, e = math.radians(az), math.radians(el)
                d = math.cos(e) * (math.cos(a) * fwd + math.sin(a) * side) + math.sin(e) * np.array([0, 0, 1.0])
                dist, _ = r.room.ray(origin, d / np.linalg.norm(d))
                if dist is not None and (best is None or dist < best):
                    best = dist
        if best is None or best > self.max_range or r.rng.random() < 0.03:
            return self.max_range
        return float(best + r.rng.normal(0, 0.003 + 0.01 * best))


class SimLaser:
    def __init__(self, robot):
        self.r = robot
        self.on_from, self.on_until = -1.0, -1.0
        self.pulses = 0
        self.mount = (robot.rng.uniform(-1, 1), robot.rng.uniform(-1, 1))    # crooked by up to 1 degree

    def pulse(self, seconds=0.034):
        self.pulses += 1
        self.on_from = self.r.cam_t
        self.on_until = self.r.cam_t + min(seconds, 0.05)
        return True

    def on(self, t):
        return self.on_from <= t <= self.on_until

    def off(self):
        self.on_until = -1.0


class SimCamera:
    """renders 320 x 240 and scales to 640 x 480 (the Pi's size); exposure like picamera2's"""

    def __init__(self, robot, render_size=(320, 240)):
        self.r = robot
        self.render_size = render_size
        self.k = None                       # auto-exposure multiplier
        self.meta = {}
        self.frames = 0

    def frame(self, fresh=False):
        import cv2
        r = self.r
        r.cam_t += 1 / 30.0
        if r.room is None:
            return np.full((FH, FW, 3), 90, np.uint8)
        pos, R = r.eye_pose()
        r.room.d.mocap_pos[r.room.eye_mocap] = pos
        from visionsim import quat_from_mat
        r.room.d.mocap_quat[r.room.eye_mocap] = quat_from_mat(R)
        r.room.cam = dict(pos=pos, R=R)
        out = r.room.render(size=self.render_size, depth=True)
        rgb = cv2.resize(out["rgb"], (FW, FH), interpolation=cv2.INTER_LINEAR).astype(np.float32)
        depth = cv2.resize(out["depth"], (FW, FH), interpolation=cv2.INTER_NEAREST)
        for p in r.people:
            self._draw_person(rgb, depth, p)
        raw_mean = float(rgb.mean()) + 1e-3
        want = 0.42 * 255 / raw_mean
        self.k = want if self.k is None else self.k * (want / self.k) ** 0.35     # AE settles over a few frames
        k = float(np.clip(self.k, 0.2, 12.0))        # the sensor can only brighten so much (33 ms, max gain)
        rgb *= k
        if r.laser.on(r.cam_t):
            self._draw_dot(rgb, depth, pos, R, k)
        rgb += r.rng.normal(0, 1.5 + 0.6 * math.sqrt(k), rgb.shape)
        self.meta = dict(ExposureTime=int(np.clip(10000 * k, 100, 33000)),
                         AnalogueGain=float(max(1.0, 10000 * k / 33000)))
        self.frames += 1
        return np.clip(rgb, 0, 255).astype(np.uint8)

    def _draw_person(self, rgb, depth, p):
        import cv2
        u, v, z = self.r.room.project(p["head"], FW, FH)
        if z < 0.2 or not (0 <= u < FW and 0 <= v < FH):
            return
        if depth[int(v), int(u)] < z - 0.1:            # something in the way
            return
        size = int(C.CAMERA_FOCAL_PX * FACE_W / z)
        if size < 12 or size > 400:
            return
        face = cv2.resize(p["face"], (size, size), interpolation=cv2.INTER_CUBIC)
        face = np.clip(face[..., None] * np.array([1.0, 0.86, 0.74]) * 255 * 0.45, 0, 255)
        yy, xx = np.mgrid[0:size, 0:size]
        m = ((xx - size / 2) / (size * 0.5)) ** 2 + ((yy - size / 2) / (size * 0.56)) ** 2
        alpha = np.clip((1.15 - m) / 0.3, 0, 1)[..., None]
        x0, y0 = int(u - size / 2), int(v - size / 2)
        xa, ya, xb, yb = max(0, x0), max(0, y0), min(FW, x0 + size), min(FH, y0 + size)
        if xb <= xa or yb <= ya:
            return
        f = face[ya - y0:yb - y0, xa - x0:xb - x0]
        al = alpha[ya - y0:yb - y0, xa - x0:xb - x0]
        roi = rgb[ya:yb, xa:xb]
        # faces get the scene's lighting: scale to the local brightness
        lvl = max(20.0, float(roi.mean())) / 110.0
        rgb[ya:yb, xa:xb] = al * f * lvl + (1 - al) * roi

    def _draw_dot(self, rgb, depth, pos, R, k):
        r = self.r
        yaw, pitch = (math.radians(a) for a in r.laser.mount)
        right, up, fwd = R[:, 0], R[:, 1], -R[:, 2]
        origin = pos + C.LASER_BASELINE_M * C.LASER_SIDE * right
        d = fwd * math.cos(yaw) - right * math.sin(yaw) * C.LASER_SIDE
        d = d * math.cos(pitch) + up * math.sin(pitch)
        d /= np.linalg.norm(d)
        dist, _ = r.room.ray(origin, d)
        if dist is None or dist > 6:
            return
        P = origin + dist * d
        u, v, zc = r.room.project(P, FW, FH)
        if not (0 <= u < FW and 0 <= v < FH) or depth[int(v), int(u)] < zc - 0.03:
            return
        rho = 0.15 + 0.85 * float(np.clip(rgb[int(v), int(u)].mean() / 255.0 / k * 1.5, 0, 1))
        amp = 420 * rho * min(1.0, (1.2 / zc) ** 2) * k ** 0.5
        sig = max(0.7, 0.5 * (C.CAMERA_FOCAL_PX / zc) * (0.002 + 0.001 * zc))
        rr = int(4 * sig) + 2
        ys, xs = np.mgrid[max(0, int(v) - rr):min(FH, int(v) + rr + 1), max(0, int(u) - rr):min(FW, int(u) + rr + 1)]
        g = np.exp(-((xs - u) ** 2 + (ys - v) ** 2) / (2 * sig * sig))
        rgb[ys, xs, 0] += amp * g
        rgb[ys, xs, 1] += 0.18 * amp * g
        rgb[ys, xs, 2] += 0.18 * amp * g
        r.last_laser_truth = float((P - pos) @ fwd)


class SimMic:
    """16 kHz stream in 80 ms blocks, in sim time"""

    def __init__(self, robot, block=1280, noise_level=0.004):
        self.r, self.block = robot, block
        self.rate = C.AUDIO_RATE
        self.noise_level = noise_level
        self.sounds = []                    # (start sample, audio)
        self.pos = 0

    def add(self, audio, at_s):
        self.sounds.append((int(at_s * self.rate), np.asarray(audio, np.float32)))

    def read(self):
        n, p = self.block, self.pos
        out = self.r.rng.normal(0, self.noise_level, n).astype(np.float32)
        keep = []
        for s0, a in self.sounds:
            a0, a1 = max(p, s0), min(p + n, s0 + len(a))
            if a1 > a0:
                out[a0 - p:a1 - p] += a[a0 - s0:a1 - s0]
            if s0 + len(a) > p + n:
                keep.append((s0, a))
        self.sounds = keep
        self.pos += n
        return out


class SimSpeaker:
    """records what PIP says; its sound comes back into the microphone, as on the real robot"""

    def __init__(self, robot, echo=0.25):
        self.r, self.echo = robot, echo
        self.played = []
        self.until = 0.0
        self.level = 0.0

    @property
    def busy(self):
        return self.r.t < self.until

    def play(self, audio, rate, on_level=None, block_s=0.04):
        a = np.asarray(audio, np.float32)
        dur = len(a) / rate
        self.played.append((round(self.r.t, 2), round(dur, 2)))
        self.until = self.r.t + dur
        if self.echo:
            k = C.AUDIO_RATE / rate
            n = int(len(a) * k)
            a16 = np.interp(np.arange(n) / k, np.arange(len(a)), a).astype(np.float32)
            self.r.mic.add(a16 * self.echo, self.r.mic.pos / C.AUDIO_RATE)
        if on_level:
            on_level(0.0)


# ------------------------------------------------------------------------------ the robot
class SimRobot:
    kind = "sim"

    def __init__(self, seed=0, room=True, room_split="test", start=(0.0, 0.0, 0.0), toys=None, people=None,
                 noise_level=0.004):
        self.rng = np.random.default_rng(seed)
        self.m = PW.build_model(None)
        self.d = mujoco.MjData(self.m)
        mujoco.mj_forward(self.m, self.d)
        self.sub = PW.SUB
        self.act = np.array([self.m.actuator(j).id for j in C.JOINTS])
        self.qadr = np.array([self.m.joint(j).qposadr[0] for j in C.JOINTS])
        self.gain0 = self.m.actuator_gainprm[:, 0].copy()
        self.bias0 = self.m.actuator_biasprm[:, :3].copy()
        sens = {self.m.sensor(i).name: (self.m.sensor_adr[i], self.m.sensor_dim[i]) for i in range(self.m.nsensor)}
        self.s_gyro = slice(sens["gyro"][0], sens["gyro"][0] + 3)
        self.s_acc = slice(sens["accel"][0], sens["accel"][0] + 3)
        self.torso = self.m.body("torso").id
        self.head = self.m.body("head_yaw").id
        self.t = 0.0
        self.cam_t = 0.0
        self.held_until, self.held_pose = -1.0, None
        self.start = np.array(start, float)          # where PIP stands in the room: x, y, heading (rad)
        self.room = None
        self.people = []
        self.last_laser_truth = None
        if room:
            import visionsim as V
            self.room = V.Room(self.rng, split=room_split, per_class=(1, 1), size=(320, 240), ss=1)
            self.room.hide_toys()
            self._lfw = None
            for kind, xy in (toys or []):
                self.put_toy(kind, xy)
            for p in (people or []):
                self.add_person(*p)
        self.servos = SimServos(self)
        self.imu = SimIMU(self)
        self.sonar = SimSonar(self)
        self.laser = SimLaser(self)
        self.camera = SimCamera(self)
        self.mic = SimMic(self, noise_level=noise_level)
        self.speaker = SimSpeaker(self)
        self.leds, self.screen = MockLeds(), MockScreen()
        self.missing = {}
        self.said_to = []

    def clock(self):
        return self.t

    def close(self):
        if self.room is not None:
            self.room.close()

    # ---------------------------------------------------------------- physics
    def _set_limp(self, limp):
        if limp:
            self.m.actuator_gainprm[self.act, 0] = 0.0
            self.m.actuator_biasprm[self.act, :3] = 0.0
        else:
            self.m.actuator_gainprm[:, 0] = self.gain0
            self.m.actuator_biasprm[:, :3] = self.bias0

    def step(self, dt=0.02):
        n = max(1, int(round(dt / PW.DT)))
        self.d.ctrl[self.act] = np.radians([self.servos.targets[j] for j in C.JOINTS])
        for _ in range(n):
            if self.t < self.held_until:             # a hand holds the body still
                self.d.qpos[0:7] = self.held_pose
                self.d.qvel[0:6] = 0.0
            mujoco.mj_step(self.m, self.d)
        self.t += n * PW.DT
        self.cam_t = max(self.cam_t, self.t)

    def push(self, dv):
        """a shove: change the torso's velocity (m/s, world x, y)"""
        self.d.qvel[0:2] += dv

    def stand_back_up(self, hold_s=2.0):
        """someone puts PIP back on its feet and holds it steady for a moment"""
        x, y, yaw = self.pose2d()
        mujoco.mj_resetData(self.m, self.d)
        h = self.d.qpos[2]
        self.d.qpos[0:3] = [x, y, h]
        a = yaw                                      # pose2d's heading is the turn about z
        self.d.qpos[3:7] = [math.cos(a / 2), 0, 0, math.sin(a / 2)]
        mujoco.mj_forward(self.m, self.d)
        self.held_pose = self.d.qpos[0:7].copy()
        self.held_until = self.t + hold_s

    def pose2d(self):
        """(x, y, heading) of the torso on the physics floor; heading 0 = facing -y"""
        R = self.d.xmat[self.torso].reshape(3, 3)
        fwd = -R[:, 1]
        return float(self.d.xpos[self.torso][0]), float(self.d.xpos[self.torso][1]), math.atan2(fwd[0], -fwd[1])

    def upright(self):
        return float(self.d.xmat[self.torso].reshape(3, 3)[2, 2])

    # ---------------------------------------------------------------- physics floor -> room
    def to_room(self, p):
        x0, y0, a0 = self.start
        return rotz(a0) @ np.asarray(p, float) + np.array([x0, y0, 0.0])

    def eye_pose(self):
        """(position, camera R: columns right, up, back) in the room"""
        Rh = self.d.xmat[self.head].reshape(3, 3)
        pos = self.d.xpos[self.head] + Rh @ EYE_OFFSET
        Rc = np.stack([-Rh[:, 0], Rh[:, 2], Rh[:, 1]], 1)
        Rz = rotz(self.start[2])
        return self.to_room(pos), Rz @ Rc

    def body_forward(self):
        R = self.d.xmat[self.torso].reshape(3, 3)
        f = rotz(self.start[2]) @ (-R[:, 1])
        f[2] = 0.0
        return f / (np.linalg.norm(f) + 1e-9)

    def room_point_ahead(self, dist, side=0.0):
        """a floor point dist metres ahead of PIP (and side metres to its right)"""
        pos, _ = self.eye_pose()
        f = self.body_forward()
        right = np.cross(f, [0, 0, 1.0])
        p = pos + dist * f + side * right
        p[2] = 0.0
        return p

    # ---------------------------------------------------------------- arranging the world
    def put_toy(self, kind, xy, yaw=None):
        room = self.room
        for t in room.toys:
            if t["kind"] == kind:
                room.place(t, np.asarray(xy[:2], float), self.rng.uniform(-math.pi, math.pi) if yaw is None else yaw)
                return t
        raise KeyError(kind)

    def hide_toys(self):
        self.room.hide_toys()

    def add_person(self, xy, head_z=1.1, face=None):
        if self._lfw is None:
            from skimage import data as sd
            self._lfw = sd.lfw_subset()[:100]
        f = self._lfw[int(self.rng.integers(0, 100)) if face is None else face]
        p = dict(head=np.array([xy[0], xy[1], head_z]), face=f)
        self.people.append(p)
        return p

    def lights(self, k):
        """room light level (1 = as built; 0.05 = lights off)"""
        m = self.room.m
        if not hasattr(self, "_light0"):
            self._light0 = (m.light_diffuse.copy(), m.light_ambient.copy(), m.vis.headlight.diffuse.copy(),
                            m.vis.headlight.ambient.copy())
        d0, a0, hd0, ha0 = self._light0
        m.light_diffuse[:] = d0 * k
        m.light_ambient[:] = a0 * k
        m.vis.headlight.diffuse[:] = hd0 * k
        m.vis.headlight.ambient[:] = ha0 * k

    def say_to_pip(self, text, at=None, voice=None, loudness=0.35, snr_db=25):
        """somebody speaks to PIP; returns the clip length (s)"""
        import voicesim as VS
        rng = self.rng
        for k in range(5):
            e, v, p, s = voice if voice is not None and k < 2 else VS.random_voice(rng, "test")
            a = VS.synth(text, e, v, p, s)
            if a is not None:
                break
        a = VS.room(VS.trim(a), rng)
        a = a / (np.abs(a).max() + 1e-9) * loudness
        at = self.t if at is None else at
        self.mic.add(a, at)
        self.said_to.append((round(at, 2), text))
        return len(a) / C.AUDIO_RATE


def free_start(room, rng, clear=1.2, tries=200):
    """a spot and heading in the room with nothing in the way for `clear` metres ahead"""
    hx, hy = room.half
    for _ in range(tries):
        x, y = rng.uniform(-hx * 0.5, hx * 0.5), rng.uniform(-hy * 0.5, hy * 0.5)
        if not all(np.linalg.norm(np.array([x, y]) - c) > r + 0.3 for c, r in room.keepout):
            continue
        a = rng.uniform(-math.pi, math.pi)
        f = np.array([math.sin(a), -math.cos(a), 0.0])           # heading a: facing -y turned by a
        ok = True
        for z in (0.05, 0.15, 0.27):
            dist, _ = room.ray(np.array([x, y, z]), f, toys=False)
            if dist is not None and dist < clear:
                ok = False
        if ok:
            return x, y, a
    return 0.0, 0.0, 0.0
