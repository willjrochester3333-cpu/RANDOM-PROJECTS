"""
test_walk.py - walking model A (step pattern + IMU feedback) against model B (A plus the PPO
network's corrections), on randomised simulated PIPs the models never trained on.

Every robot gets one command for 10 s while PIP gestures with its head and arms now and then
and gets an occasional small shove, as in training.  The same robots (same randomisation, same
gestures and shoves) are used for both models.

    python3 test_walk.py            # writes pi/models/walk_test.json
"""
import argparse
import json
import os
import time

import numpy as np

from train_walk_ppo import WalkEnv, EP_STEPS
from pipmini import config as C
from pipmini.motion.policy import MLP, POLICY_FILE

COMMANDS = [("stand", 0.0, 0.0, False), ("march on the spot", 0.0, 0.0, True), ("walk 2 cm/s", 0.02, 0.0, True),
            ("walk 4 cm/s", 0.04, 0.0, True), ("walk 6 cm/s", 0.06, 0.0, True), ("turn left", 0.0, 0.3, True),
            ("turn right", 0.0, -0.3, True), ("walk and turn", 0.03, 0.2, True)]


class FixedEnv(WalkEnv):
    def __init__(self, per, nthread, seed, scale, gestures=True):
        super().__init__(per * len(COMMANDS), nthread, seed, scale)
        self.per, self.gestures = per, gestures

    def new_commands(self, idx):
        for i in idx:
            _, vx, wz, walking = COMMANDS[i // self.per]
            self.vx[i], self.wz[i], self.walking[i] = vx, wz, walking
        self.next_cmd[idx] = 10 ** 9

    def step(self, act):
        if not self.gestures:
            self.upper_goal[:] = 0.0
        return super().step(act)


def run(model, per, seed, scale, gestures, threads):
    env = FixedEnv(per, threads, seed, scale, gestures)
    env.w.scale = scale
    env.reset()
    n = env.n
    alive = np.ones(n, bool)
    v_sum, w_sum, cnt = np.zeros(n), np.zeros(n), np.zeros(n)
    for k in range(EP_STEPS):
        o = env.obs()
        act = model(o) if model is not None else np.zeros((n, 10), np.float32)
        _, fell, _ = env.step(act)
        alive &= ~fell
        if k >= EP_STEPS // 3:
            f, l, w = env.w.heading_velocity()
            v_sum += f * alive
            w_sum += w * alive
            cnt += alive
    out = {}
    for j, (name, vx, wz, _) in enumerate(COMMANDS):
        s = slice(j * per, (j + 1) * per)
        c = np.maximum(cnt[s], 1)
        out[name] = dict(stayed_up=round(float(alive[s].mean()), 3),
                         speed_cm_s=round(float((v_sum[s] / c).mean() * 100), 2),
                         turn_rad_s=round(float((w_sum[s] / c).mean()), 3))
    out["all"] = dict(stayed_up=round(float(alive.mean()), 3))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--per", type=int, default=24, help="robots per command")
    ap.add_argument("--threads", type=int, default=3)
    ap.add_argument("--policy", default=POLICY_FILE)
    ap.add_argument("--out", default=os.path.join(C.MODELS, "walk_test.json"))
    args = ap.parse_args()
    t0 = time.time()
    net = MLP(args.policy)
    models = {"A": None, "B": net}
    res = {}
    for scale in (0.6, 1.0):
        for gestures in (False, True):
            key = f"scale {scale} {'with' if gestures else 'without'} gestures"
            res[key] = {}
            for name, m in models.items():
                res[key][name] = run(m, args.per, 1234, scale, gestures, args.threads)
                print(key, name, json.dumps(res[key][name]["all"]),
                      {k: v["stayed_up"] for k, v in res[key][name].items() if k != "all"},
                      f"({time.time() - t0:.0f}s)", flush=True)
    out = dict(test="train/test_walk.py: walking models A and B on unseen randomised robots, 10 s per command, "
                    "with occasional small shoves", robots_per_command=args.per, results=res,
               minutes=round((time.time() - t0) / 60, 1))
    path = args.out
    with open(path, "w") as f:
        json.dump(out, f, indent=1)
    print("saved", path)


if __name__ == "__main__":
    main()
