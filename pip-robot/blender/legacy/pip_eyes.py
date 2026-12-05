"""
pip_eyes.py - procedural eye graphics for PIP's two round 1.28" LCD eyes.

The same drawing code idea is what the RP2040 eye boards run (in firmware the
shapes are drawn with the LCD library); here they are rasterised with numpy so
the Blender renders show real expressions.  Images are 512x512 RGBA float.
"""
import math
import numpy as np


def _smooth(edge0, edge1, x):
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def _grid(size):
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    u = (xx + 0.5) / size * 2 - 1          # -1 .. 1, left -> right
    v = (yy + 0.5) / size * 2 - 1          # -1 .. 1, bottom -> top (Blender rows)
    return u, v


def _circle(u, v, cx, cy, r, aa=0.012):
    d = np.sqrt((u - cx) ** 2 + (v - cy) ** 2)
    return 1.0 - _smooth(r - aa, r + aa, d), d


def _over(img, rgb, alpha):
    a = alpha[..., None]
    img[..., :3] = img[..., :3] * (1 - a) + np.array(rgb, np.float32) * a


def _heart_sdf(u, v, s=0.62, cy=-0.05):
    # classic implicit heart (x^2 + y^2 - 1)^3 - x^2 y^3 <= 0
    x = u / s
    y = (v - cy) / s + 0.15
    f = (x * x + y * y - 1) ** 3 - x * x * y ** 3
    return f


def eye_image(kind="open", size=512, iris=(0.30, 0.90, 1.0), iris_dark=(0.02, 0.35, 0.85),
              look=(0.0, 0.0), mirror=False):
    """kind: open | happy | heart | sleepy | wink | surprised | dizzy"""
    u, v = _grid(size)
    if mirror:
        u = -u
    img = np.zeros((size, size, 4), np.float32)
    img[..., 3] = 1.0
    bg = (0.004, 0.006, 0.010)
    img[..., :3] = bg
    lx, ly = look[0] * 0.16, look[1] * 0.16
    if mirror:          # the image is mirrored for the second eye; keep the gaze direction the same
        lx = -lx

    if kind in ("open", "sleepy", "surprised"):
        R = 0.70 if kind != "surprised" else 0.60
        m, d = _circle(u, v, lx, ly, R)
        t = np.clip(d / R, 0, 1)
        # iris: bright rim -> darker centre, plus a soft outer glow
        col = (np.array(iris_dark)[None, None, :] * (1 - t[..., None] ** 1.6)
               + np.array(iris)[None, None, :] * (t[..., None] ** 1.6))
        glow = np.exp(-np.clip(d - R, 0, None) * 14.0) * 0.35
        img[..., :3] += np.array(iris)[None, None, :] * glow[..., None] * (1 - m[..., None])
        img[..., :3] = img[..., :3] * (1 - m[..., None]) + col * m[..., None]
        # pupil
        pr = 0.30 if kind != "surprised" else 0.18
        pm, _ = _circle(u, v, lx * 1.15, ly * 1.15, pr)
        _over(img, (0.01, 0.02, 0.05), pm)
        # sparkle highlights (what makes eyes look alive)
        h1, _ = _circle(u, v, lx - 0.25, ly + 0.28, 0.16)
        h2, _ = _circle(u, v, lx + 0.22, ly - 0.22, 0.065)
        h3, _ = _circle(u, v, lx + 0.05, ly + 0.40, 0.04)
        _over(img, (1, 1, 1), h1)
        _over(img, (1, 1, 1), h2 * 0.9)
        _over(img, (1, 1, 1), h3 * 0.8)
        if kind == "sleepy":
            lid = _smooth(-0.02, 0.02, v - (0.08 + 0.10 * u * u))
            _over(img, bg, lid)
            # lid line
            band = 1 - _smooth(0.0, 0.035, np.abs(v - (0.08 + 0.10 * u * u)))
            _over(img, tuple(c * 0.8 for c in iris), band * (np.abs(u) < 0.72))
    elif kind in ("happy", "wink"):
        # upside-down U arc  ^  (classic happy anime eye)
        cy = -0.30
        d = np.sqrt(u ** 2 + (v - cy) ** 2)
        R, w = 0.55, 0.16
        band = (1 - _smooth(w - 0.015, w + 0.015, np.abs(d - R))) * _smooth(cy - 0.02, cy + 0.1, v)
        if kind == "wink":
            band = (1 - _smooth(0.07, 0.10, np.abs(v + 0.02 - 0.12 * u * u))) * (np.abs(u) < 0.62)
        glow = np.exp(-np.clip(np.abs(d - R) - w, 0, None) * 12.0) * 0.30 * (v > cy)
        img[..., :3] += np.array(iris)[None, None, :] * glow[..., None]
        _over(img, iris, band)
    elif kind == "heart":
        f = _heart_sdf(u, v)
        m = 1 - _smooth(-0.004, 0.004, f)
        col = (1.0, 0.25, 0.45)
        glow = np.exp(-np.clip(f, 0, None) * 30.0) * 0.4
        img[..., :3] += np.array(col)[None, None, :] * glow[..., None] * (1 - m[..., None])
        _over(img, col, m)
        h1, _ = _circle(u, v, -0.25, 0.22, 0.11)
        _over(img, (1, 1, 1), h1 * 0.95)
    elif kind == "dizzy":
        ang = np.arctan2(v, u)
        r = np.sqrt(u * u + v * v)
        spiral = 0.5 + 0.5 * np.cos(ang * 1.0 - r * 22.0)
        m = (r < 0.72) * _smooth(0.55, 0.75, spiral)
        _over(img, iris, m)

    # circular display mask (the LCD is round) + subtle vignette
    r = np.sqrt(u * u + v * v)
    mask = 1 - _smooth(0.985, 1.0, r)
    img[..., :3] *= mask[..., None]
    img[..., :3] = np.clip(img[..., :3], 0, 1)
    return img


def make_blender_image(name, arr):
    import bpy
    size = arr.shape[0]
    img = bpy.data.images.get(name)
    if img is None:
        img = bpy.data.images.new(name, size, size, alpha=True, float_buffer=False)
    img.colorspace_settings.name = 'sRGB'
    # numpy works in display (sRGB-ish) values; Blender byte images expect sRGB
    img.pixels.foreach_set(np.ascontiguousarray(arr, dtype=np.float32).ravel())
    img.pack()
    return img
