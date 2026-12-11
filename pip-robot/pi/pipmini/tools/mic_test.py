"""
mic_test.py - what PIP hears

    python3 -m pipmini.tools.mic_test               level meter + wake word + what was said
    python3 -m pipmini.tools.mic_test --asr vosk    try speech model B (or sphinx, whisper)

Say "hey PIP", wait for "listening...", then a command ("walk forward", "what's your name").
"""
import argparse

import numpy as np

from ..voice import Ears
from ..voice.asr import make_asr, SphinxASR, VoskASR, WhisperASR


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--asr", default="auto", choices=["auto", "sphinx", "vosk", "whisper"])
    a = ap.parse_args()
    from ..hw.devices import Microphone
    mic = Microphone()
    asr = {"auto": lambda: make_asr("auto"), "sphinx": SphinxASR, "vosk": VoskASR, "whisper": WhisperASR}[a.asr]()
    print("speech to text:", type(asr).__name__)

    def heard(h):
        print(f"\n  heard: '{h.text}'  ->  {h.intent} {h.slots or ''} ({h.confidence:.2f})", flush=True)

    def event(e):
        print(f"\n  [{e}]" + (" listening..." if e == "wake_word" else ""), flush=True)

    ears = Ears(mic, on_heard=heard, on_event=event, asr=asr)
    print("wake word models:", ears.wake.which(), " (Ctrl+C to stop)")
    try:
        while True:
            b = mic.read()
            ears.step(b)
            lv = float(np.sqrt(np.mean(b * b)))
            bar = "#" * int(min(40, lv * 400))
            print(f"\r  level {lv:.3f} {bar:40s} wake {ears.wake.last_prob:.2f}", end="", flush=True)
    except KeyboardInterrupt:
        print()
    mic.close()


if __name__ == "__main__":
    main()
