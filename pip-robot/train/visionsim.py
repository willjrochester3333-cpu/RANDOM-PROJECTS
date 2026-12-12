"""
visionsim.py - PIP's eye in a randomised 3-D room: the vision version of pipworld.py

Like NVIDIA Isaac Sim's Replicator, every picture comes from a fresh random world: floor and wall
textures (real photos among them), furniture, rugs, cables, people's legs and other clutter,
lights of every colour and strength, the toys PIP should know (each a new random shape and colour
within its kind), PIP's eye height and head angle, and camera faults (noise, blur, colour cast,
exposure, compression).  Every picture comes with the truth: which toy is where, the distance of
every pixel, and where the laser dot lands.

    room = Room(np.random.default_rng(0), split="train")
    shot = room.shot()            # dict: rgb, boxes, depth, seg ...
    room.close()

"train" and "test" rooms use different photos for their textures and different random streams,
so the test pictures are places the models have never seen.
"""
import colorsys
import math
import os

os.environ.setdefault("MUJOCO_GL", "egl")
import cv2                     # noqa: E402
import mujoco                  # noqa: E402
import numpy as np             # noqa: E402

W, H = 160, 120                    # what the item models see: the 640 x 480 camera shrunk 4 times
FULL_W, FULL_H = 640, 480
FOCAL_FULL = 635.0                 # OV5647 focal length in 640-wide pixels (config.CAMERA_FOCAL_PX)
FOVY = 2 * math.degrees(math.atan(FULL_H / 2 / FOCAL_FULL))
CLASSES = ["ball", "block", "cup", "duck", "book", "bottle", "teddy", "banana", "car", "phone"]

_SKD = None


def _photo_dir():
    global _SKD
    if _SKD is None:
        import skimage.data
        _SKD = os.path.dirname(skimage.data.__file__)
    return _SKD


# real photos used as textures; the test rooms use photos the training rooms never had
PHOTOS = {"train": ["brick.png", "grass.png", "gravel.png", "coins.png", "page.png", "text.png",
                    "moon.png", "ihc.png", "rocket.jpg", "coffee.png"],
          "test": ["hubble_deep_field.jpg", "retina.jpg", "motorcycle_left.png", "color.png",
                   "logo.png", "chelsea.png", "cell.png"]}
_photo_cache = {}


