"""
City kit: the street the demo walks in daylight (1.1b), at curfew (1.3) and in the chase (2.2, 2.7).

    <blender python> art/props/build_city_kit.py
    <blender python> art/props/build_city_kit.py -- only=SM_OkoyeRepair,SM_Car_Sedan   # rebuild some pieces

A modular kit of street pieces, built from code like every other prop (propkit), on four
atlases painted by citykit_atlas.py (one material each, so a piece has one slot per atlas
it uses):
  M_CityKit    T_CityKit_D     (256)  architecture
  M_CityStreet T_CityStreet_D  (256)  ground and street furniture
  M_CitySigns  T_CitySigns_D   (256)  print and paint: billboard, posters, fascias, Okoye's sign
  M_CityCutout T_CityCutout_D  (128, RGBA, alpha-tested) chain-link, netting, puddles, chalk

Pieces (SM_<Name>; metres, Z up, the front faces -Y):
  facades   SM_Tenement_A (8 m: raised ground floor, a five-step stoop, fire escape),
            SM_Tenement_B (6 m: rendered, a side door), SM_Shopfront_Pawn, SM_Shopfront_Laundry,
            SM_Shopfront_Shuttered (8 m), SM_CornerStore (8 m, shuttered: the stoop Leah and
            Peter shared a soda on, a ghost sign on its side return), SM_OkoyeRepair (6 m: a
            window of sets, the glazed door, the lightbox sign with its dead second R as
            emit_sign, the TV . RADIO blade sign; SOCKET_Door, SOCKET_Sign).
            Pivot: the middle of the frontage at pavement level (the building line); the
            building runs back +Y. Street-facing shells: front, reveals, sides when asked;
            no roof or back (never seen from the street).
  ground    SM_Pavement_4 (4 x 3 m footway, kerb on its -Y edge, top 0.15 m), SM_Pavement_4_Drain,
            SM_Road_4 (4 x 7 m carriageway, centre line), SM_Road_4_Manhole, SM_Road_Junction
            (7 x 7 m), SM_Kerb_Corner (3 x 3 m footway corner, kerbs on -X and -Y).
            Pivot: base centre; pieces tile at 4 m (the junction at 7).
  furniture SM_StreetLamp (emit_lamp, SOCKET_Light), SM_Billboard_Halcyon, SM_BusStop,
            SM_Car_Sedan, SM_Car_Sedan_B (flat front tyre, sunk), SM_Car_Covered,
            SM_Fence_ChainLink (3 m site panel on concrete feet), SM_Barrier_Jersey,
            SM_Barrier_Crowd, SM_RoadWorks, SM_Cone, SM_Scaffold_Bay, SM_Hoarding, SM_Hydrant,
            SM_TrashCan, SM_BinBags, SM_Newsbox, SM_Tree_Bare, SM_StreetSign_Main
  decals    SM_Decal_Hopscotch, SM_Decal_Puddle_A, SM_Decal_Puddle_B (flat, 1.2 cm proud)

Every solid piece carries UCX_<name>_NN boxes that hug what is seen; baked AO in the Col
vertex colour. Writes (paths from the repository root):
  art/textures/T_City{Kit,Street,Signs,Cutout}_D.png
  public/assets/models/city/SM_<Name>.glb         (web build, textures embedded)
  art/export/unreal/props/city/SM_<Name>.fbx      (Unreal: UCX_, SOCKET_, emit_; FBX read back)
  art/source/SM_CityKit.blend
Unreal: Combine Meshes, Import Collision; M_CityCutout is Masked + two-sided
(docs/UNREAL_HANDOFF.md "City kit").
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import propkit as pk  # noqa: E402
from citykit_atlas import *  # noqa: E402,F401,F403
import citykit_atlas as ca  # noqa: E402

ROOT = ca.ROOT
SLOT = {KIT: 'kit', STREET: 'street', SIGNS: 'signs', CUT: 'cut'}  # noqa: F405


# ---------------------------------------------------------------------------
# a PMesh with material slots
# ---------------------------------------------------------------------------

class KMesh(pk.PMesh):
    """propkit.PMesh whose faces remember the atlas (material slot) they were made on."""

    def __init__(self, density=40.0):
        super().__init__(atlas=256, density=density)
        self.fm = []
        self.cur = KIT  # noqa: F405

    def use(self, slot):
        self.sync()
        self.cur = slot
        return self

    def sync(self):
        while len(self.fm) < len(self.f):
            self.fm.append(self.cur)

    def qn(self, pts, r, n, uvs=None):
        """Quad whose winding is fixed so its normal points along n."""
        p = [Vector(x) for x in pts]
        if (p[1] - p[0]).cross(p[2] - p[0]).dot(Vector(n)) < 0:
            p = p[::-1]
            uvs = (uvs if uvs is not None else [(0, 0), (1, 0), (1, 1), (0, 1)][: len(p)])[::-1]
        return self.quad(p, r, uvs)

    def trect(self, o, U, V, u0, u1, v0, v1, r, tw, th, n=None, cell=None):
        """
        A rectangle o + U*u + V*v (u0..u1, v0..v1, metres), mapped world-continuously onto the
        tiling region r (tw x th metres per repeat). Cut where the texture wraps (atlases do not
        repeat) and, with `cell`, into cells no bigger than that (affine warp and vertex snap
        stay sane on big faces).
        """
        o, U, V = Vector(o), Vector(U), Vector(V)
        nrm = Vector(n) if n is not None else U.cross(V)

        def cuts(a, b, t):
            xs = [a]
            k = math.floor(a / t + 1e-6) + 1
            while k * t < b - 1e-6:
                xs.append(k * t)
                k += 1
            xs.append(b)
            if cell:
                out = [xs[0]]
                for x in xs[1:]:
                    seg = x - out[-1]
                    m = max(1, int(math.ceil(seg / cell - 1e-6)))
                    for i in range(1, m + 1):
                        out.append(out[-1] + seg / m if i < m else x)
                xs = out
            return xs

        us, vs = cuts(u0, u1, tw), cuts(v0, v1, th)
        for i in range(len(us) - 1):
            a, b = us[i], us[i + 1]
            ka = math.floor((a + b) / 2 / tw)
            ua, ub = a / tw - ka, b / tw - ka
            for j in range(len(vs) - 1):
                c, d = vs[j], vs[j + 1]
                kc = math.floor((c + d) / 2 / th)
                va, vb = c / th - kc, d / th - kc
                pts = [o + U * a + V * c, o + U * b + V * c, o + U * b + V * d, o + U * a + V * d]
                uvs = [(ua, va), (ub, va), (ub, vb), (ua, vb)]
                if U.cross(V).dot(nrm) < 0:
                    pts, uvs = pts[::-1], uvs[::-1]
                self.quad(pts, r, uvs)

    def to_object(self, name, mats, collection=None):
        """As PMesh.to_object, with each face's material slot set before the weld (bmesh keeps it per face)."""
        import bmesh
        self.sync()
        used = sorted(set(self.fm))
        idx = {s: i for i, s in enumerate(used)}
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v) for v in self.v], [], [f[0] for f in self.f])
        me.update()
        uvl = me.uv_layers.new(name='UVMap')
        for p, f, s in zip(me.polygons, self.f, self.fm):
            p.use_smooth = False
            p.material_index = idx[s]
            for k, li in enumerate(p.loop_indices):
                uvl.data[li].uv = f[1][k]
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bm.to_mesh(me)
        bm.free()
        for s in used:
            me.materials.append(mats[s])
        ob = bpy.data.objects.new(name, me)
        (collection or bpy.context.scene.collection).objects.link(ob)
        return ob


def V(x, y, z):
    return Vector((x, y, z))


def socket(name, at, parent, coll):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = 'PLAIN_AXES'
    e.empty_display_size = 0.1
    e.location = at
    e.parent = parent
    coll.objects.link(e)
    return e


# ---------------------------------------------------------------------------
# facades
# ---------------------------------------------------------------------------

BRICK_T = 3.2   # metres per K_BRICK repeat
BRICK2_T = 1.6
RENDER_T = 1.6
CONC_T = 1.6
# Okoye's storefront, in the 1_2 interior's x (shop x -3..3): window and street door
WIN_X1, WIN_SILL, WIN_HEAD = 0.9, 0.75, 2.35
DOOR_X0, DOOR_X1, DOOR_H = 1.35, 2.35, 2.15
BACKING_Y = 0.95  # the dark backing behind each facade (deeper than its deepest recess, the shop doors at 0.9)


class Facade:
    """
    One building's street face, built on a plane y = 0 (front faces -Y). Openings are
    recessed; the wall between them is merged into vertical runs of tiled quads.
    """

    def __init__(self, m, W, top, wall=None, wall_t=BRICK_T):
        self.m = m
        self.W = W
        self.top = top
        self.wall = wall or K_BRICK  # noqa: F405
        self.wall_t = wall_t
        self.holes = []   # (x0, x1, z0, z1)
        self.bands = []   # (z0, z1, region, tile): wall material by height (plinth, shopfront)

    def hole(self, x0, x1, z0, z1):
        self.holes.append((x0, x1, z0, z1))

    def band(self, z0, z1, r, t, slot=KIT):  # noqa: F405
        self.bands.append((z0, z1, r, t, slot))

    def wall_at(self, z):
        for z0, z1, r, t, s in self.bands:
            if z0 - 1e-6 <= z < z1 - 1e-6:
                return r, t, s
        return self.wall, self.wall_t, KIT  # noqa: F405

    def build(self):
        m, W = self.m, self.W
        xs = sorted({-W / 2, W / 2, *[h[0] for h in self.holes], *[h[1] for h in self.holes]})
        zs = {0.0, self.top}
        for h in self.holes:
            zs |= {h[2], h[3]}
        for b in self.bands:
            zs |= {b[0], b[1]}
        zs = sorted(z for z in zs if 0 <= z <= self.top)
        for i in range(len(xs) - 1):
            a, b = xs[i], xs[i + 1]
            if b - a < 1e-4:
                continue
            cx = (a + b) / 2
            run = None
            for j in range(len(zs) - 1):
                c, d = zs[j], zs[j + 1]
                cz = (c + d) / 2
                inside = any(h[0] < cx < h[1] and h[2] < cz < h[3] for h in self.holes)
                key = None if inside else self.wall_at(cz)
                if run and key == run[2] and abs(run[1] - c) < 1e-6:
                    run[1] = d
                    continue
                if run:
                    self._emit(a, b, run)
                run = [c, d, key] if key else None
            if run:
                self._emit(a, b, run)
        # a flat dark backing a metre inside the face, behind every recess: the snapped
        # PS1 vertices open hairline cracks at the wall runs' T-junctions, and through
        # them the eye must find the dark of the building, never the bright sky
        m.use(KIT)  # noqa: F405
        m.qn([V(-W / 2, BACKING_Y, 0), V(W / 2, BACKING_Y, 0), V(W / 2, BACKING_Y, self.top), V(-W / 2, BACKING_Y, self.top)], K_DARK, (0, -1, 0))  # noqa: F405

    def _emit(self, a, b, run):
        c, d, (r, t, s) = run
        self.m.use(s)
        self.m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), a, b, c, d, r, t, t, n=(0, -1, 0), cell=2.0)


def recess(m, x0, x1, z0, z1, depth, back, reveal=None, back_slot=KIT, reveal_slot=KIT):  # noqa: F405
    """An opening: its back (glass, door, shutter) at y = depth, four reveals from the face."""
    reveal = reveal or K_REVEAL  # noqa: F405
    m.use(back_slot)
    m.qn([V(x0, depth, z0), V(x1, depth, z0), V(x1, depth, z1), V(x0, depth, z1)], back, (0, -1, 0), [(0, 0), (1, 0), (1, 1), (0, 1)])
    m.use(reveal_slot)
    h = z1 - z0
    sub = m.sub(reveal, depth, h)
    m.qn([V(x0, 0, z0), V(x0, depth, z0), V(x0, depth, z1), V(x0, 0, z1)], sub, (1, 0, 0), [(0, 0), (1, 0), (1, 1), (0, 1)])
    m.qn([V(x1, depth, z0), V(x1, 0, z0), V(x1, 0, z1), V(x1, depth, z1)], sub, (-1, 0, 0), [(0, 0), (1, 0), (1, 1), (0, 1)])
    sub2 = m.sub(reveal, x1 - x0, depth)
    m.qn([V(x0, 0, z1), V(x1, 0, z1), V(x1, depth, z1), V(x0, depth, z1)], sub2, (0, 0, -1))
    m.qn([V(x0, depth, z0), V(x1, depth, z0), V(x1, 0, z0), V(x0, 0, z0)], sub2, (0, 0, 1))


