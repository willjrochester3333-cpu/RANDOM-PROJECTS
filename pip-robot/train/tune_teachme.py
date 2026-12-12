"""
tune_teachme.py - PIP learns names for your own things ("this is Rex"): tune and test it in
rendered rooms (pi/pipmini/vision/objects.py, class TeachMe).

How it is used: you hold a thing up in front of PIP and name it.  PIP takes 3 views a moment apart
and remembers what the thing looks like: its colours, and the toy finder's features inside its box.
Later, whenever the toy finder spots something, PIP compares it with everything it was taught and
says the name, or nothing if it isn't sure.

The simulation (visionsim.py rooms, never seen by the toy finder in training for the test split):
- every room has two of every kind of thing, each with its own random colours and materials;
- 3 things are taught, each from 3 views as if held up in front of PIP: close, in the middle of
  the picture, turned a little between views;
- then PIP looks round the room: each taught thing lies on the floor, seen from other angles,
  distances and lights, next to untaught things, including another thing of the same kind in other
  colours (the hardest case: "that's not Rex, that's another ball").

Scored per thing the toy finder spots: a taught thing named right (+1), given another taught
name (-2), an untaught thing given a taught name (-2).  Tuned on training rooms: how much colours
count against network features, and how alike a thing must be to get a name.  Then checked on
test rooms.

    python3 tune_teachme.py --rooms 30 --test-rooms 20      # writes pi/models/teachme.json
"""
import argparse
import json
import math
import os
import sys
import time

for _v in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ.setdefault(_v, "1")
os.environ.setdefault("MUJOCO_GL", "egl")

import cv2  # noqa: E402
import mujoco  # noqa: E402
import numpy as np  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "pi"))
import visionsim as V  # noqa: E402
from pipmini import config as C  # noqa: E402
from pipmini.vision.objects import ItemFinder, colour_hist, roi_mean, IN_W, IN_H  # noqa: E402

OUT = os.path.join(C.MODELS, "teachme.json")


def parts(finder, img, box, feats):
    """the two halves of TeachMe.embed, each unit length: colours, network features"""
    h = colour_hist(img, box)
    v = np.concatenate([roi_mean(feats["f"], box, 4), roi_mean(feats["b"], box, 8)])
    v = np.sqrt(np.maximum(v, 0))
    return h, v / max(np.linalg.norm(v), 1e-9)


def centre_det(dets):
    """as Vision._centre_det: (box, class) of the detection nearest the middle, or the middle of
    the view and no class"""
    if dets:
        d = min(dets, key=lambda d: math.hypot(d["centre"][0] - 80, d["centre"][1] - 60))
        if math.hypot(d["centre"][0] - 80, d["centre"][1] - 60) < 40:
            return d["box"], d["cls"]
    return (50, 30, 110, 90), -1


def picture(room, rng, seg=False):
    big = room.render(seg=seg)
    img = cv2.resize(big["rgb"], (IN_W, IN_H), interpolation=cv2.INTER_AREA)
    img = V.camera_effects(img, rng, 1.3 if room.split == "test" else 1.0)
    return img, big.get("seg")


def toy_boxes(room, seg):
    """{toy index: box in the small picture} for every toy that shows"""
    k = IN_W / seg.shape[1]
    toy = np.where(seg >= 0, room.geom_toy[np.clip(seg, 0, None)], -1)
    out = {}
    for i in np.unique(toy):
        if i < 0:
            continue
        ys, xs = np.nonzero(toy == i)
        if len(ys) < 40:
            continue
        out[int(i)] = (xs.min() * k, ys.min() * k, (xs.max() + 1) * k, (ys.max() + 1) * k)
    return out


