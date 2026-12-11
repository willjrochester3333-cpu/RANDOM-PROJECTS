"""
faces.py - find faces (and cats) and keep track of them

Models, pre-trained by OpenCV, with their settings tuned and tested by train/test_faces.py on
real face photos placed in simulated rooms:

  A  Haar cascade   haarcascade_frontalface_default.xml: found 55% of new faces per frame in the
                    simulated test (small ones 31%), 1 false face per 100 frames, 15 ms
  B  LBP cascade    lbpcascade_frontalface_improved.xml: found 33%, missed small faces; spare
  +  cat faces      haarcascade_frontalcatface_extended.xml: pets matter for the laser rule

FaceTracker follows faces from frame to frame: an id for each, a smoothed position, which way
PIP should turn its head, how near the person is, and how long they've been looking.

Cascade files come from OpenCV: the opencv-data package on Raspberry Pi OS
(/usr/share/opencv4/...), or cv2.data in pip's opencv-python; pi/install.sh fetches any missing
ones into models/cascades/.
"""
import json
import math
import os
import time

import numpy as np

from .. import config as C

SEARCH = ["{models}/cascades", "{cv2data}", "/usr/share/opencv4/haarcascades", "/usr/share/opencv4/lbpcascades",
          "/usr/share/opencv/haarcascades", "/usr/share/opencv/lbpcascades",
          "/usr/local/share/opencv4/haarcascades", "/usr/local/share/opencv4/lbpcascades"]
FILES = {"haar": "haarcascade_frontalface_default.xml", "lbp": "lbpcascade_frontalface_improved.xml",
         "cat": "haarcascade_frontalcatface_extended.xml", "profile": "haarcascade_profileface.xml"}
DEFAULTS = {"haar": dict(width=320, scale=1.1, neighbours=5, equalise=True, min_px=20),
            "lbp": dict(width=320, scale=1.1, neighbours=4, equalise=True, min_px=20),
            "cat": dict(width=320, scale=1.1, neighbours=4, equalise=True, min_px=24)}
FACE_WIDTH_M = 0.15            # a typical adult face, for distance from size


def find_cascade(name):
    try:
        import cv2
        cv2data = getattr(getattr(cv2, "data", None), "haarcascades", "")
    except ImportError:
        cv2data = ""
    for d in SEARCH:
        p = os.path.join(d.format(models=C.MODELS, cv2data=cv2data.rstrip("/")), FILES[name])
        if os.path.exists(p):
            return p
    return None


def settings(kind):
    s = dict(DEFAULTS[kind])
    meta = os.path.join(C.MODELS, "faces.json")
    if os.path.exists(meta):
        s.update(json.load(open(meta)).get("settings", {}).get(kind, {}))
    return s


class CascadeFinder:
    """faces (or cat faces) in an RGB picture -> [(x0, y0, x1, y1)] in that picture's pixels"""

    def __init__(self, kind="haar", path=None, **override):
        import cv2
        self.cv2 = cv2
        self.kind = kind
        path = path or find_cascade(kind)
        if path is None:
            raise FileNotFoundError(f"no {FILES[kind]} found (install opencv-data or run pi/install.sh)")
        self.cascade = cv2.CascadeClassifier(path)
        if self.cascade.empty():
            raise IOError(f"could not load {path}")
        self.s = settings(kind)
        self.s.update(override)

    def find(self, img):
        cv2 = self.cv2
        h, w = img.shape[:2]
        k = self.s["width"] / float(w)
        small = cv2.resize(img, (int(round(w * k)), int(round(h * k))), interpolation=cv2.INTER_AREA) if k != 1 else img
        g = cv2.cvtColor(small, cv2.COLOR_RGB2GRAY) if small.ndim == 3 else small
        if self.s.get("equalise"):
            g = cv2.equalizeHist(g)
        mp = max(12, int(self.s["min_px"]))
        found = self.cascade.detectMultiScale(g, scaleFactor=float(self.s["scale"]), minNeighbors=int(self.s["neighbours"]),
                                              minSize=(mp, mp))
        return [(x / k, y / k, (x + fw) / k, (y + fh) / k) for x, y, fw, fh in (found if len(found) else [])]


