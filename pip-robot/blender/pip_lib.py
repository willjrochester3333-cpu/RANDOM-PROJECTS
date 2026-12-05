"""
pip_lib.py - small geometry / material toolkit used by build_pip.py

Everything is generated procedurally with bpy + bmesh so the whole robot can be
rebuilt from parameters.  Units: the scene is in metres, but every function here
takes MILLIMETRES (helper MM) because that is how the robot is specified.

Works in Blender 4.2+ (tested with Blender / bpy 5.3).
"""

import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

MM = 0.001  # metres per millimetre


def v(x, y, z):
    """mm -> metres Vector"""
    return Vector((x * MM, y * MM, z * MM))


# --------------------------------------------------------------------------- #
#  Scene / collection helpers
# --------------------------------------------------------------------------- #
def get_collection(name, parent=None):
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        (parent or bpy.context.scene.collection).children.link(col)
    return col


def link(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)
    return obj


def new_object(name, mesh, col, mat=None, smooth=True, sharp_angle=None):
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    if mat is not None:
        if mesh.materials:
            mesh.materials[0] = mat
        else:
            mesh.materials.append(mat)
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True
        if sharp_angle is not None:
            mesh.set_sharp_from_angle(angle=math.radians(sharp_angle))
    return obj


def apply_modifiers(obj):
    """Bake all modifiers into the mesh (no bpy.ops needed)."""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
    old = obj.data
    obj.modifiers.clear()
    obj.data = me
    if old.users == 0:
        bpy.data.meshes.remove(old)
    return obj


def curve_to_mesh_object(cobj, name, col, mat=None, smooth=True, sharp_angle=None):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = cobj.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev, depsgraph=dg)
    cdata = cobj.data
    bpy.data.objects.remove(cobj)
    if cdata.users == 0:
        bpy.data.curves.remove(cdata)
    me.transform(Matrix.Identity(4))
    obj = new_object(name, me, col, mat, smooth, sharp_angle)
    return obj


def set_xform(obj, loc=(0, 0, 0), rot=None, mat3=None):
    """loc in mm; rot = Euler degrees tuple (XYZ) or mat3 = 3x3 Matrix."""
    if mat3 is None:
        if rot is None:
            mat3 = Matrix.Identity(3)
        else:
            mat3 = Euler([math.radians(a) for a in rot], 'XYZ').to_matrix()
    m = mat3.to_4x4()
    m.translation = v(*loc)
    obj.matrix_world = m
    return obj


def basis_from_axes(x=None, y=None, z=None):
    """Build a rotation matrix from 2 given axes (third is derived)."""
    if x is not None and z is not None:
        x = Vector(x).normalized(); z = Vector(z).normalized()
        y = z.cross(x).normalized(); x = y.cross(z).normalized()
    elif x is not None and y is not None:
        x = Vector(x).normalized(); y = Vector(y).normalized()
        z = x.cross(y).normalized(); y = z.cross(x).normalized()
    elif y is not None and z is not None:
        y = Vector(y).normalized(); z = Vector(z).normalized()
        x = y.cross(z).normalized(); z = x.cross(y).normalized()
    else:
        raise ValueError("need two axes")
    m = Matrix((x, y, z)).transposed()
    return m


def z_to(direction):
    """rotation matrix taking local +Z onto `direction`."""
    d = Vector(direction).normalized()
    return d.to_track_quat('Z', 'Y').to_matrix()


# --------------------------------------------------------------------------- #
#  Mesh primitives (all sizes in mm, built around the local origin)
# --------------------------------------------------------------------------- #
def _bm_to_mesh(bm, name):
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    return me


def mesh_box(name, sx, sy, sz, bevel=0.0, segs=3, center=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx * MM, sy * MM, sz * MM), verts=bm.verts)
    bmesh.ops.translate(bm, vec=v(*center), verts=bm.verts)
    if bevel > 0:
        b = min(bevel, 0.49 * min(sx, sy, sz))
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=b * MM, segments=segs,
                        profile=0.5, affect='EDGES', clamp_overlap=True)
    return _bm_to_mesh(bm, name)


