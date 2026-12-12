"""
tune_asr_check.py - teach PIP when to say "say that again?" instead of acting on a mishearing.

The speech recogniser (PocketSphinx held to PIP's grammar) always answers with *some* phrase
from the grammar, even for words that aren't in it ("you're a good boy" came out as "you're
annoying").  asr.SphinxASR scores each answer: the grammar's match against a free decode of the
same sound as any speech sounds, per 10 ms frame.  This script sets the limit below which PIP
asks again, by trial and error on simulated speech:

1. Commands and everyday chat are spoken by the *training* voices (voicesim.py) in simulated
   rooms with noise, end-pointed by the Recorder, recognised and understood as on the robot.
2. Every limit is tried.  Cost of a limit: acting on a wrong body command 3, a wrong answer or
   feeling 1, asking again when it had heard right 1, asking again after chat 0.5.  The cheapest
   limit wins.
3. Checked on the *test* voices (never used to pick the limit): how many wrong actions it stops,
   how many right ones it asks to hear again.

    python3 tune_asr_check.py --n 300 --test 200      # writes pi/models/asr_check.json
"""
import argparse
import json
import os
import sys
import time

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "pi"))
import train_intent as TI  # noqa: E402
import voicesim as V  # noqa: E402
from pipmini import config as C  # noqa: E402
from pipmini.voice import asr as A  # noqa: E402
from pipmini.voice.intent import Understander  # noqa: E402
from test_voice import BODY  # noqa: E402

OUT = os.path.join(C.MODELS, "asr_check.json")


def utterances(n, split, seed, asr, und):
    """as test_voice.py: the room heard for 1 s, then the command, end-pointed by the Recorder"""
    rng = np.random.default_rng(seed)
    intents = [k for k in TI.T if k != "chat"]
    rows, tries = [], 0
    while len(rows) < n and tries < n * 3:
        tries += 1
        intent = intents[len(rows) % len(intents)] if rng.random() < 0.75 else "chat"
        text = TI.fill(str(rng.choice(TI.T[intent])), rng)
        e, v, p, s = V.random_voice(rng, split)
        a = V.synth(text, e, v, p, s)
        if a is None:
            continue
        a = V.room(V.trim(a), rng)
        a = a / (np.abs(a).max() + 1e-9) * rng.uniform(0.15, 0.6)
        bg = int(1.0 * A.RATE) // 1280 * 1280
        lead = bg + int(rng.uniform(0.2, 0.8) * A.RATE)
        short = lead - bg + len(a) + int(1.5 * A.RATE)
        snr = rng.uniform(12, 30) - 10 * np.log10((short + bg) / short)
        audio = V.mix(a, rng, short + bg, offset=lead, snr_db=snr)
        rec = A.Recorder()
        for blk in np.split(audio[:bg], bg // 1280):
            rec.background(blk)
        audio = audio[bg:]
        utt = None
        for blk in np.split(audio[:len(audio) // 1280 * 1280], len(audio) // 1280):
            r = rec.feed(blk)
            if r is not None:
                utt = r
                break
        heard, fit = asr.transcribe(utt if utt is not None and len(utt) else audio, score=True)
        got = und(heard)[0] if heard else "chat"
        rows.append(dict(intent=intent, said=A.clean(text), heard=heard, got=got, fit=fit))
    return rows


def cost(r, limit):
    """what one utterance costs under a limit (see the top of the file)"""
    if not r["heard"]:
        return 0.0                                     # nothing heard: PIP already says "hmm?"
    ask = r["fit"] is not None and r["fit"] < limit
    right = (r["got"] == r["intent"]) if r["intent"] != "chat" else r["got"] in ("chat",)
    if ask:
        return 0.5 if r["intent"] == "chat" else (1.0 if right else 0.0)
    if right:
        return 0.0
    return 3.0 if r["got"] in BODY else (0.0 if r["got"] == "chat" else 1.0)


def summary(rows, limit):
    heard = [r for r in rows if r["heard"]]
    cmd = [r for r in heard if r["intent"] != "chat"]
    chat = [r for r in heard if r["intent"] == "chat"]
    ask = lambda r: r["fit"] is not None and r["fit"] < limit   # noqa: E731
    right = [r for r in cmd if r["got"] == r["intent"]]
    wrong = [r for r in cmd if r["got"] != r["intent"]]
    wrong_body = [r for r in heard if r["got"] in BODY and r["got"] != r["intent"]]
    return dict(utterances=len(rows), commands=len(cmd), chat=len(chat),
                right_before=round(len(right) / max(len(cmd), 1), 3),
                right_asked_again=round(np.mean([ask(r) for r in right]) if right else 0.0, 3),
                wrong_caught=round(np.mean([ask(r) for r in wrong]) if wrong else 0.0, 3),
                wrong_body_moves_before=len(wrong_body),
                wrong_body_moves_after=int(sum(not ask(r) for r in wrong_body)),
                chat_asked_again=round(np.mean([ask(r) for r in chat]) if chat else 0.0, 3),
                acted_right_share_after=round(np.mean([r["got"] == r["intent"] for r in cmd if not ask(r)])
                                              if any(not ask(r) for r in cmd) else 0.0, 3),
                cost_per_utterance=round(float(np.mean([cost(r, limit) for r in rows])), 3))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=300)
    ap.add_argument("--test", type=int, default=200)
    args = ap.parse_args()
    t0 = time.time()
    asr, und = A.SphinxASR(), Understander()
    if not asr.phones:
        sys.exit("this PocketSphinx can't do the phone check")
    train = utterances(args.n, "train", 11, asr, und)
    print(f"{len(train)} training utterances ({time.time() - t0:.0f}s)", flush=True)
    fits = sorted({r["fit"] for r in train if r["fit"] is not None})
    tries = [-1e9] + [(a + b) / 2 for a, b in zip(fits, fits[1:])]
    costs = [float(np.mean([cost(r, lim) for r in train])) for lim in tries]
    best = tries[int(np.argmin(costs))]
    print("limit", round(best, 3), "cost", round(min(costs), 3), "no check:", round(costs[0], 3), flush=True)
    test = utterances(args.test, "test", 12, asr, und)
    res = dict(limit=round(best, 3), train=summary(train, best), train_no_check=summary(train, -1e9),
               test=summary(test, best), test_no_check=summary(test, -1e9))
    print(json.dumps(res, indent=1), flush=True)
    bad = [dict(said=r["said"], heard=r["heard"], got=r["got"], fit=r["fit"]) for r in test
           if r["heard"] and r["got"] != r["intent"]][:10]
    card = dict(model="ASR check: grammar match against a free phone decode (asr.SphinxASR.transcribe(score=True))",
                trained_by="train/tune_asr_check.py: picks the limit on simulated training voices in noisy rooms",
                rule="fit (x100 log score per frame) below the limit: PIP asks 'say that again?' instead of acting",
                limit=round(best, 3), costs="wrong body move 3, wrong answer 1, asking again when right 1, "
                                            "asking again after chat 0.5",
                results=res, examples_wrong_on_test=bad, minutes=round((time.time() - t0) / 60, 1))
    with open(OUT, "w") as f:
        json.dump(card, f, indent=1)
    print("saved", OUT)


if __name__ == "__main__":
    main()
