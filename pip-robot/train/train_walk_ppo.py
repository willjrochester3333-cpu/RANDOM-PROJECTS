"""
train_walk_ppo.py - teach walking model B (pi/pipmini/motion/policy.py) by reinforcement learning.

Run 1 lesson: rewarding only a close speed match taught the network to stand still (safe, and
walking slowly earned nothing), so the reward also pays for progress towards the commanded
speed and turn (test_walk.py checks both staying up and speed).

The robot learns by doing, like NVIDIA Isaac Lab, but on a CPU: 128 simulated PIPs (each with
different masses, servos, floor grip, horn errors and delays) try to follow random commands
(stand, march, walk at 0-6 cm/s, turn).  Every 20 ms each one's network adds corrections to
walking model A's servo targets.  Staying upright, matching the command and sparing the
servos earn reward; falling ends the try with a penalty.  PPO (proximal policy optimisation)
nudges the network towards whatever earned more.  The critic also sees the true speeds and
heights the real robot can't measure, which speeds up learning; the robot only needs the actor.

    python3 train_walk_ppo.py --minutes 90
"""
import argparse
import json
import math
import os
import sys
import time

import numpy as np
import torch
import torch.nn as nn

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "pi"))
sys.path.insert(0, HERE)
from pipworld import VecWorld, tilt_deg, rates_deg  # noqa: E402
from pipmini import config as C  # noqa: E402
from pipmini.motion import gait as G  # noqa: E402
from pipmini.motion.policy import observe, OBS_SIZE, ACT_SCALE  # noqa: E402

CTRL_DT = 1.0 / C.SERVO_HZ
EP_STEPS = 500                     # 10 s tries
PRIV_SIZE = 8
# PIP gestures while it walks: random head, jaw and arm movements within these ranges (deg)
UPPER_IDX = [C.JOINTS.index(j) for j in ("neck_pitch", "head_pitch", "head_yaw", "jaw", "arm.L", "arm.R")]
UPPER_LO = np.array([-10.0, -15.0, -45.0, 0.0, 0.0, 0.0])
UPPER_HI = np.array([25.0, 25.0, 45.0, 20.0, 140.0, 140.0])


