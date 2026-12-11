"""
train_fall_detector.py - teach PIP to see a fall coming (pi/pipmini/motion/falls.py).

Hundreds of randomised robots stand and walk with walking model A while being shoved: gently
(they recover), harder (some go over) and hard (they all fall).  Every 20 ms we record what
the IMU felt over the last quarter second, and whether the robot hit the floor (leaned past
45 deg) within the next 0.8 s.  A logistic regression learns to tell the two apart; its alarm
level is set so that false alarms stay rare (each one makes PIP crouch for nothing), then it is
tested on new robots against the hand-set rule.

    python3 train_fall_detector.py
"""
import json
import os
import sys
import time

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "pi"))
sys.path.insert(0, HERE)
from sklearn.linear_model import LogisticRegression  # noqa: E402
from pipworld import VecWorld, tilt_deg, rates_deg  # noqa: E402
from pipmini import config as C  # noqa: E402
from pipmini.motion import gait as G  # noqa: E402
from pipmini.motion.falls import features, HIST, rule  # noqa: E402

DT = 1.0 / C.SERVO_HZ
LEAD = 0.8                 # predict falls this far ahead (s)
DOWN = 45.0                # "on the floor" tilt (deg)


def simulate(n, secs, seed, nthread=3):
    """returns per robot: list of feature vectors, list of tilt, fall time (or None)"""
    w = VecWorld(n=n, nthread=nthread, seed=seed, randomize=True)
    rng = np.random.default_rng(seed)
    w.reset()
    gait = G.Gait(n, G.load_params())
    walking = rng.random(n) < 0.6
    vx = np.where(walking, rng.uniform(0, 0.05, n), 0.0)
    wz = np.where(walking & (rng.random(n) < 0.3), rng.uniform(-0.3, 0.3, n), 0.0)
    push_t = rng.uniform(2.0, secs - 2.0, n)
    push_v = rng.choice([0.03, 0.08, 0.14, 0.2, 0.3], n) * rng.uniform(0.7, 1.3, n)
    ang = rng.uniform(0, 2 * np.pi, n)
    hist = [[] for _ in range(n)]
    feats = [[] for _ in range(n)]
    tilts = [[] for _ in range(n)]
    fall_t = np.full(n, np.nan)
    pushed = np.zeros(n, bool)
    steps = int(secs / DT)
    for k in range(steps):
        t = k * DT
        g, gyro = w.imu()
        f, l = tilt_deg(g)
        rp, rr = rates_deg(gyro)
        due = (~pushed) & (t >= push_t)
        if due.any():
            idx = np.where(due)[0]
            w.push(idx, np.stack([np.cos(ang[idx]), np.sin(ang[idx])], 1) * push_v[idx, None])
            pushed[idx] = True
        legs = gait.step(DT, vx, wz, f, l, rp, rr, walking)
        tg = np.zeros((n, 16))
        tg[:, C.LEG_INDEX] = legs
        w.step(tg)
        true_tilt = np.degrees(np.arccos(np.clip(w.upright(), -1, 1)))
        for i in range(n):
            if not np.isnan(fall_t[i]):
                continue
            hist[i].append((f[i], l[i], rp[i], rr[i]))
            tilts[i].append(true_tilt[i])
            if len(hist[i]) >= HIST:
                feats[i].append(features(hist[i][-HIST:]))
            else:
                feats[i].append(None)
            if true_tilt[i] > DOWN:
                fall_t[i] = t
    return feats, tilts, fall_t, hist


def dataset(feats, fall_t):
    X, y = [], []
    for i, fs in enumerate(feats):
        for k, x in enumerate(fs):
            if x is None:
                continue
            t = k * DT
            if np.isnan(fall_t[i]):
                X.append(x)
                y.append(0)
            elif fall_t[i] - t <= LEAD:
                X.append(x)
                y.append(1)
            elif fall_t[i] - t > LEAD + 0.7:
                X.append(x)
                y.append(0)
    return np.array(X), np.array(y)


