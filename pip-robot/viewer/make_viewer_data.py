"""Make the data files of the 3D viewer (viewer/index.html) from the Blender model.

Writes, next to this script (or into --out DIR):
  pip_data.json     joint axes, pose presets, mood colours, the spare-bay box, and test positions
                    of one part per joint for three poses (to check the viewer's posing)
  oled/<mood>.png   the OLED screen of each mood
  img/<name>.jpg    the gallery pictures, made from ../renders/

The viewer loads ../blender/pip.glb, which render_pip.py exports.  Run render_pip.py first if
the model changed, then this script, from any folder:

  python make_viewer_data.py                                     (bpy module)
  blender --background --python make_viewer_data.py              (Blender app)
"""
import os
import sys
import json

HERE = os.path.dirname(os.path.abspath(__file__)) if "__file__" in dir() else os.getcwd()
BL = os.path.normpath(os.path.join(HERE, "..", "blender"))
RENDERS = os.path.normpath(os.path.join(HERE, "..", "renders"))
sys.path.insert(0, BL)

import bpy
import numpy as np
from mathutils import Vector
from PIL import Image
import build_pip as B
import render_pip as R

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
OUT = os.path.abspath(ARGS[ARGS.index("--out") + 1]) if "--out" in ARGS else HERE
PICS = ("hero", "design_sheet", "xray", "poses", "moods", "depth", "somersault", "squad")
TEST_POSES = ("Wave", "Nap", "Look Down")

B.clear_scene()
r = B.Robot("PIP").build()
R.stand(r)                                    # standing and grounded: the same state as pip.glb

# joint axes: each bone turns about its local X or Y; store that axis in Blender world space,
# with the sign Robot.pose() uses folded in, so +angle in the viewer = +angle in Blender
mw = r.rig.matrix_world
joints = {}
for pb in r.rig.pose.bones:
    nm = pb.name
    ax = r.axes[nm]
    if ax not in ("X", "Y"):
        continue
    m = mw @ pb.bone.matrix_local
    v = m.col[0 if ax == "X" else 1].xyz.normalized()
    s = (-1 if nm.startswith("arm") else 1) if ax == "X" else (-1 if nm.endswith(".R") else 1)
    joints[nm] = [round(c * s, 6) for c in v]


def full(pose):
    """Robot.pose() keyword dict -> one angle per joint bone"""
    out = {k: 0.0 for k in joints}
    for key, val in pose.items():
        if key.startswith("torso"):
            continue
        for nme in ([key] if key in joints else [f"{key}.L", f"{key}.R"]):
            if nme in out:
                out[nme] = round(float(val), 3)
    return out


poses = {"Stand": dict(pose=full({}), mood="neutral", lift=0.0)}
for name, sub, pose, mood, extra in R.POSES:
    poses[name.title()] = dict(pose=full(pose), mood=mood, lift=extra, note=sub)

# test positions (Blender world, metres) of one part per joint, posed but not re-grounded
pick = {}
for ob in bpy.data.objects:
    if ob.type == 'MESH' and ob.parent == r.rig and ob.parent_type == 'BONE' and ob.parent_bone in joints:
        pick.setdefault(ob.parent_bone, ob.name)
refs = {}
for label in TEST_POSES:
    r.pose(**poses[label]["pose"])
    bpy.context.view_layer.update()
    refs[label] = {pick[b]: [round(c, 6) for c in bpy.data.objects[pick[b]].matrix_world.translation]
                   for b in pick}
r.pose()
bpy.context.view_layer.update()

# the spare bay (hidden in the GLB), standing pose
sb = bpy.data.objects["PIP_spare_bay"]
corners = [sb.matrix_world @ Vector(c) for c in sb.bound_box]
lo = [min(c[i] for c in corners) for i in range(3)]
hi = [max(c[i] for c in corners) for i in range(3)]

# the OLED screen of each mood (oled_array gives rows bottom-up)
os.makedirs(os.path.join(OUT, "oled"), exist_ok=True)
screens = {}
for mood, (eye, glow, scr) in B.MOODS.items():
    arr = B.oled_array("scan:43cm" if scr == "scan" else scr)
    img = (np.clip(np.flipud(arr), 0, 1) * 255).astype(np.uint8)
    Image.fromarray(img, "RGBA").convert("RGB").save(os.path.join(OUT, "oled", f"{mood}.png"), optimize=True)
    screens[mood] = f"oled/{mood}.png"

data = dict(joints=joints, poses=poses, moods={k: dict(eye=v[0], glow=v[1]) for k, v in B.MOODS.items()},
            eye_base=B.COMMON["eye"], screens=screens, spare=dict(lo=lo, hi=hi), refs=refs)
with open(os.path.join(OUT, "pip_data.json"), "w") as f:
    json.dump(data, f, separators=(",", ":"))

# gallery pictures: at most 1800 px wide, progressive JPEG
os.makedirs(os.path.join(OUT, "img"), exist_ok=True)
for name in PICS:
    im = Image.open(os.path.join(RENDERS, f"pip_{name}.png")).convert("RGB")
    if im.width > 1800:
        im = im.resize((1800, round(im.height * 1800 / im.width)), Image.LANCZOS)
    im.save(os.path.join(OUT, "img", f"{name}.jpg"), quality=84, progressive=True, optimize=True)

print("viewer data written to", OUT)
print("joints", len(joints), "poses", list(poses), "test parts", {k: len(v) for k, v in refs.items()})
