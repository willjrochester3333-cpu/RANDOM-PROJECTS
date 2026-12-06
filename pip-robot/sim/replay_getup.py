"""
replay_getup.py - replay the get-ups that pip3d.py found on the Blender model.

  1. Clearance: poses the 3D model at every recorded instant (every 20 ms of each get-up) and
     tests every part against every part of the other joints (triangle-level BVH overlap, as in
     blender/check_clearance.py).  The physics model's collision shapes are simplified hulls,
     so this is the check, on the real parts, that no motion drives one part through another.
  2. --render: draws renders/pip_getup.png, a strip of key moments of each get-up.

    python replay_getup.py [--render] [--quick]                 (bpy module)
    blender --background --python replay_getup.py -- [--render]  (Blender app)

Reads getup_frames.json, which `python pip3d.py` writes.
"""
import os
import sys
import json
import math
import itertools

HERE = os.path.dirname(os.path.abspath(__file__)) if "__file__" in dir() else os.getcwd()
BL = os.path.normpath(os.path.join(HERE, "..", "blender"))
sys.path.insert(0, BL)

import bpy
from mathutils import Vector, Quaternion, Matrix
from mathutils.bvhtree import BVHTree
import build_pip as B

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
SOLID = {"shell", "trim", "eye", "servo", "horn", "bracket", "sole"}
REST_TORSO = Vector((0.0, 0.0, 94.3)) * B.MM          # torso bone head at rest (the MuJoCo torso origin)


def group(ob):
    b = ob.get("pip_bone", "")
    if b in ("head_pitch", "head_yaw", "jaw"):
        return "head"
    if b == "neck_pitch":
        return "neck"
    if b.startswith(("hip", "knee", "ankle")):
        return "leg" + b[-2:]
    if b.startswith("arm"):
        return "arm" + b[-2:]
    return "body"


def servo_of(name):
    """the servo a part belongs to, for servo internals that turn inside each other by design"""
    for suf in ("_spline", "_turret", "_horn", "_tabs", "_label"):
        if name.endswith(suf):
            return name[: -len(suf)]
    return name


def place(r, fr):
    """pose the Blender robot like a recorded MuJoCo state"""
    r.pose(**fr["q"])
    q = Quaternion(fr["quat"])
    r.rig.matrix_world = (Matrix.Translation(Vector(fr["pos"])) @ q.to_matrix().to_4x4()
                          @ Matrix.Translation(-REST_TORSO))
    bpy.context.view_layer.update()


class Clearance:
    def __init__(self, r):
        self.r = r
        self.obs = [o for o in bpy.data.objects if o.type == 'MESH' and o.get("pip_part") in SOLID
                    and o.name.startswith(r.name + "_") and not o.hide_render]
        self.base = set()

    def hits(self):
        dg = bpy.context.evaluated_depsgraph_get()
        T = []
        for o in self.obs:
            eo = o.evaluated_get(dg)
            me = eo.to_mesh()
            mw = eo.matrix_world
            vs = [mw @ v.co for v in me.vertices]
            lo = Vector([min(v[i] for v in vs) for i in range(3)])
            hi = Vector([max(v[i] for v in vs) for i in range(3)])
            T.append((o.name[len(self.r.name) + 1:], group(o), lo, hi,
                      BVHTree.FromPolygons(vs, [tuple(p.vertices) for p in me.polygons])))
            eo.to_mesh_clear()
        found = set()
        for (na, ga, la, ha, ta), (nb, gb, lb, hb, tb) in itertools.combinations(T, 2):
            if ga == gb or any(la[i] > hb[i] or lb[i] > ha[i] for i in range(3)):
                continue
            if servo_of(na) == servo_of(nb):
                continue
            if ta.overlap(tb):
                found.add(" x ".join(sorted((na, nb))))
        return found


