"""
gait.py - walking model A: a rhythmic step pattern with balance feedback from the IMU.

A clock ticks through each step cycle.  In every cycle each foot lifts and swings forward
once (the left in the first half, the right in the second), the hips sway the body over the
foot that stays down, and the hip-yaw servos twist the legs to turn.  The IMU's lean and
turn rate trim the sway and the ankles.  The 17 numbers in PARAMS shape it; train/tune_gait.py
finds them by trial and error in the 3-D simulation and saves them to models/gait.json.

Vectorised with NumPy so the same code drives one robot on the Pi or hundreds in training.
"""
import json
import math
import os

import numpy as np

from .. import config as C
from .kinematics import T0, S0, REST

# name: (low, high, default)
PARAMS = {
    "freq": (0.8, 2.5, 1.8),          # step cycles per second (two steps per cycle)
    "swing": (0.25, 0.5, 0.40),       # share of a cycle each foot is in the air
    "lift": (0.006, 0.020, 0.008),    # foot lift (m)
    "crouch": (0.0, 0.020, 0.018),    # how far the body sinks while walking (m)
    "sway": (3.0, 16.0, 6.0),         # sideways sway at the hips (deg)
    "sway_lag": (-0.25, 0.25, 0.15),  # sway timing against the steps (cycles)
    "stride_gain": (0.8, 2.5, 1.0),   # step length per commanded speed
    "turn_gain": (0.5, 2.5, 1.0),     # leg twist per commanded turn rate
    "turn_diff": (0.0, 2.0, 1.0),     # longer steps on the outside of a turn
    "lean": (-10.0, 10.0, -7.0),      # body lean forward (deg)
    "ankle_off": (-10.0, 10.0, -3.0), # ankle trim (deg, + = toes down)
    "k_roll": (-1.5, 1.5, -0.2),      # sway change per degree of sideways lean
    "k_roll_d": (-0.3, 0.3, 0.0),     # ... per deg/s of roll rate
    "k_pitch": (-1.5, 1.5, 1.4),      # ankle change per degree of forward lean
    "k_pitch_d": (-0.3, 0.3, 0.0),    # ... per deg/s of pitch rate
    "k_hip": (-1.5, 1.5, 0.4),        # hip pitch change per degree of forward lean
    "swing_out": (0.0, 6.0, 2.0),     # swing leg tilted outwards (deg)
}
NAMES = list(PARAMS)
LO = np.array([PARAMS[k][0] for k in NAMES])
HI = np.array([PARAMS[k][1] for k in NAMES])
DEFAULT = np.array([PARAMS[k][2] for k in NAMES])
GAIT_FILE = os.path.join(C.MODELS, "gait.json")

L1, L2 = math.hypot(*T0), math.hypot(*S0)
_ANG_T0, _ANG_S0 = math.atan2(T0[1], T0[0]), math.atan2(S0[1], S0[0])


def leg_ik_np(fwd, up, torso_pitch_deg):
    """vectorised kinematics.leg_ik: arrays in, (hip_pitch, knee, ankle) in degrees out"""
    ty, tz = REST[0] - fwd, REST[1] + up
    d = np.clip(np.hypot(ty, tz), abs(L1 - L2) + 1e-4, L1 + L2 - 1e-4)
    beta = np.arccos(np.clip((d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2), -1.0, 1.0))
    knee = -beta - (_ANG_S0 - _ANG_T0)
    ry = T0[0] + S0[0] * np.cos(knee) - S0[1] * np.sin(knee)
    rz = T0[1] + S0[0] * np.sin(knee) + S0[1] * np.cos(knee)
    th = np.arctan2(tz, ty) - np.arctan2(rz, ry)
    th_d, kn_d = np.degrees(th), np.degrees(knee)
    return th_d - torso_pitch_deg, kn_d, -(th_d + kn_d)


def load_params(path=GAIT_FILE):
    if os.path.exists(path):
        with open(path) as f:
            p = json.load(f)["params"]
        return np.array([p.get(k, PARAMS[k][2]) for k in NAMES])
    return DEFAULT.copy()


