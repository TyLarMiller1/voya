"""
propkit: the small toolkit the static prop scripts share (see art/props/README.md).

Static props are authored as code, like the characters (art/lib/charkit.py): boxes,
cylinders, bent sheets and lofted grids with explicit atlas UVs, so the topology is
deliberate low-poly and the script reproduces the asset exactly.

Conventions:
  - metres, Z up, a prop's front faces -Y, pivot at the base centre (origin)
  - level-kit pieces (ceiling joists, service runs) are authored in room space: their
    pivot is the room's floor centre, so the scene places them at the origin
  - one 256 px atlas per prop family (T_<Family>_D.png), one material (M_<Family>)
  - collision: UCX_<mesh>_NN boxes that hug the visible mesh (Unreal convex collision;
    the web build turns them into collision boxes and never draws them)
  - baked AO in the "Col" vertex colour (glTF COLOR_0, FBX vertex colour)
"""

import math
import os

import bpy
import numpy as np
from mathutils import Matrix, Vector

ATLAS = 256


# ---------------------------------------------------------------------------
# geometry
# ---------------------------------------------------------------------------

class PMesh:
    """Vertices and faces (with per-corner atlas UVs) for one static mesh."""

    def __init__(self, atlas=ATLAS, density=128.0):
        self.v = []
        self.f = []  # (indices, uvs)
        self.atlas = atlas
        self.density = density  # texels per metre when a face is mapped by size

    def vert(self, p):
        self.v.append(Vector(p))
        return len(self.v) - 1

    def _uv(self, r, u, v):
        x0, y0, x1, y1 = r
        return ((x0 + u * (x1 - x0)) / self.atlas, (y0 + v * (y1 - y0)) / self.atlas)

    def sub(self, r, w_m, h_m, ox=0.0, oy=0.0):
        """Sub-rectangle of r sized for a w_m x h_m face at the mesh's density (never past r), offset by (ox, oy) of the slack."""
        x0, y0, x1, y1 = r
        w = min(x1 - x0, max(2.0, w_m * self.density))
        h = min(y1 - y0, max(2.0, h_m * self.density))
        sx = x0 + ox * (x1 - x0 - w)
        sy = y0 + oy * (y1 - y0 - h)
        return (sx, sy, sx + w, sy + h)

    def quad(self, pts, r, uvs=None):
        """pts: 3 or 4 points counter-clockwise seen from the front; r: atlas rect; uvs: per-corner (u, v) in 0..1 of r."""
        ids = [self.vert(p) for p in pts]
        if uvs is None:
            uvs = [(0, 0), (1, 0), (1, 1), (0, 1)][: len(pts)]
        self.f.append((ids, [self._uv(r, u, v) for u, v in uvs]))
        return ids

    def box(self, c, size, r, rot=None, skip=(), by_size=True, seed=0):
        """
        Box centred at c, rotated by the 3x3 Matrix rot. r: atlas rect (or a dict face->rect,
        faces '+x' '-x' '+y' '-y' '+z' '-z'). Each face takes a piece of the rect sized to the
        face (by_size) at a hashed offset, so neighbouring boxes never show the same patch.
        """
        c = Vector(c)
        R = rot or Matrix.Identity(3)
        hx, hy, hz = (s / 2 for s in size)
        P = lambda x, y, z: c + R @ Vector((x * hx, y * hy, z * hz))  # noqa: E731
        faces = {
            '+x': ([P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), P(1, -1, 1)], size[1], size[2]),
            '-x': ([P(-1, 1, -1), P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1)], size[1], size[2]),
            '+y': ([P(1, 1, -1), P(-1, 1, -1), P(-1, 1, 1), P(1, 1, 1)], size[0], size[2]),
            '-y': ([P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1)], size[0], size[2]),
            '+z': ([P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)], size[0], size[1]),
            '-z': ([P(-1, 1, -1), P(1, 1, -1), P(1, -1, -1), P(-1, -1, -1)], size[0], size[1]),
        }
        for k, (pts, w, h) in faces.items():
            if k in skip:
                continue
            rr = r[k] if isinstance(r, dict) else r
            # the texture's u runs along the face's longer edge (wood grain along a board)
            turn = h > w
            if turn:
                w, h = h, w
            if by_size:
                hsh = dhash('+x+y+z-x-y-z'.index(k), seed, c.x, c.y, c.z)
                rr = self.sub(rr, w, h, hsh, (hsh * 7.31) % 1.0)
            self.quad(pts, rr, [(0, 0), (0, 1), (1, 1), (1, 0)] if turn else None)

    def cyl(self, p0, p1, radius, sides, r, caps=True, r1=None, cap_r=None, phase=0.0):
        """Cylinder (or cone with r1) from p0 to p1, sides wrapped once round the rect's width."""
        p0, p1 = Vector(p0), Vector(p1)
        d = (p1 - p0).normalized()
        a = d.orthogonal().normalized()
        b = d.cross(a).normalized()
        r1 = radius if r1 is None else r1
        ring = lambda p, rad, k: p + (a * math.cos(2 * math.pi * k / sides + phase) + b * math.sin(2 * math.pi * k / sides + phase)) * rad  # noqa: E731
        L = (p1 - p0).length
        rr = self.sub(r, 2 * math.pi * radius, L) if L * self.density < (r[3] - r[1]) else r
        for k in range(sides):
            self.quad([ring(p0, radius, k), ring(p0, radius, k + 1), ring(p1, r1, k + 1), ring(p1, r1, k)], rr, [(k / sides, 0), ((k + 1) / sides, 0), ((k + 1) / sides, 1), (k / sides, 1)])
        if caps:
            cr = cap_r or r
            for p, rad, flip in ((p0, radius, True), (p1, r1, False)):
                pts = [ring(p, rad, k) for k in range(sides)]
                if flip:
                    pts = pts[::-1]
                uvs = [(0.5 + 0.5 * math.cos(2 * math.pi * k / sides), 0.5 + 0.5 * math.sin(2 * math.pi * k / sides)) for k in range(sides)]
                if flip:
                    uvs = uvs[::-1]
                ids = [self.vert(q) for q in pts]
                self.f.append((ids, [self._uv(self.sub(cr, 2 * rad, 2 * rad), u, v) for u, v in uvs]))

    def tube(self, path, radius, sides, r, caps=True):
        """
        A bent pipe through a list of points (mitred rings at the joints). The rect's longer
        side runs along the pipe; straight runs are cut into pieces one rect long, so the
        atlas (which cannot repeat) is never stretched.
        """
        src = [Vector(p) for p in path]
        rw, rh = r[2] - r[0], r[3] - r[1]
        along_u = rw >= rh
        piece = (rw if along_u else rh) / self.density
        pts = [src[0]]
        for i in range(1, len(src)):
            seg = (src[i] - src[i - 1]).length
            n = max(1, int(math.ceil(seg / piece - 1e-6)))
            for k in range(1, n + 1):
                pts.append(src[i - 1].lerp(src[i], k / n))
        tang = []
        for i, p in enumerate(pts):
            if i == 0:
                t = (pts[1] - p).normalized()
            elif i == len(pts) - 1:
                t = (p - pts[i - 1]).normalized()
            else:
                t = ((p - pts[i - 1]).normalized() + (pts[i + 1] - p).normalized()).normalized()
            tang.append(t)
        a = tang[0].orthogonal().normalized()
        rings = []
        for p, t in zip(pts, tang):
            a = (a - t * a.dot(t)).normalized()
            b = t.cross(a)
            rings.append([p + (a * math.cos(2 * math.pi * k / sides) + b * math.sin(2 * math.pi * k / sides)) * radius for k in range(sides)])
        for i in range(len(rings) - 1):
            f = (pts[i + 1] - pts[i]).length / piece
            off = dhash(i, len(pts), pts[i].x) * max(0.0, 1 - f)
            for k in range(sides):
                q = [rings[i][k], rings[i][(k + 1) % sides], rings[i + 1][(k + 1) % sides], rings[i + 1][k]]
                a0, a1 = k / sides, (k + 1) / sides
                if along_u:
                    uvs = [(off, a0), (off, a1), (off + f, a1), (off + f, a0)]
                else:
                    uvs = [(a0, off), (a1, off), (a1, off + f), (a0, off + f)]
                self.quad(q, r, uvs)
        if caps:
            for ring, flip in ((rings[0], True), (rings[-1], False)):
                q = ring[::-1] if flip else ring
                ids = [self.vert(x) for x in q]
                self.f.append((ids, [self._uv(r, 0.5, 0.5)] * len(q)))

    def grid(self, fn, nu, nv, r, uv_fn=None):
        """A surface patch: fn(u, v) -> point for u, v in 0..1, nu x nv quads (front = counter-clockwise in u, v)."""
        ids = [[self.vert(fn(i / nu, j / nv)) for i in range(nu + 1)] for j in range(nv + 1)]
        for j in range(nv):
            for i in range(nu):
                q = [ids[j][i], ids[j][i + 1], ids[j + 1][i + 1], ids[j + 1][i]]
                uvs = [(i / nu, j / nv), ((i + 1) / nu, j / nv), ((i + 1) / nu, (j + 1) / nv), (i / nu, (j + 1) / nv)]
                if uv_fn:
                    uvs = [uv_fn(u, v) for u, v in uvs]
                self.f.append((q, [self._uv(r, u, v) for u, v in uvs]))
        return ids

    def tris(self):
        return sum(len(f[0]) - 2 for f in self.f)

    def to_object(self, name, mat, collection=None):
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v) for v in self.v], [], [f[0] for f in self.f])
        me.update()
        uvl = me.uv_layers.new(name='UVMap')
        for p, f in zip(me.polygons, self.f):
            p.use_smooth = False
            for k, li in enumerate(p.loop_indices):
                uvl.data[li].uv = f[1][k]
        # weld coincident corners so the AO bake sees closed solids (UVs stay per corner)
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new(name, me)
        (collection or bpy.context.scene.collection).objects.link(ob)
        if mat is not None:
            me.materials.append(mat)
        return ob


