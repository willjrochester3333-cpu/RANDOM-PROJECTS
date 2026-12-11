"""
test_depth.py - test PIP's laser range finder (and the ultrasonic fusion) in simulated rooms

For each simulated robot the laser is mounted a little crooked (up to 1.5 degrees), as a real
build will be.  PIP looks at random things in random rooms; the laser ray is traced to the first
surface it meets, and its dot is drawn into the "on" frame with a brightness that depends on the
surface, the distance and the camera's exposure.  Frames are re-rendered from slightly different
poses for "head still", "head turning slowly" and "walking".

Models compared (pi/pipmini/vision/depth.py):
  A      off/on pair, the build's nominal numbers
  A+cal  off/on pair, calibrated from 6 known distances
  B      off/on/off triple, calibrated
  C      laser + ultrasonic fusion (obstacle within 25 cm ahead?)

    python3 test_depth.py --robots 4 --shots 60
"""
import argparse
import json
import math
import os
import sys
import time

import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "pi"))
import visionsim as V  # noqa: E402
from pipmini import config as C  # noqa: E402
from pipmini.vision.depth import LaserRanger, RangeFusion  # noqa: E402

FW, FH = 640, 480
MOTION = {"still": (0.01, 0.0002), "turning slowly": (0.17, 0.0005), "walking": (0.35, 0.002)}


def rotate(v, axis, deg):
    return V.mat_from_quat(V.rot(axis, deg)) @ v


class Robot:
    def __init__(self, rng):
        self.yaw = rng.uniform(-1.5, 1.5)          # laser mount error, degrees
        self.pitch = rng.uniform(-1.5, 1.5)
        self.side = C.LASER_SIDE
        R0 = np.eye(3)
        # the dot's row and its column at infinity, from the mount error
        f = C.CAMERA_FOCAL_PX
        self.row = FH / 2 - 0.5 - f * math.tan(math.radians(self.pitch))
        self.x0_true = FW / 2 - 0.5 + f * math.tan(math.radians(self.yaw)) * self.side
        del R0

    def beam(self, room):
        R = room.cam["R"]
        right, up, fwd = R[:, 0], R[:, 1], -R[:, 2]
        origin = room.cam["pos"] + C.LASER_BASELINE_M * self.side * right
        d = rotate(fwd, up, -self.yaw * self.side)
        d = rotate(d, right, self.pitch)
        return origin, d / np.linalg.norm(d)


def shoot(room, robot, rng, motion, eye=None):
    """off, on, off frames and the truth; None if the laser hits nothing useful"""
    if eye is None:
        room.random_eye(held=False)
        room.relight()
        room.scatter()
    pos0, R0 = room.cam["pos"].copy(), room.cam["R"].copy()
    yaw0 = math.atan2(-R0[1, 2], -R0[0, 2])
    pitch0 = math.asin(np.clip(-R0[2, 2], -1, 1))
    origin, d = robot.beam(room)
    dist, gid = room.ray(origin, d)
    if dist is None or dist > 4.5:
        return None
    P = origin + dist * d
    z_true = float((P - pos0) @ (-R0[:, 2]))
    if z_true < 0.08:
        return None
    rot_deg, move_m = MOTION[motion]
    frames = []
    base = None
    gain = None
    for k in range(3):
        yaw = yaw0 + math.radians(rng.normal(0, rot_deg) if k != 1 else 0)
        pitch = pitch0 + math.radians(rng.normal(0, rot_deg * 0.5) if k != 1 else 0)
        pos = pos0 + (rng.normal(0, move_m, 3) if k != 1 else 0)
        room.set_eye(pos, yaw, pitch)
        img = room.render(size=(FW, FH), depth=(k == 1))
        rgb = img["rgb"].astype(np.float32)
        if gain is None:
            gain = float(np.clip(rng.uniform(0.35, 0.5) / max(rgb.mean() / 255, 1e-3), 0.6, 4.0))
        rgb *= gain * rng.uniform(0.985, 1.015)           # exposure flicker between frames
        if k == 1:
            u, v, zc = room.project(P, FW, FH)
            visible = 0 <= u < FW and 0 <= v < FH and img["depth"][int(v), int(u)] > zc - 0.02
            if visible:
                surf = rgb[int(v), int(u)] / 255.0 / gain
                rho = 0.15 + 0.85 * float(np.clip(surf.mean() * 1.5, 0, 1))
                amp = 420 * rho * min(1.0, (1.2 / zc) ** 2) * gain ** 0.5
                if rng.random() < 0.1:                     # shiny or black: most light lost
                    amp *= rng.uniform(0.05, 0.3)
                sig = max(0.7, 0.5 * (C.CAMERA_FOCAL_PX / zc) * (0.002 + 0.001 * zc))
                r = int(4 * sig) + 2
                ys, xs = np.mgrid[max(0, int(v) - r):min(FH, int(v) + r + 1), max(0, int(u) - r):min(FW, int(u) + r + 1)]
                g = np.exp(-((xs - u) ** 2 + (ys - v) ** 2) / (2 * sig * sig))
                rgb[ys, xs, 0] += amp * g
                rgb[ys, xs, 1] += 0.18 * amp * g
                rgb[ys, xs, 2] += 0.18 * amp * g
            base = dict(u=u, v=v, visible=visible)
        rgb += rng.normal(0, 2.0 + 1.5 * gain, rgb.shape)
        frames.append(np.clip(rgb, 0, 255).astype(np.uint8))
    room.set_eye(pos0, yaw0, pitch0)
    return dict(off=frames[0], on=frames[1], off2=frames[2], z=z_true, **base)


