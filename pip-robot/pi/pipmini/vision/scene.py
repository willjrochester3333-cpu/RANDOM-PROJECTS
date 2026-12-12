"""
scene.py - what is happening in front of PIP: light, darkness, things moving

Light:     the camera's auto exposure hides how dark a room really is, so the light level is the
           picture's brightness divided by exposure time x gain (picamera2 reports both).  Slow
           baseline -> "dark" / "bright"; sudden steps -> "lights_off" / "lights_on".
Motion A   FrameDiff: the difference from the previous frame.  Blind while PIP itself moves, so
           the brain switches it off whenever the head or body is moving.
Motion B   Background: a running background picture (mean and spread per pixel).  PIP's own
           movement is measured as the shift of the whole picture (phase correlation) and the
           background is shifted to match, so a moving toy is still seen while PIP turns its head
           slowly.  A sudden change of the whole picture (lights) restarts the background.

Both work on a 160 x 120 grey picture.  Tested in simulated rooms by train/test_scene.py.
"""
import math

import numpy as np

from .. import config as C

W, H = 160, 120


def grey_small(img):
    import cv2
    g = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY) if img.ndim == 3 else img
    if g.shape[1] != W:
        g = cv2.resize(g, (W, H), interpolation=cv2.INTER_AREA)
    return g.astype(np.float32)


def _centroid(mask):
    ys, xs = np.nonzero(mask)
    if len(xs) == 0:
        return None
    cx, cy = float(xs.mean()), float(ys.mean())
    f = C.CAMERA_FOCAL_PX * W / C.CAMERA_SIZE[0]
    return dict(centre=(cx, cy), right_deg=round(math.degrees(math.atan((cx - W / 2) / f)), 1),
                up_deg=round(math.degrees(math.atan((H / 2 - cy) / f)), 1))