def dhash(*xs):
    """Deterministic 0..1 hash of numbers (Python's own hash() is salted per run for strings)."""
    h = 2166136261
    for x in xs:
        for ch in f'{x:.4f}' if isinstance(x, float) else str(x):
            h = ((h ^ ord(ch)) * 16777619) & 0xffffffff
    return (h & 0xffff) / 65535.0


def ucx(name, boxes, collection=None):
    """UCX_<name>_NN convex boxes: (centre, size[, rot]) each, hugging the visible mesh."""
    out = []
    for i, bx in enumerate(boxes):
        c, s = Vector(bx[0]), bx[1]
        R = bx[2] if len(bx) > 2 else Matrix.Identity(3)
        m = PMesh()
        m.box(c, s, (0, 0, 1, 1), rot=R, by_size=False)
        ob = m.to_object(f'UCX_{name}_{i:02d}', None, collection)
        ob.display_type = 'WIRE'
        out.append(ob)
    return out


def rot_z(deg):
    return Matrix.Rotation(math.radians(deg), 3, 'Z')


def rot_xyz(x=0.0, y=0.0, z=0.0):
    return Matrix.Rotation(math.radians(z), 3, 'Z') @ Matrix.Rotation(math.radians(y), 3, 'Y') @ Matrix.Rotation(math.radians(x), 3, 'X')