def sonar(room, rng, max_range=4.0):
    """HC-SR04 on the chest, 12 cm below the eye, level, facing where PIP faces"""
    R = room.cam["R"]
    fwd = -R[:, 2].copy()
    fwd[2] = 0
    fwd /= np.linalg.norm(fwd) + 1e-9
    origin = room.cam["pos"] - np.array([0, 0, 0.12])
    best = None
    for az in np.linspace(-12, 12, 7):
        for el in np.linspace(-12, 12, 5):
            d = rotate(rotate(fwd, [0, 0, 1], az), np.cross(fwd, [0, 0, 1]), el)
            dist, gid = room.ray(origin, d)
            if dist is not None and (best is None or dist < best):
                best = dist
    if best is None or best > max_range or rng.random() < 0.04:
        return max_range                                   # no echo: reads "far"
    return best + rng.normal(0, 0.003 + 0.01 * best)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--robots", type=int, default=4)
    ap.add_argument("--shots", type=int, default=60)
    args = ap.parse_args()
    rng = np.random.default_rng(21)
    t0 = time.time()
    res = {m: {k: [] for k in ("A", "A+cal", "B")} for m in MOTION}
    fusion = dict(sonar=[], fused=[], truth=[])
    for r in range(args.robots):
        robot = Robot(rng)
        room = V.Room(rng, split="test", size=(FW, FH), ss=1)
        nominal = dict(focal_px=C.CAMERA_FOCAL_PX, baseline_m=C.LASER_BASELINE_M, side=robot.side,
                       x0=FW / 2 - 0.5, row=FH / 2 - 0.5, fit=None)
        # calibration: 6 still shots at known distances (pipmini.tools.calibrate laser)
        finder = LaserRanger(dict(nominal, row=robot.row), triple=True)
        cols, dists = [], []
        tries = 0
        while len(cols) < 6 and tries < 60:
            tries += 1
            s = shoot(room, robot, rng, "still")
            if s is None or not s["visible"] or not 0.15 < s["z"] < 2.5:
                continue
            dot = finder.find_dot(s["on"], s["off"], s["off2"])
            if dot:
                cols.append(dot[0])
                dists.append(s["z"])
        fit = LaserRanger.fit(cols, dists) if len(cols) >= 3 else None
        cal = dict(nominal, row=robot.row, fit=fit)
        models = {"A": LaserRanger(dict(nominal), triple=False),
                  "A+cal": LaserRanger(cal, triple=False),
                  "B": LaserRanger(cal, triple=True)}
        for motion in MOTION:
            n = 0
            while n < args.shots:
                s = shoot(room, robot, rng, motion)
                if s is None:
                    continue
                n += 1
                for name, m in models.items():
                    z = m.measure(s["on"], s["off"], s["off2"])
                    res[motion][name].append((s["z"], z, s["visible"]))
                if motion == "still":
                    zl = models["B"].measure(s["on"], s["off"], s["off2"])
                    zs = sonar(room, rng)
                    fz = RangeFusion()
                    ahead, nearest = fz.update(laser=zl, sonar=zs)
                    fusion["sonar"].append(zs)
                    fusion["fused"].append(nearest if nearest is not None else 4.0)
                    fusion["truth"].append(min(s["z"], zs + 0.0))
        room.close()
        print(f"robot {r}: mount yaw {robot.yaw:+.2f} pitch {robot.pitch:+.2f} deg, calibration points {len(cols)} "
              f"({time.time() - t0:.0f}s)", flush=True)
    report = {}
    for motion in MOTION:
        report[motion] = {}
        for name in ("A", "A+cal", "B"):
            rows = res[motion][name]
            ok = [(zt, z) for zt, z, vis in rows if z is not None]
            errs = np.array([abs(z - zt) / zt for zt, z in ok]) if ok else np.array([1.0])
            near = [(zt, z) for zt, z, vis in rows if zt < 1.0]
            near_ok = [(zt, z) for zt, z in near if z is not None]
            report[motion][name] = dict(
                readings=round(len(ok) / len(rows), 3),
                readings_under_1m=round(len(near_ok) / max(1, len(near)), 3),
                median_error_pct=round(float(np.median(errs)) * 100, 1),
                p90_error_pct=round(float(np.percentile(errs, 90)) * 100, 1),
                wrong_by_20pct=round(float((errs > 0.2).mean()), 3))
        print(motion, json.dumps(report[motion]), flush=True)
    # obstacle within 25 cm straight ahead? (sonar alone vs fused)
    t = np.array(fusion["truth"])
    near = t < 0.25
    for k in ("sonar", "fused"):
        v = np.array(fusion[k]) < 0.25
        report[f"obstacle_25cm_{k}"] = dict(caught=round(float((v & near).sum() / max(1, near.sum())), 3),
                                            false=round(float((v & ~near).sum() / max(1, (~near).sum())), 3),
                                            cases=int(near.sum()))
    print("obstacles:", report["obstacle_25cm_sonar"], report["obstacle_25cm_fused"])
    out = os.path.join(C.MODELS, "depth.json")
    with open(out, "w") as f:
        json.dump(dict(models="A: pair, nominal; A+cal: pair, calibrated; B: triple, calibrated; C: fusion",
                       tested_by="train/test_depth.py in simulated rooms with crooked laser mounts",
                       robots=args.robots, shots_per_motion=args.shots * args.robots, results=report), f, indent=1)
    print("saved", out)


if __name__ == "__main__":
    main()
