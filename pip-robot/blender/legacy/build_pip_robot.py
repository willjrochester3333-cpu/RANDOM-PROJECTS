"""
legacy/build_pip_robot.py  -  the FIRST PIP design (a plain little robot, Jetson-based),
kept for reference.  The current Microduck-style PIP is ../build_pip.py.

Run inside Blender:   blender --background --python legacy/build_pip_robot.py -- --save old_pip.blend
Also works with the `bpy` pip module:  python legacy/build_pip_robot.py --save old_pip.blend
It needs ../pip_lib.py and pip_eyes.py (in this folder).

Everything is TRUE SCALE (metres in Blender, specified here in millimetres):
real servo bodies (Feetech STS3250 / STS3215: 45.2 x 24.7 x 35 mm, STS3032 micro:
23.2 x 12.1 x 28.5 mm), the NVIDIA Jetson Orin Nano Super dev kit
(103 x 90.5 x 34.8 mm), 3S LiPo, boards, etc.

Rig: one armature "<name>_Rig" with 16 joint bones (5 per leg, 4 neck/head,
1 per arm).  Every joint bone can only rotate about its real servo axis (other
axes are locked), so you can pose the robot in Pose Mode exactly like the real
one moves.

Collections: <name>_Shell (printed covers), <name>_Mechanical (servos,
brackets), <name>_Electronics (boards, battery, wiring).  Hide Shell to look
inside.  `Robot.packaging_report()` checks that no internal parts collide and
that nothing pokes through the shells.
"""
import os
import sys
import math

_legacy = os.path.dirname(os.path.abspath(__file__)) if "__file__" in dir() else os.getcwd()
_here = os.path.dirname(_legacy)
for _p in (_legacy, _here):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

import pip_lib as L
from pip_lib import MM, v
import pip_eyes

# =========================================================================== #
#  DESIGN PARAMETERS  (millimetres)
# =========================================================================== #
D = dict(
    hip_x=40.0,          # lateral offset of each hip yaw axis
    hip_stack=44.5,      # hip-yaw horn plane  ->  hip pitch axis
    roll_drop=18.5,      # hip-yaw horn plane  ->  hip roll axis
    thigh=50.0,          # hip pitch axis -> knee axis
    shin=52.0,           # knee axis -> ankle axis
    ankle_h=24.0,        # ankle axis height above the sole (foot flat)
    foot_back=40.0,      # ankle axis -> heel
    foot_front=76.0,     # ankle axis -> middle toe tip
    neck_pitch=(0.0, 2.0, 96.0),     # torso-local
    head_yaw_z=142.0,                # torso-local (yaw horn plane)
    head_pitch=(0.0, 2.0, 152.0),    # torso-local
    head_roll=(0.0, 2.0, 165.0),     # torso-local
    head_center=(0.0, 0.0, 174.0),   # torso-local, origin of the head shell profile
    shoulder=(55.0, 2.0, 90.0),      # torso-local, left arm servo horn (mirrored for right)
    arm_skew=35.0,                   # arm axis skew (deg) -> one servo gives a wave + a push-up
    us_z=-12.0,                      # torso-local height of the ultrasonic sensor (lower chest)
    speaker_z=36.0,                  # torso-local height of the speaker / LED ring centre
)
D["T_rest"] = D["ankle_h"] + D["shin"] + D["thigh"] + D["hip_stack"]   # 170.5 mm

# Default stance: knees bent forward, like a little humanoid (thigh forward, shin back)
STAND = dict(hip_pitch=-30.0, knee=60.0, ankle=-30.0)

SERVOS = {
    # model: (L, W, H, shaft distance from one end, horn radius, horn thickness)
    "STS3250": (45.2, 24.7, 35.0, 11.5, 10.0, 2.8),   # 50 kg.cm @12V  - legs
    "STS3215": (45.2, 24.7, 35.0, 11.5, 10.0, 2.8),   # 30 kg.cm @12V  - hip yaw, neck
    "STS3032": (23.2, 12.1, 28.5, 6.0, 6.5, 2.0),     # 4.5 kg.cm @6V  - head, arms
}

# torso & head shells:  (r, z) control points, superellipse cross sections (exponent *_N)
# body: a rounded capsule;  head: a rounded box ("TV head") with a flat-ish screen face
BODY_PROFILE = [(56, -38), (64, -34.5), (70, -27), (73.8, -16), (75.9, -2), (76.8, 14),
                (77.2, 34), (76.4, 54), (74.0, 70), (69.8, 84), (62.5, 96), (52.5, 105),
                (42.5, 110.8), (35, 114)]
BODY_SX, BODY_SY, BODY_YOFF, BODY_N = 1.0, 0.96, 3.0, 2.4
HEAD_PROFILE = [(40.0, -54.0), (55.0, -53.4), (64.5, -50.8), (70.6, -45.8), (74.2, -38.0),
                (75.8, -27.0), (76.3, -12.0), (76.2, 6.0), (75.4, 22.0), (73.4, 35.0),
                (69.2, 45.5), (61.5, 53.6), (49.0, 59.0), (33.0, 61.8), (16.0, 62.9), (0.0, 63.2)]
HEAD_SX, HEAD_SY, HEAD_N = 1.0, 0.88, 3.0


# Mass budget (grams) - catalogue weights + estimated printed-part weights (PETG/PLA, 15-20% infill)
MASS_BUDGET = {
    "Feetech STS3250 x8 (legs)": 8 * 74.5,
    "Feetech STS3215 12V x3 (hip yaw x2, neck pitch)": 3 * 55.0,
    "Feetech STS3032 x5 (head yaw/pitch/roll, arms)": 5 * 21.0,
    "Jetson Orin Nano Super dev kit (module+carrier+heatsink)": 176.0,
    "NVMe SSD 256GB": 8.0,
    "3S 2200 mAh LiPo": 185.0,
    "Bus servo adapters x3": 3 * 12.0,
    "Buck-boost 12V + UBEC 6V": 45.0,
    "WAGO x2, fuse, switch harness, wiring": 70.0,
    "ReSpeaker Lite + USB hub + USB camera": 50.0,
    "Eye boards x2 (RP2040-LCD-1.28)": 2 * 14.0,
    "IMU, NeoDriver, INA237, ultrasonic, LED stick, LED ring": 35.0,
    "Hack Pack speaker": 20.0,
    "Printed shells: body + head + visor": 260.0,
    "Printed legs: hip pods, thighs, shins, feet + TPU soles": 230.0,
    "Printed brackets, arms, antenna, ear pods, handle": 90.0,
    "Screws, nuts, servo horns": 60.0,
}


def srgb(h):
    """'#RRGGBB' -> linear RGB tuple"""
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c)


def darker(h, f=0.78):
    h = h.lstrip('#')
    return "#" + "".join(f"{int(int(h[i:i + 2], 16) * f):02X}" for i in (0, 2, 4))


PALETTES = {
    # shell = main covers, panel = chest plate, accent = shins/feet/hands/ear caps,
    # trim = dark details (ear pods, handle, antenna), arm = arm covers, glow = antenna tip,
    # cheek = blush LEDs, eye = iris colour on the LCD eyes, led = chest ring
    "arctic":   dict(shell="#EEF1F5", panel="#2B3139", accent="#FF6A1A", trim="#262B33",
                     eye=(0.30, 0.90, 1.0), led="#3FD8FF", glow="#FF8A3D", arm="#EEF1F5",
                     joint="#3A3F47", cheek="#FF5C8A"),
    "graphite": dict(shell="#4A515D", panel="#1D2127", accent="#B6F03C", trim="#16191E",
                     eye=(0.70, 1.0, 0.28), led="#B8FF4A", glow="#C8F55A", arm="#4A515D",
                     joint="#2A2E35", cheek="#FF6A8E"),
    "cobalt":   dict(shell="#3F6FE6", panel="#F1F4F8", accent="#FFC22E", trim="#1D2535",
                     eye=(1.0, 0.82, 0.30), led="#FFD25A", glow="#FFD04A", arm="#3F6FE6",
                     joint="#2B3242", cheek="#FF7A9A"),
    "coral":    dict(shell="#FF8F7E", panel="#FFF4EF", accent="#17B3A6", trim="#2E3039",
                     eye=(0.35, 1.0, 0.85), led="#4DFFE0", glow="#2CC9BB", arm="#FF8F7E",
                     joint="#3F3A45", cheek="#FF4F7A"),
}