def check_all(r, runs):
    c = Clearance(r)
    r.pose()
    r.rig.matrix_world = Matrix.Identity(4)
    bpy.context.view_layer.update()
    c.base = c.hits()
    print(f"{len(c.base)} contacts exist by design in the rest pose (ignored)")
    report = {}
    for name, run in runs.items():
        bad = {}
        for fr in run["frames"]:
            place(r, fr)
            for h in c.hits() - c.base:
                bad.setdefault(h, []).append(fr["t"])
        report[name] = {h: [min(ts), max(ts), len(ts)] for h, ts in bad.items()}
        print(f"{name}: {len(run['frames'])} poses, "
              + ("clear" if not bad else f"{len(bad)} part pairs touch: "
                 + "; ".join(f"{h} ({a:.2f}-{b:.2f} s)" for h, (a, b, _) in sorted(report[name].items()))))
    return report


def render_strip(runs, out, quick=False):
    import render_pip as R
    from PIL import Image, ImageDraw
    if quick:
        R.S.update(scale=0.4, sfac=0.25)
    R.WORK = os.path.join(out, "_work")
    os.makedirs(R.WORK, exist_ok=True)
    R.setup_render(R.SAMP(64), R.RES(2400, 600))
    R.studio()
    rows = []
    gap = 0.44                                         # m between robots in a row (PIP lying is ~0.3 m long)
    for name, run in runs.items():
        picks = run["keys"]
        # turn the whole row about the vertical so PIP lies side-on to the camera, head to the right
        up = Quaternion(run["frames"][0]["quat"]) @ Vector((0.0, 0.0, 1.0))
        yaw = Quaternion((0.0, 0.0, 1.0), -math.atan2(up.y, up.x))
        bots = []
        for i, t in enumerate(picks):
            fr = dict(min(run["frames"], key=lambda f: abs(f["t"] - t)))
            r = B.Robot(f"PIPg{len(rows)}{i}", "classic").build()
            fr["quat"] = list(yaw @ Quaternion(fr["quat"]))
            fr["pos"] = [gap * (i - (len(picks) - 1) / 2), 0.0, fr["pos"][2]]
            place(r, fr)
            r.set_lights(mood="neutral")
            bots.append((r, fr["t"]))
        width = gap * (len(picks) - 1) + 0.55
        dist = 1.39 * width                            # 50 mm lens: 39.6 deg across
        R.camera("Cam_getup", (0.0, -dist, 0.32), (0.0, 0.0, 0.08), lens=50)
        raw = os.path.join(R.WORK, f"getup_{len(rows)}.png")
        R.shoot(raw, R.SAMP(48), R.RES(2400, 440))
        img = Image.open(raw).convert("RGB")
        d = ImageDraw.Draw(img)
        k = R.S["scale"]
        res = img.size
        for r, t in bots:
            x = R.px(Vector(r.rig.matrix_world.translation) + REST_TORSO, res)[0]
            d.text((x, res[1] - 18 * k), f"{t:.1f} s", font=R.font(26 * k, True), fill=R.INK, anchor="ms")
        d.text((40 * k, 52 * k), run["title"], font=R.font(36 * k, True), fill=R.INK, anchor="ls")
        rows.append(img)
        for r, _ in bots:
            R.show_robot(r, False)
    W = max(im.size[0] for im in rows)
    sheet = Image.new("RGB", (W, sum(im.size[1] for im in rows)), R.BG)
    y = 0
    for im in rows:
        sheet.paste(im, (0, y))
        y += im.size[1]
    path = os.path.join(out, "pip_getup.png")
    sheet.save(path, optimize=True)
    print("  wrote", path)


def main():
    with open(os.path.join(HERE, "getup_frames.json")) as f:
        runs = json.load(f)
    B.clear_scene()
    if "--render" in ARGS:
        render_strip(runs, os.path.normpath(os.path.join(HERE, "..", "renders")), quick="--quick" in ARGS)
        B.clear_scene()
    r = B.Robot("PIP").build()
    report = check_all(r, runs)
    with open(os.path.join(HERE, "getup_clearance.json"), "w") as f:
        json.dump(report, f, indent=1)


main()