# ---------------------------------------------------------------------------
# soft goods: lofted rings (coats on hangers, shoes, bags, laundry)
# ---------------------------------------------------------------------------

def _centroid(pts):
    c = Vector((0, 0, 0))
    for p in pts:
        c += p
    return c / len(pts)


def loft_rings(m, rings, r, cap0=None, cap1=None, v_range=(0.0, 1.0)):
    """
    Loft closed rings of equal point count (first -> last): u wraps once round the rect,
    v runs along the rings over v_range. Each quad and cap is wound to face away from its
    ring's centre, so the rings may run either way. cap0 / cap1: rect for a flat cap on
    the first / last ring (None = open).
    """
    rings = [[Vector(p) for p in ring] for ring in rings]
    n, L = len(rings[0]), len(rings)
    cs = [_centroid(ring) for ring in rings]
    for j in range(L - 1):
        va = v_range[0] + (v_range[1] - v_range[0]) * j / (L - 1)
        vb = v_range[0] + (v_range[1] - v_range[0]) * (j + 1) / (L - 1)
        mid = (cs[j] + cs[j + 1]) / 2
        for k in range(n):
            k1 = (k + 1) % n
            q = [rings[j][k], rings[j][k1], rings[j + 1][k1], rings[j + 1][k]]
            uv = [(k / n, va), ((k + 1) / n, va), ((k + 1) / n, vb), (k / n, vb)]
            nrm = (q[1] - q[0]).cross(q[3] - q[0])
            if nrm.dot(_centroid(q) - mid) < 0:
                q, uv = q[::-1], uv[::-1]
            m.quad(q, r, uv)
    for ring, nb, cr in ((rings[0], cs[1], cap0), (rings[-1], cs[-2], cap1)):
        if cr is None:
            continue
        c = _centroid(ring)
        pts = list(ring)
        nrm = (pts[1] - pts[0]).cross(pts[2] - pts[0])
        if nrm.dot(c - nb) < 0:
            pts = pts[::-1]
        uvs = [(0.5 + 0.5 * math.cos(2 * math.pi * k / n), 0.5 + 0.5 * math.sin(2 * math.pi * k / n)) for k in range(len(pts))]
        ids = [m.vert(p) for p in pts]
        m.f.append((ids, [m._uv(cr, u, v) for u, v in uvs]))