class WalkEnv:
    def __init__(self, n, nthread, seed, scale=1.0, gait_params=None, lively=False):
        self.w = VecWorld(n=n, nthread=nthread, seed=seed, randomize=True, scale=scale)
        self.n = n
        self.lively = lively              # commands like the brain gives (see new_commands)
        self.rng = np.random.default_rng(seed + 7)
        self.gait = G.Gait(n, G.load_params() if gait_params is None else gait_params)
        self.vx, self.wz = np.zeros(n), np.zeros(n)
        self.walking = np.zeros(n, bool)
        self.last = np.zeros((n, 10), np.float32)
        self.steps = np.zeros(n, int)
        self.next_cmd = np.zeros(n, int)
        self.next_push = np.zeros(n, int)
        self.upper = np.zeros((n, 6))
        self.upper_goal = np.zeros((n, 6))

    def new_commands(self, idx):
        k = len(idx)
        r = self.rng.random(k)
        vx = self.rng.uniform(0.0, 0.06, k)
        wz = np.where(self.rng.random(k) < 0.3, self.rng.uniform(-0.4, 0.4, k), 0.0)
        stand = r < 0.15
        march = (r >= 0.15) & (r < 0.25)
        vx[stand | march] = 0.0
        wz[stand] = 0.0
        hold = self.rng.integers(150, 300, k)
        if self.lively:
            # the brain's behaviours back off obstacles, and re-aim at a toy or a face several times a
            # second; "steady" training held one forward command for 3 to 6 s, and inside the whole
            # brain that network drifted and never got closer to a toy
            back = (r >= 0.25) & (r < 0.33)
            vx[back] = self.rng.uniform(-0.02, -0.008, k)[back]
            wz[back] = 0.0
            steer = (self.rng.random(k) < 0.5) & (self.vx[idx] > 0.005) & ~stand & ~march & ~back
            vx[steer] = self.vx[idx][steer]
            wz[steer] = np.clip(self.wz[idx][steer] + self.rng.normal(0, 0.15, k)[steer], -0.4, 0.4)
            quick = steer | (self.rng.random(k) < 0.3)
            hold = np.where(quick, self.rng.integers(10, 60, k), hold)
        self.vx[idx], self.wz[idx] = vx, wz
        self.walking[idx] = ~stand
        self.next_cmd[idx] = self.steps[idx] + hold

    def reset(self, idx=None):
        idx = np.arange(self.n) if idx is None else np.asarray(idx)
        if len(idx) == 0:
            return
        self.w.reset(idx)
        self.gait.reset(idx)
        self.last[idx] = 0.0
        self.steps[idx] = 0
        self.vx[idx] = self.wz[idx] = 0.0
        self.new_commands(idx)
        self.next_push[idx] = self.rng.integers(100, 400, len(idx))
        self.upper[idx] = 0.0
        self.upper_goal[idx] = 0.0

    def obs(self):
        g, gyro = self.w.imu()
        self._g, self._gyro = g, gyro
        return observe(g, gyro, self.gait.phase, self.vx, self.wz, self.last, self.gait.amp)

    def privileged(self):
        f, l, w = self.w.heading_velocity()
        return np.stack([f * 20, l * 20, w * 2, (self.w.height() - 0.09) * 50, self.w.upright(),
                         self.w.latency / 6.0, (self.w.stall[self.w.model_idx].mean(1) - 0.16) * 20,
                         self.steps / EP_STEPS], 1).astype(np.float32)

    def step(self, act):
        act = np.clip(act, -1.0, 1.0)
        fwd, left = tilt_deg(self._g)
        rp, rr = rates_deg(self._gyro)
        base = self.gait.step(CTRL_DT, self.vx, self.wz, fwd, left, rp, rr, self.walking)
        tg = np.zeros((self.n, 16))
        tg[:, C.LEG_INDEX] = base + ACT_SCALE * act
        # gestures: now and then a new random upper-body pose (half the time back to rest)
        new = self.rng.random(self.n) < 0.02
        if new.any():
            k = int(new.sum())
            goal = self.rng.uniform(UPPER_LO, UPPER_HI, (k, 6))
            goal *= (self.rng.random((k, 1)) < 0.5) * (self.rng.random((k, 6)) < 0.6)
            self.upper_goal[new] = goal
        self.upper += (self.upper_goal - self.upper) * 0.15
        tg[:, UPPER_IDX] = self.upper
        # occasional shoves
        due = self.steps == self.next_push
        if due.any():
            idx = np.where(due)[0]
            self.w.push(idx, self.rng.normal(0, 0.06, (len(idx), 2)))
            self.next_push[idx] += self.rng.integers(150, 400, len(idx))
        bad = self.w.step(tg)
        self.steps += 1
        # reward
        f, l, w = self.w.heading_velocity()
        up = self.w.upright()
        tilt = np.degrees(np.arccos(np.clip(up, -1, 1)))
        use = self.w.torque_use()[:, C.LEG_INDEX]
        # speed: a narrow bonus for matching it, plus pay for progress (the first run's narrow
        # bonus alone gave nothing for walking slowly, so the network learned to stand still)
        if self.lively:                   # backwards counts too
            moving = np.abs(self.vx) > 0.005
            progress = np.where(moving, np.clip(f / np.where(moving, self.vx, 1.0), -0.5, 1.2), 0.0)
        else:
            fwd = self.vx > 0.005
            progress = np.where(fwd, np.clip(f / np.maximum(self.vx, 1e-3), -0.5, 1.2), 0.0)
        turning = np.abs(self.wz) > 0.05
        turn_progress = np.where(turning, np.clip(w / np.where(turning, self.wz, 1.0), -0.5, 1.2), 0.0)
        # lively: stricter about turning when asked to go straight (the steady network drifted 4 deg/s)
        turn_sig = np.where(turning, 0.25, 0.1) if self.lively else 0.25
        r = (1.0 * np.exp(-((f - self.vx) / 0.02) ** 2)
             + 1.0 * progress
             + 0.5 * np.exp(-((w - self.wz) / turn_sig) ** 2)
             + 0.6 * turn_progress
             + 0.3 * np.exp(-(l / 0.015) ** 2)
             + 0.5 * np.exp(-(tilt / 8.0) ** 2)
             + 0.3
             - 0.05 * ((act - self.last) ** 2).sum(1)
             - 0.02 * (act ** 2).sum(1)
             - 0.5 * np.maximum(use - 0.8, 0.0).sum(1))
        stand = ~self.walking
        r = r + np.where(stand, 0.3 * np.exp(-(np.hypot(f, l) / 0.005) ** 2), 0.0)
        if self.lively:                   # marching on the spot should stay on the spot (it crept 1.4 cm/s)
            march = self.walking & (np.abs(self.vx) < 1e-6)
            r = r + np.where(march, 0.3 * np.exp(-(np.hypot(f, l) / 0.008) ** 2), 0.0)
        fell = (up < np.cos(np.radians(40))) | (self.w.height() < 0.06) | bad
        r = np.where(fell, -10.0, r)
        self.last = act.astype(np.float32)
        timeout = (self.steps >= EP_STEPS) & ~fell
        cmd_due = self.steps >= self.next_cmd
        if cmd_due.any():
            self.new_commands(np.where(cmd_due & ~fell & ~timeout)[0])
        return r.astype(np.float32), fell, timeout


