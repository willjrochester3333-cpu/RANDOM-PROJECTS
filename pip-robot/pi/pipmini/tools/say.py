"""
say.py - PIP speaks

    python3 -m pipmini.tools.say "Hello! I'm PIP!"
    python3 -m pipmini.tools.say "Wheee!" --engine chirps --feeling excited
    python3 -m pipmini.tools.say "Hi" --engine piper        (after installing a Piper voice)
"""
import argparse
import time

from ..emotion.expression import STYLE, Expression


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("text")
    ap.add_argument("--engine", default="auto", choices=["auto", "espeak", "piper", "chirps"])
    ap.add_argument("--feeling", default="joy", choices=sorted(STYLE))
    ap.add_argument("--save", help="write a .wav file instead of playing it")
    a = ap.parse_args()
    from ..voice.speak import Voice
    ex = Expression(a.feeling, 0.6, (0.6, 0.3, 0.3))
    if a.save:
        import soundfile as sf

        class Nothing:
            busy = False
        v = Voice(Nothing(), engine=a.engine)
        audio, rate, name = v.render(a.text, ex.voice)
        sf.write(a.save, audio, rate)
        print(f"saved {a.save} ({name}, {len(audio) / rate:.1f} s)")
        return
    from ..hw.devices import Speaker
    v = Voice(Speaker(), engine=a.engine)
    print("voice:", v.engine.name)
    v.say(a.text, ex.voice)
    while v.busy(0.0):
        time.sleep(0.05)


if __name__ == "__main__":
    main()
