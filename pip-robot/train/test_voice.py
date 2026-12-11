"""
test_voice.py - build PIP's speech grammar and test the whole voice path in simulation

    sound -> end-pointing (Recorder) -> speech to text (asr.py model A: PocketSphinx + grammar)
          -> what it means (intent.py)

1. The grammar is every phrasing in the intent training templates, with slot words filled in
   (models/commands.jsgf, models/commands_words.json for Vosk's limited mode).
2. Commands are spoken by voices from synthesisers the models never trained on (voicesim.py,
   "test" voices), in simulated rooms with noise, after a little silence.
3. Scored: was the end of speech found, exact words, and the final meaning (intent) right?
   Also: everyday chat (outside the grammar) must not turn into a body command too often.

    python3 test_voice.py --n 150
"""
import argparse
import json
import os
import re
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

BODY = {"walk_forward", "walk_backward", "turn_left", "turn_right", "come_here", "sit_down", "stand_up",
        "dance", "follow_me", "go_to_sleep"}


def phrases(rng, per=4):
    out = []
    for intent, temps in TI.T.items():
        for t in temps:
            for _ in range(per):
                out.append(TI.fill(t, rng))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=150)
    args = ap.parse_args()
    rng = np.random.default_rng(3)
    n_ph, n_w = A.build_grammar(phrases(rng))
    print(f"grammar: {n_ph} phrasings, {n_w} words", flush=True)
    asr = A.SphinxASR()
    und = Understander()
    t0 = time.time()
    rows = []
    intents = [k for k in TI.T if k != "chat"]
    tries = 0
    while len(rows) < args.n and tries < args.n * 3:
        tries += 1
        intent = intents[len(rows) % len(intents)] if rng.random() < 0.8 else "chat"
        text = TI.fill(str(rng.choice(TI.T[intent])), rng)
        e, v, p, s = V.random_voice(rng, "test")
        a = V.synth(text, e, v, p, s)
        if a is None:
            continue
        a = V.room(V.trim(a), rng)
        a = a / (np.abs(a).max() + 1e-9) * rng.uniform(0.15, 0.6)
        # the room is heard for a while before the wake word (PIP is always listening for it),
        # so the recorder knows the noise level: 1 s of that, then the command starts 0.2-0.8 s later
        bg = int(1.0 * A.RATE) // 1280 * 1280
        lead = bg + int(rng.uniform(0.2, 0.8) * A.RATE)
        short = lead - bg + len(a) + int(1.5 * A.RATE)          # the window the noise level is set for
        snr = rng.uniform(12, 30) - 10 * np.log10((short + bg) / short)   # same noise as without the lead-in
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
        ended = utt is not None and len(utt) > 0
        heard = asr.transcribe(utt if ended else audio)
        got = und(heard)[0] if heard else "chat"
        rows.append(dict(intent=intent, text=A.clean(text), heard=heard, got=got, ended=ended))
    t = time.time() - t0
    cmd = [r for r in rows if r["intent"] != "chat"]
    chat = [r for r in rows if r["intent"] == "chat"]
    res = dict(utterances=len(rows), seconds_each=round(t / max(1, len(rows)), 2),
               end_found=round(np.mean([r["ended"] for r in rows]), 3),
               exact_words=round(np.mean([r["heard"] == re.sub(r"\s+", " ", r["text"]) for r in cmd]), 3),
               meaning_right=round(np.mean([r["got"] == r["intent"] for r in cmd]), 3),
               body_commands_right=round(np.mean([r["got"] == r["intent"] for r in cmd if r["intent"] in BODY] or [0]), 3),
               chat_became_body_command=round(np.mean([r["got"] in BODY for r in chat] or [0]), 3),
               examples=[{k: r[k] for k in ("text", "heard", "intent", "got")} for r in rows[:12]])
    print(json.dumps(res, indent=1))
    out = os.path.join(C.MODELS, "voice.json")
    with open(out, "w") as f:
        json.dump(dict(model="ASR A: PocketSphinx + PIP's grammar, then the intent model",
                       tested_by="train/test_voice.py: unseen synthetic voices in simulated rooms",
                       note="Vosk (B) and faster-whisper (C) could not be downloaded here: check them on the Pi",
                       results=res), f, indent=1)
    print("saved", out)


if __name__ == "__main__":
    main()