def garment(m, hook, length, width, thick, r, seed=0, yaw=0.0, sleeves=True, flare=0.18, folds=0.5,
            lining=None, hanger=None, sides=10, sleeve_len=0.62, hood=False, lean=(0.0, 0.0)):
    """
    A garment hanging from a hanger (a coat, a dress, a cardigan): `hook` is where the hanger's
    hook meets the rail; the body hangs below it, its broad side `width` across local Y
    (turned by `yaw` degrees about Z), `thick` through local X. The rings flare toward the hem
    and ripple into folds that deepen downward (`folds` 0..1); the shoulders slope from the
    neck; the hem dips unevenly. Sleeves hang at the sides; the hem and neck are capped
    (`lining`, default r) so a low eye never sees into the shell. hanger: rect for the wire
    hanger (None = no hanger: the garment hangs from a hook by its loop). `lean`: (x, y) metres
    the hem swings off the plumb line (a coat pushed aside).
    """
    hook = Vector(hook)
    R = Matrix.Rotation(math.radians(yaw), 3, 'Z')
    ex, ey = R @ Vector((1, 0, 0)), R @ Vector((0, 1, 0))
    ph = dhash(seed, 1.7) * 6.283
    ph2 = dhash(seed, 4.1) * 6.283
    z_sh = hook.z - 0.09
    vs = (1.0, 0.72, 0.45, 0.2, 0.0)
    rings = []
    for v in vs:
        sw = 0.9 + 0.1 * min(1.0, v * 4) + flare * v
        st = 1.0 + 0.7 * v
        amp = folds * 0.045 * v ** 0.7
        zc = z_sh - v * length
        off = Vector((lean[0] * v * v, lean[1] * v * v, 0))
        ring = []
        for k in range(sides):
            a = 2 * math.pi * k / sides
            c, s = math.cos(a), math.sin(a)
            yy = 0.5 * width * sw * c
            ripple = amp * math.sin(ph + 6.5 * c + 2.3 * v) + amp * 0.5 * math.sin(ph2 + 11.0 * c)
            xx = 0.5 * thick * st * s + (ripple if s >= 0 else -ripple * 0.7)
            z = zc
            if v == 0.0:
                z -= 0.07 * abs(c) ** 1.5
            else:
                z += 0.025 * v * math.sin(3 * a + ph)
            ring.append(hook + off + ex * xx + ey * yy + Vector((0, 0, z - hook.z)))
        rings.append(ring)
    neck = [hook + ex * (0.3 * thick * math.sin(2 * math.pi * k / sides)) + ey * (0.11 * width * math.cos(2 * math.pi * k / sides)) + Vector((0, 0, -0.055))
            for k in range(sides)]
    rings.append(neck)
    loft_rings(m, rings, r, cap0=lining or r, cap1=lining or r)
    if sleeves:
        for sgn in (-1, 1):
            sh = hook + ey * (sgn * 0.47 * width) + Vector((0, 0, -0.13))
            p1 = sh + ey * (sgn * 0.03) + ex * (0.01) + Vector((0, 0, -0.45 * sleeve_len * length))
            p2 = sh + ey * (-sgn * 0.02) + ex * (0.02 + 0.01 * math.sin(ph)) + Vector((0, 0, -sleeve_len * length))
            off = Vector((lean[0] * 0.5, lean[1] * 0.5, 0))
            m.tube([sh, p1 + off * 0.5, p2 + off], 0.045 * (width / 0.42) ** 0.5, 6, r, caps=True)
    if hood:
        hc = hook + ex * (-0.5 * thick) + Vector((0, 0, -0.16))
        m.box(hc, (0.05, width * 0.42, 0.2), r, rot=R @ Matrix.Rotation(math.radians(-12), 3, 'Y'), by_size=True, seed=seed)
    if hanger is not None:
        m.tube([hook + Vector((0, 0, 0.035)), hook + ex * 0.012 + Vector((0, 0, 0.05)), hook + Vector((0, 0, 0.0)), hook + Vector((0, 0, -0.045))], 0.003, 4, hanger, caps=False)
        m.tube([hook + Vector((0, 0, -0.045)) + ey * (-0.46 * width), hook + Vector((0, 0, -0.045)) + ey * (0.46 * width)], 0.004, 4, hanger, caps=False)


