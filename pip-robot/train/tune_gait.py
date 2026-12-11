"""
tune_gait.py - teach walking model A (pi/pipmini/motion/gait.py) by trial and error.

Each round, CMA-ES (an evolution strategy) proposes 16 versions of the gait's numbers.  Every
version is tried on the same 12 randomised robots in the simulation: standing still, marching
on the spot, walking at different speeds and turning.  A robot that falls scores badly; one
that keeps its feet, matches the commanded speed and spares its servos scores well.  The best
versions shape the next round's proposals.  After about 100 rounds the winner is saved to
pi/models/gait.json, then tested on 240 new randomised robots.

    python3 tune_gait.py                 # about 15 min on 4 CPU cores
    python3 tune_gait.py --gens 30       # a quick run
"""
import argparse
import json
import os
import sys
import time

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "pi"))
sys.path.insert(0, HERE)
import cma  # noqa: E402
from pipworld import VecWorld, tilt_deg, rates_deg  # noqa: E402
from pipmini import config as C  # noqa: E402
from pipmini.motion import gait as G  # noqa: E402

CTRL_DT = 1.0 / C.SERVO_HZ
# (forward m/s, turn rad/s, walking)
SCENARIOS = [(0.0, 0.0, False), (0.0, 0.0, False), (0.0, 0.0, True), (0.0, 0.0, True),
             (0.02, 0.0, True), (0.03, 0.0, True), (0.04, 0.0, True), (0.05, 0.0, True),
             (0.06, 0.0, True), (0.02, 0.3, True), (0.02, -0.3, True), (0.0, 0.4, True)]


def upper_pose(n):
    t = np.zeros((n, 16))
    return t


