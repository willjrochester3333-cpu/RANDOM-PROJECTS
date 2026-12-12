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
import json
import math
import os
import time

import numpy as np

from .. import config as C
from .falls import FallDetector
from .gait import Gait, load_params
from .imu_maths import tilt_and_rates
from .policy import PolicyWalker, POLICY_FILE
from .poses import BODY_POSES, GESTURES, REST_UPPER, Clip

MAX_VX, MAX_WZ = 0.06, 0.4
HOLD_K, HOLD_MAX = 1.5, 0.2         # walking straight with model B: steer back (rad/s per rad, at most)
HEAD_UP_MAX, HEAD_DOWN_MAX, HEAD_YAW_MAX = 45.0, 60.0, 80.0    # deg: head + neck together
# while stepping, arm and head-nod gestures are played half as big: on the walking test
# (train/test_walk.py, model A, widest build variation) that took the share of PIPs still up
# after 10 s of walking with gestures from 34% to 61%.  Head turns (looking about) stay full size.
GENTLE_WHILE_WALKING = 0.5
GENTLE_JOINTS = ("neck_pitch", "head_pitch", "arm.L", "arm.R")
POSES_FILE = os.path.join(C.MODELS, "poses.json")


SIT_DEFAULT = {"depth_m": 0.04, "upper": {"head_pitch": 15.0}}


def load_sit():
    """how low to sit, the head/arm pose while sitting, and how long to take getting there.
    train/tune_poses.py finds these by trial in the randomised simulation (sitting = a crouch
    with the standing balance loop still running)."""
    sit, secs = dict(SIT_DEFAULT), 1.5
    try:
        with open(POSES_FILE) as f:
            m = json.load(f)
        if "depth_m" in m["sit"]:
            sit = {"depth_m": float(m["sit"]["depth_m"]), "upper": dict(m["sit"].get("upper", {}))}
            secs = float(m["transition_s"])
    except (OSError, ValueError, KeyError, TypeError):
        pass
    return sit, secs


