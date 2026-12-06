"""
render_pip.py - studio, cameras and the full render set for PIP Mini.

    python render_pip.py [--out ../renders] [--quick] [--only hero,sheet] [--skip roll]

(or `blender --background --python render_pip.py -- --out ../renders`)

Jobs, in order (pick some with --only, drop some with --skip):
    blend   save blender/pip.blend  (the posable model: Pose Mode on "PIP_Rig")
    glb     export blender/pip.glb  (standing pose; for web viewers and quick looks)
    hero    3/4 studio beauty shot
    sheet   orthographic front / side / back design sheet with dimensions and callouts
    xray    ghosted shells showing every internal part, with labelled callouts
    poses   six poses: walk, wave, curious, look down, nap, sing
    moods   the seven moods of the eye ring on one sheet
    depth   how the camera and the laser measure distance
    squad   the five colourways together
    roll    forward roll (somersault) motion study

Cycles (CPU) + OpenImageDenoise render the images; PIL draws the sheets.
--quick renders everything small and noisy (for checking layouts) and skips blend/glb.
"""
import os
import sys
import math
import time

_here = os.path.dirname(os.path.abspath(__file__))
if _here not in sys.path:
    sys.path.insert(0, _here)

import bpy
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

import pip_lib as L
import build_pip as B

S = dict(scale=1.0, sfac=1.0)          # resolution scale / sample factor (--quick lowers both)
WORK = None                            # folder for intermediate renders
BG = (245, 243, 238)                   # sheet paper colour
INK = (34, 38, 46)
SUB = (108, 115, 126)
ACC = (247, 135, 1)                    # PIP orange


def RES(w, h):
    k = S["scale"]
    return (max(64, int(w * k)) // 2 * 2, max(64, int(h * k)) // 2 * 2)


def SAMP(n):
    return max(6, int(n * S["sfac"]))


# --------------------------------------------------------------------------- #
#  Studio
# --------------------------------------------------------------------------- #
def setup_render(samples=128, res=(1600, 1600), transparent=False):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    cy = sc.cycles
    cy.device = 'CPU'
    cy.samples = samples
    cy.use_adaptive_sampling = True
    cy.adaptive_threshold = 0.02
    cy.use_denoising = True
    try:
        cy.denoiser = 'OPENIMAGEDENOISE'
    except Exception:
        pass
    cy.max_bounces = 8
    cy.glossy_bounces = 4
    cy.transmission_bounces = 6
    cy.transparent_max_bounces = 24
    cy.caustics_reflective = False
    cy.caustics_refractive = False
    cy.blur_glossy = 1.0
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = transparent
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA' if transparent else 'RGB'
    try:
        sc.view_settings.view_transform = 'Khronos PBR Neutral'
        sc.view_settings.look = 'None'
    except Exception:
        try:
            sc.view_settings.view_transform = 'Filmic'
        except Exception:
            pass
    sc.view_settings.exposure = 0.0
    return sc


def world(color=(0.86, 0.90, 0.96), strength=0.25):
    w = bpy.data.worlds.get("Studio") or bpy.data.worlds.new("Studio")
    bpy.context.scene.world = w
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = (*color, 1)
    bg.inputs['Strength'].default_value = strength
    return w


def cyclorama(color="#DCE6F2", size=6.0, radius=0.9, name="Cyc"):
    """Floor that curves up into a back wall (infinite-studio look)."""
    import bmesh
    bm = bmesh.new()
    prof = []
    y0, y1 = -size / 2, 1.2
    for i in range(12):
        prof.append((y0 + (y1 - y0) * i / 11, 0.0))
    for i in range(1, 17):
        a = (math.pi / 2) * i / 16
        prof.append((y1 + radius * math.sin(a), radius * (1 - math.cos(a))))
    for i in range(1, 6):
        prof.append((y1 + radius, radius + 3.0 * i / 5))
    rows = []
    for (y, z) in prof:
        rows.append([bm.verts.new((x, y, z)) for x in (-size / 2, -size / 6, size / 6, size / 2)])
    for ra, rb in zip(rows, rows[1:]):
        for k in range(3):
            bm.faces.new((ra[k], ra[k + 1], rb[k + 1], rb[k]))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    L.get_collection("Studio").objects.link(ob)
    for p in me.polygons:
        p.use_smooth = True
    L.assign(ob, L.mat_principled(name + "_mat", B.srgb(color), rough=0.6, spec=0.3))
    return ob


def shadow_catcher(size=6.0):
    me = bpy.data.meshes.new("ShadowCatcher")
    h = size / 2
    me.from_pydata([(-h, -h, 0), (h, -h, 0), (h, h, 0), (-h, h, 0)], [], [(0, 1, 2, 3)])
    ob = bpy.data.objects.new("ShadowCatcher", me)
    L.get_collection("Studio").objects.link(ob)
    ob.is_shadow_catcher = True
    ob.hide_render = True
    return ob


def area_light(name, loc, target, size, energy, color=(1, 1, 1), shape='DISK'):
    ld = bpy.data.lights.get(name) or bpy.data.lights.new(name, 'AREA')
    ld.shape = shape
    ld.size = size
    ld.energy = energy
    ld.color = color
    ob = bpy.data.objects.get(name) or bpy.data.objects.new(name, ld)
    if ob.name not in L.get_collection("Studio").objects:
        L.get_collection("Studio").objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return ob


def studio(bg="#DCE6F2"):
    world()
    cyclorama(bg, size=12.0)
    shadow_catcher()
    area_light("Key", (-0.9, -1.1, 1.2), (0, 0, 0.22), 0.9, 34, (1.0, 0.95, 0.88))
    area_light("Fill", (1.2, -0.7, 0.55), (0, 0, 0.22), 1.2, 10, (0.85, 0.92, 1.0))
    area_light("Rim", (0.6, 1.0, 1.0), (0, 0, 0.26), 0.6, 24, (1.0, 0.97, 0.92))
    area_light("Top", (0.0, 0.0, 1.7), (0, 0, 0.0), 1.4, 10, (1, 1, 1))


def studio_mode(transparent):
    """transparent: no cyclorama, shadow-catcher floor, transparent film (for the sheets)."""
    sc = bpy.context.scene
    sc.render.film_transparent = transparent
    sc.render.image_settings.color_mode = 'RGBA' if transparent else 'RGB'
    bpy.data.objects["Cyc"].hide_render = transparent
    bpy.data.objects["ShadowCatcher"].hide_render = not transparent


def cyc_color(hexcol):
    m = bpy.data.materials["Cyc_mat"]
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*B.srgb(hexcol), 1)


def camera(name, loc, target, lens=70.0, ortho=None, fstop=None, focus=None, shift=(0.0, 0.0)):
    cd = bpy.data.cameras.get(name) or bpy.data.cameras.new(name)
    cd.clip_start = 0.01
    cd.clip_end = 50
    cd.shift_x, cd.shift_y = shift
    if ortho:
        cd.type = 'ORTHO'
        cd.ortho_scale = ortho
    else:
        cd.type = 'PERSP'
        cd.lens = lens
        cd.sensor_width = 36
        cd.sensor_fit = 'AUTO'
    if fstop:
        cd.dof.use_dof = True
        cd.dof.focus_distance = (Vector(loc) - Vector(focus if focus is not None else target)).length
        cd.dof.aperture_fstop = fstop
    else:
        cd.dof.use_dof = False
    ob = bpy.data.objects.get(name) or bpy.data.objects.new(name, cd)
    if ob.name not in L.get_collection("Studio").objects:
        L.get_collection("Studio").objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.camera = ob
    bpy.context.view_layer.update()
    return ob