def iou(a, b):
    ix = max(0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    return inter / max((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter, 1e-9)


def hold(room, t, rng, eye, yaw, base_turn):
    """the toy held up in front of PIP's eye: 18-30 cm away, a little off-centre, turned a bit"""
    f = np.array([math.cos(yaw), math.sin(yaw), 0.0])
    side = np.array([-math.sin(yaw), math.cos(yaw), 0.0])
    p = eye + f * rng.uniform(0.18, 0.30) + side * rng.normal(0, 0.02) + np.array([0, 0, rng.normal(-0.02, 0.02)])
    pose = t["poses"][int(rng.integers(0, len(t["poses"])))] if not isinstance(t["poses"], str) else \
        np.array([1.0, 0, 0, 0])
    q = V.qmul(V.rot([0, 0, 1], math.degrees(base_turn + rng.normal(0, 0.35))), pose)
    room.d.mocap_pos[t["mocap"]] = p
    room.d.mocap_quat[t["mocap"]] = q


def on_floor_in_view(room, idxs, rng):
    """put the given toys on the floor where the eye sees them (like visionsim's scatter)"""
    room.hide_toys()
    mujoco.mj_kinematics(room.m, room.d)
    placed, spots = [], []
    for i in idxs:
        t = room.toys[i]
        for _ in range(30):
            u, v = rng.uniform(0.1 * 320, 0.9 * 320), rng.uniform(0.35 * 240, 0.95 * 240)
            d = room.pixel_ray(u, v, 320, 240)
            if d[2] >= -0.05:
                continue
            dist, _ = room.ray(room.cam["pos"], d, toys=False)
            if dist is None:
                continue
            P = room.cam["pos"] + dist * d
            xy = P[:2]
            if P[2] > 0.01 or dist > 1.6 or dist < 0.25:
                continue
            if abs(xy[0]) > room.half[0] - t["reach"] - 0.03 or abs(xy[1]) > room.half[1] - t["reach"] - 0.03:
                continue
            if any(np.linalg.norm(xy - c) < r + t["reach"] for c, r in room.keepout):
                continue
            if any(np.linalg.norm(xy - c) < r + t["reach"] + 0.03 for c, r in spots):
                continue
            room.place(t, xy, rng.uniform(-math.pi, math.pi))
            placed.append(i)
            spots.append((xy, t["reach"]))
            break
    return placed


def one_room(seed, split, finder, n_teach=3, views=3, looks=14):
    rng = np.random.default_rng(seed)
    room = V.Room(rng, split=split, per_class=(2, 2), size=(IN_W, IN_H), ss=2)
    room.hide_toys()
    kinds = sorted({t["kind"] for t in room.toys})
    teach_kinds = rng.choice(kinds, n_teach, replace=False)
    taught = [int(rng.choice([i for i, t in enumerate(room.toys) if t["kind"] == k])) for k in teach_kinds]
    memory = {}                                  # toy index -> list of (h, v)
    for i in taught:
        t = room.toys[i]
        room.random_eye(held=False)
        room.relight()
        eye, yaw = room.cam["pos"].copy(), rng.uniform(-math.pi, math.pi)
        eye[2] = rng.uniform(0.24, 0.30)
        room.set_eye(eye, yaw, math.radians(rng.normal(-3, 3)))
        base = rng.uniform(-math.pi, math.pi)
        memory[i] = []
        for _ in range(views):
            room.hide_toys()
            hold(room, t, rng, eye, yaw, base)
            img, _ = picture(room, rng)
            dets, feats = finder.detect(img, with_features=True)
            box, cls = centre_det(dets)
            memory[i].append(parts(finder, img, box, feats) + (cls,))
    seen = []                                    # (truth toy index or -1, taught?, same kind as a taught one?, h, v)
    others = [i for i in range(len(room.toys)) if i not in taught]
    for _ in range(looks):
        room.random_eye(held=False)
        pos = room.cam["pos"].copy()
        pos[2] = rng.uniform(0.2, 0.3)
        room.set_eye(pos, rng.uniform(-math.pi, math.pi), math.radians(rng.uniform(-38, -12)),
                     math.radians(rng.normal(0, 3)))
        room.relight()
        me = int(rng.choice(taught))
        twin = [i for i in others if room.toys[i]["kind"] == room.toys[me]["kind"]]
        idxs = [me] + ([int(rng.choice(twin))] if twin and rng.random() < 0.7 else []) + \
            [int(i) for i in rng.choice(others, 1)]
        on_floor_in_view(room, idxs, rng)
        img, seg = picture(room, rng, seg=True)
        truth = toy_boxes(room, seg)
        dets, feats = finder.detect(img, with_features=True)
        for d in dets:
            best, bi = 0.0, -1
            for i, b in truth.items():
                o = iou(d["box"], b)
                if o > best:
                    best, bi = o, i
            ti = bi if best >= 0.3 else -1
            h, v = parts(finder, img, d["box"], feats)
            same = ti >= 0 and ti not in taught and any(room.toys[ti]["kind"] == room.toys[j]["kind"] for j in taught)
            seen.append((ti, ti in taught, same, h, v, d["cls"]))
    room.close()
    return memory, seen


def judge(rooms, r=None, level=None, pair=None):
    """the counts for a rule: colour share r and a level (the old rule), or a learned pair model"""
    from pipmini.vision.objects import pair_features
    c = dict(taught=0, right=0, wrong_name=0, unnamed=0, untaught=0, false_name=0, twin=0, twin_named=0)
    for memory, seen in rooms:
        names = list(memory)
        H = {i: np.array([p[0] for p in memory[i]]) for i in names}
        Vv = {i: np.array([p[1] for p in memory[i]]) for i in names}
        K = {i: [p[2] for p in memory[i]] for i in names}
        for ti, is_taught, same, h, v, cls in seen:
            if pair is None:
                sims = {i: float(np.mean(r * (H[i] @ h) + (1 - r) * (Vv[i] @ v))) for i in names}
                best = max(sims, key=sims.get)
                named = best if sims[best] >= level else None
            else:
                X = pair_features([H[i] for i in names], [Vv[i] for i in names], [K[i] for i in names], h, v, cls)
                p = 1 / (1 + np.exp(-(X @ pair["coef"] + pair["intercept"])))
                k = int(np.argmax(p))
                named = names[k] if p[k] >= pair["threshold"] else None
            if is_taught:
                c["taught"] += 1
                if named == ti:
                    c["right"] += 1
                elif named is None:
                    c["unnamed"] += 1
                else:
                    c["wrong_name"] += 1
            else:
                c["untaught"] += 1
                c["false_name"] += named is not None
                if same:
                    c["twin"] += 1
                    c["twin_named"] += named is not None
    c["score"] = c["right"] - 2 * c["wrong_name"] - 2 * c["false_name"]
    return c


def pair_data(rooms):
    """features and labels for every (taught name, spotted thing) pair: is it that thing?"""
    from pipmini.vision.objects import pair_features
    X, y = [], []
    for memory, seen in rooms:
        names = list(memory)
        H = [np.array([p[0] for p in memory[i]]) for i in names]
        Vv = [np.array([p[1] for p in memory[i]]) for i in names]
        K = [[p[2] for p in memory[i]] for i in names]
        for ti, is_taught, same, h, v, cls in seen:
            X.append(pair_features(H, Vv, K, h, v, cls))
            y.extend([ti == i for i in names])
    return np.concatenate(X), np.array(y, float)


def rates(c):
    return dict(taught_seen=c["taught"], named_right=round(c["right"] / max(c["taught"], 1), 3),
                given_wrong_taught_name=round(c["wrong_name"] / max(c["taught"], 1), 3),
                untaught_seen=c["untaught"], untaught_given_a_name=round(c["false_name"] / max(c["untaught"], 1), 3),
                same_kind_other_colours_seen=c["twin"],
                same_kind_given_the_name=round(c["twin_named"] / max(c["twin"], 1), 3))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--rooms", type=int, default=30)
    ap.add_argument("--test-rooms", type=int, default=20)
    args = ap.parse_args()
    t0 = time.time()
    finder = ItemFinder()
    train = [one_room(1000 + k, "train", finder) for k in range(args.rooms)]
    print(f"{args.rooms} training rooms ({time.time() - t0:.0f}s)", flush=True)
    grid = []
    for r in np.linspace(0, 1, 11):
        for level in np.arange(0.5, 0.99, 0.01):
            c = judge(train, r, level)
            grid.append((c["score"], round(float(r), 2), round(float(level), 2), c))
    grid.sort(key=lambda g: -g[0])
    _, r, level, c_old = grid[0]
    print("old rule: best colour share", r, "level", level, rates(c_old), flush=True)
    # the learned judge: logistic regression on the pair features
    from sklearn.linear_model import LogisticRegression
    X, y = pair_data(train)
    lr = LogisticRegression(C=1.0, max_iter=2000).fit(X, y)
    pair = dict(coef=lr.coef_[0], intercept=float(lr.intercept_[0]), threshold=0.5)
    best = None
    for thr in np.arange(0.2, 0.96, 0.025):
        pair["threshold"] = float(thr)
        c = judge(train, pair=pair)
        if best is None or c["score"] > best[0]:
            best = (c["score"], float(thr), c)
    pair["threshold"] = round(best[1], 3)
    print("learned judge: threshold", pair["threshold"], rates(best[2]), flush=True)
    test = [one_room(5000 + k, "test", finder) for k in range(args.test_rooms)]
    res = dict(train=rates(best[2]), test=rates(judge(test, pair=pair)),
               train_simple_rule=rates(c_old), test_simple_rule=rates(judge(test, r, level)),
               test_old_default=rates(judge(test, 0.5, 0.75)))
    print(json.dumps(res, indent=1), flush=True)
    w_c, w_n = math.sqrt(r), math.sqrt(1 - r)
    from pipmini.vision.objects import PAIR_FEATURES
    card = dict(model="TeachMe: names for your own things from 3 held-up views; a learned judge (logistic "
                      "regression on colour and network likeness and the toy finder's kind) says whether a thing "
                      "seen later is one of them",
                trained_by="train/tune_teachme.py: rendered rooms, 2 of every kind of thing in random colours",
                settings=dict(w_colour=round(w_c, 3), w_net=round(w_n, 3), level=level),
                pair_model=dict(features=PAIR_FEATURES, coef=[round(float(x), 4) for x in pair["coef"]],
                                intercept=round(pair["intercept"], 4), threshold=pair["threshold"]),
                score="+1 taught thing named right, -2 wrong taught name, -2 untaught thing named",
                rooms=dict(train=args.rooms, test=args.test_rooms), results=res,
                minutes=round((time.time() - t0) / 60, 1))
    with open(OUT, "w") as f:
        json.dump(card, f, indent=1)
    print("saved", OUT)


if __name__ == "__main__":
    main()
