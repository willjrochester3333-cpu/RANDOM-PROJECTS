"""
make_pip3d.py - export a full 3-D MuJoCo model of PIP Mini from the Blender model.

Writes, next to this script:
  pip3d.xml        the MJCF model: 17 bodies (torso + one per servo bone), 16 hinge joints at
                   the rig's bone heads with the rig's own axes, every body's mass, centre of
                   mass and inertia from the parts list, and convex-hull collision shapes
  pip3d_ref.json   checks for pip3d.py: total mass and centre of mass, and every body's centre
                   of mass in Blender for three test poses (to prove the joints turn the same way)

Run it from any folder:
  python make_pip3d.py                                     (bpy module)
  blender --background --python make_pip3d.py              (Blender app)

Frame: the Blender frame in metres (robot faces -y, +x is its left, z up), standing at rest
with the soles on z = 0.  Joint angle 0 = the rest pose; +angle turns the same way as
Robot.pose() in build_pip.py (thigh back, knee and ankle the same way, arms forward and up,
neck and head nod forward, head yaw to the robot's left, jaw open, hip roll out, hip yaw toe in).
"""
import os
import sys
import json
import math

HERE = os.path.dirname(os.path.abspath(__file__)) if "__file__" in dir() else os.getcwd()
BL = os.path.normpath(os.path.join(HERE, "..", "blender"))
sys.path.insert(0, BL)

import bpy
import bmesh
from mathutils import Vector
import build_pip as B

# servo travel, degrees from the rest pose (each servo turns 180 deg; the horns are fitted so these
# windows are reachable).  Hip yaw is limited by the shell, the jaw by its hinge.
TRAVEL = {"hip_yaw": (-25, 25), "hip_roll": (-20, 20), "hip_pitch": (-100, 80), "knee": (-130, 50),
          "ankle": (-70, 110), "arm": (-30, 150), "neck_pitch": (-40, 140), "head_pitch": (-50, 130),
          "head_yaw": (-80, 80), "jaw": (0, 25)}
# hard stops where two parts meet that the convex hulls cannot model (their hulls overlap at every
# angle): the neck links hit the chest at -18 (blender/check_clearance.py: -15 clear, -20 hits)
STOPS = {"neck_pitch": (-18, None)}
SOLID = {"shell", "trim", "eye", "servo", "horn", "bracket", "sole"}
# the torso is one body but not one convex shape: its collision shapes, by part name
TORSO_HULLS = {"chest": ("chest", "chest_vents"), "nose": ("nose",), "pack": ("battery_door",),
               "pelvis": ("pelvis_plate",), "us_cans": ("us_can_0", "us_can_1", "us_mesh_0", "us_mesh_1")}
# self-collision: these bodies' hulls may touch each other (the legs, the head and the torso;
# the hulls are a little bigger than the real parts, and replay_getup.py checks the real ones)
SELF_COLLIDE = [("torso", "hip_pitch"), ("torso", "knee"), ("torso", "ankle"), ("torso", "head_yaw"),
                ("torso", "jaw"), ("torso", "head_pitch"), ("hip_pitch", "head_yaw"), ("knee", "head_yaw"),
                ("ankle", "head_yaw"), ("hip_pitch", "jaw"), ("knee", "jaw"), ("ankle", "jaw"),
                ("arm", "hip_pitch"), ("arm", "knee"), ("arm", "ankle"), ("arm", "head_yaw"), ("arm", "jaw")]