def window(f, x, z_sill, w=1.0, h=1.7, r=None, depth=0.14, sill=True, lintel=True):
    m = f.m
    x0, x1 = x - w / 2, x + w / 2
    f.hole(x0, x1, z_sill, z_sill + h)
    recess(m, x0, x1, z_sill, z_sill + h, depth, r or K_WIN_A)  # noqa: F405
    m.use(KIT)  # noqa: F405
    if sill:
        m.box(V(x, -0.05, z_sill - 0.04), (w + 0.16, 0.14, 0.08), K_SILL, seed=int(x * 7 + z_sill * 3))  # noqa: F405
    if lintel:
        m.qn([V(x0 - 0.06, -0.012, z_sill + h), V(x1 + 0.06, -0.012, z_sill + h), V(x1 + 0.06, -0.012, z_sill + h + 0.2), V(x0 - 0.06, -0.012, z_sill + h + 0.2)],
             m.sub(K_SILL, w + 0.12, 0.2), (0, -1, 0))  # noqa: F405


def cornice(m, W, z, depth=0.4, h=0.34):
    m.use(KIT)  # noqa: F405
    m.box(V(0, -depth / 2 + 0.02, z + h / 2), (W + 0.16, depth, h), {'-y': K_CORNICE, '+y': K_CORNICE, '+x': K_CORNICE, '-x': K_CORNICE, '+z': K_TARROOF, '-z': K_CONCRETE}, skip=('+y',), seed=int(W * 10))  # noqa: F405


def coping(m, W, top):
    m.use(KIT)  # noqa: F405
    m.box(V(0, 0.12, top + 0.04), (W + 0.04, 0.34, 0.08), K_TARROOF, skip=('+y',), seed=int(W * 3))  # noqa: F405


def downpipe(m, x, top):
    m.use(KIT)  # noqa: F405
    m.tube([V(x, -0.09, top - 0.5), V(x, -0.09, 0.25), V(x, -0.2, 0.08)], 0.05, 6, K_PIPE, caps=True)  # noqa: F405
    for z in np.arange(1.2, top - 0.6, 2.0):
        m.box(V(x, -0.05, z), (0.13, 0.08, 0.04), K_IRON, seed=int(z * 10))  # noqa: F405


def stoop(m, cx, width, steps, rise, tread, landing, cols, name):
    """Stone steps up to a door: each step a block back to the building line (stacked solids)."""
    m.use(KIT)  # noqa: F405
    depth = steps * tread + landing
    for i in range(steps + 1):
        h = rise * (i + 1) if i < steps else rise * steps
        if i == steps:
            break
        yf = -depth + i * tread
        m.box(V(cx, yf / 2, h / 2), (width, -yf, h), {'-y': K_STOOP, '+z': K_STOOP, '+x': K_CONCRETE, '-x': K_CONCRETE, '+y': K_CONCRETE, '-z': K_CONCRETE}, skip=('+y', '-z'), seed=i + int(cx * 10))  # noqa: F405
        cols.append(((cx, yf / 2, h / 2), (width, -yf, h)))


def poster_quad(m, x, z, w, h, r, y=-0.012, tilt=0.0):
    m.use(SIGNS)  # noqa: F405
    c, s = math.cos(tilt), math.sin(tilt)
    pts = []
    for dx, dz in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)):
        pts.append(V(x + dx * c - dz * s, y, z + dx * s + dz * c))
    m.qn(pts, r, (0, -1, 0), [(0, 0), (1, 0), (1, 1), (0, 1)])


def side_walls(m, W, D, top, which=('+x', '-x'), r=None, t=BRICK_T):
    m.use(KIT)  # noqa: F405
    r = r or K_BRICK  # noqa: F405
    if '+x' in which:
        m.trect((W / 2, 0, 0), (0, 1, 0), (0, 0, 1), 0, D, 0, top, r, t, t, n=(1, 0, 0), cell=2.5)
    if '-x' in which:
        m.trect((-W / 2, 0, 0), (0, 1, 0), (0, 0, 1), 0, D, 0, top, r, t, t, n=(-1, 0, 0), cell=2.5)


def fire_escape(m, x0, x1, levels, ladder_x):
    m.use(KIT)  # noqa: F405
    d = 1.0
    for k, z in enumerate(levels):
        m.box(V((x0 + x1) / 2, -d / 2, z - 0.03), (x1 - x0, d, 0.06), K_FIREGRATE, seed=k)  # noqa: F405
        # rail: top rail round three sides, balusters, a mid rail
        for zz in (z + 0.95, z + 0.5):
            m.tube([V(x0, -0.05, zz), V(x0, -d, zz), V(x1, -d, zz), V(x1, -0.05, zz)], 0.018, 4, K_IRON, caps=False)  # noqa: F405
        # balusters: open-ended square bars (their 2.5 cm ends are never a pixel at 320x240)
        for xx in np.linspace(x0, x1, 5):
            m.box(V(xx, -d, z + 0.48), (0.025, 0.025, 0.96), K_IRON, skip=('+z', '-z'), seed=int(xx * 10) + k)  # noqa: F405
        for yy in (-0.5,):
            m.box(V(x0, yy, z + 0.48), (0.025, 0.025, 0.96), K_IRON, skip=('+z', '-z'), seed=k)  # noqa: F405
            m.box(V(x1, yy, z + 0.48), (0.025, 0.025, 0.96), K_IRON, skip=('+z', '-z'), seed=k + 1)  # noqa: F405
        # brackets under the platform back into the wall
        for xx in (x0 + 0.2, x1 - 0.2):
            p0, p1 = V(xx, -d + 0.1, z - 0.04), V(xx, -0.02, z - 0.75)
            m.tube([p0, p1], 0.02, 4, K_IRON, caps=False)  # noqa: F405
        # stair up to the next platform
        if k + 1 < len(levels):
            z2 = levels[k + 1]
            sx0, sx1 = x1 - 1.6, x1 - 0.15
            a, b = V(sx0, -0.55, z), V(sx1, -0.55, z2 - 0.05)
            L = (b - a).length
            ang = math.atan2(b.z - a.z, b.x - a.x)
            R = Matrix.Rotation(-ang, 3, 'Y')
            m.box((a + b) / 2, (L, 0.6, 0.05), K_FIREGRATE, rot=R, seed=k + 5)  # noqa: F405
            for yy in (-0.25, -0.85):
                m.tube([V(sx0, yy, z + 0.9), V(sx1, yy, z2 + 0.9)], 0.016, 4, K_IRON, caps=False)  # noqa: F405
    # drop ladder from the lowest platform, stopped high above the pavement
    z = levels[0]
    for xx in (ladder_x - 0.2, ladder_x + 0.2):
        m.box(V(xx, -d + 0.08, z - 0.75), (0.03, 0.03, 1.5), K_IRON, skip=('+z', '-z'), seed=int(xx * 10))  # noqa: F405
    for zz in np.arange(z - 1.45, z, 0.3):
        m.box(V(ladder_x, -d + 0.08, zz), (0.4, 0.025, 0.025), K_IRON, skip=('+x', '-x'), seed=int(zz * 10))  # noqa: F405


def ac_unit(m, x, z):
    m.use(KIT)  # noqa: F405
    m.box(V(x, -0.18, z), (0.62, 0.4, 0.42), {'-y': K_AC, '+y': K_AC, '+x': K_AC, '-x': K_AC, '+z': K_CONCRETE, '-z': K_IRON}, seed=int(x * 10))  # noqa: F405
    for xx in (x - 0.25, x + 0.25):
        m.tube([V(xx, -0.36, z - 0.21), V(xx, -0.02, z - 0.55)], 0.012, 4, K_IRON, caps=False)  # noqa: F405


def window_box(m, x, z):
    """A window box nobody waters: dead stalks over the sill."""
    m.use(KIT)  # noqa: F405
    m.box(V(x, -0.18, z + 0.09), (0.8, 0.2, 0.18), K_TRIM, seed=int(x * 10))  # noqa: F405
    m.use(STREET)  # noqa: F405
    for i, xx in enumerate(np.linspace(x - 0.3, x + 0.3, 6)):
        lean = (i % 3 - 1) * 0.05
        m.box(V(xx + lean, -0.18, z + 0.28), (0.015, 0.015, 0.22 - 0.03 * (i % 2)), S_BAG, seed=i)  # noqa: F405


def finish(m, name, mats, cols, coll, socks=(), emits=()):
    ob = m.to_object(name, mats, coll)
    cobs = pk.ucx(name, cols, coll)
    for e in emits:
        e.parent = ob
    out_socks = [socket(n, at, ob, coll) for n, at in socks]
    return ob, cobs, list(emits), out_socks


def tenement_a(mats, coll):
    """Leah's building and its neighbours: four storeys of brick over a raised ground floor."""
    name = 'SM_Tenement_A'
    m = KMesh()
    W, D, FL, ST = 8.0, 9.0, 0.9, 3.0
    top = FL + 4 * ST - 0.4
    f = Facade(m, W, top)
    f.band(0, 0.5, K_CONCRETE, CONC_T)  # noqa: F405
    cols = []
    # basement lights behind bars, either side of the stoop
    for x in (-2.6, 2.6):
        f.hole(x - 0.5, x + 0.5, 0.08, 0.62)
        recess(m, x - 0.5, x + 0.5, 0.08, 0.62, 0.1, K_GRILLE)  # noqa: F405
    # the street door, deep in its reveal, up five steps
    f.hole(-0.6, 0.6, FL, FL + 2.5)
    recess(m, -0.6, 0.6, FL, FL + 2.5, 0.35, K_DOOR)  # noqa: F405
    m.use(KIT)  # noqa: F405
    m.box(V(0, -0.03, FL + 2.62), (1.5, 0.12, 0.24), K_SILL, seed=1)  # noqa: F405
    stoop(m, 0, 1.9, 5, 0.18, 0.3, 0.5, cols, name)
    for s in (-1, 1):
        m.tube([V(s * 0.88, -1.95, 0.0), V(s * 0.88, -1.95, 0.95), V(s * 0.88, -0.5, 1.82), V(s * 0.88, -0.02, 1.82)], 0.022, 5, K_IRON, caps=True)  # noqa: F405
        m.box(V(s * 0.88, -1.95, 0.47), (0.04, 0.04, 0.94), K_IRON, seed=s)  # noqa: F405
    wins = [K_WIN_A, K_WIN_B, K_WIN_D, K_WIN_A, K_WIN_E, K_WIN_C]  # noqa: F405
    k = 0
    for fl in range(4):
        zs = FL + fl * ST + 0.75
        for x in (-2.6, 0.0, 2.6):
            if fl == 0 and x == 0.0:
                continue
            window(f, x, zs, 1.0, 1.75, wins[k % len(wins)])
            k += 1
    f.build()
    cornice(m, W, top - 0.6)
    coping(m, W, top)
    downpipe(m, W / 2 - 0.15, top)
    fire_escape(m, -3.55, 0.75, [FL + ST * i for i in (1, 2, 3)], -2.6)
    ac_unit(m, 2.6, FL + 2 * ST + 0.5)
    window_box(m, 0.0, FL + ST + 0.72)
    poster_quad(m, -1.35, 1.5, 0.45, 0.68, G_P_MISSING, tilt=0.03)  # noqa: F405
    side_walls(m, W, D, top)
    cols.append(((0, D / 2, top / 2), (W, D, top)))
    return finish(m, name, mats, cols, coll)