def setres(res):
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = res


def shoot(path, samples, res):
    sc = bpy.context.scene
    sc.cycles.samples = samples
    setres(res)
    sc.render.filepath = os.path.abspath(path)
    t = time.time()
    bpy.ops.render.render(write_still=True)
    print(f"  rendered {os.path.basename(path)} ({res[0]}x{res[1]}, {samples} spp) in {time.time() - t:.0f}s",
          flush=True)


# --------------------------------------------------------------------------- #
#  Geometry queries
# --------------------------------------------------------------------------- #
def P(robot, part):
    return bpy.data.objects[f"{robot.name}_{part}"]


def bbox(objs):
    dg = bpy.context.evaluated_depsgraph_get()
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for ob in objs:
        ev = ob.evaluated_get(dg)
        mw = ev.matrix_world
        for c in ev.bound_box:
            w = mw @ Vector(c)
            for i in range(3):
                lo[i] = min(lo[i], w[i])
                hi[i] = max(hi[i], w[i])
    return lo, hi


def center(ob):
    lo, hi = bbox([ob])
    return (lo + hi) / 2


def exterior(robot):
    return [ob for ob, _ in robot.parts if ob.type == 'MESH' and not ob.hide_render
            and ob.get("pip_part") in ("shell", "sole", "eye", "trim", "servo", "horn", "bracket")]


def px(p, res):
    """world point (m) -> pixel (x right, y down) for the active camera."""
    sc = bpy.context.scene
    setres(res)
    co = world_to_camera_view(sc, sc.camera, Vector(p))
    return (co.x * res[0], (1.0 - co.y) * res[1])


def at_obj(robot, part, d=(0.0, 0.0, 0.0)):
    """centre of a part's bounding box (+ an offset in metres)."""
    return center(P(robot, part)) + Vector(d)


def find_lc(lc, name):
    if lc.name == name:
        return lc
    for ch in lc.children:
        r = find_lc(ch, name)
        if r:
            return r
    return None


def show_robot(robot, on=True):
    """take a whole robot in or out of the scene (out = not rendered and not ray-cast)"""
    lc = find_lc(bpy.context.view_layer.layer_collection, robot.name)
    if lc:
        lc.exclude = not on
    bpy.context.view_layer.update()


# --------------------------------------------------------------------------- #
#  2-D drawing (PIL)
# --------------------------------------------------------------------------- #
def font(size, bold=False):
    from PIL import ImageFont
    size = max(8, int(size))
    names = ["Inter-Bold.otf", "Inter-SemiBold.otf"] if bold else ["Inter-Medium.otf", "Inter-Regular.otf"]
    cands = [os.path.join("/usr/share/fonts/opentype/inter", n) for n in names]
    cands += (["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "C:/Windows/Fonts/arialbd.ttf",
               "/System/Library/Fonts/Supplemental/Arial Bold.ttf"] if bold else
              ["/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "C:/Windows/Fonts/arial.ttf",
               "/System/Library/Fonts/Supplemental/Arial.ttf"])
    for c in cands:
        if os.path.exists(c):
            return ImageFont.truetype(c, size)
    try:
        return ImageFont.load_default(size)
    except TypeError:
        return ImageFont.load_default()


def _arrow(d, tip, direction, size, fill):
    dx, dy = direction
    nx, ny = -dy, dx
    bx, by = tip[0] - dx * size, tip[1] - dy * size
    d.polygon([tip, (bx + nx * size * 0.36, by + ny * size * 0.36), (bx - nx * size * 0.36, by - ny * size * 0.36)],
              fill=fill)


def dim_h(d, x0, x1, y, text, k, ext=(), col=INK, bg=BG):
    """Horizontal dimension: arrows between x0 and x1 at height y; ext = [(x, y_from)] extension lines."""
    lw = max(1, round(2 * k))
    for (xe, ye) in ext:
        d.line([(xe, ye), (xe, y + (10 * k if y > ye else -10 * k))], fill=col, width=max(1, round(1.4 * k)))
    d.line([(x0, y), (x1, y)], fill=col, width=lw)
    _arrow(d, (x0, y), (-1, 0), 15 * k, col)
    _arrow(d, (x1, y), (1, 0), 15 * k, col)
    f = font(27 * k, True)
    tw = d.textlength(text, font=f)
    xm = (x0 + x1) / 2
    d.rectangle([xm - tw / 2 - 10 * k, y - 19 * k, xm + tw / 2 + 10 * k, y + 19 * k], fill=bg)
    d.text((xm, y), text, font=f, fill=col, anchor="mm")


def dim_v(d, x, y0, y1, text, k, ext=(), col=INK, bg=BG):
    """Vertical dimension at x between y0 (top) and y1 (bottom); ext = [(x_from, y)] extension lines."""
    lw = max(1, round(2 * k))
    for (xe, ye) in ext:
        d.line([(xe, ye), (x + (10 * k if x > xe else -10 * k), ye)], fill=col, width=max(1, round(1.4 * k)))
    d.line([(x, y0), (x, y1)], fill=col, width=lw)
    _arrow(d, (x, y0), (0, -1), 15 * k, col)
    _arrow(d, (x, y1), (0, 1), 15 * k, col)
    f = font(25 * k, True)
    tw = d.textlength(text, font=f)
    ym = (y0 + y1) / 2
    d.rectangle([x - tw / 2 - 8 * k, ym - 17 * k, x + tw / 2 + 8 * k, ym + 17 * k], fill=bg)
    d.text((x, ym), text, font=f, fill=col, anchor="mm")