def photo(name, size=128):
    key = (name, size)
    if key not in _photo_cache:
        img = cv2.imread(os.path.join(_photo_dir(), name), cv2.IMREAD_COLOR)
        img = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
        h, w = img.shape[:2]
        s = min(h, w)
        img = img[(h - s) // 2:(h - s) // 2 + s, (w - s) // 2:(w - s) // 2 + s]
        _photo_cache[key] = cv2.resize(img, (size, size), interpolation=cv2.INTER_AREA)
    return _photo_cache[key]


# ---------------------------------------------------------------------------- colours
def hsv(h, s, v, a=1.0):
    r, g, b = colorsys.hsv_to_rgb(h % 1.0, min(max(s, 0), 1), min(max(v, 0), 1))
    return [r, g, b, a]


def any_colour(rng, sat=(0.5, 1.0), val=(0.4, 1.0)):
    return hsv(rng.random(), rng.uniform(*sat), rng.uniform(*val))


def dull_colour(rng):
    return hsv(rng.random(), rng.uniform(0, 0.4), rng.uniform(0.15, 0.95))


# ---------------------------------------------------------------------------- geometry helpers
def quat_from_mat(R):
    q = np.zeros(4)
    mujoco.mju_mat2Quat(q, np.ascontiguousarray(R, dtype=float).flatten())
    return q


def mat_from_quat(q):
    R = np.zeros(9)
    mujoco.mju_quat2Mat(R, np.asarray(q, dtype=float))
    return R.reshape(3, 3)


def rot(axis, deg):
    q = np.zeros(4)
    mujoco.mju_axisAngle2Quat(q, np.asarray(axis, float), math.radians(deg))
    return q


def qmul(a, b):
    q = np.zeros(4)
    mujoco.mju_mulQuat(q, np.asarray(a, float), np.asarray(b, float))
    return q


def along(p0, p1):
    """pos, quat and half length of a capsule/cylinder from p0 to p1"""
    p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
    v = p1 - p0
    ln = float(np.linalg.norm(v))
    z = v / ln
    a = np.cross([0, 0, 1], z)
    if np.linalg.norm(a) < 1e-9:
        q = np.array([1.0, 0, 0, 0]) if z[2] > 0 else np.array([0.0, 1, 0, 0])
    else:
        q = rot(a / np.linalg.norm(a), math.degrees(math.acos(np.clip(z[2], -1, 1))))
    return (p0 + p1) / 2, q, ln / 2


def part(kind, size, pos=(0, 0, 0), quat=(1, 0, 0, 0), rgba=(1, 1, 1, 1), mat=None):
    return dict(kind=kind, size=list(size), pos=np.asarray(pos, float), quat=np.asarray(quat, float),
                rgba=list(rgba), mat=mat)


def capsule(p0, p1, r, rgba, mat=None):
    pos, q, hl = along(p0, p1)
    return part("capsule", [r, hl], pos, q, rgba, mat)


def min_z(parts, q):
    """lowest point of a toy turned by quat q (toy origin at 0)"""
    Rt = mat_from_quat(q)
    low = 1e9
    for p in parts:
        Rw = Rt @ mat_from_quat(p["quat"])
        c = Rt @ p["pos"]
        s, k = p["size"], p["kind"]
        if k == "sphere":
            e = s[0]
        elif k == "ellipsoid":
            e = math.sqrt(sum((s[i] * Rw[2, i]) ** 2 for i in range(3)))
        elif k == "box":
            e = sum(s[i] * abs(Rw[2, i]) for i in range(3))
        elif k == "capsule":
            e = s[1] * abs(Rw[2, 2]) + s[0]
        else:   # cylinder
            e = s[1] * abs(Rw[2, 2]) + s[0] * math.sqrt(max(0.0, 1 - Rw[2, 2] ** 2))
        low = min(low, c[2] - e)
    return low


def reach(parts):
    """radius of a ball round the toy origin that holds the whole toy"""
    return max(float(np.linalg.norm(p["pos"])) + max(p["size"][:3] if p["kind"] != "capsule"
                                                     else [p["size"][0] + p["size"][1]]) for p in parts)


# ---------------------------------------------------------------------------- the toys
# each maker returns (parts, poses): parts in the toy's own frame, front towards +x, and the
# ways it can rest on the floor (quats; "any" = any orientation)
def make_ball(rng, mats):
    r = rng.uniform(0.025, 0.065)
    col = any_colour(rng)
    mat = rng.choice(mats["toy"]) if rng.random() < 0.4 else None
    return [part("sphere", [r], (0, 0, 0), rgba=col if mat is None else [1, 1, 1, 1], mat=mat)], "any"


def make_block(rng, mats):
    s = rng.uniform(0.0125, 0.03)
    col = any_colour(rng)
    mat = rng.choice(mats["toy"]) if rng.random() < 0.4 else None
    poses = [rot([1, 0, 0], a) for a in (0, 90, 180, 270)] + [rot([0, 1, 0], a) for a in (90, 270)]
    return [part("box", [s, s, s], rgba=col if mat is None else [1, 1, 1, 1], mat=mat)], poses


def make_cup(rng, mats):
    R, hh = rng.uniform(0.032, 0.048), rng.uniform(0.035, 0.055)
    col = [0.93, 0.93, 0.9, 1] if rng.random() < 0.4 else any_colour(rng)
    inside = [0.25, 0.15, 0.08, 1] if rng.random() < 0.5 else [c * 0.55 for c in col[:3]] + [1]
    t = rng.uniform(0.004, 0.006)
    hy, z0, z1 = R + rng.uniform(0.014, 0.024), hh * 2 * 0.25, hh * 2 * 0.8
    ps = [part("cylinder", [R, hh], (0, 0, hh), rgba=col),
          part("cylinder", [R * 0.88, 0.0008], (0, 0, 2 * hh + 0.0003), rgba=inside),
          capsule((0, R - 0.004, z1), (0, hy, z1), t, col),
          capsule((0, hy, z1), (0, hy, z0), t, col),
          capsule((0, hy, z0), (0, R - 0.004, z0), t, col)]
    return ps, [np.array([1.0, 0, 0, 0])] * 9 + [rot([1, 0, 0], 90)]


def make_duck(rng, mats):
    a = rng.uniform(0.03, 0.05)
    b, c = a * rng.uniform(0.7, 0.85), a * rng.uniform(0.55, 0.7)
    rh = a * rng.uniform(0.4, 0.5)
    col = hsv(rng.uniform(0.12, 0.16), rng.uniform(0.75, 1), rng.uniform(0.85, 1)) if rng.random() < 0.75 \
        else any_colour(rng)
    beak = hsv(rng.uniform(0.03, 0.08), 1, 1)
    hx, hz = 0.45 * a, 2 * c + 0.6 * rh
    ps = [part("ellipsoid", [a, b, c], (0, 0, c), rgba=col),
          part("sphere", [rh], (hx, 0, hz), rgba=col),
          part("ellipsoid", [0.5 * rh, 0.38 * rh, 0.16 * rh], (hx + 0.95 * rh, 0, hz - 0.1 * rh), rgba=beak),
          part("sphere", [0.12 * rh], (hx + 0.75 * rh, 0.45 * rh, hz + 0.25 * rh), rgba=[0.02, 0.02, 0.02, 1]),
          part("sphere", [0.12 * rh], (hx + 0.75 * rh, -0.45 * rh, hz + 0.25 * rh), rgba=[0.02, 0.02, 0.02, 1]),
          part("ellipsoid", [0.3 * a, 0.3 * b, 0.15 * a], (-0.9 * a, 0, 1.45 * c), rot([0, 1, 0], -30), rgba=col)]
    return ps, [np.array([1.0, 0, 0, 0])] * 8 + [rot([1, 0, 0], 90)]


def make_book(rng, mats):
    lx, wy, t = rng.uniform(0.065, 0.12), rng.uniform(0.05, 0.085), rng.uniform(0.006, 0.02)
    col = any_colour(rng, sat=(0.2, 1.0), val=(0.2, 0.95))
    mat = rng.choice(mats["photo"] + mats["toy"]) if rng.random() < 0.5 else None
    cover = dict(rgba=col if mat is None else [1, 1, 1, 1], mat=mat)
    pages = [0.92, 0.9, 0.82, 1]
    c = 0.0012
    ps = [part("box", [lx, wy, c / 2], (0, 0, t - c / 2), **cover),
          part("box", [lx, wy, c / 2], (0, 0, -t + c / 2), **cover),
          part("box", [lx - 0.0015, wy - 0.002, t - c], (0.0015, 0, 0), rgba=pages),
          part("box", [c / 2, wy, t], (-lx + c / 2, 0, 0), **cover)]
    return ps, [np.array([1.0, 0, 0, 0])] * 6 + [rot([1, 0, 0], 180), rot([1, 0, 0], 90), rot([0, 1, 0], 90)]


def make_bottle(rng, mats):
    R, hb = rng.uniform(0.028, 0.045), rng.uniform(0.05, 0.09)
    if rng.random() < 0.4:
        col = hsv(rng.uniform(0.3, 0.6), rng.uniform(0, 0.3), rng.uniform(0.7, 1), rng.uniform(0.35, 0.6))
    else:
        col = any_colour(rng)
    nh = rng.uniform(0.01, 0.02)
    z_sh = 2 * hb
    ps = [part("cylinder", [R, hb], (0, 0, hb), rgba=col),
          part("ellipsoid", [R, R, 0.5 * R], (0, 0, z_sh), rgba=col),
          part("cylinder", [0.4 * R, nh], (0, 0, z_sh + 0.4 * R + nh), rgba=col),
          part("cylinder", [0.46 * R, 0.008], (0, 0, z_sh + 0.4 * R + 2 * nh + 0.006), rgba=any_colour(rng))]
    if rng.random() < 0.7:
        lab = rng.choice(mats["photo"] + mats["toy"]) if rng.random() < 0.5 else None
        ps.append(part("cylinder", [R + 0.0006, hb * rng.uniform(0.25, 0.45)], (0, 0, hb),
                       rgba=any_colour(rng) if lab is None else [1, 1, 1, 1], mat=lab))
    return ps, [np.array([1.0, 0, 0, 0])] * 3 + [rot([1, 0, 0], 90)]


def make_teddy(rng, mats):
    s = rng.uniform(0.04, 0.10)
    if rng.random() < 0.7:
        col = hsv(rng.uniform(0.05, 0.1), rng.uniform(0.3, 0.7), rng.uniform(0.3, 0.85))
    else:
        col = any_colour(rng, sat=(0.2, 0.7), val=(0.5, 1))
    light = [min(1, c * 1.35 + 0.1) for c in col[:3]] + [1]
    blk = [0.03, 0.02, 0.02, 1]
    ps = [part("ellipsoid", [0.5 * s, 0.45 * s, 0.6 * s], (0, 0, 0.6 * s), rgba=col),
          part("sphere", [0.42 * s], (0.02 * s, 0, 1.5 * s), rgba=col),
          part("sphere", [0.14 * s], (0, 0.3 * s, 1.85 * s), rgba=col),
          part("sphere", [0.14 * s], (0, -0.3 * s, 1.85 * s), rgba=col),
          part("ellipsoid", [0.18 * s, 0.2 * s, 0.15 * s], (0.38 * s, 0, 1.42 * s), rgba=light),
          part("sphere", [0.05 * s], (0.36 * s, 0.14 * s, 1.6 * s), rgba=blk),
          part("sphere", [0.05 * s], (0.36 * s, -0.14 * s, 1.6 * s), rgba=blk),
          part("sphere", [0.05 * s], (0.55 * s, 0, 1.47 * s), rgba=blk),
          capsule((0.1 * s, 0.38 * s, 0.9 * s), (0.35 * s, 0.5 * s, 0.55 * s), 0.12 * s, col),
          capsule((0.1 * s, -0.38 * s, 0.9 * s), (0.35 * s, -0.5 * s, 0.55 * s), 0.12 * s, col),
          capsule((0.05 * s, 0.22 * s, 0.15 * s), (0.45 * s, 0.25 * s, 0.13 * s), 0.14 * s, col),
          capsule((0.05 * s, -0.22 * s, 0.15 * s), (0.45 * s, -0.25 * s, 0.13 * s), 0.14 * s, col)]
    return ps, [np.array([1.0, 0, 0, 0])] * 4 + [rot([0, 1, 0], -90)]


def make_banana(rng, mats):
    L, Rc = rng.uniform(0.15, 0.21), rng.uniform(0.12, 0.25)
    r = rng.uniform(0.014, 0.02)
    u = rng.random()
    if u < 0.7:
        col = hsv(rng.uniform(0.12, 0.16), rng.uniform(0.7, 0.95), rng.uniform(0.8, 1))
    elif u < 0.9:
        col = hsv(rng.uniform(0.17, 0.22), rng.uniform(0.6, 0.9), rng.uniform(0.6, 0.9))
    else:
        col = hsv(rng.uniform(0.07, 0.11), rng.uniform(0.5, 0.8), rng.uniform(0.4, 0.7))
    tip = [0.25, 0.17, 0.08, 1]
    span = L / Rc
    n = 5
    ang = np.linspace(-span / 2, span / 2, n + 1)
    pts = [np.array([Rc * math.sin(a), Rc * (1 - math.cos(a)), 0.0]) for a in ang]
    ps = []
    for i in range(n):
        rr = r * (0.7 if i in (0, n - 1) else 1.0)
        ps.append(capsule(pts[i], pts[i + 1], rr, col))
    for p, q in ((pts[0], pts[1]), (pts[-1], pts[-2])):
        d = (q - p) / np.linalg.norm(q - p)
        ps.append(capsule(p - d * 0.004, p + d * 0.006, r * 0.45, tip))
    return ps, [np.array([1.0, 0, 0, 0])] * 3 + [rot([1, 0, 0], 70)]


def make_car(rng, mats):
    L = rng.uniform(0.06, 0.15)
    col = any_colour(rng, sat=(0.6, 1))
    win = [0.15, 0.2, 0.3, 1] if rng.random() < 0.7 else col
    wr = 0.11 * L
    zb = wr * 0.8 + 0.1 * L
    ps = [part("box", [0.5 * L, 0.22 * L, 0.1 * L], (0, 0, zb), rgba=col),
          part("box", [0.25 * L, 0.2 * L, 0.09 * L], (-0.05 * L, 0, zb + 0.19 * L), rgba=win)]
    for sx in (0.3, -0.3):
        for sy in (0.22, -0.22):
            ps.append(part("cylinder", [wr, 0.035 * L], (sx * L, sy * L, wr), rot([1, 0, 0], 90),
                           rgba=[0.05, 0.05, 0.05, 1]))
    return ps, [np.array([1.0, 0, 0, 0])] * 9 + [rot([1, 0, 0], 180)]


def make_phone(rng, mats):
    lx, wy, t = rng.uniform(0.065, 0.083), rng.uniform(0.032, 0.039), rng.uniform(0.0035, 0.0045)
    u = rng.random()
    body = [0.03, 0.03, 0.035, 1] if u < 0.6 else ([0.92, 0.92, 0.92, 1] if u < 0.75 else any_colour(rng))
    on = rng.random() < 0.5
    scr_mat = rng.choice(mats["photo"]) if on and rng.random() < 0.5 else None
    scr = ([1, 1, 1, 1] if scr_mat else any_colour(rng, val=(0.7, 1))) if on else [0.02, 0.02, 0.03, 1]
    ps = [part("box", [lx, wy, t], (0, 0, 0), rgba=body),
          part("box", [lx - 0.004, wy - 0.003, 0.0002], (0, 0, t + 0.0002), rgba=scr, mat=scr_mat)]
    return ps, [np.array([1.0, 0, 0, 0])] * 7 + [rot([1, 0, 0], 180)] * 2


MAKERS = dict(ball=make_ball, block=make_block, cup=make_cup, duck=make_duck, book=make_book,
              bottle=make_bottle, teddy=make_teddy, banana=make_banana, car=make_car, phone=make_phone)

GEOM = dict(sphere=mujoco.mjtGeom.mjGEOM_SPHERE, ellipsoid=mujoco.mjtGeom.mjGEOM_ELLIPSOID,
            box=mujoco.mjtGeom.mjGEOM_BOX, capsule=mujoco.mjtGeom.mjGEOM_CAPSULE,
            cylinder=mujoco.mjtGeom.mjGEOM_CYLINDER)


def _size3(p):
    s = list(p["size"]) + [0, 0]
    return s[:3]


# ---------------------------------------------------------------------------- camera faults
def camera_effects(img, rng, strength=1.0):
    """what a cheap camera does to a perfect picture (img uint8 RGB)"""
    x = img.astype(np.float32) / 255.0
    # auto exposure: the camera's gain brings the mean towards a target, up to a limit;
    # a dark room ends up dim and noisy, as on the real OV5647
    gain = float(np.clip(rng.uniform(0.3, 0.55) / max(float(x.mean()), 1e-3), 0.6, 4.0))
    x = x * gain * rng.uniform(0.75, 1.3) ** strength                 # exposure error
    x = x * (1 + rng.uniform(-0.12, 0.12, 3) * strength)              # white balance
    x = np.clip(x, 0, 1) ** rng.uniform(0.8, 1.25)                    # gamma
    h, w = x.shape[:2]
    if rng.random() < 0.6:                                            # vignetting
        yy, xx = np.mgrid[0:h, 0:w]
        rr = ((xx - w / 2) / (w / 2)) ** 2 + ((yy - h / 2) / (h / 2)) ** 2
        x = x * (1 - rng.uniform(0, 0.35) * strength * rr[..., None] / 2)
    u = rng.random()
    if u < 0.3:                                                       # out of focus
        s = rng.uniform(0.3, 1.2) * strength * w / 160
        x = cv2.GaussianBlur(x, (0, 0), s)
    elif u < 0.5:                                                     # moving head
        n = int(rng.integers(2, 6) * w / 160)
        k = np.zeros((n, n), np.float32)
        a = rng.uniform(0, math.pi)
        for i in range(n):
            t = i - (n - 1) / 2
            xi, yi = int(round((n - 1) / 2 + t * math.cos(a))), int(round((n - 1) / 2 + t * math.sin(a)))
            k[yi, xi] = 1
        x = cv2.filter2D(x, -1, k / k.sum())
    noise = rng.uniform(0.003, 0.02) * strength * gain ** 0.5
    x = x + rng.normal(0, 1, x.shape).astype(np.float32) * (noise + 0.02 * np.sqrt(np.clip(x, 0, 1)) * strength)
    out = (np.clip(x, 0, 1) * 255 + 0.5).astype(np.uint8)
    if rng.random() < 0.3:                                            # compression
        ok, buf = cv2.imencode(".jpg", out[:, :, ::-1], [cv2.IMWRITE_JPEG_QUALITY, int(rng.integers(35, 95))])
        out = cv2.imdecode(buf, cv2.IMREAD_COLOR)[:, :, ::-1]
    return np.ascontiguousarray(out)


# ---------------------------------------------------------------------------- the room
class Room:
    """one random room with PIP's eye in it; take many shots, moving things between shots"""

    def __init__(self, rng, split="train", per_class=(1, 2), size=(W, H), ss=2, people=None):
        self.rng, self.split, self.size, self.ss = rng, split, size, ss
        spec = mujoco.MjSpec()
        spec.visual.global_.offwidth = max(FULL_W, size[0] * ss)
        spec.visual.global_.offheight = max(FULL_H, size[1] * ss)
        spec.visual.quality.shadowsize = 1024
        spec.stat.extent = 3.0                   # near clip 9 mm, far clip 30 m
        spec.visual.map.znear = 0.003
        spec.visual.map.zfar = 10.0
        self.mats = self._textures(spec)
        wb = spec.worldbody
        floor_mat = rng.choice(self.mats["floor"])
        wb.add_geom(name="floor", type=mujoco.mjtGeom.mjGEOM_PLANE, size=[8, 8, 0.1], material=floor_mat)
        self.static_bodies = 0
        self._walls(wb)
        self._clutter(wb, people)
        # the toys
        self.toys = []
        for kind in CLASSES:
            for _ in range(int(rng.integers(per_class[0], per_class[1] + 1))):
                parts, poses = MAKERS[kind](rng, self.mats)
                name = f"toy{len(self.toys)}"
                b = wb.add_body(name=name, mocap=True, pos=[0, 0, -20 - len(self.toys)])
                for i, p in enumerate(parts):
                    g = b.add_geom(name=f"{name}_{i}", type=GEOM[p["kind"]], size=_size3(p), pos=p["pos"],
                                   quat=p["quat"], rgba=p["rgba"], contype=0, conaffinity=0)
                    if p["mat"] is not None:
                        g.material = p["mat"]
                    g.group = 1
                self.toys.append(dict(kind=kind, cls=CLASSES.index(kind), name=name, parts=parts, poses=poses,
                                      reach=reach(parts)))
        eye = wb.add_body(name="eye", mocap=True, pos=[0, 0, 0.25])
        eye.add_camera(name="eye", fovy=FOVY)
        self._lights(wb)
        self.m = spec.compile()
        self.d = mujoco.MjData(self.m)
        mujoco.mj_forward(self.m, self.d)      # place every wall and piece of furniture, so ray() sees them
        #                                        before the first picture is taken
        self.eye_mocap = self.m.body("eye").mocapid[0]
        for t in self.toys:
            bid = self.m.body(t["name"]).id
            t["body"], t["mocap"] = bid, self.m.body(t["name"]).mocapid[0]
        self.geom_toy = np.full(self.m.ngeom, -1)
        for i, t in enumerate(self.toys):
            self.geom_toy[self.m.geom_bodyid == t["body"]] = i
        self.base_light = self.m.light_diffuse.copy()
        self._renderers = {}
        self.cam = None

    # -------------------------------------------------------------- building
    def _textures(self, spec):
        rng = self.rng
        mats = {"floor": [], "wall": [], "toy": [], "photo": []}
        n = 0

        def material(tex, repeat, kind, rgba=(1, 1, 1, 1), uniform=True):
            nonlocal n
            mname = f"m{n}"
            n += 1
            m = spec.add_material(name=mname)
            m.textures[mujoco.mjtTextureRole.mjTEXROLE_RGB] = tex
            m.texrepeat = list(repeat)
            m.texuniform = uniform
            m.rgba = list(rgba)
            m.specular = float(rng.uniform(0, 0.5))
            m.shininess = float(rng.uniform(0, 0.6))
            mats[kind].append(mname)

        builtin = [mujoco.mjtBuiltin.mjBUILTIN_CHECKER, mujoco.mjtBuiltin.mjBUILTIN_GRADIENT,
                   mujoco.mjtBuiltin.mjBUILTIN_FLAT]
        for i in range(10):
            tname = f"b{i}"
            t = spec.add_texture(name=tname, type=mujoco.mjtTexture.mjTEXTURE_2D, width=128, height=128)
            t.builtin = builtin[i % 3]
            c1 = any_colour(rng, sat=(0, 0.9), val=(0.2, 1))
            c2 = any_colour(rng, sat=(0, 0.9), val=(0.1, 1)) if rng.random() < 0.7 else \
                [min(1, c * rng.uniform(0.6, 1.2)) for c in c1]
            t.rgb1, t.rgb2 = c1[:3], c2[:3]
            if rng.random() < 0.5:
                t.mark = mujoco.mjtMark.mjMARK_RANDOM
                t.random = float(rng.uniform(0.01, 0.3))
                t.markrgb = any_colour(rng)[:3]
            kind = ["floor", "wall", "toy"][i % 3]
            rep = (rng.uniform(1, 8), rng.uniform(1, 8)) if kind != "toy" else (rng.uniform(1, 4),) * 2
            material(tname, rep, kind, uniform=kind != "toy")
        names = PHOTOS["test" if self.split == "test" else "train"]
        for i, name in enumerate(rng.choice(names, size=min(5, len(names)), replace=False)):
            img = photo(str(name), 128)
            if rng.random() < 0.5:
                img = np.ascontiguousarray(np.rot90(img, int(rng.integers(1, 4))))
            if rng.random() < 0.3:
                img = np.ascontiguousarray(255 - img)
            tname = f"p{i}"
            t = spec.add_texture(name=tname, type=mujoco.mjtTexture.mjTEXTURE_2D, width=128, height=128,
                                 nchannel=3)
            t.data = img.tobytes()
            for kind in ("floor", "wall", "photo"):
                material(tname, (rng.uniform(0.5, 6), rng.uniform(0.5, 6)) if kind != "photo" else (1, 1),
                         kind, uniform=kind != "photo")
        return mats

    def _box(self, wb, size, pos, quat=(1, 0, 0, 0), rgba=None, mat=None, name=None):
        g = wb.add_geom(type=mujoco.mjtGeom.mjGEOM_BOX, size=list(size), pos=list(pos), quat=list(quat),
                        contype=0, conaffinity=0)
        if name:
            g.name = name
        if mat is not None:
            g.material = mat
        g.rgba = list(rgba) if rgba is not None else [1, 1, 1, 1]
        return g

    def _walls(self, wb):
        rng = self.rng
        # a room 1.2 - 5 m across, PIP somewhere inside; walls on all four sides
        half = rng.uniform(0.6, 2.5, 2)
        for ax in (0, 1):
            for sgn in (-1, 1):
                pos = [0.0, 0.0, 1.25]
                pos[ax] = sgn * half[ax]
                size = [0.03, 0.03, 1.25]
                size[1 - ax] = half[1 - ax] + 0.03
                mat = rng.choice(self.mats["wall"]) if rng.random() < 0.7 else None
                col = dull_colour(rng) if mat is None else [1, 1, 1, 1]
                self._box(wb, size, pos, rgba=col, mat=mat)
                if rng.random() < 0.5:                      # skirting board
                    sz = list(size)
                    sz[ax] = 0.035
                    sz[2] = 0.04
                    p = list(pos)
                    p[ax] = sgn * (half[ax] - 0.03)
                    p[2] = 0.04
                    self._box(wb, sz, p, rgba=dull_colour(rng))
        self.half = half

    def _clutter(self, wb, people):
        rng = self.rng
        hx, hy = self.half
        self.keepout = []                                   # floor rectangles toys can't use

        def spot(margin=0.1):
            return np.array([rng.uniform(-hx + margin, hx - margin), rng.uniform(-hy + margin, hy - margin)])

        for _ in range(int(rng.integers(0, 3))):            # rugs
            p = spot(0.3)
            mat = rng.choice(self.mats["floor"] + self.mats["photo"])
            self._box(wb, [rng.uniform(0.3, 0.9), rng.uniform(0.2, 0.7), 0.002], [p[0], p[1], 0.002],
                      rot([0, 0, 1], rng.uniform(0, 180)), mat=mat)
        for _ in range(int(rng.integers(0, 4))):            # furniture: a big box on legs or on the floor
            p = spot(0.2)
            sx, sy, sz = rng.uniform(0.12, 0.45), rng.uniform(0.12, 0.35), rng.uniform(0.12, 0.4)
            q = rot([0, 0, 1], rng.uniform(0, 180))
            mat = rng.choice(self.mats["wall"] + self.mats["photo"]) if rng.random() < 0.5 else None
            col = dull_colour(rng) if mat is None else [1, 1, 1, 1]
            legs = rng.random() < 0.5
            z0 = rng.uniform(0.08, 0.4) if legs else 0.0
            self._box(wb, [sx, sy, sz], [p[0], p[1], z0 + sz], q, rgba=col, mat=mat)
            R = mat_from_quat(q)
            if legs:
                lc = dull_colour(rng)
                for ex in (-1, 1):
                    for ey in (-1, 1):
                        c = p + (R @ np.array([ex * (sx - 0.03), ey * (sy - 0.03), 0]))[:2]
                        wb.add_geom(type=mujoco.mjtGeom.mjGEOM_CYLINDER, size=[rng.uniform(0.01, 0.025), z0 / 2, 0],
                                    pos=[c[0], c[1], z0 / 2], rgba=lc, contype=0, conaffinity=0)
            self.keepout.append((p, max(sx, sy) + 0.05))
        for _ in range(int(rng.integers(0, 6))):            # small things that are none of PIP's toys
            p = spot(0.1)
            u = rng.random()
            col = any_colour(rng) if rng.random() < 0.5 else dull_colour(rng)
            q = rot([0, 0, 1], rng.uniform(0, 180))
            if u < 0.25:      # pen, pencil, remote: a long thin stick
                ln, th = rng.uniform(0.06, 0.12), rng.uniform(0.004, 0.012)
                self._box(wb, [ln, th, th], [p[0], p[1], th], q, rgba=col)
            elif u < 0.45:    # plate, coaster
                r = rng.uniform(0.04, 0.13)
                wb.add_geom(type=mujoco.mjtGeom.mjGEOM_CYLINDER, size=[r, 0.003, 0], pos=[p[0], p[1], 0.003],
                            rgba=col, contype=0, conaffinity=0)
            elif u < 0.6:     # cardboard box
                s = rng.uniform(0.08, 0.2, 3)
                self._box(wb, s, [p[0], p[1], s[2]], q,
                          rgba=hsv(rng.uniform(0.07, 0.1), rng.uniform(0.3, 0.6), rng.uniform(0.5, 0.8))
                          if rng.random() < 0.6 else col)
                self.keepout.append((p, float(max(s[:2])) + 0.03))
            elif u < 0.75:    # cushion
                s = [rng.uniform(0.12, 0.22), rng.uniform(0.12, 0.2), rng.uniform(0.04, 0.07)]
                wb.add_geom(type=mujoco.mjtGeom.mjGEOM_ELLIPSOID, size=s, pos=[p[0], p[1], s[2]],
                            quat=q, rgba=col, contype=0, conaffinity=0)
                self.keepout.append((p, s[0]))
            elif u < 0.88:    # cable
                pts = [np.array([p[0], p[1], 0.003])]
                a = rng.uniform(0, 2 * math.pi)
                for _ in range(int(rng.integers(3, 8))):
                    a += rng.normal(0, 0.6)
                    pts.append(pts[-1] + 0.08 * np.array([math.cos(a), math.sin(a), 0]))
                cc = [0.05, 0.05, 0.05, 1] if rng.random() < 0.6 else [0.9, 0.9, 0.9, 1]
                for p0, p1 in zip(pts[:-1], pts[1:]):
                    pos, qq, hl = along(p0, p1)
                    wb.add_geom(type=mujoco.mjtGeom.mjGEOM_CAPSULE, size=[0.003, hl, 0], pos=pos, quat=qq,
                                rgba=cc, contype=0, conaffinity=0)
            else:             # slipper
                s = [rng.uniform(0.11, 0.14), rng.uniform(0.04, 0.05), rng.uniform(0.02, 0.035)]
                wb.add_geom(type=mujoco.mjtGeom.mjGEOM_ELLIPSOID, size=s, pos=[p[0], p[1], s[2]], quat=q,
                            rgba=col, contype=0, conaffinity=0)
        if people if people is not None else rng.random() < 0.3:      # someone's legs
            p = spot(0.25)
            trousers = [[0.15, 0.2, 0.4, 1], [0.1, 0.1, 0.1, 1], [0.5, 0.5, 0.5, 1], [0.6, 0.5, 0.35, 1]][
                int(rng.integers(0, 4))]
            a = rng.uniform(0, 2 * math.pi)
            for side in (-1, 1):
                c = p + side * 0.1 * np.array([math.cos(a), math.sin(a)])
                r = rng.uniform(0.045, 0.065)
                wb.add_geom(type=mujoco.mjtGeom.mjGEOM_CAPSULE, size=[r, 0.4, 0], pos=[c[0], c[1], 0.48],
                            rgba=trousers, contype=0, conaffinity=0)
                f = c + 0.07 * np.array([-math.sin(a), math.cos(a)])
                self._box(wb, [0.05, 0.13, 0.035], [f[0], f[1], 0.035], rot([0, 0, 1], math.degrees(a)),
                          rgba=dull_colour(rng))
            self.keepout.append((p, 0.25))

    def _lights(self, wb):
        rng = self.rng
        for i in range(int(rng.integers(1, 4))):
            warm = rng.uniform(-1, 1)
            tint = np.array([1 + 0.15 * warm, 1.0, 1 - 0.2 * warm])
            if self.split == "test" and rng.random() < 0.3:
                tint = np.array(any_colour(rng, sat=(0.2, 0.5), val=(1, 1))[:3])
            k = rng.uniform(0.45, 1.0)
            l = wb.add_light(pos=[rng.uniform(-2, 2), rng.uniform(-2, 2), rng.uniform(1.2, 2.5)],
                             dir=[rng.uniform(-0.5, 0.5), rng.uniform(-0.5, 0.5), -1],
                             diffuse=list(np.clip(tint * k, 0, 1)), specular=[0.2, 0.2, 0.2],
                             castshadow=bool(rng.random() < 0.4))
            l.type = mujoco.mjtLightType.mjLIGHT_DIRECTIONAL if rng.random() < 0.4 else mujoco.mjtLightType.mjLIGHT_SPOT
            l.cutoff = float(rng.uniform(40, 80))
            l.attenuation = [1, 0, 0]

    # -------------------------------------------------------------- camera
    def renderer(self, size):
        if size not in self._renderers:
            self._renderers[size] = mujoco.Renderer(self.m, size[1], size[0])
        return self._renderers[size]

    def set_eye(self, pos, yaw, pitch, roll=0.0):
        """PIP's eye at pos, looking along heading yaw (rad) and pitch (rad, + up)"""
        f = np.array([math.cos(pitch) * math.cos(yaw), math.cos(pitch) * math.sin(yaw), math.sin(pitch)])
        x = np.cross(f, [0, 0, 1])
        x /= np.linalg.norm(x)
        y = np.cross(-f, x)
        R = np.stack([x, y, -f], 1)
        if roll:
            R = mat_from_quat(rot(f, math.degrees(roll))) @ R
        self.d.mocap_pos[self.eye_mocap] = pos
        self.d.mocap_quat[self.eye_mocap] = quat_from_mat(R)
        self.cam = dict(pos=np.asarray(pos, float), R=R)

    def pixel_ray(self, u, v, w, h):
        """world direction through pixel (u, v) of a w x h picture"""
        f = FOCAL_FULL * w / FULL_W
        R = self.cam["R"]
        dc = np.array([(u - w / 2 + 0.5) / f, -(v - h / 2 + 0.5) / f, -1.0])
        dw = R @ dc
        return dw / np.linalg.norm(dw)

    def project(self, P, w, h):
        """pixel (u, v) and depth of world point P in a w x h picture"""
        f = FOCAL_FULL * w / FULL_W
        R = self.cam["R"]
        pc = R.T @ (np.asarray(P, float) - self.cam["pos"])
        z = -pc[2]
        return w / 2 - 0.5 + f * pc[0] / z, h / 2 - 0.5 - f * pc[1] / z, z

    def ray(self, p, d, toys=True):
        """distance along unit direction d from p to the first surface (None if nothing)"""
        gid = np.array([-1], dtype=np.int32)
        mask = np.array([1, 1, 0, 0, 0, 0], dtype=np.uint8) if toys else np.array([1, 0, 0, 0, 0, 0], np.uint8)
        dist = mujoco.mj_ray(self.m, self.d, np.asarray(p, float), np.asarray(d, float), mask, 1, -1, gid)
        return (dist if dist >= 0 else None), int(gid[0])

    # -------------------------------------------------------------- arranging a shot
    def random_eye(self, held=None):
        rng = self.rng
        hx, hy = self.half
        pos = np.array([rng.uniform(-hx * 0.6, hx * 0.6), rng.uniform(-hy * 0.6, hy * 0.6), 0.0])
        for _ in range(50):           # not inside the furniture
            if all(np.linalg.norm(pos[:2] - c) > r + 0.12 for c, r in self.keepout):
                break
            pos[:2] = [rng.uniform(-hx * 0.6, hx * 0.6), rng.uniform(-hy * 0.6, hy * 0.6)]
        held = rng.random() < 0.08 if held is None else held
        pos[2] = rng.uniform(0.5, 1.1) if held else rng.uniform(0.17, 0.30)
        pitch = math.radians(rng.uniform(-50, 0) if held else rng.uniform(-38, 12))
        self.set_eye(pos, rng.uniform(-math.pi, math.pi), pitch, math.radians(rng.normal(0, 3)))

    def hide_toys(self):
        for i, t in enumerate(self.toys):
            self.d.mocap_pos[t["mocap"]] = [0, 0, -20 - i]

    def place(self, t, xy, yaw, pose=None):
        rng = self.rng
        if pose is None:
            if isinstance(t["poses"], str):
                q = rng.normal(size=4)
                pose = q / np.linalg.norm(q)
            else:
                pose = t["poses"][int(rng.integers(0, len(t["poses"])))]
        q = qmul(rot([0, 0, 1], math.degrees(yaw)), pose)
        z = -min_z(t["parts"], q)
        self.d.mocap_pos[t["mocap"]] = [xy[0], xy[1], z + 0.0005]
        self.d.mocap_quat[t["mocap"]] = q

    def scatter(self, n=None, kinds=None):
        """put n random toys where the eye can see them; returns the toy indices used"""
        rng = self.rng
        self.hide_toys()
        if n is None:
            n = int(rng.choice([0, 1, 1, 1, 2, 2, 2, 3, 3, 4]))
        mujoco.mj_kinematics(self.m, self.d)
        used, spots = [], []
        w, h = 320, 240
        for _ in range(n * 8):
            if len(used) >= n:
                break
            choices = [i for i, t in enumerate(self.toys) if i not in used and (kinds is None or t["kind"] in kinds)]
            if not choices:
                break
            i = int(rng.choice(choices))
            t = self.toys[i]
            u, v = rng.uniform(-0.1 * w, 1.1 * w), rng.uniform(0.1 * h, 1.05 * h)
            d = self.pixel_ray(u, v, w, h)
            if d[2] >= -0.02:
                continue
            dist, gid = self.ray(self.cam["pos"], d, toys=False)
            if dist is None:
                continue
            P = self.cam["pos"] + dist * d
            if P[2] > 0.01 or dist > 2.6 or dist < 0.1:
                continue
            xy = P[:2]
            if abs(xy[0]) > self.half[0] - t["reach"] - 0.03 or abs(xy[1]) > self.half[1] - t["reach"] - 0.03:
                continue
            if any(np.linalg.norm(xy - c) < r + t["reach"] for c, r in self.keepout):
                continue
            if any(np.linalg.norm(xy - c) < r + t["reach"] + 0.01 for c, r in spots):
                continue
            if np.linalg.norm(xy - self.cam["pos"][:2]) < t["reach"] + 0.08:
                continue
            self.place(t, xy, rng.uniform(-math.pi, math.pi))
            used.append(i)
            spots.append((xy, t["reach"]))
        return used

    def relight(self):
        """dim, brighten or tint the lights between shots"""
        rng = self.rng
        k = rng.uniform(0.5, 1.5) if rng.random() < 0.9 else rng.uniform(0.1, 0.4)
        self.m.light_diffuse[:] = np.clip(self.base_light * k * rng.uniform(0.85, 1.15, self.base_light.shape), 0, 1)
        a = rng.uniform(0.2, 0.5) * min(k, 1.0)
        self.m.vis.headlight.ambient[:] = [a, a, a]
        self.m.vis.headlight.diffuse[:] = [rng.uniform(0.1, 0.4) * min(k, 1.0)] * 3
        self.dark = k < 0.4

    # -------------------------------------------------------------- pictures
    def render(self, size=None, seg=False, depth=False):
        size = size or (self.size[0] * self.ss, self.size[1] * self.ss)
        mujoco.mj_forward(self.m, self.d)
        r = self.renderer(size)
        r.update_scene(self.d, camera="eye")
        out = {"rgb": r.render().copy()}
        if seg:
            r.enable_segmentation_rendering()
            r.update_scene(self.d, camera="eye")
            out["seg"] = r.render()[..., 0].copy()
            r.disable_segmentation_rendering()
        if depth:
            r.enable_depth_rendering()
            r.update_scene(self.d, camera="eye")
            out["depth"] = r.render().copy()
            r.disable_depth_rendering()
        return out

    def boxes(self, seg, scale=1.0, min_px=12):
        """[(cls, x0, y0, x1, y1, pixels, cut)] for every toy that shows"""
        toy = np.where(seg >= 0, self.geom_toy[np.clip(seg, 0, None)], -1)
        out = []
        h, w = seg.shape
        for i in np.unique(toy):
            if i < 0:
                continue
            ys, xs = np.nonzero(toy == i)
            if len(ys) < min_px:
                continue
            x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
            cut = x0 == 0 or y0 == 0 or x1 == w or y1 == h
            out.append((self.toys[i]["cls"], x0 * scale, y0 * scale, x1 * scale, y1 * scale, len(ys), cut))
        return out

    def shot(self, n=None, effects=True, kinds=None):
        """one training picture: random eye, random toys, random light"""
        self.random_eye()
        self.relight()
        used = self.scatter(n, kinds)
        big = self.render(seg=True)
        img = cv2.resize(big["rgb"], self.size, interpolation=cv2.INTER_AREA)
        if effects:
            img = camera_effects(img, self.rng, 1.3 if self.split == "test" else 1.0)
        return dict(rgb=img, boxes=self.boxes(big["seg"], 1.0 / self.ss, min_px=12 * self.ss ** 2), used=used)

    def close(self):
        for r in self._renderers.values():
            try:
                r.close()
            except Exception:          # a renderer made on another thread can't be closed from this one;
                r._mjr_context = r._gl_context = None    # don't let it try again noisily at exit
        self._renderers = {}


def draw(img, boxes, colour=(255, 255, 0)):
    out = img.copy()
    for b in boxes:
        c, x0, y0, x1, y1 = b[:5]
        cv2.rectangle(out, (int(x0), int(y0)), (int(x1) - 1, int(y1) - 1), colour, 1)
        cv2.putText(out, CLASSES[int(c)], (int(x0), max(8, int(y0) - 2)), cv2.FONT_HERSHEY_PLAIN, 0.6, colour, 1)
    return out


if __name__ == "__main__":
    import time
    rng = np.random.default_rng(1)
    t0 = time.time()
    room = Room(rng)
    print("room built", round(time.time() - t0, 2), "s;", len(room.toys), "toys")
    tiles = []
    t0 = time.time()
    for i in range(16):
        s = room.shot()
        tiles.append(cv2.resize(draw(s["rgb"], s["boxes"]), (320, 240), interpolation=cv2.INTER_NEAREST))
    print("16 shots", round((time.time() - t0) / 16 * 1000), "ms each")
    room.close()
    grid = np.concatenate([np.concatenate(tiles[r * 4:(r + 1) * 4], 1) for r in range(4)], 0)
    cv2.imwrite(os.environ.get("OUT", "/tmp/visionsim.png"), grid[:, :, ::-1])