def tenement_b(mats, coll, name='SM_Tenement_B'):
    """A narrower rendered house: three storeys, the door to one side up two steps."""
    m = KMesh()
    W, D, ST = 6.0, 9.0, 3.0
    top = 0.3 + 4 * ST - 0.2
    f = Facade(m, W, top, K_RENDER, RENDER_T)  # noqa: F405
    f.band(0, 0.4, K_CONCRETE, CONC_T)  # noqa: F405
    cols = []
    f.hole(-2.3, -1.2, 0.34, 2.64)
    recess(m, -2.3, -1.2, 0.34, 2.64, 0.3, K_DOOR)  # noqa: F405
    stoop(m, -1.75, 1.4, 2, 0.17, 0.32, 0.0, cols, name)
    window(f, 1.2, 1.0, 1.1, 1.7, K_WIN_D)  # noqa: F405
    wins = [K_WIN_B, K_WIN_A, K_WIN_C, K_WIN_A, K_WIN_E, K_WIN_B]  # noqa: F405
    k = 0
    for fl in range(1, 4):
        for x in (-1.6, 1.4):
            window(f, x, 0.3 + fl * ST + 0.8, 1.0, 1.7, wins[k])
            k += 1
    f.build()
    cornice(m, W, top - 0.5, depth=0.3, h=0.28)
    coping(m, W, top)
    downpipe(m, -W / 2 + 0.12, top)
    ac_unit(m, -1.6, 0.3 + 2 * ST + 0.55)
    poster_quad(m, 0.1, 1.4, 0.45, 0.68, G_P_STAY, tilt=-0.02)  # noqa: F405
    poster_quad(m, 0.62, 1.32, 0.45, 0.68, G_P_UNITY, tilt=0.04)  # noqa: F405
    side_walls(m, W, D, top, r=K_RENDER, t=RENDER_T)  # noqa: F405
    cols.append(((0, D / 2, top / 2), (W, D, top)))
    return finish(m, name, mats, cols, coll)


def shop_upper(f, m, W, G, floors, wins, xs):
    k = 0
    for fl in range(floors):
        for x in xs:
            window(f, x, G + 0.35 + fl * 3.0 + 0.7, 1.0, 1.7, wins[k % len(wins)])
            k += 1


def shopfront(mats, coll, name, sign, variant):
    """
    An 8 m shop under two storeys: brick pilasters, a fascia with the shop's name, a stall
    riser, the glass and a recessed door; `shuttered` pulls the roller shutter down over all
    of it (a shop that stopped opening).
    """
    m = KMesh()
    W, D, G = 8.0, 9.0, 3.9
    top = G + 2 * 3.0 + 0.9
    wall = K_BRICK2 if variant == 'laundry' else K_BRICK  # noqa: F405
    wt = BRICK2_T if variant == 'laundry' else BRICK_T
    f = Facade(m, W, top, wall, wt)
    cols = []
    # the whole ground floor between the pilasters is the shopfront
    f.hole(-3.6, 3.6, 0.0, G)
    m.use(KIT)  # noqa: F405
    for s in (-1, 1):
        m.box(V(s * 3.8, -0.06, G / 2), (0.4, 0.12, G), {'-y': wall, '+x': wall, '-x': wall, '+z': K_SILL, '-z': K_CONCRETE, '+y': wall}, skip=('+y', '-z'), seed=s)  # noqa: F405
        m.box(V(s * 3.8, -0.08, 0.2), (0.48, 0.16, 0.4), K_CONCRETE, skip=('+y', '-z'), seed=s + 3)  # noqa: F405
    # fascia: a deep board with the name on it
    fz0, fz1 = G - 1.0, G - 0.25
    m.box(V(0, -0.11, (fz0 + fz1) / 2), (7.2, 0.22, fz1 - fz0), {'-y': K_TRIM, '+y': K_TRIM, '+x': K_TRIM, '-x': K_TRIM, '+z': K_TARROOF, '-z': K_TRIM}, skip=('+y',), seed=2)  # noqa: F405
    poster_quad(m, 0, (fz0 + fz1) / 2, 5.6, 0.7 if sign in (G_PAWN, G_LAUNDRY) else 0.72, sign, y=-0.25)  # noqa: F405
    m.use(KIT)  # noqa: F405
    m.box(V(0, -0.04, G - 0.12), (7.2, 0.08, 0.24), K_TRIM, skip=('+y',), seed=4)  # noqa: F405
    m.use(KIT)  # noqa: F405
    if variant == 'shuttered':
        # shutter box under the fascia, the shutter down to the pavement, padlocked
        m.box(V(0, -0.12, fz0 - 0.16), (7.2, 0.24, 0.32), K_IRON, skip=('+y',), seed=6)  # noqa: F405
        m.trect((0, -0.03, 0), (1, 0, 0), (0, 0, 1), -3.6, 3.6, 0, fz0 - 0.32, K_SHUTTER, 3.2, 3.2, n=(0, -1, 0), cell=1.8)  # noqa: F405
        m.use(KIT)  # noqa: F405
        m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), -3.6, 3.6, fz0 - 0.32, fz0, K_TRIM, 1.6, 1.6, n=(0, -1, 0))  # noqa: F405
        poster_quad(m, -2.2, 1.45, 0.5, 0.75, G_P_UNITY, y=-0.042, tilt=0.02)  # noqa: F405
        poster_quad(m, -1.62, 1.4, 0.5, 0.75, G_P_STAY, y=-0.042, tilt=-0.03)  # noqa: F405
        poster_quad(m, 2.4, 1.5, 0.5, 0.75, G_P_CURFEW, y=-0.042, tilt=0.05)  # noqa: F405
        m.use(CUT)  # noqa: F405
        m.qn([V(-0.2, -0.045, 0.9), V(1.0, -0.045, 0.9), V(1.0, -0.045, 1.7), V(-0.2, -0.045, 1.7)], cut(C_TAG), (0, -1, 0), [(0, 0), (1, 0), (1, 1), (0, 1)])  # noqa: F405
    else:
        # stall riser, the glass, a deep door to the right
        m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), -3.6, 3.6, fz0 - 0.3, fz0, K_TRIM, 1.6, 1.6, n=(0, -1, 0))  # noqa: F405
        m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), -3.6, 1.0, 0, 0.6, K_TRIM, 1.6, 1.6, n=(0, -1, 0))  # noqa: F405
        m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), 1.0, 1.4, 0, fz0 - 0.3, K_TRIM, 1.6, 1.6, n=(0, -1, 0))  # noqa: F405
        m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), 2.8, 3.6, 0, fz0 - 0.3, K_TRIM, 1.6, 1.6, n=(0, -1, 0))  # noqa: F405
        m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), 1.4, 2.8, 2.45, fz0 - 0.3, K_TRIM, 1.6, 1.6, n=(0, -1, 0))  # noqa: F405
        glass = K_SHOPWIN if variant == 'pawn' else K_SHOPWIN2  # noqa: F405
        recess(m, -3.6, 1.0, 0.6, fz0 - 0.3, 0.12, glass, K_TRIM)  # noqa: F405
        recess(m, 1.4, 2.8, 0.0, 2.45, 0.9, K_SHOPDOOR, K_TRIM)  # noqa: F405
        poster_quad(m, -3.0, 1.7, 0.42, 0.63, G_NOTICE, y=-0.012)  # noqa: F405
    shop_upper(f, m, W, G, 2, [K_WIN_A, K_WIN_C, K_WIN_B, K_WIN_A, K_WIN_D, K_WIN_A] if variant != 'laundry' else [K_WIN_B, K_WIN_A, K_WIN_A, K_WIN_E, K_WIN_C, K_WIN_A], (-2.6, 0.0, 2.6))  # noqa: F405
    f.build()
    cornice(m, W, top - 0.55)
    coping(m, W, top)
    downpipe(m, -W / 2 + 0.12, top)
    if variant == 'laundry':
        ac_unit(m, 0.0, G + 3.0 + 0.6)
    side_walls(m, W, D, top, r=wall, t=wt)
    cols.append(((0, D / 2, top / 2), (W, D, top)))
    for s in (-1, 1):
        cols.append(((s * 3.8, -0.08, G / 2), (0.48, 0.16, G)))
    return finish(m, name, mats, cols, coll)


def corner_store(mats, coll):
    """
    The corner store, shuttered for years: GROCERY / DELI, its door at the corner end up
    two worn steps (the stoop Leah and Peter shared a soda on), posters on the shutter, and
    on the side return a ghost sign for cold drinks the rain has nearly taken.
    """
    name = 'SM_CornerStore'
    m = KMesh()
    W, D, G = 8.0, 8.0, 3.8
    top = G + 2 * 3.0 + 0.8
    f = Facade(m, W, top, K_BRICK, BRICK_T)  # noqa: F405
    cols = []
    f.hole(-3.6, 3.6, 0.0, G)
    m.use(KIT)  # noqa: F405
    for s in (-1, 1):
        m.box(V(s * 3.8, -0.06, G / 2), (0.4, 0.12, G), {'-y': K_BRICK, '+x': K_BRICK, '-x': K_BRICK, '+z': K_SILL, '-z': K_CONCRETE, '+y': K_BRICK}, skip=('+y', '-z'), seed=s)  # noqa: F405
    fz0, fz1 = G - 1.05, G - 0.2
    m.box(V(0, -0.12, (fz0 + fz1) / 2), (7.2, 0.24, fz1 - fz0), {'-y': K_TRIM, '+y': K_TRIM, '+x': K_TRIM, '-x': K_TRIM, '+z': K_TARROOF, '-z': K_TRIM}, skip=('+y',), seed=2)  # noqa: F405
    poster_quad(m, -0.4, (fz0 + fz1) / 2, 2.6, 1.3 * (fz1 - fz0) / 1.3, G_STORESIGN, y=-0.27)  # noqa: F405
    m.use(KIT)  # noqa: F405
    m.box(V(0, -0.12, fz0 - 0.15), (7.2, 0.24, 0.3), K_IRON, skip=('+y',), seed=6)  # noqa: F405
    # the shop shutter (wide) and the door's own narrow shutter, a step up
    m.trect((0, -0.03, 0), (1, 0, 0), (0, 0, 1), -3.6, 1.9, 0, fz0 - 0.3, K_SHUTTER, 3.2, 3.2, n=(0, -1, 0), cell=1.8)  # noqa: F405
    m.use(KIT)  # noqa: F405
    m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), 1.9, 2.2, 0, fz0 - 0.3, K_TRIM, 1.6, 1.6, n=(0, -1, 0))  # noqa: F405
    m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), 3.4, 3.6, 0, fz0 - 0.3, K_TRIM, 1.6, 1.6, n=(0, -1, 0))  # noqa: F405
    m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), 2.2, 3.4, 2.5, fz0 - 0.3, K_TRIM, 1.6, 1.6, n=(0, -1, 0))  # noqa: F405
    recess(m, 2.2, 3.4, 0.34, 2.5, 0.2, K_SHUTTER, K_TRIM)  # noqa: F405
    stoop(m, 2.8, 1.6, 2, 0.17, 0.36, 0.0, cols, name)
    poster_quad(m, -2.7, 1.5, 0.5, 0.75, G_P_STAY, y=-0.042, tilt=0.03)  # noqa: F405
    poster_quad(m, -2.12, 1.45, 0.5, 0.75, G_P_MISSING, y=-0.042, tilt=-0.02)  # noqa: F405
    poster_quad(m, -1.55, 1.52, 0.5, 0.75, G_P_MISSING, y=-0.044, tilt=0.04)  # noqa: F405
    poster_quad(m, 0.6, 1.3, 0.5, 0.75, G_P_UNITY, y=-0.042, tilt=-0.01)  # noqa: F405
    m.use(CUT)  # noqa: F405
    m.qn([V(-1.2, -0.046, 0.5), V(0.2, -0.046, 0.5), V(0.2, -0.046, 1.4), V(-1.2, -0.046, 1.4)], cut(C_TAG), (0, -1, 0), [(0, 0), (1, 0), (1, 1), (0, 1)])  # noqa: F405
    shop_upper(f, m, W, G, 2, [K_WIN_C, K_WIN_A, K_WIN_C, K_WIN_D, K_WIN_A, K_WIN_C], (-2.6, 0.0, 2.6))  # noqa: F405
    f.build()
    cornice(m, W, top - 0.55)
    coping(m, W, top)
    # the side return on the corner (+x): brick, two blind windows, the ghost sign, a downpipe
    m.use(KIT)  # noqa: F405
    # build it in a frame turned to face +x: u runs along +y
    side = KMesh()
    side.cur = KIT  # noqa: F405
    sf = Facade(side, D, top, K_BRICK, BRICK_T)  # noqa: F405
    sf.band(0, 0.45, K_CONCRETE, CONC_T)  # noqa: F405
    for x in (-1.6, 2.0):
        window(sf, x, G + 0.35 + 0.7, 1.0, 1.7, K_WIN_C)  # noqa: F405
    sf.build()
    poster_quad(side, 0.2, 2.2, 3.2, 1.07, G_GHOST, y=-0.01)  # noqa: F405
    downpipe(side, D / 2 - 0.15, top)
    # map the side mesh: its (x, y) -> (W/2 - y, x + D/2) turns its front (-Y) to +X
    base = len(m.v)
    for v in side.v:
        m.v.append(V(W / 2 - v.y, v.x + D / 2, v.z))
    side.sync()
    m.sync()
    for (ids, uvs), s in zip(side.f, side.fm):
        m.f.append(([i + base for i in ids], uvs))
        m.fm.append(s)
    side_walls(m, W, D, top, which=('-x',))
    cols.append(((0, D / 2, top / 2), (W, D, top)))
    cols.append(((-3.8, -0.06, G / 2), (0.4, 0.12, G)))
    return finish(m, name, mats, cols, coll)