def shoe(m, at, yaw, length, width, height, r_upper, r_sole, roll=0.0, pitch=0.0, boot=0.0):
    """
    A shoe lofted from heel to toe (pivot under the sole's middle, toe toward local +X before
    `yaw`): a sole slab under an upper whose cross-sections round over the top and fall to
    the toe. `boot` adds a shaft that many metres tall. roll / pitch tip it over (a pile).
    """
    rot = Matrix.Rotation(math.radians(yaw), 3, 'Z') @ Matrix.Rotation(math.radians(pitch), 3, 'Y') @ Matrix.Rotation(math.radians(roll), 3, 'X')
    at = Vector(at)
    prof = ((0.0, 0.82, 1.0), (0.3, 1.0, 0.95), (0.62, 1.0, 0.62), (0.86, 0.9, 0.42), (1.0, 0.55, 0.28))
    rings = []
    for t, wk, hk in prof:
        x = (t - 0.5) * length
        w, h = width * wk, height * hk
        sec = ((-0.5 * w, 0.012), (0.5 * w, 0.012), (0.5 * w, 0.62 * h), (0.25 * w, h), (-0.25 * w, h), (-0.5 * w, 0.62 * h))
        rings.append([at + rot @ Vector((x, yy, zz)) for yy, zz in sec])
    loft_rings(m, rings, r_upper, cap0=r_upper, cap1=r_upper)
    m.box(at + rot @ Vector((0, 0, 0.007)), (length * 1.02, width * 1.04, 0.014), r_sole, rot=rot, by_size=True)
    if boot > 0:
        sc = at + rot @ Vector((-0.28 * length, 0, height + boot / 2 - 0.02))
        m.box(sc, (length * 0.42, width * 0.95, boot), r_upper, rot=rot, by_size=True)


# ---------------------------------------------------------------------------
# AO bake into vertex colour
# ---------------------------------------------------------------------------

