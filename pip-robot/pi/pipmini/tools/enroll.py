"""
enroll.py - teach PIP your own "hey PIP" (wake word model B: your voice)

    python3 -m pipmini.tools.enroll            record 5 times (more is better: 8-10)
    python3 -m pipmini.tools.enroll --test     then just listen and say when it hears you

Each recording is turned into openWakeWord speech features and kept as a template; PIP then
also wakes when something sounds very like one of them.  Saved in ~/.config/pipmini/.
"""
import argparse
import time

import numpy as np

from ..voice import wakeword as WW
from ._io import ask

RATE = 16000


def record(mic, secs=2.0):
    blocks = []
    n = int(secs * RATE / mic.block)
    for _ in range(n):
        blocks.append(mic.read())
    return np.concatenate(blocks)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--times", type=int, default=5)
    ap.add_argument("--test", action="store_true")
    ap.add_argument("--clear", action="store_true", help="forget the old recordings first")
    a = ap.parse_args()
    if not WW.SpeechFeatures.available():
        print("the openWakeWord feature models are missing: run pi/install.sh")
        return
    from ..hw.devices import Microphone
    mic = Microphone()
    feat = WW.SpeechFeatures()
    tpl = WW.Templates()
    if a.clear:
        tpl.items = []
    if not a.test:
        print("Say 'hey PIP' after each beep... (normal voice, about 1 m away)")
        for i in range(a.times):
            ask(f"  {i + 1}/{a.times}: press Enter, then say it")
            clip = record(mic, 2.0)
            if np.abs(clip).max() < 0.02:
                print("    too quiet - closer, or check the mic with pipmini.tools.mic_test")
                continue
            tpl.add(feat, clip)
            print("    got it")
        tpl.save()
        print(f"{len(tpl.items)} recordings kept")
    ww = WW.WakeWord(features=feat)
    print("listening: say 'hey PIP' (Ctrl+C to stop); models in use:", ww.which())
    try:
        while True:
            if ww.feed(mic.read()):
                print(f"  heard you! (head {ww.last_prob:.2f}, nearest recording {ww.last_dist:.3f})", flush=True)
    except KeyboardInterrupt:
        pass
    mic.close()


if __name__ == "__main__":
    main()