def okoye_repair(mats, coll):
    """
    Okoye's Repair: a 6 m front under two rendered storeys. A window of sets on shelves, the
    glazed door with its OPEN card, the lightbox sign (emit_sign: OKOYE'S REPAIR, the second R
    dead for eighteen years), a TV . RADIO blade sign on an iron bracket.
    """
    name = 'SM_OkoyeRepair'
    m = KMesh()
    W, D, G = 6.0, 9.0, 3.9
    top = G + 2 * 3.0 + 0.8
    f = Facade(m, W, top, K_RENDER, RENDER_T)  # noqa: F405
    cols = []
    f.hole(-2.7, 2.7, 0.0, G)
    m.use(KIT)  # noqa: F405
    for s in (-1, 1):
        m.box(V(s * 2.85, -0.06, G / 2), (0.3, 0.12, G), {'-y': K_TRIM, '+x': K_TRIM, '-x': K_TRIM, '+z': K_SILL, '-z': K_CONCRETE, '+y': K_TRIM}, skip=('+y', '-z'), seed=s)  # noqa: F405
    # the lightbox: a deep box; its face is the emit_ part
    sz0, sz1 = G - 1.0, G - 0.12
    m.box(V(0, -0.16, (sz0 + sz1) / 2), (5.4, 0.32, sz1 - sz0), {'-y': K_DARK, '+y': K_TRIM, '+x': K_TRIM, '-x': K_TRIM, '+z': K_TARROOF, '-z': K_TRIM}, skip=('+y',), seed=2)  # noqa: F405
    e = KMesh()
    e.use(SIGNS)  # noqa: F405
    e.qn([V(-2.6, -0.36, sz0 + 0.05), V(2.6, -0.36, sz0 + 0.05), V(2.6, -0.36, sz1 - 0.05), V(-2.6, -0.36, sz1 - 0.05)], G_OKOYE, (0, -1, 0), [(0, 0), (1, 0), (1, 1), (0, 1)])  # noqa: F405
    emit = e.to_object('emit_sign', mats, coll)
    m.use(KIT)  # noqa: F405
    # the shopfront matches the 1_2 interior (shop x -3..3; the storefront wall 0.2 thick):
    # window x -2.7..0.9 (sill 0.75, head 2.35), the street door x 1.35..2.35, 2.15 high,
    # on the right seen from the street (local x = the interior's x; DOOR_* above)
    m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), -2.7, 2.7, WIN_HEAD, sz0, K_TRIM, 1.6, 1.6, n=(0, -1, 0))  # noqa: F405
    m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), -2.7, WIN_X1, 0, WIN_SILL, K_TRIM, 1.6, 1.6, n=(0, -1, 0))  # noqa: F405
    m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), WIN_X1, DOOR_X0, 0, WIN_HEAD, K_TRIM, 1.6, 1.6, n=(0, -1, 0))  # noqa: F405
    m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), DOOR_X1, 2.7, 0, WIN_HEAD, K_TRIM, 1.6, 1.6, n=(0, -1, 0))  # noqa: F405
    m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), DOOR_X0, DOOR_X1, DOOR_H, WIN_HEAD, K_TRIM, 1.6, 1.6, n=(0, -1, 0))  # noqa: F405
    recess(m, -2.7, WIN_X1, WIN_SILL, WIN_HEAD, 0.14, K_OKOYEWIN, K_TRIM)  # noqa: F405
    recess(m, DOOR_X0, DOOR_X1, 0.0, DOOR_H, 0.2, K_OKOYEDOOR, K_TRIM)  # noqa: F405
    m.use(KIT)  # noqa: F405
    m.box(V((DOOR_X0 + DOOR_X1) / 2, 0.1, 0.03), (DOOR_X1 - DOOR_X0, 0.2, 0.06), K_STOOP, skip=('-z',), seed=9)  # noqa: F405
    # blade sign on its bracket, at the east end, both faces painted
    m.tube([V(2.85, -0.02, G + 0.95), V(2.85, -1.05, G + 0.95)], 0.025, 4, K_IRON, caps=True)  # noqa: F405
    m.tube([V(2.85, -0.02, G + 0.35), V(2.85, -0.7, G + 0.95)], 0.018, 4, K_IRON, caps=False)  # noqa: F405
    m.use(SIGNS)  # noqa: F405
    for xx, n in ((2.83, (-1, 0, 0)), (2.87, (1, 0, 0))):
        m.qn([V(xx, -0.15, G - 0.05), V(xx, -1.0, G - 0.05), V(xx, -1.0, G + 0.88), V(xx, -0.15, G + 0.88)], G_BLADE, n, [(0, 0), (1, 0), (1, 1), (0, 1)] if n[0] > 0 else [(1, 0), (0, 0), (0, 1), (1, 1)])  # noqa: F405
    shop_upper(f, m, W, G, 2, [K_WIN_E, K_WIN_B, K_WIN_A, K_WIN_B], (-1.4, 1.4))  # noqa: F405
    f.build()
    cornice(m, W, top - 0.5, depth=0.3, h=0.28)
    coping(m, W, top)
    downpipe(m, -W / 2 + 0.1, top)
    poster_quad(m, -2.95, 1.6, 0.36, 0.54, G_P_STAY2, y=-0.13, tilt=0.02)  # noqa: F405
    side_walls(m, W, D, top, r=K_RENDER, t=RENDER_T)  # noqa: F405
    cols.append(((0, D / 2, top / 2), (W, D, top)))
    for s in (-1, 1):
        cols.append(((s * 2.85, -0.06, G / 2), (0.3, 0.12, G)))
    return finish(m, name, mats, cols, coll, socks=[('SOCKET_Door', ((DOOR_X0 + DOOR_X1) / 2, -0.05, DOOR_H / 2)), ('SOCKET_Sign', (0, -0.6, (sz0 + sz1) / 2))], emits=[emit])


# ---------------------------------------------------------------------------
# ground
# ---------------------------------------------------------------------------

def pavement(mats, coll, name='SM_Pavement_4', drain=False):
    m = KMesh(density=32)
    m.use(STREET)  # noqa: F405
    L, Wd, H = 4.0, 3.0, 0.15
    kerb = 0.25
    m.trect((-L / 2, -Wd / 2 + kerb, H), (1, 0, 0), (0, 1, 0), 0, L, 0, Wd - kerb, S_PAVE, 4.0, 4.0, n=(0, 0, 1), cell=1.0)  # noqa: F405
    # kerb: granite top (rows 6-16 of S_KERB) and its dark face (rows 0-6) to the gutter
    kt = (S_KERB[0], S_KERB[1] + 6, S_KERB[2], S_KERB[3])  # noqa: F405
    kf = (S_KERB[0], S_KERB[1], S_KERB[2], S_KERB[1] + 6)  # noqa: F405
    for i in range(4):
        x0 = -L / 2 + i
        m.qn([V(x0, -Wd / 2, H), V(x0 + 1, -Wd / 2, H), V(x0 + 1, -Wd / 2 + kerb, H), V(x0, -Wd / 2 + kerb, H)], kt, (0, 0, 1), [(i / 4, 0), ((i + 1) / 4, 0), ((i + 1) / 4, 1), (i / 4, 1)])
        m.qn([V(x0, -Wd / 2, 0), V(x0 + 1, -Wd / 2, 0), V(x0 + 1, -Wd / 2, H), V(x0, -Wd / 2, H)], kf, (0, -1, 0), [(i / 4, 0), ((i + 1) / 4, 0), ((i + 1) / 4, 1), (i / 4, 1)])
    if drain:
        # a gully grate in the gutter, the kerb's mouth over it
        m.qn([V(-0.35, -Wd / 2 - 0.45, 0.004), V(0.35, -Wd / 2 - 0.45, 0.004), V(0.35, -Wd / 2 - 0.02, 0.004), V(-0.35, -Wd / 2 - 0.02, 0.004)], S_DRAIN, (0, 0, 1))  # noqa: F405
        m.use(KIT)  # noqa: F405
        m.qn([V(-0.3, -Wd / 2 - 0.005, 0.02), V(0.3, -Wd / 2 - 0.005, 0.02), V(0.3, -Wd / 2 - 0.005, 0.09), V(-0.3, -Wd / 2 - 0.005, 0.09)], K_DARK, (0, -1, 0))  # noqa: F405
    cols = [((0, 0, (H - 0.2) / 2), (L, Wd, H + 0.2))]
    return finish(m, name, mats, cols, coll)


def kerb_corner(mats, coll):
    """A 3 x 3 m footway corner: kerbs on the -X and -Y edges, a rounded nose."""
    name = 'SM_Kerb_Corner'
    m = KMesh(density=32)
    m.use(STREET)  # noqa: F405
    S, H, k = 3.0, 0.15, 0.25
    m.trect((-S / 2 + k, -S / 2 + k, H), (1, 0, 0), (0, 1, 0), 0, S - k, 0, S - k, S_PAVE, 4.0, 4.0, n=(0, 0, 1), cell=1.0)  # noqa: F405
    kt = (S_KERB[0], S_KERB[1] + 6, S_KERB[2], S_KERB[3])  # noqa: F405
    kf = (S_KERB[0], S_KERB[1], S_KERB[2], S_KERB[1] + 6)  # noqa: F405
    # straight kerbs along both edges, meeting at the corner square
    for a in np.arange(-S / 2 + k, S / 2 - 1e-6, 0.55):
        b = min(S / 2, a + 0.55)
        m.qn([V(a, -S / 2, H), V(b, -S / 2, H), V(b, -S / 2 + k, H), V(a, -S / 2 + k, H)], m.sub(kt, b - a, k), (0, 0, 1))
        m.qn([V(a, -S / 2, 0), V(b, -S / 2, 0), V(b, -S / 2, H), V(a, -S / 2, H)], m.sub(kf, b - a, H), (0, -1, 0))
        m.qn([V(-S / 2, a, H), V(-S / 2 + k, a, H), V(-S / 2 + k, b, H), V(-S / 2, b, H)], m.sub(kt, b - a, k), (0, 0, 1))
        m.qn([V(-S / 2, a, 0), V(-S / 2, b, 0), V(-S / 2, b, H), V(-S / 2, a, H)], m.sub(kf, b - a, H), (-1, 0, 0))
    m.qn([V(-S / 2, -S / 2, H), V(-S / 2 + k, -S / 2, H), V(-S / 2 + k, -S / 2 + k, H), V(-S / 2, -S / 2 + k, H)], m.sub(kt, k, k), (0, 0, 1))
    cols = [((0, 0, (H - 0.2) / 2), (S, S, H + 0.2))]
    return finish(m, name, mats, cols, coll)


def road(mats, coll, name='SM_Road_4', lines=True, manhole=False, L=4.0, Wd=7.0):
    m = KMesh(density=32)
    m.use(STREET)  # noqa: F405
    m.trect((-L / 2, -Wd / 2, 0), (1, 0, 0), (0, 1, 0), 0, L, 0, Wd, S_ASPHALT, 4.0, 4.0, n=(0, 0, 1), cell=1.0)  # noqa: F405
    if lines:
        # a worn centre dash, 2 m on and 2 off
        m.qn([V(-1.0, -0.06, 0.006), V(1.0, -0.06, 0.006), V(1.0, 0.06, 0.006), V(-1.0, 0.06, 0.006)], S_LINE_Y, (0, 0, 1))  # noqa: F405
    if manhole:
        c = V(0.9, 1.6, 0.007)
        pts = [c + V(0.33 * math.cos(2 * math.pi * k / 8), 0.33 * math.sin(2 * math.pi * k / 8), 0) for k in range(8)]
        ids = [m.vert(p) for p in pts]
        m.f.append((ids, [m._uv(S_MANHOLE, 0.5 + 0.5 * math.cos(2 * math.pi * k / 8), 0.5 + 0.5 * math.sin(2 * math.pi * k / 8)) for k in range(8)]))  # noqa: F405
    cols = [((0, 0, -0.1), (L, Wd, 0.2))]
    return finish(m, name, mats, cols, coll)