class Motion:
    def __init__(self, robot, model="auto", gait_params=None):
        self.robot = robot
        # "auto" is model A, the simpler one and the most tested.  B (--walk B) walks faster and falls
        # less (models/walk_test.json), and retrained, with the heading hold below, it did as well as A
        # in the whole-brain test (models/brain_test_walkB.json), though it wanders more
        use_b = model == "B" and POLICY_FILE and __import__("os").path.exists(POLICY_FILE)
        self.model = "B" if use_b else "A"
        self.walker = PolicyWalker(1, gait_params=gait_params) if use_b else None
        self.gait = Gait(1, gait_params if gait_params is not None else load_params()) if not use_b else None
        self.mode = "stand"                  # stand, walk, sit, rise, falling, fallen, held
        self.vx = self.wz = 0.0
        self.clip, self.clip_t, self.clip_name = None, 0.0, None
        self.look = [0.0, 0.0]               # head yaw, head pitch target (deg)
        self.look_goal = None
        self.heading = 0.0                   # degrees turned left since start (from the gyro), for
        #                                      keeping track of where things are while PIP turns
        self.hold = None                     # the heading to keep while walking straight (model B)
        self.jaw = 0.0
        self.falls = FallDetector()
        self.events = []
        self.t = 0.0
        self.t_mode = 0.0
        self.upright_for = 0.0
        self.lift_t = 0.0
        self.acc_s = None                    # accelerometer, smoothed (g), and gyro speed, smoothed (rad/s):
        self.gyro_s = 0.0                    # standing on the floor they're calm; in someone's hands they aren't
        self.legs = None
        self.upper = dict(REST_UPPER)
        self.upper_base = dict(REST_UPPER)      # the upper body before head aim and jaw are added
        self.sit_cfg, self.sit_s = load_sit()
        self.sit_k = 0.0                     # 0 standing .. 1 sitting (moves smoothly)
        self.after_rise = None               # a walk asked for while sitting starts once up

    # ------------------------------------------------------------ commands from the brain
    def walk(self, vx, wz=0.0):
        if self.mode in ("falling", "fallen", "held"):
            return False
        vx, wz = float(np.clip(vx, -0.02, MAX_VX)), float(np.clip(wz, -MAX_WZ, MAX_WZ))
        if self.mode in ("sit", "rise"):            # get up first, then go
            self.after_rise = (vx, wz)
            self.stand()
            return True
        self.vx, self.wz = vx, wz
        self._set_mode("walk")
        return True

    def stop(self):
        self.vx = self.wz = 0.0
        self.after_rise = None
        if self.mode == "walk":
            self._set_mode("stand")

    def gesture(self, name):
        if name not in GESTURES or self.mode in ("falling", "fallen"):
            return False
        # start from the pose without the head aim and the talking jaw: those are added on top of the
        # clip every tick, so starting from self.upper would add them twice (a wave while looking up at
        # a face put the head 44 degrees up instead of 22, and PIP fell over backwards)
        self.clip = Clip(GESTURES[name], self.upper_base)
        self.clip_t, self.clip_name = 0.0, name
        return True

    def busy(self):
        return self.clip is not None

    def cancel_gesture(self):
        """stop the gesture where it is: the head stays pointing the same way, then look_at takes over"""
        if self.clip is not None:
            self.look = list(self.head_direction())
            self.clip, self.clip_name = None, None

    def look_at(self, yaw, pitch=0.0):
        """turn the head towards (yaw degrees right of the body, pitch degrees up); None to look ahead"""
        self.look_goal = None if yaw is None else (float(np.clip(yaw, -70, 70)), float(np.clip(pitch, -45, 40)))

    def head_direction(self):
        """where the eye points now, from the last servo command: (degrees right, degrees up) of the
        body.  Includes gestures (a look-around swings the head too), not just look_at."""
        u = self.upper
        return -u.get("head_yaw", 0.0), -(u.get("head_pitch", 0.0) + u.get("neck_pitch", 0.0))

    def set_jaw(self, level):
        """0..1 loudness of PIP's own voice"""
        self.jaw = float(np.clip(level, 0.0, 1.0))

    def sit(self):
        if self.mode in ("stand", "walk", "rise"):
            self.vx = self.wz = 0.0
            self._set_mode("sit")

    def stand(self):
        if self.mode == "sit":
            self._set_mode("rise")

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
        self.heading += math.degrees(float(gyro[0, 2])) * dt          # body z is up: + = turning left
        # true angle from upright (0..180): the leans above read ~0 when PIP is upside down
        tilt = math.degrees(math.acos(max(-1.0, min(1.0, -float(g[0, 2])))))
        p_fall = self.falls.update(fwd, left, rp, rr)
        shake = self.robot.imu.shake() if hasattr(self.robot.imu, "shake") else 0.0
        k = min(1.0, dt / 0.3)
        acc = getattr(self.robot.imu, "acc", None)
        if acc is not None:
            acc = np.asarray(acc, float).reshape(3)
            self.acc_s = acc.copy() if self.acc_s is None else self.acc_s + (acc - self.acc_s) * k
            calm = abs(float(np.linalg.norm(self.acc_s)) - 1.0)     # servo wobble averages out
        else:
            calm = shake
        self.gyro_s += (float(np.linalg.norm(gyro)) - self.gyro_s) * k

        # ---------------- safety states
        if self.mode in ("stand", "walk", "sit", "rise") and p_fall > self.falls.threshold():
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
            # put down: upright and calm for 0.8 s.  (The raw jolt reading wobbles by up to 0.18 g
            # while PIP just stands there, so it once kept PIP "held" on the floor for good.)
            if calm < 0.05 and self.gyro_s < 0.35 and tilt < 10 and self.t_mode > 1.0:
                self.upright_for += dt
                if self.upright_for > 0.8:
                    self.upright_for = 0.0
                    self._set_mode("stand")
                    self.events.append("put_down")
            else:
                self.upright_for = 0.0

        # ---------------- legs
        walking = self.mode == "walk"
        depth, base = 0.0, {}
        if self.mode in ("sit", "rise"):
            # crouch down (or back up) smoothly over sit_s seconds; the balance loop keeps running
            step = dt / max(self.sit_s, 0.1)
            self.sit_k = min(1.0, self.sit_k + step) if self.mode == "sit" else max(0.0, self.sit_k - step)
            s = 0.5 - 0.5 * math.cos(math.pi * self.sit_k)
            depth = self.sit_cfg["depth_m"] * s
            base = {k: v * s for k, v in self.sit_cfg["upper"].items()}
            if self.mode == "rise" and self.sit_k <= 0.0:
                self._reset_walker()
                self._set_mode("stand")
                if self.after_rise is not None:
                    self.vx, self.wz = self.after_rise
                    self.after_rise = None
                    self._set_mode("walk")
            walking = False
        vx, wz = (self.vx, self.wz) if walking else (0.0, 0.0)
        if self.walker is not None and walking and wz == 0.0 and vx != 0.0:
            # model B drifts to one side when told to walk straight, so keep the heading the gyro
            # had when the straight walk began.  (Model A barely drifts, or turns, so it goes as is.)
            if self.hold is None:
                self.hold = self.heading
            wz = float(np.clip(HOLD_K * math.radians(self.hold - self.heading), -HOLD_MAX, HOLD_MAX))
        else:
            self.hold = None
        if self.walker is not None:
            out = self.walker.step(dt, vx, wz, g, gyro, walking, depth)
        else:
            out = self.gait.step(dt, vx, wz, fwd, left, rp, rr, walking, depth)
        legs = {j: float(v) for j, v in zip(C.LEG_JOINTS, out[0])}
        # ---------------- upper body
        upper = dict(REST_UPPER)
        upper.update({k: v for k, v in base.items() if k in upper})
        if self.clip is not None:
            self.clip_t += dt
            pose = self.clip.at(self.clip_t)
            if walking:
                k = GENTLE_WHILE_WALKING
                pose = {j: (REST_UPPER.get(j, 0.0) + k * (v - REST_UPPER.get(j, 0.0)) if j in GENTLE_JOINTS else v)
                        for j, v in pose.items()}
            upper.update(pose)
            if self.clip_t >= self.clip.duration:
                self.clip, self.clip_name = None, None
        self.upper_base = dict(upper)
        if self.look_goal is not None or abs(self.look[0]) > 0.5 or abs(self.look[1]) > 0.5:
            goal = self.look_goal or (0.0, 0.0)
            a = min(1.0, dt / 0.15)                           # smooth, quick head turn
            self.look = [self.look[i] + (goal[i] - self.look[i]) * a for i in range(2)]
            upper["head_yaw"] = upper.get("head_yaw", 0.0) - self.look[0]       # the joint turns left for +
            upper["head_pitch"] = upper.get("head_pitch", 0.0) - self.look[1]
        if self.jaw > 0.02:
            upper["jaw"] = max(upper.get("jaw", 0.0), 22.0 * self.jaw)
        # however gestures and looking add up, keep the head where it can't tip PIP over
        tip = upper.get("head_pitch", 0.0) + upper.get("neck_pitch", 0.0)       # + = down
        if self.mode not in ("falling", "fallen") and not -HEAD_UP_MAX <= tip <= HEAD_DOWN_MAX:
            upper["head_pitch"] = upper.get("head_pitch", 0.0) + (min(HEAD_DOWN_MAX, max(-HEAD_UP_MAX, tip)) - tip)
        upper["head_yaw"] = max(-HEAD_YAW_MAX, min(HEAD_YAW_MAX, upper.get("head_yaw", 0.0)))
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