def mesh_cylinder(name, r, depth, segs=48, r2=None, center=(0, 0, 0), bevel=0.0, bsegs=2):
    """Cylinder (or cone if r2) along local Z, centred on `center`."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs,
                          radius1=r * MM, radius2=(r if r2 is None else r2) * MM,
                          depth=depth * MM)
    bmesh.ops.translate(bm, vec=v(*center), verts=bm.verts)
    if bevel > 0:
        rim = [e for e in bm.edges if not e.is_manifold or
               (len(e.link_faces) == 2 and
                abs(e.link_faces[0].normal.dot(e.link_faces[1].normal)) < 0.5)]
        bmesh.ops.bevel(bm, geom=rim, offset=bevel * MM, segments=bsegs,
                        profile=0.5, affect='EDGES', clamp_overlap=True)
    return _bm_to_mesh(bm, name)


def mesh_tube_ring(name, r_out, r_in, depth, segs=48):
    """Hollow cylinder (ring) along Z."""
    bm = bmesh.new()
    verts = []
    for k, z in enumerate((-depth / 2, depth / 2)):
        ring_o, ring_i = [], []
        for i in range(segs):
            a = 2 * math.pi * i / segs
            ring_o.append(bm.verts.new((r_out * MM * math.cos(a), r_out * MM * math.sin(a), z * MM)))
            ring_i.append(bm.verts.new((r_in * MM * math.cos(a), r_in * MM * math.sin(a), z * MM)))
        verts.append((ring_o, ring_i))
    (o0, i0), (o1, i1) = verts
    for i in range(segs):
        j = (i + 1) % segs
        bm.faces.new((o0[i], o0[j], o1[j], o1[i]))       # outer wall
        bm.faces.new((i0[j], i0[i], i1[i], i1[j]))       # inner wall
        bm.faces.new((o1[i], o1[j], i1[j], i1[i]))       # top
        bm.faces.new((o0[j], o0[i], i0[i], i0[j]))       # bottom
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _bm_to_mesh(bm, name)


def mesh_torus(name, R, r, segs=64, rsegs=20, sz=1.0):
    bm = bmesh.new()
    rings = []
    for i in range(segs):
        a = 2 * math.pi * i / segs
        ring = []
        for j in range(rsegs):
            b = 2 * math.pi * j / rsegs
            x = (R + r * math.cos(b)) * math.cos(a)
            y = (R + r * math.cos(b)) * math.sin(a)
            z = r * math.sin(b) * sz
            ring.append(bm.verts.new((x * MM, y * MM, z * MM)))
        rings.append(ring)
    for i in range(segs):
        for j in range(rsegs):
            a, b = rings[i][j], rings[(i + 1) % segs][j]
            c, d = rings[(i + 1) % segs][(j + 1) % rsegs], rings[i][(j + 1) % rsegs]
            bm.faces.new((a, b, c, d))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _bm_to_mesh(bm, name)


def sgnpow(a, e):
    return math.copysign(abs(a) ** e, a)


def mesh_superellipsoid(name, rx, ry, rz, e1=1.0, e2=1.0, nu=40, nv=72):
    """Superellipsoid (rx,ry,rz semi-axes mm). e<1 boxier, e=1 ellipsoid."""
    bm = bmesh.new()
    top = bm.verts.new((0, 0, rz * MM))
    bot = bm.verts.new((0, 0, -rz * MM))
    rings = []
    for i in range(1, nu):
        u = -math.pi / 2 + math.pi * i / nu
        ring = []
        for j in range(nv):
            w = -math.pi + 2 * math.pi * j / nv
            cu, su = sgnpow(math.cos(u), e1), sgnpow(math.sin(u), e1)
            x = rx * cu * sgnpow(math.cos(w), e2)
            y = ry * cu * sgnpow(math.sin(w), e2)
            z = rz * su
            ring.append(bm.verts.new((x * MM, y * MM, z * MM)))
        rings.append(ring)
    for j in range(nv):
        k = (j + 1) % nv
        bm.faces.new((bot, rings[0][k], rings[0][j]))
        bm.faces.new((top, rings[-1][j], rings[-1][k]))
    for i in range(len(rings) - 1):
        for j in range(nv):
            k = (j + 1) % nv
            bm.faces.new((rings[i][j], rings[i][k], rings[i + 1][k], rings[i + 1][j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _bm_to_mesh(bm, name)


# ---- smooth profiles -------------------------------------------------------- #
def catmull_rom(points, samples_per_seg=8, closed=False):
    """Catmull-Rom spline through 2D/3D points (tuples). Returns list of tuples."""
    pts = [Vector(p) for p in points]
    n = len(pts)
    out = []
    rng = range(n) if closed else range(n - 1)
    for i in rng:
        p0 = pts[(i - 1) % n] if (closed or i > 0) else pts[i]
        p1 = pts[i]
        p2 = pts[(i + 1) % n]
        p3 = pts[(i + 2) % n] if (closed or i + 2 < n) else pts[(i + 1) % n]
        for s in range(samples_per_seg):
            t = s / samples_per_seg
            t2, t3 = t * t, t * t * t
            q = 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
                       + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
            out.append(tuple(q))
    if not closed:
        out.append(tuple(pts[-1]))
    return out


class LatheShape:
    """Surface of revolution around Z with a superellipse cross-section.

    profile: list of (r, z) control points (mm), bottom -> top, smoothed with
    Catmull-Rom.  sx/sy scale the cross-section, n is its superellipse exponent
    (2 = ellipse, 3 = 'squircle', higher = boxier).  Gives analytic surface
    queries (point & normal) used to stick panels, eyes, visor, etc. onto the shell.
    """

    def __init__(self, profile, sx=1.0, sy=1.0, samples=10, yoff=0.0, n=2.0):
        self.ctrl = profile
        self.prof = catmull_rom(profile, samples)
        self.sx, self.sy = sx, sy
        self.yoff = yoff
        self.n = float(n)

    def r_at(self, z):
        P = self.prof
        if z <= P[0][1]:
            return P[0][0]
        if z >= P[-1][1]:
            return P[-1][0]
        for (r0, z0), (r1, z1) in zip(P, P[1:]):
            if z0 <= z <= z1:
                t = 0 if z1 == z0 else (z - z0) / (z1 - z0)
                return r0 + (r1 - r0) * t
        return P[-1][0]

    def dr_dz(self, z, h=0.25):
        return (self.r_at(z + h) - self.r_at(z - h)) / (2 * h)

    def _unit(self, a):
        """superellipse parametrisation: polar angle -> (cx, cy) on the unit 'circle'."""
        e = 2.0 / self.n
        return sgnpow(math.cos(a), e), sgnpow(math.sin(a), e)

    def rho(self, x, y):
        """'radius' of (x, y) in the cross-section metric (equals r_at(z) on the surface)."""
        n = self.n
        return (abs(x / self.sx) ** n + abs((y - self.yoff) / self.sy) ** n) ** (1.0 / n)

    def front_y(self, x, z, side=-1):
        """y of the surface at (x, z) on the front (side=-1) or back (+1)."""
        r = self.r_at(z)
        a = self.sx * r
        if a <= 1e-9 or abs(x) >= a:
            return self.yoff
        u = abs(x) / a
        return self.yoff + side * self.sy * r * (1.0 - u ** self.n) ** (1.0 / self.n)

    def point(self, x, z, side=-1, off=0.0):
        y = self.front_y(x, z, side)
        n = self.normal(x, y, z)
        p = Vector((x, y, z)) + n * off
        return p, n

    def normal(self, x, y, z):
        r = self.r_at(z)
        if r < 1e-9:
            return Vector((0, 0, 1))
        n = self.n
        X = x / (self.sx * r)
        Y = (y - self.yoff) / (self.sy * r)
        gx = sgnpow(X, n - 1) / (self.sx * r)
        gy = sgnpow(Y, n - 1) / (self.sy * r)
        gz = -(abs(X) ** n + abs(Y) ** n) * self.dr_dz(z) / r
        g = Vector((gx, gy, gz))
        if g.length < 1e-12:
            return Vector((0, 0, 1))
        return g.normalized()

    def side_point(self, angle_deg, z, off=0.0):
        """point on the surface at polar angle (0=+X, -90=front) and height z."""
        cx, cy = self._unit(math.radians(angle_deg))
        r = self.r_at(z)
        x, y = self.sx * r * cx, self.yoff + self.sy * r * cy
        n = self.normal(x, y, z)
        return Vector((x, y, z)) + n * off, n

    def top_point(self, x, y, off=0.0):
        """point on the upper (dome) part of the surface right above (x, y)."""
        target = self.rho(x, y)
        lo = max(self.prof, key=lambda p: p[0])[1]       # z of the widest ring
        hi = self.prof[-1][1]
        for _ in range(48):
            mid = 0.5 * (lo + hi)
            if self.r_at(mid) > target:
                lo = mid
            else:
                hi = mid
        z = 0.5 * (lo + hi)
        nrm = self.normal(x, y, z)
        return Vector((x, y, z)) + nrm * off, nrm

    def mesh(self, name, segs=96, cap_bottom=False, cap_top=True):
        bm = bmesh.new()
        rings = []
        unit = [self._unit(2 * math.pi * j / segs) for j in range(segs)]
        for (r, z) in self.prof:
            if r < 1e-6:
                rings.append([bm.verts.new((0, self.yoff * MM, z * MM))])
                continue
            ring = []
            for (cx, cy) in unit:
                ring.append(bm.verts.new((self.sx * r * cx * MM, (self.yoff + self.sy * r * cy) * MM, z * MM)))
            rings.append(ring)
        for ra, rb in zip(rings, rings[1:]):
            if len(ra) == 1 and len(rb) == 1:
                continue
            if len(ra) == 1:
                for j in range(segs):
                    bm.faces.new((ra[0], rb[(j + 1) % segs], rb[j]))
            elif len(rb) == 1:
                for j in range(segs):
                    bm.faces.new((ra[j], ra[(j + 1) % segs], rb[0]))
            else:
                for j in range(segs):
                    k = (j + 1) % segs
                    bm.faces.new((ra[j], ra[k], rb[k], rb[j]))
        if cap_bottom and len(rings[0]) > 1:
            bm.faces.new(list(reversed(rings[0])))
        if cap_top and len(rings[-1]) > 1:
            bm.faces.new(rings[-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return _bm_to_mesh(bm, name)


def mesh_loft(name, sections, n=2.6, segs=48):
    """Closed loft along local Z through superellipse sections.
    sections: [(z, a, b), ...] bottom -> top, a = half-width (X), b = half-depth (Y), mm.
    The first and last sections are closed with a pole (use small a/b there for a dome)."""
    bm = bmesh.new()
    ex = 2.0 / n
    rings = []
    for (z, a, b) in sections:
        ring = []
        for j in range(segs):
            t = 2 * math.pi * j / segs
            c, s = math.cos(t), math.sin(t)
            x = a * math.copysign(abs(c) ** ex, c)
            y = b * math.copysign(abs(s) ** ex, s)
            ring.append(bm.verts.new((x * MM, y * MM, z * MM)))
        rings.append(ring)
    for ra, rb in zip(rings, rings[1:]):
        for j in range(segs):
            k = (j + 1) % segs
            bm.faces.new((ra[j], ra[k], rb[k], rb[j]))
    z0, z1 = sections[0][0], sections[-1][0]
    dz = (z1 - z0) * 0.012
    pb = bm.verts.new((0, 0, (z0 - dz) * MM))
    pt = bm.verts.new((0, 0, (z1 + dz) * MM))
    for j in range(segs):
        k = (j + 1) % segs
        bm.faces.new((rings[0][k], rings[0][j], pb))
        bm.faces.new((rings[-1][j], rings[-1][k], pt))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _bm_to_mesh(bm, name)


def surface_patch(name, shape, domain_fn, x0, x1, z0, z1, nx=60, nz=40, off=1.0, side=-1):
    """Grid patch stuck onto a LatheShape: keeps grid points inside domain_fn(x,z)>=0,
    projected onto the surface (front by default) and pushed out by `off` mm."""
    bm = bmesh.new()
    grid = {}
    for i in range(nx + 1):
        for k in range(nz + 1):
            x = x0 + (x1 - x0) * i / nx
            z = z0 + (z1 - z0) * k / nz
            if domain_fn(x, z) >= 0:
                p, n = shape.point(x, z, side, off)
                grid[(i, k)] = bm.verts.new(p * MM)
    for i in range(nx):
        for k in range(nz):
            q = [(i, k), (i + 1, k), (i + 1, k + 1), (i, k + 1)]
            if all(c in grid for c in q):
                f = [grid[c] for c in q]
                bm.faces.new(f if side < 0 else f[::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = _bm_to_mesh(bm, name)
    return me


def squircle(a, b, n=3.0, cx=0.0, cz=0.0):
    def fn(x, z):
        return 1.0 - (abs((x - cx) / a) ** n + abs((z - cz) / b) ** n)
    return fn


def mesh_polar_patch(name, shape, cx, cz, a, b, n=3.2, rings=22, segs=96, off=1.0, side=-1):
    """Nicer patch: polar grid of a superellipse outline (clean border edge)."""
    bm = bmesh.new()
    center_p, _ = shape.point(cx, cz, side, off)
    cvert = bm.verts.new(center_p * MM)
    prev = None
    rings_v = []
    for i in range(1, rings + 1):
        t = i / rings
        ring = []
        for j in range(segs):
            th = 2 * math.pi * j / segs
            c, s = math.cos(th), math.sin(th)
            # superellipse radius in direction th
            rr = (abs(c / a) ** n + abs(s / b) ** n) ** (-1.0 / n)
            x = cx + t * rr * c
            z = cz + t * rr * s
            p, _ = shape.point(x, z, side, off)
            ring.append(bm.verts.new(p * MM))
        rings_v.append(ring)
    r0 = rings_v[0]
    for j in range(segs):
        k = (j + 1) % segs
        f = (cvert, r0[j], r0[k])
        bm.faces.new(f if side < 0 else f[::-1])
    for ra, rb in zip(rings_v, rings_v[1:]):
        for j in range(segs):
            k = (j + 1) % segs
            f = (ra[j], rb[j], rb[k], ra[k])
            bm.faces.new(f if side < 0 else f[::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _bm_to_mesh(bm, name)


def add_solidify(obj, thickness, offset=-1.0, even=True, rim=True):
    m = obj.modifiers.new("Solidify", 'SOLIDIFY')
    m.thickness = thickness * MM
    m.offset = offset
    m.use_even_offset = even
    m.use_rim = rim
    return m


def add_bevel_mod(obj, width, segs=3, angle=40):
    m = obj.modifiers.new("Bevel", 'BEVEL')
    m.width = width * MM
    m.segments = segs
    m.limit_method = 'ANGLE'
    m.angle_limit = math.radians(angle)
    m.harden_normals = False
    return m


def add_subsurf(obj, view=1, render=2):
    m = obj.modifiers.new("Subsurf", 'SUBSURF')
    m.levels = view
    m.render_levels = render
    return m


# ---- 2D outline -> beveled slab (feet, wings, bill, feathers) ------------- #
def slab_from_outline(name, pts2d, thickness, bevel, col, mat=None, smooth_samples=6,
                      closed=True, resolution=4):
    """pts2d: control points (mm) of a closed outline in local XY.
    Produces a solid slab of total thickness `thickness` (Z) with rounded edges."""
    pts = catmull_rom(pts2d, smooth_samples, closed=closed)
    cu = bpy.data.curves.new(name + "_crv", 'CURVE')
    cu.dimensions = '2D'
    cu.fill_mode = 'BOTH'
    ext = max(thickness / 2 - bevel, 0.01)
    cu.extrude = ext * MM
    cu.bevel_depth = bevel * MM
    cu.bevel_resolution = resolution
    sp = cu.splines.new('POLY')
    sp.points.add(len(pts) - 1)
    for p, q in zip(sp.points, pts):
        p.co = (q[0] * MM, q[1] * MM, 0, 1)
    sp.use_cyclic_u = True
    cobj = bpy.data.objects.new(name + "_c", cu)
    col.objects.link(cobj)
    return curve_to_mesh_object(cobj, name, col, mat, smooth=True, sharp_angle=50)


def tube_along(name, pts3d, radius, col, mat=None, samples=6, resolution=6):
    pts = catmull_rom(pts3d, samples, closed=False)
    cu = bpy.data.curves.new(name + "_crv", 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = radius * MM
    cu.bevel_resolution = resolution
    cu.use_fill_caps = True
    sp = cu.splines.new('POLY')
    sp.points.add(len(pts) - 1)
    for p, q in zip(sp.points, pts):
        p.co = (q[0] * MM, q[1] * MM, q[2] * MM, 1)
    cobj = bpy.data.objects.new(name + "_c", cu)
    col.objects.link(cobj)
    return curve_to_mesh_object(cobj, name, col, mat, smooth=True)


def text_mesh(name, body, size, depth, col, mat=None, align='CENTER'):
    cu = bpy.data.curves.new(name + "_txt", 'FONT')
    cu.body = body
    cu.size = size * MM
    cu.extrude = depth / 2 * MM
    cu.align_x = align
    cu.align_y = 'CENTER'
    cu.bevel_depth = 0.15 * MM
    cobj = bpy.data.objects.new(name + "_c", cu)
    col.objects.link(cobj)
    return curve_to_mesh_object(cobj, name, col, mat, smooth=False)


# --------------------------------------------------------------------------- #
#  Materials
# --------------------------------------------------------------------------- #
def _bsdf(mat):
    nt = mat.node_tree
    for n in nt.nodes:
        if n.type == 'BSDF_PRINCIPLED':
            return n
    return nt.nodes.new('ShaderNodeBsdfPrincipled')


def _set(node, name, value):
    if name in node.inputs:
        node.inputs[name].default_value = value


def mat_principled(name, color, rough=0.45, metal=0.0, coat=0.0, coat_rough=0.08,
                   emission=None, estrength=0.0, transmission=0.0, ior=1.45, alpha=1.0,
                   sss=0.0, sheen=0.0, spec=0.5):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    try:
        mat.use_nodes = True
    except Exception:
        pass
    b = _bsdf(mat)
    rgba = tuple(color) + ((1.0,) if len(color) == 3 else ())
    _set(b, "Base Color", rgba)
    _set(b, "Roughness", rough)
    _set(b, "Metallic", metal)
    _set(b, "Coat Weight", coat)
    _set(b, "Coat Roughness", coat_rough)
    _set(b, "Transmission Weight", transmission)
    _set(b, "IOR", ior)
    _set(b, "Alpha", alpha)
    _set(b, "Subsurface Weight", sss)
    _set(b, "Sheen Weight", sheen)
    _set(b, "Specular IOR Level", spec)
    if emission is not None:
        _set(b, "Emission Color", tuple(emission) + (1.0,))
        _set(b, "Emission Strength", estrength)
    mat.diffuse_color = rgba  # viewport colour
    if alpha < 1.0:
        try:
            mat.surface_render_method = 'BLENDED'
        except Exception:
            pass
    return mat


def mat_image_emission(name, image, strength=3.0, base=(0.02, 0.02, 0.03)):
    """Self-lit screen material: image drives emission; glossy cover on top."""
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    nt = mat.node_tree
    b = _bsdf(mat)
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = image
    tex.interpolation = 'Cubic'
    tex.extension = 'CLIP'
    nt.links.new(tex.outputs['Color'], b.inputs['Emission Color'])
    nt.links.new(tex.outputs['Color'], b.inputs['Base Color'])
    _set(b, "Emission Strength", strength)
    _set(b, "Roughness", 0.08)
    _set(b, "Coat Weight", 0.45)
    _set(b, "Coat Roughness", 0.05)
    mat.diffuse_color = (0.3, 0.8, 1.0, 1)
    return mat


def mat_mesh_grille(name, base=(0.75, 0.76, 0.78), scale=900.0):
    """Woven metal mesh look (used for the ultrasonic 'goggle' lenses / speaker)."""
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    nt = mat.node_tree
    b = _bsdf(mat)
    _set(b, "Base Color", tuple(base) + (1,))
    _set(b, "Metallic", 1.0)
    _set(b, "Roughness", 0.35)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    chk = nt.nodes.new('ShaderNodeTexChecker')
    chk.inputs['Scale'].default_value = scale
    chk.inputs['Color1'].default_value = (0.08, 0.08, 0.09, 1)
    chk.inputs['Color2'].default_value = tuple(base) + (1,)
    nt.links.new(tc.outputs['Object'], chk.inputs['Vector'])
    nt.links.new(chk.outputs['Color'], b.inputs['Base Color'])
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.6
    bump.inputs['Distance'].default_value = 0.0002
    nt.links.new(chk.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    mat.diffuse_color = tuple(base) + (1,)
    return mat


def mat_dots(name, base, dot, scale=260.0, radius=0.32):
    """Perforated speaker-grille look via a procedural dot pattern."""
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    nt = mat.node_tree
    b = _bsdf(mat)
    _set(b, "Roughness", 0.5)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (scale, scale, scale)
    vor = nt.nodes.new('ShaderNodeTexVoronoi')
    vor.feature = 'F1'
    vor.inputs['Randomness'].default_value = 0.0
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    nt.links.new(mp.outputs['Vector'], vor.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = radius - 0.02
    ramp.color_ramp.elements[0].color = tuple(dot) + (1,)
    ramp.color_ramp.elements[1].position = radius + 0.02
    ramp.color_ramp.elements[1].color = tuple(base) + (1,)
    nt.links.new(vor.outputs['Distance'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    mat.diffuse_color = tuple(base) + (1,)
    return mat


def assign(obj, mat):
    if obj.data.materials:
        for i in range(len(obj.data.materials)):
            obj.data.materials[i] = mat
    else:
        obj.data.materials.append(mat)
