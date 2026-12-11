"""
test_faces.py - tune and test PIP's face finders on real faces in simulated rooms

The face finders (pi/pipmini/vision/faces.py) are OpenCV's pre-trained cascades; what PIP must
choose is how to run them: picture size, scale step, how many neighbours make a face, contrast
stretching.  Trial and error in simulation:

1. Real face photos (scikit-image's LFW sample: 100 faces, 100 non-faces) are placed in rendered
   rooms (visionsim.py) at random sizes, places, lighting, tilt and camera faults.
2. Every combination of settings is tried on faces 0-49; the best (most faces found while
   staying under 1 false face in 50 frames) is kept.
3. The chosen settings are tested on faces 50-99 it never saw, on empty rooms, and on the
   non-face pictures; the cat finder is tested on scikit-image's cat photo.
4. Results and settings go to pi/models/faces.json; the tracker is checked on a moving face.

    python3 test_faces.py
"""
import itertools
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
from pipmini.vision import faces as F  # noqa: E402

FW, FH = 640, 480


def backgrounds(n, split, seed):
    rng = np.random.default_rng(seed)
    out = []
    while len(out) < n:
        room = V.Room(rng, split=split, size=(FW // 2, FH // 2), ss=1)
        for _ in range(min(10, n - len(out))):
            room.random_eye()
            room.relight()
            room.scatter()
            img = room.render(size=(FW // 2, FH // 2))["rgb"]
            out.append(cv2.resize(img, (FW, FH), interpolation=cv2.INTER_LINEAR))
        room.close()
    return out


def paste(bg, patch, rng, size):
    """blend a grey face photo into the picture with a soft oval edge; returns its box"""
    h, w = bg.shape[:2]
    face = cv2.resize(patch, (size, size), interpolation=cv2.INTER_CUBIC)
    ang = rng.normal(0, 6)
    M = cv2.getRotationMatrix2D((size / 2, size / 2), ang, 1.0)
    face = cv2.warpAffine(face, M, (size, size), borderMode=cv2.BORDER_REFLECT)
    tint = np.array([1.0, rng.uniform(0.8, 0.95), rng.uniform(0.65, 0.85)])       # skin-ish colour
    face = np.clip(face[..., None] * tint * 255 * rng.uniform(0.6, 1.3), 0, 255)
    yy, xx = np.mgrid[0:size, 0:size]
    m = (((xx - size / 2) / (size * 0.5)) ** 2 + ((yy - size / 2) / (size * 0.56)) ** 2)
    alpha = np.clip((1.15 - m) / 0.3, 0, 1)[..., None]
    x0, y0 = int(rng.integers(0, w - size)), int(rng.integers(0, h - size))
    roi = bg[y0:y0 + size, x0:x0 + size].astype(np.float32)
    bg[y0:y0 + size, x0:x0 + size] = (alpha * face + (1 - alpha) * roi).astype(np.uint8)
    return (x0, y0, x0 + size, y0 + size)


def make_set(faces, nonfaces, n_frames, seed, split):
    rng = np.random.default_rng(seed)
    bgs = backgrounds(n_frames, split, seed)
    frames, truth = [], []
    for i, bg in enumerate(bgs):
        img = bg.copy()
        boxes = []
        k = int(rng.choice([0, 1, 1, 2]))
        for _ in range(k):
            size = int(np.exp(rng.uniform(np.log(40), np.log(220))))     # 40-220 px wide at 640 x 480
            boxes.append(paste(img, faces[int(rng.integers(0, len(faces)))], rng, size))
        for _ in range(int(rng.integers(0, 2))):                        # face-sized patches that aren't faces
            paste(img, nonfaces[int(rng.integers(0, len(nonfaces)))], rng, int(rng.integers(40, 160)))
        frames.append(V.camera_effects(img, rng))
        truth.append(boxes)
    return frames, truth


def evaluate(finder, frames, truth):
    found = total = false = 0
    small_found = small_total = 0
    t0 = time.time()
    for img, boxes in zip(frames, truth):
        dets = finder.find(img)
        used = set()
        for b in boxes:
            total += 1
            size = b[2] - b[0]
            small_total += size < 80
            hit = None
            for j, d in enumerate(dets):
                cx, cy = (d[0] + d[2]) / 2, (d[1] + d[3]) / 2
                ratio = (d[2] - d[0]) / size
                if b[0] <= cx <= b[2] and b[1] <= cy <= b[3] and 0.4 <= ratio <= 2.0 and j not in used:
                    hit = j
                    break
            if hit is not None:
                used.add(hit)
                found += 1
                small_found += size < 80
        false += len(dets) - len(used)
    return dict(found=round(found / max(total, 1), 3), found_small=round(small_found / max(small_total, 1), 3),
                false_per_frame=round(false / len(frames), 3), ms=round((time.time() - t0) / len(frames) * 1000, 1))


def tracker_check():
    """a face sliding across the view with a few misses: one id, smooth bearing"""
    tr = F.FaceTracker(640, 480)
    ids, bearings = set(), []
    rng = np.random.default_rng(0)
    for k in range(60):
        cx = 100 + 7 * k + rng.normal(0, 4)
        boxes = [] if k % 7 == 3 else [(cx - 40, 200, cx + 40, 280)]
        tracks = tr.update(boxes, now=k * 0.1)
        p = tr.primary(now=k * 0.1)
        if p:
            ids.add(p.id)
            bearings.append(tr.bearing(p)[0])
    jumps = np.abs(np.diff(bearings))
    return dict(ids=len(ids), steps=len(bearings), biggest_jump_deg=round(float(jumps.max()), 2),
                distance_m=round(tr.distance(tr.primary(now=5.9)), 2))


def main():
    import skimage.data as sd
    lfw = sd.lfw_subset()
    faces, nonfaces = lfw[:100], lfw[100:]
    t0 = time.time()
    tr_frames, tr_truth = make_set(faces[:50], nonfaces[:50], 160, 1, "train")
    te_frames, te_truth = make_set(faces[50:], nonfaces[50:], 300, 2, "test")
    rng = np.random.default_rng(5)
    empty_frames = [V.camera_effects(b, rng) for b in backgrounds(100, "test", 5)]
    empty_truth = [[] for _ in empty_frames]
    print(f"frames ready ({time.time() - t0:.0f}s)", flush=True)
    grid = dict(width=[320, 480], scale=[1.08, 1.15, 1.25], neighbours=[3, 4, 5, 6], equalise=[False, True])
    chosen, report = {}, {}
    for kind in ("haar", "lbp"):
        best, best_s = None, -1e9
        for w, s, n, e in itertools.product(*grid.values()):
            cfg = dict(width=w, scale=s, neighbours=n, equalise=e, min_px=int(20 * w / 320))
            r = evaluate(F.CascadeFinder(kind, **cfg), tr_frames, tr_truth)
            ok = r["false_per_frame"] <= 0.02
            sc = r["found"] - (0 if ok else 10 * r["false_per_frame"]) - 0.0005 * r["ms"]
            if sc > best_s:
                best, best_s = (cfg, r), sc
        cfg, r_tr = best
        f = F.CascadeFinder(kind, **cfg)
        report[kind] = dict(settings=cfg, tuning_faces=r_tr, new_faces=evaluate(f, te_frames, te_truth),
                            empty_rooms=evaluate(f, empty_frames, empty_truth))
        chosen[kind] = cfg
        print(kind, json.dumps(report[kind]), flush=True)
    # cats: one real cat photo, at several sizes in rooms; and false cats on the people frames
    cat = F.CascadeFinder("cat")
    chelsea = cv2.cvtColor(sd.chelsea(), cv2.COLOR_RGB2GRAY)
    rng = np.random.default_rng(9)
    hits = 0
    for i, bg in enumerate(backgrounds(40, "test", 9)):
        img = bg.copy()
        size = int(rng.integers(160, 400))
        patch = cv2.resize(chelsea, (size, int(size * chelsea.shape[0] / chelsea.shape[1])))
        ph, pw = patch.shape
        y0, x0 = int(rng.integers(0, max(1, FH - ph))), int(rng.integers(0, max(1, FW - pw)))
        img[y0:y0 + ph, x0:x0 + pw] = np.repeat(patch[..., None], 3, 2)[:FH - y0, :FW - x0]
        hits += bool(cat.find(V.camera_effects(img, rng)))
    cat_false = sum(bool(cat.find(img)) for img in te_frames) / len(te_frames)
    report["cat"] = dict(cat_photo_found=round(hits / 40, 3), false_cat_per_frame=round(cat_false, 3))
    print("cat", report["cat"], flush=True)
    report["tracker"] = tracker_check()
    print("tracker", report["tracker"], flush=True)
    meta = dict(models="A: Haar cascade, B: LBP cascade (OpenCV, pre-trained); settings tuned here",
                tested_by="train/test_faces.py: scikit-image LFW sample faces placed in simulated rooms",
                settings=dict(chosen, cat=F.DEFAULTS["cat"]), results=report)
    with open(os.path.join(C.MODELS, "faces.json"), "w") as f:
        json.dump(meta, f, indent=1)
    print("saved faces.json")


if __name__ == "__main__":
    main()
