"""
falls.py - spot a fall early enough to protect the head, and spot being picked up.

Two models:
- "rule": a hand-set threshold on lean and lean rate (the fallback);
- "learned": logistic regression on the last quarter-second of IMU readings, trained on
  thousands of simulated shoves, trips and recoveries (train/train_fall_detector.py).  It
  predicts "this is going to end on the floor" while PIP is still only leaning.

When a fall is coming, the motion controller tucks the chin (the head is the heaviest part and
the camera is in it) and then lets the leg servos go limp so their gears survive the landing.
"""
import json
import math
import os
from collections import deque

import numpy as np

from .. import config as C

FALL_FILE = os.path.join(C.MODELS, "fall_detector.json")
HIST = 12                     # samples of history (0.24 s at 50 Hz)


def features(hist):
    """hist: list of (lean_fwd, lean_left, rate_fwd, rate_left) in deg, deg/s, newest last"""
    h = np.array(hist, float)
    tilt = np.hypot(h[:, 0], h[:, 1])
    # rate of tilt *away* from upright
    rate = (h[:, 0] * h[:, 2] + h[:, 1] * h[:, 3]) / np.maximum(tilt, 1.0)
    return np.array([tilt[-1] / 30.0, rate[-1] / 100.0, tilt[-1] * max(rate[-1], 0) / 3000.0,
                     (tilt[-1] - tilt[0]) / 20.0, np.abs(h[-1, 2:]).max() / 100.0,
                     tilt.max() / 30.0, rate.mean() / 100.0], float)


class FallDetector:
    def __init__(self, path=FALL_FILE, kind="auto"):
        self.hist = deque(maxlen=HIST)
        self.model = None
        if kind in ("auto", "learned") and path and os.path.exists(path):
            with open(path) as f:
                self.model = json.load(f)
        self.kind = "learned" if self.model else "rule"

    def reset(self):
        self.hist.clear()

    def update(self, lean_fwd, lean_left, rate_fwd, rate_left):
        """add one IMU sample; returns the chance (0..1) that PIP is going over"""
        self.hist.append((lean_fwd, lean_left, rate_fwd, rate_left))
        if len(self.hist) < HIST:
            return 0.0
        if self.kind == "learned":
            x = features(self.hist)
            z = float(np.dot(self.model["w"], (x - self.model["mean"]) / self.model["std"]) + self.model["b"])
            return 1.0 / (1.0 + math.exp(-z))
        return rule(self.hist)

    def threshold(self):
        return self.model["threshold"] if self.model else 0.5


def rule(hist):
    tilt = math.hypot(hist[-1][0], hist[-1][1])
    t0 = math.hypot(hist[-4][0], hist[-4][1])
    rate = (tilt - t0) / (3 * 0.02)
    if tilt > 30 or (tilt > 15 and rate > 60):
        return 1.0
    return 0.0
