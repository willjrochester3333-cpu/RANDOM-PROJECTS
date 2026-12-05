"""
build_pip.py  -  PIP, a small two-legged companion robot (procedural Blender model)

Style: a fan design inspired by Pollen Robotics' open-source Microduck (PIP is not
affiliated with Pollen Robotics; keep builds non-commercial and do not use Pollen
branding).  PIP is the Microduck silhouette scaled 1.4x so that it can use
off-the-shelf Feetech STS bus servos and a Raspberry Pi 5.  Compared with the original
it has a 40 mm taller chest (electronics bay), two small 1-DOF arms, and a face built
around the Raspberry Pi AI Camera, a small laser for depth, and a status OLED.

Run inside Blender:   blender --background --python build_pip.py -- --save pip.blend
or with the `bpy` pip module:   python build_pip.py --save pip.blend [--palette classic]

Frame: the robot faces -Y, +X is the robot's LEFT, Z is up.  Blender works in metres,
but every number in this file is in millimetres.  The rest pose is "standing".

Rig "<name>_Rig": one bone per servo (17).  Every joint bone can only turn about its
real servo axis.  Robot.pose(...) takes degrees.  Signs:
    hip_pitch / knee / ankle / neck_pitch / head_pitch / jaw : + = rotation about +X
        (thigh swings back, neck & head nod forward, jaw opens)
    arm      : + = raise forward          hip_roll : + = leg out (mirrored)
    hip_yaw  : + = toe in (mirrored)      head_yaw : + = look to PIP's left
    head_roll: + = tilt toward PIP's right
Robot.leg_ik() gives hip/knee/ankle angles for a foot target with the foot kept flat.

Collections: <name>_Shell (printed covers), <name>_Mechanical (servos, horns, brackets),
<name>_Electronics and <name>_Rig.  Robot.packaging_report() checks, in the rest pose,
that no two internal parts overlap (oriented-box SAT test) and that nothing pokes
through the chest or head shell.
"""
import os
import sys
import math

_here = os.path.dirname(os.path.abspath(__file__)) if "__file__" in dir() else os.getcwd()
if _here not in sys.path:
    sys.path.insert(0, _here)

import bpy
import bmesh
from mathutils import Vector, Matrix

import pip_lib as L
from pip_lib import MM

# =========================================================================== #
#  DESIGN DATA  (millimetres)
# =========================================================================== #
S = 1.4            # PIP / Microduck scale
WALL = 2.2         # printed wall thickness used by the packaging check

# Head shape, traced from the Microduck at 1x: (y, value) with y in the Microduck
# frame (front = -y).  The hood is lofted from superellipse arches.
HOOD_TOP = [(-70.6, 271.6), (-66, 271.4), (-58, 271.1), (-50, 270.4), (-42, 269.9), (-34, 269.1),
            (-26, 268.6), (-18, 267.9), (-10, 267.1), (-2, 266.4), (6, 265.6), (14, 264.1),
            (22, 262.1), (26, 260.4), (30, 258.4), (34, 255.6), (38, 251.4), (42, 245.1),
            (44.5, 239.0), (46.4, 229.0)]
HOOD_W = [(-70.6, 45.6), (-66, 46.0), (-58, 45.3), (-50, 44.8), (-42, 44.3), (-34, 43.8),
          (-26, 43.2), (-18, 42.4), (-10, 41.6), (-2, 41.0), (6, 40.2), (14, 39.0), (22, 37.2),
          (26, 36.0), (30, 34.0), (34, 31.7), (38, 28.2), (42, 22.5), (44.5, 16.0), (46.4, 7.0)]
BILL_W = [(-70.3, 39.0), (-69.5, 43.5), (-68, 45.4), (-66, 46.0), (-60, 45.5), (-54, 45.0),
          (-48, 44.5), (-42, 44.0), (-36, 43.6), (-30, 43.3), (-24, 42.0), (-18, 41.8),
          (-12, 41.5), (-6, 41.3), (0, 40.8), (6, 39.8), (12, 38.8), (18, 38.0), (24, 36.3),
          (30, 33.8), (36, 29.8), (40, 25.5), (42, 22.0), (44.5, 15.0), (46, 7.0), (46.4, 0.0)]
HOOD_Z0 = 225.9          # Microduck z where the hood meets the bill
HOOD_N = 2.7             # superellipse exponent of the hood arch
HOOD_DRAFT = 0.04        # the arch narrows 4 % toward the top
HOOD_LEAN = 0.124        # the front brim leans forward (dy/dz) ...
LEAN_FADE = (-70.6, -40.0)   # ... fading out from the front to this y
# Thigh pod outline (y, z) at 1x and the ankle gusset (dy from the ankle axis, z) at 1x
THIGH = [(-17.4, 96), (-14.5, 103), (-8, 106.5), (2, 106), (12, 103.5), (24, 97), (34, 91),
         (39.6, 84.5), (38.5, 78), (34.5, 69), (29, 59), (22, 50.5), (16.5, 48.8), (11.5, 50),
         (5, 57), (-2, 66), (-9.5, 79), (-15, 89)]
GUSSET = [(-16, 13), (12, 13), (12, 21), (5, 31), (0, 34.7), (-5, 31), (-12, 22), (-16, 18)]

# Joint positions in the standing (rest) pose, left side (mirror x for the right)
P = dict(
    hip_yaw=(24.5, -9.9, 157.1),     # yaw horn plane
    hip_roll=(24.5, -33.2, 139.6),   # roll horn face (axis along y)
    hip_pitch=(57.2, -7.3, 137.1),   # pitch horn face (axis along x)
    knee=(57.2, 23.9, 87.5),
    ankle=(41.0, -1.8, 31.5),
    foot=(60.0, -11.6),              # sole centre (x, y)
    neck_pitch=(0.0, -37.9, 249.6),
    head_pitch=(0.0, -14.0, 315.4),
    shoulder=(52.0, 8.0, 238.0),     # arm servo horn face
)
HL0 = Vector((0.0, -14.0, 338.8))    # head-local origin = head-yaw axis on the yaw plane
U_NECK = (Vector(P["head_pitch"]) - Vector(P["neck_pitch"])).normalized()   # neck leans back 20 deg
HEAD_ROLL = (0.0, 22.4, 23.2)        # head-local
JAW_PIVOT = (0.0, 0.0, 27.7)         # head-local (y, z used)
FACE_BACK = -82.0                    # head-local y of the back of the face plate

CHEST = dict(c=(0.0, 15.0, 212.45), size=(96.0, 96.0, 100.9), r=13.0)    # z 162 .. 262.9
NOSE = dict(c=(0.0, -44.0, 245.95), size=(50.0, 28.0, 33.9), r=8.0)      # wraps the neck base

SERVOS = {
    # model: (L, W, H, shaft distance from one end, horn radius, horn thickness, mass g)
    "STS3250": (45.2, 24.7, 35.0, 11.5, 10.0, 2.8, 74.5),   # 12 V, 50 kg.cm - legs
    "STS3215": (45.2, 24.7, 35.0, 11.5, 10.0, 2.8, 55.0),   # 12 V, 30 kg.cm - hip yaw, neck
    "STS3032": (23.2, 12.1, 28.5, 6.0, 6.5, 2.0, 21.0),     # 6 V, 4.5 kg.cm - head, jaw, arms
}

# Mass budget (grams): catalogue weights + estimated printed parts (PETG/PLA, 15-20 % infill)
MASS_BUDGET = {
    "Feetech STS3250 x8 (hip roll, hip pitch, knee, ankle)": 8 * 74.5,
    "Feetech STS3215 12 V x4 (hip yaw x2, neck pitch, head pitch)": 4 * 55.0,
    "Feetech STS3032 x5 (head yaw, head roll, jaw, arm x2)": 5 * 21.0,
    "Raspberry Pi 5 8GB + Active Cooler + AI HAT+ 2": 116.0,
    "Raspberry Pi AI Camera + 500 mm cable": 18.0,
    "ReSpeaker Lite + Hack Pack speaker": 35.0,
    "3S 2200 mAh LiPo": 185.0,
    "Bus servo adapters x3": 36.0,
    "5 V/5 A USB-C buck + 6 V UBEC": 60.0,
    "WAGO x2, fuse, switch, INA228, wiring": 70.0,
    "IMU, ultrasonic, NeoDriver, LED ring, laser + MOSFET, OLED": 45.0,
    "Printed head (hood, face, bill, jaw)": 170.0,
    "Printed chest + nose + battery cradle + door": 175.0,
    "Printed legs (pods, brackets, feet) + TPU soles": 240.0,
    "Printed arms": 40.0,
    "Printed neck brackets": 30.0,
    "Screws, horns, bearings": 70.0,
}


def srgb(h):
    """'#RRGGBB' -> linear RGB tuple"""
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c)


PALETTES = {
    # shell = chest/limb covers, hood = head, face = face plate, bracket = printed brackets,
    # door = battery door.
    # Bill, feet, mittens and the eye ring stay orange / yellow in every palette.
    "classic":  dict(shell="#E8E8E4", hood="#ECECE8", face="#CCC6B6", bracket="#CCC6B6", door="#8D939B"),
    "cream":    dict(shell="#F0E3C8", hood="#F3E8D0", face="#DCCBAA", bracket="#D6C4A0", door="#A3927A"),
    "graphite": dict(shell="#4F545C", hood="#575C64", face="#B4AEA2", bracket="#8E949C", door="#33373D"),
    "lavender": dict(shell="#D9CFF2", hood="#DED5F4", face="#F1ECFB", bracket="#B7ACDB", door="#8F86AD"),
    "sky":      dict(shell="#CCE4F6", hood="#D2E8F8", face="#EEF6FC", bracket="#A8CBE6", door="#7F9DB6"),
}
COMMON = dict(orange="#F78701", yellow="#FAB601", eye="#FFC10E", servo="#474749",
              dark="#43484D", dark2="#596066", horn="#C9D6DF")

MOODS = {
    # eye-ring colour, glow strength, OLED screen
    "neutral":   ("#FFC10E", 0.0, "status"),
    "happy":     ("#FF9A00", 2.0, "happy"),
    "curious":   ("#1FC8F0", 2.2, "status"),
    "listening": ("#2F6BFF", 2.6, "listen"),
    "scanning":  ("#FF2A1F", 2.0, "scan"),
    "sleepy":    ("#7048F0", 1.2, "sleep"),
    "love":      ("#FF3D8B", 2.4, "love"),
}


# =========================================================================== #
#  PROFILE HELPERS
# =========================================================================== #
def interp(table, x):
    if x <= table[0][0]:
        return table[0][1]
    if x >= table[-1][0]:
        return table[-1][1]
    for (x0, v0), (x1, v1) in zip(table, table[1:]):
        if x0 <= x <= x1:
            t = 0.0 if x1 == x0 else (x - x0) / (x1 - x0)
            return v0 + t * (v1 - v0)
    return table[-1][1]


def y1_to_hl(y1):
    return (y1 + 10.0) * S


def hl_to_y1(y):
    return y / S - 10.0


def z1_to_hl(z1):
    return (z1 - 213.4) * S


Z0H = z1_to_hl(HOOD_Z0)          # 17.5: hood / bill seam, head-local


def hl(x, y, z):
    return Vector((x + HL0.x, y + HL0.y, z + HL0.z))