def callouts(img, items, col_l, col_r, top, bottom, k, ink=INK, sub=SUB, line=(90, 96, 106), dot=ACC,
             gap=74, tsize=25, ssize=19, balance=False):
    """items: [(title, subtitle, (ax, ay), side)] with side 'L', 'R' or None (auto).
    Labels stack in a left column (right-aligned at col_l) and a right column (left-aligned at col_r)."""
    from PIL import ImageDraw
    d = ImageDraw.Draw(img)
    ft, fs = font(tsize * k, True), font(ssize * k)
    items = list(items)
    if balance:
        auto = sorted([it for it in items if it[3] is None], key=lambda it: it[2][0])
        half = (len(auto) + 1) // 2
        nl = sum(1 for it in items if it[3] == 'L')
        nr = sum(1 for it in items if it[3] == 'R')
        cut = max(0, min(len(auto), half + (nr - nl) // 2))
        fixed = [it for it in items if it[3] is not None]
        items = fixed + [(t, s_, a, 'L') for (t, s_, a, _) in auto[:cut]] + \
            [(t, s_, a, 'R') for (t, s_, a, _) in auto[cut:]]
    else:
        mid = (col_l + col_r) / 2
        items = [(t, s_, a, sd if sd else ('L' if a[0] < mid else 'R')) for (t, s_, a, sd) in items]
    g = gap * k
    for side in ("L", "R"):
        its = sorted([it for it in items if it[3] == side], key=lambda it: it[2][1])
        if not its:
            continue
        ys = [min(max(it[2][1], top), bottom) for it in its]
        for _ in range(400):
            moved = False
            for i in range(1, len(ys)):
                if ys[i] - ys[i - 1] < g - 0.5:
                    m = (g - (ys[i] - ys[i - 1])) / 2
                    ys[i - 1] -= m
                    ys[i] += m
                    moved = True
            ys = [min(max(y, top), bottom) for y in ys]
            if not moved:
                break
        for (title, subtitle, (ax, ay), _), y in zip(its, ys):
            if side == "L":
                xe, xk, anc = col_l, col_l + 22 * k, "r"
            else:
                xe, xk, anc = col_r, col_r - 22 * k, "l"
            d.line([(ax, ay), (xk, y), (xe, y)], fill=line, width=max(1, round(2 * k)), joint="curve")
            r = 6.5 * k
            d.ellipse([ax - r, ay - r, ax + r, ay + r], fill=dot, outline=(255, 255, 255), width=max(1, round(2 * k)))
            tx = xe - 8 * k if side == "L" else xe + 8 * k
            if subtitle:
                d.text((tx, y - 2 * k), title, font=ft, fill=ink, anchor=anc + "s")
                d.text((tx, y + 6 * k), subtitle, font=fs, fill=sub, anchor=anc + "t")
            else:
                d.text((tx, y), title, font=ft, fill=ink, anchor=anc + "m")


def paste_rgba(dst, src, xy):
    dst.paste(src, xy, src if src.mode == "RGBA" else None)


def text_block(d, x, y, lines, k, width=None):
    """lines = [(text, size, bold, colour)]; returns the y below the block.  Wraps to width px."""
    for txt, sz, bold, colr in lines:
        f = font(sz * k, bold)
        if not txt:
            y += sz * 0.7 * k
            continue
        words, cur = txt.split(" "), ""
        rows = []
        for w in words:
            t = (cur + " " + w).strip()
            if width and d.textlength(t, font=f) > width and cur:
                rows.append(cur)
                cur = w
            else:
                cur = t
        rows.append(cur)
        for r in rows:
            d.text((x, y), r, font=f, fill=colr, anchor="lt")
            y += (sz + 10) * k
    return y


# --------------------------------------------------------------------------- #
#  X-ray ghost
# --------------------------------------------------------------------------- #
GHOST = ("chest", "nose", "hood", "face_plate", "battery_door", "arm_pod", "arm_dot", "thigh_pod",
         "thigh_dots", "top_grille", "mic_holes", "back_vents", "side_dots", "face_dots", "mic_slot", "mic_grille",
         "alarm_window")


def ghost_material():
    m = bpy.data.materials.get("XrayGhost")
    if m:
        return m
    m = bpy.data.materials.new("XrayGhost")
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (0.75, 0.86, 1.0, 1)
    b.inputs['Roughness'].default_value = 0.35
    lw = nt.nodes.new('ShaderNodeLayerWeight')
    lw.inputs['Blend'].default_value = 0.22
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['To Min'].default_value = 0.03
    mr.inputs['To Max'].default_value = 0.5
    nt.links.new(lw.outputs['Facing'], mr.inputs['Value'])
    nt.links.new(mr.outputs['Result'], b.inputs['Alpha'])
    return m


def ghost_shell(robot, on=True):
    g = ghost_material()
    pre = robot.name + "_"
    for ob, _ in robot.parts:
        if ob.type != 'MESH':
            continue
        base = ob.name[len(pre):] if ob.name.startswith(pre) else ob.name
        if not base.startswith(GHOST):
            continue
        if on:
            ob["orig_mats"] = [m.name if m else "" for m in ob.data.materials]
            for i in range(len(ob.data.materials)):
                ob.data.materials[i] = g
        elif "orig_mats" in ob:
            for i, n in enumerate(ob["orig_mats"]):
                if n:
                    ob.data.materials[i] = bpy.data.materials[n]
            del ob["orig_mats"]


# --------------------------------------------------------------------------- #
#  Posing helpers
# --------------------------------------------------------------------------- #
def legs(left=None, right=None, tp=0.0, **both):
    """leg_ik angles for both legs: legs(dz=40) (crouch 40 mm) or
    legs(left=dict(dy=-30, dz=20), right=dict(dy=20)) (a step).  tp = torso pitch (deg)."""
    out = {}
    for side, a in (("L", left if left is not None else both), ("R", right if right is not None else both)):
        for key, val in B.Robot.leg_ik(torso_pitch=tp, **a).items():
            out[f"{key}.{side}"] = val
    return out


def stand(robot, rot_z=0.0, xy=None, extra=0.0, mood="neutral", **pose):
    """pose, drop onto the floor, then set the lights (the laser ray-cast needs the final placement)"""
    robot.pose(**pose)
    robot.ground(extra=extra, xy=xy, rot_z=rot_z)
    return robot.set_lights(mood=mood)


def face_toward(xy, cam_xy, amount=1.0):
    dx, dy = cam_xy[0] - xy[0], cam_xy[1] - xy[1]
    return math.degrees(math.atan2(dx, -dy)) * amount


# --------------------------------------------------------------------------- #
#  Jobs
# --------------------------------------------------------------------------- #
def job_blend(pip, out):
    stand(pip)
    camera("Cam_hero", (-0.56, -0.95, 0.37), (0.0, 0.0, 0.162), lens=78)
    path = os.path.join(os.path.dirname(out.rstrip("/")), "blender", "pip.blend")
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(path), compress=True, copy=True)
    print("  saved", path, f"({os.path.getsize(path) / 1e6:.1f} MB)", flush=True)


def job_glb(pip, out):
    import addon_utils
    try:
        addon_utils.enable("io_scene_gltf2", default_set=True)
    except Exception:
        pass
    stand(pip)
    for ob in bpy.context.view_layer.objects:
        ob.select_set(False)
    n = 0
    for ob, _ in pip.parts:
        if ob.type == 'MESH' and not ob.hide_render and ob.get("pip_part") not in ("spare", "fx"):
            ob.select_set(True)
            n += 1
    pip.rig.select_set(True)
    bpy.context.view_layer.objects.active = pip.rig
    path = os.path.join(os.path.dirname(out.rstrip("/")), "blender", "pip.glb")
    # web-friendly: export the cage meshes (no subdivision pass) with smooth shading
    subs = [md for ob, _ in pip.parts for md in ob.modifiers if md.type == 'SUBSURF' and md.show_viewport]
    for md in subs:
        md.show_viewport = False
    kw = dict(filepath=os.path.abspath(path), export_format='GLB', use_selection=True,
              export_apply=True, export_animations=False, export_yup=True)
    try:
        bpy.ops.export_scene.gltf(export_rest_position_armature=False, **kw)    # keep the standing pose
    except TypeError:
        bpy.ops.export_scene.gltf(**kw)
    for md in subs:
        md.show_viewport = True
    print("  exported", path, f"({n} meshes, {os.path.getsize(path) / 1e6:.1f} MB)", flush=True)


def job_hero(pip, out):
    res = RES(1600, 1600)
    stand(pip, mood="happy", head_yaw=-14, neck_pitch=-4, jaw=10, **{"arm.L": 128, "arm.R": 6})
    hc = at_obj(pip, "hood")
    camera("Cam_hero", (-0.56, -0.95, 0.36), (0.0, 0.0, 0.160), lens=92, fstop=4.0, focus=hc)
    shoot(os.path.join(out, "pip_hero.png"), SAMP(128), res)


SHEET_ORTHO = 0.40


def _sheet_view(pip, name, rot_z, res):
    stand(pip, rot_z=rot_z)
    camera("Cam_sheet", (0, -2.0, 0.158), (0, 0, 0.158), ortho=SHEET_ORTHO)
    path = os.path.join(WORK, f"sheet_{name.lower()}.png")
    shoot(path, SAMP(64), res)
    lo, hi = bbox(exterior(pip))
    v = dict(name=name, path=path, res=res, lo=lo, hi=hi,
             g=px((0, 0, 0), res), top=px((0, 0, hi.z), res),
             cam=px((0, 0, at_obj(pip, "cam_lens").z), res),
             shoulder=px((0, 0, at_obj(pip, "arm_servo_L_horn").z), res),
             hip=px((0, 0, at_obj(pip, "hippitch_servo_L_horn").z), res),
             left=px((lo.x, 0, 0), res), right=px((hi.x, 0, 0), res))
    A = lambda part, d=(0, 0, 0): px(at_obj(pip, part, d), res)
    if name == "FRONT":
        v["items"] = [
            ("Camera", "OV5647, 5 MP, in the eye", A("cam_lens"), 'L'),
            ("Depth laser", "your laser, 25 mm from the lens", A("laser_lens"), 'L'),
            ("Ultrasonic sensor", "HC-SR04P, 2 to 400 cm", A("us_can_0"), 'L'),
            ("Arms", "one 9 g servo each", A("mitten_R"), 'L'),
            ("Hips: 3 servos per leg", "yaw, roll and pitch", A("roll_cap_R"), 'L'),
            ("TPU grip soles", "", A("sole_R"), 'L'),
            ("Microphone", "yours, behind the grille", A("mic_slot"), 'R'),
            ("Eye ring", "lit from behind by your LEDs", A("eye_ring", (0.0135, 0, 0)), 'R'),
            ("Opening jaw", "moves while PIP talks", A("jaw"), 'R'),
            ("Tall chest", "your Raspberry Pi 5 inside", A("chest", (0.019, 0, 0.016)), 'R'),
            ("Knee + ankle servos", "SG90-size 9 g servos", A("knee_servo_L"), 'R'),
        ]
    elif name == "SIDE":
        v["items"] = [
            ("Hood", "your speaker under the top", A("hood", (0.0, 0, 0.019)), 'L'),
            ("Jaw hinge", "9 g servo inside the head", A("jaw_hub_0"), 'L'),
            ("Neck: 2 pitch servos", "nod and lean", A("neck_servo_1"), 'L'),
            ("Thigh pod", "covers hip + knee servos", A("thigh_pod_L"), 'L'),
            ("Bird-style legs", "knees bend backwards", A("knee_servo_L"), 'L'),
            ("Ankle servo", "keeps the foot flat", A("ankle_servo_L"), 'L'),
        ]
    else:
        v["items"] = [
            ("Head vents", "", A("back_vents"), 'L'),
            ("LiPo alarm", "shows the voltage, beeps when low", A("alarm_window"), 'L'),
            ("Hip yaw servos", "turn each leg", A("yaw_bracket_L"), 'L'),
            ("Cooling vents", "over the Pi 5", A("chest_vents"), 'R'),
            ("Battery backpack", "2S 1000 mAh LiPo, slides off", A("battery_door", (0, 0, 0.02)), 'R'),
            ("Ankles", "a 9 g servo each", A("ankle_servo_R"), 'R'),
        ]
    return v


def job_sheet(pip, out):
    from PIL import Image, ImageDraw
    res = RES(1400, 1300)
    k = S["scale"]
    studio_mode(True)
    views = [_sheet_view(pip, nm, rz, res) for nm, rz in (("FRONT", 0), ("SIDE", -90), ("BACK", 180))]
    studio_mode(False)
    stand(pip)
    mmpx = max(res) / (SHEET_ORTHO * 1000.0)
    m, title_h, foot_h = int(36 * k), int(236 * k), int(170 * k)
    pw, ph = res
    W, H = pw * 3 + m * 2, title_h + ph + foot_h
    sheet = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(sheet)
    # faint 10 mm grid (50 mm major) under each view, anchored on the ground line / centre line
    for i, v in enumerate(views):
        ox, oy = m + i * pw, title_h
        gy, cx = v["g"][1], pw / 2
        step = 10 * mmpx
        for j in range(-80, 80):
            yy = gy - j * step
            if 0 <= yy <= ph:
                d.line([(ox, oy + yy), (ox + pw, oy + yy)], fill=(228, 225, 218) if j % 5 else (214, 210, 202),
                       width=1)
            xx = cx + j * step
            if 0 <= xx <= pw:
                d.line([(ox + xx, oy), (ox + xx, oy + ph)], fill=(228, 225, 218) if j % 5 else (214, 210, 202),
                       width=1)
        d.rectangle([ox, oy, ox + pw - 1, oy + ph - 1], outline=(206, 201, 192), width=max(1, round(2 * k)))
    for i, v in enumerate(views):
        ox, oy = m + i * pw, title_h
        paste_rgba(sheet, Image.open(v["path"]).convert("RGBA"), (ox, oy))
    d = ImageDraw.Draw(sheet)
    for i, v in enumerate(views):
        ox, oy = m + i * pw, title_h
        S_ = lambda p: (ox + p[0], oy + p[1])
        gy = oy + v["g"][1]
        lx, rx = ox + v["left"][0], ox + v["right"][0]
        d.line([(ox + 20 * k, gy), (ox + pw - 20 * k, gy)], fill=(150, 146, 138), width=max(1, round(2 * k)))
        if v["name"] == "FRONT":
            wmm = (v["hi"].x - v["lo"].x) * 1000
            dim_h(d, lx, rx, gy + 58 * k, f"{wmm:.0f}", k, ext=[(lx, gy - 4 * k), (rx, gy - 4 * k)])
        if v["name"] == "SIDE":
            dmm = (v["hi"].x - v["lo"].x) * 1000
            dim_h(d, lx, rx, gy + 58 * k, f"{dmm:.0f}", k, ext=[(lx, gy - 4 * k), (rx, gy - 4 * k)])
            x0 = rx + 50 * k
            for j, key in enumerate(("top", "cam", "shoulder", "hip")):
                ytop = oy + v[key][1]
                hmm = (gy - ytop) / mmpx
                xd = x0 + j * 92 * k
                dim_v(d, xd, ytop, gy, f"{hmm:.0f}", k, ext=[(rx + 8 * k, ytop)])
            fl = font(19 * k)
            for j, lab in enumerate(("overall", "camera", "shoulder", "hip axis")):
                d.text((x0 + j * 92 * k, gy + 22 * k), lab, font=fl, fill=SUB, anchor="mt")
        items = [(t, s_, S_(a), sd) for (t, s_, a, sd) in v["items"]]
        callouts(sheet, items, ox + 380 * k, ox + pw - 380 * k, oy + 90 * k, oy + ph - 170 * k, k)
        d = ImageDraw.Draw(sheet)
        d.text((ox + 24 * k, oy + 20 * k), v["name"], font=font(30 * k, True), fill=INK, anchor="lt")
    # title block
    d.text((m, 96 * k), "PIP Mini", font=font(78 * k, True), fill=INK, anchor="ls")
    tw = d.textlength("PIP Mini", font=font(78 * k, True))
    d.text((m + tw + 24 * k, 96 * k), "budget Microduck-style companion robot  ·  general arrangement",
           font=font(40 * k), fill=SUB, anchor="ls")
    lo, hi = views[0]["lo"], views[0]["hi"]
    dep = views[1]["hi"].x - views[1]["lo"].x
    mass = pip.centre_of_mass()[0]
    printed = sum(it[1] for it in pip.mass_items(kinds=True) if it[4] == "printed")
    chips = [f"{hi.z * 1000:.0f} mm tall", f"{(hi.x - lo.x) * 1000:.0f} × {dep * 1000:.0f} mm plan",
             f"≈ {mass:.0f} g", "16 × 9 g servos", "Raspberry Pi 5", f"{printed:.0f} g of PLA + TPU", "no soldering"]
    x = m
    fc = font(27 * k, True)
    for c in chips:
        w_ = d.textlength(c, font=fc)
        d.rounded_rectangle([x, 128 * k, x + w_ + 36 * k, 182 * k], radius=27 * k, fill=(255, 255, 255),
                            outline=(214, 210, 202), width=max(1, round(2 * k)))
        d.text((x + 18 * k, 155 * k), c, font=fc, fill=INK, anchor="lm")
        x += w_ + 52 * k
    d.text((W - m, 96 * k), "standing pose · dimensions in mm · 10 mm grid", font=font(26 * k), fill=SUB,
           anchor="rs")
    # footer: scale bar + notes
    fy = title_h + ph + 60 * k
    bar = 100 * mmpx
    for j in range(5):
        d.rectangle([m + j * bar / 5, fy, m + (j + 1) * bar / 5, fy + 14 * k], fill=INK if j % 2 == 0 else BG,
                    outline=INK, width=max(1, round(1.5 * k)))
    d.text((m, fy + 26 * k), "0", font=font(22 * k), fill=INK, anchor="mt")
    d.text((m + bar, fy + 26 * k), "100 mm", font=font(22 * k), fill=INK, anchor="mt")
    d.text((m + bar + 120 * k, fy), "Printed PLA shells + TPU soles. Every joint is a 9 g hobby servo on one "
           "PCA9685 board; every electrical joint is a plug, a screw terminal or a WAGO lever.",
           font=font(23 * k), fill=SUB, anchor="lt")
    d.text((m + bar + 120 * k, fy + 36 * k), "A fan design inspired by Pollen Robotics' open-source Microduck "
           "(not affiliated, non-commercial). Drawn from build_pip.py, the same model as the packaging check and "
           "pip.glb.", font=font(23 * k), fill=SUB, anchor="lt")
    path = os.path.join(out, "pip_design_sheet.png")
    sheet.save(path, optimize=True)
    print("  composed", path, flush=True)


def job_xray(pip, out):
    from PIL import Image, ImageDraw
    res = RES(2400, 1600)
    k = S["scale"]
    stand(pip, mood="curious", head_yaw=-10)
    cyc_color("#243040")
    world(color=(0.35, 0.42, 0.55), strength=0.35)
    ghost_shell(pip, True)
    sb = P(pip, "spare_bay")
    sb.hide_render = False
    camera("Cam_xray", (-0.58, -0.94, 0.475), (0.0, 0.0, 0.161), lens=72)
    path = os.path.join(WORK, "xray_raw.png")
    shoot(path, SAMP(96), res)
    A = lambda part, d=(0, 0, 0): px(at_obj(pip, part, d), res)
    items = [
        ("Raspberry Pi 5 (yours)", "the brain: speech, vision, planning", A("pi5_cooler"), None),
        ("OV5647 camera", "5 MP, ribbon cable to the Pi", A("cam_board"), None),
        ("Laser (yours)", "depth by triangulation", A("laser_module"), None),
        ("USB sound card", "drives your speaker and mic", A("soundcard_pcb"), None),
        ("Speaker (yours)", "PIP's voice", A("speaker_frame"), None),
        ("Eye LEDs x4 (yours)", "light the eye ring from behind", A("eye_leds"), None),
        ("Spare bay 40 x 20 x 14 mm", "room for one more module", A("spare_bay"), None),
        ("PCA9685 servo driver", "16 servo plugs, I²C to the Pi", A("pca9685_plugs"), None),
        ("MOSFET switch", "turns the laser on and off", A("mosfet_pcb"), None),
        ("2S 1000 mAh LiPo", "7.4 V, in the backpack", A("battery", (0, 0, -0.015)), None),
        ("LiPo alarm", "beeps before the battery runs flat", A("lipo_alarm"), None),
        ("WAGO lever blocks", "the no-solder power hub", A("wago_0"), None),
        ("2 UBECs", "5 V for the Pi, 5 V for the servos", A("ubec_A"), None),
        ("IMU (MPU-6050)", "balance + fall detection", A("imu"), None),
        ("Ultrasonic sensor", "HC-SR04P, the 3.3 V version", A("us_board"), None),
        ("Leg servos x10", "SG90-size 9 g", A("knee_servo_R"), None),
        ("Neck servos x2", "9 g", A("neck_servo_2"), None),
        ("Head, jaw + arm servos x4", "9 g", A("headyaw_servo"), None),
    ]
    img = Image.open(path).convert("RGB")
    callouts(img, items, 560 * k, res[0] - 560 * k, 110 * k, res[1] - 70 * k, k, ink=(236, 239, 244),
             sub=(150, 160, 175), line=(170, 180, 195), dot=(255, 140, 60), gap=76, tsize=26, ssize=19,
             balance=True)
    d = ImageDraw.Draw(img)
    d.text((48 * k, 64 * k), "PIP MINI  X-RAY", font=font(46 * k, True), fill=(236, 239, 244), anchor="ls")
    d.text((48 * k, 100 * k), "everything runs on the Pi 5 · no soldering anywhere · green = spare bay",
           font=font(24 * k), fill=(150, 160, 175), anchor="ls")
    img.save(os.path.join(out, "pip_xray.png"), optimize=True)
    print("  composed pip_xray.png", flush=True)
    sb.hide_render = True
    ghost_shell(pip, False)
    cyc_color("#DCE6F2")
    world()


POSES = [
    ("WALK", "short, careful steps",
     dict(**legs(left=dict(dy=-20, dz=13), right=dict(dy=12)), **{"arm.L": -25, "arm.R": 30}, head_yaw=-8),
     "neutral", 0.0),
    ("WAVE", "one 9 g servo per arm",
     dict(**{"arm.L": 150, "arm.R": -5}, head_yaw=-12, neck_pitch=-6, jaw=12), "happy", 0.0),
    ("CURIOUS", "the camera has spotted something",
     dict(head_yaw=18, neck_pitch=8, head_pitch=6, **{"arm.R": 35}), "curious", 0.0),
    ("LOOK DOWN", "the laser measures the floor ahead",
     dict(**legs(dz=17), neck_pitch=30, head_pitch=22), "scanning", 0.0),
    ("NAP", "low crouch, power-saving mode",
     dict(**legs(dz=30), neck_pitch=30, head_pitch=-10, arm=-10), "sleepy", 0.0),
    ("SING", "PIP's voice comes from your speaker",
     dict(neck_pitch=-12, head_pitch=-10, jaw=20, **{"arm.L": 110, "arm.R": 60}), "happy", 0.0),
]


def job_poses(pip, out):
    from PIL import Image, ImageDraw
    res = RES(900, 1000)
    k = S["scale"]
    tiles = []
    for name, sub, pose, mood, extra in POSES:
        stand(pip, extra=extra, mood=mood, **pose)
        lo, hi = bbox(exterior(pip))
        tz = (lo.z + hi.z) / 2
        camera("Cam_pose", (-0.475, -0.88, tz + 0.145), (0.0, -0.007, tz - 0.003), lens=74)
        p = os.path.join(WORK, f"pose_{name.lower().replace(' ', '_')}.png")
        shoot(p, SAMP(48), res)
        tiles.append((name, sub, p))
    gap = int(12 * k)
    cols = 3
    W = res[0] * cols + gap * (cols - 1)
    H = res[1] * 2 + gap
    sheet = Image.new("RGB", (W, H), (255, 255, 255))
    d = ImageDraw.Draw(sheet)
    for i, (name, sub, p) in enumerate(tiles):
        x, y = (i % cols) * (res[0] + gap), (i // cols) * (res[1] + gap)
        sheet.paste(Image.open(p).convert("RGB"), (x, y))
        d.text((x + 40 * k, y + res[1] - 76 * k), name, font=font(48 * k, True), fill=INK, anchor="ls")
        d.text((x + 40 * k, y + res[1] - 40 * k), sub, font=font(25 * k), fill=SUB, anchor="ls")
    sheet.save(os.path.join(out, "pip_poses.png"), optimize=True)
    print("  composed pip_poses.png", flush=True)
    stand(pip)


MOOD_TILES = [
    ("Neutral", "neutral", {}),
    ("Happy", "happy", {"jaw": 12, "head_yaw": -6}),
    ("Curious", "curious", {"head_yaw": 10, "head_pitch": 6}),
    ("Listening", "listening", {"head_yaw": -8, "neck_pitch": -4}),
    ("Scanning", "scanning", {"neck_pitch": 4, "head_yaw": -6}),
    ("Sleepy", "sleepy", {"neck_pitch": 14, "head_pitch": 6}),
    ("Love", "love", {"jaw": 8, "head_yaw": 6}),
]


def job_moods(pip, out):
    from PIL import Image, ImageDraw
    res = RES(640, 640)
    k = S["scale"]
    tiles = []
    for name, mood, pose in MOOD_TILES:
        pip.pose(**pose)
        pip.ground()
        # in a close-up the beam would just streak at the lens: keep the laser lit, skip the beam
        pip.set_lights(mood=mood, laser=False)
        if mood == "scanning":
            L._set(L._bsdf(pip.m_laser_lens), "Emission Strength", 40.0)
        hc = at_obj(pip, "hood", (0, 0, -0.008))
        camera("Cam_face", tuple(hc + Vector((-0.16, -0.69, 0.066))), tuple(hc), lens=150)
        p = os.path.join(WORK, f"mood_{name.lower()}.png")
        shoot(p, SAMP(40), res)
        tiles.append((name, p))
    cols, gap, cap = 4, int(10 * k), int(64 * k)
    W = cols * res[0] + (cols - 1) * gap
    H = 2 * (res[1] + cap) + gap
    sheet = Image.new("RGB", (W, H), (255, 255, 255))
    d = ImageDraw.Draw(sheet)
    for i, (name, p) in enumerate(tiles):
        x, y = (i % cols) * (res[0] + gap), (i // cols) * (res[1] + cap + gap)
        sheet.paste(Image.open(p).convert("RGB"), (x, y))
        d.text((x + res[0] / 2, y + res[1] + cap / 2), name, font=font(34 * k, True), fill=INK, anchor="mm")
    x, y = 3 * (res[0] + gap), res[1] + cap + gap
    d.rectangle([x, y, x + res[0], y + res[1] + cap], fill=(27, 33, 42))
    lines = [("PIP's face", 44, True, (240, 242, 246)), ("", 16, False, None),
             ("The eye ring is a light guide round the camera lens, lit from behind by four of your LEDs. "
              "RGB LEDs give every mood its own colour; plain LEDs make the ring glow.", 24,
              False, (205, 212, 222)), ("", 10, False, None),
             ("The jaw moves as PIP talks, and the red dot is the laser taking a reading.",
              24, False, (205, 212, 222)), ("", 10, False, None),
             ("Moods come from the behaviour engine: voices, faces, touch, falls and battery level.", 24, False,
              (205, 212, 222))]
    text_block(d, x + 44 * k, y + 56 * k, lines, k, width=res[0] - 88 * k)
    sheet.save(os.path.join(out, "pip_moods.png"), optimize=True)
    print("  composed pip_moods.png", flush=True)
    stand(pip)


# laser depth maths (see docs/DESIGN.md): Z = f * b / x
F_PX = 635.0          # OV5647 camera (3.6 mm lens, 53.5 deg wide) focal length in pixels for a 640-px frame
BASE_MM = 25.0        # laser-to-lens baseline


def _depth_chart(w, h, k):
    """pixel offset of the laser dot vs distance: one series, hairline grid, sparse direct labels"""
    from PIL import Image, ImageDraw
    img = Image.new("RGB", (w, h), (255, 255, 255))
    d = ImageDraw.Draw(img)
    ink, ink2, grid, base, line = (25, 25, 25), (102, 102, 102), (231, 231, 231), (194, 194, 194), (210, 58, 46)
    l, r, t, b = 92 * k, w - 40 * k, 124 * k, h - 70 * k
    d.text((24 * k, 22 * k), "Laser dot offset in the image vs distance", font=font(26 * k, True), fill=ink,
           anchor="lt")
    d.text((24 * k, 56 * k), "640-px frame, f ≈ 635 px, baseline 25 mm", font=font(19 * k), fill=ink2, anchor="lt")
    zmin, zmax, xmax = 15.0, 200.0, 125.0
    X = lambda z: l + (z - zmin) / (zmax - zmin) * (r - l)
    Y = lambda v: b - v / xmax * (b - t)
    for v in (0, 25, 50, 75, 100, 125):
        d.line([(l, Y(v)), (r, Y(v))], fill=base if v == 0 else grid, width=1)
        d.text((l - 12 * k, Y(v)), f"{v}", font=font(18 * k), fill=ink2, anchor="rm")
    for z in (25, 50, 100, 150, 200):
        d.line([(X(z), b), (X(z), b + 6 * k)], fill=base, width=1)
        d.text((X(z), b + 12 * k), f"{z}", font=font(18 * k), fill=ink2, anchor="mt")
    d.text(((l + r) / 2, h - 18 * k), "distance to the dot (cm)", font=font(18 * k), fill=ink2, anchor="ms")
    d.text((l - 12 * k, t - 24 * k), "offset (px)", font=font(18 * k), fill=ink2, anchor="lm")
    pts = []
    zz = zmin
    while zz <= zmax + 1e-6:
        pts.append((X(zz), Y(min(xmax, F_PX * BASE_MM / (zz * 10.0)))))
        zz += 0.5
    d.line(pts, fill=line, width=max(2, round(2 * k)), joint="curve")
    for z in (30, 100, 200):
        v = F_PX * BASE_MM / (z * 10.0)
        cx, cy = X(z), Y(v)
        rr = 5 * k
        d.ellipse([cx - rr - 2 * k, cy - rr - 2 * k, cx + rr + 2 * k, cy + rr + 2 * k], fill=(255, 255, 255))
        d.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], fill=line)
        lab = f"{z} cm: {v:.0f} px"
        anchor = "rb" if z == 200 else "lb"
        d.text((cx + (-10 * k if z == 200 else 12 * k), cy - 10 * k), lab, font=font(19 * k, True), fill=ink,
               anchor=anchor)
    return img


def _depth_geometry(w, h, k):
    """top view: camera, laser 25 mm to its side, beam parallel to the optical axis, dot on a target"""
    from PIL import Image, ImageDraw
    img = Image.new("RGB", (w, h), (255, 255, 255))
    d = ImageDraw.Draw(img)
    ink, ink2, red, blue = (25, 25, 25), (102, 102, 102), (210, 58, 46), (40, 110, 200)
    d.text((24 * k, 22 * k), "Triangulation, seen from above", font=font(26 * k, True), fill=ink, anchor="lt")
    cy0 = h - 130 * k                    # camera / laser line
    tz = 120 * k                         # target line
    cxc = w * 0.60                       # camera x
    lx = cxc - 120 * k                   # laser x (drawn baseline, not to scale)
    # target wall
    d.line([(40 * k, tz), (w - 40 * k, tz)], fill=(150, 150, 150), width=max(2, round(3 * k)))
    d.text((w - 40 * k, tz - 10 * k), "object", font=font(18 * k), fill=ink2, anchor="rb")
    # optical axis (dashed) and laser beam
    for yy in range(int(tz), int(cy0), int(14 * k)):
        d.line([(cxc, yy), (cxc, yy + 7 * k)], fill=(160, 160, 160), width=1)
    d.line([(lx, cy0), (lx, tz)], fill=red, width=max(2, round(3 * k)))
    # camera ray to the dot
    d.line([(lx, tz), (cxc, cy0)], fill=blue, width=max(2, round(2 * k)))
    rr = 7 * k
    d.ellipse([lx - rr, tz - rr, lx + rr, tz + rr], fill=red)
    # devices
    d.rounded_rectangle([cxc - 34 * k, cy0, cxc + 34 * k, cy0 + 30 * k], radius=6 * k, fill=(40, 44, 52))
    d.text((cxc + 44 * k, cy0 + 15 * k), "camera", font=font(18 * k, True), fill=ink, anchor="lm")
    d.rounded_rectangle([lx - 14 * k, cy0, lx + 14 * k, cy0 + 30 * k], radius=4 * k, fill=(184, 150, 79))
    d.text((lx - 24 * k, cy0 + 15 * k), "laser", font=font(18 * k, True), fill=ink, anchor="rm")
    # baseline dimension
    yb = cy0 + 62 * k
    for xx in (lx, cxc):
        d.line([(xx, cy0 + 32 * k), (xx, yb + 8 * k)], fill=ink2, width=1)
    d.line([(lx, yb), (cxc, yb)], fill=ink, width=max(1, round(2 * k)))
    _arrow(d, (lx, yb), (-1, 0), 12 * k, ink)
    _arrow(d, (cxc, yb), (1, 0), 12 * k, ink)
    fb = font(18 * k, True)
    tw = d.textlength("b = 25 mm", font=fb)
    d.text(((lx + cxc) / 2 - tw / 2, yb + 10 * k), "b = 25 mm", font=fb, fill=ink, anchor="lt")
    # distance dimension
    xd = cxc + 60 * k
    d.line([(xd, tz), (xd, cy0)], fill=ink, width=max(1, round(2 * k)))
    _arrow(d, (xd, tz), (0, -1), 12 * k, ink)
    _arrow(d, (xd, cy0), (0, 1), 12 * k, ink)
    d.text((xd + 14 * k, (tz + cy0) / 2), "Z", font=font(26 * k, True), fill=ink, anchor="lm")
    # the image: dot offset x from the centre
    ix0, iy0 = w - 230 * k, cy0 - 180 * k
    d.rectangle([ix0, iy0, ix0 + 180 * k, iy0 + 120 * k], outline=(120, 120, 120), width=max(1, round(2 * k)),
                fill=(246, 247, 249))
    cxi, cyi = ix0 + 90 * k, iy0 + 60 * k
    d.line([(cxi, iy0 + 8 * k), (cxi, iy0 + 112 * k)], fill=(190, 190, 190), width=1)
    dxi = cxi - 46 * k
    d.ellipse([dxi - 5 * k, cyi - 5 * k, dxi + 5 * k, cyi + 5 * k], fill=red)
    d.line([(dxi, cyi + 18 * k), (cxi, cyi + 18 * k)], fill=ink, width=max(1, round(1.5 * k)))
    d.text(((dxi + cxi) / 2, cyi + 24 * k), "x px", font=font(17 * k, True), fill=ink, anchor="mt")
    d.text((ix0 + 90 * k, iy0 - 8 * k), "what the camera sees", font=font(17 * k), fill=ink2, anchor="mb")
    # formula
    d.text((24 * k, 64 * k), "Z = f · b / x", font=font(34 * k, True), fill=ink, anchor="lt")
    return img


def job_depth(pip, out):
    from PIL import Image, ImageDraw
    k = S["scale"]
    res = RES(1300, 1160)
    pose = dict(**legs(dz=13), neck_pitch=22, head_pitch=18, head_yaw=4)
    pip.pose(**pose)
    pip.ground(rot_z=0)
    pip.set_lights(mood="scanning", laser=False)
    # find where the beam lands on the floor, then put a toy block there
    pip.laser(True)
    beam = P(pip, "laser_dot")
    hit = Vector(beam.matrix_world.translation)
    pip.laser(False)
    import bmesh
    s = 0.05
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.06, segments=3, affect='EDGES')
    me = bpy.data.meshes.new("ToyBlock")
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    block = bpy.data.objects.new("ToyBlock", me)
    L.get_collection("Studio").objects.link(block)
    block.scale = (s, s, s)
    block.location = (hit.x, hit.y - 0.009, s / 2)
    block.rotation_euler = (0, 0, math.radians(18))
    L.assign(block, L.mat_principled("ToyBlock_mat", B.srgb("#2BB3A3"), rough=0.45, coat=0.3))
    bpy.context.view_layer.update()
    dist = pip.set_lights(mood="scanning")
    print(f"  laser distance {dist:.0f} mm" if dist else "  laser: no hit", flush=True)
    camera("Cam_depth", (-0.66, -0.73, 0.36), (0.0, -0.12, 0.137), lens=52)
    raw = os.path.join(WORK, "depth_raw.png")
    shoot(raw, SAMP(80), res)
    # compose: render on the left, geometry + chart + notes on the right
    W, H = RES(2400, 1300)
    sheet = Image.new("RGB", (W, H), (245, 243, 238))
    d = ImageDraw.Draw(sheet)
    d.text((48 * k, 70 * k), "How PIP sees depth", font=font(50 * k, True), fill=INK, anchor="ls")
    d.text((48 * k, 108 * k), "the camera + your laser = a one-point depth sensor", font=font(26 * k),
           fill=SUB, anchor="ls")
    sheet.paste(Image.open(raw).convert("RGB"), (int(48 * k), int(130 * k)))
    if dist:
        d.text((48 * k + res[0] - 20 * k, 130 * k + res[1] - 24 * k), f"laser reading in this scene: {dist / 10:.0f} cm",
               font=font(22 * k, True), fill=(255, 255, 255), anchor="rs")
    xr = int(48 * k + res[0] + 40 * k)
    wr = W - xr - int(48 * k)
    geo = _depth_geometry(wr, int(470 * k), k)
    sheet.paste(geo, (xr, int(130 * k)))
    ch = _depth_chart(wr, int(380 * k), k)
    sheet.paste(ch, (xr, int(130 * k + 470 * k + 18 * k)))
    notes = [("How it works", 24, True, INK),
             ("The laser beam runs parallel to the camera, 25 mm to one side. The closer the object, the further the "
              "red dot sits from the centre of the image: distance = f × b / x.", 20, False, SUB),
             ("", 8, False, None),
             ("Eye safety", 24, True, INK),
             ("Use the laser only if it is Class 2 (< 1 mW) or weaker. It is switched on for one camera frame per "
              "reading, and kept off whenever the camera sees a person or a pet.", 20, False, SUB)]
    text_block(d, xr, int(130 * k + 470 * k + 18 * k + 380 * k + 26 * k), notes, k, width=wr)
    sheet.save(os.path.join(out, "pip_depth.png"), optimize=True)
    print("  composed pip_depth.png", flush=True)
    bpy.data.objects.remove(block, do_unlink=True)
    stand(pip)