def judge(prob_fn, feats, hist, fall_t, thr):
    """per robot: caught (alarm before hitting the floor, with lead time) or false alarm"""
    caught, leads, false_alarms, steady_secs = 0, [], 0, 0.0
    for i in range(len(feats)):
        alarm_t = None
        for k in range(len(hist[i])):
            if k + 1 < HIST:
                continue
            p = prob_fn(i, k)
            if p > thr:
                alarm_t = k * DT
                break
        if np.isnan(fall_t[i]):
            steady_secs += len(hist[i]) * DT
            if alarm_t is not None:
                false_alarms += 1
        elif alarm_t is not None and alarm_t <= fall_t[i]:
            caught += 1
            leads.append(fall_t[i] - alarm_t)
    n_fall = int(np.sum(~np.isnan(fall_t)))
    return dict(falls=n_fall, caught=caught, catch_rate=round(caught / max(1, n_fall), 3),
                mean_warning_s=round(float(np.mean(leads)), 3) if leads else None,
                false_alarms=false_alarms, steady_robots=int(np.sum(np.isnan(fall_t))),
                false_alarms_per_hour=round(false_alarms / max(steady_secs, 1) * 3600, 2))


def main():
    t0 = time.time()
    feats, tilts, fall_t, hist = simulate(384, 10.0, seed=11)
    X, y = dataset(feats, fall_t)
    print(f"training data: {len(X)} samples, {y.sum()} 'falling', {int(np.sum(~np.isnan(fall_t)))} falls "
          f"of 384 robots ({time.time() - t0:.0f}s)", flush=True)
    mean, std = X.mean(0), X.std(0) + 1e-6
    clf = LogisticRegression(C=1.0, class_weight="balanced", max_iter=2000).fit((X - mean) / std, y)
    w, b = clf.coef_[0], float(clf.intercept_[0])

    def prob_from(feats_):
        def p(i, k):
            x = feats_[i][k]
            if x is None:
                return 0.0
            return 1.0 / (1.0 + np.exp(-(np.dot(w, (x - mean) / std) + b)))
        return p

    # choose the alarm level on the training robots: catch the most falls with few false alarms
    best = None
    for thr in (0.5, 0.6, 0.7, 0.8, 0.85, 0.9, 0.95, 0.97, 0.99):
        r = judge(prob_from(feats), feats, hist, fall_t, thr)
        score = r["catch_rate"] - 0.05 * r["false_alarms_per_hour"]
        if best is None or score > best[0]:
            best = (score, thr, r)
    thr = best[1]
    print("alarm level", thr, "on training robots:", best[2], flush=True)
    # test on new robots, against the rule
    feats2, tilts2, fall2, hist2 = simulate(384, 10.0, seed=99)
    learned = judge(prob_from(feats2), feats2, hist2, fall2, thr)
    rule_r = judge(lambda i, k: rule(hist2[i][max(0, k - HIST + 1):k + 1]) if k + 1 >= HIST else 0.0,
                   feats2, hist2, fall2, 0.5)
    print("test, learned:", learned)
    print("test, rule:   ", rule_r)
    doc = dict(model="fall detector: logistic regression on 0.24 s of IMU (pi/pipmini/motion/falls.py)",
               trained_by="train/train_fall_detector.py on simulated shoves with walking model A",
               w=[round(float(v), 5) for v in w], b=round(b, 5), mean=[round(float(v), 5) for v in mean],
               std=[round(float(v), 5) for v in std], threshold=thr, lead_s=LEAD,
               test_learned=learned, test_rule=rule_r)
    with open(os.path.join(C.MODELS, "fall_detector.json"), "w") as f:
        json.dump(doc, f, indent=1)
    print("saved", f"({time.time() - t0:.0f}s)")


if __name__ == "__main__":
    main()
