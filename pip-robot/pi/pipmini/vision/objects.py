"""
Item identification: what is that, and where is it?

Three models, all trained or tuned in simulated rooms (train/visionsim.py):

  A  ColourBlobs   classic colour-and-shape finder: "the red round thing".  Needs no training
                   data, runs at camera speed, knows nothing about what things are.
  B  ItemFinder    a small CenterNet-style network (train/train_objects.py) that finds and names
                   the ten toys it learned: ball, block, cup, duck, book, bottle, teddy, banana,
                   car, phone.  NumPy only.
  C  TeachMe       "PIP, this is my keys": remembers things you show it from a few views
                   (network features + colour), then recognises them again (k nearest
                   neighbours with a "don't know" level tuned in simulation).

Pictures are RGB uint8; the models work on the picture shrunk to 160 x 120.
"""
import json
import math
import os

import numpy as np

from .. import config as C

MODEL_FILE = os.path.join(C.MODELS, "objects.npz")
TEACH_FILE = os.path.join(C.USER_DIR, "taught_things.npz")
IN_W, IN_H = 160, 120
FOCAL_IN = C.CAMERA_FOCAL_PX * IN_W / C.CAMERA_SIZE[0]


def shrink(img, size=(IN_W, IN_H)):
    if img.shape[1] == size[0] and img.shape[0] == size[1]:
        return img
    try:
        import cv2
        return cv2.resize(img, size, interpolation=cv2.INTER_AREA)
    except ImportError:              # nearest neighbour fallback
        ys = (np.arange(size[1]) * img.shape[0] / size[1]).astype(int)
        xs = (np.arange(size[0]) * img.shape[1] / size[0]).astype(int)
        return img[ys][:, xs]


def bearing(cx, cy, w=IN_W, h=IN_H):
    """degrees right and up of the camera's centre line for a point in a w x h picture"""
    f = C.CAMERA_FOCAL_PX * w / C.CAMERA_SIZE[0]
    return math.degrees(math.atan((cx - w / 2) / f)), math.degrees(math.atan((h / 2 - cy) / f))


def floor_distance(v_bottom, eye_height, eye_pitch_deg, h=IN_H):
    """how far away a thing standing on the floor is, from the bottom edge of its box:
    the camera's height and tilt fix where every floor point lands in the picture"""
    f = C.CAMERA_FOCAL_PX * h / C.CAMERA_SIZE[1]
    below = math.radians(-eye_pitch_deg) + math.atan((v_bottom - h / 2) / f)
    if below <= math.radians(1):
        return None
    return eye_height / math.tan(below)