FRICTION = {"sole": 0.9, "arm": 0.8}           # TPU soles and mitten pads; printed PLA otherwise
PLA_FRICTION = 0.5
MAX_HULL_VERTS = 120
WIRING_BONE = {"wiring_chest": "torso", "wiring_neck": "neck_pitch", "wiring_head": "head_yaw"}
TEST_POSES = {
    "mixed": {"hip_yaw.L": 12, "hip_yaw.R": -9, "hip_roll.L": 11, "hip_roll.R": -7, "hip_pitch.L": -35,
              "hip_pitch.R": 22, "knee.L": -48, "knee.R": 17, "ankle.L": 30, "ankle.R": -21, "arm.L": 70,
              "arm.R": -20, "neck_pitch": 35, "head_pitch": -25, "head_yaw": 40, "jaw": 18},
    "crouch": {"hip_pitch": -50, "knee": -60, "ankle": 55, "arm": 120, "neck_pitch": 80, "head_pitch": 60,
               "hip_roll": 8},
    "twist": {"hip_yaw": -20, "hip_roll": -15, "hip_pitch": 40, "knee": 30, "ankle": -50, "arm.L": -25,
              "arm.R": 140, "neck_pitch": -30, "head_pitch": 110, "head_yaw": -70, "jaw": 25},
}


def travel(bone):
    """joint range: the servo's travel, cut short where parts meet"""
    lo, hi = TRAVEL[bone.split(".")[0]]
    slo, shi = STOPS.get(bone.split(".")[0], (None, None))
    return max(lo, slo if slo is not None else lo), min(hi, shi if shi is not None else hi)


def fmt(v, nd=5):
    return " ".join(f"{c:.{nd}f}" for c in v)


def hull_points(obs, origin):
    """convex hull (mm, relative to origin) of the evaluated meshes.  Big hulls are thinned to
    MAX_HULL_VERTS of their own vertices by farthest-point sampling, so the extremes stay put."""
    dg = bpy.context.evaluated_depsgraph_get()
    bm = bmesh.new()
    for ob in obs:
        ev = ob.evaluated_get(dg)
        me = ev.to_mesh()
        mw = ev.matrix_world
        for v in me.vertices:
            bm.verts.new(mw @ v.co / B.MM - origin)
        ev.to_mesh_clear()
    res = bmesh.ops.convex_hull(bm, input=bm.verts)
    pts = list({tuple(round(c, 3) for c in v.co)
                for g in res["geom"] if isinstance(g, bmesh.types.BMFace) for v in g.verts})
    bm.free()
    if len(pts) <= MAX_HULL_VERTS:
        return pts
    P = [Vector(p) for p in pts]
    mid = sum(P, Vector()) / len(P)
    pick = [max(range(len(P)), key=lambda i: (P[i] - mid).length)]
    dist = [(p - P[pick[0]]).length for p in P]
    while len(pick) < MAX_HULL_VERTS:
        i = max(range(len(P)), key=dist.__getitem__)
        pick.append(i)
        dist = [min(a, (p - P[i]).length) for a, p in zip(dist, P)]
    return [pts[i] for i in pick]