def hood_section(y1):
    """half-width and height (above Z0H) of the hood arch at Microduck y1, head-local mm"""
    return interp(HOOD_W, y1) * S, z1_to_hl(interp(HOOD_TOP, y1)) - Z0H


def lean_fade(y1):
    a, b = LEAN_FADE
    return max(0.0, min(1.0, (b - y1) / (b - a)))


def arch_x(W, u):
    u = max(0.0, min(1.0, u))
    return W * (1.0 - HOOD_DRAFT * u) * (1.0 - u ** HOOD_N) ** (1.0 / HOOD_N)


def unshear(y, z):
    """head-local y on the surface -> Microduck y1 of the loft station it came from"""
    y1 = hl_to_y1(y)
    for _ in range(3):
        y1 = hl_to_y1(y + HOOD_LEAN * max(z - Z0H, 0.0) * lean_fade(y1))
    return y1


def hood_top_z(x, y):
    """head-local z of the outer hood surface above (x, y)"""
    W, H = hood_section(hl_to_y1(y))
    lo, hi = 0.0, 1.0
    for _ in range(40):
        mid = (lo + hi) / 2
        if arch_x(W, mid) > abs(x):
            lo = mid
        else:
            hi = mid
    return Z0H + H * lo


def hood_normal(x, y, h=0.5):
    dzdx = (hood_top_z(x + h, y) - hood_top_z(x - h, y)) / (2 * h)
    dzdy = (hood_top_z(x, y + h) - hood_top_z(x, y - h)) / (2 * h)
    return Vector((-dzdx, -dzdy, 1.0)).normalized()


def hood_side_x(y, z):
    y1 = unshear(y, z)
    W, H = hood_section(y1)
    return arch_x(W, (z - Z0H) / H)


def bill_outline(y1a, y1b, inset=0.0):
    """closed outline (head-local x, y) of the bill between Microduck y1a (front) and y1b"""
    ys = [y1a] + [y for y, _ in BILL_W if y1a + 0.3 < y < y1b - 0.3] + [y1b]
    right = []
    for y in ys:
        w = (max(interp(BILL_W, y), interp(HOOD_W, y)) if y > -68.0 else interp(BILL_W, y)) * S - inset
        right.append((max(w, 0.0), y1_to_hl(y)))
    tip = right[-1][0] < 0.5
    pts = list(right)
    if not tip:
        pts.append((0.0, y1_to_hl(y1b)))
        rest = right[::-1]
    else:
        rest = right[-2::-1]
    pts += [(-x, y) for (x, y) in rest]
    pts.append((0.0, y1_to_hl(y1a)))
    return pts


def densify(pts, step=2.5):
    """insert points so that no edge of the closed outline is longer than `step` mm
    (keeps the Catmull-Rom smoothing in slab_from_outline from overshooting)"""
    out = []
    n = len(pts)
    for i in range(n):
        a, b = Vector(pts[i]), Vector(pts[(i + 1) % n])
        k = max(1, int(math.ceil((b - a).length / step)))
        for j in range(k):
            out.append(tuple(a + (b - a) * (j / k)))
    return out


def clean_outline(pts, eps=0.8):
    """drop points closer than eps mm to the previous kept point (closed outline)"""
    out = []
    for p in pts:
        if not out or (Vector(p) - Vector(out[-1])).length >= eps:
            out.append(tuple(p))
    while len(out) > 3 and (Vector(out[0]) - Vector(out[-1])).length < eps:
        out.pop()
    return out


