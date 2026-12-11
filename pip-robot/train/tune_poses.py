"""
tune_poses.py - find how PIP should sit down (to sleep, or when told to) without falling over

The first sit pose was written by hand, and the whole-brain simulation showed PIP toppling over
whenever it sat down.  Two models were tried, each on many slightly different simulated PIPs
(pipworld.py: domain randomisation, as for the gait):

  model 1 - a fixed sitting pose.  CMA-ES searches the leg, neck, head and arm angles and how
            fast to move into them; the controller then just drives the servos there.
  model 2 - a balanced crouch.  The leg angles come from the leg geometry so the feet stay flat
            under the hips, and the standing balance feedback (walking model A's IMU loop) keeps
            running while the body goes down.  The search is over how low to go, the head and
            the timing.

Each try:  stand 0.5 s -> go down over T s -> sit 3 s -> come up over T s -> stand 1.5 s.
Score per robot: stayed up the whole time (most), how far the body came down (a real sit is a
few cm), little servo strain while sitting (it is meant to be restful), standing well again.

What the trials showed (64 fresh robots, full randomisation): model 1 at best stays up about
as often as standing still with no balance at all (~30-40%) - an open-loop pose can't cope with
a floor that isn't quite flat or servo horns a few degrees out.  Model 2 stays up ~95%, the same
as standing with balance, so the controller sits with model 2.

    python3 tune_poses.py              # model 2 search + comparison (about 10 minutes)
    python3 tune_poses.py --model1     # also re-run model 1's CMA-ES search (slower)
writes pi/models/poses.json (read by pi/pipmini/motion/controller.py).
"""
import argparse
import json
import math
import os
import time

import numpy as np

import pipworld as PW
from pipworld import C, tilt_deg, rates_deg
from pipmini.motion.gait import Gait

KEYS = ["hip_pitch", "knee", "ankle", "neck_pitch", "head_pitch", "arm"]
LO = np.array([-100, -120, -60, -10, -40, -20, 0.6])
HI = np.array([40, 40, 100, 60, 40, 90, 2.5])
HAND_WRITTEN = np.array([-60, -70, 60, 20, -20, 0, 1.2])              # the first pose, 1.2 s
MODEL1_BEST = np.array([39.1, -73.2, 41.0, 29.5, 15.5, 47.7, 2.43])   # model 1's CMA-ES result
PHASES = ("pre", "down", "sit", "up", "post")


def full_pose(p):
    """model 1 parameter vector -> 16 joint targets (deg) and transition time"""
    q = np.zeros(16)
    for k, v in zip(KEYS, p[:6]):
        for j in (f"{k}.L", f"{k}.R") if f"{k}.L" in C.JOINTS else (k,):
            q[C.JOINTS.index(j)] = v
    return q, float(p[6])


def _episode(world, targets, T, hold=3.0, dt=0.02):
    """targets(k, g, gyro) -> (n, 16) joint targets for sit amount k (0 standing .. 1 sitting)"""
    n = world.n
    up = np.ones(n, bool)
    h0 = None
    drop, strain = np.zeros(n), np.zeros(n)
    n_hold = 0
    for secs, kind in zip((0.5, T, hold, T, 1.5), PHASES):
        steps = int(round(secs / dt))
        for i in range(steps):
            a = (i + 1) / steps
            s = 0.5 - 0.5 * math.cos(math.pi * a)
            k = {"down": s, "sit": 1.0, "up": 1.0 - s}.get(kind, 0.0)
            g, gyro = world.imu()
            bad = world.step(targets(k, g, gyro))
            up &= (world.upright() > math.cos(math.radians(35))) & ~bad
            if h0 is None:
                h0 = world.height().copy()
            if kind == "sit":
                drop = np.maximum(drop, h0 - world.height())
                strain += np.clip(world.torque_use().max(1) - 0.5, 0, None)
                n_hold += 1
    final_ok = up & (world.upright() > math.cos(math.radians(10))) & (np.abs(world.height() - h0) < 0.01)
    return dict(up=up, drop=drop, strain=strain / max(n_hold, 1), final_ok=final_ok)


def episode_pose(world, pose, T):
    """model 1: move every servo from standing (all zero) to a fixed pose and back, no feedback"""
    world.reset()
    return _episode(world, lambda k, g, gyro: np.tile(pose * k, (world.n, 1)), T)