# ---------------------------------------------------------------------------
# furniture
# ---------------------------------------------------------------------------

def street_lamp(mats, coll):
    """A cobra-head lamp on a tapered pole, its arm reaching out over the road (-Y)."""
    name = 'SM_StreetLamp'
    m = KMesh(density=48)
    m.use(STREET)  # noqa: F405
    m.cyl(V(0, 0, 0), V(0, 0, 0.55), 0.13, 8, S_GREEN, caps=True, r1=0.1)  # noqa: F405
    m.cyl(V(0, 0, 0.55), V(0, 0, 6.6), 0.085, 6, S_GREEN, caps=False, r1=0.055)  # noqa: F405
    m.tube([V(0, 0, 6.4), V(0, -0.25, 6.75), V(0, -0.8, 6.95), V(0, -1.55, 7.0)], 0.04, 5, S_GREEN, caps=True)  # noqa: F405
    # the head: alloy body, the lens is the emit_ part below it
    m.box(V(0, -1.85, 6.98), (0.32, 0.72, 0.16), {'+z': S_LAMPHEAD, '-z': S_GREEN, '+x': S_LAMPHEAD, '-x': S_LAMPHEAD, '+y': S_LAMPHEAD, '-y': S_LAMPHEAD}, seed=1)  # noqa: F405
    # access hatch and a council number plate on the pole
    m.box(V(0, -0.1, 1.2), (0.1, 0.04, 0.3), S_GALV, seed=2)  # noqa: F405
    e = KMesh(density=48)
    e.use(STREET)  # noqa: F405
    lens = (S_LAMPHEAD[0] + 2, S_LAMPHEAD[1], S_LAMPHEAD[2] - 2, S_LAMPHEAD[1] + 12)  # noqa: F405
    e.qn([V(-0.12, -2.15, 6.895), V(0.12, -2.15, 6.895), V(0.12, -1.55, 6.895), V(-0.12, -1.55, 6.895)], lens, (0, 0, -1))
    emit = e.to_object('emit_lamp', mats, coll)
    cols = [((0, 0, 3.3), (0.26, 0.26, 6.6))]
    return finish(m, name, mats, cols, coll, socks=[('SOCKET_Light', (0, -1.85, 6.85))], emits=[emit])


def billboard(mats, coll):
    """Halcyon's billboard on two steel legs over a vacant lot: STAY BRIGHT. STAY SAFE."""
    name = 'SM_Billboard_Halcyon'
    m = KMesh(density=32)
    m.use(KIT)  # noqa: F405
    Wb, z0, z1 = 6.4, 4.6, 7.8
    for x in (-2.0, 2.0):
        m.box(V(x, 0.2, z1 / 2), (0.28, 0.28, z1), K_IRON, seed=int(x))  # noqa: F405
        m.box(V(x, 0.2, 0.3), (0.6, 0.6, 0.6), K_CONCRETE, seed=int(x) + 3)  # noqa: F405
        m.tube([V(x, 0.3, 0.6), V(x, 1.6, 0.05)], 0.05, 4, K_IRON, caps=True)  # noqa: F405
    # the frame: a shallow box; the print is its face
    m.box(V(0, 0.1, (z0 + z1) / 2), (Wb + 0.2, 0.2, z1 - z0 + 0.2), {'-y': K_IRON, '+y': K_IRON, '+x': K_IRON, '-x': K_IRON, '+z': K_IRON, '-z': K_IRON}, seed=4)  # noqa: F405
    m.use(SIGNS)  # noqa: F405
    for i in range(4):
        a, b = -Wb / 2 + i * Wb / 4, -Wb / 2 + (i + 1) * Wb / 4
        for j in range(2):
            c, d = z0 + j * (z1 - z0) / 2, z0 + (j + 1) * (z1 - z0) / 2
            m.qn([V(a, -0.04, c), V(b, -0.04, c), V(b, -0.04, d), V(a, -0.04, d)], G_BILLBOARD, (0, -1, 0), [(i / 4, j / 2), ((i + 1) / 4, j / 2), ((i + 1) / 4, (j + 1) / 2), (i / 4, (j + 1) / 2)])  # noqa: F405
    # catwalk below the board, its rail, three dead floodlights on arms over the top
    m.use(KIT)  # noqa: F405
    m.box(V(0, -0.45, z0 - 0.25), (Wb, 0.7, 0.05), K_FIREGRATE, seed=6)  # noqa: F405
    m.tube([V(-Wb / 2, -0.8, z0 + 0.6), V(Wb / 2, -0.8, z0 + 0.6)], 0.02, 4, K_IRON, caps=False)  # noqa: F405
    for x in np.linspace(-Wb / 2, Wb / 2, 6):
        m.box(V(x, -0.8, z0 + 0.17), (0.025, 0.025, 0.85), K_IRON, seed=int(x * 10))  # noqa: F405
    for x in (-2.2, 0.0, 2.2):
        m.tube([V(x, 0.0, z1 + 0.1), V(x, -0.6, z1 + 0.5), V(x, -1.0, z1 + 0.5)], 0.02, 4, K_IRON, caps=False)  # noqa: F405
        m.box(V(x, -1.05, z1 + 0.42), (0.26, 0.18, 0.16), K_IRON, seed=int(x * 3))  # noqa: F405
    for zz in np.arange(0.4, z0 - 0.2, 0.32):
        m.box(V(2.0, -0.2, zz), (0.36, 0.025, 0.025), K_IRON, seed=int(zz * 10))  # noqa: F405
    for x in (1.82, 2.18):
        m.box(V(x, -0.2, (z0 - 0.2) / 2), (0.025, 0.025, z0 - 0.2), K_IRON, seed=int(x * 100))  # noqa: F405
    cols = [((-2.0, 0.2, z1 / 2), (0.3, 0.3, z1)), ((2.0, 0.2, z1 / 2), (0.3, 0.3, z1)), ((-2.0, 0.2, 0.3), (0.6, 0.6, 0.6)), ((2.0, 0.2, 0.3), (0.6, 0.6, 0.6))]
    return finish(m, name, mats, cols, coll)


def bus_stop(mats, coll):
    """A bus shelter: green frame, a smoked glass back, an end panel with the UNITY NIGHT ad, a bench nobody sits on."""
    name = 'SM_BusStop'
    m = KMesh(density=40)
    m.use(STREET)  # noqa: F405
    L, Dp, H = 3.2, 1.3, 2.4
    for x in (-L / 2, L / 2):
        for y in (-Dp / 2, Dp / 2):
            m.box(V(x, y, H / 2), (0.07, 0.07, H), S_GREEN, seed=int(x * 10 + y * 3))  # noqa: F405
    m.box(V(0, 0, H + 0.05), (L + 0.2, Dp + 0.25, 0.1), S_GREEN, seed=3)  # noqa: F405
    for i in range(3):
        a, b = -L / 2 + i * L / 3, -L / 2 + (i + 1) * L / 3
        m.box(V((a + b) / 2, Dp / 2, 1.25), (b - a - 0.04, 0.03, 1.9), S_CARGLASS, seed=i)  # noqa: F405
    m.box(V(L / 2, 0, 1.25), (0.08, Dp - 0.1, 1.9), {'+x': S_GREEN, '-x': S_GREEN, '+y': S_GREEN, '-y': S_GREEN, '+z': S_GREEN, '-z': S_GREEN}, seed=5)  # noqa: F405
    m.use(SIGNS)  # noqa: F405
    for xx, n in ((L / 2 - 0.045, (-1, 0, 0)), (L / 2 + 0.045, (1, 0, 0))):
        m.qn([V(xx, -0.55, 0.35), V(xx, 0.55, 0.35), V(xx, 0.55, 2.15), V(xx, -0.55, 2.15)], G_BUSAD, n, [(0, 0), (1, 0), (1, 1), (0, 1)] if n[0] > 0 else [(1, 0), (0, 0), (0, 1), (1, 1)])  # noqa: F405
    m.use(SIGNS)  # noqa: F405
    m.qn([V(-0.8, Dp / 2 - 0.02, 1.1), V(-0.4, Dp / 2 - 0.02, 1.1), V(-0.4, Dp / 2 - 0.02, 1.6), V(-0.4 - 0.4, Dp / 2 - 0.02, 1.6)], G_P_MISSING, (0, -1, 0), [(0, 0), (1, 0), (1, 1), (0, 1)])  # noqa: F405
    m.qn([V(0.3, Dp / 2 - 0.02, 1.2), V(0.62, Dp / 2 - 0.02, 1.2), V(0.62, Dp / 2 - 0.02, 1.68), V(0.3, Dp / 2 - 0.02, 1.68)], G_NOTICE, (0, -1, 0), [(0, 0), (1, 0), (1, 1), (0, 1)])  # noqa: F405
    m.use(STREET)  # noqa: F405
    m.box(V(-0.2, Dp / 2 - 0.25, 0.46), (2.0, 0.32, 0.05), S_GALV, seed=7)  # noqa: F405
    for x in (-1.0, 0.6):
        m.box(V(x, Dp / 2 - 0.25, 0.22), (0.05, 0.28, 0.44), S_GALV, seed=int(x * 10))  # noqa: F405
    # the stop's flag on its own pole at the kerb end
    m.cyl(V(-L / 2 - 0.4, -Dp / 2, 0), V(-L / 2 - 0.4, -Dp / 2, 2.9), 0.04, 6, S_GALV, caps=True)  # noqa: F405
    m.box(V(-L / 2 - 0.4, -Dp / 2, 2.6), (0.03, 0.45, 0.35), S_GREEN, seed=8)  # noqa: F405
    m.use(SIGNS)  # noqa: F405
    for xx, n in ((-L / 2 - 0.42, (-1, 0, 0)), (-L / 2 - 0.38, (1, 0, 0))):
        m.qn([V(xx, -Dp / 2 - 0.12, 1.4), V(xx, -Dp / 2 + 0.12, 1.4), V(xx, -Dp / 2 + 0.12, 1.75), V(xx, -Dp / 2 - 0.12, 1.75)], G_TIMETABLE, n)  # noqa: F405
    cols = [((0, Dp / 2, 1.25), (L, 0.08, 2.5)), ((L / 2, 0, 1.25), (0.1, Dp, 2.5)), ((-L / 2, -Dp / 2, H / 2), (0.08, 0.08, H)), ((-L / 2, Dp / 2, H / 2), (0.08, 0.08, H)),
            ((-0.2, Dp / 2 - 0.25, 0.25), (2.0, 0.32, 0.5)), ((-L / 2 - 0.4, -Dp / 2, 1.45), (0.1, 0.1, 2.9))]
    return finish(m, name, mats, cols, coll)