def offset_outline(pts, d):
    """move every point of a closed outline inward by d mm (d < 0: outward)"""
    n = len(pts)
    area = sum(pts[i][0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * pts[i][1] for i in range(n))
    sgn = 1.0 if area > 0 else -1.0          # +1 for counter-clockwise outlines
    out = []
    for i in range(n):
        a, b, c = Vector(pts[i - 1]), Vector(pts[i]), Vector(pts[(i + 1) % n])
        e1, e2 = (b - a), (c - b)
        n1 = Vector((-e1.y, e1.x)).normalized() if e1.length > 1e-9 else Vector((0, 0))
        n2 = Vector((-e2.y, e2.x)).normalized() if e2.length > 1e-9 else Vector((0, 0))
        nv = n1 + n2
        if nv.length < 1e-9:
            out.append(tuple(b))
            continue
        nv.normalize()
        cosh = max(0.35, nv.dot(n2) if n2.length else 1.0)
        out.append(tuple(b + nv * (sgn * d / cosh)))
    return out


def capsule2d(p0, p1, r, n=10):
    p0, p1 = Vector(p0), Vector(p1)
    d = (p1 - p0).normalized()
    nr = Vector((-d.y, d.x))
    pts = []
    for k in range(n + 1):
        a = math.pi * k / n
        pts.append(tuple(p1 + (nr * math.cos(a) + d * math.sin(a)) * r))
    for k in range(n + 1):
        a = math.pi * k / n
        pts.append(tuple(p0 + (-nr * math.cos(a) - d * math.sin(a)) * r))
    return pts


def rrect2d(cx, cy, a, b, n=4.0, k=40):
    pts = []
    for i in range(k):
        t = 2 * math.pi * i / k
        c, s = math.cos(t), math.sin(t)
        pts.append((cx + a * math.copysign(abs(c) ** (2 / n), c), cy + b * math.copysign(abs(s) ** (2 / n), s)))
    return pts


def arch2d(W, H, z0, zb, k=44):
    """outline (x, z) of the hood arch from z0 up, closed with a flat bottom at zb"""
    pts = []
    for j in range(k + 1):
        t = math.pi * j / k
        c, s = math.cos(t), math.sin(t)
        u = abs(s) ** (2 / HOOD_N)
        pts.append((W * math.copysign(abs(c) ** (2 / HOOD_N), c) * (1 - HOOD_DRAFT * u), z0 + H * u))
    pts += [(-W, (z0 + zb) / 2), (-W, zb), (0.0, zb), (W, zb), (W, (z0 + zb) / 2)]
    return pts


def frame3(a, b):
    """right-handed rotation with columns a, b, a x b"""
    a = Vector(a).normalized()
    b = Vector(b)
    b = (b - a * b.dot(a)).normalized()
    return Matrix((a, b, a.cross(b))).transposed()


def mesh_hood(name, k=56):
    """open-bottom, open-front hood surface (head-local, outward normals) for a Solidify."""
    stations = L.catmull_rom([(y, t, w) for (y, t), (_, w) in zip(HOOD_TOP, HOOD_W)], 3)
    bm = bmesh.new()
    rings = []
    for (y1, top, w) in stations:
        W = w * S
        H = z1_to_hl(top) - Z0H
        yh = y1_to_hl(y1)
        f = lean_fade(y1)
        ring = []
        for j in range(k + 1):
            t = math.pi * j / k
            c, s = math.cos(t), math.sin(t)
            u = abs(s) ** (2 / HOOD_N)
            x = W * math.copysign(abs(c) ** (2 / HOOD_N), c) * (1 - HOOD_DRAFT * u)
            z = Z0H + H * u
            y = yh - HOOD_LEAN * (z - Z0H) * f
            ring.append(bm.verts.new((x * MM, y * MM, z * MM)))
        rings.append(ring)
    for ra, rb in zip(rings, rings[1:]):
        for j in range(k):
            bm.faces.new((ra[j], rb[j], rb[j + 1], ra[j + 1]))
    bm.faces.new(list(reversed(rings[-1])))        # back cap
    return L._bm_to_mesh(bm, name)


def mesh_screen(name, w, h):
    """flat rectangle in local XY with a UV map (for the OLED image)"""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    vs = [bm.verts.new((x * w / 2 * MM, y * h / 2 * MM, 0)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    f = bm.faces.new(vs)
    for lp, (u, v) in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        lp[uv].uv = (u, v)
    return L._bm_to_mesh(bm, name)


def weighted_normals(ob):
    try:
        m = ob.modifiers.new("WeightedNormal", 'WEIGHTED_NORMAL')
        m.keep_sharp = True
        m.mode = 'FACE_AREA'
    except Exception:
        pass


# ---------------------------------------------------------------- OLED art
def _font(size):
    from PIL import ImageFont
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def _ctext(d, cx, cy, text, size):
    f = _font(size)
    try:
        x0, y0, x1, y1 = d.textbbox((0, 0), text, font=f)
    except Exception:
        x0, y0, x1, y1 = 0, 0, 6 * len(text), 10
    d.text((cx - (x1 + x0) / 2, cy - (y1 + y0) / 2), text, fill=255, font=f)


def oled_array(kind, w=128, h=64, scale=4, color=(196, 240, 255)):
    """128x64 monochrome OLED screen (SSD1306) as an RGBA float array, rows bottom-up"""
    import numpy as np
    from PIL import Image, ImageDraw
    im = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(im)
    if kind in ("status", "happy"):
        for i in range(4):                                   # signal bars
            d.rectangle([3 + i * 5, 13 - (i + 1) * 3, 6 + i * 5, 13], fill=255)
        d.rectangle([101, 4, 121, 13], outline=255)          # battery
        d.rectangle([122, 7, 124, 10], fill=255)
        d.rectangle([103, 6, 116, 11], fill=255)
        wdt = 5 if kind == "happy" else 4
        d.arc([26, 20, 54, 48], 200, 340, fill=255, width=wdt)
        d.arc([74, 20, 102, 48], 200, 340, fill=255, width=wdt)
        if kind == "happy":
            d.arc([48, 34, 80, 58], 20, 160, fill=255, width=4)
        else:
            _ctext(d, 64, 56, "PIP ready", 10)
    elif kind == "listen":
        for i in range(20):
            x = 7 + i * 5.8
            amp = 3 + 17 * abs(math.sin(i * 0.71)) * (0.35 + 0.65 * abs(math.sin(i * 0.23 + 1.0)))
            d.rectangle([x, 28 - amp, x + 2.8, 28 + amp], fill=255)
        _ctext(d, 64, 57, "listening", 10)
    elif kind.startswith("scan"):                            # "scan" or "scan:42cm"
        label = kind.split(":", 1)[1] if ":" in kind else "38cm"
        d.ellipse([6, 10, 50, 54], outline=255, width=2)
        d.line([28, 5, 28, 59], fill=255)
        d.line([1, 32, 55, 32], fill=255)
        d.ellipse([24, 28, 32, 36], fill=255)
        _ctext(d, 92, 27, label, 22 if len(label) <= 4 else 18)
        _ctext(d, 92, 52, "laser depth", 9)
    elif kind == "sleep":
        _ctext(d, 38, 46, "z", 14)
        _ctext(d, 62, 34, "Z", 20)
        _ctext(d, 90, 20, "Z", 28)
    elif kind == "love":
        pts = []
        for i in range(60):
            t = 2 * math.pi * i / 60
            x = 16 * math.sin(t) ** 3
            y = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
            pts.append((64 + x * 1.55, 32 - y * 1.55))
        d.polygon(pts, fill=255)
    im = im.resize((w * scale, h * scale), Image.NEAREST)
    a = np.asarray(im, dtype=np.float32)[::-1] / 255.0
    rgba = np.zeros((h * scale, w * scale, 4), np.float32)
    for k in range(3):
        rgba[..., k] = a * (color[k] / 255.0)
    rgba[..., 3] = 1.0
    return rgba


def make_image(name, arr):
    import numpy as np
    hgt, wid = arr.shape[:2]
    img = bpy.data.images.get(name)
    if img is None or tuple(img.size) != (wid, hgt):
        img = bpy.data.images.new(name, wid, hgt, alpha=True)
    img.colorspace_settings.name = 'sRGB'
    img.pixels.foreach_set(np.ascontiguousarray(arr, dtype=np.float32).ravel())
    img.pack()
    return img


# ---------------------------------------------------------- packaging maths
def obb_corners(o):
    c, R, h = o["c"], o["R"], o["h"]
    cols = [R.col[i] for i in range(3)]
    return [c + cols[0] * (a * h[0]) + cols[1] * (b * h[1]) + cols[2] * (e * h[2])
            for a in (-1, 1) for b in (-1, 1) for e in (-1, 1)]


def obb_overlap(A, B):
    """penetration depth of two oriented boxes (<= 0 when they are apart), SAT test"""
    ax = [A["R"].col[i].copy() for i in range(3)]
    bx = [B["R"].col[i].copy() for i in range(3)]
    axes = ax + bx + [a.cross(b) for a in ax for b in bx]
    T = B["c"] - A["c"]
    best = 1e9
    for Lv in axes:
        if Lv.length < 1e-6:
            continue
        Lv = Lv.normalized()
        ra = sum(A["h"][i] * abs(ax[i].dot(Lv)) for i in range(3))
        rb = sum(B["h"][i] * abs(bx[i].dot(Lv)) for i in range(3))
        ov = ra + rb - abs(T.dot(Lv))
        if ov <= 0:
            return ov
        best = min(best, ov)
    return best


def sd_round_box(p, c, size, r):
    q = [abs(p[i] - c[i]) - (size[i] / 2 - r) for i in range(3)]
    outside = math.sqrt(sum(max(v, 0.0) ** 2 for v in q))
    return outside + min(max(q), 0.0) - r


def chest_pen(p):
    """how far (mm) p pokes out of the chest cavity (negative = inside)"""
    ci = [s - 2 * WALL for s in CHEST["size"]]
    ni = [s - 2 * WALL for s in NOSE["size"]]
    return min(sd_round_box(p, CHEST["c"], ci, CHEST["r"] - WALL),
               sd_round_box(p, NOSE["c"], ni, NOSE["r"] - WALL))


def head_pen(p):
    """how far a (world, rest pose) point pokes out of the head cavity"""
    x, y, z = p.x - HL0.x, p.y - HL0.y, p.z - HL0.z
    pen = FACE_BACK - y if y < FACE_BACK else -99.0
    if z >= Z0H:
        y1 = unshear(y, z)
        if y1 < HOOD_TOP[0][0] or y1 > HOOD_TOP[-1][0]:
            return 99.0
        W, H = hood_section(y1)
        u = (z - Z0H) / H
        if u >= 1.0:
            return max(pen, z - (Z0H + H) + WALL)
        return max(pen, abs(x) - (arch_x(W, u) - WALL), z - (Z0H + H - WALL))
    y1 = hl_to_y1(y)
    if y1 < BILL_W[0][0] or y1 > BILL_W[-1][0]:
        return 99.0
    return max(pen, abs(x) - (interp(BILL_W, y1) * S - WALL), 1.0 - z)


# =========================================================================== #
class Robot:
    def __init__(self, name="PIP", palette="classic"):
        self.name = name
        self.palette_name = palette
        self.pal = dict(PALETTES[palette], **COMMON)
        self.parts = []            # (object, bone)
        self.obbs = []             # packaging check boxes
        self.axes = {}
        self.fx = []               # laser beam / dot objects made by set_lights()
        self.state = {}
        self.root = L.get_collection(name)
        self.c_shell = L.get_collection(f"{name}_Shell", self.root)
        self.c_mech = L.get_collection(f"{name}_Mechanical", self.root)
        self.c_elec = L.get_collection(f"{name}_Electronics", self.root)
        self.c_rig = L.get_collection(f"{name}_Rig", self.root)

    # ------------------------------------------------------------------ utils
    def nm(self, s):
        return f"{self.name}_{s}"

    def obj(self, part):
        return bpy.data.objects.get(self.nm(part))

    def add(self, ob, bone, kind):
        ob["pip_part"] = kind
        ob["pip_bone"] = bone
        self.parts.append((ob, bone))
        return ob

    def M(self, key, hexcol, **kw):
        col = srgb(hexcol) if isinstance(hexcol, str) else hexcol
        return L.mat_principled(self.nm(key), col, **kw)

    def reg(self, name, center, m3, size, zone, pts=None):
        R = Matrix(m3) if m3 is not None else Matrix.Identity(3)
        self.obbs.append(dict(name=name, c=Vector(center), R=R, h=Vector(size) / 2, zone=zone, pts=pts))

    def box(self, name, size, center, mat, bone, col=None, kind="elec", bevel=1.0, m3=None,
            zone=False, segs=2, sharp=35):
        me = L.mesh_box(self.nm(name), *size, bevel=bevel, segs=segs)
        ob = L.new_object(self.nm(name), me, col or self.c_elec, mat, smooth=True, sharp_angle=sharp)
        L.set_xform(ob, tuple(center), mat3=m3)
        self.add(ob, bone, kind)
        if zone is not False:
            self.reg(name, center, m3, size, zone)
        return ob

    def cyl(self, name, r, depth, center, axis, mat, bone, col=None, kind="elec", segs=40, r2=None, bevel=0.0):
        me = L.mesh_cylinder(self.nm(name), r, depth, segs, r2=r2, bevel=bevel)
        ob = L.new_object(self.nm(name), me, col or self.c_elec, mat, smooth=True, sharp_angle=40)
        L.set_xform(ob, tuple(center), mat3=L.z_to(axis))
        return self.add(ob, bone, kind)

    def ring(self, name, r_out, r_in, depth, center, axis, mat, bone, col=None, kind="trim", segs=64, bevel=0.0):
        me = L.mesh_tube_ring(self.nm(name), r_out, r_in, depth, segs)
        ob = L.new_object(self.nm(name), me, col or self.c_mech, mat, smooth=True, sharp_angle=40)
        L.set_xform(ob, tuple(center), mat3=L.z_to(axis))
        if bevel > 0:
            L.add_bevel_mod(ob, bevel, 2, 40)
        return self.add(ob, bone, kind)

    def slab(self, name, pts2d, plane, a0, a1, mat, bone, col=None, kind="shell", bevel=1.5, samples=2, fit=True):
        """rounded slab from a closed 2D outline; plane 'yz' (outline (y, z), thickness
        along x from a0 to a1), 'xy' (outline (x, y), z from a0 to a1) or 'xz' (outline
        (x, z), y from a0 to a1).  The curve bevel grows a slab by its bevel radius, so with
        fit=True the outline is first pulled in by that much and the part matches it."""
        t = abs(a1 - a0)
        mid = (a0 + a1) / 2
        bev = min(bevel, t * 0.49)
        pts = densify(clean_outline(pts2d), 2.5)
        if fit:
            pts = densify(clean_outline(offset_outline(pts, bev), 1.0), 2.5)
        ob = L.slab_from_outline(self.nm(name), pts, t, bev, col or self.c_shell, mat, smooth_samples=samples)
        if plane == 'yz':
            m3, loc = Matrix(((0, 0, 1), (1, 0, 0), (0, 1, 0))), (mid, 0, 0)
        elif plane == 'xz':
            m3, loc = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0))), (0, mid, 0)
        else:
            m3, loc = Matrix.Identity(3), (0, 0, mid)
        L.set_xform(ob, loc, mat3=m3)
        return self.add(ob, bone, kind)

    def blob(self, name, rx, ry, rz, e, center, mat, bone, col=None, kind="trim", nu=24, nv=40):
        ob = L.new_object(self.nm(name), L.mesh_superellipsoid(self.nm(name), rx, ry, rz, e, e, nu, nv),
                          col or self.c_shell, mat)
        L.set_xform(ob, tuple(center))
        L.add_subsurf(ob, 1, 2)
        return self.add(ob, bone, kind)

    def dots(self, name, pts3, axis, r, depth, mat, bone, col=None, kind="trim", segs=16):
        """many small cylinders (screw heads, holes, LEDs) merged into one object"""
        bm = bmesh.new()
        if not isinstance(axis, list):
            axis = [axis] * len(pts3)
        for p, a in zip(pts3, axis):
            M4 = Matrix.Translation(Vector(p) * MM) @ L.z_to(a).to_4x4()
            bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r * MM,
                                  radius2=r * MM, depth=depth * MM, matrix=M4)
        ob = L.new_object(self.nm(name), L._bm_to_mesh(bm, self.nm(name)), col or self.c_mech, mat,
                          smooth=True, sharp_angle=40)
        return self.add(ob, bone, kind)

    def boxes(self, name, items, mat, bone, col=None, kind="trim"):
        """many small boxes merged into one object; items = [(center, m3 or None, size)]"""
        bm = bmesh.new()
        for c, m3, size in items:
            M4 = Matrix.Translation(Vector(c) * MM) @ (m3 or Matrix.Identity(3)).to_4x4() @ \
                Matrix.Diagonal((size[0] * MM, size[1] * MM, size[2] * MM, 1.0))
            bmesh.ops.create_cube(bm, size=1.0, matrix=M4)
        ob = L.new_object(self.nm(name), L._bm_to_mesh(bm, self.nm(name)), col or self.c_mech, mat,
                          smooth=False)
        return self.add(ob, bone, kind)

    # ---------------------------------------------------------------- materials
    def make_materials(self):
        p = self.pal
        self.m_shell = self.M("shell", p["shell"], rough=0.42, coat=0.25, coat_rough=0.25)
        self.m_hood = self.M("hood", p["hood"], rough=0.40, coat=0.25, coat_rough=0.25)
        self.m_face = self.M("face", p["face"], rough=0.50, coat=0.1, coat_rough=0.3)
        self.m_bracket = self.M("bracket", p["bracket"], rough=0.50, coat=0.1, coat_rough=0.3)
        self.m_door = self.M("door", p["door"], rough=0.45, coat=0.15, coat_rough=0.3)
        self.m_orange = self.M("orange", p["orange"], rough=0.42, coat=0.2, coat_rough=0.25)
        self.m_yellow = self.M("yellow", p["yellow"], rough=0.62, sheen=0.2)
        eye = srgb(p["eye"])
        self.m_eye = L.mat_principled(self.nm("eye"), eye, rough=0.36, coat=0.3, coat_rough=0.15,
                                      emission=eye, estrength=0.0)
        self.m_servo = self.M("servo", p["servo"], rough=0.45, coat=0.15, coat_rough=0.3)
        self.m_servo_lab = self.M("servo_label", "#55575B", rough=0.55)
        self.m_dark = self.M("dark", p["dark"], rough=0.42, coat=0.1)
        self.m_dark2 = self.M("dark2", p["dark2"], rough=0.42, coat=0.1)
        self.m_horn = self.M("horn", p["horn"], rough=0.32, metal=0.25, coat=0.2)
        self.m_hole = self.M("hole", "#1C1F22", rough=0.6)
        self.m_glass = self.M("glass", "#06080B", rough=0.03, coat=1.0, coat_rough=0.02, spec=0.9)
        self.m_glass_dark = self.M("glass_dark", "#0C0E11", rough=0.06, coat=1.0, coat_rough=0.03)
        red = srgb("#FF1E1E")
        self.m_laser_lens = L.mat_principled(self.nm("laser_lens"), srgb("#5A0E0E"), rough=0.05, coat=1.0,
                                             emission=red, estrength=0.0)
        self.m_beam = L.mat_principled(self.nm("laser_beam"), red, rough=0.5, emission=red, estrength=6.0,
                                       alpha=0.35)
        self.m_laser_dot = L.mat_principled(self.nm("laser_dot"), red, rough=0.4, emission=red, estrength=60.0)
        self.m_brass = self.M("brass", "#B8964F", rough=0.3, metal=1.0)
        self.m_alu = self.M("alu", "#C3C7CC", rough=0.28, metal=1.0)
        self.m_heatsink = self.M("heatsink", "#2A2D33", rough=0.35, metal=0.8)
        self.m_pcb = self.M("pcb", "#1E5631", rough=0.35, coat=0.6)
        self.m_pcb_blk = self.M("pcb_black", "#17191D", rough=0.35, coat=0.6)
        self.m_pcb_blue = self.M("pcb_blue", "#1F4FA8", rough=0.35, coat=0.6)
        self.m_battery = self.M("battery", "#2B3340", rough=0.5, coat=0.4)
        self.m_battery_lab = self.M("battery_label", "#C9D1DC", rough=0.45)
        self.m_strap = self.M("strap", "#1D1F23", rough=0.9)
        self.m_red = self.M("wire_red", "#D3242B", rough=0.45)
        self.m_black = self.M("wire_black", "#101112", rough=0.45)
        self.m_ffc = self.M("ffc", "#C98A2B", rough=0.4, coat=0.3)
        self.m_wago = self.M("wago_lever", "#F07D1A", rough=0.4)
        self.m_wago_body = self.M("wago_body", "#E6E6E0", rough=0.3, transmission=0.4)
        self.m_white = self.M("white_plastic", "#F4F2EC", rough=0.45)
        self.m_term = self.M("terminal", "#2E8B3C", rough=0.45)
        self.m_fuse = self.M("fuse", "#E8C21A", rough=0.4, transmission=0.2)
        self.m_mesh = L.mat_mesh_grille(self.nm("mesh"), base=srgb("#C9CDD2"), scale=1400.0)
        led = srgb("#FFF4D6")
        self.m_led = L.mat_principled(self.nm("led"), led, rough=0.3, emission=led, estrength=0.0)
        self.m_spare = L.mat_principled(self.nm("spare_bay"), srgb("#38D27A"), rough=0.5, alpha=0.35,
                                        emission=srgb("#38D27A"), estrength=0.4)
        self.oled_img = make_image(self.nm("oled_status"), oled_array("status"))
        self.m_oled = L.mat_image_emission(self.nm("oled"), self.oled_img, strength=2.5)

    # --------------------------------------------------------------------- rig
    def make_rig(self):
        arm = bpy.data.armatures.new(self.nm("RigData"))
        arm.display_type = 'OCTAHEDRAL'
        ob = bpy.data.objects.new(self.nm("Rig"), arm)
        self.c_rig.objects.link(ob)
        ob.show_in_front = True
        self.rig = ob
        bpy.context.view_layer.objects.active = ob
        for o in bpy.context.view_layer.objects:
            o.select_set(False)
        ob.select_set(True)
        bpy.ops.object.mode_set(mode='EDIT')
        eb = arm.edit_bones

        def bone(name, head, direction, length, parent=None, axis='X', roll_to=None):
            d = Vector(direction).normalized()
            if roll_to is None:
                roll_to = (0.0, -d.z, d.y) if axis == 'X' else ((0, -1, 0) if abs(d.z) > 0.9 else (0, 0, 1))
            b = eb.new(name)
            h = Vector(head) * MM
            b.head = h
            b.tail = h + d * length * MM
            b.align_roll(Vector(roll_to))
            if parent:
                b.parent = eb[parent]
            b.use_deform = False
            self.axes[name] = axis
            return b

        bone("torso", (0, 0, P["hip_yaw"][2]), (0, 0, 1), 60, axis='ALL', roll_to=(0, -1, 0))
        for side, sx in (("L", 1), ("R", -1)):
            yx, yy, yz = P["hip_yaw"]
            bone(f"hip_yaw.{side}", (sx * yx, yy, yz), (0, 0, -1), 14, "torso", 'Y')
            rx, ry, rz = P["hip_roll"]
            bone(f"hip_roll.{side}", (sx * rx, ry, rz), (0, -1, 0), 14, f"hip_yaw.{side}", 'Y')
            hip = Vector(P["hip_pitch"])
            knee = Vector(P["knee"])
            ank = Vector((P["hip_pitch"][0], P["ankle"][1], P["ankle"][2]))
            m = Vector((sx, 1, 1))
            bone(f"hip_pitch.{side}", hip * m, knee - hip, (knee - hip).length, f"hip_roll.{side}", 'X')
            bone(f"knee.{side}", knee * m, ank - knee, (ank - knee).length, f"hip_pitch.{side}", 'X')
            bone(f"ankle.{side}", ank * m, (0, -1, 0), 30, f"knee.{side}", 'X')
            sh = Vector(P["shoulder"])
            bone(f"arm.{side}", sh * m, (0, 0, -1), 40, "torso", 'X')
        bone("neck_pitch", P["neck_pitch"], U_NECK, 70.0, "torso", 'X')
        bone("head_pitch", P["head_pitch"], (0, 0, 1), HL0.z - P["head_pitch"][2], "neck_pitch", 'X')
        bone("head_yaw", tuple(HL0), (0, 0, 1), 20, "head_pitch", 'Y')
        bone("head_roll", tuple(hl(*HEAD_ROLL)), (0, -1, 0), 20, "head_yaw", 'Y')
        jp = hl(*JAW_PIVOT)
        bone("jaw", tuple(jp), (0, -84.4, -22.4), 40, "head_roll", 'X')
        bpy.ops.object.mode_set(mode='OBJECT')
        for pb in ob.pose.bones:
            pb.rotation_mode = 'XYZ'
            ax = self.axes[pb.name]
            if ax == 'X':
                pb.lock_rotation = (False, True, True)
            elif ax == 'Y':
                pb.lock_rotation = (True, False, True)
            pb.lock_location = (False, False, False) if ax == 'ALL' else (True, True, True)
            pb.lock_scale = (True, True, True)
        try:
            for b in arm.bones:
                b.color.palette = 'THEME09' if b.name.startswith('arm') else (
                    'THEME03' if ('head' in b.name or 'neck' in b.name or b.name == 'jaw') else 'THEME04')
        except Exception:
            pass

    # ---------------------------------------------------------- servo helper
    def servo(self, name, shaft_pt, axis, length_dir, bone, horn_bone, model, zone=None, horn=True, holes=True):
        """Feetech servo.  shaft_pt = output axis point in the horn's mounting face (mm,
        rest pose); axis = the way the horn faces; length_dir = the way the body runs from
        the shaft.  The body moves with `bone`, the horn and spline with `horn_bone`."""
        Lb, Wb, Hb, sfe, hr, ht, _ = SERVOS[model]
        ax = Vector(axis).normalized()
        ld = Vector(length_dir)
        ld = (ld - ax * ld.dot(ax)).normalized()
        wd = ax.cross(ld)
        c = Vector(shaft_pt) - ax * (Hb / 2 + 1.5) + ld * (Lb / 2 - sfe)
        m3 = Matrix((ld, wd, ax)).transposed()
        micro = model == "STS3032"
        self.box(name, (Lb, Wb, Hb), c, self.m_servo, bone, col=self.c_mech, kind="servo",
                 bevel=1.0 if micro else 1.6, m3=m3, zone=zone)
        self.box(name + "_label", (Lb * 0.56, Wb + 0.3, Hb * 0.46), c - ax * (Hb * 0.06), self.m_servo_lab, bone,
                 col=self.c_mech, kind="servo", bevel=0.3, m3=m3)
        sp = Vector(shaft_pt)
        self.cyl(name + "_spline", hr * 0.5, 1.6, sp - ax * 0.8, ax, self.m_servo, horn_bone, col=self.c_mech,
                 kind="servo", segs=32)
        if horn:
            self.cyl(name + "_horn", hr, ht, sp + ax * (ht / 2), ax, self.m_horn, horn_bone, col=self.c_mech,
                     kind="horn", segs=48, bevel=0.4)
            if holes:
                mh = L.z_to(ax)
                rr = hr * 0.58
                pts = [sp + ax * (ht + 0.02)] + [sp + ax * (ht + 0.02) + mh @ Vector((rr * math.cos(a), rr * math.sin(a), 0))
                                                 for a in (0.785, 2.356, 3.927, 5.498)]
                self.dots(name + "_hornholes", pts, ax, hr * 0.13, 0.5, self.m_hole, horn_bone)
        return c, m3

    # =================================================================== LEGS
    def build_legs(self):
        for side, sx in (("L", 1), ("R", -1)):
            b_yaw, b_roll, b_pitch, b_knee, b_ank = [f"{j}.{side}" for j in
                                                      ("hip_yaw", "hip_roll", "hip_pitch", "knee", "ankle")]

            def X(x):
                return sx * x

            def V(x, y, z):
                return Vector((sx * x, y, z))

            # hip yaw: servo in the pelvis, shaft down; light bearing ring under the chest
            yx, yy, yz = P["hip_yaw"]
            self.servo(f"hipyaw_servo_{side}", V(yx, yy, yz), (0, 0, -1), (0, 1, 0), "torso", b_yaw, "STS3215")
            self.ring(f"yaw_bearing_{side}", 14.6, 10.6, 2.6, V(yx, yy, yz - 1.4), (0, 0, 1), self.m_horn, b_yaw,
                      kind="horn")
            self.box(f"yaw_bracket_{side}", (28.0, 38.0, 3.0), V(yx, -14.2, yz - 4.3), self.m_dark, b_yaw,
                     col=self.c_mech, kind="bracket", bevel=1.0)
            # hip roll: hangs under the yaw bracket, horn facing forward
            rx, ry, rz = P["hip_roll"]
            self.servo(f"hiproll_servo_{side}", V(rx, ry, rz), (0, -1, 0), (0, 0, -1), b_yaw, b_roll, "STS3250")
            # roll bracket (cream): roll horn -> outward -> hip pitch horn
            self.box(f"roll_bracket_front_{side}", (42.0, 4.0, 22.0), V(33.4, -38.0, 139.0), self.m_bracket, b_roll,
                     col=self.c_mech, kind="bracket", bevel=1.8)
            self.cyl(f"roll_cap_{side}", 9.5, 1.2, V(rx, -40.5, rz), (0, -1, 0), self.m_horn, b_roll, col=self.c_mech,
                     kind="horn", segs=48, bevel=0.3)
            rr = 5.5
            self.dots(f"roll_cap_dots_{side}", [V(rx, -41.15, rz)] + [V(rx + rr * math.cos(a), -41.15, rz + rr * math.sin(a))
                                                                      for a in (0.785, 2.356, 3.927, 5.498)],
                      (0, -1, 0), 1.25, 0.5, self.m_hole, b_roll)
            self.slab(f"roll_bracket_side_{side}", capsule2d((-38.0, 139.0), (-7.3, 137.1), 11.5), 'yz',
                      X(50.4), X(54.4), self.m_bracket, b_roll, col=self.c_mech, kind="bracket", bevel=1.2)
            # hip pitch + knee servos live in the thigh
            hp = Vector(P["hip_pitch"])
            kn = Vector(P["knee"])
            self.servo(f"hippitch_servo_{side}", V(*hp), (-sx, 0, 0), (0, 0.955, -0.297), b_pitch, b_roll, "STS3250")
            self.servo(f"knee_servo_{side}", V(*kn), (-sx, 0, 0), (0, 0.723, 0.691), b_pitch, b_knee, "STS3250")
            pod = [(y * S, z * S) for (y, z) in THIGH]
            self.slab(f"thigh_pod_{side}", pod, 'yz', X(86.0), X(100.0), self.m_shell, b_pitch, kind="shell",
                      bevel=5.0, samples=4)
            self.dots(f"thigh_dots_{side}", [V(100.15, hp.y, hp.z), V(100.15, kn.y, kn.z)], (sx, 0, 0), 2.7, 1.0,
                      self.m_hole, b_pitch)
            # shin: ankle servo along the shin, cream plate from the knee horn to its top end
            ank = Vector(P["ankle"])
            ld = (Vector((0, kn.y, kn.z)) - Vector((0, ank.y, ank.z))).normalized()
            _, m3a = self.servo(f"ankle_servo_{side}", V(*ank), (-sx, 0, 0), ld, b_knee, b_ank, "STS3250")
            wd = Vector((-sx, 0, 0)).cross(ld)
            top = Vector((0, ank.y, ank.z)) + ld * (33.7 + 11.6)
            self.slab(f"shin_plate_{side}", capsule2d((kn.y, kn.z), (top.y, top.z), 11.0), 'yz', X(50.4), X(54.4),
                      self.m_bracket, b_knee, col=self.c_mech, kind="bracket", bevel=1.2)
            capc = V(60.0, ank.y, ank.z) + ld * 35.3
            self.box(f"shin_cap_{side}", (27.6, 3.2, 38.0), capc, self.m_bracket, b_knee, col=self.c_mech,
                     kind="bracket", bevel=1.0, m3=frame3(wd, ld))
            # foot: yellow TPU sole, orange tray with the two ankle gussets
            fx, fy = X(P["foot"][0]), P["foot"][1]
            self.slab(f"sole_{side}", rrect2d(fx, fy, 28.5, 37.5, 6.0), 'xy', 0.0, 11.5, self.m_yellow, b_ank,
                      kind="sole", bevel=4.0)
            self.slab(f"foot_base_{side}", rrect2d(fx, fy, 27.6, 36.6, 6.0), 'xy', 9.0, 15.0, self.m_orange, b_ank,
                      kind="trim", bevel=2.0)
            yf, yb, ya = fy - 37.5 + 5.0, fy + 37.5 - 5.0, ank.y
            g = [(dy * S, z * S) for dy, z in GUSSET]
            wall = [(yb - 4, 9), (yf + 4, 9), (yf, 13), (yf, 18.5), (yf + 4, 22.5), (ya - 24, 22.5),
                    (ya + g[7][0], g[7][1]), (ya + g[6][0], g[6][1]), (ya + g[5][0], g[5][1]), (ya, g[4][1]),
                    (ya + g[3][0], g[3][1]), (ya + g[2][0], g[2][1]), (ya + g[2][0] + 1.0, 22.5),
                    (yb - 4, 22.5), (yb, 18.5), (yb, 13)]
            self.slab(f"foot_wall_in_{side}", wall, 'yz', X(33.0), X(38.2), self.m_orange, b_ank, kind="trim",
                      bevel=2.0)
            self.slab(f"foot_wall_out_{side}", wall, 'yz', X(79.5), X(87.0), self.m_orange, b_ank, kind="trim",
                      bevel=2.0)
            r7 = 7.0
            self.dots(f"ankle_dots_{side}", [V(87.1, ya, ank.z + r7), V(87.1, ya - r7, ank.z), V(87.1, ya + r7, ank.z),
                                             V(87.1, ya, ank.z - r7)], (sx, 0, 0), 1.8, 1.0, self.m_hole, b_ank)

    # ================================================================== CHEST
    def build_chest(self):
        t = "torso"
        ch = self.box("chest", CHEST["size"], CHEST["c"], self.m_shell, t, col=self.c_shell, kind="shell",
                      bevel=CHEST["r"], segs=6, sharp=None)
        weighted_normals(ch)
        nose = self.box("nose", NOSE["size"], NOSE["c"], self.m_shell, t, col=self.c_shell, kind="shell",
                        bevel=NOSE["r"], segs=5, sharp=None)
        weighted_normals(nose)
        # cream pelvis plate between the roll servos (Microduck look)
        self.box("pelvis_plate", (20.0, 3.0, 52.0), (0, -33.5, 134.0), self.m_bracket, t, col=self.c_mech,
                 kind="bracket", bevel=1.2)
        # vents, screw dots
        self.boxes("chest_vents", [((x, 63.05, 232.0), None, (2.4, 1.2, 20.0)) for x in range(-18, 19, 6)],
                   self.m_hole, t, kind="trim")
        sd = []
        for sx in (1, -1):
            sd += [(sx * 48.1, y, z) for y, z in ((-20.0, 175.0), (50.0, 175.0), (-20.0, 250.0), (50.0, 250.0))]
        self.dots("chest_screws", sd, [(1 if p[0] > 0 else -1, 0, 0) for p in sd], 2.0, 1.0, self.m_hole, t)
        # electronics tray between the power bay (below) and the Pi bay (above)
        self.box("elec_tray", (88.0, 89.0, 2.0), (0, 15.0, 204.0), self.m_bracket, t, col=self.c_mech,
                 kind="bracket", bevel=1.0)

        # ---- ultrasonic distance sensor (HC-SR04 size, 3.3 V safe), cans poke out of the chest
        self.box("us_board", (45.0, 1.6, 20.0), (0, -24.6, 190.0), self.m_pcb_blue, t, bevel=0.4)
        self.box("us_ic", (18.0, 2.2, 9.0), (0, -22.7, 188.0), self.m_dark, t, bevel=0.3)
        self.box("us_header", (11.0, 2.5, 6.0), (0, -23.4, 177.0), self.m_dark, t, bevel=0.3)
        self.reg("ultrasonic", (0, -23.5, 187.0), None, (45.0, 3.8, 26.0), "chest")
        for k, xx in enumerate((-13.0, 13.0)):
            self.cyl(f"us_can_{k}", 8.0, 12.0, (xx, -31.4, 190.0), (0, -1, 0), self.m_alu, t, kind="trim",
                     segs=48, bevel=0.6)
            self.cyl(f"us_mesh_{k}", 6.6, 0.4, (xx, -37.45, 190.0), (0, -1, 0), self.m_mesh, t, kind="trim", segs=48)
            self.ring(f"us_bezel_{k}", 10.4, 8.1, 1.4, (xx, -33.4, 190.0), (0, -1, 0), self.m_dark, t, kind="trim")

        # ---- Raspberry Pi 5 + Active Cooler + AI HAT+ 2 (Hailo-10H)
        self.box("pi5_board", (56.0, 85.0, 1.6), (0, 14.5, 208.2), self.m_pcb, t, bevel=1.5)
        self.box("pi5_eth", (16.0, 18.0, 13.5), (17.5, 51.0, 215.75), self.m_alu, t, bevel=0.5)
        self.box("pi5_usb_a", (14.5, 18.0, 16.0), (0.5, 51.0, 217.0), self.m_alu, t, bevel=0.5)
        self.box("pi5_usb_b", (14.5, 18.0, 16.0), (-17.0, 51.0, 217.0), self.m_alu, t, bevel=0.5)
        self.box("pi5_cooler", (40.0, 46.0, 7.0), (-3.0, 9.0, 212.5), self.m_heatsink, t, bevel=0.6)
        self.cyl("pi5_fan", 14.5, 4.0, (-3.0, 9.0, 218.0), (0, 0, 1), self.m_pcb_blk, t, segs=48)
        self.box("pi5_gpio", (5.1, 51.0, 22.0), (24.5, 4.6, 220.0), self.m_pcb_blk, t, bevel=0.3)
        for k, (xx, yy) in enumerate(((24.5, -24.5), (-24.5, -24.5), (24.5, 33.5), (-24.5, 33.5))):
            self.cyl(f"hat_standoff_{k}", 2.6, 16.4, (xx, yy, 217.2), (0, 0, 1), self.m_brass, t, segs=6)
        self.box("aihat2_board", (56.5, 65.0, 1.6), (0, 4.5, 226.2), self.m_pcb, t, bevel=1.5)
        self.box("aihat2_heatsink", (30.0, 30.0, 8.0), (-4.0, 4.0, 231.0), self.m_heatsink, t, bevel=0.6)
        self.boxes("aihat2_fins", [((-4.0 + dx, 4.0, 235.6), None, (1.2, 30.0, 1.4)) for dx in range(-13, 14, 3)],
                   self.m_heatsink, t, col=self.c_elec, kind="elec")
        self.box("pcie_ffc", (14.0, 0.4, 17.0), (0, -28.7, 217.0), self.m_ffc, t, bevel=0.1)
        self.reg("pi5_stack", (0, 16.0, 220.5), None, (56.0, 89.0, 31.0), "chest")
        # camera ribbon leaves the Pi and climbs the neck (service loop)
        L_ffc = L.tube_along(self.nm("cam_ffc_run"), [(6.0, -20.0, 236.5), (4.0, -26.0, 244.0), (2.0, -27.5, 256.0)],
                             0.8, self.c_elec, self.m_ffc)
        self.add(L_ffc, t, "elec")

        # ---- bus servo adapters A (left leg, 12 V) and B (right leg, 12 V)
        for tag, sx in (("A", 1), ("B", -1)):
            self.box(f"busadapter_{tag}_pcb", (1.6, 42.0, 28.0), (sx * 44.2, 3.0, 222.0), self.m_pcb_blk, t, bevel=0.4)
            self.box(f"busadapter_{tag}_term", (8.0, 10.0, 8.0), (sx * 39.4, -11.0, 229.0), self.m_term, t, bevel=0.5)
            self.boxes(f"busadapter_{tag}_ports", [((sx * 40.4, 4.0 + 7.0 * i, 214.0), None, (6.0, 6.0, 6.0))
                                                   for i in range(3)], self.m_white, t, col=self.c_elec, kind="elec")
            self.box(f"busadapter_{tag}_usb", (6.0, 9.0, 3.4), (sx * 40.4, 18.0, 230.0), self.m_alu, t, bevel=0.5)
            self.reg(f"busadapter_{tag}", (sx * 39.5, 3.0, 222.0), None, (11.0, 42.0, 28.0), "chest")
        # bus adapter C (6 V: head, jaw and arms) stands between the hip yaw servos
        self.box("busadapter_C_pcb", (1.6, 40.0, 26.0), (0, 1.0, 179.0), self.m_pcb_blk, t, bevel=0.4)
        self.boxes("busadapter_C_parts", [((2.6, -10.0, 183.0), None, (3.6, 10.0, 8.0)),
                                          ((-3.0, 6.0, 176.0), None, (4.0, 18.0, 6.0)),
                                          ((3.0, 12.0, 172.0), None, (4.0, 9.0, 4.0))],
                   self.m_white, t, col=self.c_elec, kind="elec")
        self.reg("busadapter_C", (0, 1.0, 179.0), None, (10.0, 40.0, 26.0), "chest")
        # IMU (9-DoF, STEMMA QT) near the hips
        self.box("imu", (25.4, 17.8, 1.6), (0, 11.0, 198.3), self.m_pcb_blue, t, bevel=0.8)
        self.box("imu_chip", (4.0, 4.0, 1.2), (0, 11.0, 199.7), self.m_dark, t, bevel=0.2)
        self.reg("imu", (0, 11.0, 199.5), None, (25.4, 17.8, 4.0), "chest")

        # ---- power: 3S LiPo backpack, switch, fuse, WAGO bus bars, regulators, power monitor
        self.box("battery", (34.0, 24.0, 105.0), (0, 49.0, 149.5), self.m_battery, t, bevel=2.5, zone=None)
        self.box("battery_label", (34.5, 24.5, 40.0), (0, 49.0, 140.0), self.m_battery_lab, t, bevel=2.6)
        for k, sx in enumerate((1, -1)):
            self.box(f"cradle_side_{k}", (2.6, 27.0, 64.0), (sx * 18.6, 49.0, 128.0), self.m_bracket, t,
                     col=self.c_mech, kind="bracket", bevel=1.0)
        self.box("cradle_cup", (40.0, 27.0, 3.0), (0, 49.0, 95.4), self.m_bracket, t, col=self.c_mech, kind="bracket",
                 bevel=1.0)
        self.box("battery_strap", (40.5, 1.6, 12.0), (0, 61.9, 122.0), self.m_strap, t, col=self.c_mech,
                 kind="bracket", bevel=0.5)
        # grey battery door (Microduck style): a sleeve round the part of the pack that hangs
        # below the chest, and a door over it on the chest back; slides off upward to swap packs
        door = [(33.0, 93.0), (66.5, 93.0), (66.5, 208.0), (61.0, 208.0), (61.0, 163.0), (33.0, 163.0)]
        self.slab("battery_door", door, 'yz', -20.5, 20.5, self.m_door, t, kind="shell", bevel=2.0)
        self.boxes("battery_door_groove", [((0, 66.45, 152.0), None, (1.6, 0.6, 100.0)),
                                           ((0, 50.0, 92.95), None, (16.0, 10.0, 0.6))], self.m_hole, t, kind="trim")
        self.box("buck_5v", (26.0, 12.0, 32.0), (0, 30.2, 184.0), self.m_dark, t, bevel=1.5, zone="chest")
        self.box("ubec_6v", (22.0, 30.0, 9.0), (31.0, 41.0, 182.5), self.m_pcb_blue, t, bevel=1.5, zone="chest")
        self.box("power_switch", (12.0, 15.0, 12.0), (28.0, 53.5, 196.0), self.m_dark, t, bevel=1.0, zone=None)
        self.box("power_switch_rocker", (9.0, 2.6, 9.0), (28.0, 63.6, 196.0), self.m_red, t, kind="trim", bevel=0.8)
        self.box("fuse", (18.0, 16.0, 8.0), (-33.0, 36.0, 171.0), self.m_fuse, t, bevel=1.0, zone="chest")
        self.box("ina228", (17.8, 25.4, 1.6), (-33.1, 38.7, 177.3), self.m_pcb_blue, t, bevel=0.8)
        self.reg("ina228", (-33.1, 38.7, 178.5), None, (17.8, 25.4, 4.0), "chest")
        for k, zc in enumerate((185.25, 196.25)):
            self.box(f"wago_{k}", (18.6, 31.0, 8.5), (-32.7, 41.5, zc), self.m_wago_body, t, bevel=1.0)
            self.boxes(f"wago_{k}_levers", [((-36.0, 41.5 - 12.4 + 6.2 * i, zc + 5.25), None, (8.0, 4.6, 2.0))
                                            for i in range(5)], self.m_wago, t, col=self.c_elec, kind="elec")
            self.reg(f"wago_{k}", (-32.7, 41.5, zc + 1.0), None, (18.6, 31.0, 10.5), "chest")
        # main power leads
        for nme, mat, pts in (("lead_pos", self.m_red, [(6.0, 40.0, 202.5), (-10.0, 36.0, 199.0), (-22.0, 30.0, 196.0)]),
                              ("lead_neg", self.m_black, [(-6.0, 40.0, 202.5), (-14.0, 34.0, 192.0), (-22.0, 30.0, 186.0)])):
            self.add(L.tube_along(self.nm(nme), pts, 1.3, self.c_elec, mat), t, "elec")

        # ---- reserved volume for the user's extra module ("make room for ...")
        sb = self.box("spare_bay", (50.0, 34.0, 16.0), (0, -3.0, 251.0), self.m_spare, t, kind="spare", bevel=1.0,
                      zone="chest")
        sb.hide_render = True

    # =================================================================== ARMS
    def build_arms(self):
        for side, sx in (("L", 1), ("R", -1)):
            b = f"arm.{side}"
            shx, shy, shz = P["shoulder"]
            self.servo(f"arm_servo_{side}", (sx * shx, shy, shz), (-sx, 0, 0), (0, 0, -1), b, "torso", "STS3032")
            self.cyl(f"shoulder_boss_{side}", 11.0, 2.6, (sx * 49.2, shy, shz), (sx, 0, 0), self.m_bracket, "torso",
                     col=self.c_mech, kind="bracket", segs=48, bevel=0.6)
            pod = self.box(f"arm_pod_{side}", (34.0, 30.0, 36.0), (sx * 70.25, shy, 232.0), self.m_shell, b,
                           col=self.c_shell, kind="shell", bevel=10.0, segs=5, sharp=None)
            weighted_normals(pod)
            self.blob(f"mitten_{side}", 13.0, 14.0, 16.5, 0.72, (sx * 70.0, shy, 203.0), self.m_orange, b)
            self.blob(f"mitten_pad_{side}", 2.6, 10.5, 12.0, 0.85, (sx * 57.4, shy, 200.5), self.m_yellow, b)
            self.dots(f"arm_dot_{side}", [(sx * 87.35, shy, shz)], (sx, 0, 0), 2.4, 1.0, self.m_hole, b)

    # =================================================================== NECK
    def build_neck(self):
        u = U_NECK
        npt = Vector(P["neck_pitch"])
        hpt = Vector(P["head_pitch"])
        self.servo("neck_servo_1", (19.0, npt.y, npt.z), (1, 0, 0), u, "neck_pitch", "torso", "STS3215")
        self.servo("neck_servo_2", (19.0, hpt.y, hpt.z), (1, 0, 0), -u, "neck_pitch", "head_pitch", "STS3215")
        self.cyl("neck_idler_1", 6.0, 3.0, (-19.0, npt.y, npt.z), (-1, 0, 0), self.m_horn, "torso", col=self.c_mech,
                 kind="horn", segs=32)
        self.cyl("neck_idler_2", 6.0, 3.0, (-19.0, hpt.y, hpt.z), (-1, 0, 0), self.m_horn, "head_pitch",
                 col=self.c_mech, kind="horn", segs=32)
        lo = npt + Vector((0, 2.0, -16.0))
        for k, sx in enumerate((1, -1)):
            self.slab(f"neck_base_bracket_{k}", capsule2d((npt.y, npt.z), (lo.y, lo.z), 11.0), 'yz', sx * 21.8,
                      sx * 24.8, self.m_bracket, "torso", col=self.c_mech, kind="bracket", bevel=1.0)
        mid = npt + u * 35.0
        self.box("neck_link", (2.2, 18.0, 22.0), (18.6, mid.y, mid.z), self.m_bracket, "neck_pitch", col=self.c_mech,
                 kind="bracket", bevel=0.6, m3=frame3((1, 0, 0), u))
        top = hpt + Vector((0, 0, 7.4))
        for k, sx in enumerate((1, -1)):
            self.slab(f"neck_top_bracket_{k}", capsule2d((hpt.y, hpt.z), (top.y, top.z), 12.0), 'yz', sx * 21.9,
                      sx * 25.6, self.m_bracket, "head_pitch", col=self.c_mech, kind="bracket", bevel=1.0)
        self.box("neck_top_plate", (51.2, 30.0, 4.0), (0, hpt.y, HL0.z - 6.0), self.m_bracket, "head_pitch",
                 col=self.c_mech, kind="bracket", bevel=1.5)
        self.ring("yaw_bearing_head", 16.0, 8.0, 4.0, (0, hpt.y, HL0.z - 2.0), (0, 0, 1), self.m_horn, "head_pitch",
                  kind="horn")

    # =================================================================== HEAD
    def build_head(self):
        hb = "head_roll"
        me = mesh_hood(self.nm("hood"))
        hood = L.new_object(self.nm("hood"), me, self.c_shell, self.m_hood, smooth=True)
        L.set_xform(hood, tuple(HL0))
        L.add_solidify(hood, WALL, offset=-1.0)
        L.add_bevel_mod(hood, 0.8, 2, 50)
        self.add(hood, hb, "shell")
        # cream face plate, set back under the leaning brim
        W0, H0 = hood_section(-66.0)
        Wf, Hf = W0 - WALL - 0.7, H0 - WALL - 0.7
        pts = [(x, z + HL0.z) for x, z in arch2d(Wf, Hf, Z0H, Z0H - 4.0)]
        self.slab("face_plate", pts, 'xz', HL0.y - 85.0, HL0.y + FACE_BACK, self.m_face, hb, kind="shell", bevel=0.8)

        # ---- eye: yellow light-guide ring around the AI Camera lens; behind it a 47 mm
        #      12 x WS2812 ring that comes with its own cable (DFRobot DFR0888-12)
        self.ring("eye_ring", 22.4, 12.2, 10.6, hl(0, -88.2, 45.1), (0, -1, 0), self.m_eye, hb, kind="eye", bevel=1.3)
        self.ring("eye_bezel", 12.3, 7.4, 1.2, hl(0, -84.0, 45.1), (0, -1, 0), self.m_dark2, hb, kind="trim")
        self.cyl("cam_lens", 7.0, 4.5, hl(0, -84.25, 45.1), (0, -1, 0), self.m_glass, hb, kind="eye", segs=48,
                 bevel=1.2)
        self.ring("cam_lens_rim", 7.4, 6.2, 0.7, hl(0, -86.5, 45.1), (0, -1, 0), self.m_dark2, hb, kind="trim")
        self.box("aicam_board", (25.0, 1.0, 24.0), hl(0, -75.1, 45.1), self.m_pcb, hb, bevel=0.5, zone="head")
        self.box("aicam_holder", (17.0, 6.4, 17.0), hl(0, -78.8, 45.1), self.m_dark, hb, bevel=0.8, zone="head")
        self.ring("led_ring_pcb", 23.5, 15.5, 1.6, hl(0, -77.5, 45.1), (0, -1, 0), self.m_pcb_blk, hb,
                  col=self.c_elec, kind="elec")
        leds = [(hl(19.5 * math.cos(a), -79.1, 45.1 + 19.5 * math.sin(a)), None, (5.0, 1.6, 5.0))
                for a in [2 * math.pi * k / 12 + math.pi / 12 for k in range(12)]]
        self.boxes("led_ring_leds", leds, self.m_led, hb, col=self.c_elec, kind="led")
        for nm_, xc in (("led_ring_l", -19.5), ("led_ring_r", 19.5)):     # the two side arcs of the ring
            self.reg(nm_, hl(xc, -78.3, 45.1), None, (8.0, 3.2, 47.0), "head")

        # ---- laser (depth by triangulation): 38 mm left of the camera, parallel to it
        self.ring("laser_bezel", 5.4, 3.1, 2.6, hl(-38.0, -86.0, 45.1), (0, -1, 0), self.m_horn, hb, kind="trim",
                  bevel=0.5)
        self.cyl("laser_lens", 3.1, 1.0, hl(-38.0, -86.6, 45.1), (0, -1, 0), self.m_laser_lens, hb, kind="laser",
                 segs=32)
        self.cyl("laser_module", 3.0, 14.0, hl(-38.0, -79.5, 45.1), (0, -1, 0), self.m_brass, hb, segs=32)
        self.box("laser_clip", (10.0, 8.0, 10.0), hl(-38.0, -76.5, 45.1), self.m_bracket, hb, col=self.c_mech,
                 kind="bracket", bevel=1.0)
        self.reg("laser_module", hl(-38.0, -77.25, 45.1), None, (10.0, 9.5, 10.0), "head")

        # ---- status OLED (0.96in 128x64, STEMMA QT) in the Microduck's dark slot
        self.box("oled_bezel", (23.0, 1.2, 14.6), hl(38.0, -85.3, 45.1), self.m_glass_dark, hb, kind="trim",
                 bevel=0.6)
        scr = L.new_object(self.nm("oled_window"), mesh_screen(self.nm("oled_window"), 19.6, 11.2), self.c_shell,
                           self.m_oled, smooth=False)
        L.set_xform(scr, tuple(hl(38.0, -85.95, 45.1)), mat3=Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0))))
        self.add(scr, hb, "screen")
        self.box("oled_module", (27.0, 6.0, 27.5), hl(38.0, -79.0, 45.1), self.m_pcb_blue, hb, bevel=0.6, zone="head")
        self.dots("oled_dots", [hl(38.0 + dx, -85.2, 33.4) for dx in (-6.0, 0.0, 6.0)], (0, -1, 0), 1.25, 1.0,
                  self.m_hole, hb)
        self.dots("face_mic_dot", [hl(-53.0, -85.2, 28.6)], (0, -1, 0), 1.3, 1.0, self.m_hole, hb)

        # ---- top: speaker grille, 2 mic holes, back vents, side status dots
        yg = -32.0
        slots = []
        for i in range(9):
            x = -16.0 + 4.0 * i
            z = hood_top_z(x, yg)
            n = hood_normal(x, yg)
            slots.append((hl(x, yg, z) - n * 0.9, L.basis_from_axes(y=(0, 1, 0), z=n), (1.8, 13.0, 2.0)))
        self.boxes("top_grille", slots, self.m_hole, hb, col=self.c_shell, kind="trim")
        mic = [(x, -14.5) for x in (-38.0, 38.0)]
        self.dots("mic_holes", [hl(x, y, hood_top_z(x, y)) for x, y in mic], [hood_normal(x, y) for x, y in mic],
                  1.2, 1.0, self.m_hole, hb, col=self.c_shell)
        vy = 56.0
        vents = [(x, vy) for x in range(-15, 16, 3)]
        self.dots("back_vents", [hl(x, y, hood_top_z(x, y)) for x, y in vents], [hood_normal(x, y) for x, y in vents],
                  0.9, 1.0, self.m_hole, hb, col=self.c_shell)
        side = [(-65.5, z) for z in (32.0, 37.0, 42.0)]
        self.dots("side_dots", [hl(hood_side_x(y, z) - 0.1, y, z) for y, z in side], (1, 0, 0), 1.2, 1.0,
                  self.m_hole, hb, col=self.c_shell)

        # ---- bill (orange): upper lip all round, fixed tray at the back, yellow grip pad
        def H(pts):
            return [(x, y + HL0.y) for x, y in pts]
        self.slab("bill_lip", H(bill_outline(-70.3, 46.4, inset=-1.0)), 'xy', HL0.z + 11.9, HL0.z + Z0H + 0.6,
                  self.m_orange, hb, kind="shell", bevel=2.4)
        self.slab("bill_tray", H(bill_outline(-27.0, 46.4, inset=-1.0)), 'xy', HL0.z + 0.0, HL0.z + 12.0, self.m_orange, hb,
                  kind="shell", bevel=2.4)
        self.slab("pad_upper", H(bill_outline(-69.0, -28.8, inset=1.6)), 'xy', HL0.z + 10.6, HL0.z + 12.0,
                  self.m_yellow, hb, kind="trim", bevel=0.6)

        # ---- head servos: yaw (on the neck plate), roll (behind it), jaw (left side)
        self.servo("headyaw_servo", hl(0, 0, 0), (0, 0, -1), (0, 1, 0), "head_yaw", "head_pitch", "STS3032",
                   zone="head", holes=False)
        self.servo("headroll_servo", hl(0, 52.4, HEAD_ROLL[2]), (0, 1, 0), (0, 0, 1), "head_yaw", hb, "STS3032",
                   zone="head")
        for k, sx in enumerate((1, -1)):
            self.box(f"yaw_carrier_{k}", (2.5, 57.0, 30.0), hl(sx * 7.4, 22.5, 21.0), self.m_bracket, "head_yaw",
                     col=self.c_mech, kind="bracket", bevel=0.8)
        self.box("head_frame", (30.0, 3.0, 30.0), hl(0, 56.0, 26.0), self.m_bracket, hb, col=self.c_mech,
                 kind="bracket", bevel=1.0)
        self.servo("jaw_servo", hl(55.5, JAW_PIVOT[1], JAW_PIVOT[2]), (1, 0, 0), (0, -1, 0), hb, "jaw", "STS3032",
                   zone="head", holes=False)

        # ---- electronics in the head
        sc = (0.0, -32.0)
        self.cyl("speaker_frame", 20.0, 4.0, hl(sc[0], sc[1], 72.0), (0, 0, 1), self.m_dark2, hb, segs=48)
        self.cyl("speaker_cone", 16.5, 0.6, hl(sc[0], sc[1], 74.2), (0, 0, 1), self.m_dark, hb, segs=48)
        self.cyl("speaker_magnet", 11.0, 12.0, hl(sc[0], sc[1], 64.0), (0, 0, 1), self.m_alu, hb, segs=40)
        rim = []
        for k in range(16):
            a = 2 * math.pi * k / 16
            for zz in (70.0, 74.0):
                rim.append(hl(sc[0] + 20 * math.cos(a), sc[1] + 20 * math.sin(a), zz))
            rim.append(hl(sc[0] + 11 * math.cos(a), sc[1] + 11 * math.sin(a), 58.0))
        self.reg("speaker", hl(sc[0], sc[1], 66.0), None, (28.3, 28.3, 16.0), "head", pts=rim)
        self.box("respeaker_pcb", (86.0, 35.0, 1.6), hl(0, -14.5, 49.3), self.m_pcb_blk, hb, bevel=1.0)
        self.box("respeaker_chip", (12.0, 12.0, 1.4), hl(-8.0, -14.5, 50.8), self.m_dark, hb, bevel=0.3)
        self.boxes("respeaker_mics", [(hl(x, -14.5, 50.6), None, (4.0, 3.0, 1.2)) for x in (-38.0, 38.0)],
                   self.m_alu, hb, col=self.c_elec, kind="elec")
        self.box("respeaker_usb", (9.0, 7.5, 3.3), hl(30.0, -29.0, 51.8), self.m_alu, hb, bevel=0.5)
        self.reg("respeaker", hl(0, -14.5, 52.7), None, (86.0, 35.0, 9.4), "head")
        for tag, sx in (("neodriver", -1), ("laser_mosfet", 1)):
            self.box(f"{tag}_pcb", (25.4, 17.8, 1.6), hl(sx * 24.0, 38.0, 43.8), self.m_pcb_blk, hb, bevel=0.8)
            self.box(f"{tag}_term", (10.0, 7.5, 7.0), hl(sx * 24.0, 43.5, 48.1), self.m_term if sx < 0 else self.m_dark,
                     hb, bevel=0.4)
            self.reg(tag, hl(sx * 24.0, 38.0, 47.0), None, (25.4, 17.8, 8.0), "head")

    # =================================================================== JAW
    def build_jaw(self):
        jb = "jaw"

        def H(pts):
            return [(x, y + HL0.y) for x, y in pts]
        self.slab("jaw", H(bill_outline(-70.3, -27.6, inset=-1.0)), 'xy', HL0.z - 0.8, HL0.z + 10.5, self.m_orange, jb,
                  kind="shell", bevel=2.4)
        self.slab("pad_lower", H(bill_outline(-69.0, -28.8, inset=1.6)), 'xy', HL0.z + 9.0, HL0.z + 10.4,
                  self.m_yellow, jb, kind="trim", bevel=0.6)
        py, pz = JAW_PIVOT[1], JAW_PIVOT[2]
        for k, sx in enumerate((1, -1)):
            self.slab(f"jaw_arm_{k}", capsule2d((-21.0 + HL0.y, 8.6 + HL0.z), (py + HL0.y, pz + HL0.z), 8.4), 'yz',
                      sx * 61.8, sx * 64.8, self.m_orange, jb, kind="trim", bevel=1.2)
            self.cyl(f"jaw_hub_{k}", 9.6, 8.1, hl(sx * 61.55, py, pz), (sx, 0, 0), self.m_orange, jb, col=self.c_shell,
                     kind="trim", segs=48, bevel=1.0)
            rr = 5.4
            pts = [hl(sx * 65.65, py, pz)] + [hl(sx * 65.65, py + rr * math.cos(a), pz + rr * math.sin(a))
                                              for a in (0.785, 2.356, 3.927, 5.498)]
            self.dots(f"jaw_hub_dots_{k}", pts, (sx, 0, 0), 1.1, 0.8, self.m_hole, jb)

    # ============================================================ PARENTING
    def parent_all(self):
        arm = self.rig
        bpy.context.view_layer.update()
        for ob, bone in self.parts:
            if ob is None or ob.name not in bpy.data.objects:
                continue
            mw = ob.matrix_world.copy()
            pb = arm.pose.bones[bone]
            ob.parent = arm
            ob.parent_type = 'BONE'
            ob.parent_bone = bone
            pm = arm.matrix_world @ pb.matrix @ Matrix.Translation((0, pb.bone.length, 0))
            ob.matrix_parent_inverse = pm.inverted()
            ob.matrix_basis = mw

    # ================================================================== POSING
    def pose(self, **ang):
        """Joint angles in degrees.  Keys: hip_yaw, hip_roll, hip_pitch, knee, ankle, arm (both
        sides) or <joint>.L / <joint>.R; neck_pitch, head_pitch, head_yaw, head_roll, jaw;
        torso_pitch / torso_roll / torso_yaw (whole-body attitude about the hips)."""
        pbs = self.rig.pose.bones
        for pb in pbs:
            pb.rotation_euler = (0, 0, 0)
            pb.location = (0, 0, 0)
        for key, val in ang.items():
            if key.startswith("torso"):
                continue
            names = [key] if key in pbs else [f"{key}.L", f"{key}.R"]
            for nme in names:
                if nme not in pbs:
                    continue
                a = math.radians(val)
                if self.axes[nme] == 'X':
                    pbs[nme].rotation_euler = (-a if nme.startswith("arm") else a, 0, 0)
                else:
                    s = -1 if nme.endswith(".R") else 1
                    pbs[nme].rotation_euler = (0, s * a, 0)
        pbs["torso"].rotation_euler = (math.radians(ang.get("torso_pitch", 0.0)),
                                       math.radians(ang.get("torso_yaw", 0.0)),
                                       math.radians(ang.get("torso_roll", 0.0)))
        bpy.context.view_layer.update()

    @staticmethod
    def leg_ik(dy=0.0, dz=0.0, torso_pitch=0.0):
        """Sagittal IK for one (backward-knee) leg.  (dy, dz) = how far the ankle moves (mm)
        from its standing spot relative to the hip, in the ground frame (+dz = foot lifted /
        body crouched); torso_pitch = body lean (deg).  Returns hip_pitch, knee, ankle in deg
        with the sole kept flat."""
        H = Vector((0, P["hip_pitch"][1], P["hip_pitch"][2]))
        K = Vector((0, P["knee"][1], P["knee"][2]))
        A = Vector((0, P["ankle"][1], P["ankle"][2]))
        t0, s0 = K - H, A - K
        l1, l2 = t0.length, s0.length
        tgt = (A - H) + Vector((0, dy, dz))
        d = max(min(tgt.length, l1 + l2 - 1e-3), abs(l1 - l2) + 1e-3)
        beta = math.acos(max(-1.0, min(1.0, (d * d - l1 * l1 - l2 * l2) / (2 * l1 * l2))))

        def ang(v):
            return math.atan2(v.z, v.y)

        def rot(v, a):
            return Vector((0, v.y * math.cos(a) - v.z * math.sin(a), v.y * math.sin(a) + v.z * math.cos(a)))
        knee = -beta - (ang(s0) - ang(t0))
        th = ang(tgt) - ang(t0 + rot(s0, knee))
        return dict(hip_pitch=math.degrees(th) - torso_pitch, knee=math.degrees(knee),
                    ankle=-(math.degrees(th) + math.degrees(knee)))

    def _mesh_parts(self, kinds=None):
        for ob, bone in self.parts:
            if ob is None or ob.name not in bpy.data.objects or ob.type != 'MESH':
                continue
            if kinds is not None and ob.get("pip_part") not in kinds:
                continue
            if ob.hide_render:
                continue
            yield ob

    def lowest_z(self):
        import numpy as np
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        cand = []
        for ob in self._mesh_parts():
            ev = ob.evaluated_get(dg)
            mw = ev.matrix_world
            cand.append((min((mw @ Vector(c)).z for c in ev.bound_box), ob))
        cand.sort(key=lambda t: t[0])
        best = 1e9
        for zb, ob in cand:
            if zb > best:
                break
            ev = ob.evaluated_get(dg)
            me = ev.to_mesh()
            n = len(me.vertices)
            if n:
                co = np.empty(n * 3, np.float32)
                me.vertices.foreach_get("co", co)
                co = co.reshape(-1, 3)
                mw = np.array(ev.matrix_world)
                z = co @ mw[2, :3] + mw[2, 3]
                best = min(best, float(z.min()))
            ev.to_mesh_clear()
        return best

    def ground(self, extra=0.0, xy=None, rot_z=None):
        """Drop the robot so its lowest point touches z = 0 (+extra mm)."""
        if rot_z is not None:
            self.rig.rotation_euler = (0, 0, math.radians(rot_z))
        if xy is not None:
            self.rig.location.x, self.rig.location.y = xy[0] * MM, xy[1] * MM
        bpy.context.view_layer.update()
        self.rig.location.z += -self.lowest_z() + extra * MM
        bpy.context.view_layer.update()

    # ================================================================ CHECKS
    def packaging_report(self):
        out = []
        bx = self.obbs
        for i in range(len(bx)):
            for j in range(i + 1, len(bx)):
                d = obb_overlap(bx[i], bx[j])
                if d > 0.4:
                    out.append(f"OVERLAP {bx[i]['name']} <-> {bx[j]['name']}  depth {d:.1f} mm")
        for o in bx:
            if not o["zone"]:
                continue
            fn = chest_pen if o["zone"] == "chest" else head_pen
            pts = o["pts"] or obb_corners(o)
            worst = max(fn(Vector(p)) for p in pts)
            if worst > 0.4:
                out.append(f"OUTSIDE {o['name']} pokes {worst:.1f} mm through the {o['zone']} shell")
        return out

    def stats(self):
        """overall width, depth, height (mm) of the robot in its current pose"""
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        lo = Vector((1e9,) * 3)
        hi = Vector((-1e9,) * 3)
        for ob in self._mesh_parts(("shell", "sole", "trim", "eye", "servo", "horn", "bracket")):
            ev = ob.evaluated_get(dg)
            for c in ev.bound_box:
                w = ev.matrix_world @ Vector(c)
                lo = Vector(map(min, lo, w))
                hi = Vector(map(max, hi, w))
        return (hi - lo) / MM

    def mass_report(self):
        return MASS_BUDGET

    # ================================================================ LIGHTS
    def set_lights(self, mood=None, eye=None, glow=None, oled=None, laser=None, ring_leds=None):
        """Eye-ring colour/glow, OLED screen ("status", "happy", "listen", "scan", "sleep",
        "love", "off") and the laser.  mood = one of MOODS sets all three at once.
        laser=True fires the beam along the camera axis (call after pose() and ground());
        the "scan" screen then shows the distance the laser measured.  Returns that
        distance in mm (None if the laser is off or hits nothing within range)."""
        dist = None
        if mood is not None and laser is None:
            laser = mood == "scanning"
        if laser is not None:
            dist = self.laser(laser)
        if mood is not None:
            e, g, o = MOODS[mood]
            eye = eye or e
            glow = g if glow is None else glow
            oled = oled or o
        if oled == "scan" and dist is not None:
            oled = f"scan:{dist / 10.0:.0f}cm"
        if eye is not None or glow is not None:
            col = srgb(eye) if isinstance(eye, str) else (eye or self.state.get("eye", srgb(self.pal["eye"])))
            g = self.state.get("glow", 0.0) if glow is None else glow
            self.state["eye"], self.state["glow"] = col, g
            b = L._bsdf(self.m_eye)
            base = srgb(self.pal["eye"])
            k = max(0.0, min(1.0, g / 2.0))
            mix = tuple(base[i] * (1 - 0.75 * k) + (0.92 * col[i] + 0.04) * 0.75 * k for i in range(3))
            L._set(b, "Base Color", mix + (1.0,))
            L._set(b, "Emission Color", tuple(col) + (1.0,))
            L._set(b, "Emission Strength", g)
            lb = L._bsdf(self.m_led)
            L._set(lb, "Emission Color", tuple(col) + (1.0,))
            L._set(lb, "Emission Strength", (ring_leds if ring_leds is not None else 4.0 * k))
        if oled is not None:
            img = make_image(self.nm(f"oled_{oled}"), oled_array(oled))
            for nd in self.m_oled.node_tree.nodes:
                if nd.type == 'TEX_IMAGE':
                    nd.image = img
            L._set(L._bsdf(self.m_oled), "Emission Strength", 0.0 if oled == "off" else 2.5)
        return dist

    def laser(self, on=True, max_len=900.0):
        """Fire the laser along the camera axis: thin beam + bright dot where it lands.
        Returns the distance (mm) from the laser to the dot (None when off or no hit)."""
        for o in self.fx:
            if o.name in bpy.data.objects:
                bpy.data.objects.remove(o, do_unlink=True)
        self.fx = []
        L._set(L._bsdf(self.m_laser_lens), "Emission Strength", 40.0 if on else 0.0)
        if not on:
            return None
        bpy.context.view_layer.update()
        lens = self.obj("laser_lens")
        mw = lens.matrix_world
        d = (mw.to_3x3() @ Vector((0, 0, 1))).normalized()
        o = mw.translation + d * 0.0006
        dg = bpy.context.evaluated_depsgraph_get()
        hit, loc, nrm, _, hob, _ = bpy.context.scene.ray_cast(dg, o, d, distance=max_len * MM)
        if not hit and d.z < -1e-4:
            loc = o + d * (-o.z / d.z)
            nrm = Vector((0, 0, 1))
            hit = (loc - o).length <= max_len * MM
        if not hit:
            loc = o + d * max_len * MM
        length = (loc - o).length / MM
        beam = L.new_object(self.nm("laser_beam"), L.mesh_cylinder(self.nm("laser_beam"), 0.35, length, 12),
                            self.root, self.m_beam)
        L.set_xform(beam, tuple(((o + loc) / 2) / MM), mat3=L.z_to(d))
        beam["pip_part"] = "fx"
        self.fx.append(beam)
        if hit:
            dot = L.new_object(self.nm("laser_dot"), L.mesh_cylinder(self.nm("laser_dot"), 2.0, 0.3, 24),
                               self.root, self.m_laser_dot)
            L.set_xform(dot, tuple(loc / MM + Vector(nrm) * 0.25), mat3=L.z_to(nrm))
            dot["pip_part"] = "fx"
            self.fx.append(dot)
            return length + 0.6
        return None

    # ================================================================== BUILD
    def build(self):
        self.make_materials()
        self.make_rig()
        self.build_legs()
        self.build_chest()
        self.build_arms()
        self.build_neck()
        self.build_head()
        self.build_jaw()
        self.parent_all()
        self.set_lights(mood="neutral")
        self.pose()
        self.ground()
        return self


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    try:
        import addon_utils
        addon_utils.enable("cycles", default_set=True)
    except Exception:
        pass
    sc = bpy.context.scene
    sc.unit_settings.system = 'METRIC'
    sc.unit_settings.length_unit = 'MILLIMETERS'
    sc.unit_settings.scale_length = 1.0


def main():
    argv = sys.argv
    argv = argv[argv.index("--") + 1:] if "--" in argv else argv[1:]
    save = argv[argv.index("--save") + 1] if "--save" in argv else None
    palette = argv[argv.index("--palette") + 1] if "--palette" in argv else "classic"
    clear_scene()
    r = Robot("PIP", palette).build()
    rep = r.packaging_report()
    print("PACKAGING CHECK:", "OK" if not rep else f"{len(rep)} issue(s)")
    for line in rep:
        print("  ", line)
    w, d, h = r.stats()
    print(f"SIZE (standing): width {w:.0f} mm, depth {d:.0f} mm, height {h:.0f} mm")
    print(f"MASS (budget): {sum(MASS_BUDGET.values()):.0f} g")
    if save:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(save), compress=True)
        print("saved", save)
    return r


if __name__ == "__main__":
    main()
