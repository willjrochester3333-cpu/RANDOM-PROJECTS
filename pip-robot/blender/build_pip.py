"""
build_pip.py  -  PIP Mini, a small two-legged companion robot (procedural Blender model)

Style: a fan design inspired by Pollen Robotics' open-source Microduck (PIP is not
affiliated with Pollen Robotics; keep builds non-commercial and do not use Pollen
Robotics' branding).  PIP Mini is the budget PIP: sixteen 9 g hobby servos (SG90 size) on one
PCA9685 board, a Raspberry Pi 5 standing upright in a tall chest, a small OV5647 camera
and a laser in the face, and a 2S LiPo in the backpack.  Its legs are the Microduck legs
at 0.84x and its head is the Microduck head at 0.92x; the chest is new, sized round the
Pi 5.  Compared with the Microduck it has a taller chest and two small 1-DOF arms.

Run inside Blender:   blender --background --python build_pip.py -- --save pip.blend
or with the `bpy` pip module:   python build_pip.py --save pip.blend [--palette classic]
                                [--masses ../sim/pip_masses.json]

Frame: the robot faces -Y, +X is the robot's LEFT, Z is up.  Blender works in metres,
but every number in this file is in millimetres.  The rest pose is "standing".

Rig "<name>_Rig": one bone per servo (16).  Every joint bone can only turn about its
real servo axis.  Robot.pose(...) takes degrees.  Signs:
    hip_pitch / knee / ankle / neck_pitch / head_pitch / jaw : + = rotation about +X
        (thigh swings back, neck & head nod forward, jaw opens)
    arm      : + = raise forward          hip_roll : + = leg out (mirrored)
    hip_yaw  : + = toe in (mirrored)      head_yaw : + = look to PIP's left
Robot.leg_ik() gives hip/knee/ankle angles for a foot target with the foot kept flat.

Collections: <name>_Shell (printed covers), <name>_Mechanical (servos, horns, brackets),
<name>_Electronics and <name>_Rig.  Robot.packaging_report() checks, in the rest pose,
that no two internal parts overlap (oriented-box SAT test) and that nothing pokes
through the chest or head shell.  Robot.mass_items() lists every part's mass and position
(printed parts from their mesh area and volume); --masses writes that list for the
physics check in sim/.
"""
import os
import sys
import math
import json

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
SH = 0.924         # head = Microduck head x 0.924
SL = 0.84          # legs = Microduck legs x 0.84
WALL = 1.6         # printed wall thickness (4 lines of a 0.4 mm nozzle)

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

# 9 g micro servo, SG90 size (TowerPro SG90; an MG90S has the same body): body L x W x H,
# output shaft 5.9 mm from one end, horn seat 6.5 mm above the body (gear turret + spline),
# mounting tabs 32.2 mm tip to tip, 4.7 mm below the top
SG90 = dict(L=22.8, W=12.2, H=22.7, sfe=5.9, top=6.5, turret_r=5.9, turret_h=4.0, tab_L=32.2,
            tab_t=2.5, tab_z=4.7, horn_t=1.8)
SERVOS = {
    # model: (L, W, H, shaft distance from one end, mass g, stall torque kg.cm at 4.8 V)
    "SG90": (22.8, 12.2, 22.7, 5.9, 9.0, 1.8),       # plastic gears - the servos you have
    "MG90S": (22.8, 12.2, 22.7, 5.9, 13.4, 2.2),     # metal gears - the drop-in upgrade
}

# Joint positions in the standing (rest) pose, left side (mirror x for the right)
FOOT_Y = 6.0                         # sole centre: under the centre of mass (see mass_items)
P = dict(
    hip_yaw=(25.0, -5.9, 94.3),      # yaw horn plane (shaft down)
    hip_roll=(25.0, -19.9, 83.8),    # roll horn face (axis along y)
    hip_pitch=(33.3, -4.4, 82.3),    # pitch horn face (axis along x)
    knee=(33.3, 14.3, 52.5),
    ankle=(25.0, -1.1, 18.9),
    foot=(39.2, FOOT_Y),             # sole centre (x, y)
    neck_pitch=(0.0, -30.5, 192.5),
    head_pitch=(0.0, -15.7, 233.3),
    shoulder=(35.3, 4.8, 186.5),     # arm servo horn seat, just outside the chest wall
)
HL0 = Vector((0.0, -15.7, 248.7))    # head-local origin = head-yaw axis on the yaw plane
U_NECK = (Vector(P["head_pitch"]) - Vector(P["neck_pitch"])).normalized()   # neck leans back 20 deg
JAW_PIVOT = (0.0, 0.0, 18.3)         # head-local (y, z used)
FACE_BACK = -54.1                    # head-local y of the back of the face plate
FACE_FRONT = -56.1                   # ... and of its front
EYE_Z = 29.8                         # head-local z of the camera axis

CHEST = dict(c=(0.0, 9.0, 149.5), size=(70.0, 72.0, 104.0), r=7.0)       # z 97.5 .. 201.5
NOSE = dict(c=(0.0, -33.5, 191.0), size=(46.0, 17.0, 21.0), r=5.0)       # wraps the neck base
PACK = dict(c=(0.0, 52.5, 140.0), size=(46.0, 16.0, 118.0), r=5.0)       # battery backpack

# Mass budget (grams), from Robot.mass_items(): catalogue weights + printed parts from the
# model (PLA, 4 walls + 15 % infill; hollow shells 1.6 mm).  Rounded; run build_pip.py to
# print the current figures.
MASS_BUDGET = {
    "9 g servos x16 (yours)": 16 * 10.0,
    "Raspberry Pi 5 + cooler (yours)": 60.0,
    "OV5647 camera + cable": 6.0,
    "USB sound card + extension cable": 16.0,
    "Speaker + microphone (yours)": 22.0,
    "2S 1000 mAh LiPo": 63.0,
    "LiPo alarm, XT60 pigtail": 14.0,
    "2 x UBEC 3 A": 20.0,
    "PCA9685 servo driver": 9.0,
    "IMU, ultrasonic, laser + MOSFET, LEDs": 23.0,
    "WAGO x4, jumper wires": 30.0,
    "Printed head (hood, face, bill, jaw)": 40.0,
    "Printed chest + nose + backpack + tray": 75.0,
    "Printed legs (brackets, thigh pods, feet)": 48.0,
    "Printed arms": 10.0,
    "Printed neck brackets": 6.0,
    "Screws": 10.0,
}


def srgb(h):
    """'#RRGGBB' -> linear RGB tuple"""
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c)


PALETTES = {
    # shell = chest/limb covers, hood = head, face = face plate, bracket = printed brackets,
    # door = battery backpack.
    # Bill, feet, mittens and the eye ring stay orange / yellow in every palette.
    "classic":  dict(shell="#E8E8E4", hood="#ECECE8", face="#CCC6B6", bracket="#CCC6B6", door="#8D939B"),
    "cream":    dict(shell="#F0E3C8", hood="#F3E8D0", face="#DCCBAA", bracket="#D6C4A0", door="#A3927A"),
    "graphite": dict(shell="#4F545C", hood="#575C64", face="#B4AEA2", bracket="#8E949C", door="#33373D"),
    "lavender": dict(shell="#D9CFF2", hood="#DED5F4", face="#F1ECFB", bracket="#B7ACDB", door="#8F86AD"),
    "sky":      dict(shell="#CCE4F6", hood="#D2E8F8", face="#EEF6FC", bracket="#A8CBE6", door="#7F9DB6"),
}
COMMON = dict(orange="#F78701", yellow="#FAB601", eye="#FFC10E", servo="#2D5DB8",
              dark="#43484D", dark2="#596066", horn="#F1F0EA")

MOODS = {
    # eye-ring colour, glow strength (needs RGB LEDs; single-colour LEDs show the glow only)
    "neutral":   ("#FFC10E", 0.0),
    "happy":     ("#FF9A00", 2.0),
    "curious":   ("#1FC8F0", 2.2),
    "listening": ("#2F6BFF", 2.6),
    "scanning":  ("#FF2A1F", 2.0),
    "sleepy":    ("#7048F0", 1.2),
    "love":      ("#FF3D8B", 2.4),
}