def bake_ao(ob, occluders=(), planes=((0.0, 1),), samples=48, distance=0.4, strength=1.0, lift=0.18):
    """
    Ambient occlusion into the byte corner attribute "Col". planes: (z, facing) pairs added
    for the bake only (the floor under a prop, the ceiling over a level-kit piece). Only
    `ob` and `occluders` are visible to the bake, so props authored at the same origin
    never shadow each other.
    """
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.world = sc.world or bpy.data.worlds.new('World')
    sc.world.light_settings.distance = distance
    keep = {ob, *occluders}
    hidden = []
    for o in sc.objects:
        if o not in keep and not o.hide_render:
            o.hide_render = True
            hidden.append(o)
    tmp = []
    for z, facing in planes:
        bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, z))
        p = bpy.context.active_object
        if facing < 0:
            p.rotation_euler = (math.pi, 0, 0)
        tmp.append(p)
    me = ob.data
    ca = me.color_attributes.get('Col') or me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    me.color_attributes.active_color = ca
    me.attributes.active_color = ca
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    sc.render.bake.target = 'VERTEX_COLORS'
    bpy.ops.object.bake(type='AO')
    for d in ca.data:
        a = d.color[0]
        a = 1 - (1 - a) * strength
        a = lift + (1 - lift) * a
        d.color = (a, a, a, 1.0)
    for p in tmp:
        bpy.data.objects.remove(p, do_unlink=True)
    for o in hidden:
        o.hide_render = False
    return ca


def white_col(ob):
    me = ob.data
    ca = me.color_attributes.get('Col') or me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    me.color_attributes.active_color = ca
    for d in ca.data:
        d.color = (1, 1, 1, 1)


# ---------------------------------------------------------------------------
# painting (numpy, rows bottom-up like Blender's pixels)
# ---------------------------------------------------------------------------

