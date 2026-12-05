"""
check_clearance.py  -  which joint poses can PIP really reach without parts colliding?

Builds the model, poses it, and tests head/neck parts against the body, and leg parts against
the body and the head, for triangle-level overlaps (BVH trees of the evaluated meshes).
Contacts that exist by design in the rest pose (the neck servo sits inside the chest nose,
servo splines sit inside their horns) are listed once and then ignored.

    python check_clearance.py                 (with the `bpy` pip module)
    blender --background --python check_clearance.py

Results (Dec 2026 model), used by sim/pip_sim.py -> feasible():
  * chin tuck (neck pitch + head pitch) is clear up to 155 deg, e.g. 90 + 65, 100 + 55,
    110 + 45; beyond that the eye ring or the jaw reaches the ultrasonic cans / nose
  * with the head neutral or tucked up to 95 deg the legs fold to hip -95 / knee -65; deeper
    folds put the feet into the chest
  * with the chin tucked past 95 deg the legs cannot fold forward at all (the feet hit the hood)
"""
import os
import sys
import itertools

_here = os.path.dirname(os.path.abspath(__file__)) if "__file__" in dir() else os.getcwd()
if _here not in sys.path:
    sys.path.insert(0, _here)

import bpy
from mathutils.bvhtree import BVHTree
import build_pip as B

SOLID = {"shell", "trim", "eye", "servo", "horn", "bracket", "sole"}
HEAD_BONES = {"head_pitch", "head_yaw", "head_roll", "jaw"}
LEG_PREFIXES = ("hip", "knee", "ankle", "foot", "thigh", "shin")


def group(ob):
    b = ob.get("pip_bone", "")
    if b in HEAD_BONES:
        return "head"
    if b == "neck_pitch":
        return "neck"
    if b.startswith(LEG_PREFIXES):
        return "leg"
    return "body"


class Checker:
    def __init__(self, robot):
        self.r = robot
        self.obs = [o for o in bpy.data.objects if o.type == 'MESH' and o.get("pip_part") in SOLID]
        self.base = set()

    def trees(self):
        dg = bpy.context.evaluated_depsgraph_get()
        out = {}
        for o in self.obs:
            eo = o.evaluated_get(dg)
            me = eo.to_mesh()
            mw = eo.matrix_world
            out[o.name] = (group(o), BVHTree.FromPolygons([mw @ v.co for v in me.vertices],
                                                          [tuple(p.vertices) for p in me.polygons]))
            eo.to_mesh_clear()
        return out

    def hits(self, pairs, **pose):
        self.r.pose(**pose)
        T = self.trees()
        found = set()
        for (na, (ga, ta)), (nb, (gb, tb)) in itertools.combinations(T.items(), 2):
            if {ga, gb} in pairs and ta.overlap(tb):
                found.add(f"{na.replace(self.r.name + '_', '')} x {nb.replace(self.r.name + '_', '')}")
        return found

    def check(self, label, pairs, **pose):
        h = sorted(self.hits(pairs, **pose) - self.base)
        print(f"  {label:44s} {'clear' if not h else f'{len(h)} overlaps: ' + ', '.join(h[:4])}", flush=True)
        return not h


HEAD_VS_BODY = [{"head", "body"}, {"neck", "body"}, {"head", "leg"}, {"neck", "leg"}]
LEGS_VS_ALL = [{"leg", "body"}, {"leg", "head"}, {"leg", "neck"}]


def main():
    B.clear_scene()
    r = B.Robot("PIP").build()
    c = Checker(r)
    c.base = c.hits(HEAD_VS_BODY + LEGS_VS_ALL)
    print("contacts that exist by design in the rest pose (ignored below):")
    for h in sorted(c.base):
        print("   ", h)
    print("chin tuck (neck pitch + head pitch):")
    for n, h in ((45, 50), (60, 60), (75, 75), (90, 60), (90, 65), (90, 70), (100, 55), (100, 60),
                 (110, 45), (110, 50), (90, 90)):
        c.check(f"neck {n:3d} + head {h:3d} = {n + h:3d} deg", HEAD_VS_BODY, neck_pitch=n, head_pitch=h)
    folds = ((-95, -65, 60), (-95, -40, 60), (-70, -70, 60), (-60, -100, 60), (-110, -90, 60), (-80, -110, 60))
    for head in ((0, 0), (45, 50), (90, 60)):
        print(f"leg folds with neck {head[0]} / head {head[1]}:")
        for hp, kn, an in folds:
            c.check(f"hip {hp:4d}  knee {kn:4d}  ankle {an:3d}", LEGS_VS_ALL, hip_pitch=hp, knee=kn, ankle=an,
                    neck_pitch=head[0], head_pitch=head[1])


if __name__ == "__main__":
    main()
