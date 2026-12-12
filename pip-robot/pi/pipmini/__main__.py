"""python3 -m pipmini [--seconds N] [--no-vision] [--no-ears] [--voice espeak|piper|chirps]
                   [--asr auto|sphinx|vosk|whisper] [--walk auto|A|B]"""
import argparse
import signal

from .brain import Brain
from .hw import open_robot


def main():
    ap = argparse.ArgumentParser(description="run PIP")
    ap.add_argument("--seconds", type=float, default=None)
    ap.add_argument("--no-vision", action="store_true")
    ap.add_argument("--no-ears", action="store_true")
    ap.add_argument("--voice", default="auto")
    ap.add_argument("--robot", default="real", choices=["real", "mock", "sim"])
    ap.add_argument("--walk", default="auto", choices=["auto", "A", "B"],
                    help="walking model: A = step pattern + balance feedback (auto), B = A + the learned "
                         "network (faster and steadier, and as good as A in the whole-brain test, but it "
                         "wanders more)")
    ap.add_argument("--asr", default="auto", choices=["auto", "sphinx", "vosk", "whisper"],
                    help="speech to text: auto = Vosk if installed, else PocketSphinx (the one tested in simulation)")
    a = ap.parse_args()
    robot = open_robot(a.robot)
    for part, why in getattr(robot, "missing", {}).items():
        print(f"  {part}: not found ({why}) - carrying on without it")
    brain = Brain(robot, use_vision=not a.no_vision, use_ears=not a.no_ears, voice_engine=a.voice, asr=a.asr,
                  motion_model=a.walk)
    # "sudo systemctl stop pip" sends SIGTERM: stop the same way as Ctrl+C (servos go limp)
    signal.signal(signal.SIGTERM, lambda *_: brain.stop_flag.set())
    print("PIP is awake.  Ctrl+C to stop.")
    try:
        brain.run(a.seconds)
    finally:
        robot.close()


if __name__ == "__main__":
    main()
