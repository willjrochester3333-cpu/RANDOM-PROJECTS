"""
tune_emotions.py - tune PIP's feelings (pi/pipmini/emotion/core.py) on simulated days.

PIP lives through six simulated days, each a stream of random events from a different kind
of household: a busy family, a lonely day, a rough day (falls, telling-offs, bangs and
failures), a play session, bedtime and an owner who is feeling down.  It also gets 13 probe
tests: from calm, one event happens and PIP should show the right feeling (listening when
called, embarrassed after a fall, concerned when you're sad, ...).

The score rewards being cheerful (overall pleasure high, and never low even on the rough day),
responding with the right feeling quickly, showing a good variety of feelings, not
flickering between them, and bouncing back after trouble.  CMA-ES adjusts the fade times,
gains and stickiness to improve the score and saves the result to pi/models/emotion.json.

    python3 tune_emotions.py               # about 10 min on one core
"""
import argparse
import json
import math
import os
import sys
import time

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "pi"))
import cma  # noqa: E402
from pipmini import config as C  # noqa: E402
from pipmini.emotion import core as E  # noqa: E402

DT = 0.5
# day: (minutes, {event: events per minute}, people)
DAYS = {
    "family": (60, {"face_seen": 0.6, "spoken_to": 0.8, "wake_word": 0.3, "praise": 0.15, "petted": 0.2,
                    "toy_seen": 0.15, "played": 0.15, "joke": 0.1, "music": 0.05, "scold": 0.03,
                    "fell": 0.03, "helped_up": 0.03, "picked_up": 0.05, "put_down": 0.05, "question": 0.2,
                    "face_lost": 0.4, "new_object": 0.08, "greeting": 0.05, "goodbye": 0.03}, 4),
    "lonely": (60, {"face_seen": 0.005, "dark": 0.01, "new_object": 0.005}, 1),
    "rough": (60, {"fell": 0.4, "scold": 0.3, "loud_noise": 0.3, "bumped": 0.3, "task_failed": 0.3,
                   "stuck": 0.2, "helped_up": 0.1, "face_lost": 0.2, "goodbye": 0.1}, 2),
    "play": (40, {"toy_seen": 0.4, "played": 0.6, "picked_up": 0.2, "put_down": 0.2, "music": 0.2,
                  "praise": 0.2, "joke": 0.2, "fell": 0.1, "helped_up": 0.1}, 2),
    "bedtime": (40, {"dark": 0.2, "battery_low": 0.05, "goodbye": 0.05, "spoken_to": 0.05}, 1),
    "sad_owner": (40, {"user_sad": 0.3, "spoken_to": 0.3, "petted": 0.1, "user_happy": 0.05,
                       "face_seen": 0.1}, 1),
}
# probe: event -> feelings that count as the right response, and within how many seconds
PROBES = {
    "wake_word": ({"listening"}, 1.0), "fell": ({"surprised", "embarrassed"}, 1.0),
    "toy_seen": ({"excited", "playful"}, 1.0), "praise": ({"proud", "love", "joy"}, 1.0),
    "user_sad": ({"concerned"}, 1.5), "petted": ({"love"}, 1.0), "new_object": ({"curious"}, 1.0),
    "goodbye": ({"love", "concerned"}, 1.5), "music": ({"playful", "excited"}, 1.5),
    "scold": ({"embarrassed", "love"}, 1.5), "stuck": ({"determined"}, 2.0), "joke": ({"joy"}, 1.0),
    "loud_noise": ({"surprised"}, 1.0), "battery_low": ({"sleepy"}, 2.0),
}
TUNE = [("tau.joy", 5, 60), ("tau.excited", 3, 40), ("tau.love", 10, 90), ("tau.curious", 5, 60),
        ("tau.surprised", 1, 10), ("tau.proud", 5, 60), ("tau.playful", 5, 90), ("tau.content", 30, 300),
        ("tau.sleepy", 30, 400), ("tau.concerned", 5, 60), ("tau.embarrassed", 2, 30),
        ("tau.determined", 5, 60), ("tau.listening", 3, 30), ("gain", 0.5, 1.5), ("drive_gain", 0.1, 1.5),
        ("content_base", 0.05, 0.5), ("mood_pull", 0.02, 0.5), ("stick", 0.0, 0.3), ("min_hold", 0.3, 4.0),
        ("habituate", 0.3, 0.95)]


def params_from(x):
    p = json.loads(json.dumps(E.DEFAULTS))
    for (name, lo, hi), v in zip(TUNE, x):
        val = lo + (hi - lo) * float(np.clip(v, 0, 1))
        if name.startswith("tau."):
            p["tau"][name[4:]] = val
        else:
            p[name] = val
    return p


def x_from(p):
    out = []
    for name, lo, hi in TUNE:
        v = p["tau"][name[4:]] if name.startswith("tau.") else p[name]
        out.append((v - lo) / (hi - lo))
    return np.clip(out, 0, 1)


def live_day(params, day, seed):
    minutes, rates, people = DAYS[day]
    rng = np.random.default_rng(seed)
    emo = E.Emotions(params)
    names = list(rates)
    lam = np.array([rates[k] for k in names]) * DT / 60.0
    pleasure, shown, switches = [], [], 0
    flicker, last = 0, []
    for k in range(int(minutes * 60 / DT)):
        for i in np.where(rng.random(len(names)) < lam)[0]:
            emo.event(names[i], strength=float(rng.uniform(0.6, 1.0)), person=int(rng.integers(0, people)))
        prev = emo.shown
        emo.update(DT)
        if emo.shown != prev:
            switches += 1
            last.append((emo.t, emo.shown))
            if len(last) >= 3 and last[-1][1] == last[-3][1] and last[-1][0] - last[-3][0] < 1.5:
                flicker += 1
        pleasure.append(emo.pad()[0])
        shown.append(emo.shown)
    vals, counts = np.unique([str(x) for x in shown], return_counts=True)
    pr = counts / counts.sum()
    entropy = float(-(pr * np.log(pr)).sum() / math.log(len(E.EMOTIONS)))
    return dict(mean_pleasure=float(np.mean(pleasure)), min_pleasure=float(np.min(pleasure)),
                switches_per_min=switches / minutes, flicker=flicker, entropy=entropy,
                shown_share={v: round(float(c), 3) for v, c in zip(vals, pr)})


