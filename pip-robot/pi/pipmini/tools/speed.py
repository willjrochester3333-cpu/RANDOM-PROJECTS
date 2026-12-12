"""
speed.py - does every part of PIP's brain keep up on this computer?

    python3 -m pipmini.tools.speed

Times each model on made-up input (no robot needed) against how often PIP runs it: motion 50
times a second, the wake word 12.5, the camera 10, faces about 7, toys 2 to 3, the main loop 10.
On the Pi every line should say ok.  "Share of the Pi" adds up what the always-on parts use
together; the Pi has 4 cores, and below about 1.5 cores PIP keeps up with room to spare.

Things that run only now and then (understanding a command, starting to talk) are timed as a
wait: how long until PIP answers.
"""
import os
import shutil
import subprocess
import time

import numpy as np

from .. import config as C


def timed(fn, n, warm=2):
    for _ in range(warm):
        fn()
    ts = []
    for _ in range(n):
        t = time.perf_counter()
        fn()
        ts.append(time.perf_counter() - t)
    ts = np.array(ts) * 1000.0
    return float(np.median(ts)), float(np.percentile(ts, 95))


def test_frame(seed=0):
    """a busy-looking 640 x 480 picture: a gradient room with coloured boxes"""
    rng = np.random.default_rng(seed)
    w, h = C.CAMERA_SIZE
    y, x = np.mgrid[0:h, 0:w]
    img = np.stack([90 + 60 * x / w, 100 + 40 * y / h, 120 - 30 * x / w], -1)
    for _ in range(12):
        x0, y0 = rng.integers(0, w - 60), rng.integers(0, h - 60)
        img[y0:y0 + rng.integers(20, 120), x0:x0 + rng.integers(20, 120)] = rng.integers(0, 255, 3)
    img += rng.normal(0, 4, img.shape)
    return np.clip(img, 0, 255).astype(np.uint8)


def spoken(text, rate=16000):
    """text said by eSpeak at the microphone's rate, or None"""
    exe = shutil.which("espeak-ng") or shutil.which("espeak")
    if not exe:
        return None
    from ..voice.speak import wav_to_float, resample
    out = subprocess.run([exe, "--stdout", "-v", "en-us", text], capture_output=True, check=True).stdout
    a, r = wav_to_float(out)
    a = resample(a, r / rate) if r != rate else a
    pad = np.zeros(int(0.4 * rate), np.float32)
    return np.concatenate([pad, a.astype(np.float32) * 0.5, pad])


def main():
    from ..hw.mock import MockRobot
    rows = []            # (part, per second, median ms, 95% ms)
    waits = []           # (what, ms, fine below ms)

    def add(part, rate, fn, n):
        try:
            med, p95 = timed(fn, n)
            rows.append((part, rate, med, p95))
        except Exception as e:               # noqa: BLE001 - a missing part is reported, not fatal
            rows.append((part, rate, None, f"{type(e).__name__}: {e}"))
        print(".", end="", flush=True)

    robot = MockRobot()
    img = test_frame()
    robot.camera.frame = lambda fresh=False: img

    from ..motion.controller import Motion
    m = Motion(robot)
    m.walk(0.03)
    add("motion: balance and walking", C.SERVO_HZ, lambda: m.tick(1.0 / C.SERVO_HZ), 300)

    from ..vision.scene import Scene
    sc = Scene("B")
    add("camera: movement and light", 10, lambda: sc.update(img, self_moving=False), 50)
    from ..vision.faces import Faces
    f = Faces()
    if f.available():
        add("camera: faces (and cats)", 1 / 0.15, lambda: f.update(img), 30)
    from ..vision.objects import ItemFinder, MODEL_FILE
    if os.path.exists(MODEL_FILE):
        finder = ItemFinder()
        add("camera: toys and things", 1 / 0.3, lambda: finder.detect(img, with_features=True), 30)

    from ..voice.wakeword import WakeWord, CHUNK
    ww = WakeWord()
    block = (np.random.default_rng(1).normal(0, 0.01, CHUNK)).astype(np.float32)
    add("ears: wake word", 16000 / CHUNK, lambda: ww.feed(block), 60)

    from ..brain import Brain
    b = Brain(MockRobot(), use_vision=False, use_ears=False, voice_engine="chirps")
    add("main loop: feelings, what to do, eyes", 10, lambda: b.tick(0.1), 100)
    print()

    try:
        from ..voice.asr import make_asr
        from ..voice.intent import Understander
        asr = make_asr("auto")
        audio = spoken("walk forward")
        if asr is not None and audio is not None:
            t = time.perf_counter()
            text = asr.transcribe(audio, score=True) if hasattr(asr, "phones") else asr.transcribe(audio)
            text = text[0] if isinstance(text, tuple) else text
            Understander()(text or "walk forward")
            waits.append((f"understand a command after it ends ({getattr(asr, 'name', 'asr')}, heard '{text}')",
                          (time.perf_counter() - t) * 1000, 1500))
    except Exception as e:                   # noqa: BLE001
        print("speech recognition:", type(e).__name__, e)
    try:
        from ..voice.speak import make_engine
        eng = make_engine("auto")
        if eng is not None:
            t = time.perf_counter()
            eng.render("Hello! I'm PIP! Shall we play?")
            waits.append((f"start saying a sentence ({type(eng).__name__})", (time.perf_counter() - t) * 1000, 700))
    except Exception as e:                   # noqa: BLE001
        print("speech:", type(e).__name__, e)

    print(f"\n{'part':40s} {'per s':>6s} {'median':>8s} {'95%':>8s}  share of a core")
    total = 0.0
    for part, rate, med, p95 in rows:
        if med is None:
            print(f"{part:40s} {rate:6.1f}   MISSING  {p95}")
            continue
        share = rate * med / 1000.0
        total += share
        ok = "ok" if p95 < 1000.0 / rate * 0.5 else ("tight" if p95 < 1000.0 / rate else "TOO SLOW")
        print(f"{part:40s} {rate:6.1f} {med:7.2f}ms {p95:7.2f}ms  {share:5.2f}  {ok}")
    verdict = "ok" if total < 1.5 else ("tight" if total < 3.0 else "TOO SLOW")
    print(f"{'share of the Pi, all together':40s} {'':6s} {'':8s} {'':8s}  {total:5.2f} of 4 cores  {verdict}")
    for what, ms, fine in waits:
        print(f"{what}: {ms:.0f} ms  {'ok' if ms < fine else 'slow'}")
    return rows, waits


if __name__ == "__main__":
    main()
