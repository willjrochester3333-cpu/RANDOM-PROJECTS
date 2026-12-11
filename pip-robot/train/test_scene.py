"""
test_scene.py - test PIP's light and motion sense (pi/pipmini/vision/scene.py) in simulated rooms

Short videos (10 frames a second) in random rooms:
  still           nothing moves                          -> no motion
  head turning    PIP turns its head 15 deg/s            -> no motion
  toy rolling     a toy rolls across the floor           -> motion
  both            a toy rolls while PIP turns its head   -> motion
  lights off      the room goes dark halfway             -> "lights_off", no motion
The camera's auto exposure is simulated (it adapts over a few frames), with sensor noise.

Motion model A is told when PIP moves (it can't see anything then, by design); model B is never
told, to show whether it cancels PIP's own movement by itself.

    python3 test_scene.py --videos 12
"""
import argparse
import json
import math
import os
import sys

import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "pi"))
import visionsim as V  # noqa: E402
from pipmini import config as C  # noqa: E402
from pipmini.vision.scene import Background, FrameDiff, Light  # noqa: E402

KINDS = ["still", "head turning", "toy rolling", "both", "lights off"]


def video(room, rng, kind, frames=30):
    room.random_eye(held=False)
    room.relight()
    used = room.scatter(n=int(rng.integers(1, 3)))
    if kind in ("toy rolling", "both") and not used:
        return None
    pos0, R0 = room.cam["pos"].copy(), room.cam["R"]
    yaw0 = math.atan2(-R0[1, 2], -R0[0, 2])
    pitch0 = math.asin(np.clip(-R0[2, 2], -1, 1))
    mover, mdir = None, None
    if kind in ("toy rolling", "both"):
        mover = room.toys[used[0]]
        side = np.array([math.sin(yaw0), -math.cos(yaw0), 0.0]) * (1 if rng.random() < 0.5 else -1)
        mdir = side * rng.uniform(0.02, 0.04)                 # 2-4 cm per frame: 0.2-0.4 m/s
    base = room.m.light_diffuse.copy()
    amb = room.m.vis.headlight.ambient.copy()
    dif = room.m.vis.headlight.diffuse.copy()
    gain, out = None, []
    for k in range(frames):
        yaw = yaw0 + (math.radians(1.5) * k if kind in ("head turning", "both") else 0.0)
        room.set_eye(pos0, yaw, pitch0)
        if mover is not None:
            p = room.d.mocap_pos[mover["mocap"]].copy()
            room.d.mocap_pos[mover["mocap"]] = p + mdir
        if kind == "lights off" and k == frames // 2:
            room.m.light_diffuse[:] = base * 0.08
            room.m.vis.headlight.ambient[:] = amb * 0.08
            room.m.vis.headlight.diffuse[:] = dif * 0.08
        r = room.render(seg=mover is not None)
        raw = cv2.resize(r["rgb"], (160, 120), interpolation=cv2.INTER_AREA).astype(np.float32)
        visible = True
        if mover is not None:
            visible = bool((room.geom_toy[np.clip(r["seg"], 0, None)] == used[0])[r["seg"] >= 0].sum() > 20)
        want = float(np.clip(0.42 * 255 / max(raw.mean(), 1.0), 0.6, 8.0))
        gain = want if gain is None else gain + 0.35 * (want - gain)          # auto exposure catches up
        img = np.clip(raw * gain + rng.normal(0, 2.5, raw.shape) * math.sqrt(gain), 0, 255).astype(np.uint8)
        out.append((img, gain, visible))
    room.m.light_diffuse[:] = base
    room.m.vis.headlight.ambient[:] = amb
    room.m.vis.headlight.diffuse[:] = dif
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--videos", type=int, default=12)
    args = ap.parse_args()
    rng = np.random.default_rng(31)
    stats = {k: {m: [0, 0] for m in ("A (told when PIP moves)", "A (not told)", "B (not told)")} for k in KINDS}
    light = {k: dict(videos=0, lights_off_heard=0, false_light_events=0) for k in KINDS}
    for v in range(args.videos):
        room = V.Room(rng, split="test")
        for kind in KINDS:
            vid = None
            for _ in range(5):
                vid = video(room, rng, kind)
                if vid is not None:
                    break
            if vid is None:
                continue
            models = {"A (told when PIP moves)": FrameDiff(), "A (not told)": FrameDiff(), "B (not told)": Background()}
            lt = Light()
            heard_off = False
            for k, (img, gain, visible) in enumerate(vid):
                ev = lt.update(img, exposure_us=33000, gain=gain)
                if "lights_off" in ev and kind == "lights off":
                    heard_off = True
                elif any(e in ("lights_off", "lights_on") for e in ev):
                    light[kind]["false_light_events"] += 1
                if k < 3:                                 # let the models settle
                    for name, m in models.items():
                        m.update(img, self_moving=False)
                    continue
                turning = kind in ("head turning", "both")
                for name, m in models.items():
                    told = name.startswith("A (told") and turning
                    res = m.update(img, self_moving=told)
                    truth = kind in ("toy rolling", "both") and visible
                    if kind in ("toy rolling", "both") and not visible:
                        continue
                    s = stats[kind][name]
                    s[0] += int(res["moving"] == truth)
                    s[1] += 1
            light[kind]["videos"] += 1
            light[kind]["lights_off_heard"] += int(heard_off)
        room.close()
        print(f"room {v + 1}/{args.videos} done", flush=True)
    report = {}
    for kind in KINDS:
        report[kind] = {name: round(c / max(n, 1), 3) for name, (c, n) in stats[kind].items()}
        print(f"{kind:13s} right per frame:", report[kind], "| light:", light[kind], flush=True)
    out = os.path.join(C.MODELS, "scene.json")
    with open(out, "w") as f:
        json.dump(dict(models="motion A: FrameDiff, motion B: Background with self-motion cancelled; Light",
                       tested_by="train/test_scene.py: videos in simulated rooms with auto exposure",
                       right_per_frame=report, light=light,
                       note="'right per frame' = moving/not moving matches the truth"), f, indent=1)
    print("saved", out)


if __name__ == "__main__":
    main()