def probe(params, ev):
    want, within = PROBES[ev]
    emo = E.Emotions(params)
    for _ in range(int(30 / DT)):          # settle into calm
        emo.update(DT)
    emo.event(ev)
    hit, t_hit, held = False, None, 0.0
    for k in range(int(10 / DT)):
        emo.update(DT)
        if emo.shown in want:
            if not hit:
                hit, t_hit = True, (k + 1) * DT
            held += DT
    return hit and t_hit <= within, t_hit, held


def recovery(params):
    """seconds until pleasure is back above 0.5 after a burst of trouble"""
    emo = E.Emotions(params)
    for ev in ["fell", "scold", "loud_noise", "bumped", "task_failed", "fell", "scold"]:
        emo.event(ev)
        emo.update(1.0)
    for k in range(int(300 / DT)):
        emo.update(DT)
        if emo.pad()[0] >= 0.5:
            return (k + 1) * DT
    return 300.0


def score(params, seeds=(1, 2), detail=False):
    days = {d: [live_day(params, d, s) for s in seeds] for d in DAYS}
    agg = {d: {k: float(np.mean([r[k] for r in rs])) for k in ("mean_pleasure", "min_pleasure",
                                                                 "switches_per_min", "flicker", "entropy")}
           for d, rs in days.items()}

    def share(day, feelings):
        return float(np.mean([sum(r["shown_share"].get(f, 0.0) for f in feelings) for r in days[day]]))
    coping = share("rough", ("determined", "embarrassed", "surprised", "love", "concerned"))
    sleepy_bed = share("bedtime", ("sleepy",))
    caring = share("sad_owner", ("concerned", "love"))
    probes = {ev: probe(params, ev) for ev in PROBES}
    acc = np.mean([p[0] for p in probes.values()])
    hold = np.mean([min(p[2], 3.0) for p in probes.values()])
    rec = recovery(params)
    pleasure = np.mean([a["mean_pleasure"] for a in agg.values()])
    worst = min(a["min_pleasure"] for a in agg.values())
    cost = (-4.0 * pleasure - 3.0 * min(worst, 0.45) - 8.0 * acc - 0.5 * hold
            - 2.0 * agg["family"]["entropy"] - 1.0 * agg["play"]["entropy"]
            + 0.3 * max(0.0, agg["family"]["switches_per_min"] - 4.0)
            + 0.5 * sum(a["flicker"] for a in agg.values()) / 10.0
            + 0.02 * rec - 2.0 * min(coping, 0.4) - 2.0 * min(sleepy_bed, 0.5) - 2.0 * min(caring, 0.3))
    if detail:
        return cost, dict(days={d: dict(agg[d], shown_share=days[d][0]["shown_share"]) for d in days},
                          probes={ev: dict(ok=bool(p[0]), seconds=p[1], held=p[2]) for ev, p in probes.items()},
                          probe_accuracy=float(acc), recovery_s=rec, mean_pleasure=float(pleasure),
                          rough_day_coping_share=coping, bedtime_sleepy_share=sleepy_bed,
                          sad_owner_caring_share=caring,
                          lowest_pleasure=float(worst))
    return cost


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--gens", type=int, default=40)
    ap.add_argument("--pop", type=int, default=12)
    ap.add_argument("--out", default=os.path.join(C.MODELS, "emotion.json"))
    args = ap.parse_args()
    base = E.load_params(None)
    c0, d0 = score(base, detail=True)
    print(f"hand-set start: cost {c0:.2f}  probes {d0['probe_accuracy']:.2f}  pleasure {d0['mean_pleasure']:.2f}  "
          f"lowest {d0['lowest_pleasure']:.2f}", flush=True)
    es = cma.CMAEvolutionStrategy(x_from(base), 0.2, dict(popsize=args.pop, bounds=[0, 1], seed=4, verbose=-9))
    t0 = time.time()
    for g in range(args.gens):
        X = es.ask()
        costs = [score(params_from(x), seeds=(g, g + 100)) for x in X]
        es.tell(X, costs)
        if g % 5 == 0 or g == args.gens - 1:
            print(f"gen {g:3d}  best {min(costs):7.2f}  mean {np.mean(costs):7.2f}  ({time.time() - t0:.0f}s)", flush=True)
    best = params_from(es.result.xfavorite)
    c1, d1 = score(best, seeds=(500, 501, 502), detail=True)
    c0b, d0b = score(base, seeds=(500, 501, 502), detail=True)
    print(f"tuned: cost {c1:.2f} (hand-set {c0b:.2f})  probes {d1['probe_accuracy']:.2f}  "
          f"pleasure {d1['mean_pleasure']:.2f}  lowest {d1['lowest_pleasure']:.2f}  recovery {d1['recovery_s']:.0f}s")
    keep, det = (best, d1) if c1 <= c0b else (base, d0b)
    doc = dict(model="PIP's feelings (pi/pipmini/emotion/core.py)",
               trained_by="train/tune_emotions.py: CMA-ES over simulated days", generations=args.gens,
               params=keep, test=det, hand_set_test=d0b)
    with open(args.out, "w") as f:
        json.dump(doc, f, indent=1)
    print("saved", args.out)


if __name__ == "__main__":
    main()