def job_squad(pip, out):
    res = RES(2400, 1300)
    cam = Vector((0.015, -1.76, 0.40))
    crew = [
        (pip, (0.0, 0.0), dict(**{"arm.L": 150, "arm.R": 6}, head_yaw=-8, jaw=10), "happy", 0.0),
        (B.Robot("PIPg", "graphite").build(), (-0.22, 0.14),
         dict(head_yaw=10, neck_pitch=6, head_pitch=6, **{"arm.R": 30}), "curious", 0.0),
        (B.Robot("PIPc", "cream").build(), (0.22, 0.12), dict(**legs(dz=8), arm=140, neck_pitch=-10, jaw=10),
         "happy", 0.0),
        (B.Robot("PIPl", "lavender").build(), (-0.43, 0.30), dict(head_yaw=-6, neck_pitch=-4, arm=20), "listening",
         0.0),
        (B.Robot("PIPs", "sky").build(), (0.43, 0.29), dict(head_yaw=-10, arm=24, jaw=8), "love", 0.0),
    ]
    for r, xy, pose, mood, extra in crew:
        stand(r, rot_z=face_toward(xy, cam, 0.85), xy=(xy[0] * 1000, xy[1] * 1000), extra=extra, mood=mood, **pose)
    camera("Cam_squad", tuple(cam), (0.015, 0.10, 0.17), lens=57, fstop=8.0, focus=(0.0, 0.0, 0.19))
    shoot(os.path.join(out, "pip_squad.png"), SAMP(80), res)
    for r, *_ in crew[1:]:
        show_robot(r, False)
    stand(pip, xy=(0, 0))