PLA = 1.24e-3      # g / mm^3
TPU = 1.21e-3
# printed parts: object base-name prefix -> how it is printed ("hollow" = a 1.6 mm shell,
# "solid" = 4 walls + 15 % infill, "tpu" = TPU, 4 walls + 25 % infill)
PRINTED = {
    "chest": "hollow", "nose": "hollow", "battery_door": "hollow", "arm_pod": "hollow",
    "hood": "solid", "face_plate": "solid", "bill_lip": "solid", "bill_tray": "solid", "jaw_arm": "solid",
    "jaw_hub": "solid", "jaw": "solid", "eye_ring": "solid", "led_holder": "solid", "mitten": "solid",
    "thigh_pod": "solid", "foot_base": "solid", "foot_wall": "solid", "roll_bracket": "solid",
    "yaw_bracket": "solid", "shin_plate": "solid", "shin_cap": "solid", "pelvis_plate": "solid",
    "neck_base_bracket": "solid", "neck_link": "solid", "neck_top": "solid",
    "laser_clip": "solid", "pad_upper": "tpu", "pad_lower": "tpu", "mitten_pad": "tpu", "sole": "tpu",
}
# bought / your parts: object base name -> grams (servo bodies are added separately)
PART_MASS = {
    "pi5_board": 46.0, "pi5_cooler": 14.0, "cam_board": 4.0, "cam_ffc_run": 2.0, "soundcard_pcb": 6.0,
    "usb_ext_socket": 10.0, "speaker_magnet": 20.0, "mic_capsule": 2.0, "laser_module": 3.0,
    "eye_leds": 1.0, "battery": 63.0, "lipo_alarm": 8.0, "xt60": 6.0, "ubec_A": 10.0, "ubec_B": 10.0,
    "wago_0": 3.3, "wago_1": 3.3, "wago_2": 3.3, "wago_3": 3.3, "pca9685_pcb": 9.0, "imu": 3.0, "us_board": 9.0, "mosfet_pcb": 8.0,
    "usb_plug_ra": 3.0, "wiring_chest": 16.0, "wiring_neck": 4.0, "wiring_head": 4.0,
}
SCREWS_G = 10.0
SERVO_G = 10.0      # SG90 9 g + horn and screws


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
    return (y1 + 10.0) * SH


def hl_to_y1(y):
    return y / SH - 10.0


def z1_to_hl(z1):
    return (z1 - 213.4) * SH


Z0H = z1_to_hl(HOOD_Z0)          # 11.6: hood / bill seam, head-local


def hl(x, y, z):
    return Vector((x + HL0.x, y + HL0.y, z + HL0.z))


def hood_section(y1):
    """half-width and height (above Z0H) of the hood arch at Microduck y1, head-local mm"""
    return interp(HOOD_W, y1) * SH, z1_to_hl(interp(HOOD_TOP, y1)) - Z0H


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
        w = (max(interp(BILL_W, y), interp(HOOD_W, y)) if y > -68.0 else interp(BILL_W, y)) * SH - inset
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


def horn2d(half=14.5, r_hub=3.8, r_tip=2.0, n=8):
    """outline of the double-arm servo horn (along local x), tapering from the hub to the tips"""
    pts = []
    for k in range(n + 1):                     # top edge, left to right
        a = -half + 2 * half * k / n
        pts.append((a, r_hub - (r_hub - r_tip) * abs(a) / half))
    for k in range(1, n):                      # right tip
        t = math.pi / 2 - math.pi * k / n
        pts.append((half + r_tip * math.cos(t), r_tip * math.sin(t)))
    for k in range(n + 1):                     # bottom edge, right to left
        a = half - 2 * half * k / n
        pts.append((a, -(r_hub - (r_hub - r_tip) * abs(a) / half)))
    for k in range(1, n):                      # left tip
        t = -math.pi / 2 - math.pi * k / n
        pts.append((-half + r_tip * math.cos(t), r_tip * math.sin(t)))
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
        W = w * SH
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
    """flat rectangle in local XY with a UV map (for an image)"""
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


# ------------------------------------------------- LiPo alarm display art
def alarm_array(text="7.9", w=64, h=24, scale=6, color=(255, 52, 40)):
    """the LiPo alarm's red 7-segment display as an RGBA float array, rows bottom-up"""
    import numpy as np
    from PIL import Image, ImageDraw
    seg = {"0": "abcdef", "1": "bc", "2": "abdeg", "3": "abcdg", "4": "bcfg", "5": "acdfg", "6": "acdefg",
           "7": "abc", "8": "abcdefg", "9": "abcdfg"}
    im = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(im)
    x = 6
    for ch in text:
        if ch == ".":
            d.rectangle([x - 4, h - 6, x - 2, h - 4], fill=255)
            continue
        on = seg.get(ch, "")
        a, b, t = 10, 7, 2                     # segment length, half height, thickness
        top, mid, bot = 3, 3 + b + 1, 3 + 2 * b + 2
        boxes = dict(a=(x + 2, top, x + a, top + t), g=(x + 2, mid, x + a, mid + t), d=(x + 2, bot, x + a, bot + t),
                     f=(x, top + 2, x + t, mid), b=(x + a, top + 2, x + a + t, mid),
                     e=(x, mid + 2, x + t, bot), c=(x + a, mid + 2, x + a + t, bot))
        for s in on:
            d.rectangle(boxes[s], fill=255)
        x += 18
    im = im.resize((w * scale, h * scale), Image.NEAREST)
    a = np.asarray(im, dtype=np.float32)[::-1] / 255.0
    rgba = np.zeros((h * scale, w * scale, 4), np.float32)
    for k in range(3):
        rgba[..., k] = 0.02 + a * (color[k] / 255.0)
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


