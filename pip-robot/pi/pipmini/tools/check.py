"""
check.py - test PIP's parts one at a time, as you build it

    python3 -m pipmini.tools.check            everything, asking before anything moves
    python3 -m pipmini.tools.check camera     just one part (servos imu sonar leds laser camera mic speaker)
    python3 -m pipmini.tools.check --skip sonar     everything but the parts not fitted yet

Ctrl+C stops it at any point: the servos go limp and the LEDs and laser go off.

Servos move only a few degrees around their centre, slowly.  Hold PIP in the air (or put it on
a box with its legs hanging) before the servo test.
"""
import argparse
import math
import os
import time

import numpy as np

from .. import config as C
from ._io import yes


def check_servos(robot):
    if not yes("Servo test: PIP held up, legs free to move. Start?"):
        return "skipped"
    s = robot.servos
    for _ in range(60):                  # the servos wake one at a time, legs first
        s.move({j: 0.0 for j in C.JOINTS})
        time.sleep(0.02)
    for j in C.JOINTS:
        print(f"  {j:12s} (channel {C.CHANNEL[j]:2d}): wiggling 10 degrees", flush=True)
        for a in (10, 0, -10 if j != "jaw" else 5, 0):
            for _ in range(15):
                s.move({j: float(a)})
                time.sleep(0.02)
        time.sleep(0.2)
    s.relax()
    ok = yes("Did every servo wiggle, and only the one named?")
    return "ok" if ok else "check the wiring table in docs/WIRING.md section 2"


def check_imu(robot):
    imu = robot.imu
    print("  hold PIP still and upright...")
    gs = []
    for _ in range(50):
        g, gyro = imu.update()
        gs.append(np.r_[g, gyro])
        time.sleep(0.02)
    gs = np.array(gs)
    g = gs[:, :3].mean(0)
    rate = np.degrees(np.abs(gs[:, 3:]).mean())
    lean = imu.lean() if hasattr(imu, "lean") else (0, 0)
    print(f"  gravity {np.round(g, 2)} (should be about 0 0 -1), lean {lean[0]:+.1f} fwd {lean[1]:+.1f} left, "
          f"turn-rate noise {rate:.2f} deg/s")
    if abs(g[2] + 1) > 0.2:
        return "gravity is not straight down: run  python3 -m pipmini.tools.calibrate imu"
    return "ok"


def check_sonar(robot):
    vals = []
    for _ in range(15):                  # 1.5 s of readings
        time.sleep(0.1)
        v = robot.sonar.read()
        if v is not None:
            vals.append(v)
    if getattr(robot.sonar, "pings", 1) and not getattr(robot.sonar, "echoes", 1):
        return ("no echo at all: is it plugged in?  VCC to 3.3 V (pin 17), GND (pin 20), "
                "Trig to GPIO 23 (pin 16), Echo to GPIO 24 (pin 18); see docs/WIRING.md section 3")
    if not vals:
        return "it answers, but sees nothing within 2 m: put your hand 20 cm in front and run again"
    print(f"  distance ahead: {np.median(vals) * 100:.0f} cm (put your hand 20 cm in front and run again)")
    return "ok"


def check_leds(robot):
    n = C.LED_COUNT
    for col in ((255, 0, 0), (0, 255, 0), (0, 0, 255), (255, 154, 0)):
        robot.leds.show([col] * n)
        time.sleep(0.6)
    for i in range(n):
        robot.leds.show([(0, 0, 0)] * i + [(255, 255, 255)] + [(0, 0, 0)] * (n - i - 1))
        time.sleep(0.08)
    robot.leds.show([])
    return "ok" if yes("Red, green, blue, orange, then one white LED running round?") else \
        "colours wrong: set LED_ORDER (config.py); nothing: see pi/README.md"


def check_laser(robot):
    print("  laser flashes 3 times - never look into it, point PIP at a wall")
    for _ in range(3):
        robot.laser.pulse(0.05)
        time.sleep(0.5)
    return "ok" if yes("Did you see 3 red flashes on the wall?") else "check the MOSFET board on GPIO 25"


def check_camera(robot):
    img = robot.camera.frame()
    if img is None:
        return "no picture"
    about = getattr(robot.camera, "about", None)
    if about:
        print(f"  {about()}")
    path = os.path.expanduser("~/pip_camera.jpg")
    try:
        import cv2
        cv2.imwrite(path, img[:, :, ::-1])
        print(f"  saved {path} ({img.shape[1]} x {img.shape[0]}), brightness {img.mean():.0f}")
    except ImportError:
        print(f"  got a {img.shape[1]} x {img.shape[0]} picture, brightness {img.mean():.0f}")
    return "ok" if 10 < img.mean() < 245 else "picture all black or all white"


def check_mic(robot):
    print("  say something for 3 seconds...")
    lv = []
    t0 = time.time()
    while time.time() - t0 < 3:
        b = robot.mic.read()
        lv.append(float(np.sqrt(np.mean(np.square(b)))))
    lv = np.array(lv)
    print(f"  quiet level {np.percentile(lv, 10):.4f}, loudest {lv.max():.3f}")
    if lv.max() < 0.01:
        return "very quiet: alsamixer (F6, USB card) and raise Mic capture"
    return "ok"


def check_speaker(robot):
    t = np.arange(int(0.4 * 22050)) / 22050
    beep = (0.3 * np.sin(2 * math.pi * 880 * t) * np.minimum(1, (0.4 - t) * 20)).astype(np.float32)
    robot.speaker.play(beep, 22050)
    from ..voice.speak import Voice
    Voice(robot.speaker).say("Hello! I'm PIP!")
    return "ok" if yes("Did you hear a beep and 'Hello, I'm PIP'?") else "alsamixer: is the USB card the default?"


PARTS = dict(imu=check_imu, sonar=check_sonar, leds=check_leds, camera=check_camera, mic=check_mic,
             speaker=check_speaker, laser=check_laser, servos=check_servos)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("parts", nargs="*", default=list(PARTS), help=" ".join(PARTS))
    ap.add_argument("--skip", nargs="+", default=[], metavar="PART", help="parts to leave out, e.g. --skip sonar")
    a = ap.parse_args(argv)
    bad = [p for p in a.parts + a.skip if p not in PARTS]
    if bad:
        ap.error(f"unknown part {' '.join(bad)}: the parts are {' '.join(PARTS)}")
    parts = [p for p in a.parts if p not in a.skip]
    from .. import hw
    robot = hw.open_robot("real", want=tuple(parts))
    results = {}
    try:
        for name in parts:
            if name in robot.missing:
                results[name] = f"not found: {robot.missing[name]}"
                print(f"{name}: {results[name]}")
                continue
            print(f"{name}:")
            try:
                results[name] = PARTS[name](robot)
            except Exception as e:                   # report and carry on with the next part
                results[name] = f"error: {type(e).__name__}: {e}"
            print(f"  -> {results[name]}")
    except KeyboardInterrupt:
        print("\nstopped (Ctrl+C)")
    finally:
        for off in (lambda: robot.servos.relax(), lambda: robot.leds.show([]), lambda: robot.laser.off()):
            try:
                off()
            except Exception:
                pass
        robot.close()
    print("\nsummary:")
    for k, v in results.items():
        print(f"  {k:8s} {v}")
    for k in parts:
        if k not in results:
            print(f"  {k:8s} not tested")


if __name__ == "__main__":
    main()
