"""
depth.py - how far away is the thing straight ahead?

The laser sits b = 25 mm beside the camera lens, pointing the same way.  Its dot appears on one
row of the picture, further from the "dot at infinity" column the nearer the target is:
Z = f * b / (x - x0).

  A  pair:   one frame with the laser off, one with it on; the dot is the strongest red change
             along the laser's row.  Nominal f, b and x0 from the build.
  B  triple: off, on, off: the change must show against both "off" frames, which cancels most of
             what moving (walking, turning the head) does to a simple difference; and a
             calibrated fit 1/Z = a*x + c from a few known distances (pipmini.tools.calibrate laser,
             or automatically against the ultrasonic sensor when both see a flat wall).
  C  Fusion: laser and ultrasonic together: the laser says what is exactly ahead, the ultrasonic
             what is anywhere in its 30-degree cone; a small filter smooths both over time.

Tested in simulated rooms by train/test_depth.py.

Laser safety: Class 2 (under 1 mW) only; it is pulsed for single frames, never left on, and the
vision must have seen no face, person or pet for 2 s (Faces.anyone()) before each pulse.
"""
import json
import math
import os

import numpy as np

from .. import config as C


def load_laser_calibration():
    cal = dict(focal_px=C.CAMERA_FOCAL_PX, baseline_m=C.LASER_BASELINE_M, side=C.LASER_SIDE,
               x0=C.CAMERA_SIZE[0] / 2 - 0.5, row=C.CAMERA_SIZE[1] / 2 - 0.5, fit=None)
    if os.path.exists(C.CALIBRATION):
        try:
            cal.update(json.load(open(C.CALIBRATION)).get("laser", {}))
        except (ValueError, OSError):
            pass
    return cal


class LaserRanger:
    """finds the laser dot in frames and turns its position into a distance"""

    def __init__(self, cal=None, band=14, min_rise=18.0, triple=True, width=C.CAMERA_SIZE[0]):
        self.cal = dict(load_laser_calibration() if cal is None else cal)
        self.band, self.min_rise, self.triple = band, min_rise, triple
        self.scale = width / C.CAMERA_SIZE[0]

    # -------------------------------------------------------------- finding the dot
    def find_dot(self, on, off, off2=None):
        """column, row and strength of the dot (full-size pixels), or None"""
        k = self.scale
        row = int(round(self.cal["row"] * k))
        b = max(3, int(round(self.band * k)))
        r0, r1 = max(0, row - b), min(on.shape[0], row + b + 1)
        on_ = on[r0:r1].astype(np.float32)
        d = on_ - off[r0:r1].astype(np.float32)
        if off2 is not None:
            d = np.minimum(d, on_ - off2[r0:r1].astype(np.float32))
        # red rise counts most; a saturated white-ish core still rises a little in green and blue
        s = d[..., 0] + 0.35 * np.minimum(d[..., 1], d[..., 2]).clip(min=0)
        s = np.maximum(s, 0)
        # 3 x 3 box filter: a dot covers a few pixels, sensor noise doesn't
        p = np.pad(s, 1)
        s3 = sum(p[i:i + s.shape[0], j:j + s.shape[1]] for i in range(3) for j in range(3)) / 9.0
        iy, ix = np.unravel_index(int(np.argmax(s3)), s3.shape)
        peak = float(s3[iy, ix])
        noise = float(np.median(s3)) + 1.4826 * float(np.median(np.abs(s3 - np.median(s3)))) + 1.0
        if peak < self.min_rise or peak < 6 * noise:
            return None
        # a second, separate peak as strong means this isn't a clean dot (moving edge, flicker)
        far = s3.copy()
        far[:, max(0, ix - 12):ix + 13] = 0
        if far.max() > 0.6 * peak:
            return None
        y0, y1 = max(0, iy - 3), min(s.shape[0], iy + 4)
        x0, x1 = max(0, ix - 3), min(s.shape[1], ix + 4)
        win = s[y0:y1, x0:x1]
        tot = float(win.sum()) + 1e-9
        cx = float((win.sum(0) * np.arange(x0, x1)).sum() / tot)
        cy = float((win.sum(1) * np.arange(y0, y1)).sum() / tot) + r0
        return cx / k, cy / k, peak

    # -------------------------------------------------------------- distance
    def distance_from_column(self, x):
        cal = self.cal
        if cal.get("fit"):
            a, c = cal["fit"]
            inv = a * x + c
        else:
            inv = cal["side"] * (x - cal["x0"]) / (cal["focal_px"] * cal["baseline_m"])
        if inv <= 1.0 / 8.0:                  # further than 8 m, or the wrong side: no reading
            return None
        return 1.0 / inv

    def measure(self, on, off, off2=None):
        """metres to the dot, or None"""
        dot = self.find_dot(on, off, off2 if self.triple else None)
        if dot is None:
            return None
        z = self.distance_from_column(dot[0])
        return z if z is not None and 0.05 <= z <= 6.0 else None

    # -------------------------------------------------------------- calibration
    @staticmethod
    def fit(columns, distances):
        """least squares 1/Z = a*x + c from (column, true distance) pairs; returns [a, c]"""
        x = np.asarray(columns, float)
        y = 1.0 / np.asarray(distances, float)
        A = np.stack([x, np.ones_like(x)], 1)
        sol, *_ = np.linalg.lstsq(A, y, rcond=None)
        return [float(sol[0]), float(sol[1])]


class RangeFusion:
    """laser (exactly ahead, precise, sometimes missing) + ultrasonic (wide cone, always there)"""

    def __init__(self, laser_sigma_px=0.6, sonar_sigma=(0.01, 0.02), process=0.05):
        self.z, self.var = None, 1.0
        self.laser_sigma_px = laser_sigma_px
        self.sonar_sigma = sonar_sigma
        self.process = process
        self.nearest = None

    def laser_var(self, z):
        fb = C.CAMERA_FOCAL_PX * C.LASER_BASELINE_M
        return (z * z / fb * self.laser_sigma_px) ** 2 + (0.01 * z) ** 2

    def sonar_var(self, z):
        a, b = self.sonar_sigma
        return (a + b * z) ** 2

    def update(self, laser=None, sonar=None, dt=0.1):
        """returns (distance straight ahead, nearest thing in the sonar cone)"""
        if self.z is not None:
            self.var += (self.process * dt) ** 2 + (0.1 * dt) ** 2
        obs = []
        if laser is not None:
            obs.append((laser, self.laser_var(laser)))
        if sonar is not None and sonar < 3.5:
            # the sonar may be seeing something off to the side: only blend it in if it agrees
            if laser is None or abs(sonar - laser) < 3 * math.sqrt(self.sonar_var(sonar) + self.laser_var(laser)):
                obs.append((sonar, self.sonar_var(sonar)))
        for z, v in obs:
            if self.z is None or abs(z - self.z) > 4 * math.sqrt(self.var + v):
                self.z, self.var = z, v               # something new is ahead: jump to it
            else:
                k = self.var / (self.var + v)
                self.z += k * (z - self.z)
                self.var *= 1 - k
        cands = [v for v in (sonar, laser, self.z) if v is not None]
        self.nearest = min(cands) if cands else None
        return self.z, self.nearest