class ActorCritic(nn.Module):
    def __init__(self, hid_a=64, hid_c=128):
        super().__init__()
        self.actor = nn.Sequential(nn.Linear(OBS_SIZE, hid_a), nn.Tanh(), nn.Linear(hid_a, hid_a), nn.Tanh(),
                                   nn.Linear(hid_a, 10))
        self.critic = nn.Sequential(nn.Linear(OBS_SIZE + PRIV_SIZE, hid_c), nn.Tanh(),
                                    nn.Linear(hid_c, hid_c), nn.Tanh(), nn.Linear(hid_c, 1))
        self.log_std = nn.Parameter(torch.full((10,), -1.0))
        with torch.no_grad():
            self.actor[-1].weight.mul_(0.01)
            self.actor[-1].bias.zero_()


class RunningNorm:
    def __init__(self, size):
        self.mean, self.var, self.count = np.zeros(size), np.ones(size), 1e-4

    def update(self, x):
        bm, bv, bc = x.mean(0), x.var(0), len(x)
        d = bm - self.mean
        tot = self.count + bc
        self.mean = self.mean + d * bc / tot
        self.var = (self.var * self.count + bv * bc + d ** 2 * self.count * bc / tot) / tot
        self.count = tot

    def __call__(self, x):
        return np.clip((x - self.mean) / np.sqrt(self.var + 1e-8), -5, 5).astype(np.float32)