def main():
    B.clear_scene()
    r = B.Robot("PIP").build()
    r.pose()
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    rig, mw = r.rig, r.rig.matrix_world
    pre = r.name + "_"
    bones = [b.name for b in rig.data.bones]
    head = {b.name: (mw @ b.head_local) / B.MM for b in rig.data.bones}
    parent = {b.name: (b.parent.name if b.parent else None) for b in rig.data.bones}

    # signed world axis of every joint (+angle = Robot.pose() + angle), as in make_viewer_data.py
    axis = {}
    for nm in bones:
        if nm == "torso":
            continue
        ax = r.axes[nm]
        m = mw @ rig.pose.bones[nm].bone.matrix_local
        v = m.col[0 if ax == "X" else 1].xyz.normalized()
        s = (-1 if nm.startswith("arm") else 1) if ax == "X" else (-1 if nm.endswith(".R") else 1)
        axis[nm] = v * s

    # ---------------------------------------------------------------- masses and inertia
    bone_of = {}
    box_of = {}
    for ob, bone in r.parts:
        if ob.type != 'MESH':
            continue
        base = ob.name[len(pre):] if ob.name.startswith(pre) else ob.name
        bone_of[base] = bone
        ev = ob.evaluated_get(dg)
        pts = [ev.matrix_world @ Vector(c) / B.MM for c in ev.bound_box]
        box_of[base] = [max(p[i] for p in pts) - min(p[i] for p in pts) for i in range(3)]
    bone_of.update(WIRING_BONE)
    items = r.mass_items(kinds=True)
    per = {nm: [] for nm in bones}
    for base, g, c, grp, kind in items:
        per[bone_of[base]].append((g / 1000.0, (c - head[bone_of[base]]) / 1000.0,
                                   [s / 1000.0 for s in box_of.get(base, (0, 0, 0))], base, kind))
    inertial = {}
    for nm in bones:
        pts = per[nm]
        m = sum(p[0] for p in pts)
        c = sum((p[1] * p[0] for p in pts), Vector()) / m
        I = [[0.0] * 3 for _ in range(3)]
        for w, p, (a, b, h), _, _ in pts:
            d = p - c
            box = (w * (b * b + h * h) / 12, w * (a * a + h * h) / 12, w * (a * a + b * b) / 12)
            for i in range(3):
                for j in range(3):
                    I[i][j] += w * ((d.length_squared if i == j else 0.0) - d[i] * d[j])
                I[i][i] += box[i]
        inertial[nm] = (m, c, I)

    # ---------------------------------------------------------------- collision hulls
    solid = {}
    for ob, bone in r.parts:
        if (ob.type == 'MESH' and ob.get("pip_part") in SOLID and not ob.hide_render
                and ob.active_material != r.m_hole):
            solid.setdefault(bone, []).append(ob)
    meshes, geoms, gnames = [], {nm: [] for nm in bones}, {}
    for nm in bones:
        obs = solid.get(nm, [])
        if nm == "torso":
            groups = {k: [o for o in obs if o.name[len(pre):] in names] for k, names in TORSO_HULLS.items()}
        else:
            groups = {nm.replace(".", "_"): obs}
        for key, gobs in groups.items():
            if not gobs:
                continue
            pts = hull_points(gobs, head[nm])
            mname = f"hull_{key}" if nm != "torso" else f"hull_torso_{key}"
            meshes.append((mname, pts))
            side = "L" if nm.endswith(".L") else "R" if nm.endswith(".R") else ""
            leg = nm.startswith(("hip_pitch", "knee", "ankle"))
            contype, conaff = (6, 9) if leg and side == "L" else (10, 5) if leg and side == "R" else (2, 1)
            fr = FRICTION["sole"] if nm.startswith("ankle") else FRICTION["arm"] if nm.startswith("arm") \
                else PLA_FRICTION
            geoms[nm].append(f'<geom name="{mname[5:]}" type="mesh" mesh="{mname}" contype="{contype}" '
                             f'conaffinity="{conaff}" friction="{fr} 0.01 0.001"/>')
            gnames.setdefault(nm, []).append(mname[5:])

    # ---------------------------------------------------------------- MJCF
    children = {nm: [c for c in bones if parent[c] == nm] for nm in bones}

    def body_xml(nm, ind):
        sp = " " * ind
        m, c, I = inertial[nm]
        rel = head[nm] - (head[parent[nm]] if parent[nm] else Vector((0, 0, 0)))
        out = [f'{sp}<body name="{nm}" pos="{fmt(rel / 1000.0)}">']
        if nm == "torso":
            out.append(f'{sp}  <freejoint name="root"/>')
            out.append(f'{sp}  <site name="imu" pos="0 {-0.0156:.4f} {0.0098:.4f}" size="0.004"/>')
        else:
            lo, hi = travel(nm)
            out.append(f'{sp}  <joint name="{nm}" axis="{fmt(axis[nm], 6)}" range="{lo} {hi}"/>')
        out.append(f'{sp}  <inertial pos="{fmt(c, 6)}" mass="{m:.5f}" '
                   f'fullinertia="{I[0][0]:.4e} {I[1][1]:.4e} {I[2][2]:.4e} {I[0][1]:.4e} {I[0][2]:.4e} {I[1][2]:.4e}"/>')
        out += [sp + "  " + g for g in geoms[nm]]
        for ch in children[nm]:
            out += body_xml(ch, ind + 2)
        out.append(f"{sp}</body>")
        return out

    joints = [nm for nm in bones if nm != "torso"]
    total = sum(v[0] for v in inertial.values())
    xml = [
        '<mujoco model="pip_mini">',
        "  <!-- written by make_pip3d.py from blender/build_pip.py; PIP 3D design CC BY-NC-SA 4.0 (see NOTICE.md) -->",
        '  <compiler angle="degree" inertiafromgeom="false" autolimits="true"/>',
        '  <option timestep="0.0005" gravity="0 0 -9.81" integrator="implicitfast"/>',
        "  <default>",
        '    <joint damping="0.0015" armature="0.00015" limited="true"/>',
        '    <geom condim="3" solref="0.004 1" contype="2" conaffinity="1" rgba="0.9 0.6 0.2 1"/>',
        "  </default>",
        "  <asset>",
    ]
    for name, pts in meshes:
        flat = [c / 1000.0 for p in pts for c in p]
        xml.append(f'    <mesh name="{name}" vertex="{" ".join(f"{v:.5f}" for v in flat)}"/>')
    xml += ["  </asset>", "  <worldbody>",
            '    <geom name="floor" type="plane" size="2 2 0.1" contype="1" conaffinity="0" friction="0.9 0.01 0.001" rgba="0.8 0.8 0.8 1"/>',
            '    <light pos="0 -0.6 1.2" dir="0 0.4 -1"/>']
    xml += body_xml("torso", 4)
    xml += ["  </worldbody>", "  <contact>"]
    pairs = set()
    for a, b in SELF_COLLIDE:
        for ba in bones:
            for bb in bones:
                if ba.split(".")[0] != a or bb.split(".")[0] != b:
                    continue
                if a == "arm" and bb.endswith((".L", ".R")) and ba[-1] != bb[-1]:
                    continue                                  # an arm only reaches its own leg
                for ga in gnames.get(ba, []):
                    for gb in gnames.get(bb, []):
                        pairs.add((ga, gb))
    xml += [f'    <pair geom1="{a}" geom2="{b}" condim="3" friction="0.5 0.5 0.01 0.001 0.001"/>' for a, b in sorted(pairs)]
    xml += ["  </contact>", "  <actuator>"]
    xml += [f'    <motor name="{j}" joint="{j}"/>' for j in joints]
    xml += ["  </actuator>", "</mujoco>", ""]
    with open(os.path.join(HERE, "pip3d.xml"), "w") as f:
        f.write("\n".join(xml))

    # ---------------------------------------------------------------- checks for pip3d.py
    def body_coms():
        """each body's centre of mass in the current pose, world mm, without the wiring (which
        mass_items places at its group's middle, so it does not ride on one body)"""
        acc = {}
        for base, g, c, _, _ in r.mass_items(kinds=True):
            if base in WIRING_BONE:
                continue
            nm = bone_of[base]
            a = acc.setdefault(nm, [0.0, Vector()])
            a[0] += g
            a[1] += c * g
        return {nm: [round(v, 3) for v in (a[1] / a[0])] for nm, a in acc.items()}

    m, com = r.centre_of_mass()
    ref = {"mass_g": round(m, 2), "com_mm": [round(v, 3) for v in com],
           "bodies": {nm: {"g": round(inertial[nm][0] * 1000, 2), "parts": len(per[nm])} for nm in bones},
           "hulls": {name: len(pts) for name, pts in meshes},
           "rest_com_mm": body_coms(), "joint_mm": {nm: [round(v, 3) for v in head[nm]] for nm in bones},
           "poses": {}}
    for label, pose in TEST_POSES.items():
        r.pose(**pose)
        full = {}
        for j in joints:
            key = j if j in pose else j.split(".")[0]
            full[j] = pose.get(key, 0.0)
        ref["poses"][label] = {"angles": full, "com_mm": body_coms()}
    r.pose()
    with open(os.path.join(HERE, "pip3d_ref.json"), "w") as f:
        json.dump(ref, f, indent=1)
    print(f"pip3d.xml: {len(bones)} bodies, {len(joints)} joints, {len(meshes)} hulls, "
          f"{total * 1000:.1f} g (Blender {m:.1f} g)")


main()
