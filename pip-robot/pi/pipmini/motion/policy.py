"""
policy.py - walking model B: a small neural network trained by reinforcement learning.

The network sits on top of walking model A (gait.py).  Every 20 ms it reads what PIP can feel
(which way is down, how fast it is turning, the step clock, the command and its own last
output) and adds a correction to each leg servo's target.  It learned those corrections in
the randomised simulation (train/train_walk_ppo.py) by falling over thousands of times.

It needs only NumPy: the weights are a small .npz file in pi/models/.
"""
import os

import numpy as np

from .. import config as C
from .gait import Gait

# PIP_WALK_POLICY=path tries another walking network (from train/train_walk_ppo.py) without
# replacing the installed one
POLICY_FILE = os.environ.get("PIP_WALK_POLICY") or os.path.join(C.MODELS, "walk_policy.npz")
OBS_SIZE = 21
ACT_SCALE = 12.0               # deg: the network's +-1 output is +-12 deg on each leg servo


def observe(grav, gyro, phase, vx, wz, last_action, amp):
    """the network's inputs (n, OBS_SIZE).  grav: IMU gravity in body axes (n, 3); gyro: rad/s
    (n, 3); phase: step clock 0..1 (n,); vx (m/s), wz (rad/s): command; last_action (n, 10);
    amp: gait amplitude 0..1 (n,)"""
    n = len(grav)
    return np.concatenate([
        grav, gyro * 0.25,
        np.stack([np.sin(2 * np.pi * phase), np.cos(2 * np.pi * phase), amp], 1),
        np.stack([np.broadcast_to(vx, (n,)) * 20.0, np.broadcast_to(wz, (n,)) * 2.0], 1),
        last_action], axis=1).astype(np.float32)


class MLP:
    """tanh network: obs -> mean action, with the observation normaliser baked in"""

    def __init__(self, path=POLICY_FILE):
        z = np.load(path)
        self.mu, self.sd = z["obs_mean"], z["obs_std"]
        self.W = [z[f"w{i}"] for i in range(int(z["layers"]))]
        self.b = [z[f"b{i}"] for i in range(int(z["layers"]))]

    def __call__(self, obs):
        h = np.clip((obs - self.mu) / self.sd, -5.0, 5.0)
        for i, (w, b) in enumerate(zip(self.W, self.b)):
            h = h @ w + b
            if i < len(self.W) - 1:
                h = np.tanh(h)
        return np.clip(h, -1.0, 1.0)


class PolicyWalker:
    """model A's step pattern plus model B's learned corrections, for n robots"""

    def __init__(self, n=1, path=POLICY_FILE, gait_params=None):
        self.gait = Gait(n, gait_params)
        self.net = MLP(path) if path and os.path.exists(path) else None
        self.last = np.zeros((n, 10), np.float32)

    def reset(self, idx=None):
        self.gait.reset(idx)
        if idx is None:
            self.last[:] = 0.0
        else:
            self.last[idx] = 0.0

    def step(self, dt, vx, wz, grav, gyro, walking=True, depth=0.0):
        from .imu_maths import tilt_and_rates
        fwd, left, rp, rr = tilt_and_rates(grav, gyro)
        base = self.gait.step(dt, vx, wz, fwd, left, rp, rr, walking, depth)
        if self.net is None or np.any(np.asarray(depth) > 0.002):
            return base          # model B learned on a standing-height body: sitting uses A's balance
        obs = observe(grav, gyro, self.gait.phase, vx, wz, self.last, self.gait.amp)
        act = self.net(obs)
        self.last = act.astype(np.float32)
        return base + ACT_SCALE * act
