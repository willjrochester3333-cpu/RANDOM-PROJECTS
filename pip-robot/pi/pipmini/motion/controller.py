"""
controller.py - PIP's motion: 50 times a second, decide every servo's angle.

Layers, from the floor up:
- legs: standing balance or walking, from walking model B (the learned network on top of
  model A) or model A on its own;
- upper body: the current gesture clip, plus head tracking (look_at) and the jaw following
  the voice;
- safety: fall detection (tuck the chin, then go limp), "I'm on the floor" until someone
  stands PIP back up, and pick-up detection.

The brain calls walk(), stop(), gesture(), look_at(), set_jaw() and sit(); the controller
reports what happened to the body through pop_events(): fell, upright_again, picked_up, put_down.
"""
import math
import time

import numpy as np

from .. import config as C
from .falls import FallDetector
from .gait import Gait, load_params
from .imu_maths import tilt_and_rates
from .policy import PolicyWalker, POLICY_FILE
from .poses import BODY_POSES, GESTURES, REST_UPPER, Clip

MAX_VX, MAX_WZ = 0.06, 0.4


class Motion:
    def __init__(self, robot, model="auto", gait_params=None):
        self.robot = robot
        use_b = model == "B" or (model == "auto" and POLICY_FILE and __import__("os").path.exists(POLICY_FILE))
        self.model = "B" if use_b else "A"
        self.walker = PolicyWalker(1, gait_params=gait_params) if use_b else None
        self.gait = Gait(1, gait_params if gait_params is not None else load_params()) if not use_b else None
        self.mode = "stand"                  # stand, walk, sit, falling, fallen, held
        self.vx = self.wz = 0.0
        self.clip, self.clip_t, self.clip_name = None, 0.0, None
        self.look = [0.0, 0.0]               # head yaw, head pitch target (deg)
        self.look_goal = None
        self.jaw = 0.0
        self.falls = FallDetector()
        self.events = []
        self.t = 0.0
        self.t_mode = 0.0
        self.upright_for = 0.0
        self.lift_t = 0.0
        self.legs = None
        self.upper = dict(REST_UPPER)

    # ------------------------------------------------------------ commands from the brain
    def walk(self, vx, wz=0.0):
        if self.mode in ("falling", "fallen", "held"):
            return False
        self.vx = float(np.clip(vx, -0.02, MAX_VX))
        self.wz = float(np.clip(wz, -MAX_WZ, MAX_WZ))
        self._set_mode("walk")
        return True

    def stop(self):
        self.vx = self.wz = 0.0
        if self.mode == "walk":
            self._set_mode("stand")

    def gesture(self, name):
        if name not in GESTURES or self.mode in ("falling", "fallen"):
            return False
        self.clip = Clip(GESTURES[name], self.upper)
        self.clip_t, self.clip_name = 0.0, name
        return True

    def busy(self):
        return self.clip is not None

    def look_at(self, yaw, pitch=0.0):
        """turn the head towards (yaw degrees right of the body, pitch degrees up); None to look ahead"""
        self.look_goal = None if yaw is None else (float(np.clip(yaw, -70, 70)), float(np.clip(pitch, -30, 40)))

    def set_jaw(self, level):
        """0..1 loudness of PIP's own voice"""
        self.jaw = float(np.clip(level, 0.0, 1.0))

    def sit(self):
        if self.mode == "stand":
            self._set_mode("sit")

    def stand(self):
        if self.mode == "sit":
            self._set_mode("stand")

    def pop_events(self):
        ev, self.events = self.events, []
        return ev

    def _set_mode(self, m):
        if m != self.mode:
            self.mode, self.t_mode = m, 0.0

    # ------------------------------------------------------------ the 50 Hz tick
    def tick(self, dt=1.0 / C.SERVO_HZ):
        self.t += dt
        self.t_mode += dt
        g, gyro = self.robot.imu.update()
        g, gyro = np.asarray(g, float).reshape(1, 3), np.asarray(gyro, float).reshape(1, 3)
        fwd, left, rp, rr = (float(x[0]) for x in tilt_and_rates(g, gyro))
        tilt = math.hypot(fwd, left)
        p_fall = self.falls.update(fwd, left, rp, rr)
        shake = self.robot.imu.shake() if hasattr(self.robot.imu, "shake") else 0.0

        # ---------------- safety states
        if self.mode in ("stand", "walk", "sit") and p_fall > self.falls.threshold():
            self._set_mode("falling")
            self.events.append("fell")
            self.clip = None
        if self.mode == "falling":
            self._move_pose(BODY_POSES["tuck"], legs=None)
            if self.t_mode > 0.4:
                self.robot.servos.relax()
                self._set_mode("fallen")
            return self.mode
        if self.mode == "fallen":
            self.upright_for = self.upright_for + dt if tilt < 12 else 0.0
            if self.upright_for > 1.0:          # someone stood PIP back up
                self.upright_for = 0.0
                self.falls.reset()
                self._reset_walker()
                self._set_mode("stand")
                self.events.append("upright_again")
            else:
                return self.mode
        # picked up: big jolts while upright and not walking
        if self.mode in ("stand", "sit") and shake > 0.35 and tilt < 35:
            self.lift_t += dt
            if self.lift_t > 0.12:
                self._set_mode("held")
                self.events.append("picked_up")
        else:
            self.lift_t = 0.0
        if self.mode == "held":
            if shake < 0.08 and tilt < 10 and self.t_mode > 1.0:
                self.upright_for += dt
                if self.upright_for > 0.8:
                    self.upright_for = 0.0
                    self._set_mode("stand")
                    self.events.append("put_down")
            else:
                self.upright_for = 0.0

        # ---------------- legs
        walking = self.mode == "walk"
        if self.mode == "sit":
            legs = None
            base = dict(BODY_POSES["sit"])
        else:
            vx, wz = (self.vx, self.wz) if walking else (0.0, 0.0)
            if self.walker is not None:
                out = self.walker.step(dt, vx, wz, g, gyro, walking)
            else:
                out = self.gait.step(dt, vx, wz, fwd, left, rp, rr, walking)
            legs = {j: float(v) for j, v in zip(C.LEG_JOINTS, out[0])}
            base = {}
        # ---------------- upper body
        upper = dict(REST_UPPER)
        upper.update({k: v for k, v in base.items() if k in upper})
        if self.clip is not None:
            self.clip_t += dt
            upper.update(self.clip.at(self.clip_t))
            if self.clip_t >= self.clip.duration:
                self.clip, self.clip_name = None, None
        if self.look_goal is not None or abs(self.look[0]) > 0.5 or abs(self.look[1]) > 0.5:
            goal = self.look_goal or (0.0, 0.0)
            a = min(1.0, dt / 0.15)                           # smooth, quick head turn
            self.look = [self.look[i] + (goal[i] - self.look[i]) * a for i in range(2)]
            upper["head_yaw"] = upper.get("head_yaw", 0.0) - self.look[0]       # the joint turns left for +
            upper["head_pitch"] = upper.get("head_pitch", 0.0) - self.look[1]
        if self.jaw > 0.02:
            upper["jaw"] = max(upper.get("jaw", 0.0), 22.0 * self.jaw)
        self.upper = upper
        self._move_pose(base, legs, upper)
        return self.mode

    def _reset_walker(self):
        if self.walker is not None:
            self.walker.reset()
        else:
            self.gait.reset()

    def _move_pose(self, pose, legs=None, upper=None):
        """expand {'hip_pitch': a} style poses to both sides and send everything"""
        out = {}
        for k, v in pose.items():
            if k in C.JOINTS:
                out[k] = v
            else:
                for s in ("L", "R"):
                    if f"{k}.{s}" in C.JOINTS:
                        out[f"{k}.{s}"] = v
        if legs:
            out.update(legs)
        if upper:
            out.update(upper)
        self.robot.servos.move(out)


def run_forever(motion, hz=C.SERVO_HZ, stop=None):
    """the motion loop: own thread or process, steady 50 Hz"""
    period = 1.0 / hz
    nxt = time.monotonic()
    while stop is None or not stop.is_set():
        motion.tick(period)
        nxt += period
        delay = nxt - time.monotonic()
        if delay > 0:
            time.sleep(delay)
        else:
            nxt = time.monotonic()