def run(world, gait, cmds, secs, pushes=False, rng=None, record=False):
    """drive every robot with the gait for secs; returns per-robot results"""
    n = world.n
    vx, wz, walking = (np.array([c[i] for c in cmds]) for i in range(3))
    steps = int(secs * C.SERVO_HZ)
    alive = np.ones(n, bool)
    t_fall = np.full(n, secs)
    v_sum, w_sum, l_sum, cnt = np.zeros(n), np.zeros(n), np.zeros(n), np.zeros(n)
    lean_sum, torque = np.zeros(n), np.zeros(n)
    peak = np.zeros(n)
    start_xy = world.qpos()[:, 0:2].copy()
    trace = []
    for k in range(steps):
        g, gyro = world.imu()
        fwd, left = tilt_deg(g)
        rp, rr = rates_deg(gyro)
        legs = gait.step(CTRL_DT, vx, wz, fwd, left, rp, rr, walking)
        tg = upper_pose(n)
        tg[:, C.LEG_INDEX] = legs
        if pushes and rng is not None and k in (steps // 3, 2 * steps // 3):
            world.push(np.arange(n), rng.normal(0, 0.08, (n, 2)))
        bad = world.step(tg)
        up = world.upright()
        fell = alive & ((up < np.cos(np.radians(40))) | (world.height() < 0.06) | bad)
        t_fall[fell] = (k + 1) * CTRL_DT
        alive &= ~fell
        use = world.torque_use()
        peak = np.maximum(peak, np.where(alive, use[:, C.LEG_INDEX].max(1), 0))
        if k >= steps // 3:
            f, l, w = world.heading_velocity()
            m = alive.astype(float)
            v_sum += f * m
            l_sum += l * m
            w_sum += w * m
            cnt += m
            lean_sum += np.hypot(fwd, left) * m
            torque += use[:, C.LEG_INDEX].mean(1) * m
        if record:
            trace.append(world.state[0].copy())
    c = np.maximum(cnt, 1)
    drift = np.linalg.norm(world.qpos()[:, 0:2] - start_xy, axis=1)
    return dict(alive=alive, t_fall=t_fall, v=v_sum / c, l=l_sum / c, w=w_sum / c, lean=lean_sum / c,
                torque=torque / c, peak=peak, drift=drift, vx=vx, wz=wz, walking=walking, trace=trace)


def cost(r, secs):
    """lower is better, per robot"""
    out = np.where(r["alive"], 0.0, 40.0 + 40.0 * (1.0 - r["t_fall"] / secs))
    moving = r["walking"]
    out += np.where(moving, np.abs(r["v"] - r["vx"]) / 0.005, 0.0)
    out += np.where(moving, np.abs(r["w"] - r["wz"]) / 0.05, 0.0)
    out += np.abs(r["l"]) / 0.01
    out += np.where(~moving, r["drift"] / 0.01 + r["lean"] / 2.0, 0.0)
    out += 5.0 * np.maximum(0.0, r["peak"] - 0.85) / 0.15
    out += 2.0 * r["torque"]
    return out


def evaluate(world, X, secs, seed, pushes=False):
    """X: (pop, nparam) in real units -> cost per candidate (all on the same robots)"""
    ns = len(SCENARIOS)
    pop, k = world.n // ns, len(X)
    if k < pop:                       # fill the spare robots with copies of the first candidate
        X = np.concatenate([X, np.repeat(X[:1], pop - k, axis=0)])
    world.reset()
    # common random robots: scenario j of every candidate gets the same robot
    for arr in (world.model_idx, world.latency):
        arr[:] = np.tile(arr[:ns], pop)
    for arr in (world.offset, world.gyro_bias, world.grav_bias):
        arr[:] = np.tile(arr[:ns], (pop, 1))
    world.state[:] = np.tile(world.state[:ns], (pop, 1))
    gait = G.Gait(world.n, np.repeat(X, ns, axis=0))
    rng = np.random.default_rng(seed)
    r = run(world, gait, SCENARIOS * pop, secs, pushes=pushes, rng=rng)
    c = cost(r, secs).reshape(pop, ns)
    return c.mean(1)[:k], r


def to_real(z):
    return G.LO + (G.HI - G.LO) * np.clip(z, 0.0, 1.0)


def to_unit(x):
    return (x - G.LO) / (G.HI - G.LO)


def test(params, n_rep=20, seed=123, scale=1.0, secs=8.0, nthread=3, pushes=True):
    """success rates on new randomised robots"""
    ns = len(SCENARIOS)
    world = VecWorld(n=ns * n_rep, nthread=nthread, seed=seed, randomize=True, scale=scale)
    world.reset()
    gait = G.Gait(world.n, params)
    r = run(world, gait, SCENARIOS * n_rep, secs, pushes=pushes, rng=np.random.default_rng(seed))
    rows = {}
    for j, (vx, wz, wk) in enumerate(SCENARIOS):
        sel = np.arange(j, world.n, ns)
        key = ("stand" if not wk else "march" if vx == 0 and wz == 0 else
               f"turn {wz:+.1f} rad/s" if wz else f"walk {vx * 100:.0f} cm/s")
        row = rows.setdefault(key, dict(n=0, ok=0, v=[], w=[], peak=[]))
        row["n"] += len(sel)
        row["ok"] += int(r["alive"][sel].sum())
        ok = sel[r["alive"][sel]]
        row["v"] += list(r["v"][ok])
        row["w"] += list(r["w"][ok])
        row["peak"] += list(r["peak"][ok])
    out = {}
    for k, row in rows.items():
        out[k] = dict(robots=row["n"], stayed_up=round(row["ok"] / row["n"], 3),
                      speed_cm_s=round(100 * float(np.mean(row["v"])), 2) if row["v"] else None,
                      turn_rad_s=round(float(np.mean(row["w"])), 3) if row["w"] else None,
                      peak_torque=round(float(np.mean(row["peak"])), 2) if row["peak"] else None)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--gens", type=int, default=100)
    ap.add_argument("--pop", type=int, default=16)
    ap.add_argument("--secs", type=float, default=6.0)
    ap.add_argument("--scale", type=float, default=0.6, help="domain randomisation strength")
    ap.add_argument("--threads", type=int, default=3)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--out", default=os.path.join(C.MODELS, "gait.json"))
    args = ap.parse_args()

    world = VecWorld(n=args.pop * len(SCENARIOS), nthread=args.threads, seed=args.seed,
                     randomize=True, scale=args.scale)
    es = cma.CMAEvolutionStrategy(to_unit(G.DEFAULT), 0.25,
                                  dict(popsize=args.pop, bounds=[0, 1], seed=args.seed, verbose=-9))
    best, best_cost, t0 = None, 1e9, time.time()
    history = []
    for gen in range(args.gens):
        Z = np.array(es.ask())
        costs, r = evaluate(world, to_real(Z), args.secs, seed=gen, pushes=gen > args.gens // 3)
        es.tell(list(Z), list(costs))
        i = int(np.argmin(costs))
        alive = r["alive"].reshape(args.pop, -1).mean(1)
        history.append(dict(gen=gen, best=float(costs[i]), mean=float(np.mean(costs)), stayed_up=float(alive[i])))
        if gen % 5 == 0 or gen == args.gens - 1:
            print(f"gen {gen:3d}  best {costs[i]:7.2f}  mean {np.mean(costs):7.2f}  "
                  f"stayed up {alive[i]:.2f}  ({time.time() - t0:.0f}s)", flush=True)
    # final choice: CMA's mean, checked against the best seen, on a fresh set of robots
    cands = np.array([es.result.xfavorite, es.result.xbest])
    final_costs = np.mean([evaluate(world, to_real(cands), args.secs, seed=1000 + k, pushes=True)[0]
                           for k in range(3)], axis=0)
    params = to_real(cands[int(np.argmin(final_costs))])
    print("testing on new robots ...", flush=True)
    results = test(params, nthread=args.threads, scale=args.scale)
    results_full = test(params, nthread=args.threads, scale=1.0)
    for k, v in results.items():
        print(f"  {k:16s} {v}")
    print("... and at full randomisation:")
    for k, v in results_full.items():
        print(f"  {k:16s} {v}")
    doc = dict(model="A: step pattern + IMU feedback (pi/pipmini/motion/gait.py)",
               trained_by="train/tune_gait.py: CMA-ES in the randomised 3-D simulation",
               generations=args.gens, population=args.pop, randomisation_scale=args.scale,
               params={k: round(float(v), 5) for k, v in zip(G.NAMES, params)},
               test=results, test_full_randomisation=results_full, history=history)
    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    with open(args.out, "w") as f:
        json.dump(doc, f, indent=1)
    print("saved", args.out)


if __name__ == "__main__":
    main()