# =========================================================================== #
class Robot:
    def __init__(self, name="PIP", palette="arctic", eyes=("open", "open"), look=(0.0, 0.0)):
        self.name = name
        self.pal = PALETTES[palette]
        self.palette_name = palette
        self.eyes = eyes
        self.look = look
        self.parts = []            # (obj, bone)
        self.root = L.get_collection(name)
        self.c_shell = L.get_collection(f"{name}_Shell", self.root)
        self.c_mech = L.get_collection(f"{name}_Mechanical", self.root)
        self.c_elec = L.get_collection(f"{name}_Electronics", self.root)
        self.c_rig = L.get_collection(f"{name}_Rig", self.root)
        self.boxes = []            # (name, centre, half-extent, shell) AABBs for the packaging check
        self.cheek_objs = []
        self.mouth_obj = None
        self.T = D["T_rest"]
        self.body = L.LatheShape(BODY_PROFILE, BODY_SX, BODY_SY, samples=10, yoff=BODY_YOFF, n=BODY_N)
        self.head = L.LatheShape(HEAD_PROFILE, HEAD_SX, HEAD_SY, samples=10, n=HEAD_N)

    # ------------------------------------------------------------------ utils
    def tl(self, x, y, z):
        """torso-local (mm) -> world rest (mm)"""
        return (x, y, z + self.T)

    def hl(self, x, y, z):
        """head-local (mm) -> world rest (mm)"""
        hc = D["head_center"]
        return (x + hc[0], y + hc[1], z + hc[2] + self.T)

    def add(self, obj, bone, kind):
        self.parts.append((obj, bone))
        obj["pip_part"] = kind
        return obj

    def M(self, key, hexcol, **kw):
        col = srgb(hexcol) if isinstance(hexcol, str) else hexcol
        return L.mat_principled(f"{self.name}_{key}", col, **kw)

    # ---------------------------------------------------------------- materials
    def make_materials(self):
        p = self.pal
        self.m_shell = self.M("shell", p["shell"], rough=0.34, coat=0.35, coat_rough=0.12)
        self.m_panel = self.M("panel", p["panel"], rough=0.42, coat=0.3, coat_rough=0.15)
        self.m_arm = self.M("arm", p["arm"], rough=0.34, coat=0.35, coat_rough=0.12)
        self.m_accent = self.M("accent", p["accent"], rough=0.36, coat=0.4, coat_rough=0.1)
        self.m_accent_dk = self.M("accent_dark", darker(p["accent"]), rough=0.4, coat=0.3)
        self.m_trim = self.M("trim", p["trim"], rough=0.45, coat=0.25)
        self.m_joint = self.M("joint", p["joint"], rough=0.42, coat=0.25)
        self.m_visor = self.M("visor", "#06070A", rough=0.05, coat=1.0, coat_rough=0.02, spec=0.7)
        self.m_mech = self.M("mech", "#3B4048", rough=0.55)
        self.m_mech_light = self.M("mech_light", "#8A939E", rough=0.5)
        self.m_servo = self.M("servo", "#141619", rough=0.35, coat=0.3)
        self.m_label_big = self.M("label_big", "#2E5FA8", rough=0.4)
        self.m_alu = self.M("alu", "#C3C7CC", rough=0.25, metal=1.0)
        self.m_alu_dark = self.M("alu_dark", "#4A4F58", rough=0.3, metal=1.0)
        self.m_tpu = self.M("tpu", "#1B1D21", rough=0.8)
        self.m_glass = self.M("lens", "#05070C", rough=0.02, coat=1.0, spec=1.0)
        self.m_pcb = self.M("pcb", "#1E5631", rough=0.35, coat=0.6)
        self.m_pcb_blk = self.M("pcb_black", "#16181C", rough=0.35, coat=0.6)
        self.m_pcb_blue = self.M("pcb_blue", "#1F4FA8", rough=0.35, coat=0.6)
        self.m_battery = self.M("battery", "#202A3F", rough=0.5, coat=0.4)
        self.m_red = self.M("wire_red", "#D3242B", rough=0.45)
        self.m_black = self.M("wire_black", "#101112", rough=0.45)
        self.m_qwiic = self.M("qwiic", "#1D6FD8", rough=0.45)
        self.m_wago = self.M("wago", "#F07D1A", rough=0.4)
        self.m_wago_body = self.M("wago_body", "#E6E6E0", rough=0.5, transmission=0.3)
        self.m_heatsink = self.M("heatsink", "#2A2D33", rough=0.35, metal=0.8)
        self.m_white = self.M("white_plastic", "#F4F2EC", rough=0.45, coat=0.2)
        led = srgb(p["led"])
        self.m_led = L.mat_principled(f"{self.name}_led", led, rough=0.3, emission=led, estrength=12.0)
        glow = srgb(p["glow"])
        self.m_glow = L.mat_principled(f"{self.name}_glow", glow, rough=0.22, sss=0.6, coat=0.7,
                                       emission=glow, estrength=0.6)
        cheek = srgb(p["cheek"])
        self.m_cheek = L.mat_principled(f"{self.name}_cheek", cheek, rough=0.3, emission=cheek, estrength=2.5)
        mouth = tuple(p["eye"])
        self.m_mouth = L.mat_principled(f"{self.name}_mouth", mouth, rough=0.3, emission=mouth, estrength=4.0)
        self.m_grille = L.mat_dots(f"{self.name}_grille", srgb("#2C3036"), srgb("#060708"),
                                   scale=230.0, radius=0.30)
        self.m_mesh = L.mat_mesh_grille(f"{self.name}_mesh", base=srgb("#C9CDD2"), scale=1400.0)
        self.m_vent = L.mat_principled(f"{self.name}_vent", srgb("#121418"), rough=0.6)
        self.m_ghost = L.mat_principled(f"{self.name}_ghost", srgb(p["shell"]), rough=0.3, alpha=0.10)
        imgs = []
        for i, kind in enumerate(self.eyes):
            arr = pip_eyes.eye_image(kind, 512, iris=p["eye"],
                                     iris_dark=tuple(c * 0.25 for c in p["eye"]),
                                     look=self.look, mirror=(i == 1))
            imgs.append(pip_eyes.make_blender_image(f"{self.name}_eye_{i}_{kind}", arr))
        self.m_eyes = [L.mat_image_emission(f"{self.name}_eye_{i}", im, strength=4.0)
                       for i, im in enumerate(imgs)]

    # --------------------------------------------------------------------- rig
    def make_rig(self):
        arm = bpy.data.armatures.new(f"{self.name}_RigData")
        arm.display_type = 'OCTAHEDRAL'
        ob = bpy.data.objects.new(f"{self.name}_Rig", arm)
        self.c_rig.objects.link(ob)
        ob.show_in_front = True
        self.rig = ob
        bpy.context.view_layer.objects.active = ob
        for o in bpy.context.view_layer.objects:
            o.select_set(False)
        ob.select_set(True)
        bpy.ops.object.mode_set(mode='EDIT')
        eb = arm.edit_bones
        T = self.T
        hx = D["hip_x"]
        self.axes = {}

        def bone(name, head, direction, length, roll_to, parent=None, axis='X'):
            b = eb.new(name)
            h = Vector(head) * MM
            b.head = h
            b.tail = h + Vector(direction).normalized() * length * MM
            b.align_roll(Vector(roll_to))
            if parent:
                b.parent = eb[parent]
            b.use_deform = False
            self.axes[name] = axis
            return b

        bone("torso", (0, 0, T), (0, 0, 1), 60, (0, -1, 0), axis='ALL')
        for side, sx in (("L", 1), ("R", -1)):
            x = hx * sx
            bone(f"hip_yaw.{side}", (x, 0, T), (0, 0, -1), 14, (0, 1, 0), "torso", 'Y')
            bone(f"hip_roll.{side}", (x, 0, T - D["roll_drop"]), (0, -1, 0), 14, (0, 0, 1),
                 f"hip_yaw.{side}", 'Y')
            hp = T - D["hip_stack"]
            bone(f"hip_pitch.{side}", (x, 0, hp), (0, 0, -1), D["thigh"], (0, 1, 0),
                 f"hip_roll.{side}", 'X')
            kz = hp - D["thigh"]
            bone(f"knee.{side}", (x, 0, kz), (0, 0, -1), D["shin"], (0, 1, 0),
                 f"hip_pitch.{side}", 'X')
            az = kz - D["shin"]
            bone(f"ankle.{side}", (x, 0, az), (0, -1, 0), 30, (0, 0, -1), f"knee.{side}", 'X')
            s = D["shoulder"]
            k = math.radians(D["arm_skew"])
            a = Vector((sx * math.cos(k), math.sin(k), 0.0))
            bone(f"arm.{side}", (sx * s[0], s[1], T + s[2]), a, 16, (0, 0, 1), "torso", 'Y')
        npv = D["neck_pitch"]
        bone("neck_pitch", (npv[0], npv[1], T + npv[2]), (0, 0, 1), 16, (0, -1, 0), "torso", 'X')
        bone("head_yaw", (0, npv[1], T + D["head_yaw_z"]), (0, 0, 1), 8, (0, -1, 0), "neck_pitch", 'Y')
        hp_ = D["head_pitch"]
        bone("head_pitch", (hp_[0], hp_[1], T + hp_[2]), (0, 0, 1), 8, (0, -1, 0), "head_yaw", 'X')
        hr = D["head_roll"]
        bone("head_roll", (hr[0], hr[1], T + hr[2]), (0, -1, 0), 20, (0, 0, 1), "head_pitch", 'Y')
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
                    'THEME03' if 'head' in b.name or 'neck' in b.name else 'THEME04')
        except Exception:
            pass

    # ---------------------------------------------------------- servo helper
    def servo(self, name, shaft_pt, axis, length_dir, bone, model="STS3215", horn=True,
              check=True, shell="auto"):
        """Place a Feetech servo. shaft_pt = point on the output axis in the horn
        face plane (mm, world rest); axis = direction the horn faces;
        length_dir = direction the body extends from the shaft."""
        Lb, Wb, Hb, sfe, hr, ht = SERVOS[model]
        ax = Vector(axis).normalized()
        ld = Vector(length_dir).normalized()
        ld = (ld - ax * ld.dot(ax)).normalized()
        wd = ax.cross(ld)
        c = Vector(shaft_pt) - ax * (Hb / 2 + 1.5) + ld * (Lb / 2 - sfe)
        m3 = Matrix((ld, wd, ax)).transposed()
        micro = model == "STS3032"
        me = L.mesh_box(name, Lb, Wb, Hb, bevel=1.2 if micro else 2.0, segs=2)
        ob = L.new_object(name, me, self.c_mech, self.m_alu_dark if micro else self.m_servo,
                          smooth=True, sharp_angle=35)
        L.set_xform(ob, tuple(c), mat3=m3)
        self.add(ob, bone, "servo")
        lab_mat = self.m_label_big if model == "STS3250" else (self.m_servo if micro else self.m_mech_light)
        lab = L.new_object(name + "_label", L.mesh_box(name + "_label", Lb * 0.62, Wb + 0.4, Hb * 0.42, bevel=0.3),
                           self.c_mech, lab_mat)
        L.set_xform(lab, tuple(c - ax * 2), mat3=m3)
        self.add(lab, bone, "servo")
        if check:
            self.box_from(name, c, m3, (Lb, Wb, Hb), shell)
        if horn:
            hpos = Vector(shaft_pt) + ax * (ht / 2)
            h = L.new_object(name + "_horn", L.mesh_cylinder(name + "_horn", hr, ht, 40, bevel=0.5),
                             self.c_mech, self.m_alu, sharp_angle=40)
            L.set_xform(h, tuple(hpos), mat3=L.z_to(ax))
            self.add(h, bone, "horn")
        return ob, c, m3

    def box_from(self, name, center, m3, size, shell="auto"):
        half = [s / 2 for s in size]
        ext = [sum(abs(m3[i][j]) * half[j] for j in range(3)) for i in range(3)]
        cols = [Vector((m3[0][j], m3[1][j], m3[2][j])) for j in range(3)]
        pts = [Vector(center) + cols[0] * (a * half[0]) + cols[1] * (b * half[1]) + cols[2] * (c * half[2])
               for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
        self.boxes.append((name, Vector(center), Vector(ext), shell, pts))

    def disc_check(self, name, center, axis, r, depth, shell="auto"):
        """Register a cylinder (board, speaker) for the packaging check: AABB of the inscribed
        square for overlaps, rim points for the inside-the-shell test."""
        m3 = L.z_to(axis)
        c = Vector(center)
        pts = []
        for zz in (-depth / 2, depth / 2):
            for k in range(16):
                a = 2 * math.pi * k / 16
                pts.append(c + m3 @ Vector((r * math.cos(a), r * math.sin(a), zz)))
        lo = Vector(map(min, *pts)) if False else Vector([min(p[i] for p in pts) for i in range(3)])
        hi = Vector([max(p[i] for p in pts) for i in range(3)])
        ext = (hi - lo) / 2 * 0.72      # rim AABB shrunk toward the inscribed square
        self.boxes.append((name, c, ext, shell, pts))

    def block(self, name, size, center, col, mat, bone, kind="elec", bevel=1.0, m3=None, check=True,
              shell="auto"):
        me = L.mesh_box(name, *size, bevel=bevel, segs=2)
        ob = L.new_object(name, me, col, mat, smooth=True, sharp_angle=35)
        L.set_xform(ob, center, mat3=m3)
        self.add(ob, bone, kind)
        if check:
            self.box_from(name, Vector(center), m3 or Matrix.Identity(3), size, shell)
        return ob

    def cyl(self, name, r, depth, center, axis, col, mat, bone, kind="elec", segs=40, r2=None, bevel=0.0):
        me = L.mesh_cylinder(name, r, depth, segs, r2=r2, bevel=bevel)
        ob = L.new_object(name, me, col, mat, smooth=True, sharp_angle=40)
        L.set_xform(ob, center, mat3=L.z_to(axis))
        self.add(ob, bone, kind)
        return ob

    def blob(self, name, rx, ry, rz, e, center, col, mat, bone, kind="shell", rot=None, nu=28, nv=48):
        ob = L.new_object(name, L.mesh_superellipsoid(name, rx, ry, rz, e, e, nu, nv), col, mat)
        L.set_xform(ob, center, rot=rot)
        L.add_subsurf(ob, 1, 2)
        self.add(ob, bone, kind)
        return ob

    # =================================================================== LEGS
    def build_legs(self):
        T = self.T
        hx = D["hip_x"]
        for side, sx in (("L", 1), ("R", -1)):
            x = hx * sx
            yaw_b, roll_b, pitch_b = f"hip_yaw.{side}", f"hip_roll.{side}", f"hip_pitch.{side}"
            knee_b, ankle_b = f"knee.{side}", f"ankle.{side}"
            hp = T - D["hip_stack"]
            kz = hp - D["thigh"]
            az = kz - D["shin"]
            rz = T - D["roll_drop"]
            n = self.name
            # --- hip yaw servo: in the torso, shaft down
            self.servo(f"{n}_hipyaw_servo_{side}", (x, 0, T), (0, 0, -1), (0, 1, 0), "torso", "STS3215")
            # yaw bracket hanging under the yaw horn; carries the roll servo
            self.block(f"{n}_yaw_bracket_{side}", (40, 46, 3.0), (x - sx * 9, -13, T - 4.3),
                       self.c_mech, self.m_mech, yaw_b, "bracket", check=False)
            self.block(f"{n}_yaw_bracket_ear_{side}", (40, 3.0, 22), (x - sx * 9, -37.5, T - 16),
                       self.c_mech, self.m_mech, yaw_b, "bracket", check=False)
            # --- hip roll servo: shaft forward (-Y), body extends inward
            self.servo(f"{n}_hiproll_servo_{side}", (x, -34.0, rz), (0, -1, 0), (-sx, 0, 0), yaw_b, "STS3250")
            # roll bracket: from the roll horn, down in front, to the pitch servo
            self.block(f"{n}_roll_bracket_{side}", (36, 3.0, 40), (x - sx * 2, -39.8, rz - 17),
                       self.c_mech, self.m_mech, roll_b, "bracket", check=False)
            # --- hip pitch servo: shaft outward, body extends forward under the hip pod
            _, pc, _ = self.servo(f"{n}_hippitch_servo_{side}", (x + sx * 17.5, 0, hp), (sx, 0, 0), (0, -1, 0),
                                  roll_b, "STS3250", shell=None)
            # hip pod (cover over roll bracket + pitch servo)
            self.blob(f"{n}_hip_pod_{side}", 23.0, 30.0, 19.0, 0.72, (pc.x, pc.y - 2.0, pc.z + 1.0),
                      self.c_shell, self.m_joint, roll_b)
            self.cyl(f"{n}_hip_cap_{side}", 9.0, 4.0, (x + sx * 23.0, 0, hp), (sx, 0, 0), self.c_shell,
                     self.m_accent, pitch_b, "shell", bevel=1.0)
            # --- thigh: bracket + knee servo (body up inside the thigh) + drumstick cover
            self.servo(f"{n}_knee_servo_{side}", (x + sx * 17.5, 0, kz), (sx, 0, 0), (0, 0, 1), pitch_b, "STS3250",
                       shell=None)
            th = D["thigh"]
            secs = [(-th - 12, 9, 7), (-th - 7, 21, 14.5), (-th + 3, 24.5, 16.5), (-th + 20, 26.5, 17.5),
                    (-14, 27.0, 18.0), (0, 26.0, 18.0), (9, 22.0, 15.5), (15.5, 14, 10), (18.5, 4, 3)]
            me = L.mesh_loft(f"{n}_thigh_cover_{side}", secs, n=2.5, segs=56)
            ob = L.new_object(me.name, me, self.c_shell, self.m_shell)
            L.set_xform(ob, (x - sx * 1.5, 0, hp))
            L.add_subsurf(ob, 1, 2)
            self.add(ob, pitch_b, "shell")
            # knee joint barrel (hides the bottom of the knee servo)
            self.cyl(f"{n}_knee_barrel_{side}", 14.0, 52.0, (x - sx * 1.5, 0, kz), (1, 0, 0),
                     self.c_shell, self.m_joint, pitch_b, "shell", segs=48, bevel=2.0)
            for s2 in (1, -1):
                self.cyl(f"{n}_knee_dot_{side}{s2}", 7.0, 1.6, (x - sx * 1.5 + s2 * 26.4, 0, kz), (s2, 0, 0),
                         self.c_shell, self.m_accent, pitch_b, "shell", bevel=0.5)
            # --- shin: brackets + ankle servo (body up inside the shin) + boot cover
            self.servo(f"{n}_ankle_servo_{side}", (x + sx * 17.5, 0, az), (sx, 0, 0), (0, 0, 1), knee_b, "STS3250",
                       shell=None)
            sh = D["shin"]
            secs = [(-sh - 11, 8, 6), (-sh - 5, 21, 14.5), (-sh + 5, 24, 16.5), (-sh + 22, 25, 17),
                    (-sh + 36, 24.5, 17), (-9, 22.5, 15.5), (1, 19, 13.5), (7.5, 11, 8), (10, 3, 2.5)]
            me = L.mesh_loft(f"{n}_shin_cover_{side}", secs, n=2.5, segs=56)
            ob = L.new_object(me.name, me, self.c_shell, self.m_accent)
            L.set_xform(ob, (x - sx * 1.5, 0, kz))
            L.add_subsurf(ob, 1, 2)
            self.add(ob, knee_b, "shell")
            self.cyl(f"{n}_ankle_barrel_{side}", 12.5, 48.0, (x - sx * 1.5, 0, az), (1, 0, 0),
                     self.c_shell, self.m_joint, knee_b, "shell", segs=48, bevel=2.0)
            # --- foot: rounded robot foot + TPU grip sole + ankle bracket
            fb, ff = D["foot_back"], D["foot_front"]
            half_l, cy, half_w = (fb + ff) / 2.0, (ff - fb) / 2.0, 27.0
            ts = [2 * math.pi * k / 40 for k in range(40)]
            outline = [(half_w * L.sgnpow(math.cos(t), 2 / 3.4), cy + half_l * L.sgnpow(math.sin(t), 2 / 3.4))
                       for t in ts]
            foot = L.slab_from_outline(f"{n}_foot_{side}", outline, 9.5, 3.6, self.c_shell, self.m_accent)
            L.set_xform(foot, (x, 0, 8.15), rot=(0, 0, 180))
            self.add(foot, ankle_b, "shell")
            sole_o = [(px * 1.025, cy + (py - cy) * 1.015) for px, py in outline]
            sole = L.slab_from_outline(f"{n}_sole_{side}", sole_o, 3.4, 1.2, self.c_shell, self.m_tpu)
            L.set_xform(sole, (x, 0, 1.7), rot=(0, 0, 180))
            self.add(sole, ankle_b, "sole")
            self.block(f"{n}_ankle_bracket_{side}", (46, 30, 3.0), (x - sx * 1.5, 0, 11.0), self.c_mech, self.m_mech,
                       ankle_b, "bracket", bevel=1.0, check=False)
            for s2, off in ((1, 21.5), (-1, 22.5)):
                self.block(f"{n}_ankle_ear_{side}{s2}", (3, 22, 20), (x + sx * s2 * off, 0, 20), self.c_mech,
                           self.m_mech, ankle_b, "bracket", bevel=1.0, check=False)

    # ================================================================== TORSO
    def build_torso(self):
        T = self.T
        tb = "torso"
        n = self.name
        # ---- body shell (round jelly-bean) + 2.2 mm wall
        me = self.body.mesh(f"{n}_body_shell", segs=112, cap_top=False)
        body = L.new_object(me.name, me, self.c_shell, self.m_shell)
        L.set_xform(body, (0, 0, T))
        L.add_solidify(body, 2.2, offset=-1)
        L.add_subsurf(body, 1, 2)
        self.add(body, tb, "shell")
        # ---- chest plate (contrast colour) on the front
        bc = (0.0, 22.0)
        me = L.mesh_polar_patch(f"{n}_chest_panel", self.body, bc[0], bc[1], 50, 52, n=2.6,
                                rings=20, segs=96, off=0.5)
        panel = L.new_object(me.name, me, self.c_shell, self.m_panel)
        L.set_xform(panel, (0, 0, T))
        L.add_solidify(panel, 1.4, offset=1)
        L.add_subsurf(panel, 1, 2)
        self.add(panel, tb, "shell")
        # ---- speaker grille + LED ring (upper chest)
        p, nrm = self.body.point(0, D["speaker_z"], -1, 2.2)
        g = L.new_object(f"{n}_speaker_grille", L.mesh_cylinder("grille", 21.5, 1.6, 64, bevel=0.6),
                         self.c_shell, self.m_grille, sharp_angle=40)
        L.set_xform(g, self.tl(*p), mat3=L.z_to(nrm))
        self.add(g, tb, "shell")
        bez = L.new_object(f"{n}_ring_bezel", L.mesh_tube_ring("rb", 34.5, 22.5, 2.4, 96),
                           self.c_shell, self.m_white, sharp_angle=40)
        L.set_xform(bez, self.tl(*(p - nrm * 0.2)), mat3=L.z_to(nrm))
        L.add_bevel_mod(bez, 0.6, 2, 30)
        self.add(bez, tb, "shell")
        ring = L.new_object(f"{n}_led_ring", L.mesh_torus("ledring", 28.5, 2.5, 96, 18, sz=0.7),
                            self.c_shell, self.m_led)
        L.set_xform(ring, self.tl(*(p + nrm * 1.2)), mat3=L.z_to(nrm))
        self.add(ring, tb, "led")
        # ---- ultrasonic distance sensor: two transducers low on the chest, looking ahead & slightly down
        fwd = Vector((0.0, -1.0, -0.12)).normalized()
        m3f = L.basis_from_axes(x=(1, 0, 0), z=fwd)
        can_c = None
        for i, gx in enumerate((14.0, -14.0)):
            gp, gn = self.body.point(gx, D["us_z"], -1, 0.0)
            rim = L.new_object(f"{n}_ultrasonic_rim_{i}", L.mesh_tube_ring("ur", 10.8, 8.3, 3.0, 72),
                               self.c_shell, self.m_alu, sharp_angle=40)
            L.set_xform(rim, self.tl(*(gp + fwd * 1.6)), mat3=m3f)
            L.add_bevel_mod(rim, 0.5, 2, 30)
            self.add(rim, tb, "shell")
            self.cyl(f"{n}_ultrasonic_tx_{i}", 8.3, 0.6, self.tl(*(gp + fwd * 2.5)), fwd, self.c_shell,
                     self.m_mesh, tb, "shell")
            can_c = gp - fwd * (2.2 + 6.2)
            self.cyl(f"{n}_ultrasonic_can_{i}", 8.0, 12.0, self.tl(*can_c), fwd, self.c_elec, self.m_alu, tb)
        cc = Vector((0.0, can_c.y, can_c.z)) - fwd * 6.8
        self.block(f"{n}_ultrasonic_PCB", (45, 1.6, 20), self.tl(*cc), self.c_elec, self.m_pcb_blue, tb,
                   m3=L.basis_from_axes(x=(1, 0, 0), y=fwd), bevel=0.3)
        # ---- rear: vent grille (Jetson airflow), carry handle, power switch, badge
        me = L.mesh_polar_patch(f"{n}_rear_vent", self.body, 0, 66, 30, 15, n=3.0, rings=10,
                                segs=72, off=0.7, side=+1)
        vent = L.new_object(me.name, me, self.c_shell, self.m_vent)
        L.set_xform(vent, (0, 0, T))
        L.add_solidify(vent, 0.8, offset=1)
        self.add(vent, tb, "shell")
        for i in range(6):
            zz = 56.5 + i * 4.0
            pp, nn = self.body.point(0, zz, +1, 1.4)
            self.block(f"{n}_vent_slat_{i}", (54 - abs(i - 2.5) * 6, 1.4, 1.6), self.tl(*pp),
                       self.c_shell, self.m_shell, tb, "shell", bevel=0.6, check=False,
                       m3=L.basis_from_axes(x=(1, 0, 0), z=nn))
        # carry handle (also the safe place to grab PIP when it tumbles)
        hz = 90.0
        pts = []
        for xx, out, dz in ((-25, -1.0, 0.0), (-23.5, 8.0, 1.0), (-15, 14.0, 1.8), (0, 16.0, 2.2),
                            (15, 14.0, 1.8), (23.5, 8.0, 1.0), (25, -1.0, 0.0)):
            pp, _ = self.body.point(xx, hz + dz, +1, out)
            pts.append(self.tl(*pp))
        handle = L.tube_along(f"{n}_handle", pts, 4.2, self.c_shell, self.m_trim)
        self.add(handle, tb, "shell")
        for s2 in (-1, 1):
            pp, nn = self.body.point(s2 * 25.0, hz, +1, 0.8)
            self.cyl(f"{n}_handle_boss_{'LR'[s2 > 0]}", 7.5, 3.0, self.tl(*pp), nn, self.c_shell, self.m_trim,
                     tb, "shell", bevel=1.0)
        sp, sn = self.body.point(-42, 80, +1, 1.0)
        self.block(f"{n}_power_switch_base", (13, 8, 3.0), self.tl(*sp), self.c_shell, self.m_joint, tb,
                   "shell", bevel=1.0, check=False, m3=L.basis_from_axes(x=(1, 0, 0), z=sn))
        self.block(f"{n}_power_switch", (6, 4, 4.0), self.tl(*(sp + sn * 2.5)), self.c_shell,
                   self.M("switch", "#E0322E", rough=0.4), tb, "shell", bevel=0.8, check=False,
                   m3=L.basis_from_axes(x=(1, 0, 0), z=sn))
        tp2, tn2 = self.body.point(0, 41, +1, 0.6)
        txt = L.text_mesh(f"{n}_badge", "PIP-01", 7.5, 0.8, self.c_shell, self.m_joint)
        L.set_xform(txt, self.tl(*tp2), mat3=L.basis_from_axes(x=(-1, 0, 0), z=tn2))
        self.add(txt, tb, "shell")
        self.build_collar()
        self.build_torso_internals()

    def build_collar(self):
        """Neck: a collar ring on the body opening + a ribbed TPU bellows over the neck servos."""
        n = self.name
        top_r, top_z = BODY_PROFILE[-1]
        ring = L.new_object(f"{n}_collar", L.mesh_torus("collar", top_r + 0.8, 3.6, 96, 16), self.c_shell,
                            self.m_trim)
        L.set_xform(ring, self.tl(0, BODY_YOFF, top_z + 0.6))
        self.add(ring, "torso", "shell")
        for i in range(3):
            rib = L.new_object(f"{n}_neck_bellows_{i}", L.mesh_torus("bel", 30.5 - i * 0.8, 2.7, 72, 12),
                               self.c_shell, self.m_tpu)
            L.set_xform(rib, self.tl(0, 2.0, top_z + 3.4 + i * 4.6))
            self.add(rib, "neck_pitch", "shell")

    def build_torso_internals(self):
        tb = "torso"
        E = self.c_elec
        tl = self.tl
        n = self.name
        # ---- Level 1 (z 0..37): hip-yaw servos (legs), battery, bus adapters A/B, IMU, speaker
        self.block(f"{n}_battery_3S2200", (34, 106, 25), tl(0, 10, 16), E, self.m_battery, tb, bevel=2.5)
        self.block(f"{n}_battery_label", (34.4, 60, 12), tl(0, 4, 16), E,
                   self.M("batt_label", "#E8B21C", rough=0.4), tb, bevel=0.5, check=False)
        self.block(f"{n}_IMU_BNO085", (25.4, 17.8, 1.6), tl(0, 0, 29.8), E, self.m_pcb_blk, tb, bevel=0.3)
        for side, sx in (("A", 1), ("B", -1)):
            self.block(f"{n}_BusAdapter_{side}_12V", (12, 42, 33), tl(sx * 59.5, 3, 20), E, self.m_pcb_blue, tb,
                       bevel=0.6)
        # speaker (the Hack Pack speaker, ~40 mm) right behind the belly grille
        sp, sn = self.body.point(0, D["speaker_z"], -1, -13.0)
        self.cyl(f"{n}_HackPack_speaker", 20.0, 16.0, tl(*sp), sn, E, self.M("speaker", "#1A1B1E"), tb, r2=12)
        self.disc_check(f"{n}_speaker", tl(*sp), sn, 20.0, 16.0)
        rp, rn = self.body.point(0, D["speaker_z"], -1, -3.4)
        ringpcb = L.new_object(f"{n}_LED_ring_PCB", L.mesh_tube_ring("lrp", 30.0, 22.0, 1.6, 64), E, self.m_pcb_blk)
        L.set_xform(ringpcb, tl(*rp), mat3=L.z_to(rn))
        self.add(ringpcb, tb, "elec")
        self.block(f"{n}_NeoDriver", (25.4, 17.8, 4), tl(-30, -42, 31), E, self.m_pcb_blk, tb, bevel=0.3)
        self.block(f"{n}_UBEC_6V", (18, 36, 10), tl(36, -32, 18), E, self.m_pcb_blk, tb, bevel=1.5)
        # ---- Level 2 (z 38..73): Jetson Orin Nano Super dev kit, lying flat, fan up
        jy = 3.0
        self.box_from(f"{n}_Jetson_devkit", Vector(tl(0, jy, 55.2)), Matrix.Identity(3), (103, 90.5, 34.8))
        self.block(f"{n}_Jetson_carrier_PCB", (100, 79, 1.6), tl(0, jy - 5.75, 42.6), E, self.m_pcb_blk, tb,
                   bevel=0.4, check=False)
        self.block(f"{n}_Jetson_module", (69.6, 45, 4.0), tl(0, jy - 9, 45.4), E, self.m_pcb, tb, bevel=0.3,
                   check=False)
        self.block(f"{n}_Jetson_heatsink", (78, 60, 10), tl(0, jy - 8, 52.4), E, self.m_heatsink, tb, bevel=1.2,
                   check=False)
        for i in range(13):
            self.block(f"{n}_hs_fin_{i}", (1.2, 60, 8), tl(-36 + i * 6, jy - 8, 61.4), E,
                       self.m_heatsink, tb, bevel=0.2, check=False)
        self.cyl(f"{n}_Jetson_fan", 19.0, 7.0, tl(0, jy - 8, 69.0), (0, 0, 1), E, self.m_black, tb)
        self.cyl(f"{n}_Jetson_fan_hub", 7.0, 7.6, tl(0, jy - 8, 69.0), (0, 0, 1), E,
                 self.M("fan_hub", "#2A2D33"), tb)
        for i, (w, h, dx) in enumerate(((15, 16, -36), (15, 16, -19), (16, 13.5, 1), (9, 11, 17), (16, 13.5, 33))):
            self.block(f"{n}_Jetson_port_{i}", (w, 12, h), tl(dx, jy + 39.25, 43.4 + h / 2), E, self.m_alu, tb,
                       bevel=0.6, check=False)
        self.block(f"{n}_NVMe_SSD", (22, 42, 2.4), tl(-24, jy - 2, 40.2), E, self.m_pcb_blk, tb,
                   bevel=0.3, check=False)
        # ---- Level 3 (z 74..112): neck-pitch servo, arm micro-servos, bus adapter C, power
        npv = D["neck_pitch"]
        self.servo(f"{n}_neckpitch_servo", tl(npv[0] + 17.5, npv[1], npv[2]), (1, 0, 0), (0, 1, 0), tb, "STS3215")
        s = D["shoulder"]
        k = math.radians(D["arm_skew"])
        for side, sx in (("L", 1), ("R", -1)):
            a = Vector((sx * math.cos(k), math.sin(k), 0))
            self.servo(f"{n}_arm_servo_{side}", tl(sx * s[0], s[1], s[2]), tuple(a), (0, 0, -1), tb, "STS3032")
        self.block(f"{n}_BusAdapter_C_6V", (42, 33, 10), tl(0, 43.5, 78.5), E, self.m_pcb_blue, tb, bevel=0.6)
        self.block(f"{n}_BuckBoost_12V_Jetson", (44, 36, 14), tl(0, -38, 81), E, self.M("potted", "#25282E"), tb,
                   bevel=2.0)
        self.block(f"{n}_INA237_monitor", (22.9, 22.9, 8), tl(-35, -33, 79), E, self.m_pcb_blk, tb, bevel=0.3)
        for i, xx in enumerate((-12, 12)):
            self.block(f"{n}_WAGO_{i}", (18.7, 20.2, 8.5), tl(xx, -36, 92.5), E, self.m_wago_body, tb, bevel=1.5)
            for kk in range(5):
                self.block(f"{n}_WAGO_{i}_lever{kk}", (3.0, 16, 3.6), tl(xx - 7.4 + kk * 3.7, -36, 98.0), E,
                           self.m_wago, tb, bevel=0.6, check=False)
        self.cyl(f"{n}_fuse_holder", 6, 30, tl(37, -31, 79), (1, 0, 0), E, self.M("fuse", "#C21E2A"), tb)
        self.cables()

    def cables(self):
        tl = self.tl
        E = self.c_elec
        n = self.name
        o = L.tube_along(f"{n}_cable_USB_head", [tl(-36, 50, 50), tl(-30, 56, 70), tl(-14, 44, 96),
                                                 tl(-8, 20, 112), tl(-6, 22, 140)], 1.9, E, self.m_black)
        self.add(o, "torso", "cable")
        o = L.tube_along(f"{n}_cable_qwiic", [tl(0, 9, 30.5), tl(-50, 30, 34), tl(-62, 30, 60),
                                              tl(-40, 30, 86), tl(-10, 30, 104), tl(-8, 26, 140)], 1.0, E,
                         self.m_qwiic)
        self.add(o, "torso", "cable")
        for i, (mat, dx) in enumerate(((self.m_red, -2.5), (self.m_black, 2.5))):
            o = L.tube_along(f"{n}_cable_batt_{i}", [tl(dx, 63, 16), tl(dx + 8, 66, 30), tl(dx + 30, 52, 60),
                                                     tl(dx + 40, 20, 78), tl(dx + 37, -20, 80)], 1.7, E, mat)
            self.add(o, "torso", "cable")
        for side, sx in (("L", 1), ("R", -1)):
            o = L.tube_along(f"{n}_cable_bus_{side}", [tl(sx * 59.5, -18, 8), tl(sx * 56, -22, -4),
                                                       tl(sx * 46, -18, -12), tl(sx * 40, -10, -6)], 1.3, E,
                             self.m_black)
            self.add(o, "torso", "cable")

    # ============================================================= NECK+HEAD
    def build_neck_head(self):
        hl, tl = self.hl, self.tl
        n = self.name
        npv = D["neck_pitch"]
        # neck bracket (moves with neck_pitch): U around the neck servo + top plate
        self.block(f"{n}_neck_plate", (34, 28, 3), tl(0, 6, 110.5), self.c_mech, self.m_mech,
                   "neck_pitch", "bracket", bevel=1.0, check=False)
        for s2, xx in ((1, 21.8), (-1, -20.5)):
            self.block(f"{n}_neck_ear_{s2}", (3, 22, 26), tl(xx, npv[1], npv[2] + 4), self.c_mech,
                       self.m_mech, "neck_pitch", "bracket", bevel=1.0, check=False)
        self.servo(f"{n}_headyaw_servo", tl(0, npv[1], D["head_yaw_z"]), (0, 0, 1), (0, 1, 0), "neck_pitch",
                   "STS3032", shell=None)
        hp_ = D["head_pitch"]
        self.block(f"{n}_yaw_plate", (36, 26, 2.5), tl(0, 6, D["head_yaw_z"] + 3.3), self.c_mech,
                   self.m_mech, "head_yaw", "bracket", bevel=0.8, check=False)
        self.servo(f"{n}_headpitch_servo", tl(15.5, hp_[1], hp_[2]), (1, 0, 0), (0, 1, 0), "head_yaw", "STS3032")
        hr = D["head_roll"]
        self.servo(f"{n}_headroll_servo", tl(0, hr[1] - 16.0, hr[2]), (0, -1, 0), (1, 0, 0), "head_pitch",
                   "STS3032")
        hb = "head_roll"
        H = self.head
        # ---- head shell
        me = H.mesh(f"{n}_head_shell", segs=112, cap_top=False)
        head = L.new_object(me.name, me, self.c_shell, self.m_shell)
        L.set_xform(head, hl(0, 0, 0))
        L.add_solidify(head, 2.0, offset=-1)
        L.add_subsurf(head, 1, 2)
        self.add(head, hb, "shell")
        # ---- face screen (smoked black acrylic): a big rounded-rectangle "screen face"
        vc, va, vb = (0.0, -4.0), 62.0, 40.0
        me = L.mesh_polar_patch(f"{n}_visor", H, vc[0], vc[1], va, vb, n=3.6, rings=26, segs=144, off=0.4)
        visor = L.new_object(me.name, me, self.c_shell, self.m_visor)
        L.set_xform(visor, hl(0, 0, 0))
        L.add_solidify(visor, 1.8, offset=1)
        L.add_bevel_mod(visor, 0.7, 2, 30)
        L.add_subsurf(visor, 1, 2)
        self.add(visor, hb, "shell")
        up = Vector((0, 0, 1))
        # ---- eyes: two round 1.28" LCDs with satin bezels
        for i, ex in enumerate((30.0, -30.0)):      # i=0 -> robot's left (+X)
            ep, en = H.point(ex, -5.0, -1, 2.55)
            m3 = L.basis_from_axes(y=(up - en * up.dot(en)), z=en)
            disc = self.uv_disc(f"{n}_eye_screen_{i}", 16.2)
            L.assign(disc, self.m_eyes[i])
            L.set_xform(disc, hl(*ep), mat3=m3)
            self.add(disc, hb, "eye")
            bez = L.new_object(f"{n}_eye_bezel_{i}", L.mesh_tube_ring("bz", 18.6, 16.0, 1.8, 96),
                               self.c_shell, self.m_alu, sharp_angle=40)
            L.set_xform(bez, hl(*(ep - en * 0.2)), mat3=m3)
            L.add_bevel_mod(bez, 0.5, 2, 30)
            self.add(bez, hb, "shell")
            bp = ep - en * 10.5
            self.cyl(f"{n}_eye_board_{i}", 19.5, 6.0, hl(*bp), en, self.c_elec, self.m_pcb_blk, hb, segs=48)
            self.disc_check(f"{n}_eye_board_{i}", hl(*bp), en, 19.5, 6.0)
        # ---- blush cheeks + smile: LEDs of the Qwiic LED Stick shining through
        #      printed light windows behind the visor (invisible when off)
        for i, cx in enumerate((26.0, -26.0)):
            cp_, cn_ = H.point(cx, -31.0, -1, 2.45)
            m3 = L.basis_from_axes(y=(up - cn_ * up.dot(cn_)), z=cn_) @ Matrix.Diagonal((1.0, 0.55, 1.0))
            ck = self.uv_disc(f"{n}_cheek_{i}", 7.5, segs=48)
            L.assign(ck, self.m_cheek)
            L.set_xform(ck, hl(*cp_), mat3=m3)
            self.add(ck, hb, "led")
            self.cheek_objs.append(ck)
        mouth_pts = []
        for k in range(9):
            t = -1 + 2 * k / 8
            mp, _ = H.point(10.5 * t, -29.0 - 3.2 * (1 - t * t), -1, 2.5)
            mouth_pts.append(hl(*mp))
        mouth = L.tube_along(f"{n}_mouth", mouth_pts, 1.15, self.c_shell, self.m_mouth)
        self.add(mouth, hb, "led")
        self.mouth_obj = mouth
        # ---- camera: wide-angle USB camera, lens at the top centre of the face screen
        cp, cn = H.point(0, 18.0, -1, 2.2)
        self.cyl(f"{n}_camera_ring", 5.4, 1.4, hl(*cp), cn, self.c_shell, self.m_alu, hb, "shell", bevel=0.4)
        self.cyl(f"{n}_camera_lens", 3.4, 1.6, hl(*(cp + cn * 0.35)), cn, self.c_shell, self.m_glass, hb, "shell")
        self.cyl(f"{n}_camera_barrel", 7.0, 20.5, hl(*(cp - cn * 12.25)), cn, self.c_elec, self.m_black, hb)
        cb = cp - cn * 24.5
        self.block(f"{n}_camera_USB_board", (26, 4, 26), hl(*cb), self.c_elec, self.m_pcb, hb,
                   m3=L.basis_from_axes(x=(1, 0, 0), y=cn), bevel=0.3)
        # ---- ear pods (cover the fixings that clamp the two head-shell halves together)
        for i, ang in enumerate((0.0, 180.0)):
            ep_, en_ = H.side_point(ang, -6.0, 0.0)
            self.cyl(f"{n}_ear_pod_{i}", 19.0, 6.0, hl(*(ep_ + en_ * 2.0)), en_, self.c_shell, self.m_trim, hb,
                     "shell", segs=64, bevel=1.6)
            self.cyl(f"{n}_ear_cap_{i}", 13.0, 3.2, hl(*(ep_ + en_ * 6.0)), en_, self.c_shell, self.m_accent, hb,
                     "shell", segs=64, bevel=1.2)
        # ---- antenna: flexible TPU whip with a soft ball tip (it bends instead of snapping in a tumble)
        ap, an = H.top_point(0.0, 8.0, 0.0)
        self.cyl(f"{n}_antenna_base", 8.0, 4.0, hl(*(ap + an * 1.0)), an, self.c_shell, self.m_trim, hb, "shell",
                 segs=48, bevel=1.4)
        base = ap + an * 2.5
        tip = base + Vector((0.0, 5.0, 21.0))
        stalk = L.tube_along(f"{n}_antenna", [hl(*base), hl(*(base + Vector((0, 0.7, 7.5)))),
                                              hl(*(base + Vector((0, 2.3, 14.5)))), hl(*tip)],
                             1.9, self.c_shell, self.m_tpu)
        self.add(stalk, hb, "shell")
        self.blob(f"{n}_antenna_tip", 6.2, 6.2, 6.2, 1.0, hl(*(tip + Vector((0, 1.0, 4.4)))), self.c_shell,
                  self.m_glow, hb, nu=16, nv=24)
        # ---- mic ports on top of the head (ReSpeaker Lite mics right underneath)
        for s2 in (1, -1):
            mp, mn = H.top_point(s2 * 32.0, 14.0, 0.3)
            self.cyl(f"{n}_mic_port_{s2}", 1.5, 0.8, hl(*mp), mn, self.c_shell, self.m_vent, hb, "shell")
        # ---- head internals
        E = self.c_elec
        self.block(f"{n}_ReSpeaker_Lite", (86, 35, 9.4), hl(0, 12, 44.0), E, self.m_pcb_blk, hb, bevel=0.5)
        ly = H.front_y(0, -31.0) + 6.6
        self.block(f"{n}_LED_stick_qwiic", (65, 3, 13), hl(0, ly, -31.0), E, self.m_pcb_blk, hb, bevel=0.3)
        for k in range(10):
            self.block(f"{n}_LED_stick_led_{k}", (4, 1.4, 4), hl(-29 + k * 6.4, ly - 2.2, -31.0), E, self.m_led, hb,
                       bevel=0.3, check=False)
        self.block(f"{n}_USB_hub", (50, 10, 30), hl(0, 50, -6.5), E, self.m_pcb_blk, hb, bevel=0.6)

    def uv_disc(self, name, r, segs=96):
        bm = bmesh.new()
        uv = bm.loops.layers.uv.new("UVMap")
        c = bm.verts.new((0, 0, 0))
        ring = [bm.verts.new((r * MM * math.cos(2 * math.pi * i / segs), r * MM * math.sin(2 * math.pi * i / segs), 0))
                for i in range(segs)]
        for i in range(segs):
            f = bm.faces.new((c, ring[i], ring[(i + 1) % segs]))
            for loop in f.loops:
                co = loop.vert.co
                loop[uv].uv = (co.x / (2 * r * MM) + 0.5, co.y / (2 * r * MM) + 0.5)
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        return L.new_object(name, me, self.c_shell, None, smooth=False)

    # =================================================================== ARMS
    def build_arms(self):
        """Stubby 1-DOF arms.  The shoulder axis is skewed 35 deg, so the one micro servo can both
        wave (arm swings out and forward) and push the body up off the floor."""
        s = D["shoulder"]
        n = self.name
        secs = [(-6, 9.0, 11.0), (0, 11.5, 13.5), (12, 11.8, 13.8), (28, 10.6, 12.6), (42, 10.0, 12.0),
                (50, 10.6, 12.4)]
        for side, sx in (("L", 1), ("R", -1)):
            b = f"arm.{side}"
            top = Vector(self.tl(sx * 80.0, s[1] + 3.0, s[2] + 3.0))
            d = Vector((sx * 0.32, 0.08, -1.0)).normalized()        # hangs down, slightly out and back
            me = L.mesh_loft(f"{n}_arm_{side}", secs, n=2.4, segs=48)
            ob = L.new_object(me.name, me, self.c_shell, self.m_arm)
            L.set_xform(ob, tuple(top), mat3=L.basis_from_axes(x=(1, 0, 0), z=d))
            L.add_subsurf(ob, 1, 2)
            self.add(ob, b, "shell")
            self.cyl(f"{n}_arm_cuff_{side}", 11.6, 4.0, tuple(top + d * 47.0), d, self.c_shell, self.m_trim, b,
                     "shell", segs=48, bevel=1.2)
            self.blob(f"{n}_hand_{side}", 12.5, 13.5, 12.0, 0.9, tuple(top + d * 58.5), self.c_shell,
                      self.m_accent, b)
            self.cyl(f"{n}_shoulder_cap_{side}", 12.0, 6.0, self.tl(sx * 69.0, s[1] + 1.0, s[2] + 2.0),
                     (sx, 0, 0), self.c_shell, self.m_joint, b, "shell", segs=48, bevel=1.5)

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
        """Angles in degrees.  Keys: hip_yaw, hip_roll, hip_pitch, knee, ankle (both legs) or
        <joint>.L / <joint>.R, arm / arm.L / arm.R, neck_pitch, head_yaw, head_pitch, head_roll,
        torso_pitch / torso_roll (whole-body attitude)."""
        pbs = self.rig.pose.bones
        for pb in pbs:
            pb.rotation_euler = (0, 0, 0)
        full = dict(STAND)
        full.update(ang)
        for key, val in full.items():
            if key.startswith("torso"):
                continue
            names = [key] if key in pbs else [f"{key}.L", f"{key}.R"]
            for nm in names:
                if nm not in pbs:
                    continue
                pb = pbs[nm]
                a = math.radians(val)
                side = nm[-1] if nm[-2] == '.' else ''
                if self.axes[nm] == 'X':
                    pb.rotation_euler = (a, 0, 0)
                else:
                    if nm.startswith('arm'):
                        a = -a              # positive = arm raised forward / outward
                    s = -1 if side == 'R' else 1      # mirror yaw / roll / arm motion on the right side
                    pb.rotation_euler = (0, s * a, 0)
        tp = math.radians(full.get("torso_pitch", 0.0))
        tr = math.radians(full.get("torso_roll", 0.0))
        pbs["torso"].rotation_euler = (tp, 0, tr)
        bpy.context.view_layer.update()

    def ground(self, extra=0.0, xy=None, rot_z=None):
        """Drop the robot so its lowest point touches z=0 (+extra mm)."""
        if rot_z is not None:
            self.rig.rotation_euler = (0, 0, math.radians(rot_z))
        if xy is not None:
            self.rig.location.x, self.rig.location.y = xy[0] * MM, xy[1] * MM
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        zmin = 1e9
        for ob, bone in self.parts:
            if ob is None or ob.type != 'MESH':
                continue
            if ob.get("pip_part") not in ("sole", "shell", "eye"):
                continue
            ev = ob.evaluated_get(dg)
            mw = ev.matrix_world
            for c in ev.bound_box:
                zmin = min(zmin, (mw @ Vector(c)).z)
        self.rig.location.z += -zmin + extra * MM
        bpy.context.view_layer.update()

    # ================================================================ CHECKS
    def packaging_report(self):
        """AABB overlap check between internal components + 'inside the shell' check (rest pose)."""
        out = []
        bx = self.boxes
        for i in range(len(bx)):
            for j in range(i + 1, len(bx)):
                n1, c1, e1 = bx[i][:3]
                n2, c2, e2 = bx[j][:3]
                ov = [e1[k] + e2[k] - abs(c1[k] - c2[k]) for k in range(3)]
                if min(ov) > 0.6:
                    out.append(f"OVERLAP {n1.split('_', 1)[1]} <-> {n2.split('_', 1)[1]}  depth={min(ov):.1f}mm")
        T = self.T
        hc = D["head_center"]
        for nm, c, e, shell, pts in bx:
            if shell is None:
                continue
            worst = 0.0
            for p in pts:
                if True:
                    if True:
                        zt = p.z - T
                        if zt < BODY_PROFILE[-1][1]:
                            if zt < BODY_PROFILE[0][1]:
                                continue
                            r = self.body.r_at(zt)
                            q = self.body.rho(p.x, p.y)
                            lim = r - 2.2
                        else:
                            zh = p.z - (T + hc[2])
                            if zh < HEAD_PROFILE[0][1]:
                                continue
                            r = self.head.r_at(zh)
                            q = self.head.rho(p.x, p.y)
                            lim = r - 2.0
                        if q > lim:
                            worst = max(worst, q - lim)
            if worst > 0.8:
                out.append(f"OUTSIDE {nm.split('_', 1)[1]} pokes {worst:.1f}mm through shell")
        return out

    def stats(self):
        """Overall dimensions in the current pose (mm)."""
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        lo = Vector((1e9,) * 3)
        hi = Vector((-1e9,) * 3)
        for ob, bone in self.parts:
            if ob.type != 'MESH' or ob.get("pip_part") not in ("shell", "sole", "eye", "led"):
                continue
            ev = ob.evaluated_get(dg)
            for c in ev.bound_box:
                w = ev.matrix_world @ Vector(c)
                lo = Vector(map(min, lo, w))
                hi = Vector(map(max, hi, w))
        return (hi - lo) / MM

    def set_face(self, eyes=("open", "open"), look=(0.0, 0.0), cheeks=0.0, mouth=1.0):
        """Facial expression: the graphics on the two LCD eyes (open, happy, heart, sleepy, wink,
        surprised, dizzy), where they look (-1..1, -1..1), and the brightness (0..1) of the blush
        cheeks and the smile, which are LEDs of the LED stick behind the face screen."""
        p = self.pal
        for i, kind in enumerate(eyes):
            arr = pip_eyes.eye_image(kind, 512, iris=p["eye"], iris_dark=tuple(c * 0.25 for c in p["eye"]),
                                     look=look, mirror=(i == 1))
            img = pip_eyes.make_blender_image(f"{self.name}_eye_{i}_{kind}_{look[0]:.2f}_{look[1]:.2f}", arr)
            for nd in self.m_eyes[i].node_tree.nodes:
                if nd.type == 'TEX_IMAGE':
                    nd.image = img
        for ob in self.cheek_objs:
            ob.hide_render = ob.hide_viewport = cheeks <= 0.0
        L._set(L._bsdf(self.m_cheek), "Emission Strength", 2.5 * max(cheeks, 0.0))
        if self.mouth_obj is not None:
            self.mouth_obj.hide_render = self.mouth_obj.hide_viewport = mouth <= 0.0
            L._set(L._bsdf(self.m_mouth), "Emission Strength", 4.0 * max(mouth, 0.0))

    def set_eyes(self, kinds=("open", "open"), look=(0.0, 0.0)):
        self.set_face(kinds, look)

    def mass_report(self):
        """Rough mass budget (g) from the bill of materials, used by docs and the sim."""
        return MASS_BUDGET

    # ================================================================== BUILD
    def build(self):
        self.make_materials()
        self.make_rig()
        self.build_legs()
        self.build_torso()
        self.build_neck_head()
        self.build_arms()
        self.parent_all()
        self.set_face(self.eyes, self.look, cheeks=0.0, mouth=1.0)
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
    save = None
    palette = "arctic"
    if "--save" in argv:
        save = argv[argv.index("--save") + 1]
    if "--palette" in argv:
        palette = argv[argv.index("--palette") + 1]
    clear_scene()
    r = Robot("PIP", palette, eyes=("open", "open")).build()
    rep = r.packaging_report()
    print("PACKAGING CHECK:", "OK" if not rep else f"{len(rep)} issue(s)")
    for line in rep:
        print("  ", line)
    w, d, h = r.stats()
    print(f"SIZE (standing): width {w:.0f} mm, depth {d:.0f} mm, height {h:.0f} mm")
    if save:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(save), compress=True)
        print("saved", save)
    return r


if __name__ == "__main__":
    main()