# ---------------------------------------------------------------------------- NumPy layers
def conv2d(x, w, b, stride=1, dilation=1):
    """x (C, H, W), w (O, C, k, k): 'same' padding like the training network"""
    c, h, wd = x.shape
    o, _, k, _ = w.shape
    p = dilation * (k // 2)
    if p:
        x = np.pad(x, ((0, 0), (p, p), (p, p)))
    ho = (h + 2 * p - dilation * (k - 1) - 1) // stride + 1
    wo = (wd + 2 * p - dilation * (k - 1) - 1) // stride + 1
    s0, s1, s2 = x.strides
    cols = np.lib.stride_tricks.as_strided(
        x, (c, k, k, ho, wo), (s0, dilation * s1, dilation * s2, stride * s1, stride * s2))
    y = w.reshape(o, -1) @ cols.reshape(c * k * k, ho * wo)
    return (y + b[:, None]).reshape(o, ho, wo)


def relu(x):
    return np.maximum(x, 0, out=x)


def sigmoid(x):
    return 1.0 / (1.0 + np.exp(-x))


def maxpool3_same(x):
    p = np.pad(x, ((0, 0), (1, 1), (1, 1)), constant_values=-np.inf)
    out = p[:, 1:-1, 1:-1].copy()
    for dy in (0, 1, 2):
        for dx in (0, 1, 2):
            np.maximum(out, p[:, dy:dy + x.shape[1], dx:dx + x.shape[2]], out=out)
    return out


def box_iou(a, b):
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    u = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / max(u, 1e-9)


def decode(heat, size, off, thr=0.3, stride=4, max_n=12):
    """network maps -> [(cls, score, x0, y0, x1, y1)] in 160 x 120 pixels, best first"""
    peaks = (heat == maxpool3_same(heat)) & (heat >= thr)
    cs, ys, xs = np.nonzero(peaks)
    order = np.argsort(-heat[cs, ys, xs])[:max_n * 3]
    out = []
    for i in order:
        c, y, x = cs[i], ys[i], xs[i]
        cx, cy = (x + off[0, y, x]) * stride, (y + off[1, y, x]) * stride
        w, h = math.exp(size[0, y, x]) * stride, math.exp(size[1, y, x]) * stride
        d = (int(c), float(heat[c, y, x]), cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2)
        if any(box_iou(d[2:], e[2:]) > 0.6 for e in out):      # one name per thing
            continue
        out.append(d)
        if len(out) >= max_n:
            break
    return out


# ---------------------------------------------------------------------------- model B
class ItemFinder:
    """the toy-finding network, run with NumPy"""

    def __init__(self, path=MODEL_FILE):
        z = np.load(path)
        self.p = {k: z[k] for k in z.files}
        self.classes = [str(c) for c in self.p["classes"]]
        meta = os.path.splitext(path)[0] + ".json"
        self.threshold = json.load(open(meta)).get("threshold", 0.35) if os.path.exists(meta) else 0.35

    def _layer(self, name, x):
        st, dl = (int(v) for v in self.p[name + "_cfg"])
        return relu(conv2d(x, self.p[name + "_w"], self.p[name + "_b"], st, dl))

    def run(self, img):
        x = shrink(img).astype(np.float32).transpose(2, 0, 1) / 255.0
        x = (x - 0.45) / 0.25
        a = self._layer("c3", self._layer("c2", self._layer("c1", x)))
        b = self._layer("c6", self._layer("c5", self._layer("c4", a)))
        up = np.repeat(np.repeat(b, 2, axis=1), 2, axis=2)
        f = self._layer("c8", self._layer("c7", np.concatenate([up, a], 0)))
        heat = sigmoid(conv2d(f, self.p["heat_w"], self.p["heat_b"]))
        size = conv2d(f, self.p["size_w"], self.p["size_b"])
        off = conv2d(f, self.p["off_w"], self.p["off_b"])
        return heat, size, off, dict(f=f, b=b)

    def detect(self, img, thr=None, with_features=False):
        heat, size, off, feats = self.run(img)
        dets = []
        for c, s, x0, y0, x1, y1 in decode(heat, size, off, self.threshold if thr is None else thr):
            x0, y0, x1, y1 = max(0, x0), max(0, y0), min(IN_W, x1), min(IN_H, y1)
            cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
            right, up = bearing(cx, cy)
            dets.append(dict(cls=c, name=self.classes[c], score=round(s, 3), box=(x0, y0, x1, y1),
                             centre=(cx, cy), right_deg=round(right, 1), up_deg=round(up, 1)))
        return (dets, feats) if with_features else dets


# ---------------------------------------------------------------------------- model A
COLOUR_NAMES = [("red", 0, 10), ("orange", 10, 22), ("yellow", 22, 38), ("green", 38, 80),
                ("teal", 80, 100), ("blue", 100, 130), ("purple", 130, 150), ("pink", 150, 170),
                ("red", 170, 180)]


def colour_name(rgb):
    """plain colour word for an RGB triple 0-255"""
    import colorsys
    h, s, v = colorsys.rgb_to_hsv(*(c / 255.0 for c in rgb))
    if v < 0.2:
        return "black"
    if s < 0.25:
        return "white" if v > 0.75 else "grey"
    hd = h * 180
    for name, lo, hi in COLOUR_NAMES:
        if lo <= hd < hi:
            if name == "orange" and v < 0.55:
                return "brown"
            return name
    return "red"


class ColourBlobs:
    """bright, solid-coloured patches: toys are usually more colourful than rooms"""

    def __init__(self, min_sat=None, min_val=None, min_area=None, max_area_share=None, min_fill=None):
        cfg = dict(min_sat=110, min_val=60, min_area=12, max_area_share=0.25, min_fill=0.0)
        meta = os.path.join(C.MODELS, "colour_blobs.json")
        try:
            with open(meta) as f:
                cfg.update(json.load(f).get("settings", {}))
        except (OSError, ValueError):
            pass                                    # no tuned settings yet: use the first ones
        for k, v in dict(min_sat=min_sat, min_val=min_val, min_area=min_area, max_area_share=max_area_share,
                         min_fill=min_fill).items():
            if v is not None:
                cfg[k] = v
        self.settings = cfg
        self.min_sat, self.min_val, self.min_fill = cfg["min_sat"], cfg["min_val"], cfg["min_fill"]
        self.min_area, self.max_area = cfg["min_area"], cfg["max_area_share"] * IN_W * IN_H

    def find(self, img):
        import cv2
        small = shrink(img)
        hsv = cv2.cvtColor(small, cv2.COLOR_RGB2HSV)
        hch, sat, val = hsv[..., 0], hsv[..., 1], hsv[..., 2]
        strong = (sat >= self.min_sat) & (val >= self.min_val)
        blobs = []
        kernel = np.ones((3, 3), np.uint8)
        for name, lo, hi in COLOUR_NAMES[:-1]:
            m = strong & (hch >= lo) & (hch < hi)
            if name == "red":
                m |= strong & (hch >= 170)
            m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, kernel)
            m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, kernel)
            n, lab, stats, cent = cv2.connectedComponentsWithStats(m, connectivity=8)
            for i in range(1, n):
                x, y, w, h, area = stats[i]
                if area < self.min_area or area > self.max_area:
                    continue
                if x == 0 and y == 0 and w == IN_W:            # a wall or a rug, not a toy
                    continue
                if area / float(w * h) < self.min_fill:          # stringy: an edge or a pattern
                    continue
                ys, xs = np.nonzero(lab[y:y + h, x:x + w] == i)
                pts = np.stack([xs, ys], 1).astype(np.float32)
                cov = np.cov(pts.T) if len(pts) > 2 else np.eye(2)
                ev = np.sort(np.linalg.eigvalsh(cov))
                cnts, _ = cv2.findContours((lab == i).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
                per = max(cv2.arcLength(cnts[0], True), 1.0)
                blobs.append(dict(colour=name, box=(int(x), int(y), int(x + w), int(y + h)), area=int(area),
                                  centre=(float(cent[i][0]), float(cent[i][1])),
                                  round=round(float(4 * math.pi * area / per ** 2), 2),
                                  long=round(float(math.sqrt(ev[1] / max(ev[0], 1e-6))), 2),
                                  fill=round(float(area / (w * h)), 2)))
        blobs.sort(key=lambda b: -b["area"])
        return blobs

    def best(self, img, colour=None, shape=None):
        """the biggest blob of that colour (and shape: 'round' or 'long'), or None"""
        for b in self.find(img):
            if colour and b["colour"] != colour:
                continue
            if shape == "round" and b["round"] < 0.65:
                continue
            if shape == "long" and b["long"] < 2.2:
                continue
            return b
        return None


# ---------------------------------------------------------------------------- model C
def colour_hist(img, box, ignore_background=True):
    """the colours of the thing in a box, as a unit vector.  Centre-weighted, and (by default)
    pixels that look like the background just around the box count for little, so the floor or
    wall behind a thing doesn't count as its colour"""
    import cv2
    H, W = img.shape[:2]
    x0, y0, x1, y1 = (int(round(v)) for v in box)
    x0, y0 = max(0, x0), max(0, y0)
    x1, y1 = max(x0 + 1, min(W, x1)), max(y0 + 1, min(H, y1))
    patch = np.ascontiguousarray(img[y0:y1, x0:x1])
    hsv = cv2.cvtColor(patch, cv2.COLOR_RGB2HSV).reshape(-1, 3).astype(np.float32)
    hh, ww = patch.shape[:2]
    yy, xx = np.mgrid[0:hh, 0:ww]
    wgt = np.exp(-(((xx - ww / 2) / max(ww / 2, 1)) ** 2 + ((yy - hh / 2) / max(hh / 2, 1)) ** 2)).reshape(-1)
    if ignore_background and hh * ww >= 16:
        # a ring a fifth of the box wide all round it: mostly background
        mx, my = max(2, int(0.2 * ww)), max(2, int(0.2 * hh))
        X0, Y0, X1, Y1 = max(0, x0 - mx), max(0, y0 - my), min(W, x1 + mx), min(H, y1 + my)
        big = img[Y0:Y1, X0:X1]
        inside = np.zeros(big.shape[:2], bool)
        inside[y0 - Y0:y1 - Y0, x0 - X0:x1 - X0] = True
        ring = big[~inside]
        if len(ring) >= 12:
            step = max(1, len(ring) // 96)
            lab_ring = cv2.cvtColor(np.ascontiguousarray(ring[::step].reshape(-1, 1, 3)), cv2.COLOR_RGB2LAB)
            lab_ring = lab_ring.reshape(-1, 3).astype(np.float32)
            lab = cv2.cvtColor(patch, cv2.COLOR_RGB2LAB).reshape(-1, 3).astype(np.float32)
            d2 = ((lab[:, None, :] - lab_ring[None, :, :]) ** 2).sum(-1).min(1)
            fg = np.clip((np.sqrt(d2) - 6.0) / 18.0, 0.0, 1.0)
            if fg.mean() > 0.08:                     # something there unlike the background
                wgt = wgt * (0.05 + fg)
    sat_ok = hsv[:, 1] > 50
    hue_bin = np.where(sat_ok, (hsv[:, 0] / 15).astype(int) % 12, 12 + np.minimum((hsv[:, 2] / 86).astype(int), 2))
    sat_bin = np.minimum((hsv[:, 1] / 86).astype(int), 2)
    val_bin = np.minimum((hsv[:, 2] / 86).astype(int), 2)
    idx = hue_bin * 9 + sat_bin * 3 + val_bin
    h = np.bincount(idx, weights=wgt, minlength=15 * 9)
    h = np.sqrt(h / max(h.sum(), 1e-9))
    return h / max(np.linalg.norm(h), 1e-9)


def roi_mean(feat, box, stride):
    x0, y0, x1, y1 = box
    c, hh, ww = feat.shape
    a, b = int(max(0, math.floor(x0 / stride))), int(min(ww, math.ceil(x1 / stride)))
    cc, d = int(max(0, math.floor(y0 / stride))), int(min(hh, math.ceil(y1 / stride)))
    v = feat[:, cc:max(d, cc + 1), a:max(b, a + 1)].reshape(c, -1)
    return np.concatenate([v.mean(1), v.max(1)])


PAIR_FEATURES = ["colour_mean", "colour_max", "net_mean", "net_max", "same_kind", "colour_margin"]


def pair_features(H, V, K, h, v, cls):
    """for each taught name (its views' colour vectors H[i], network vectors V[i] and toy-finder
    kinds K[i]) against one thing seen now (h, v, cls): the features the learned judge uses"""
    cm = [float(np.mean(Hi @ h)) for Hi in H]
    rows = []
    for i in range(len(H)):
        c = H[i] @ h
        n = V[i] @ v
        known = [k for k in K[i] if k >= 0]
        same = 0.5 if cls is None or cls < 0 or not known else float(np.mean([k == cls for k in known]))
        others = [cm[j] for j in range(len(H)) if j != i]
        margin = cm[i] - max(others) if others else 0.0
        rows.append([float(c.mean()), float(c.max()), (float(n.mean()) - 0.9) * 10, (float(n.max()) - 0.9) * 10,
                     same, margin])
    return np.array(rows, np.float64)


class TeachMe:
    """remembers things it is shown; recognises them again or says it doesn't know.

    Each view is kept as two vectors: its colours (background left out) and the toy finder's
    features inside its box, plus the kind of thing the toy finder thought it was.  A learned judge
    (train/tune_teachme.py, logistic regression on rendered rooms) decides whether a thing seen
    later is one of the taught ones.  Without that card, the older similarity rule is used."""

    def __init__(self, finder=None, path=TEACH_FILE, w_colour=None, w_net=None, level=None):
        self.finder = finder
        self.path = path
        cfg, pair = {}, None
        meta = os.path.join(C.MODELS, "teachme.json")
        if os.path.exists(meta):
            card = json.load(open(meta))
            cfg = card.get("settings", {})
            pair = card.get("pair_model")
        self.w_colour = cfg.get("w_colour", 1.0) if w_colour is None else w_colour
        self.w_net = cfg.get("w_net", 1.0) if w_net is None else w_net
        self.level = cfg.get("level", 0.75) if level is None else level
        self.pair = None
        if pair and w_colour is None and w_net is None and level is None:
            self.pair = dict(coef=np.array(pair["coef"], float), intercept=float(pair["intercept"]),
                             threshold=float(pair["threshold"]))
        self.names, self.vecs, self.hs, self.vs, self.kinds = [], [], [], [], []
        if path and os.path.exists(path):
            z = np.load(path, allow_pickle=True)
            self.names, self.vecs = list(z["names"]), list(z["vecs"])
            if "hs" in z.files and len(z["hs"]) == len(self.names):
                self.hs, self.vs, self.kinds = list(z["hs"]), list(z["vs"]), [int(k) for k in z["kinds"]]

    def parts(self, img, box, feats=None):
        """(colour vector, network vector), each of unit length; the network one is None without a finder"""
        small = shrink(img)
        h = colour_hist(small, box)
        v = None
        if feats is not None or self.finder is not None:
            if feats is None:
                _, _, _, feats = self.finder.run(small)
            v = np.concatenate([roi_mean(feats["f"], box, 4), roi_mean(feats["b"], box, 8)])
            v = np.sqrt(np.maximum(v, 0))
            v = v / max(np.linalg.norm(v), 1e-9)
        return h, v

    def embed(self, img, box, feats=None):
        h, v = self.parts(img, box, feats)
        parts = []
        if self.w_colour:
            parts.append(self.w_colour * h)
        if self.w_net and v is not None:
            parts.append(self.w_net * v)
        e = np.concatenate(parts)
        return e / max(np.linalg.norm(e), 1e-9)

    def teach(self, name, img, box, feats=None, kind=-1):
        h, v = self.parts(img, box, feats)
        self.names.append(name)
        self.vecs.append(self.embed(img, box, feats))
        if v is not None and len(self.hs) == len(self.names) - 1:
            self.hs.append(h)
            self.vs.append(v)
            self.kinds.append(int(kind))

    def forget(self, name):
        keep = [i for i, n in enumerate(self.names) if n != name]
        full = len(self.hs) == len(self.names)
        self.names = [self.names[i] for i in keep]
        self.vecs = [self.vecs[i] for i in keep]
        if full:
            self.hs = [self.hs[i] for i in keep]
            self.vs = [self.vs[i] for i in keep]
            self.kinds = [self.kinds[i] for i in keep]
        else:
            self.hs, self.vs, self.kinds = [], [], []

    def known(self):
        return sorted(set(self.names))

    def recognise(self, img, box, feats=None, kind=-1, k=3):
        """(name, how sure) or (None, how sure) when it is nothing PIP was taught"""
        if not self.vecs:
            return None, 0.0
        if self.pair is not None and self.hs and len(self.hs) == len(self.names):
            h, v = self.parts(img, box, feats)
            if v is not None:
                names = sorted(set(self.names))
                idx = [[j for j, n in enumerate(self.names) if n == nm] for nm in names]
                X = pair_features([np.array([self.hs[j] for j in ix]) for ix in idx],
                                  [np.array([self.vs[j] for j in ix]) for ix in idx],
                                  [[self.kinds[j] for j in ix] for ix in idx], h, v, kind)
                p = 1.0 / (1.0 + np.exp(-(X @ self.pair["coef"] + self.pair["intercept"])))
                i = int(np.argmax(p))
                return (names[i] if p[i] >= self.pair["threshold"] else None), round(float(p[i]), 3)
        e = self.embed(img, box, feats)
        sims = np.array(self.vecs) @ e
        best = {}
        for i in np.argsort(-sims)[:k * 4]:
            best.setdefault(self.names[i], []).append(sims[i])
        scored = {n: float(np.mean(sorted(v, reverse=True)[:k])) for n, v in best.items()}
        name = max(scored, key=scored.get)
        return (name if scored[name] >= self.level else None), round(scored[name], 3)

    def save(self):
        if not self.path:
            return
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        extra = {}
        if self.hs and len(self.hs) == len(self.names):
            extra = dict(hs=np.array(self.hs), vs=np.array(self.vs), kinds=np.array(self.kinds))
        np.savez(self.path, names=np.array(self.names, dtype=object), vecs=np.array(self.vecs), **extra)