class Track:
    _next = 1

    def __init__(self, box, now):
        self.id = Track._next
        Track._next += 1
        self.box = np.array(box, float)
        self.first = self.last = now
        self.hits = 1

    @property
    def centre(self):
        return (self.box[0] + self.box[2]) / 2, (self.box[1] + self.box[3]) / 2

    @property
    def size(self):
        return self.box[2] - self.box[0]


class FaceTracker:
    """keeps track of the faces in view; tells PIP where to look"""

    def __init__(self, width=C.CAMERA_SIZE[0], height=C.CAMERA_SIZE[1], smooth=0.5, confirm=2, forget_s=1.5):
        self.w, self.h = width, height
        self.f = C.CAMERA_FOCAL_PX * width / C.CAMERA_SIZE[0]
        self.smooth, self.confirm, self.forget_s = smooth, confirm, forget_s
        self.tracks = []

    def update(self, boxes, now=None):
        """boxes from a finder, in this picture's pixels; returns the confirmed tracks"""
        now = time.time() if now is None else now
        unmatched = list(range(len(boxes)))
        for t in sorted(self.tracks, key=lambda t: -t.hits):
            best, bj = None, -1
            for j in unmatched:
                b = boxes[j]
                cx, cy = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
                d = math.hypot(cx - t.centre[0], cy - t.centre[1]) / max(t.size, 1)
                if d < 1.0 and (best is None or d < best):
                    best, bj = d, j
            if bj >= 0:
                t.box = self.smooth * t.box + (1 - self.smooth) * np.array(boxes[bj], float)
                t.last, t.hits = now, t.hits + 1
                unmatched.remove(bj)
        for j in unmatched:
            self.tracks.append(Track(boxes[j], now))
        self.tracks = [t for t in self.tracks if now - t.last <= self.forget_s]
        return self.confirmed(now)

    def confirmed(self, now=None):
        now = time.time() if now is None else now
        return [t for t in self.tracks if t.hits >= self.confirm and now - t.last <= self.forget_s]

    def primary(self, now=None):
        """the face to look at: big, central and long-seen wins"""
        tr = self.confirmed(now)
        if not tr:
            return None

        def score(t):
            cx, cy = t.centre
            central = 1 - min(1, math.hypot(cx - self.w / 2, cy - self.h / 2) / (self.w / 2))
            return t.size / self.w + 0.5 * central + 0.05 * min(t.hits, 20)
        return max(tr, key=score)

    def bearing(self, t):
        """degrees to turn right and up to centre the face"""
        cx, cy = t.centre
        return math.degrees(math.atan((cx - self.w / 2) / self.f)), math.degrees(math.atan((self.h / 2 - cy) / self.f))

    def distance(self, t):
        """rough distance (m) from the face's width in the picture"""
        return self.f * FACE_WIDTH_M / max(t.size, 1.0)

    def looking_for(self, t, now=None):
        """seconds this face has been in view"""
        now = time.time() if now is None else now
        return now - t.first


class Faces:
    """everything face-shaped: people (model A or B) and cats; one call per camera frame"""

    def __init__(self, model="auto", cats=True):
        self.finder = None
        order = ["haar", "lbp"] if model == "auto" else [model]     # A tested better (models/faces.json)
        for kind in order:
            try:
                self.finder = CascadeFinder(kind)
                break
            except (FileNotFoundError, IOError, ImportError):
                continue
        self.cat = None
        if cats:
            try:
                self.cat = CascadeFinder("cat")
            except (FileNotFoundError, IOError, ImportError):
                self.cat = None
        self.tracker = FaceTracker()
        self.cats_seen_at = -1e9

    def available(self):
        return self.finder is not None

    def update(self, img, now=None):
        now = time.time() if now is None else now
        h, w = img.shape[:2]
        self.tracker.w, self.tracker.h = w, h
        self.tracker.f = C.CAMERA_FOCAL_PX * w / C.CAMERA_SIZE[0]
        boxes = self.finder.find(img) if self.finder else []
        tracks = self.tracker.update(boxes, now)
        if self.cat is not None and self.cat.find(img):
            self.cats_seen_at = now
        return tracks

    def anyone(self, now=None, within=2.0):
        """a person or a cat seen in the last `within` seconds: keep the laser off"""
        now = time.time() if now is None else now
        recent = any(now - t.last <= within for t in self.tracker.tracks)
        return recent or now - self.cats_seen_at <= within