ROLL = [
    ((-0.68, 0.0), dict(**legs(dz=30, tp=20), torso_pitch=20, arm=70, neck_pitch=35, head_pitch=45), "curious",
     "1  crouch + tuck"),
    ((-0.37, 0.0), dict(**legs(dz=6, tp=95), torso_pitch=95, arm=120, neck_pitch=45, head_pitch=50), "happy",
     "2  head down, push"),
    ((-0.02, 0.0), dict(hip_pitch=-70, knee=-70, ankle=60, torso_pitch=180, arm=110, neck_pitch=45, head_pitch=50),
     "happy", "3  roll over the head"),
    ((0.33, 0.0), dict(hip_pitch=-95, knee=-40, ankle=60, torso_pitch=255, arm=90, neck_pitch=30, head_pitch=30),
     "happy", "4  onto the backpack"),
    ((0.66, 0.0), dict(**legs(dz=30, tp=20), torso_pitch=20, arm=60, neck_pitch=-5), "happy", "5  up again"),
]


def job_roll(pip, out):
    from PIL import Image, ImageDraw
    res = RES(2400, 1100)
    k = S["scale"]
    show_robot(pip, False)
    bots = []
    for i, (xy, pose, mood, _) in enumerate(ROLL):
        r = B.Robot(f"PIPr{i}", "classic").build()
        stand(r, rot_z=90, xy=(xy[0] * 1000, xy[1] * 1000), mood=mood, **pose)
        bots.append(r)
    camera("Cam_roll", (0.0, -2.16, 0.245), (0.0, 0.0, 0.158), lens=44, shift=(0.0, 0.045))
    raw = os.path.join(WORK, "roll_raw.png")
    shoot(raw, SAMP(64), res)
    pts = [px(center(P(r, "chest")), res) for r in bots]
    img = Image.open(raw).convert("RGBA")
    ov = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    # dashed motion arc above the robots, with a turn arrow
    x0, x2 = pts[0][0], pts[-1][0]
    ytop = min(p[1] for p in pts) - 190 * k
    yend = pts[0][1] - 170 * k
    arc = []
    for i in range(121):
        t = i / 120
        x = x0 + (x2 - x0) * t
        y = yend + (ytop - yend) * 4 * t * (1 - t)
        arc.append((x, y))
    for i in range(0, 116, 4):
        d.line([arc[i], arc[i + 2]], fill=(247, 135, 1, 190), width=max(2, round(5 * k)))
    dv = (arc[-1][0] - arc[-3][0], arc[-1][1] - arc[-3][1])
    nv = math.hypot(*dv)
    _arrow(d, arc[-1], (dv[0] / nv, dv[1] / nv), 30 * k, (247, 135, 1, 230))
    img = Image.alpha_composite(img, ov).convert("RGB")
    d = ImageDraw.Draw(img)
    for (xy, _, _, lab) in ROLL:
        x = px((xy[0], xy[1], 0.0), res)[0]
        d.text((x, res[1] - 44 * k), lab, font=font(28 * k, True), fill=INK, anchor="ms")
    d.text((50 * k, 72 * k), "SOMERSAULT  ·  forward-roll motion study", font=font(44 * k, True), fill=INK,
           anchor="ls")
    d.text((50 * k, 110 * k), "a stretch goal, not proven: the best scripted roll in a 2-D test turns PIP Mini 98° and "
           "falls back (sim/sim_report.md); it would have to be learned in 3-D simulation", font=font(24 * k), fill=SUB,
           anchor="ls")
    img.save(os.path.join(out, "pip_somersault.png"), optimize=True)
    print("  composed pip_somersault.png", flush=True)
    for r in bots:
        show_robot(r, False)
    show_robot(pip, True)