def export(net, norm, path, extra=None):
    lin = [m for m in net.actor if isinstance(m, nn.Linear)]
    z = dict(obs_mean=norm.mean.astype(np.float32), obs_std=np.sqrt(norm.var + 1e-8).astype(np.float32),
             layers=np.array(len(lin)))
    for i, m in enumerate(lin):
        z[f"w{i}"] = m.weight.detach().numpy().T.astype(np.float32)
        z[f"b{i}"] = m.bias.detach().numpy().astype(np.float32)
    np.savez(path, **z)
    if extra is not None:
        with open(os.path.splitext(path)[0] + ".json", "w") as f:
            json.dump(extra, f, indent=1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--minutes", type=float, default=90)
    ap.add_argument("--envs", type=int, default=128)
    ap.add_argument("--horizon", type=int, default=64)
    ap.add_argument("--threads", type=int, default=3)
    ap.add_argument("--seed", type=int, default=3)
    ap.add_argument("--out", default=os.path.join(C.MODELS, "walk_policy.npz"))
    ap.add_argument("--ckpt", default="")
    ap.add_argument("--start-scale", type=float, default=0.5,
                    help="curriculum: horn offsets, latency and sensor bias start this fraction of full size "
                         "and grow to full size over the first 60%% of training")
    ap.add_argument("--init", default="",
                    help="carry on from an exported policy or checkpoint (its network and observation scaling); "
                         "the critic, which isn't saved, learns alone for the first --warmup rounds")
    ap.add_argument("--init-std", type=float, default=0.084, help="action noise to carry on with")
    ap.add_argument("--warmup", type=int, default=30)
    ap.add_argument("--commands", choices=["steady", "lively"], default="steady",
                    help="steady: one command held 3 to 6 s; lively: also backwards, quick re-aims and "
                         "short holds, like the brain's behaviours give")
    args = ap.parse_args()
    torch.manual_seed(args.seed)
    torch.set_num_threads(1)
    env = WalkEnv(args.envs, args.threads, args.seed, lively=args.commands == "lively")
    net = ActorCritic()
    opt = torch.optim.Adam(net.parameters(), lr=3e-4)
    norm, pnorm = RunningNorm(OBS_SIZE), RunningNorm(PRIV_SIZE)
    if args.init:
        z = np.load(args.init)
        lin = [m for m in net.actor if isinstance(m, nn.Linear)]
        with torch.no_grad():
            for i, m in enumerate(lin):
                m.weight.copy_(torch.from_numpy(np.ascontiguousarray(z[f"w{i}"].T)))
                m.bias.copy_(torch.from_numpy(z[f"b{i}"]))
            net.log_std.fill_(math.log(args.init_std))
        norm.mean = z["obs_mean"].astype(np.float64)
        norm.var = np.maximum(z["obs_std"].astype(np.float64) ** 2 - 1e-8, 1e-8)
        norm.count = 1e7
        print("carrying on from", args.init, flush=True)
    env.reset()
    gamma, lam, clip = 0.99, 0.95, 0.2
    T, N = args.horizon, args.envs
    t0, it, total = time.time(), 0, 0
    ep_ret, ep_len = np.zeros(N), np.zeros(N)
    done_ret, done_len, falls, timeouts = [], [], 0, 0
    log = []
    while time.time() - t0 < args.minutes * 60:
        grow = min(1.0, (time.time() - t0) / (0.6 * args.minutes * 60))
        env.w.scale = args.start_scale + (1.0 - args.start_scale) * grow
        obs_b = np.zeros((T, N, OBS_SIZE), np.float32)
        priv_b = np.zeros((T, N, PRIV_SIZE), np.float32)
        act_b = np.zeros((T, N, 10), np.float32)
        logp_b, rew_b, val_b = (np.zeros((T, N), np.float32) for _ in range(3))
        done_b = np.zeros((T, N), np.float32)
        for t in range(T):
            o_raw, p_raw = env.obs(), env.privileged()
            norm.update(o_raw)
            pnorm.update(p_raw)
            o, p = norm(o_raw), pnorm(p_raw)
            with torch.no_grad():
                ot = torch.from_numpy(o)
                mu = net.actor(ot)
                std = net.log_std.exp()
                a = mu + std * torch.randn_like(mu)
                logp = (-0.5 * ((a - mu) / std) ** 2 - net.log_std - 0.5 * math.log(2 * math.pi)).sum(1)
                v = net.critic(torch.cat([ot, torch.from_numpy(p)], 1)).squeeze(1)
            a_np = a.numpy()
            r, fell, timeout = env.step(a_np)
            if timeout.any():                       # bootstrap tries cut short by the clock
                with torch.no_grad():
                    o2 = torch.from_numpy(norm(env.obs()))
                    v2 = net.critic(torch.cat([o2, torch.from_numpy(pnorm(env.privileged()))], 1)).squeeze(1).numpy()
                r = r + gamma * v2 * timeout
            obs_b[t], priv_b[t], act_b[t], logp_b[t], rew_b[t], val_b[t] = o, p, a_np, logp.numpy(), r, v.numpy()
            d = fell | timeout
            done_b[t] = d
            ep_ret += r
            ep_len += 1
            if d.any():
                idx = np.where(d)[0]
                done_ret += list(ep_ret[idx])
                done_len += list(ep_len[idx])
                falls += int(fell.sum())
                timeouts += int(timeout.sum())
                ep_ret[idx], ep_len[idx] = 0, 0
                env.reset(idx)
        total += T * N
        with torch.no_grad():
            o, p = norm(env.obs()), pnorm(env.privileged())
            last_v = net.critic(torch.cat([torch.from_numpy(o), torch.from_numpy(p)], 1)).squeeze(1).numpy()
        adv = np.zeros((T, N), np.float32)
        gae = np.zeros(N, np.float32)
        for t in reversed(range(T)):
            nv = last_v if t == T - 1 else val_b[t + 1]
            nonterm = 1.0 - done_b[t]
            delta = rew_b[t] + gamma * nv * nonterm - val_b[t]
            gae = delta + gamma * lam * nonterm * gae
            adv[t] = gae
        ret = adv + val_b
        B = T * N
        O = torch.from_numpy(obs_b.reshape(B, -1))
        P = torch.from_numpy(priv_b.reshape(B, -1))
        A = torch.from_numpy(act_b.reshape(B, -1))
        LP = torch.from_numpy(logp_b.reshape(B))
        ADV = torch.from_numpy(adv.reshape(B))
        ADV = (ADV - ADV.mean()) / (ADV.std() + 1e-8)
        RET = torch.from_numpy(ret.reshape(B))
        for _ in range(5):
            perm = torch.randperm(B)
            for mb in perm.split(B // 4):
                mu = net.actor(O[mb])
                std = net.log_std.exp()
                lp = (-0.5 * ((A[mb] - mu) / std) ** 2 - net.log_std - 0.5 * math.log(2 * math.pi)).sum(1)
                ratio = (lp - LP[mb]).exp()
                pl = -torch.min(ratio * ADV[mb], ratio.clamp(1 - clip, 1 + clip) * ADV[mb]).mean()
                v = net.critic(torch.cat([O[mb], P[mb]], 1)).squeeze(1)
                vl = ((v - RET[mb]) ** 2).mean()
                ent = (net.log_std + 0.5 * math.log(2 * math.pi * math.e)).sum()
                if args.init and it < args.warmup:
                    loss = 0.5 * vl                   # a fresh critic first learns what the old actor earns
                else:
                    loss = pl + 0.5 * vl - 0.001 * ent
                opt.zero_grad()
                loss.backward()
                nn.utils.clip_grad_norm_(net.parameters(), 1.0)
                opt.step()
            with torch.no_grad():
                net.log_std.clamp_(-2.5, -0.5)
        it += 1
        if it % 10 == 0:
            el = time.time() - t0
            mr = float(np.mean(done_ret[-200:])) if done_ret else 0.0
            ml = float(np.mean(done_len[-200:])) if done_len else 0.0
            fr = falls / max(1, falls + timeouts)
            log.append(dict(it=it, steps=total, minutes=round(el / 60, 1), ep_return=round(mr, 1),
                            ep_len=round(ml, 1), fall_share=round(fr, 3), scale=round(env.w.scale, 2)))
            print(f"it {it:5d} steps {total / 1e6:6.2f}M  {total / el:6.0f}/s  return {mr:7.1f}  "
                  f"len {ml:5.1f}  falls {fr:.2f}  std {net.log_std.exp().mean():.3f}  scale {env.w.scale:.2f}", flush=True)
            falls, timeouts = 0, 0
            if args.ckpt:
                export(net, norm, args.ckpt)
    meta = dict(model="B: PPO residual network over model A (pi/pipmini/motion/policy.py)",
                trained_by="train/train_walk_ppo.py in the randomised 3-D simulation",
                env_steps=total, minutes=round((time.time() - t0) / 60, 1), envs=N, log=log)
    export(net, norm, args.out, meta)
    print("saved", args.out)


if __name__ == "__main__":
    main()