class Paint:
    """A numpy canvas with the hand-authored marks the props need. Stains are hard-edged:
    a flat field, a one-texel darker tide line at the edge, never an airbrushed blur."""

    def __init__(self, n=ATLAS, seed=1, base=(1, 1, 1)):
        self.n = n
        self.img = np.ones((n, n, 3), np.float32) * np.array(base, np.float32)
        self.rng = np.random.default_rng(seed)

    @staticmethod
    def hex(h):
        h = h.lstrip('#')
        return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], np.float32)

    def reg(self, r):
        x0, y0, x1, y1 = r
        return self.img[y0:y1, x0:x1]

    def fill(self, r, col):
        self.reg(r)[:] = self.hex(col) if isinstance(col, str) else col

    def noise(self, w, h, cell, seed=None):
        rng = np.random.default_rng(seed) if seed is not None else self.rng
        gx = int(math.ceil(w / cell)) + 2
        gy = int(math.ceil(h / cell)) + 2
        g = rng.random((gy, gx)).astype(np.float32)
        ys = np.arange(h) / cell
        xs = np.arange(w) / cell
        y0 = np.floor(ys).astype(int)
        x0 = np.floor(xs).astype(int)
        fy = (ys - y0)[:, None]
        fx = (xs - x0)[None, :]
        fy = fy * fy * (3 - 2 * fy)
        fx = fx * fx * (3 - 2 * fx)
        a = g[y0][:, x0]
        b = g[y0][:, x0 + 1]
        c = g[y0 + 1][:, x0]
        d = g[y0 + 1][:, x0 + 1]
        return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy

    def fbm(self, w, h, cell, octaves=3):
        s = np.zeros((h, w), np.float32)
        amp, tot = 1.0, 0.0
        for _ in range(octaves):
            s += self.noise(w, h, cell) * amp
            tot += amp
            amp *= 0.5
            cell = max(1.0, cell / 2)
        return s / tot

    def mottle(self, r, cell, amp, steps=None):
        """Broad value variation; `steps` quantises it into hard-edged levels (hand-painted CLUT look)."""
        R = self.reg(r)
        h, w = R.shape[:2]
        nz = self.fbm(w, h, cell)
        if steps:
            nz = np.floor(nz * steps) / steps + 0.5 / steps
        R *= (1 + amp * (nz - 0.5) * 2)[:, :, None]

    def grain(self, r, amp, run=1):
        R = self.reg(r)
        h, w = R.shape[:2]
        g = self.rng.random((h, (w + run - 1) // run)).astype(np.float32)
        g = np.repeat(g, run, axis=1)[:, :w]
        R *= (1 + amp * (g - 0.5) * 2)[:, :, None]

    def stain_mask(self, w, h, cx, cy, rx, ry, rough=0.35, cell=None):
        """A hand-shaped blob: an ellipse whose edge is pushed in and out by noise, as a 0/1 mask."""
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        d = np.sqrt(((xx - cx) / max(rx, 0.5)) ** 2 + ((yy - cy) / max(ry, 0.5)) ** 2)
        nz = self.fbm(w, h, cell or max(2.0, min(rx, ry) * 0.7), 3)
        return d < 1 + rough * (nz - 0.5) * 2

    def stain(self, r, cx, cy, rx, ry, col, k=0.55, rim=0.75, rough=0.35, rings=0):
        """Dried liquid stain: field blended toward col by k, a darker one-texel tide line at the edge, optional inner rings."""
        R = self.reg(r)
        h, w = R.shape[:2]
        c = self.hex(col) if isinstance(col, str) else np.array(col, np.float32)
        m = self.stain_mask(w, h, cx, cy, rx, ry, rough)
        R[m] = R[m] * (1 - k) + c * k
        edge = m & ~(np.roll(m, 1, 0) & np.roll(m, -1, 0) & np.roll(m, 1, 1) & np.roll(m, -1, 1))
        R[edge] *= rim
        for i in range(rings):
            s = 0.75 - i * 0.22
            m2 = self.stain_mask(w, h, cx + (self.rng.random() - 0.5) * rx * 0.3, cy + (self.rng.random() - 0.5) * ry * 0.3, rx * s, ry * s, rough)
            e2 = m2 & ~(np.roll(m2, 1, 0) & np.roll(m2, -1, 0) & np.roll(m2, 1, 1) & np.roll(m2, -1, 1))
            R[e2] *= 0.5 + rim * 0.5
            R[m2] = R[m2] * (1 - k * 0.3) + c * k * 0.3

    def runs(self, r, x0, x1, top, count, length, col, k=0.6, width=(1, 2)):
        """Drip runs falling from a row: each a head pooled at the top, a thin wavering tail, a darker bead where it stopped."""
        R = self.reg(r)
        h, w = R.shape[:2]
        c = self.hex(col) if isinstance(col, str) else np.array(col, np.float32)
        for _ in range(count):
            x = int(x0 + self.rng.random() * (x1 - x0))
            ln = int(length[0] + self.rng.random() * (length[1] - length[0]))
            wd = int(width[0] + self.rng.random() * (width[1] - width[0] + 1))
            for i in range(ln):
                y = top - i
                if y < 0 or y >= h:
                    break
                if self.rng.random() < 0.09:
                    x += 1 if self.rng.random() < 0.5 else -1
                ww = wd + (1 if i < 3 else 0)
                for dx in range(ww):
                    if 0 <= x + dx < w:
                        R[y, x + dx] = R[y, x + dx] * (1 - k) + c * k
            yb = top - ln
            for dx in range(-1, wd + 1):
                if 0 <= yb < h and 0 <= x + dx < w:
                    R[yb, x + dx] *= 0.7

    def stripes(self, r, period, width, col, k=1.0, axis=0, offset=0):
        R = self.reg(r)
        h, w = R.shape[:2]
        c = self.hex(col) if isinstance(col, str) else np.array(col, np.float32)
        idx = np.arange(w if axis == 0 else h)
        on = ((idx + offset) % period) < width
        if axis == 0:
            R[:, on] = R[:, on] * (1 - k) + c * k
        else:
            R[on, :] = R[on, :] * (1 - k) + c * k

    def line(self, r, p0, p1, f, col=None):
        R = self.reg(r)
        h, w = R.shape[:2]
        n = int(max(abs(p1[0] - p0[0]), abs(p1[1] - p0[1]))) + 1
        for i in range(n):
            t = i / max(1, n - 1)
            x = int(round(p0[0] + (p1[0] - p0[0]) * t))
            y = int(round(p0[1] + (p1[1] - p0[1]) * t))
            if 0 <= x < w and 0 <= y < h:
                if col is None:
                    R[y, x] *= f
                else:
                    R[y, x] = R[y, x] * (1 - f) + self.hex(col) * f

    def posterize(self, levels=32):
        self.img = np.round(np.clip(self.img, 0, 1) * (levels - 1)) / (levels - 1)

    def save(self, path, name, alpha=None):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        n = self.n
        img = bpy.data.images.get(name) or bpy.data.images.new(name, n, n, alpha=alpha is not None)
        rgba = np.ones((n, n, 4), np.float32)
        rgba[:, :, :3] = np.clip(self.img, 0, 1)
        if alpha is not None:
            rgba[:, :, 3] = alpha
        img.pixels.foreach_set(rgba.ravel())
        img.filepath_raw = path
        img.file_format = 'PNG'
        img.save()
        return img


def make_material(name, image):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = 0.95
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = image
    tex.interpolation = 'Closest'
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    return m


# ---------------------------------------------------------------------------
# export (Unreal FBX, read back)
# ---------------------------------------------------------------------------

def export_fbx(path, objs, mesh, empties=False):
    """
    Unreal preset (see art/README.md): metres in the file with UnitScaleFactor 100
    declared (Unreal converts to cm on import), Z up / -Y forward, nothing embedded (textures
    referenced relative to the FBX into art/textures: charkit.fbx_texture_paths);
    `empties` lets SOCKET_ empties ride along. The written file is read back with
    charkit.assert_fbx_unreal_prop (the units/axes contract the characters' FBX
    meets, plus the static mesh rules: UCX_<mesh>_NN collision, SOCKET_ and emit_
    nodes parented to `mesh`), so a broken export fails the build instead of
    reaching Unreal.
    """
    import sys

    lib = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'lib')
    if lib not in sys.path:
        sys.path.insert(0, lib)
    import charkit

    os.makedirs(os.path.dirname(path), exist_ok=True)
    plain_names(objs)
    for o in bpy.context.view_layer.objects:
        o.select_set(o in objs)
    with charkit.fbx_texture_paths(path):
        bpy.ops.export_scene.fbx(
            filepath=path, use_selection=True, object_types={'MESH', 'EMPTY'} if empties else {'MESH'}, global_scale=1.0, apply_unit_scale=True,
            apply_scale_options='FBX_SCALE_ALL', axis_forward='-Y', axis_up='Z', use_space_transform=True,
            bake_space_transform=False, mesh_smooth_type='FACE', colors_type='SRGB', use_tspace=False,
            use_triangles=False, use_custom_props=False, bake_anim=False, path_mode='STRIP', embed_textures=False,
        )
    return charkit.assert_fbx_unreal_prop(path, mesh)


# ---------------------------------------------------------------------------
# export names and the web file's last step
# ---------------------------------------------------------------------------

def plain_names(objs):
    """
    Blender keeps object and mesh names unique per file, so the fourth door built in one
    scene gets `SOCKET_Hinge.003` and a second screen's mesh `emit_screen.001`. Call this
    on the objects about to be exported (every export_glb does, export_fbx too): each
    one whose name ends in `.NNN` takes its plain name for its files, and whatever held
    that name is parked under `<name>__parked_<n>`; every exported mesh's data takes its
    object's name. charkit.assert_fbx_unreal_prop and glbkit.assert_plain_names reject a
    suffix that gets through. Idempotent.
    """
    import re

    suffix = re.compile(r'\.\d{3}$')
    for o in objs:
        if suffix.search(o.name):
            want = suffix.sub('', o.name)
            other = bpy.data.objects.get(want)
            if other is not None and other is not o:
                n = 0
                while bpy.data.objects.get(f'{want}__parked_{n}') is not None:
                    n += 1
                other.name = f'{want}__parked_{n}'
            o.name = want
    for o in objs:
        if o.type == 'MESH' and o.data.name != o.name:
            other = bpy.data.meshes.get(o.name)
            if other is not None and other is not o.data:
                n = 0
                while bpy.data.meshes.get(f'{o.name}__parked_{n}') is not None:
                    n += 1
                other.name = f'{o.name}__parked_{n}'
            o.data.name = o.name


def finish_glb(path):
    """After a prop/set GLB is written: its atlases moved to shared files, names checked (art/lib/glbkit.py)."""
    import sys

    lib = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'lib')
    if lib not in sys.path:
        sys.path.insert(0, lib)
    import glbkit

    glbkit.finish_glb(path)