JOBS = [("blend", job_blend), ("glb", job_glb), ("hero", job_hero), ("sheet", job_sheet), ("xray", job_xray),
        ("poses", job_poses), ("moods", job_moods), ("depth", job_depth), ("squad", job_squad), ("roll", job_roll)]


def main():
    global WORK
    argv = sys.argv
    argv = argv[argv.index("--") + 1:] if "--" in argv else argv[1:]
    out = os.path.abspath(argv[argv.index("--out") + 1]) if "--out" in argv else os.path.join(_here, "..", "renders")
    only = argv[argv.index("--only") + 1].split(",") if "--only" in argv else None
    skip = argv[argv.index("--skip") + 1].split(",") if "--skip" in argv else []
    if "--quick" in argv:
        S.update(scale=0.4, sfac=0.25)
    out = os.path.abspath(out)
    os.makedirs(out, exist_ok=True)
    WORK = os.path.join(out, "_work")
    os.makedirs(WORK, exist_ok=True)
    B.clear_scene()
    setup_render(SAMP(96), RES(1600, 1600))
    studio()
    pip = B.Robot("PIP", "classic").build()
    rep = pip.packaging_report()
    print("PACKAGING CHECK:", "OK" if not rep else rep, flush=True)
    t0 = time.time()
    for key, fn in JOBS:
        if (only is None or key in only) and key not in skip:
            if key in ("blend", "glb") and S["scale"] < 1.0:
                continue
            print(f"[{key}]", flush=True)
            fn(pip, out)
    print(f"ALL DONE in {(time.time() - t0) / 60:.1f} min", flush=True)


if __name__ == "__main__":
    main()