class Gait:
    """step pattern for n robots at once.  params: (len(NAMES),) or (n, len(NAMES)) array"""

    def __init__(self, n=1, params=None):
        self.n = n
        self.set_params(load_params() if params is None else params)
        self.phase = np.zeros(n)
        self.amp = np.zeros(n)            # 0 = standing, ramps to 1 over one cycle when walking

    def set_params(self, params):
        p = np.broadcast_to(np.asarray(params, dtype=float), (self.n, len(NAMES)))
        self.p = {k: p[:, i].copy() for i, k in enumerate(NAMES)}

    def reset(self, idx=None):
        idx = slice(None) if idx is None else idx
        self.phase[idx] = 0.0
        self.amp[idx] = 0.0

    def step(self, dt, vx, wz, lean_fwd=0.0, lean_left=0.0, rate_pitch=0.0, rate_roll=0.0, walking=True,
             depth=0.0):
        """advance the clock by dt (s) and return leg targets (n, 10) in degrees, in
        config.LEG_JOINTS order.  vx: forward speed (m/s); wz: turn rate (rad/s, + = left);
        lean_fwd, lean_left (deg) and rate_pitch, rate_roll (deg/s, + = tipping forward / left)
        from the IMU.  walking: False lets the steps die away to standing.  depth (m): lower
        the body by bending the legs (sitting), with the same balance feedback as standing."""
        p = self.p
        depth = np.broadcast_to(np.asarray(depth, dtype=float), (self.n,))
        vx = np.broadcast_to(np.asarray(vx, dtype=float), (self.n,))
        wz = np.broadcast_to(np.asarray(wz, dtype=float), (self.n,))
        walking = np.broadcast_to(np.asarray(walking), (self.n,))
        f = p["freq"]
        target_amp = np.where(walking, 1.0, 0.0)
        self.amp += np.clip(target_amp - self.amp, -f * dt, f * dt)
        moving = self.amp > 1e-3
        self.phase = np.where(moving, (self.phase + f * dt) % 1.0, 0.0)
        a, s = self.amp, p["swing"]

        stride = p["stride_gain"] * vx * (1.0 - s) / f            # foot travel per stance (m)
        twist = np.degrees(p["turn_gain"] * wz * (1.0 - s) / f)  # leg twist per stance (deg)
        out = np.zeros((self.n, 10))
        lean = p["lean"] * a
        sway = -p["sway"] * a * np.sin(2 * np.pi * (self.phase - p["sway_lag"]))
        sway = sway - p["k_roll"] * lean_left - p["k_roll_d"] * rate_roll
        half_width = 0.5 * (C.FOOT["inner_x"] + C.FOOT["outer_x"])
        diff = p["turn_diff"] * wz * half_width * (1.0 - s) / f          # outside foot steps further
        for side, off, sign in (("L", 0.0, 1.0), ("R", 0.5, -1.0)):
            psi = (self.phase + off) % 1.0
            in_swing = (psi < s) & moving
            u = np.clip(psi / s, 0.0, 1.0)                       # swing progress
            v = np.clip((psi - s) / (1.0 - s), 0.0, 1.0)         # stance progress
            fwd = np.where(in_swing, -0.5 + u - np.sin(2 * np.pi * u) / (2 * np.pi), 0.5 - v)
            up = np.where(in_swing, p["lift"] * 0.5 * (1 - np.cos(2 * np.pi * u)), 0.0) * a
            yaw = np.where(in_swing, -0.5 + u - np.sin(2 * np.pi * u) / (2 * np.pi), 0.5 - v)
            hp, kn, an = leg_ik_np(fwd * (stride + sign * -diff) * a, up + p["crouch"] * a + depth, lean)
            hp = hp + p["k_hip"] * lean_fwd
            an = an + p["ankle_off"] * a + p["k_pitch"] * lean_fwd + p["k_pitch_d"] * rate_pitch
            # hip roll: + sway shifts the body to its left (L joint -sway, R joint +sway);
            # the swing leg also tilts outwards a little
            out_tilt = np.where(in_swing, p["swing_out"] * a * np.sin(np.pi * u), 0.0)
            roll = -sign * sway + out_tilt
            j0 = 0 if side == "L" else 5
            out[:, j0 + 0] = -sign * yaw * twist * a          # hip_yaw (mirrored axes)
            out[:, j0 + 1] = roll
            out[:, j0 + 2] = hp
            out[:, j0 + 3] = kn
            out[:, j0 + 4] = an
        return out