def car(mats, coll, name, paint, sunk=False):
    """
    A boxy late-80s saloon, parked for good: paint gone flat, rust at the sills, the glass
    filmed with dirt. `sunk`: a flat front tyre, the nose dropped.
    """
    m = KMesh(density=28)
    m.use(STREET)  # noqa: F405
    L, Wd = 4.5, 1.72
    zb0, zb1 = 0.3, 0.92
    body = {'-y': paint, '+y': paint, '+z': paint, '-z': S_TYRE, '+x': S_CARFRONT, '-x': S_CARBACK}  # noqa: F405
    m.box(V(0, 0, (zb0 + zb1) / 2), (L, Wd, zb1 - zb0), body, skip=('-z',), seed=1)
    # greenhouse: a frustum, glass on its slopes and sides, a paint roof
    xb0, xb1, xt0, xt1 = -1.15, 1.0, -0.8, 0.55
    yb, yt = Wd / 2 - 0.04, Wd / 2 - 0.16
    zt = 1.38
    P = {
        'b0l': V(xb0, -yb, zb1), 'b1l': V(xb1, -yb, zb1), 'b1r': V(xb1, yb, zb1), 'b0r': V(xb0, yb, zb1),
        't0l': V(xt0, -yt, zt), 't1l': V(xt1, -yt, zt), 't1r': V(xt1, yt, zt), 't0r': V(xt0, yt, zt),
    }
    m.qn([P['b1l'], P['b1r'], P['t1r'], P['t1l']], S_CARGLASS, (1, 0, 0.6))  # noqa: F405  windscreen
    m.qn([P['b0r'], P['b0l'], P['t0l'], P['t0r']], S_CARGLASS, (-1, 0, 0.6))  # noqa: F405  rear
    m.qn([P['b0l'], P['b1l'], P['t1l'], P['t0l']], S_CARGLASS, (0, -1, 0.2))  # noqa: F405
    m.qn([P['b1r'], P['b0r'], P['t0r'], P['t1r']], S_CARGLASS, (0, 1, 0.2))  # noqa: F405
    m.qn([P['t0l'], P['t1l'], P['t1r'], P['t0r']], m.sub(paint, 1.4, 1.4), (0, 0, 1))
    # pillars as paint strips over the glass
    for y in (-1, 1):
        for a, b in ((P['b0l'], P['t0l']), (P['b1l'], P['t1l'])):
            pa, pb = V(a.x, y * abs(a.y) + y * 0.004, a.z), V(b.x, y * abs(b.y) + y * 0.004, b.z)
            d = V(0.09, 0, 0)
            m.qn([pa, pa + d, pb + d, pb], m.sub(paint, 0.1, 0.5), (0, y, 0.2))
    # bumpers, wheel arches (dark), wheels
    for x, w in ((L / 2 + 0.05, 0.12), (-L / 2 - 0.05, 0.12)):
        m.box(V(x, 0, 0.38), (w, Wd + 0.04, 0.14), S_GALV, seed=int(x * 10))  # noqa: F405
    for x in (1.42, -1.38):
        for y in (-1, 1):
            r = 0.32
            flat = sunk and x > 0 and y < 0
            c = V(x, y * (Wd / 2 - 0.12), r - (0.1 if flat else 0))
            m.cyl(c - V(0, 0.11, 0), c + V(0, 0.11, 0), r, 8, S_TYRE, caps=True, cap_r=S_TYRE)  # noqa: F405
            m.qn([V(x - 0.42, y * (Wd / 2 + 0.002), zb0), V(x + 0.42, y * (Wd / 2 + 0.002), zb0), V(x + 0.3, y * (Wd / 2 + 0.002), zb0 + 0.22), V(x - 0.3, y * (Wd / 2 + 0.002), zb0 + 0.22)],
                 (S_TYRE[0] + 1, S_TYRE[1] + 1, S_TYRE[0] + 4, S_TYRE[1] + 4), (0, y, 0))  # noqa: F405
    # mirrors, a wiper parked mid-sweep, a ticket long faded under it
    for y in (-1, 1):
        m.box(V(0.85, y * (Wd / 2 + 0.07), 1.0), (0.08, 0.12, 0.09), paint, seed=y)
    m.box(V(1.05, -0.2, 1.0), (0.03, 0.55, 0.02), S_BAG, rot=pk.rot_z(-15), seed=4)  # noqa: F405
    m.use(SIGNS)  # noqa: F405
    m.qn([V(1.08, 0.05, 1.015), V(1.2, 0.05, 1.05), V(1.2, 0.25, 1.05), V(1.08, 0.25, 1.015)], G_TIMETABLE, (1, 0, 3))  # noqa: F405
    if sunk:
        R = Matrix.Rotation(math.radians(2.2), 3, 'Y') @ Matrix.Rotation(math.radians(-1.2), 3, 'X')
        for i, v in enumerate(m.v):
            m.v[i] = R @ v
    cols = [((0, 0, (zb0 + zb1) / 2 + 0.02), (L + 0.1, Wd, zb1 - zb0 + 0.24)), ((-0.1, 0, (zb1 + zt) / 2), (2.1, Wd - 0.1, zt - zb1)), ((0, 0, zb0 / 2), (L - 0.4, Wd - 0.1, zb0))]
    return finish(m, name, mats, cols, coll)


def car_covered(mats, coll):
    """A car under a tarp that has been there two winters: tied down, pooled, leaf-littered."""
    name = 'SM_Car_Covered'
    m = KMesh(density=20)
    m.use(STREET)  # noqa: F405
    L, Wd = 4.6, 1.9

    def hgt(u, v):
        x = (u - 0.5) * L
        y = (v - 0.5) * Wd
        body = 0.98
        cab = max(0.0, 1 - ((x + 0.15) / 1.25) ** 4) * 0.42
        edge = 1 - (abs(y) / (Wd / 2)) ** 6
        return (body + cab) * (0.92 + 0.08 * edge) - 0.04 * math.sin(u * 9.1 + v * 4) - 0.02 * math.sin(u * 23)

    nu, nv = 10, 5
    m.grid(lambda u, v: V((u - 0.5) * L, (v - 0.5) * Wd, hgt(u, v)), nu, nv, S_TARP)  # noqa: F405
    # the skirt: draped from the top's edge down to the tyres, flaring out at the hem
    def skirt(p0, p1, out):
        n = 8
        for i in range(n):
            a = p0.lerp(p1, i / n)
            b = p0.lerp(p1, (i + 1) / n)
            ha = hgt(*uvof(a))
            hb = hgt(*uvof(b))
            fl = 0.08 + 0.04 * math.sin(i * 1.7)
            m.qn([a + out * fl + V(0, 0, 0.12 - a.z), b + out * fl + V(0, 0, 0.12 - b.z), V(b.x, b.y, hb), V(a.x, a.y, ha)], m.sub(S_TARP, (b - a).length, 0.9), out)  # noqa: F405

    def uvof(p):
        return (p.x / L + 0.5, p.y / Wd + 0.5)

    c = [V(-L / 2, -Wd / 2, 0), V(L / 2, -Wd / 2, 0), V(L / 2, Wd / 2, 0), V(-L / 2, Wd / 2, 0)]
    skirt(c[0], c[1], V(0, -1, 0))
    skirt(c[1], c[2], V(1, 0, 0))
    skirt(c[2], c[3], V(0, 1, 0))
    skirt(c[3], c[0], V(-1, 0, 0))
    # tyres showing under the hem, the ropes over it
    for x in (1.45, -1.4):
        for y in (-1, 1):
            cc = V(x, y * (Wd / 2 - 0.15), 0.3)
            m.cyl(cc - V(0, 0.1, 0), cc + V(0, 0.1, 0), 0.3, 8, S_TYRE, caps=True, cap_r=S_TYRE)  # noqa: F405
    for x in (-1.2, 0.4, 1.7):
        pts = [V(x, -Wd / 2 - 0.09, 0.2)] + [V(x, (v - 0.5) * Wd, hgt(x / L + 0.5, v) + 0.015) for v in np.linspace(0, 1, 6)] + [V(x, Wd / 2 + 0.09, 0.2)]
        m.tube(pts, 0.012, 3, S_BAG, caps=False)  # noqa: F405
    cols = [((0, 0, 0.6), (L, Wd, 1.2)), ((-0.15, 0, 1.2), (2.4, Wd - 0.2, 0.4))]
    return finish(m, name, mats, cols, coll)


def fence(mats, coll):
    """A 3 m site fence panel: chain-link on a tube frame, standing in two concrete feet."""
    name = 'SM_Fence_ChainLink'
    m = KMesh(density=40)
    m.use(STREET)  # noqa: F405
    L, H = 3.0, 2.15
    for x in (-L / 2, L / 2):
        m.cyl(V(x, 0, 0.12), V(x, 0, H), 0.025, 6, S_GALV, caps=True)  # noqa: F405
        m.use(KIT)  # noqa: F405
        m.box(V(x, 0, 0.07), (0.6, 0.22, 0.14), K_CONCRETE, seed=int(x * 10))  # noqa: F405
        m.use(STREET)  # noqa: F405
    for z in (0.15, H - 0.03):
        m.cyl(V(-L / 2, 0, z), V(L / 2, 0, z), 0.018, 5, S_GALV, caps=False)  # noqa: F405
    m.box(V(0, 0, H / 2), (0.02, 0.02, H - 0.2), S_GALV, seed=1)  # noqa: F405
    for x in (-L / 2 + 0.06, L / 2 - 0.06):
        m.box(V(x, 0, H + 0.02), (0.05, 0.05, 0.06), S_GALV, seed=int(x * 7))  # noqa: F405
    m.use(CUT)  # noqa: F405
    m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), -L / 2, L / 2, 0.16, H - 0.04, cut(C_CHAIN), 1.25, 1.25, n=(0, -1, 0))  # noqa: F405
    cols = [((0, 0, H / 2), (L, 0.1, H)), ((-L / 2, 0, 0.07), (0.6, 0.22, 0.14)), ((L / 2, 0, 0.07), (0.6, 0.22, 0.14))]
    return finish(m, name, mats, cols, coll)


def jersey(mats, coll):
    """A concrete road barrier, Halcyon's sun sprayed on through a stencil."""
    name = 'SM_Barrier_Jersey'
    m = KMesh(density=40)
    m.use(KIT)  # noqa: F405
    L = 2.0
    prof = [(0.3, 0.0), (0.3, 0.08), (0.23, 0.25), (0.09, 0.82), (-0.09, 0.82), (-0.23, 0.25), (-0.3, 0.08), (-0.3, 0.0)]
    for i in range(len(prof) - 1):
        (y0, z0), (y1, z1) = prof[i], prof[i + 1]
        pts = [V(-L / 2, y0, z0), V(L / 2, y0, z0), V(L / 2, y1, z1), V(-L / 2, y1, z1)]
        mid = V(0, (y0 + y1) / 2, (z0 + z1) / 2)
        out = V(0, mid.y, mid.z - 0.4).normalized()
        m.qn(pts, m.sub(K_CONCRETE, L, math.hypot(y1 - y0, z1 - z0)), out)  # noqa: F405
    for x, nx in ((-L / 2, -1), (L / 2, 1)):
        ids = [m.vert(V(x, y, z)) for y, z in (prof if nx > 0 else prof[::-1])]
        uv = [m._uv(K_CONCRETE, 0.5 + y, z) for y, z in (prof if nx > 0 else prof[::-1])]  # noqa: F405
        m.f.append((ids, uv))
    m.use(CUT)  # noqa: F405
    m.qn([V(-0.35, -0.172, 0.33), V(0.25, -0.172, 0.33), V(0.25, -0.115, 0.72), V(-0.35, -0.115, 0.72)], cut(C_STENCIL), (0, -1, 0.3), [(0, 0), (1, 0), (1, 1), (0, 1)])  # noqa: F405
    cols = [((0, 0, 0.41), (L, 0.6, 0.82))]
    return finish(m, name, mats, cols, coll)


def crowd_barrier(mats, coll):
    name = 'SM_Barrier_Crowd'
    m = KMesh(density=40)
    m.use(STREET)  # noqa: F405
    L, H = 2.3, 1.1
    m.tube([V(-L / 2, 0, 0.12), V(-L / 2, 0, H), V(L / 2, 0, H), V(L / 2, 0, 0.12)], 0.022, 4, S_GALV, caps=True)  # noqa: F405
    m.tube([V(-L / 2, 0, 0.2), V(L / 2, 0, 0.2)], 0.018, 4, S_GALV, caps=False)  # noqa: F405
    for x in np.linspace(-L / 2 + 0.12, L / 2 - 0.12, 12):
        m.box(V(x, 0, (0.2 + H) / 2), (0.016, 0.016, H - 0.2), S_GALV, seed=int(x * 100))  # noqa: F405
    for x in (-L / 2 + 0.1, L / 2 - 0.1):
        m.box(V(x, 0, 0.03), (0.05, 0.7, 0.04), S_GALV, seed=int(x * 10))  # noqa: F405
        m.tube([V(x, -0.32, 0.03), V(x, 0, 0.16), V(x, 0.32, 0.03)], 0.016, 4, S_GALV, caps=False)  # noqa: F405
    m.use(STREET)  # noqa: F405
    m.qn([V(-0.5, -0.03, 0.55), V(0.5, -0.03, 0.55), V(0.5, -0.03, 0.8), V(-0.5, -0.03, 0.8)], (S_BARRIER[0], S_BARRIER[1], S_BARRIER[2], S_BARRIER[1] + 16), (0, -1, 0))  # noqa: F405
    m.qn([V(-0.5, 0.03, 0.55), V(0.5, 0.03, 0.55), V(0.5, 0.03, 0.8), V(-0.5, 0.03, 0.8)], (S_BARRIER[0], S_BARRIER[1], S_BARRIER[2], S_BARRIER[1] + 16), (0, 1, 0))  # noqa: F405
    cols = [((0, 0, H / 2), (L, 0.08, H)), ((-L / 2 + 0.1, 0, 0.05), (0.06, 0.7, 0.1)), ((L / 2 - 0.1, 0, 0.05), (0.06, 0.7, 0.1))]
    return finish(m, name, mats, cols, coll)