def pack_pen(p):
    """how far p pokes out of the backpack cavity"""
    pi = [s - 2 * WALL for s in PACK["size"]]
    return sd_round_box(p, PACK["c"], pi, PACK["r"] - WALL)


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
    return max(pen, abs(x) - (interp(BILL_W, y1) * SH - WALL), 1.0 - z)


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
        self.servos = []           # (name, body object)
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

    def oslab(self, name, pts2d, center, u, v, t, mat, bone, col=None, kind="horn", bevel=0.4, samples=1):
        """slab from a 2D outline drawn round `center` in the plane of unit vectors u, v
        (outline point (a, b) -> center + a u + b v), thickness t along u x v"""
        bev = min(bevel, t * 0.49)
        pts = densify(clean_outline(offset_outline(densify(clean_outline(pts2d), 1.5), bev), 0.5), 1.5)
        ob = L.slab_from_outline(self.nm(name), pts, t, bev, col or self.c_mech, mat, smooth_samples=samples)
        u, v = Vector(u).normalized(), Vector(v).normalized()
        L.set_xform(ob, tuple(center), mat3=Matrix((u, v, u.cross(v))).transposed())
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

    def tube(self, name, pts, r, mat, bone):
        return self.add(L.tube_along(self.nm(name), pts, r, self.c_elec, mat), bone, "elec")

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
        self.m_servo = self.M("servo", p["servo"], rough=0.32, coat=0.35, coat_rough=0.12)
        self.m_servo_lab = self.M("servo_label", "#DCDFE4", rough=0.45)
        self.m_dark = self.M("dark", p["dark"], rough=0.42, coat=0.1)
        self.m_dark2 = self.M("dark2", p["dark2"], rough=0.42, coat=0.1)
        self.m_horn = self.M("horn", p["horn"], rough=0.45, coat=0.1)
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
        self.m_red = self.M("wire_red", "#D3242B", rough=0.45)
        self.m_black = self.M("wire_black", "#101112", rough=0.45)
        self.m_ffc = self.M("ffc", "#C98A2B", rough=0.4, coat=0.3)
        self.m_wago = self.M("wago_lever", "#F07D1A", rough=0.4)
        self.m_wago_body = self.M("wago_body", "#E6E6E0", rough=0.3, transmission=0.4)
        self.m_white = self.M("white_plastic", "#F4F2EC", rough=0.45)
        self.m_xt60 = self.M("xt60", "#F2C21B", rough=0.4)
        self.m_term = self.M("terminal", "#2E8B3C", rough=0.45)
        self.m_mesh = L.mat_mesh_grille(self.nm("mesh"), base=srgb("#C9CDD2"), scale=1400.0)
        led = srgb("#FFF4D6")
        self.m_led = L.mat_principled(self.nm("led"), led, rough=0.3, emission=led, estrength=0.0)
        self.m_spare = L.mat_principled(self.nm("spare_bay"), srgb("#38D27A"), rough=0.5, alpha=0.35,
                                        emission=srgb("#38D27A"), estrength=0.4)
        self.m_alarm = L.mat_image_emission(self.nm("alarm_display"), make_image(self.nm("alarm_img"), alarm_array()),
                                            strength=3.0)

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

        bone("torso", (0, 0, P["hip_yaw"][2]), (0, 0, 1), 40, axis='ALL', roll_to=(0, -1, 0))
        for side, sx in (("L", 1), ("R", -1)):
            yx, yy, yz = P["hip_yaw"]
            bone(f"hip_yaw.{side}", (sx * yx, yy, yz), (0, 0, -1), 9, "torso", 'Y')
            rx, ry, rz = P["hip_roll"]
            bone(f"hip_roll.{side}", (sx * rx, ry, rz), (0, -1, 0), 9, f"hip_yaw.{side}", 'Y')
            hip = Vector(P["hip_pitch"])
            knee = Vector(P["knee"])
            ank = Vector((P["hip_pitch"][0], P["ankle"][1], P["ankle"][2]))
            m = Vector((sx, 1, 1))
            bone(f"hip_pitch.{side}", hip * m, knee - hip, (knee - hip).length, f"hip_roll.{side}", 'X')
            bone(f"knee.{side}", knee * m, ank - knee, (ank - knee).length, f"hip_pitch.{side}", 'X')
            bone(f"ankle.{side}", ank * m, (0, -1, 0), 20, f"knee.{side}", 'X')
            sh = Vector(P["shoulder"])
            bone(f"arm.{side}", sh * m, (0, 0, -1), 25, "torso", 'X')
        bone("neck_pitch", P["neck_pitch"], U_NECK, 44.0, "torso", 'X')
        bone("head_pitch", P["head_pitch"], (0, 0, 1), HL0.z - P["head_pitch"][2], "neck_pitch", 'X')
        bone("head_yaw", tuple(HL0), (0, 0, 1), 14, "head_pitch", 'Y')
        jp = hl(*JAW_PIVOT)
        bone("jaw", tuple(jp), (0, -84.4, -22.4), 26, "head_yaw", 'X')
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
    def servo(self, name, shaft_pt, axis, length_dir, bone, horn_bone, zone=None, horn="arm", horn_r=6.0,
              horn_dir=None):
        """SG90-size 9 g servo.  shaft_pt = where the horn sits on the output spline (mm, rest
        pose); axis = the way the horn faces; length_dir = the way the body runs from the
        shaft.  The body moves with `bone`, the spline and horn with `horn_bone`.
        horn = 'arm' (the double-arm horn from the servo's bag, along horn_dir or the
        body), 'disc' (a round horn of radius horn_r) or None."""
        g = SG90
        ax = Vector(axis).normalized()
        ld = Vector(length_dir)
        ld = (ld - ax * ld.dot(ax)).normalized()
        wd = ax.cross(ld)
        sp = Vector(shaft_pt)
        top = sp - ax * g["top"]                                  # body top face, on the shaft axis
        mid = ld * (g["L"] / 2 - g["sfe"])
        c = top - ax * (g["H"] / 2) + mid
        m3 = Matrix((ld, wd, ax)).transposed()
        body = self.box(name, (g["L"], g["W"], g["H"]), c, self.m_servo, bone, col=self.c_mech, kind="servo",
                        bevel=0.7, m3=m3, zone=zone)
        self.servos.append((name, body))
        self.box(name + "_label", (g["L"] * 0.64, g["W"] + 0.25, g["H"] * 0.40), c - ax * (g["H"] * 0.08),
                 self.m_servo_lab, bone, col=self.c_mech, kind="servo", bevel=0.2, m3=m3)
        self.box(name + "_tabs", (g["tab_L"], g["W"], g["tab_t"]), top - ax * (g["tab_z"] + g["tab_t"] / 2) + mid,
                 self.m_servo, bone, col=self.c_mech, kind="servo", bevel=0.4, m3=m3)
        self.cyl(name + "_turret", g["turret_r"], g["turret_h"], top + ax * (g["turret_h"] / 2), ax, self.m_servo,
                 bone, col=self.c_mech, kind="servo", segs=40)
        self.cyl(name + "_hump", 3.0, 2.4, top + ax * 1.2 + ld * 6.6, ax, self.m_servo, bone, col=self.c_mech,
                 kind="servo", segs=24)
        spl = g["top"] - g["turret_h"]
        self.cyl(name + "_spline", 2.4, spl, sp - ax * (spl / 2), ax, self.m_horn, horn_bone, col=self.c_mech,
                 kind="servo", segs=24)
        t = g["horn_t"]
        if horn == "arm":
            hd = Vector(horn_dir) if horn_dir is not None else ld
            hd = (hd - ax * hd.dot(ax)).normalized()
            self.oslab(name + "_horn", horn2d(), sp + ax * (t / 2), hd, ax.cross(hd), t, self.m_horn, horn_bone)
            holes = [sp + ax * (t + 0.02)] + [sp + ax * (t + 0.02) + hd * (s * a) for s in (-1, 1)
                                               for a in (6.0, 9.0, 12.0)]
            self.dots(name + "_hornholes", holes, ax, 0.5, 0.3, self.m_hole, horn_bone, segs=10)
        elif horn == "disc":
            self.cyl(name + "_horn", horn_r, t, sp + ax * (t / 2), ax, self.m_horn, horn_bone, col=self.c_mech,
                     kind="horn", segs=40, bevel=0.3)
            self.dots(name + "_hornholes", [sp + ax * (t + 0.02)], ax, 0.9, 0.3, self.m_hole, horn_bone, segs=12)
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

            # hip yaw: servo in the chest floor, shaft down; bearing ring under the chest
            yx, yy, yz = P["hip_yaw"]
            self.servo(f"hipyaw_servo_{side}", V(yx, yy, yz), (0, 0, -1), (0, 1, 0), "torso", b_yaw, zone="chest",
                       horn="disc", horn_r=6.0)
            self.ring(f"yaw_bearing_{side}", 9.6, 7.0, 1.6, V(yx, yy, yz - 0.9), (0, 0, 1), self.m_horn, b_yaw,
                      kind="horn")
            self.box(f"yaw_bracket_{side}", (17.0, 24.0, 2.0), V(yx, -8.2, yz - 2.9), self.m_bracket, b_yaw,
                     col=self.c_mech, kind="bracket", bevel=0.8)
            # hip roll: hangs under the yaw bracket, horn facing forward
            rx, ry, rz = P["hip_roll"]
            self.servo(f"hiproll_servo_{side}", V(rx, ry, rz), (0, -1, 0), (0, 0, -1), b_yaw, b_roll, horn="disc",
                       horn_r=6.0)
            # roll bracket (cream): roll horn -> outward -> hip pitch horn
            self.box(f"roll_bracket_front_{side}", (15.0, 2.4, 14.0), V(24.6, ry - 3.0, rz), self.m_bracket, b_roll,
                     col=self.c_mech, kind="bracket", bevel=1.0)
            self.cyl(f"roll_cap_{side}", 5.6, 0.8, V(rx, ry - 4.6, rz), (0, -1, 0), self.m_horn, b_roll, col=self.c_mech,
                     kind="horn", segs=40, bevel=0.2)
            rr = 3.2
            self.dots(f"roll_cap_dots_{side}", [V(rx, ry - 5.05, rz)] + [V(rx + rr * math.cos(a), ry - 5.05,
                                                                         rz + rr * math.sin(a))
                                                                       for a in (0.785, 2.356, 3.927, 5.498)],
                      (0, -1, 0), 0.75, 0.3, self.m_hole, b_roll)
            hp = Vector(P["hip_pitch"])
            self.slab(f"roll_bracket_side_{side}", capsule2d((ry - 3.2, rz - 0.4), (hp.y, hp.z), 6.9), 'yz',
                      X(29.1), X(31.5), self.m_bracket, b_roll, col=self.c_mech, kind="bracket", bevel=0.8)
            # hip pitch + knee servos live in the thigh
            kn = Vector(P["knee"])
            self.servo(f"hippitch_servo_{side}", V(*hp), (-sx, 0, 0), (0, 0.955, -0.297), b_pitch, b_roll,
                       horn="disc", horn_r=6.0)
            self.servo(f"knee_servo_{side}", V(*kn), (-sx, 0, 0), (0, 0.723, 0.691), b_pitch, b_knee,
                       horn="disc", horn_r=6.0)
            pod = [(y * SL, z * SL) for (y, z) in THIGH]
            self.slab(f"thigh_pod_{side}", pod, 'yz', X(62.9), X(67.9), self.m_shell, b_pitch, kind="shell",
                      bevel=2.4, samples=4)
            self.dots(f"thigh_dots_{side}", [V(68.0, hp.y, hp.z), V(68.0, kn.y, kn.z)], (sx, 0, 0), 1.6, 0.6,
                      self.m_hole, b_pitch)
            # shin: cream plate from the knee horn to the top of the ankle servo, which runs
            # along the shin outboard of the plate
            ank = Vector(P["ankle"])
            ld = (Vector((0, kn.y, kn.z)) - Vector((0, ank.y, ank.z))).normalized()
            self.servo(f"ankle_servo_{side}", V(*ank), (-sx, 0, 0), ld, b_knee, b_ank, horn="disc", horn_r=6.0)
            wd = Vector((-sx, 0, 0)).cross(ld)
            top = Vector((0, ank.y, ank.z)) + ld * 18.4
            self.slab(f"shin_plate_{side}", capsule2d((kn.y, kn.z), (top.y, top.z), 6.6), 'yz', X(29.1), X(31.5),
                      self.m_bracket, b_knee, col=self.c_mech, kind="bracket", bevel=0.8)
            capc = V(42.9, ank.y, ank.z) + ld * 18.6
            self.box(f"shin_cap_{side}", (14.6, 2.0, 25.0), capc, self.m_bracket, b_knee, col=self.c_mech,
                     kind="bracket", bevel=0.7, m3=frame3(wd, ld))
            # foot: yellow TPU sole, orange tray with the two ankle gussets
            fx, fy = X(P["foot"][0]), P["foot"][1]
            self.slab(f"sole_{side}", rrect2d(fx, fy, 20.8, 24.0, 6.0), 'xy', 0.0, 6.9, self.m_yellow, b_ank,
                      kind="sole", bevel=2.4)
            self.slab(f"foot_base_{side}", rrect2d(fx, fy, 20.2, 23.4, 6.0), 'xy', 5.4, 9.0, self.m_orange, b_ank,
                      kind="trim", bevel=1.2)
            yf, yb, ya = fy - 24.0 + 3.0, fy + 24.0 - 3.0, ank.y
            g = [(dy * SL, z * SL) for dy, z in GUSSET]
            wall = [(yb - 2.4, 5.4), (yf + 2.4, 5.4), (yf, 7.8), (yf, 11.1), (yf + 2.4, 13.5), (ya - 14.4, 13.5),
                    (ya + g[7][0], g[7][1]), (ya + g[6][0], g[6][1]), (ya + g[5][0], g[5][1]), (ya, g[4][1]),
                    (ya + g[3][0], g[3][1]), (ya + g[2][0], g[2][1]), (ya + g[2][0] + 0.6, 13.5),
                    (yb - 2.4, 13.5), (yb, 11.1), (yb, 7.8)]
            self.slab(f"foot_wall_in_{side}", wall, 'yz', X(20.0), X(23.2), self.m_orange, b_ank, kind="trim",
                      bevel=1.2)
            self.slab(f"foot_wall_out_{side}", wall, 'yz', X(55.2), X(58.6), self.m_orange, b_ank, kind="trim",
                      bevel=1.2)
            r7 = 4.2
            self.dots(f"ankle_dots_{side}", [V(58.7, ya, ank.z + r7), V(58.7, ya - r7, ank.z), V(58.7, ya + r7, ank.z),
                                             V(58.7, ya, ank.z - r7)], (sx, 0, 0), 1.1, 0.6, self.m_hole, b_ank)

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
        self.box("pelvis_plate", (28.0, 2.0, 20.0), (0, -23.4, 82.0), self.m_bracket, t, col=self.c_mech,
                 kind="bracket", bevel=0.8)
        # top vents over the Pi, side screws
        self.boxes("chest_vents", [((x, 32.0, 201.55), None, (2.0, 15.0, 1.2)) for x in range(-15, 16, 5)],
                   self.m_hole, t, kind="trim")
        sd = []
        for sx in (1, -1):
            sd += [(sx * 35.05, y, z) for y, z in ((-17.0, 107.0), (37.0, 107.0), (-17.0, 192.0), (37.0, 192.0))]
        self.dots("chest_screws", sd, [(1 if p[0] > 0 else -1, 0, 0) for p in sd], 1.4, 0.6, self.m_hole, t)

        # ---- ultrasonic distance sensor (HC-SR04P, 3.3 V): cans poke out of the chest front,
        #      its pins point down with the jumper plugs on them
        uz = 150.0
        self.box("us_board", (45.0, 1.6, 20.0), (0, -19.2, uz), self.m_pcb_blue, t, bevel=0.4)
        self.box("us_ic", (18.0, 2.2, 9.0), (0, -17.3, uz - 2.0), self.m_dark, t, bevel=0.3)
        self.box("us_header", (11.0, 2.5, 6.0), (0, -17.1, uz - 12.0), self.m_dark, t, bevel=0.3)
        self.boxes("us_jumpers", [((-3.81 + 2.54 * i, -17.1, uz - 22.0), None, (2.4, 2.4, 14.0)) for i in range(4)],
                   self.m_black, t, col=self.c_elec, kind="elec")
        self.reg("ultrasonic", (0, -17.6, uz - 2.5), None, (45.0, 5.0, 25.0), "chest")
        self.reg("us_jumpers", (0, -17.1, uz - 22.0), None, (10.2, 2.6, 14.0), "chest")
        for k, xx in enumerate((-13.0, 13.0)):
            self.cyl(f"us_can_{k}", 8.0, 12.0, (xx, -26.0, uz), (0, -1, 0), self.m_alu, t, kind="trim",
                     segs=48, bevel=0.6)
            self.cyl(f"us_mesh_{k}", 6.6, 0.4, (xx, -32.05, uz), (0, -1, 0), self.m_mesh, t, kind="trim", segs=48)
            self.ring(f"us_bezel_{k}", 9.6, 8.1, 1.0, (xx, -27.4, uz), (0, -1, 0), self.m_dark, t, kind="trim")

        # ---- your Raspberry Pi 5, standing at the back: ports down, parts facing forward,
        #      so the GPIO header is on PIP's left
        bx, by, bz = 2.0, 42.0, 153.5             # board centre; board x -26 .. 30, z 111 .. 196
        self.box("pi5_board", (56.0, 1.6, 85.0), (bx, by, bz), self.m_pcb, t, bevel=1.5)
        fy = by - 0.8                             # front face of the board
        for k, (xx, w, d, h) in enumerate(((-15.75, 16.0, 13.5, 21.0), (3.0, 14.5, 16.0, 17.5),
                                           (21.0, 14.5, 16.0, 17.5))):            # Ethernet, USB 3, USB 2
            self.box(f"pi5_port_{k}", (w, d, h), (xx, fy - d / 2, 108.5 + h / 2), self.m_alu, t, bevel=0.5)
        self.box("pi5_cooler", (38.0, 7.0, 46.0), (-1.0, fy - 3.5, 160.0), self.m_heatsink, t, bevel=0.6)
        self.cyl("pi5_fan", 14.5, 4.0, (-1.0, fy - 9.0, 160.0), (0, -1, 0), self.m_pcb_blk, t, segs=48)
        self.box("pi5_gpio", (5.1, 8.5, 51.0), (26.5, fy - 4.25, 166.0), self.m_pcb_blk, t, bevel=0.3)
        self.boxes("pi5_jumpers", [((26.5 + dx, fy - 12.5, z), None, (2.4, 8.0, 2.4))
                                   for dx, z in ((-1.3, 189.0), (1.3, 189.0), (1.3, 186.5), (-1.3, 179.0),
                                                 (1.3, 176.5), (-1.3, 171.5), (1.3, 166.5), (-1.3, 161.5),
                                                 (1.3, 156.5), (-1.3, 151.5))],
                   self.m_dark2, t, col=self.c_elec, kind="elec")
        self.reg("pi5_ports", (bx, 35.05, 119.0), None, (56.0, 15.5, 21.0), "chest")
        self.reg("pi5_board", (bx, 40.3, 162.75), None, (56.0, 5.0, 66.5), "chest")
        self.reg("pi5_cooler", (-1.0, 34.0, 160.0), None, (38.0, 7.6, 46.0), "chest")
        self.reg("pi5_gpio", (26.5, 31.25, 166.0), None, (5.1, 13.1, 51.0), "chest")
        # right-angle USB plug in the lower USB 2 port: the cable climbs to the sound card in the head
        self.box("usb_plug_ra", (13.0, 14.5, 8.5), (21.0, 32.5, 104.0), self.m_dark, t, bevel=1.0, zone="chest")
        self.tube("usb_run", [(21.0, 24.5, 104.0), (18.0, 18.0, 112.0), (16.0, 14.0, 150.0), (10.0, 0.0, 195.0),
                              (2.0, -22.0, 199.0)], 1.6, self.m_black, t)
        # camera ribbon leaves the Pi's camera socket and climbs into the neck
        self.tube("cam_ffc_run", [(-10.0, 37.0, 150.0), (-12.0, 28.0, 172.0), (-8.0, 12.0, 192.0), (-3.0, -8.0, 197.0),
                                  (0.0, -24.0, 199.0)], 0.8, self.m_ffc, t)

        # ---- PCA9685 16-channel servo driver, standing on the right wall behind the UBECs
        #      (its 6-pin end headers point up and down; all 16 servo plugs face inward)
        px, pyc, pzc = -30.4, 25.2, 140.0         # board x -31.2 .. -29.6, y 12.5 .. 37.9, z 108.9 .. 171.1
        self.box("pca9685_pcb", (1.6, 25.4, 62.2), (px, pyc, pzc), self.m_pcb_blue, t, bevel=0.6)
        self.reg("pca9685", (-30.2, pyc, pzc), None, (2.0, 25.4, 62.2), "chest")
        self.box("pca9685_chip", (1.2, 10.0, 10.0), (-29.0, pyc + 2.0, pzc + 8.0), self.m_dark, t, bevel=0.2)
        self.box("pca9685_hdr", (2.5, 7.6, 50.0), (-28.35, 16.3, pzc), self.m_dark, t, bevel=0.2)
        plugs = []
        for g in range(4):
            for k in range(4):
                z = pzc + (g - 1.5) * (4 * 2.54 + 3.0) + (k - 1.5) * 2.54
                plugs.append(((-20.1, 16.3, z), None, (14.0, 7.6, 2.4)))
        self.boxes("pca9685_plugs", plugs, self.m_dark, t, col=self.c_elec, kind="elec")
        self.reg("pca9685_plugs", (-21.15, 16.3, pzc), None, (16.1, 7.6, 50.0), "chest")
        self.box("pca9685_term", (8.6, 7.5, 10.2), (-24.9, 33.5, pzc), self.m_term, t, bevel=0.4)
        self.reg("pca9685_term", (-24.9, 33.5, pzc), None, (8.6, 7.5, 10.2), "chest")
        self.box("pca9685_pins_top", (2.5, 15.2, 6.0), (-28.3, pyc, 174.1), self.m_dark, t, bevel=0.2)
        self.box("pca9685_pins_bot", (2.5, 15.2, 6.0), (-28.3, pyc, 105.9), self.m_dark, t, bevel=0.2)
        self.boxes("pca9685_jumpers", [((-28.3, pyc - 6.35 + 2.54 * i, 184.1), None, (2.4, 2.4, 14.0)) for i in range(6)],
                   self.m_dark2, t, col=self.c_elec, kind="elec")
        self.reg("pca9685_top", (-28.3, pyc, 181.1), None, (2.6, 15.2, 20.0), "chest")
        self.reg("pca9685_bot", (-28.3, pyc, 105.9), None, (2.6, 15.2, 6.0), "chest")

        # ---- IMU (MPU-6050) upside down on standoffs in the chest floor, pins up
        self.box("imu", (21.2, 16.4, 1.6), (0, -15.6, 104.0), self.m_pcb_blue, t, bevel=0.6)
        self.box("imu_chip", (4.0, 4.0, 1.0), (0, -15.6, 102.7), self.m_dark, t, bevel=0.2)
        self.box("imu_pins", (20.3, 2.5, 8.5), (0, -8.6, 109.05), self.m_dark, t, bevel=0.2)
        self.boxes("imu_jumpers", [((-8.89 + 2.54 * i, -8.6, 120.3), None, (2.4, 2.4, 14.0)) for i in range(8)],
                   self.m_dark2, t, col=self.c_elec, kind="elec")
        self.reg("imu", (0, -15.6, 103.6), None, (21.2, 16.4, 3.0), "chest")
        self.reg("imu_top", (0, -8.6, 116.05), None, (20.3, 2.6, 22.5), "chest")

        # ---- power: the battery leads come in from the backpack to two WAGOs on the floor
        #      (+ and -), which feed the two UBECs on the right wall: A = 5 V for the Pi,
        #      B = 6 V for the servos.  Two more WAGOs on the left wall split A's output
        #      onto two 5 V and two GND pins of the Pi.
        for k, xc in enumerate((7.05, -7.05)):
            self.box(f"wago_{k}", (13.1, 18.6, 8.2), (xc, 12.3, 103.5), self.m_wago_body, t, bevel=0.8)
            self.boxes(f"wago_{k}_levers", [((xc, 8.3 + 4.0 * i, 108.4), None, (11.0, 3.0, 1.6)) for i in range(3)],
                       self.m_wago, t, col=self.c_elec, kind="elec")
            self.reg(f"wago_{k}", (xc, 12.3, 104.0), None, (13.1, 18.6, 9.2), "chest")
        for k, yc in enumerate((-8.2, 5.4)):
            self.box(f"wago_{k + 2}", (8.2, 13.1, 18.6), (28.5, yc, 133.0), self.m_wago_body, t, bevel=0.8)
            self.boxes(f"wago_{k + 2}_levers", [((23.6, yc, 129.0 + 4.0 * i), None, (1.6, 11.0, 3.0))
                                                for i in range(3)], self.m_wago, t, col=self.c_elec, kind="elec")
            self.reg(f"wago_{k + 2}", (28.0, yc, 133.0), None, (9.2, 13.1, 18.6), "chest")
        for k, (lab, zc) in enumerate((("A", 154.0), ("B", 133.5))):
            self.box(f"ubec_{lab}", (8.0, 34.0, 18.0), (-29.0, -5.0, zc), self.m_pcb_blue, t, bevel=1.2, zone="chest")
            self.box(f"ubec_{lab}_label", (8.3, 20.0, 12.0), (-29.0, -5.0, zc), self.m_dark, t, bevel=0.6)
        # laser switch (DFRobot DFR0457 MOSFET module, 44 x 32 mm) on the left wall, above the 5 V
        # WAGOs.  The parts sit on its lower half; the bare upper half passes beside the arm servo.
        self.box("mosfet_pcb", (1.6, 44.0, 32.0), (31.6, 1.0, 159.0), self.m_pcb_blue, t, bevel=0.6)
        for k, yc in enumerate((-14.0, -3.0)):          # VIN and VOUT screw terminals
            self.box(f"mosfet_term_{k}", (8.0, 10.2, 8.4), (26.8, yc, 149.0), self.m_term, t, bevel=0.4)
        self.box("mosfet_fet", (2.4, 9.8, 10.2), (29.6, 8.5, 151.0), self.m_dark, t, bevel=0.3)
        self.box("mosfet_plug", (6.0, 8.0, 4.5), (27.8, 17.0, 149.5), self.m_white, t, bevel=0.3)  # PH2.0
        self.reg("mosfet", (27.8, 1.0, 153.0), None, (9.2, 44.0, 20.0), "chest")
        self.reg("mosfet_top", (31.6, 1.0, 169.0), None, (1.6, 44.0, 12.0), "chest")
        for nme, mat, pts in (("lead_pos", self.m_red, [(1.5, 50.0, 100.5), (1.5, 30.0, 100.6), (2.5, 21.6, 101.5)]),
                              ("lead_neg", self.m_black, [(-1.5, 50.0, 100.5), (-1.5, 30.0, 100.6), (-2.5, 21.6, 101.5)])):
            self.tube(nme, pts, 1.0, mat, t)

        # ---- battery backpack (grey): XT60 at the bottom, LiPo alarm, then the 2S pack;
        #      slides off upward to swap packs, the alarm's display shows through a window
        pk = self.box("battery_door", PACK["size"], PACK["c"], self.m_door, t, col=self.c_shell, kind="shell",
                      bevel=PACK["r"], segs=5, sharp=None)
        weighted_normals(pk)
        py = PACK["c"][1]
        back = PACK["c"][1] + PACK["size"][1] / 2
        for nme, size, zc, mat in (("battery", (34.0, 11.0, 69.5), 160.25, self.m_battery),
                                   ("lipo_alarm", (40.0, 11.0, 25.0), 112.5, self.m_dark),
                                   ("xt60", (32.0, 8.2, 15.7), 91.5, self.m_xt60)):
            self.box(nme, size, (0, py, zc), mat, t, bevel=1.5 if nme == "battery" else 1.0, zone="pack")
        self.box("battery_label", (34.3, 11.3, 26.0), (0, py, 155.0), self.m_battery_lab, t, bevel=1.6)
        scr = L.new_object(self.nm("alarm_window"), mesh_screen(self.nm("alarm_window"), 22.0, 8.2), self.c_shell,
                           self.m_alarm, smooth=False)
        L.set_xform(scr, (0, back + 0.06, 112.5), mat3=Matrix(((-1, 0, 0), (0, 0, 1), (0, 1, 0))))
        self.add(scr, t, "screen")
        self.boxes("battery_door_groove", [((0, back - 0.25, 196.0), None, (14.0, 0.6, 2.2)),
                                           ((0, back - 0.25, 122.0), None, (26.0, 0.6, 1.0))],
                   self.m_hole, t, kind="trim")

        # ---- reserved volume for the user's extra module ("make room for ...")
        sb = self.box("spare_bay", (40.0, 20.0, 14.0), (0, -11.5, 190.0), self.m_spare, t, kind="spare", bevel=1.0,
                      zone="chest")
        sb.hide_render = True

    # =================================================================== ARMS
    def build_arms(self):
        for side, sx in (("L", 1), ("R", -1)):
            b = f"arm.{side}"
            shx, shy, shz = P["shoulder"]
            self.servo(f"arm_servo_{side}", (sx * shx, shy, shz), (sx, 0, 0), (0, 0, -1), "torso", b, zone="chest",
                       horn="disc", horn_r=6.0)
            pod = self.box(f"arm_pod_{side}", (11.0, 19.0, 24.0), (sx * 43.3, shy, shz - 4.0), self.m_shell, b,
                           col=self.c_shell, kind="shell", bevel=5.0, segs=5, sharp=None)
            weighted_normals(pod)
            self.blob(f"mitten_{side}", 8.4, 9.0, 10.5, 0.72, (sx * 45.0, shy, shz - 19.5), self.m_orange, b)
            self.blob(f"mitten_pad_{side}", 1.6, 6.5, 7.6, 0.85, (sx * 37.2, shy, shz - 21.0), self.m_yellow, b)
            self.dots(f"arm_dot_{side}", [(sx * 48.85, shy, shz)], (sx, 0, 0), 1.6, 0.6, self.m_hole, b)

    # =================================================================== NECK
    def build_neck(self):
        u = U_NECK
        npt = Vector(P["neck_pitch"])
        hpt = Vector(P["head_pitch"])
        sx_ = 17.85
        self.servo("neck_servo_1", (sx_, npt.y, npt.z), (1, 0, 0), u, "neck_pitch", "torso", horn="disc", horn_r=6.0)
        self.servo("neck_servo_2", (sx_, hpt.y, hpt.z), (1, 0, 0), -u, "neck_pitch", "head_pitch", horn="disc",
                   horn_r=6.0)
        self.cyl("neck_idler_1", 3.6, 1.8, (-12.25, npt.y, npt.z), (-1, 0, 0), self.m_horn, "torso", col=self.c_mech,
                 kind="horn", segs=32)
        self.cyl("neck_idler_2", 3.6, 1.8, (-12.25, hpt.y, hpt.z), (-1, 0, 0), self.m_horn, "head_pitch",
                 col=self.c_mech, kind="horn", segs=32)
        lo = npt + Vector((0, 1.2, -9.9))
        for k, sx in enumerate((1, -1)):
            x0 = 19.65 if sx > 0 else 13.15
            self.slab(f"neck_base_bracket_{k}", capsule2d((npt.y, npt.z), (lo.y, lo.z), 6.8), 'yz', sx * x0,
                      sx * (x0 + 1.8), self.m_bracket, "torso", col=self.c_mech, kind="bracket", bevel=0.6)
        for k, sx in enumerate((1, -1)):
            mid = npt + u * 21.7
            self.box(f"neck_link_{k}", (1.6, 11.0, 13.6), (sx * 12.15, mid.y, mid.z), self.m_bracket, "neck_pitch",
                     col=self.c_mech, kind="bracket", bevel=0.4, m3=frame3((1, 0, 0), u))
        top = hpt + Vector((0, 0, 4.9))
        for k, sx in enumerate((1, -1)):
            x0 = 19.65 if sx > 0 else 14.05
            self.slab(f"neck_top_bracket_{k}", capsule2d((hpt.y, hpt.z), (top.y, top.z), 7.2), 'yz', sx * x0,
                      sx * (x0 + 1.8), self.m_bracket, "head_pitch", col=self.c_mech, kind="bracket", bevel=0.6)
        self.box("neck_top_plate", (42.6, 19.0, 2.4), (0, hpt.y, HL0.z - 4.0), self.m_bracket, "head_pitch",
                 col=self.c_mech, kind="bracket", bevel=1.0)
        self.ring("yaw_bearing_head", 9.6, 6.6, 1.8, (0, hpt.y, HL0.z - 1.9), (0, 0, 1), self.m_horn, "head_pitch",
                  kind="horn")

    # =================================================================== HEAD
    def build_head(self):
        hb = "head_yaw"
        me = mesh_hood(self.nm("hood"))
        hood = L.new_object(self.nm("hood"), me, self.c_shell, self.m_hood, smooth=True)
        L.set_xform(hood, tuple(HL0))
        L.add_solidify(hood, WALL, offset=-1.0)
        L.add_bevel_mod(hood, 0.6, 2, 50)
        self.add(hood, hb, "shell")
        # cream face plate, set back under the leaning brim
        W0, H0 = hood_section(-66.0)
        Wf, Hf = W0 - WALL - 0.5, H0 - WALL - 0.5
        pts = [(x, z + HL0.z) for x, z in arch2d(Wf, Hf, Z0H, Z0H - 2.6)]
        self.slab("face_plate", pts, 'xz', HL0.y + FACE_FRONT, HL0.y + FACE_BACK, self.m_face, hb, kind="shell",
                  bevel=0.6)

        # ---- eye: yellow light-guide ring round the camera lens, lit from behind by 4 LEDs
        ez = EYE_Z
        self.ring("eye_ring", 14.8, 8.0, 7.0, hl(0, -58.2, ez), (0, -1, 0), self.m_eye, hb, kind="eye", bevel=0.9)
        # the lens looks out through a hole in the face plate; a dark bezel covers the hole's edge
        self.ring("eye_bezel", 8.1, 4.9, 0.8, hl(0, FACE_FRONT - 0.4, ez), (0, -1, 0), self.m_dark2, hb, kind="trim")
        self.cyl("cam_lens", 3.6, 2.4, hl(0, FACE_FRONT - 0.2, ez), (0, -1, 0), self.m_glass, hb, kind="eye", segs=40,
                 bevel=0.6)
        self.ring("cam_lens_rim", 4.9, 3.3, 0.9, hl(0, FACE_FRONT - 0.95, ez), (0, -1, 0), self.m_dark, hb, kind="trim")
        self.box("cam_holder", (8.5, 5.5, 8.5), hl(0, -51.35, ez), self.m_dark, hb, bevel=0.6, zone="head")
        self.box("cam_board", (25.0, 1.0, 24.0), hl(0, -48.1, ez), self.m_pcb, hb, bevel=0.5, zone="head")
        self.ring("led_holder", 16.0, 6.0, 1.0, hl(0, -53.6, ez), (0, -1, 0), self.m_dark, hb, kind="trim")
        led_pts = [hl(13.0 * math.cos(a), -51.4, ez + 13.0 * math.sin(a)) for a in (0.0, 1.5708, 3.1416, 4.7124)]
        self.dots("eye_leds", led_pts, (0, -1, 0), 1.5, 5.3, self.m_led, hb, col=self.c_elec, kind="led", segs=16)
        for k, p in enumerate(led_pts):
            self.reg(f"eye_led_{k}", p, None, (3.2, 5.3, 3.2), "head")

        # ---- laser (depth by triangulation): 25 mm to PIP's right of the camera, parallel to it
        lx = -25.0
        self.ring("laser_bezel", 4.6, 3.1, 1.8, hl(lx, -56.8, ez), (0, -1, 0), self.m_horn, hb, kind="trim", bevel=0.4)
        self.cyl("laser_lens", 3.1, 0.8, hl(lx, -57.3, ez), (0, -1, 0), self.m_laser_lens, hb, kind="laser", segs=32)
        self.cyl("laser_module", 3.0, 14.0, hl(lx, -49.6, ez), (0, -1, 0), self.m_brass, hb, segs=32)
        self.box("laser_clip", (8.5, 7.0, 8.5), hl(lx, -47.0, ez), self.m_bracket, hb, col=self.c_mech,
                 kind="bracket", bevel=0.8)
        self.reg("laser_module", hl(lx, -48.4, ez), None, (8.5, 11.4, 8.5), "head")

        # ---- microphone behind a grille in the Microduck's dark slot, to PIP's left
        mx = 25.0
        self.box("mic_slot", (15.2, 0.8, 9.6), hl(mx, -56.5, ez), self.m_glass_dark, hb, kind="trim", bevel=0.4)
        grid = [hl(mx + dx, -56.95, ez + dz) for dx in (-4.5, -1.5, 1.5, 4.5) for dz in (-2.0, 0.0, 2.0)]
        self.dots("mic_grille", grid, (0, -1, 0), 0.45, 0.2, self.m_hole, hb, segs=10)
        self.cyl("mic_capsule", 4.9, 5.0, hl(mx, -51.6, ez), (0, -1, 0), self.m_alu, hb, segs=32)
        self.reg("mic", hl(mx, -51.6, ez), None, (9.8, 5.0, 9.8), "head")
        self.dots("face_dots", [hl(mx + dx, -56.4, ez - 8.0) for dx in (-4.0, 0.0, 4.0)], (0, -1, 0), 0.8, 0.6,
                  self.m_hole, hb)

        # ---- top: speaker grille, sound-card mic holes, back vents, side status dots
        yg = -21.1
        slots = []
        for i in range(9):
            x = -10.6 + 2.65 * i
            z = hood_top_z(x, yg)
            n = hood_normal(x, yg)
            slots.append((hl(x, yg, z) - n * 0.6, L.basis_from_axes(y=(0, 1, 0), z=n), (1.2, 8.6, 1.4)))
        self.boxes("top_grille", slots, self.m_hole, hb, col=self.c_shell, kind="trim")
        mic = [(x, 26.5) for x in (-8.0, 8.0)]
        self.dots("mic_holes", [hl(x, y, hood_top_z(x, y)) for x, y in mic], [hood_normal(x, y) for x, y in mic],
                  0.8, 0.6, self.m_hole, hb, col=self.c_shell)
        vy = 37.0
        vents = [(x, vy) for x in range(-10, 11, 2)]
        self.dots("back_vents", [hl(x, y, hood_top_z(x, y)) for x, y in vents], [hood_normal(x, y) for x, y in vents],
                  0.6, 0.6, self.m_hole, hb, col=self.c_shell)
        side = [(-43.2, z) for z in (21.1, 24.4, 27.7)]
        self.dots("side_dots", [hl(hood_side_x(y, z) - 0.1, y, z) for y, z in side], (1, 0, 0), 0.8, 0.6,
                  self.m_hole, hb, col=self.c_shell)

        # ---- bill (orange): upper lip all round, fixed tray at the back, yellow grip pad
        def H(pts):
            return [(x, y + HL0.y) for x, y in pts]
        self.slab("bill_lip", H(bill_outline(-70.3, 46.4, inset=-0.7)), 'xy', HL0.z + 7.85, HL0.z + Z0H + 0.4,
                  self.m_orange, hb, kind="shell", bevel=1.6)
        self.slab("bill_tray", H(bill_outline(-27.0, 46.4, inset=-0.7)), 'xy', HL0.z + 0.0, HL0.z + 7.9, self.m_orange,
                  hb, kind="shell", bevel=1.6)
        self.slab("pad_upper", H(bill_outline(-69.0, -28.8, inset=1.1)), 'xy', HL0.z + 7.0, HL0.z + 7.9,
                  self.m_yellow, hb, kind="trim", bevel=0.4)

        # ---- head servos: yaw (on the neck plate), jaw (left side)
        self.servo("headyaw_servo", hl(0, 0, 0), (0, 0, -1), (0, 1, 0), hb, "head_pitch", zone="head", horn="disc",
                   horn_r=5.6)
        self.box("head_frame", (26.0, 1.6, 18.0), hl(0, 17.8, 17.0), self.m_bracket, hb, col=self.c_mech,
                 kind="bracket", bevel=0.6)
        self.servo("jaw_servo", hl(38.5, JAW_PIVOT[1], JAW_PIVOT[2]), (1, 0, 0), (0, -1, 0), hb, "jaw", zone="head",
                   horn="disc", horn_r=5.0)

        # ---- electronics in the head: your speaker under the top grille, the USB sound card
        sc = (0.0, -21.1)
        self.cyl("speaker_frame", 18.0, 3.0, hl(sc[0], sc[1], 44.5), (0, 0, 1), self.m_dark2, hb, segs=48)
        self.cyl("speaker_cone", 15.0, 0.5, hl(sc[0], sc[1], 46.2), (0, 0, 1), self.m_dark, hb, segs=48)
        self.cyl("speaker_magnet", 10.0, 9.0, hl(sc[0], sc[1], 38.5), (0, 0, 1), self.m_alu, hb, segs=40)
        rim = []
        for k in range(16):
            a = 2 * math.pi * k / 16
            for zz in (43.0, 46.0):
                rim.append(hl(sc[0] + 18 * math.cos(a), sc[1] + 18 * math.sin(a), zz))
            rim.append(hl(sc[0] + 10 * math.cos(a), sc[1] + 10 * math.sin(a), 34.0))
        self.reg("speaker", hl(sc[0], sc[1], 40.0), None, (25.5, 25.5, 12.0), "head", pts=rim)
        self.box("soundcard_pcb", (34.0, 18.0, 1.6), hl(13.0, 26.5, 9.4), self.m_pcb_blk, hb, bevel=0.6)
        self.boxes("soundcard_parts", [(hl(16.0, 26.5, 10.9), None, (7.0, 7.0, 1.2)),
                                       (hl(25.0, 21.0, 12.6), None, (6.0, 4.5, 5.0)),
                                       (hl(24.0, 31.0, 12.7), None, (11.0, 6.0, 5.0)),
                                       (hl(8.0, 30.0, 10.8), None, (3.0, 3.0, 1.4))],
                   self.m_dark, hb, col=self.c_elec, kind="elec")
        self.box("soundcard_usb", (12.0, 12.0, 4.5), hl(-10.0, 26.5, 9.4), self.m_alu, hb, bevel=0.4)
        self.box("usb_ext_socket", (14.0, 14.5, 7.0), hl(-23.0, 26.5, 9.6), self.m_dark, hb, bevel=1.0)
        self.reg("soundcard", hl(7.0, 26.5, 11.6), None, (46.0, 18.0, 6.2), "head")
        self.reg("usb_ext_socket", hl(-23.0, 26.5, 9.6), None, (14.0, 14.5, 7.0), "head")

    # =================================================================== JAW
    def build_jaw(self):
        jb = "jaw"

        def H(pts):
            return [(x, y + HL0.y) for x, y in pts]
        self.slab("jaw", H(bill_outline(-70.3, -27.6, inset=-0.7)), 'xy', HL0.z - 0.5, HL0.z + 6.9, self.m_orange, jb,
                  kind="shell", bevel=1.6)
        self.slab("pad_lower", H(bill_outline(-69.0, -28.8, inset=1.1)), 'xy', HL0.z + 5.9, HL0.z + 6.85,
                  self.m_yellow, jb, kind="trim", bevel=0.4)
        py, pz = JAW_PIVOT[1], JAW_PIVOT[2]
        for k, sx in enumerate((1, -1)):
            self.slab(f"jaw_arm_{k}", capsule2d((-13.9 + HL0.y, 5.7 + HL0.z), (py + HL0.y, pz + HL0.z), 5.5), 'yz',
                      sx * 40.8, sx * 42.8, self.m_orange, jb, kind="trim", bevel=0.8)
            self.cyl(f"jaw_hub_{k}", 6.3, 4.5, hl(sx * 40.7, py, pz), (sx, 0, 0), self.m_orange, jb, col=self.c_shell,
                     kind="trim", segs=48, bevel=0.7)
            rr = 3.6
            pts = [hl(sx * 42.95, py, pz)] + [hl(sx * 42.95, py + rr * math.cos(a), pz + rr * math.sin(a))
                                              for a in (0.785, 2.356, 3.927, 5.498)]
            self.dots(f"jaw_hub_dots_{k}", pts, (sx, 0, 0), 0.7, 0.5, self.m_hole, jb)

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
        sides) or <joint>.L / <joint>.R; neck_pitch, head_pitch, head_yaw, jaw;
        torso_pitch / torso_roll / torso_yaw (whole-body attitude about the hips).
        Keys for joints PIP Mini does not have (head_roll) are ignored."""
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
            fn = {"chest": chest_pen, "head": head_pen, "pack": pack_pen}[o["zone"]]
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
        """the model's mass by category (grams), from mass_items()"""
        cats = [("Servos: 16 x SG90-size 9 g (yours)", lambda n, k, g: k == "servo"),
                ("Raspberry Pi 5 + Active Cooler (yours)", lambda n, k, g: n.startswith("pi5")),
                ("Speaker, microphone, laser, LEDs (yours)",
                 lambda n, k, g: n in ("speaker_magnet", "mic_capsule", "laser_module", "eye_leds")),
                ("2S 1000 mAh LiPo", lambda n, k, g: n == "battery"),
                ("Power: 2 UBECs, 4 WAGOs, XT60, LiPo alarm",
                 lambda n, k, g: n.startswith(("ubec", "wago", "xt60", "lipo_alarm"))),
                ("Boards: camera, PCA9685, IMU, ultrasonic, sound card, MOSFET, USB cable",
                 lambda n, k, g: k == "part" and not n.startswith("wiring")),
                ("Jumper wires and servo leads", lambda n, k, g: n.startswith("wiring")),
                ("Printed head (hood, face, bill, jaw)", lambda n, k, g: k == "printed" and g == "head"),
                ("Printed chest, nose and backpack", lambda n, k, g: k == "printed" and g == "torso"),
                ("Printed legs and feet", lambda n, k, g: k == "printed" and g in ("hip", "thigh", "shin", "foot")),
                ("Printed arms and neck", lambda n, k, g: k == "printed" and g in ("arm", "neck"))]
        out = {c: 0.0 for c, _ in cats}
        for nme, g, c, grp, kind in self.mass_items(kinds=True):
            for cat, fn in cats:
                if fn(nme, kind, grp):
                    out[cat] += g
                    break
        return out

    @staticmethod
    def group_of(bone):
        if bone in ("head_yaw", "head_pitch", "jaw"):
            return "head"
        if bone == "neck_pitch":
            return "neck"
        if bone.startswith("arm"):
            return "arm"
        for key in ("hip_pitch", "knee", "ankle"):
            if bone.startswith(key):
                return {"hip_pitch": "thigh", "knee": "shin", "ankle": "foot"}[key]
        if bone.startswith(("hip_yaw", "hip_roll")):
            return "hip"
        return "torso"

    def mass_items(self, kinds=False):
        """every part's mass (g) and centre (world mm, current pose): printed parts from their
        mesh (PLA: hollow shells WALL thick; solid parts 4 walls + 15 % infill; TPU 25 %),
        servos SERVO_G each, bought parts from PART_MASS.  Screws are spread over the printed
        parts.  Returns [(name, grams, Vector, group)]."""
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        pre = self.name + "_"
        items = []
        printed_total = 0.0
        for ob, bone in self.parts:
            if ob.type != 'MESH':
                continue
            base = ob.name[len(pre):] if ob.name.startswith(pre) else ob.name
            key = next((k for k in sorted(PRINTED, key=len, reverse=True) if base.startswith(k)), None)
            if ob.active_material == self.m_hole:
                continue                      # holes, vents and screw heads drawn as decals
            stem = base.rsplit("_", 1)[0] if base.endswith(("_L", "_R", "_0", "_1")) else base
            ev = ob.evaluated_get(dg)
            mw = ev.matrix_world
            c = sum((mw @ Vector(v) for v in ev.bound_box), Vector()) / 8 / MM
            if key is not None and ob.get("pip_part") != "servo":
                me = ev.to_mesh()
                bm = bmesh.new()
                bm.from_mesh(me)
                bm.transform(Matrix.Diagonal((1 / MM, 1 / MM, 1 / MM, 1.0)) @ mw.to_3x3().to_4x4())
                area = sum(f.calc_area() for f in bm.faces)
                vol = abs(bm.calc_volume(signed=False))
                bm.free()
                ev.to_mesh_clear()
                how = PRINTED[key]
                if how == "hollow":
                    g = area * WALL * PLA
                else:
                    skin = min(vol, area * 1.6 / 2)
                    rho = TPU if how == "tpu" else PLA
                    g = rho * (skin + (0.25 if how == "tpu" else 0.15) * max(0.0, vol - skin))
                printed_total += g
                items.append((base, g, c, self.group_of(bone), "printed"))
            elif ob.get("pip_part") == "servo" and any(ob.name == s.name for _, s in self.servos):
                items.append((base, SERVO_G, c, self.group_of(bone), "servo"))
            elif base in PART_MASS or stem in PART_MASS:
                items.append((base, PART_MASS.get(base, PART_MASS.get(stem)), c, self.group_of(bone), "part"))
        # wiring that is not modelled: spread at the middle of each group
        for nme, grp, at in (("wiring_chest", "torso", (0, 10.0, 150.0)), ("wiring_neck", "neck", None),
                             ("wiring_head", "head", None)):
            if at is None:
                ms = [(g, c) for _, g, c, gr, _ in items if gr == grp]
                tot = sum(g for g, _ in ms)
                at = sum((c * g for g, c in ms), Vector()) / tot
            items.append((nme, PART_MASS[nme], Vector(at), grp, "part"))
        # screws: spread over the printed parts by mass
        out = []
        for nme, g, c, grp, kind in items:
            if kind == "printed":
                g += SCREWS_G * g / printed_total
            out.append((nme, g, c, grp, kind) if kinds else (nme, g, c, grp))
        return out

    def centre_of_mass(self):
        items = self.mass_items()
        m = sum(g for _, g, _, _ in items)
        return m, sum((c * g for _, g, c, _ in items), Vector()) / m

    def sim_data(self):
        """everything sim/pip_sim.py needs, standing rest pose, world mm (robot faces -y):
        joint positions, every part's mass and box size, and side-view boxes of the big shapes"""
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        mw = self.rig.matrix_world
        joints = {pb.name: [round(c / MM, 2) for c in (mw @ pb.bone.head_local)] for pb in self.rig.pose.bones}
        pre = self.name + "_"

        def box_of(prefixes):
            lo, hi = Vector((1e9,) * 3), Vector((-1e9,) * 3)
            for ob, _ in self.parts:
                base = ob.name[len(pre):]
                if ob.type != 'MESH' or not base.startswith(prefixes) or ob.hide_render:
                    continue
                ev = ob.evaluated_get(dg)
                for v in ev.bound_box:
                    w = ev.matrix_world @ Vector(v) / MM
                    lo, hi = Vector(map(min, lo, w)), Vector(map(max, hi, w))
            return dict(x=[round(lo.x, 2), round(hi.x, 2)], y=[round(lo.y, 2), round(hi.y, 2)],
                        z=[round(lo.z, 2), round(hi.z, 2)])
        shapes = dict(chest=box_of(("chest",)), nose=box_of(("nose",)), pack=box_of(("battery_door",)),
                      head=box_of(("hood", "bill_", "jaw", "face_plate", "eye_ring", "pad_")),
                      hip=box_of(("hiproll_servo_L", "roll_bracket_front_L", "pelvis_plate")),
                      thigh=box_of(("thigh_pod_L", "hippitch_servo_L", "knee_servo_L")),
                      shin=box_of(("shin_plate_L", "ankle_servo_L", "shin_cap_L")),
                      foot=box_of(("sole_L", "foot_base_L", "foot_wall_out_L", "foot_wall_in_L")))
        items = []
        for nme, g, c, grp, kind in self.mass_items(kinds=True):
            ob = bpy.data.objects.get(pre + nme)
            if ob is not None and ob.type == 'MESH':
                ev = ob.evaluated_get(dg)
                ws = [ev.matrix_world @ Vector(v) / MM for v in ev.bound_box]
                dims = [max(w[i] for w in ws) - min(w[i] for w in ws) for i in range(3)]
            else:
                dims = [20.0, 20.0, 20.0]                 # wiring spread over a group
            items.append(dict(name=nme, g=round(g, 2), x=round(c.x, 2), y=round(c.y, 2), z=round(c.z, 2),
                              dx=round(dims[0], 1), dy=round(dims[1], 1), dz=round(dims[2], 1), group=grp,
                              kind=kind))
        sv = SERVOS["SG90"]
        return dict(note="written by blender/build_pip.py --masses: standing rest pose, world mm, robot faces -y",
                    joints=joints, foot=dict(y=P["foot"][1], half_length=24.0, half_width=20.8),
                    servo=dict(model="SG90", mass_g=sv[4], stall_kgcm=sv[5]), shapes=shapes, items=items)

    # ================================================================ LIGHTS
    def set_lights(self, mood=None, eye=None, glow=None, laser=None, ring_leds=None, oled=None):
        """Eye-ring colour/glow and the laser.  mood = one of MOODS sets both at once.
        laser=True fires the beam along the camera axis (call after pose() and ground()).
        Returns the distance the laser measured in mm (None if it is off or hits nothing).
        (oled is accepted and ignored: PIP Mini has no screen.)"""
        dist = None
        if mood is not None and laser is None:
            laser = mood == "scanning"
        if laser is not None:
            dist = self.laser(laser)
        if mood is not None:
            e, g = MOODS[mood]
            eye = eye or e
            glow = g if glow is None else glow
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
        o = mw.translation + d * 0.0005
        dg = bpy.context.evaluated_depsgraph_get()
        hit, loc, nrm, _, hob, _ = bpy.context.scene.ray_cast(dg, o, d, distance=max_len * MM)
        if not hit and d.z < -1e-4:
            loc = o + d * (-o.z / d.z)
            nrm = Vector((0, 0, 1))
            hit = (loc - o).length <= max_len * MM
        if not hit:
            loc = o + d * max_len * MM
        length = (loc - o).length / MM
        beam = L.new_object(self.nm("laser_beam"), L.mesh_cylinder(self.nm("laser_beam"), 0.3, length, 12),
                            self.root, self.m_beam)
        L.set_xform(beam, tuple(((o + loc) / 2) / MM), mat3=L.z_to(d))
        beam["pip_part"] = "fx"
        self.fx.append(beam)
        if hit:
            dot = L.new_object(self.nm("laser_dot"), L.mesh_cylinder(self.nm("laser_dot"), 1.6, 0.3, 24),
                               self.root, self.m_laser_dot)
            L.set_xform(dot, tuple(loc / MM + Vector(nrm) * 0.25), mat3=L.z_to(nrm))
            dot["pip_part"] = "fx"
            self.fx.append(dot)
            return length + 0.5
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
    masses = argv[argv.index("--masses") + 1] if "--masses" in argv else None
    palette = argv[argv.index("--palette") + 1] if "--palette" in argv else "classic"
    clear_scene()
    r = Robot("PIP", palette).build()
    rep = r.packaging_report()
    print("PACKAGING CHECK:", "OK" if not rep else f"{len(rep)} issue(s)")
    for line in rep:
        print("  ", line)
    w, d, h = r.stats()
    print(f"SIZE (standing): width {w:.0f} mm, depth {d:.0f} mm, height {h:.0f} mm")
    items = r.mass_items()
    m, com = r.centre_of_mass()
    print(f"MASS (model): {m:.0f} g")
    for cat, g in r.mass_report().items():
        print(f"   {g:6.1f} g  {cat}")
    print(f"CENTRE OF MASS: y {com.y:.1f} mm, z {com.z:.1f} mm (sole centre y {P['foot'][1]:.1f})")
    if masses:
        with open(os.path.abspath(masses), "w") as f:
            json.dump(r.sim_data(), f, indent=1)
        print("wrote", masses)
    if save:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(save), compress=True)
        print("saved", save)
    return r


if __name__ == "__main__":
    main()