def _clean(mask):
    import cv2
    m = cv2.morphologyEx(mask.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    return m.astype(bool)


class FrameDiff:
    """motion model A"""

    def __init__(self, threshold=18.0, min_share=0.004):
        self.prev = None
        self.threshold, self.min_share = threshold, min_share

    def update(self, img, self_moving=False):
        import cv2
        g = cv2.GaussianBlur(grey_small(img), (5, 5), 1.0)
        prev, self.prev = self.prev, g
        if prev is None or self_moving:
            return dict(moving=False, share=0.0)
        mask = _clean(np.abs(g - prev) > self.threshold)
        share = float(mask.mean())
        out = dict(moving=share >= self.min_share, share=round(share, 4))
        if out["moving"]:
            out.update(_centroid(mask))
        return out


class Background:
    """motion model B: background with PIP's own movement cancelled"""

    def __init__(self, k=4.0, floor=6.0, rate=0.05, min_share=0.004, max_shift=12.0):
        self.mean = self.var = None
        self.prev = None
        self.k, self.floor, self.rate = k, floor, rate
        self.min_share, self.max_shift = min_share, max_shift
        self.win = None

    def reset(self, g):
        self.mean = g.copy()
        self.var = np.full_like(g, self.floor ** 2)

    def update(self, img, self_moving=False):
        import cv2
        g = cv2.GaussianBlur(grey_small(img), (5, 5), 1.0)
        if self.mean is None:
            self.reset(g)
            self.prev = g
            return dict(moving=False, share=0.0)
        # whole-picture brightness jump (lights, exposure): start again
        if abs(float(g.mean()) - float(self.prev.mean())) > 0.15 * max(float(self.prev.mean()), 20.0):
            self.reset(g)
            self.prev = g
            return dict(moving=False, share=0.0, relit=True)
        if self.win is None:
            self.win = cv2.createHanningWindow((W, H), cv2.CV_32F)
        # copies: some OpenCV versions multiply the inputs by the window in place
        (dx, dy), resp = cv2.phaseCorrelate(self.prev.copy(), g.copy(), self.win)
        self.prev = g
        if math.hypot(dx, dy) > self.max_shift:              # too fast to follow: start again
            self.reset(g)
            return dict(moving=False, share=0.0, shift=(round(dx, 2), round(dy, 2)))
        if abs(dx) < 0.25 and abs(dy) < 0.25:                # sensor noise, not movement
            dx = dy = 0.0
        if dx or dy:
            M = np.float32([[1, 0, dx], [0, 1, dy]])
            self.mean = cv2.warpAffine(self.mean, M, (W, H), borderMode=cv2.BORDER_REPLICATE)
            self.var = cv2.warpAffine(self.var, M, (W, H), borderMode=cv2.BORDER_REPLICATE)
        diff = g - self.mean
        # edges smear when the picture shifts by part of a pixel: allow for that
        gx = cv2.Sobel(g, cv2.CV_32F, 1, 0, ksize=3) / 8
        gy = cv2.Sobel(g, cv2.CV_32F, 0, 1, ksize=3) / 8
        slack = (abs(dx) + 0.5) * np.abs(gx) + (abs(dy) + 0.5) * np.abs(gy) if (dx or dy) else 0.0
        fg = _clean(np.abs(diff) > self.k * np.sqrt(self.var) + slack)
        # the border uncovered by the shift is unknown: ignore it
        bx, by = int(math.ceil(abs(dx))) + 1, int(math.ceil(abs(dy))) + 1
        fg[:by], fg[-by:], fg[:, :bx], fg[:, -bx:] = False, False, False, False
        bg = ~fg
        a = self.rate
        self.mean[bg] += a * diff[bg]
        self.var[bg] = (1 - a) * self.var[bg] + a * np.maximum(diff[bg] ** 2, self.floor ** 2)
        self.mean[fg] += 0.2 * a * diff[fg]                 # things that stop moving fade in
        share = float(fg.mean())
        out = dict(moving=share >= self.min_share, share=round(share, 4), shift=(round(dx, 2), round(dy, 2)))
        if out["moving"]:
            out.update(_centroid(fg))
        return out


class Light:
    """room light level from the picture and the camera's exposure; events when it changes"""

    def __init__(self, dark_level=None, slow=0.05):
        self.level = None
        self.slow_level = None
        self.slow = slow
        if dark_level is None:            # pipmini.tools.calibrate light measures it in your room
            dark_level = C.load_calibration().get("light", {}).get("dark_level", 2.5)
        self.dark_level = dark_level      # log10 units
        self.state = None

    def update(self, img, exposure_us=None, gain=None, steady=True):
        """returns a list of events: dark, bright, lights_off, lights_on.  Sudden steps only count
        when the camera is steady: a head turn from a lamp to a dark corner is not the lights."""
        g = grey_small(img)
        b = float(g.mean()) + 1.0
        if exposure_us and gain:
            lvl = math.log10(b / (exposure_us * 1e-6 * gain))
        else:
            lvl = math.log10(b) + 2.0                       # no exposure data: brightness only
        events = []
        if self.level is not None and steady:
            jump = lvl - self.level
            if jump < -0.5:
                events.append("lights_off")
            elif jump > 0.5:
                events.append("lights_on")
        self.level = lvl
        self.slow_level = lvl if self.slow_level is None else (1 - self.slow) * self.slow_level + self.slow * lvl
        state = "dark" if self.slow_level < self.dark_level else "bright"
        if state != self.state:
            if self.state is not None or state == "dark":
                events.append(state)
            self.state = state
        return events


class Scene:
    """one call per frame: light events and motion (model B by default)"""

    def __init__(self, motion="B"):
        self.light = Light()
        self.motion = Background() if motion == "B" else FrameDiff()

    def update(self, img, self_moving=False, exposure_us=None, gain=None, steady=None):
        ev = self.light.update(img, exposure_us, gain, steady=not self_moving if steady is None else steady)
        m = self.motion.update(img, self_moving=self_moving)
        return dict(events=ev, motion=m, light_level=round(self.light.level, 2),
                    room_level=round(self.light.slow_level, 2), dark=self.light.state == "dark")