def cone_into(m, x, y, h=0.7, lean=0.0):
    m.use(STREET)  # noqa: F405
    m.box(V(x, y, 0.02), (0.36, 0.36, 0.04), S_TYRE, seed=int(x * 10 + y))  # noqa: F405
    m.cyl(V(x, y, 0.04), V(x + lean, y, h), 0.15, 6, S_CONE, caps=False, r1=0.03)  # noqa: F405


def cone(mats, coll):
    m = KMesh(density=40)
    cone_into(m, 0, 0)
    return finish(m, 'SM_Cone', mats, [((0, 0, 0.35), (0.36, 0.36, 0.7))], coll)


def roadworks(mats, coll):
    """A trench dug and abandoned: plywood over the hole, barrier boards on trestles, sand, cones."""
    name = 'SM_RoadWorks'
    m = KMesh(density=32)
    m.use(KIT)  # noqa: F405
    L, Dw = 4.0, 2.0
    # the trench lip (broken asphalt kerb of rubble) and its black mouth half under plywood
    m.use(STREET)  # noqa: F405
    for x0, x1, y0, y1 in ((-1.6, 1.6, -0.75, -0.55), (-1.6, 1.6, 0.55, 0.75), (-1.6, -1.4, -0.55, 0.55), (1.4, 1.6, -0.55, 0.55)):
        m.box(V((x0 + x1) / 2, (y0 + y1) / 2, 0.05), (x1 - x0, y1 - y0, 0.1), S_RUBBLE, seed=int(x0 * 10 + y0 * 7))  # noqa: F405
    m.use(KIT)  # noqa: F405
    m.qn([V(-1.4, -0.55, 0.01), V(1.4, -0.55, 0.01), V(1.4, 0.55, 0.01), V(-1.4, 0.55, 0.01)], K_DARK, (0, 0, 1))  # noqa: F405
    m.use(STREET)  # noqa: F405
    m.box(V(-0.5, 0.05, 0.13), (1.6, 1.25, 0.03), S_PLY, rot=pk.rot_z(4), seed=3)  # noqa: F405
    # sand heap: a low lumpy mound
    def mound(u, v):
        x = -1.0 + 2.2 * u
        y = 0.9 + 0.7 * v
        r = math.hypot((x - 0.2) / 1.1, (y - 1.25) / 0.36)
        return V(x, y, max(0.0, 0.42 * (1 - r * r)) + 0.03 * math.sin(x * 7))
    m.grid(mound, 6, 3, S_RUBBLE)  # noqa: F405
    # two trestles with barrier boards along the front and one end
    for (cx, cy, rz, ln) in ((0.0, -0.95, 0, 3.4), (-1.85, 0.0, 90, 1.8)):
        R = pk.rot_z(rz)
        for s in (-1, 1):
            leg = R @ V(s * (ln / 2 - 0.1), 0, 0)
            base = V(cx, cy, 0) + leg
            m.tube([base + R @ V(0, -0.25, 0), base + V(0, 0, 0.95), base + R @ V(0, 0.25, 0)], 0.02, 4, S_GALV, caps=False)  # noqa: F405
        m.box(V(cx, cy, 0.95), (ln, 0.03, 0.22), {'-y': (S_BARRIER[0], S_BARRIER[1] + 16, S_BARRIER[2], S_BARRIER[3]), '+y': (S_BARRIER[0], S_BARRIER[1] + 16, S_BARRIER[2], S_BARRIER[3]), '+x': S_GALV, '-x': S_GALV, '+z': S_GALV, '-z': S_GALV}, rot=R, by_size=False, seed=5)  # noqa: F405
        m.box(V(cx, cy, 0.55), (ln * 0.5, 0.025, 0.22), {'-y': (S_BARRIER[0], S_BARRIER[1], S_BARRIER[2], S_BARRIER[1] + 16), '+y': (S_BARRIER[0], S_BARRIER[1], S_BARRIER[2], S_BARRIER[1] + 16), '+x': S_GALV, '-x': S_GALV, '+z': S_GALV, '-z': S_GALV}, rot=R, by_size=False, seed=6)  # noqa: F405
    for x, y, lean in ((1.75, -0.9, 0.0), (1.75, 0.8, 0.02), (-1.5, 1.4, 0.0)):
        cone_into(m, x, y, 0.7, lean)
    cols = [((0, 0, 0.55), (L - 0.2, Dw, 1.1)), ((-1.85, 0, 0.55), (0.3, 1.8, 1.1))]
    return finish(m, name, mats, cols, coll)


def scaffold(mats, coll):
    """One bay of tube-and-fitting scaffold, 2.6 x 1.3 m, three lifts, boards, netting over the top lift."""
    name = 'SM_Scaffold_Bay'
    m = KMesh(density=40)
    m.use(STREET)  # noqa: F405
    L, Dp, H = 2.6, 1.3, 6.2
    r = 0.024
    for x in (-L / 2, L / 2):
        for y in (-Dp / 2, Dp / 2):
            m.box(V(x, y, 0.01), (0.15, 0.15, 0.02), S_GALV, seed=int(x * 10 + y))  # noqa: F405
            m.cyl(V(x, y, 0.02), V(x, y, H), r, 5, S_GALV, caps=True)  # noqa: F405
    for z in (2.0, 4.0, 6.0):
        for y in (-Dp / 2, Dp / 2):
            m.cyl(V(-L / 2 - 0.15, y, z), V(L / 2 + 0.15, y, z), r, 4, S_GALV, caps=True)  # noqa: F405
        for x in (-L / 2, L / 2):
            m.cyl(V(x, -Dp / 2 - 0.15, z + 0.05), V(x, Dp / 2 + 0.15, z + 0.05), r, 4, S_GALV, caps=True)  # noqa: F405
    for z in (2.0, 4.0):
        m.box(V(0, 0, z + 0.1), (L, Dp - 0.1, 0.05), S_PLANK, seed=int(z))  # noqa: F405
        m.box(V(0, -Dp / 2 + 0.04, z + 0.25), (L, 0.03, 0.18), S_PLANK, seed=int(z) + 1)  # noqa: F405
        m.cyl(V(-L / 2, -Dp / 2 - 0.03, z + 1.0), V(L / 2, -Dp / 2 - 0.03, z + 1.0), r, 4, S_GALV, caps=True)  # noqa: F405
    m.cyl(V(-L / 2, -Dp / 2 - 0.04, 0.1), V(L / 2, -Dp / 2 - 0.04, 2.0), r, 4, S_GALV, caps=True)  # noqa: F405
    m.use(CUT)  # noqa: F405
    m.trect((0, -Dp / 2 - 0.07, 0), (1, 0, 0), (0, 0, 1), -L / 2, L / 2, 4.05, 6.2, cut(C_NET), 1.6, 1.6, n=(0, -1, 0))  # noqa: F405
    m.trect((0, -Dp / 2 - 0.07, 0), (1, 0, 0), (0, 0, 1), -L / 2, L / 2, 4.05, 6.2, cut(C_NET), 1.6, 1.6, n=(0, 1, 0))  # noqa: F405
    cols = [((x, y, H / 2), (0.08, 0.08, H)) for x in (-L / 2, L / 2) for y in (-Dp / 2, Dp / 2)]
    return finish(m, name, mats, cols, coll)


def hoarding(mats, coll):
    """A site hoarding panel, 2.4 x 2.4 m, painted Halcyon blue-grey, KEEP OUT, fly-posted; props behind."""
    name = 'SM_Hoarding'
    m = KMesh(density=26)
    m.use(STREET)  # noqa: F405
    L, H = 2.4, 2.4
    for i in range(2):
        a, b = -L / 2 + i * L / 2, -L / 2 + (i + 1) * L / 2
        m.qn([V(a, -0.02, 0.0), V(b, -0.02, 0.0), V(b, -0.02, H), V(a, -0.02, H)], (S_HOARD[0] + 32 * i, S_HOARD[1], S_HOARD[0] + 32 * (i + 1), S_HOARD[3]), (0, -1, 0))  # noqa: F405
        m.qn([V(a, 0.0, 0.0), V(b, 0.0, 0.0), V(b, 0.0, H), V(a, 0.0, H)], S_PLY, (0, 1, 0))  # noqa: F405
    m.box(V(0, -0.01, H + 0.03), (L, 0.06, 0.06), S_PLY, seed=1)  # noqa: F405
    for x in (-L / 2 + 0.1, L / 2 - 0.1):
        m.box(V(x, 0.05, H / 2), (0.08, 0.08, H), S_PLY, seed=int(x * 10))  # noqa: F405
        m.box(V(x, 0.6, 0.06), (0.1, 1.0, 0.12), S_PLY, seed=int(x * 10) + 1)  # noqa: F405
        m.tube([V(x, 0.08, 1.8), V(x, 0.95, 0.12)], 0.035, 4, S_PLY, caps=True)  # noqa: F405
    m.use(SIGNS)  # noqa: F405
    poster_quad(m, 0.55, 1.2, 0.45, 0.68, G_P_MISSING, y=-0.03, tilt=0.02)  # noqa: F405
    poster_quad(m, 0.05, 1.22, 0.45, 0.68, G_P_MISSING, y=-0.03, tilt=-0.03)  # noqa: F405
    cols = [((0, 0, H / 2), (L, 0.1, H)), ((-L / 2 + 0.1, 0.55, 0.3), (0.12, 1.0, 0.6)), ((L / 2 - 0.1, 0.55, 0.3), (0.12, 1.0, 0.6))]
    return finish(m, name, mats, cols, coll)


def hydrant(mats, coll):
    m = KMesh(density=80)
    m.use(STREET)  # noqa: F405
    m.cyl(V(0, 0, 0), V(0, 0, 0.08), 0.15, 8, S_HYDRANT, caps=True, phase=0.39)  # noqa: F405
    m.cyl(V(0, 0, 0.08), V(0, 0, 0.62), 0.1, 8, S_HYDRANT, caps=False)  # noqa: F405
    m.cyl(V(0, 0, 0.62), V(0, 0, 0.7), 0.13, 8, S_HYDRANT, caps=True, phase=0.39)  # noqa: F405
    m.cyl(V(0, 0, 0.7), V(0, 0, 0.82), 0.09, 6, S_HYDRANT, caps=False, r1=0.03)  # noqa: F405
    for d in (V(1, 0, 0), V(-1, 0, 0), V(0, -1, 0)):
        m.cyl(V(0, 0, 0.45) + d * 0.08, V(0, 0, 0.45) + d * 0.2, 0.045, 6, S_HYDRANT, caps=True)  # noqa: F405
    return finish(m, 'SM_Hydrant', mats, [((0, 0, 0.41), (0.3, 0.3, 0.82))], coll)


def trash_can(mats, coll):
    m = KMesh(density=60)
    m.use(STREET)  # noqa: F405
    m.cyl(V(0, 0, 0.0), V(0, 0, 0.86), 0.27, 8, S_BIN, caps=True, r1=0.3)  # noqa: F405
    m.cyl(V(0, 0, 0.86), V(0, 0, 0.92), 0.32, 8, S_BIN, caps=True)  # noqa: F405
    m.box(V(0.05, 0.02, 1.0), (0.34, 0.3, 0.2), S_BAG, rot=pk.rot_xyz(8, -6, 20), seed=1)  # noqa: F405
    m.box(V(-0.08, -0.05, 1.08), (0.18, 0.16, 0.12), S_BAG, rot=pk.rot_xyz(-10, 12, 50), seed=2)  # noqa: F405
    return finish(m, 'SM_TrashCan', mats, [((0, 0, 0.5), (0.62, 0.62, 1.0))], coll)


