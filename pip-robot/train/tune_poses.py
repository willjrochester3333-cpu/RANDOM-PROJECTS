"""
tune_poses.py - find a sitting pose (and how fast to get into it) that PIP doesn't fall out of

The first sit pose was written by hand and the full-brain simulation showed PIP toppling over
whenever it sat down (to sleep, or when told to).  Here CMA-ES tries sitting poses on many
slightly different simulated PIPs (pipworld.py, domain randomisation as for the gait) and keeps
what works.  Each try:

    stand 0.5 s -> lower into the pose over T s -> sit 3 s -> rise over T s -> stand 1.5 s

Score per robot: stayed up the whole time (most), how far the body came down while sitting
(a real sit, about 4 cm), little servo strain while sitting (it is meant to be restful), and
standing well again afterwards.

    python3 tune_poses.py --gens 16 --robots 32
writes pi/models/poses.json (read by pi/pipmini/motion/controller.py).
"""
import argparse
import json
import math
import os
import time

import numpy as np

import pipworld as PW
from pipworld import C

KEYS = ["hip_pitch", "knee", "ankle", "neck_pitch", "head_pitch", "arm"]
LO = np.array([-100, -120, -60, -10, -40, -20, 0.6])
HI = np.array([40, 40, 100, 60, 40, 90, 2.5])
# second search space: a crouch worked out from the leg geometry (feet stay flat on the floor):
# how far the hips come down (m), feet forward of the hips (m), body lean (deg), neck, head, arms, time
IK_LO = np.array([0.0, -0.02, -20, -10, -30, -20, 0.6])
IK_HI = np.array([0.045, 0.02, 30, 50, 40, 90, 3.0])


def full_pose(p):
    """parameter vector -> 16 joint targets (deg) and transition time"""
    q = np.zeros(16)
    for k, v in zip(KEYS, p[:6]):
        for j in (f"{k}.L", f"{k}.R") if f"{k}.L" in C.JOINTS else (k,):
            q[C.JOINTS.index(j)] = v
    return q, float(p[6])


def ik_pose(p):
    """crouch parameters -> the same 7 numbers as full_pose takes"""
    from pipmini.motion.kinematics import leg_ik
    hip, knee, ankle = leg_ik(fwd=float(p[1]), up=float(p[0]), torso_pitch=float(p[2]))
    return np.array([hip, knee, ankle, p[3], p[4], p[5], p[6]], float)


def episode(world, pose, T, hold=3.0, dt=0.02):
    n = world.n
    world.reset()
    stand = np.zeros(16)
    phases = [(0.5, None), (T, "down"), (hold, "sit"), (T, "up"), (1.5, None)]
    up = np.ones(n, bool)
    h0 = None
    drop, strain = np.zeros(n), np.zeros(n)
    n_hold = 0
    for secs, kind in phases:
        steps = int(round(secs / dt))
        for i in range(steps):
            a = (i + 1) / steps
            s = 0.5 - 0.5 * math.cos(math.pi * a)
            if kind == "down":
                tgt = stand + (pose - stand) * s
            elif kind == "sit":
                tgt = pose
            elif kind == "up":
                tgt = pose + (stand - pose) * s
            else:
                tgt = stand
            bad = world.step(np.tile(tgt, (n, 1)))
            up &= (world.upright() > math.cos(math.radians(35))) & ~bad
            if h0 is None:
                h0 = world.height().copy()
            if kind == "sit":
                drop = np.maximum(drop, h0 - world.height())
                strain += np.clip(world.torque_use().max(1) - 0.5, 0, None)
                n_hold += 1
    final_ok = up & (world.upright() > math.cos(math.radians(10))) & (np.abs(world.height() - h0) < 0.01)
    return dict(up=up, drop=drop, strain=strain / max(n_hold, 1), final_ok=final_ok)


def score(r):
    s = 1.0 * r["up"] + 1.0 * r["up"] * np.clip(r["drop"] / 0.04, 0, 1) - 0.5 * r["strain"] + 0.5 * r["final_ok"]
    return float(s.mean())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--gens", type=int, default=16)
    ap.add_argument("--robots", type=int, default=32)
    ap.add_argument("--threads", type=int, default=2)
    ap.add_argument("--scale", type=float, default=0.6)
    ap.add_argument("--space", default="ik", choices=["ik", "joints"])
    args = ap.parse_args()
    import cma
    world = PW.VecWorld(n=args.robots, nthread=args.threads, seed=5, randomize=True, scale=args.scale)
    t0 = time.time()
    first = np.array([-60, -70, 60, 20, -20, 0, 1.2])          # the hand-written pose, 1.2 s
    r0 = episode(world, *full_pose(first))
    print(f"hand-written pose: stayed up {r0['up'].mean():.2f}, came down {r0['drop'].mean() * 100:.1f} cm, "
          f"score {score(r0):.3f}", flush=True)
    lo, hi = (IK_LO, IK_HI) if args.space == "ik" else (LO, HI)
    start = np.array([0.03, 0.0, 5, 10, 0, 0, 1.5]) if args.space == "ik" else np.array([0, -40, 30, 10, 0, 0, 1.5])
    to_pose = ik_pose if args.space == "ik" else (lambda p: p)
    x0 = (start - lo) / (hi - lo)
    es = cma.CMAEvolutionStrategy(x0, 0.25, dict(bounds=[0, 1], popsize=12, seed=1, verbose=-9))
    best, best_s = None, -1e9
    for g in range(args.gens):
        xs = es.ask()
        fs = []
        for x in xs:
            p = to_pose(lo + np.asarray(x) * (hi - lo))
            s = score(episode(world, *full_pose(p)))
            fs.append(-s)
            if s > best_s:
                best, best_s = p, s
        es.tell(xs, fs)
        print(f"gen {g:2d} best {best_s:.3f} this gen {-min(fs):.3f} ({time.time() - t0:.0f}s)", flush=True)
    # final check on fresh robots, and on the full randomisation
    out = {}
    for name, sc in (("scale_%.1f" % args.scale, args.scale), ("scale_1.0", 1.0)):
        w2 = PW.VecWorld(n=64, nthread=args.threads, seed=99, randomize=True, scale=sc)
        r = episode(w2, *full_pose(best))
        out[name] = dict(stayed_up=round(float(r["up"].mean()), 3), came_down_cm=round(float(r["drop"].mean()) * 100, 1),
                         stood_again=round(float(r["final_ok"].mean()), 3), strain=round(float(r["strain"].mean()), 3))
        rh = episode(w2, *full_pose(first))
        out[name]["hand_written_pose_stayed_up"] = round(float(rh["up"].mean()), 3)
    pose = {k: round(float(v), 1) for k, v in zip(KEYS, best[:6])}
    res = dict(model="sit pose found by CMA-ES on randomised simulated PIPs (train/tune_poses.py)",
               sit=pose, transition_s=round(float(best[6]), 2), test=out, minutes=round((time.time() - t0) / 60, 1))
    path = os.path.join(C.MODELS, "poses.json")
    with open(path, "w") as f:
        json.dump(res, f, indent=1)
    print(json.dumps(res, indent=1))
    print("saved", path)


if __name__ == "__main__":
    main()