def episode_crouch(world, depth, upper, T, dt=0.02):
    """model 2: the standing balance loop keeps running while the body goes down by depth (m)"""
    world.reset()
    gait = Gait(world.n)
    up_q = np.zeros(16)
    for j, v in upper.items():
        up_q[C.JOINTS.index(j)] = v

    def targets(k, g, gyro):
        fwd, left = tilt_deg(g)
        rp, rr = rates_deg(gyro)
        tg = np.tile(up_q * k, (world.n, 1))
        tg[:, C.LEG_INDEX] = gait.step(dt, 0.0, 0.0, fwd, left, rp, rr, False, depth * k)
        return tg
    return _episode(world, targets, T, dt=dt)


def score(r):
    s = 2.0 * r["up"] + 1.0 * r["up"] * np.clip(r["drop"] / 0.04, 0, 1) - 0.5 * r["strain"] + 0.5 * r["final_ok"]
    return float(s.mean())


def summary(r):
    return dict(stayed_up=round(float(r["up"].mean()), 3), came_down_cm=round(float(r["drop"].mean()) * 100, 1),
                stood_again=round(float(r["final_ok"].mean()), 3), strain=round(float(r["strain"].mean()), 3))


def search_model1(world, gens, t0):
    import cma
    x0 = (np.array([0, -40, 30, 10, 0, 0, 1.5]) - LO) / (HI - LO)
    es = cma.CMAEvolutionStrategy(x0, 0.3, dict(bounds=[0, 1], popsize=10, seed=1, verbose=-9))
    best, best_s = None, -1e9
    for g in range(gens):
        xs = es.ask()
        fs = []
        for x in xs:
            p = LO + np.asarray(x) * (HI - LO)
            s = score(episode_pose(world, *full_pose(p)))
            fs.append(-s)
            if s > best_s:
                best, best_s = p, s
        es.tell(xs, fs)
        print(f"model 1 gen {g:2d} best {best_s:.3f} this gen {-min(fs):.3f} ({time.time() - t0:.0f}s)", flush=True)
    return best


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--robots", type=int, default=32)
    ap.add_argument("--threads", type=int, default=1)
    ap.add_argument("--scale", type=float, default=1.0, help="randomisation used for the search")
    ap.add_argument("--model1", action="store_true", help="re-run model 1's CMA-ES search")
    ap.add_argument("--gens", type=int, default=16)
    args = ap.parse_args()
    t0 = time.time()
    world = PW.VecWorld(n=args.robots, nthread=args.threads, seed=5, randomize=True, scale=args.scale)
    model1 = search_model1(world, args.gens, t0) if args.model1 else MODEL1_BEST

    # model 2: try every combination (trial and error over a small grid)
    best, best_s = None, -1e9
    for depth in (0.03, 0.04, 0.045, 0.05):
        for head in (0.0, 15.0):
            for T in (1.0, 1.5, 2.0):
                upper = {"head_pitch": head} if head else {}
                r = episode_crouch(world, depth, upper, T)
                s = score(r)
                print(f"model 2 depth {depth:.3f} m head {head:4.0f} T {T:.1f} s: stayed up {r['up'].mean():.2f} "
                      f"came down {r['drop'].mean() * 100:.1f} cm score {s:.3f} ({time.time() - t0:.0f}s)", flush=True)
                if s > best_s:
                    best, best_s = (depth, upper, T), s
    depth, upper, T = best

    # final check on robots the search never saw
    test = {}
    for sc in (0.6, 1.0):
        w2 = PW.VecWorld(n=64, nthread=args.threads, seed=99, randomize=True, scale=sc)
        test[f"scale_{sc:.1f}"] = {
            "model2_balanced_crouch": summary(episode_crouch(w2, depth, upper, T)),
            "model1_fixed_pose": summary(episode_pose(w2, *full_pose(model1))),
            "hand_written_pose": summary(episode_pose(w2, *full_pose(HAND_WRITTEN))),
            "standing_with_balance": summary(episode_crouch(w2, 0.0, {}, T)),
        }
        print(json.dumps(test[f"scale_{sc:.1f}"]), flush=True)
    res = dict(model="sit = balanced crouch (model 2), found by trial in randomised simulation (train/tune_poses.py)",
               sit=dict(depth_m=depth, upper=upper), transition_s=T, test=test,
               model1_pose=dict({k: round(float(v), 1) for k, v in zip(KEYS, model1[:6])},
                                transition_s=round(float(model1[6]), 2)),
               minutes=round((time.time() - t0) / 60, 1))
    path = os.path.join(C.MODELS, "poses.json")
    with open(path, "w") as f:
        json.dump(res, f, indent=1)
    print(json.dumps(res, indent=1))
    print("saved", path)


if __name__ == "__main__":
    main()
