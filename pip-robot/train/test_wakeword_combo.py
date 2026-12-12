"""
test_wakeword_combo.py - does PocketSphinx keyword spotting help the learned wake-word head?

Runs the real streaming detector (pi/pipmini/voice/wakeword.py WakeWord, fed 80 ms blocks as on
the Pi) over long simulated recordings: "hey PIP"s mixed with sound-alike words and ordinary
sentences, in simulated rooms.  One recording uses the voices the head trained on (to choose the
rule), one uses voices it never heard (the honest test).

    head alone, threshold 0.99 x3     (the first rule)
    head alone, threshold 0.97 x3
    head 0.97 x3, or head >= 0.5 while PocketSphinx hears "hey pip" within 0.4 s

The winner is written into models/wakeword_head.json as "stream_rule" (WakeWord reads it).
    python3 test_wakeword_combo.py --minutes 10
"""
import argparse
import json
import os
import time

import numpy as np

import train_wakeword as TW
import train_wakeword_head as TH
from pipmini import config as C
from pipmini.voice import wakeword as WW

RATE = 16000
RULES = {
    "head 0.99 x3": dict(threshold=0.99, need=3, kws=False),
    "head 0.97 x3": dict(threshold=0.97, need=3, kws=False),
    "head 0.97 x3 + PocketSphinx": dict(threshold=0.97, need=3, kws=True, kws_threshold=1e-20,
                                       kws_head_lo=0.5, kws_window_s=0.4),
}


def recording(split, seed, minutes):
    rng = np.random.default_rng(seed)
    pos = TW.make_clips(TW.POSITIVE, 50, split, rng)
    neg = TW.make_clips(TW.CONFUSABLE + TW.SENTENCES, 100, split, rng)
    return TH.make_stream(pos, neg, rng, minutes)


def run(rule, audio, marks, features, head_path=None):
    use = ("head", "kws") if rule["kws"] else ("head",)
    w = WW.WakeWord(use=use, features=features, **({"head_path": head_path} if head_path else {}))
    features.reset()
    w.head.threshold, w.head.need = rule["threshold"], rule["need"]
    if rule["kws"]:
        w.kws = WW.Keyword(rule["kws_threshold"])
        w.kws_lo, w.kws_win = rule["kws_head_lo"], rule["kws_window_s"]
    fired = []
    for i in range(0, len(audio) - WW.CHUNK + 1, WW.CHUNK):
        if w.feed(audio[i:i + WW.CHUNK]):
            fired.append(i + WW.CHUNK)
    caught, false = set(), 0
    for h in fired:
        near = [k for k, (a, b) in enumerate(marks) if a - 0.2 * RATE <= h <= b + 1.5 * RATE]
        if near:
            caught.add(near[0])
        else:
            false += 1
    hours = len(audio) / RATE / 3600
    return dict(said=len(marks), caught=round(len(caught) / len(marks), 3), false_wakes=false,
                false_per_hour=round(false / hours, 1))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--minutes", type=float, default=10.0)
    ap.add_argument("--head", default=os.path.join(C.MODELS, "wakeword_head.npz"))
    args = ap.parse_args()
    t0 = time.time()
    features = WW.SpeechFeatures()
    recs = {"check (training voices)": recording("train", 11, args.minutes),
            "unseen voices": recording("test", 12, args.minutes)}
    print(f"recordings ready ({time.time() - t0:.0f}s)", flush=True)
    res = {}
    for name, rule in RULES.items():
        res[name] = {k: run(rule, a, m, features, args.head) for k, (a, m) in recs.items()}
        print(name, json.dumps(res[name]), f"({time.time() - t0:.0f}s)", flush=True)

    def merit(r):       # chosen on the check recording only
        c = r["check (training voices)"]
        return c["caught"] - 0.02 * max(0.0, c["false_per_hour"] - 2) - 0.002 * c["false_per_hour"]
    best = max(res, key=lambda k: merit(res[k]))
    path = os.path.splitext(args.head)[0] + ".json"
    meta = json.load(open(path))
    rule = {k: v for k, v in RULES[best].items() if k != "kws"}
    meta["stream_rule"] = dict(rule, name=best, chosen_on="check recording; unseen voices are the test")
    meta["stream_rules_tried"] = res
    with open(path, "w") as f:
        json.dump(meta, f, indent=1)
    print("chose", best, "->", path, f"({(time.time() - t0) / 60:.1f} min)")


if __name__ == "__main__":
    main()