def bin_bags(mats, coll):
    m = KMesh(density=60)
    m.use(STREET)  # noqa: F405
    for i, (x, y, sx, sy, sz, rz) in enumerate(((0, 0, 0.55, 0.45, 0.42, 10), (0.5, 0.15, 0.48, 0.4, 0.36, -25), (0.15, 0.45, 0.5, 0.42, 0.34, 40), (0.3, 0.2, 0.42, 0.36, 0.3, 70))):
        z = sz / 2 + (0.3 if i == 3 else 0)
        m.box(V(x - 0.25, y - 0.2, z), (sx, sy, sz), S_BAG, rot=pk.rot_xyz(4 * i, -3 * i, rz), seed=i)  # noqa: F405
        m.cyl(V(x - 0.25, y - 0.2, z + sz / 2 - 0.02), V(x - 0.25, y - 0.2, z + sz / 2 + 0.1), 0.06, 4, S_BAG, caps=True, r1=0.02)  # noqa: F405
    return finish(m, 'SM_BinBags', mats, [((0.0, 0.0, 0.3), (1.1, 1.0, 0.6))], coll)


def newsbox(mats, coll):
    m = KMesh(density=60)
    m.use(STREET)  # noqa: F405
    m.box(V(0, 0, 0.75), (0.48, 0.42, 0.6), {'-y': S_NEWSBOX, '+y': S_GREEN, '+x': S_GREEN, '-x': S_GREEN, '+z': S_GREEN, '-z': S_GREEN}, by_size=False, seed=1)  # noqa: F405
    for x in (-0.2, 0.2):
        for y in (-0.16, 0.16):
            m.box(V(x, y, 0.23), (0.04, 0.04, 0.46), S_GALV, seed=int(x * 10 + y * 7))  # noqa: F405
    return finish(m, 'SM_Newsbox', mats, [((0, 0, 0.53), (0.5, 0.44, 1.06))], coll)


def tree(mats, coll):
    """A street tree that never came back after a winter: bare, its grate half sunk."""
    m = KMesh(density=40)
    m.use(KIT)  # noqa: F405
    m.qn([V(-0.55, -0.55, 0.005), V(0.55, -0.55, 0.005), V(0.55, 0.55, 0.005), V(-0.55, 0.55, 0.005)], K_GRILLE, (0, 0, 1))  # noqa: F405
    m.use(STREET)  # noqa: F405
    m.cyl(V(0, 0, 0), V(0.05, 0.02, 2.4), 0.14, 6, S_PLY, caps=False, r1=0.09)  # noqa: F405
    rng = np.random.default_rng(4)
    limbs = [((0.05, 0.02, 2.3), (0.9, 0.3, 3.9)), ((0.05, 0.02, 2.4), (-0.6, -0.5, 4.2)), ((0.04, 0.01, 2.1), (-0.3, 0.8, 3.6)), ((0.05, 0.02, 2.4), (0.2, -0.1, 4.6))]
    for a, b in limbs:
        a, b = V(*a), V(*b)
        mid = (a + b) / 2 + V(rng.random() * 0.2 - 0.1, rng.random() * 0.2 - 0.1, 0.1)
        m.tube([a, mid, b], 0.06, 4, S_PLY, caps=True)  # noqa: F405
        for k in range(3):
            t = 0.45 + 0.25 * k
            p = a.lerp(b, t)
            d = V(rng.random() - 0.5, rng.random() - 0.5, 0.6 + rng.random() * 0.4).normalized() * (0.4 + 0.3 * rng.random())
            m.tube([p, p + d], 0.022, 3, S_PLY, caps=True)  # noqa: F405
    # a tree guard round it, bent
    for k in range(4):
        x, y = 0.35 * math.cos(k * math.pi / 2 + 0.4), 0.35 * math.sin(k * math.pi / 2 + 0.4)
        m.box(V(x, y, 0.6), (0.025, 0.025, 1.2), S_GREEN, seed=k)  # noqa: F405
    m.tube([V(0.35 * math.cos(k * math.pi / 2 + 0.4), 0.35 * math.sin(k * math.pi / 2 + 0.4), 1.15) for k in range(5)], 0.015, 3, S_GREEN, caps=False)  # noqa: F405
    return finish(m, 'SM_Tree_Bare', mats, [((0, 0, 1.2), (0.3, 0.3, 2.4)), ((0, 0, 0.6), (0.75, 0.75, 1.2))], coll)


def street_sign(mats, coll):
    """MAIN on a green blade; the bracket for the cross street's blade, empty."""
    m = KMesh(density=60)
    m.use(STREET)  # noqa: F405
    m.cyl(V(0, 0, 0), V(0, 0, 3.0), 0.035, 6, S_GREEN, caps=True)  # noqa: F405
    m.box(V(0, 0, 2.88), (0.08, 0.08, 0.06), S_GALV, seed=1)  # noqa: F405
    m.box(V(0, 0.06, 2.7), (0.06, 0.12, 0.04), S_GALV, seed=2)  # noqa: F405
    m.use(SIGNS)  # noqa: F405
    for y, n in ((-0.012, (0, -1, 0)), (0.012, (0, 1, 0))):
        m.qn([V(-0.05, y, 2.8), V(-0.95, y, 2.8), V(-0.95, y, 2.98), V(-0.05, y, 2.98)], G_MAINST, n, [(1, 0), (0, 0), (0, 1), (1, 1)] if n[1] < 0 else [(0, 0), (1, 0), (1, 1), (0, 1)])  # noqa: F405
    return finish(m, 'SM_StreetSign_Main', mats, [((0, 0, 1.5), (0.08, 0.08, 3.0))], coll)


def decal(mats, coll, name, r, L, Wd):
    m = KMesh()
    m.use(CUT)  # noqa: F405
    m.qn([V(-L / 2, -Wd / 2, 0.012), V(L / 2, -Wd / 2, 0.012), V(L / 2, Wd / 2, 0.012), V(-L / 2, Wd / 2, 0.012)], cut(r), (0, 0, 1), [(0, 0), (1, 0), (1, 1), (0, 1)])  # noqa: F405
    return finish(m, name, mats, [], coll)


# ---------------------------------------------------------------------------

def materials(imgs):
    mats = {}
    for slot, (mn, img) in enumerate(zip(MAT_NAMES, imgs)):  # noqa: F405
        mt = pk.make_material(mn, img)
        if slot == CUT:  # noqa: F405
            # alpha clip (glTF alphaMode MASK): texture alpha through a "greater than 0.5"
            nt = mt.node_tree
            tex = [n for n in nt.nodes if n.type == 'TEX_IMAGE'][0]
            bsdf = nt.nodes.get('Principled BSDF')
            gt = nt.nodes.new('ShaderNodeMath')
            gt.operation = 'GREATER_THAN'
            gt.inputs[1].default_value = 0.5
            nt.links.new(tex.outputs['Alpha'], gt.inputs[0])
            nt.links.new(gt.outputs[0], bsdf.inputs['Alpha'])
            mt.use_backface_culling = False
        mats[slot] = mt
    return mats


BUILDERS = [
    lambda M, C: tenement_a(M, C),
    lambda M, C: tenement_b(M, C),
    lambda M, C: shopfront(M, C, 'SM_Shopfront_Pawn', G_PAWN, 'pawn'),  # noqa: F405
    lambda M, C: shopfront(M, C, 'SM_Shopfront_Laundry', G_LAUNDRY, 'laundry'),  # noqa: F405
    lambda M, C: shopfront(M, C, 'SM_Shopfront_Shuttered', G_DARKSIGN, 'shuttered'),  # noqa: F405
    lambda M, C: corner_store(M, C),
    lambda M, C: okoye_repair(M, C),
    lambda M, C: pavement(M, C),
    lambda M, C: pavement(M, C, 'SM_Pavement_4_Drain', drain=True),
    lambda M, C: kerb_corner(M, C),
    lambda M, C: road(M, C),
    lambda M, C: road(M, C, 'SM_Road_4_Manhole', lines=True, manhole=True),
    lambda M, C: road(M, C, 'SM_Road_Junction', lines=False, manhole=True, L=7.0, Wd=7.0),
    lambda M, C: street_lamp(M, C),
    lambda M, C: billboard(M, C),
    lambda M, C: bus_stop(M, C),
    lambda M, C: car(M, C, 'SM_Car_Sedan', S_PAINT_A),  # noqa: F405
    lambda M, C: car(M, C, 'SM_Car_Sedan_B', S_PAINT_B, sunk=True),  # noqa: F405
    lambda M, C: car_covered(M, C),
    lambda M, C: fence(M, C),
    lambda M, C: jersey(M, C),
    lambda M, C: crowd_barrier(M, C),
    lambda M, C: roadworks(M, C),
    lambda M, C: cone(M, C),
    lambda M, C: scaffold(M, C),
    lambda M, C: hoarding(M, C),
    lambda M, C: hydrant(M, C),
    lambda M, C: trash_can(M, C),
    lambda M, C: bin_bags(M, C),
    lambda M, C: newsbox(M, C),
    lambda M, C: tree(M, C),
    lambda M, C: street_sign(M, C),
    lambda M, C: decal(M, C, 'SM_Decal_Hopscotch', C_HOPSCOTCH, 1.15, 2.3),  # noqa: F405
    lambda M, C: decal(M, C, 'SM_Decal_Puddle_A', C_PUDDLE_A, 2.6, 1.3),  # noqa: F405
    lambda M, C: decal(M, C, 'SM_Decal_Puddle_B', C_PUDDLE_B, 2.2, 1.1),  # noqa: F405
]

# AO bake settings by piece: (distance, strength, lift)
AO = {'facade': (0.6, 0.8, 0.3), 'ground': (0.3, 0.5, 0.55), 'prop': (0.3, 0.75, 0.3), 'decal': None}


def kind(name):
    if name.startswith(('SM_Tenement', 'SM_Shopfront', 'SM_Corner', 'SM_Okoye')):
        return 'facade'
    if name.startswith(('SM_Pavement', 'SM_Road', 'SM_Kerb')):
        return 'ground'
    if name.startswith('SM_Decal'):
        return 'decal'
    return 'prop'


def export_glb(path, objs):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for o in bpy.context.view_layer.objects:
        o.select_set(o in objs)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
        export_texcoords=True, export_normals=True, export_vertex_color='ACTIVE', export_attributes=False,
        export_extras=False, export_skins=False, export_animations=False, export_image_format='AUTO',
        export_materials='EXPORT', export_morph=False, export_tangents=False,
    )


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    only = None
    for a in argv:
        if a.startswith('only='):
            only = set(a[5:].split(','))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    imgs = [ca.paint_kit(os.path.join(ROOT, 'art/textures/T_CityKit_D.png')),
            ca.paint_street(os.path.join(ROOT, 'art/textures/T_CityStreet_D.png')),
            ca.paint_signs(os.path.join(ROOT, 'art/textures/T_CitySigns_D.png')),
            ca.paint_cutout(os.path.join(ROOT, 'art/textures/T_CityCutout_D.png'))]
    mats = materials(imgs)
    coll = bpy.context.scene.collection
    built = [b(mats, coll) for b in BUILDERS]
    total = 0
    for ob, cols, emits, socks in built:
        if only and ob.name not in only:
            continue
        for c in cols:
            c.hide_render = True
        k = kind(ob.name)
        if AO[k]:
            dist, strength, lift = AO[k]
            pk.bake_ao(ob, occluders=tuple(emits), planes=((0.0, 1),), samples=24, distance=dist, strength=strength, lift=lift)
        else:
            pk.white_col(ob)
        for e in emits:
            pk.white_col(e)
    all_socks = [s for _, _, _, ss in built for s in ss]
    base = {s: s.name.split('.')[0] for s in all_socks}
    for ob, cols, emits, socks in built:
        if only and ob.name not in only:
            continue
        for i, s in enumerate(all_socks):
            s.name = f'parked_{i}'
        for s in socks:
            s.name = base[s]
        for c in cols:
            c.hide_render = False
        objs = [ob, *emits, *cols, *socks]
        tris = sum(len(p.vertices) - 2 for o in [ob, *emits] for p in o.data.polygons)
        total += tris
        print(f'{ob.name}: {tris} tris, {len(cols)} UCX, {len(emits)} emit, sockets {[s.name for s in socks]}')
        export_glb(os.path.join(ROOT, f'public/assets/models/city/{ob.name}.glb'), objs)
        pk.export_fbx(os.path.join(ROOT, f'art/export/unreal/props/city/{ob.name}.fbx'), objs, ob.name, empties=bool(socks))
    for s in all_socks:
        s.name = f'{base[s]}_{s.parent.name}'
    print(f'total {total} tris')
    for img, tn in zip(imgs, TEX_NAMES):  # noqa: F405
        img.filepath = f'//../textures/{tn}.png'
    os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art/source/SM_CityKit.blend'), relative_remap=True)


if __name__ == '__main__':
    main()
