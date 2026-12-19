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
  M_CityWreck  T_CityWreck_D   (256)  the burned-out bus
  M_CityShop   T_CityShop_D    (256)  Okoye's shopfront: the painted shop behind the display, the
                                      aisle through the door, the sets and radios in the window,
                                      the door's timber, kick plate and brass
  M_CityFronts T_CityFronts_D  (1024 x 512) the named businesses and the later tenements: each
                                      shop's fascia, window, door and sign faces, their walls and
                                      trims (city_fronts.py the table, cityfronts_paint.py the paint)

Pieces (SM_<Name>; metres, Z up, the front faces -Y):
  facades   SM_Tenement_A (8 m: raised ground floor, a five-step stoop, fire escape),
            SM_Tenement_B (6 m: rendered, a side door), SM_Shopfront_Pawn, SM_Shopfront_Laundry,
            SM_Shopfront_Shuttered (8 m), SM_CornerStore (8 m, shuttered: the stoop Leah and
            Peter shared a soda on, a ghost sign on its side return), SM_OkoyeRepair (6 m: a
            display window 0.85 m deep of sets and radios in front of the painted shop, a timber
            door with a glass panel and the OPEN card, the lightbox sign with its dead second R
            as emit_sign, the TV . RADIO blade sign; SOCKET_Door, SOCKET_Sign).
            The named businesses (Phase 8: every street its own place, no shop twice), one
            SM_Shopfront_<Name> each from city_fronts.SHOPS (8 or 6 m; the Pawn's frame and
            collision): Pharmacy, Liquor, Checks, Halcyon (the fitting centre, the one clean
            front), Bakery, Takeaway, Phone, Barber, Church, Cleaners, Bar, Hardware, Video,
            Butcher, Market (Harlow's covered market), Greengrocer, Noodle (2.2's), Electronics
            (burned), Travel, Shoes, Shuttered_B (a nameless dead front for the fog ends).
            The later tenements from city_fronts.TENEMENTS: SM_Tenement_C (8 m painted brick),
            _D (6 m, two storeys of stucco), _E (8 m yellow brick, two bays), _F (6 m, six
            storeys, a fire escape), _B2 (SM_Tenement_B in blue render).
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
            SM_TrashCan, SM_BinBags, SM_Newsbox, SM_Tree_Bare, SM_StreetSign_Main,
            SM_DoorGlass_Street (the glazed light in Leah's street door: emit_glass, SOCKET_Glass)
  chase     (2.7, the route of 1.3 with its barriers shifted; sets.json chase_route)
            SM_OkoyeRepair_Open (the door standing open, emit_doorway, SOCKET_Threshold),
            SM_Scaffold_Collapsed (across Harlow: the crawl, 1.2 x 1.25 m; SOCKET_CrawlIn/Out),
            SM_Fence_Torn (the lot's fence cut and peeled: the squeeze, 0.75 x 1.9 m),
            SM_Barrier_Police (2.6 m panel, emit_beacon, SOCKET_Beacon), SM_LotWall (10 m, broken
            to 1.0-1.2 m, the vault notch 0.85 m; SOCKET_Vault), SM_Floodlight (wall bracket,
            emit_lamp, SOCKET_Light)
  decals    SM_Decal_Hopscotch, SM_Decal_Puddle_A, SM_Decal_Puddle_B (flat, 1.2 cm proud)

Every solid piece carries UCX_<name>_NN boxes that hug what is seen; baked AO in the Col
vertex colour. Writes (paths from the repository root):
  art/textures/T_City{Kit,Street,Signs,Cutout,Wreck,Shop,Fronts}_D.png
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
import city_fronts as cf  # noqa: E402
import cityfronts_paint as cfp  # noqa: E402

ROOT = ca.ROOT
# T_CityFronts_D (M_CityFronts): the businesses and the later tenements' walls (art/props/city_fronts.py,
# painted by cityfronts_paint.py), 1024 x 512
FRONTS = 6
MAT_NAMES.append('M_CityFronts')  # noqa: F405
TEX_NAMES.append('T_CityFronts_D')  # noqa: F405
SLOT = {KIT: 'kit', STREET: 'street', SIGNS: 'signs', CUT: 'cut', WRECK: 'wreck', SHOP: 'shop', FRONTS: 'fronts'}  # noqa: F405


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
STOOP_A_TREAD, STOOP_A_LANDING = 0.25, 0.2
STOOP_A_DEPTH = 5 * STOOP_A_TREAD + STOOP_A_LANDING  # 1.45 m: SM_Tenement_A's stoop out from the building line
# a shopfront's door threshold (centre, size; the door recess x 1.4..2.8, 0.9 deep): top 2 cm over the footway
SHOP_SILL = ((2.1, 0.45, -0.065), (1.4, 0.9, 0.17))
BACKING_Y = 0.95  # the dark backing behind each facade (deeper than its deepest recess, the shop doors at 0.9)


class Facade:
    """
    One building's street face, built on a plane y = 0 (front faces -Y). Openings are
    recessed; the wall between them is merged into vertical runs of tiled quads.
    """

    def __init__(self, m, W, top, wall=None, wall_t=BRICK_T, slot=None):
        self.m = m
        self.W = W
        self.top = top
        self.wall = wall or K_BRICK  # noqa: F405
        self.wall_t = wall_t
        self.slot = KIT if slot is None else slot  # noqa: F405  (the atlas the wall is on: T_CityFronts_D's walls for the later fronts)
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
        return self.wall, self.wall_t, self.slot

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
        # (and a dark floor under it, 5 cm under the pavement's top, from 10 cm in front of the
        # building line back to the backing: the crack where the wall foot meets the footway,
        # worst at the basement lights' corners, looked steeply down past the face's foot onto
        # nothing, the sky's grey; the backing itself starts a little under the pavement)
        m.use(KIT)  # noqa: F405
        m.qn([V(-W / 2, BACKING_Y, -0.2), V(W / 2, BACKING_Y, -0.2), V(W / 2, BACKING_Y, self.top), V(-W / 2, BACKING_Y, self.top)], K_DARK, (0, -1, 0))  # noqa: F405
        m.qn([V(-W / 2, -0.1, -0.05), V(W / 2, -0.1, -0.05), V(W / 2, BACKING_Y, -0.05), V(-W / 2, BACKING_Y, -0.05)], K_DARK, (0, 0, 1))  # noqa: F405

    def _emit(self, a, b, run):
        c, d, (r, t, s) = run
        self.m.use(s)
        self.m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), a, b, c, d, r, t, t, n=(0, -1, 0), cell=2.0)


BLOWN_Y = -0.012  # the patches' plane, a poster's distance proud of the render (never z-fights)
BLOWN_RIM = 0.035  # the broken edge of the render round a patch (m)


def blown_render(f, seed, n):
    """
    Render blown down to the brick: `n` hand-shaped patches scattered over a rendered facade's
    wall (seeded per building, kept clear of every opening, its sill and lintel, the plinth
    band and each other), each a brick fan (K_BRICK, mapped at the brick's own scale from a
    random spot of the tile) inside a thin rim of the render's broken edge (K_SILL, paler).
    Geometry, not texture: the render tile repeats every 1.6 m, and stains painted into it
    lined up on an exact grid (ART r4 #6). Returns the number placed. Unreal: the same quads
    in the static mesh (or DBuffer decals on M_CityKit).
    """
    import random
    m, rng = f.m, random.Random(seed)
    placed = []
    for _ in range(600):
        if len(placed) >= n:
            break
        rx = 0.16 + rng.random() * 0.36
        rz = 0.1 + rng.random() * 0.24
        cx = rng.uniform(-f.W / 2 + rx + 0.3, f.W / 2 - rx - 0.3)
        cz = rng.uniform(0.75 + rz, f.top - 1.1 - rz)
        if f.wall_at(cz)[0] != f.wall or f.wall_at(cz - rz)[0] != f.wall:
            continue
        if any(h[0] - 0.25 - rx < cx < h[1] + 0.25 + rx and h[2] - 0.2 - rz < cz < h[3] + 0.35 + rz for h in f.holes):
            continue
        if any(abs(cx - px) < rx + qx + 0.5 and abs(cz - pz) < rz + qz + 0.5 for px, pz, qx, qz in placed):
            continue
        placed.append((cx, cz, rx, rz))
    m.use(KIT)  # noqa: F405
    for cx, cz, rx, rz in placed:
        # two layered fans, 10 tris a patch: Tenement_B stands 25 times down Main Street, ~11 in
        # one view (the 1.1b budget sweep); the brick sits 4 mm proud of the rim, no z-fight
        k = 5
        ph = rng.random() * math.tau
        outer, inner = [], []
        for i in range(k):
            a = ph + math.tau * i / k + (rng.random() - 0.5) * 0.5
            r = 0.72 + 0.28 * rng.random()
            ox, oz = math.cos(a) * rx * r, math.sin(a) * rz * r
            d = math.hypot(ox, oz)
            s = max(0.25, 1 - BLOWN_RIM / max(d, 1e-3))
            outer.append((cx + ox, cz + oz))
            inner.append((cx + ox * s, cz + oz * s))
        du, dv = rng.uniform(-0.25, 0.25), rng.uniform(-0.25, 0.25)
        buv = lambda x, z: (0.5 + du + (x - cx) / BRICK_T, 0.5 + dv + (z - cz) / BRICK_T)  # noqa: E731
        ruv = lambda x, z: (0.5 + (x - cx) / (2 * rx), 0.5 + (z - cz) / (2 * rz))  # noqa: E731
        yb = BLOWN_Y - 0.004
        for i in range(k):
            oa, ob = outer[i], outer[(i + 1) % k]
            m.qn([V(cx, BLOWN_Y, cz), V(oa[0], BLOWN_Y, oa[1]), V(ob[0], BLOWN_Y, ob[1])], K_SILL, (0, -1, 0), [ruv(cx, cz), ruv(*oa), ruv(*ob)])  # noqa: F405
            a, b = inner[i], inner[(i + 1) % k]
            m.qn([V(cx, yb, cz), V(a[0], yb, a[1]), V(b[0], yb, b[1])], K_BRICK, (0, -1, 0), [buv(cx, cz), buv(*a), buv(*b)])  # noqa: F405
    return len(placed)


def recess(m, x0, x1, z0, z1, depth, back, reveal=None, back_slot=KIT, reveal_slot=KIT, div=(1, 1)):  # noqa: F405
    """
    An opening: its back (glass, door, shutter) at y = depth, four reveals from the face. `div`
    cuts the back into nu x nv cells (a door seen from a stoop at arm's length: one big quad
    swims under the affine mapping into diagonal smears; small cells keep its panels straight).
    """
    reveal = reveal or K_REVEAL  # noqa: F405
    m.use(back_slot)
    nu, nv = div
    for i in range(nu):
        for j in range(nv):
            u0, u1, v0, v1 = i / nu, (i + 1) / nu, j / nv, (j + 1) / nv
            xa, xb = x0 + (x1 - x0) * u0, x0 + (x1 - x0) * u1
            za, zb = z0 + (z1 - z0) * v0, z0 + (z1 - z0) * v1
            m.qn([V(xa, depth, za), V(xb, depth, za), V(xb, depth, zb), V(xa, depth, zb)], back, (0, -1, 0), [(u0, v0), (u1, v0), (u1, v1), (u0, v1)])
    m.use(reveal_slot)
    h = z1 - z0
    sub = m.sub(reveal, depth, h)
    for j in range(nv):  # the side reveals in as many rows as the back (seen edge-on from close by)
        v0, v1 = j / nv, (j + 1) / nv
        za, zb = z0 + h * v0, z0 + h * v1
        m.qn([V(x0, 0, za), V(x0, depth, za), V(x0, depth, zb), V(x0, 0, zb)], sub, (1, 0, 0), [(0, v0), (1, v0), (1, v1), (0, v1)])
        m.qn([V(x1, depth, za), V(x1, 0, za), V(x1, 0, zb), V(x1, depth, zb)], sub, (-1, 0, 0), [(0, v0), (1, v0), (1, v1), (0, v1)])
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


def side_walls(m, W, D, top, which=('+x', '-x'), r=None, t=BRICK_T, slot=None):
    m.use(KIT if slot is None else slot)  # noqa: F405
    r = r or K_BRICK  # noqa: F405
    if '+x' in which:
        m.trect((W / 2, 0, 0), (0, 1, 0), (0, 0, 1), 0, D, 0, top, r, t, t, n=(1, 0, 0), cell=2.5)
    if '-x' in which:
        m.trect((-W / 2, 0, 0), (0, 1, 0), (0, 0, 1), 0, D, 0, top, r, t, t, n=(-1, 0, 0), cell=2.5)


def fire_escape(m, x0, x1, levels, ladder_x):
    m.use(KIT)  # noqa: F405
    d = 1.0
    for k, z in enumerate(levels):
        m.box(V((x0 + x1) / 2, -d / 2, z - 0.03), (x1 - x0, d, 0.06), K_FIREGRATE, skip=('+y',), seed=k)  # its back is in the wall  # noqa: F405
        # rail: top rail round three sides, balusters, a mid rail
        for zz in (z + 0.95, z + 0.5):
            m.tube([V(x0, -0.05, zz), V(x0, -d, zz), V(x1, -d, zz), V(x1, -0.05, zz)], 0.018, 3, K_IRON, caps=False)  # noqa: F405
        # balusters: open-ended square bars (their 2.5 cm ends are never a pixel at 320x240)
        for xx in np.linspace(x0, x1, 4):
            m.box(V(xx, -d, z + 0.48), (0.025, 0.025, 0.96), K_IRON, skip=('+z', '-z'), seed=int(xx * 10) + k)  # noqa: F405
        for yy in (-0.5,):
            m.box(V(x0, yy, z + 0.48), (0.025, 0.025, 0.96), K_IRON, skip=('+z', '-z'), seed=k)  # noqa: F405
            m.box(V(x1, yy, z + 0.48), (0.025, 0.025, 0.96), K_IRON, skip=('+z', '-z'), seed=k + 1)  # noqa: F405
        # brackets under the platform back into the wall
        for xx in (x0 + 0.2, x1 - 0.2):
            p0, p1 = V(xx, -d + 0.1, z - 0.04), V(xx, -0.02, z - 0.75)
            m.tube([p0, p1], 0.02, 3, K_IRON, caps=False)  # noqa: F405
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
                m.tube([V(sx0, yy, z + 0.9), V(sx1, yy, z2 + 0.9)], 0.016, 3, K_IRON, caps=False)  # noqa: F405
    # drop ladder from the lowest platform, stopped high above the pavement
    z = levels[0]
    for xx in (ladder_x - 0.2, ladder_x + 0.2):
        m.box(V(xx, -d + 0.08, z - 0.75), (0.03, 0.03, 1.5), K_IRON, skip=('+z', '-z'), seed=int(xx * 10))  # noqa: F405
    for zz in np.arange(z - 1.45, z, 0.36):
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


def stoop_railings(m, cols):
    """
    SM_Tenement_A's stoop railings, both sides: the handrail down the rake from the landing to a
    newel at the bottom step, a mid rail under it, square balusters every ~0.3 m standing on the
    treads, and a UCX box per side that hugs the railing from the newel to the wall (FEEL r7 #2:
    the rails were a handrail and a newel with no collider, so Leah could walk off the side of
    her own landing, a 0.9 m drop, as 1.1b opened). Closed sides, so the stoop leads only down
    its steps; a railing she can see stops her, never an invisible wall.
    """
    m.use(KIT)  # noqa: F405
    ry = -STOOP_A_DEPTH + 0.05
    rake_top = -0.42

    def tread_h(y):
        # the top of the step under depth y (y < 0 out from the building line)
        i = int(math.floor((y + STOOP_A_DEPTH) / STOOP_A_TREAD))
        return 0.18 * (min(4, max(0, i)) + 1)

    for s in (-1, 1):
        x = s * 0.88
        m.tube([V(x, ry, 0.0), V(x, ry, 0.95), V(x, rake_top, 1.82), V(x, -0.02, 1.82)], 0.022, 4, K_IRON, caps=False)  # noqa: F405
        m.box(V(x, ry, 0.47), (0.04, 0.04, 0.94), K_IRON, skip=('-z',), seed=s)  # noqa: F405
        # the mid rail, 0.45 under the handrail
        m.tube([V(x, ry + 0.02, 0.5), V(x, rake_top, 1.37), V(x, -0.02, 1.37)], 0.013, 3, K_IRON, caps=False)  # noqa: F405
        # balusters: under the rake on the treads, then under the landing's level run
        for k, t in enumerate(np.linspace(0.2, 0.8, 3)):
            yy = ry + (rake_top - ry) * t
            top = 0.95 + (1.82 - 0.95) * t
            base = tread_h(yy)
            m.box(V(x, yy, (base + top) / 2), (0.022, 0.022, top - base), K_IRON, skip=('+z', '-z'), seed=k + 3 * s)  # noqa: F405
        for k, yy in enumerate((-0.21,)):
            m.box(V(x, yy, (0.9 + 1.82) / 2), (0.022, 0.022, 0.92), K_IRON, skip=('+z', '-z'), seed=k + 9 + 3 * s)  # noqa: F405
        cols.append(((x, (ry - 0.02) / 2, 0.93), (0.07, -0.02 - ry, 1.86)))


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
    recess(m, -0.6, 0.6, FL, FL + 2.5, 0.35, K_DOOR, div=(3, 6))  # noqa: F405
    m.use(KIT)  # noqa: F405
    m.box(V(0, -0.03, FL + 2.62), (1.5, 0.12, 0.24), K_SILL, seed=1)  # noqa: F405
    # five risers of 0.18 on 0.25 treads, a 0.45 top step before the 0.35 door reveal:
    # 1.45 m out from the building line, so a 3 m footway keeps a 1.55 m lane past it
    stoop(m, 0, 1.9, 5, 0.18, STOOP_A_TREAD, STOOP_A_LANDING, cols, name)
    stoop_railings(m, cols)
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


def tenement_b(mats, coll, name='SM_Tenement_B', wall=None, posters=None, seed=61):
    """A narrower rendered house: three storeys, the door to one side up two steps (`wall`: another render, SM_Tenement_B2)."""
    m = KMesh()
    W, D, ST = 6.0, 9.0, 3.0
    top = 0.3 + 4 * ST - 0.2
    wall = wall or (K_RENDER, RENDER_T, KIT)  # noqa: F405
    f = Facade(m, W, top, wall[0], wall[1], slot=wall[2])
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
    blown_render(f, seed, 4)
    cornice(m, W, top - 0.5, depth=0.3, h=0.28)
    coping(m, W, top)
    downpipe(m, -W / 2 + 0.12, top)
    ac_unit(m, -1.6, 0.3 + 2 * ST + 0.55)
    pa, pb = posters or (G_P_STAY, G_P_UNITY)  # noqa: F405
    poster_quad(m, 0.1, 1.4, 0.45, 0.68, pa, tilt=-0.02)
    poster_quad(m, 0.62, 1.32, 0.45, 0.68, pb, tilt=0.04)
    side_walls(m, W, D, top, r=wall[0], t=wall[1], slot=wall[2])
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
        # the door's threshold: a worn stone step across the recess floor, 2 cm proud of the
        # footway, back to the locked door (FEEL p4r2 #1: the recess had no floor and she fell
        # through it). Its UCX is the floor she stands on in the doorway (SHOP_SILL below).
        m.use(KIT)  # noqa: F405
        m.box(V(*SHOP_SILL[0]), SHOP_SILL[1], {'-y': K_STOOP, '+z': K_STOOP, '+x': K_CONCRETE, '-x': K_CONCRETE, '+y': K_CONCRETE, '-z': K_CONCRETE}, skip=('+y', '-z', '+x', '-x'), seed=11)  # noqa: F405
        poster_quad(m, -3.0, 1.7, 0.42, 0.63, G_NOTICE, y=-0.012)  # noqa: F405
    shop_upper(f, m, W, G, 2, [K_WIN_A, K_WIN_C, K_WIN_B, K_WIN_A, K_WIN_D, K_WIN_A] if variant != 'laundry' else [K_WIN_B, K_WIN_A, K_WIN_A, K_WIN_E, K_WIN_C, K_WIN_A], (-2.6, 0.0, 2.6))  # noqa: F405
    f.build()
    cornice(m, W, top - 0.55)
    coping(m, W, top)
    downpipe(m, -W / 2 + 0.12, top)
    if variant == 'laundry':
        ac_unit(m, 0.0, G + 3.0 + 0.6)
    side_walls(m, W, D, top, r=wall, t=wt)
    if variant == 'shuttered':
        # the shutter is on the building line: one mass
        cols.append(((0, D / 2, top / 2), (W, D, top)))
    else:
        # the mass steps back where the front does (ENG r2 #11: a box on the building line
        # stood proud of the glass and the door): the stall riser and the trims are on the
        # line, the glass 0.12 back above the riser, the door 0.9 back
        hd, dy = 2.45, 0.9  # door head, door reveal
        cols += shop_cols(W, D, top, hd, dy, [(-W / 2, -3.6, 0.0), (1.0, 1.4, 0.0), (2.8, W / 2, 0.0)],
                          [(-3.6, 1.0, 0.6, 0.12)])
        cols.append(SHOP_SILL)  # the doorway's floor: the door itself is the mass from dy
    for s in (-1, 1):
        cols.append(((s * 3.8, -0.08, G / 2), (0.48, 0.16, G)))
    return finish(m, name, mats, cols, coll)


def shop_cols(W, D, top, hd, dy, flush, glazed):
    """
    UCX boxes for a shopfront whose ground floor is recessed in places (y = depth back from the
    building line; boxes as (centre, size) in the piece's frame): the upper mass on the line
    from the door head up; behind the ground floor, the mass from the door's depth `dy`; in
    front of it, `flush` runs (x0, x1, y) on the line, `glazed` runs (x0, x1, riser top, glass
    depth): a riser on the line, the glass set back above it; what is left (the door) open to `dy`.
    """
    cols = [((0, D / 2, (hd + top) / 2), (W, D, top - hd)), ((0, (dy + D) / 2, hd / 2), (W, D - dy, hd))]
    for x0, x1, y in flush:
        cols.append((((x0 + x1) / 2, (y + dy) / 2, hd / 2), (x1 - x0, dy - y, hd)))
    for x0, x1, rz, gy in glazed:
        cols.append((((x0 + x1) / 2, dy / 2, rz / 2), (x1 - x0, dy, rz)))
        cols.append((((x0 + x1) / 2, (gy + dy) / 2, (rz + hd) / 2), (x1 - x0, dy - gy, hd - rz)))
    return cols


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


# ---------------------------------------------------------------------------
# the businesses and the later tenements (art/props/city_fronts.py; T_CityFronts_D)
# ---------------------------------------------------------------------------

def FR(name):
    """A T_CityFronts_D region (city_fronts.REG) in the kit's 256-unit atlas space."""
    return cf.kit_region(cf.REG[name])


def FR_split(name, i, n, axis=0):
    """Part i of n of a region, cut along x (axis 0) or y."""
    x0, y0, x1, y1 = cf.REG[name]
    if axis == 0:
        a = x0 + (x1 - x0) * i // n
        b = x0 + (x1 - x0) * (i + 1) // n
        return cf.kit_region((a, y0, b, y1))
    a = y0 + (y1 - y0) * i // n
    b = y0 + (y1 - y0) * (i + 1) // n
    return cf.kit_region((x0, a, x1, b))


WIN = {'A': K_WIN_A, 'B': K_WIN_B, 'C': K_WIN_C, 'D': K_WIN_D, 'E': K_WIN_E}  # noqa: F405


def wall_of(key):
    """(region, tile metres, slot) of a wall by name."""
    if key == 'brick':
        return K_BRICK, BRICK_T, KIT  # noqa: F405
    if key == 'brick2':
        return K_BRICK2, BRICK2_T, KIT  # noqa: F405
    if key == 'render':
        return K_RENDER, RENDER_T, KIT  # noqa: F405
    return FR(f'tile_{key}' if not key.startswith('tile_') else key), 1.6, FRONTS


def trim_of(key):
    return FR(f'trim_{key}'), 1.6, FRONTS


def door_span(layout, a, b):
    if layout == 'left':
        return a + 0.8, a + 2.2
    if layout == 'centre':
        return -0.7, 0.7
    return b - 2.2, b - 0.8


def spans_minus(a, b, cuts):
    """[a, b] minus the (x0, x1) cuts, as sorted spans."""
    out, x = [], a
    for c0, c1 in sorted(cuts):
        if c0 > x + 1e-6:
            out.append((x, c0))
        x = max(x, c1)
    if b > x + 1e-6:
        out.append((x, b))
    return out


def front_top(m, W, top, style, wall, cols_x, plaque=None):
    """The top of a front: a cornice, a bracketed cornice, a plain band and coping, or a pediment with its date stone."""
    if style in ('cornice', 'bracket', 'pediment'):
        cornice(m, W, top - 0.55)
    else:
        m.use(KIT)  # noqa: F405
        m.qn([V(-W / 2, -0.012, top - 0.75), V(W / 2, -0.012, top - 0.75), V(W / 2, -0.012, top - 0.55), V(-W / 2, -0.012, top - 0.55)], m.sub(K_SILL, W, 0.2), (0, -1, 0))  # noqa: F405
    if style == 'bracket':
        m.use(KIT)  # noqa: F405
        for x in [-W / 2 + 0.25, *[(c + d) / 2 for c, d in zip(cols_x, cols_x[1:])], W / 2 - 0.25]:
            m.box(V(x, -0.12, top - 0.75), (0.14, 0.24, 0.42), K_CORNICE, skip=('+y', '-z'), seed=int(x * 10) + 3)  # noqa: F405
    coping(m, W, top)
    if style == 'pediment':
        pw, ph = W * 0.42, 0.9
        r, t, slot = wall
        m.use(slot)
        m.box(V(0, 0.15, top + ph / 2), (pw, 0.3, ph), r, skip=('+y', '-z'), by_size=True, seed=7)
        m.use(KIT)  # noqa: F405
        m.box(V(0, 0.12, top + ph + 0.04), (pw + 0.06, 0.36, 0.08), K_TARROOF, skip=('+y',), seed=8)  # noqa: F405
        if plaque:
            m.use(FRONTS)
            m.qn([V(-0.45, -0.012, top + 0.22), V(0.45, -0.012, top + 0.22), V(0.45, -0.012, top + 0.67), V(-0.45, -0.012, top + 0.67)], FR(plaque), (0, -1, 0), [(0, 0), (1, 0), (1, 1), (0, 1)])


def blade(m, x, z, region, trim, out=1.0, w=0.76, h=0.76):
    """A sign on an iron bracket out over the footway, its face on both sides (each reads right)."""
    m.use(KIT)  # noqa: F405
    m.tube([V(x, -0.02, z + h / 2 + 0.12), V(x, -out - 0.05, z + h / 2 + 0.12)], 0.022, 4, K_IRON, caps=True)  # noqa: F405
    m.tube([V(x, -0.02, z - h / 2), V(x, -out * 0.6, z + h / 2 + 0.12)], 0.016, 4, K_IRON, caps=False)  # noqa: F405
    r, _, slot = trim
    m.use(slot)
    m.box(V(x, -out / 2 - 0.12, z), (0.05, w, h), r, skip=('+x', '-x'), seed=int(x * 10))
    m.use(FRONTS)
    y0, y1 = -out / 2 - 0.12 - w / 2, -out / 2 - 0.12 + w / 2
    for xx, n in ((x - 0.026, (-1, 0, 0)), (x + 0.026, (1, 0, 0))):
        uv = [(0, 0), (1, 0), (1, 1), (0, 1)] if n[0] > 0 else [(1, 0), (0, 0), (0, 1), (1, 1)]
        m.qn([V(xx, y1, z - h / 2), V(xx, y0, z - h / 2), V(xx, y0, z + h / 2), V(xx, y1, z + h / 2)], region, n, uv)


def awning(m, x0, x1, z, region_key, depth=1.25, drop=0.5, val=0.26):
    """A shop's striped awning out over the footway from z on the wall: the slope, its underside, the valance, the ends."""
    x_a, y_a, x_b, y_b = cf.REG[region_key]
    hgt = y_b - y_a
    top_r = cf.kit_region((x_a, y_a + hgt // 4, x_b, y_b))
    val_r = cf.kit_region((x_a, y_a, x_b, y_a + hgt // 4))
    m.use(FRONTS)
    a0, a1 = V(x0, -0.02, z), V(x1, -0.02, z)
    b0, b1 = V(x0, -depth, z - drop), V(x1, -depth, z - drop)
    m.qn([b0, b1, a1, a0], top_r, (0, -0.37, 0.93), [(0, 0), (1, 0), (1, 1), (0, 1)])
    m.qn([a0, a1, b1, b0], top_r, (0, 0.37, -0.93), [(0, 1), (1, 1), (1, 0), (0, 0)])
    c0, c1 = b0 + V(0, 0, -val), b1 + V(0, 0, -val)
    m.qn([c0, c1, b1, b0], val_r, (0, -1, 0), [(0, 0), (1, 0), (1, 1), (0, 1)])
    m.qn([b0, b1, c1, c0], val_r, (0, 1, 0), [(0, 1), (1, 1), (1, 0), (0, 0)])
    for x, n in ((x0, (-1, 0, 0)), (x1, (1, 0, 0))):
        m.qn([V(x, -0.02, z), V(x, -depth, z - drop), V(x, -depth, z - drop - val)], top_r, n, [(1, 1), (0, 0), (0, 0)])
        m.qn([V(x, -depth, z - drop - val), V(x, -depth, z - drop), V(x, -0.02, z)], top_r, (-n[0], 0, 0), [(0, 0), (0, 0), (1, 1)])


def business(mats, coll, key):
    """
    A business of city_fronts.SHOPS: an 8 or 6 m front under one to three storeys; pilasters, the
    fascia (a board, or a deep lightbox) with the shop's name, the ground floor laid out by its
    `layout`, its sign furniture, the upper windows of the kit, the top. Same frame and
    collision rules as SM_Shopfront_Pawn (the door recess 0.9 deep with its threshold step).
    """
    S = cf.SHOPS[key]
    name = S['piece']
    m = KMesh()
    W, D, G, n = float(S['W']), 9.0, S.get('G', 3.9), S['floors']
    top = cf.shop_top(S)
    wall = wall_of(S['wall'])
    trim = trim_of(S['trim'])
    face = wall_of(S['tiles']) if S.get('tiles') else (wall_of('clad') if S.get('clad') else trim)
    lay = S['layout']
    f = Facade(m, W, top, wall[0], wall[1], slot=wall[2])
    cols = []
    a, b = -W / 2 + 0.4, W / 2 - 0.4
    f.hole(a, b, 0.0, G)
    # pilasters, a concrete foot under each
    for s in (-1, 1):
        m.use(face[2])
        m.box(V(s * (W / 2 - 0.2), -0.06, G / 2), (0.4, 0.12, G), face[0], skip=('+y', '-z', '+z'), seed=s)
        m.use(KIT)  # noqa: F405
        m.box(V(s * (W / 2 - 0.2), -0.08, 0.2), (0.48, 0.16, 0.4), K_CONCRETE, skip=('+y', '-z'), seed=s + 3)  # noqa: F405
        cols.append(((s * (W / 2 - 0.2), -0.08, G / 2), (0.48, 0.16, G)))
    # the fascia: a board (or a deep lightbox), the name on its face
    fz0, fz1 = G - 1.0, G - 0.25
    deep = 0.34 if S.get('fascia') == 'lightbox' else 0.22
    m.use(trim[2])
    m.box(V(0, -deep / 2, (fz0 + fz1) / 2), (W - 0.8, deep, fz1 - fz0), trim[0], skip=('+y',), seed=2)
    m.use(FRONTS)
    fx = W / 2 - 0.62
    m.qn([V(-fx, -deep - 0.01, fz0 + 0.03), V(fx, -deep - 0.01, fz0 + 0.03), V(fx, -deep - 0.01, fz1 - 0.03), V(-fx, -deep - 0.01, fz1 - 0.03)], FR(f'{key}_fascia'), (0, -1, 0), [(0, 0), (1, 0), (1, 1), (0, 1)])
    m.use(trim[2])
    m.box(V(0, -0.04, G - 0.12), (W - 0.8, 0.08, 0.24), trim[0], skip=('+y',), seed=4)
    zt = fz0 - 0.3   # the ground floor's openings stop here; a transom strip up to the fascia
    if lay in ('shutter',):
        m.use(KIT)  # noqa: F405
        m.box(V(0, -0.12, fz0 - 0.16), (W - 0.8, 0.24, 0.32), K_IRON, skip=('+y',), seed=6)  # noqa: F405
        m.trect((0, -0.03, 0), (1, 0, 0), (0, 0, 1), a, b, 0, fz0 - 0.32, K_SHUTTER, 3.2, 3.2, n=(0, -1, 0), cell=1.8)  # noqa: F405
        m.use(trim[2])
        m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), a, b, fz0 - 0.32, fz0, trim[0], 1.6, 1.6, n=(0, -1, 0))
        # the business's own board on the shutter (TO LET, FOR LEASE, the old hours), posters and a tag
        m.use(FRONTS)
        bx = 1.25 if W > 7 else 0.8
        m.qn([V(bx - 1.2, -0.045, 1.35), V(bx + 1.2, -0.045, 1.35), V(bx + 1.2, -0.045, 2.55), V(bx - 1.2, -0.045, 2.55)], FR(f'{key}_window'), (0, -1, 0), [(0, 0), (1, 0), (1, 1), (0, 1)])
        poster_quad(m, -2.2, 1.45, 0.5, 0.75, G_P_CURFEW if key != 'travel' else G_P_STAY, y=-0.042, tilt=0.02)  # noqa: F405
        poster_quad(m, -1.62, 1.4, 0.5, 0.75, G_P_MISSING, y=-0.042, tilt=-0.03)  # noqa: F405
        m.use(CUT)  # noqa: F405
        tx = -0.9 if key != 'shoes' else 2.2
        m.qn([V(tx - 0.6, -0.046, 0.35), V(tx + 0.6, -0.046, 0.35), V(tx + 0.6, -0.046, 1.15), V(tx - 0.6, -0.046, 1.15)], cut(C_TAG), (0, -1, 0), [(0, 0), (1, 0), (1, 1), (0, 1)])  # noqa: F405
        cols.append(((0, D / 2, top / 2), (W, D, top)))
    elif lay == 'hall':
        # the gateway: a deep hall through a chain-link gate, a shuttered stall bay either side
        h0, h1 = -1.6, 1.6
        HD = 2.6
        m.use(FRONTS)
        m.qn([V(h0, HD, 0), V(h1, HD, 0), V(h1, HD, zt), V(h0, HD, zt)], FR(f'{key}_window'), (0, -1, 0))
        m.qn([V(h0, 0, 0), V(h0, HD, 0), V(h0, HD, zt), V(h0, 0, zt)], FR(f'{key}_door'), (1, 0, 0))
        m.qn([V(h1, HD, 0), V(h1, 0, 0), V(h1, 0, zt), V(h1, HD, zt)], FR(f'{key}_door'), (-1, 0, 0))
        m.use(KIT)  # noqa: F405
        m.qn([V(h0, 0, zt), V(h1, 0, zt), V(h1, HD, zt), V(h0, HD, zt)], K_DARK, (0, 0, -1))  # noqa: F405
        m.qn([V(h0, -0.1, 0.02), V(h1, -0.1, 0.02), V(h1, HD, 0.02), V(h0, HD, 0.02)], m.sub(K_STOOP, h1 - h0, HD), (0, 0, 1))  # noqa: F405
        m.use(CUT)  # noqa: F405
        m.trect((0, 0.04, 0), (1, 0, 0), (0, 0, 1), h0, h1, 0.0, zt, cut(C_CHAIN), 1.25, 1.25, n=(0, -1, 0))  # noqa: F405
        m.use(KIT)  # noqa: F405
        m.box(V(0, 0.04, zt - 0.04), (h1 - h0, 0.06, 0.08), K_IRON, skip=('+y',), seed=12)  # noqa: F405
        for x0, x1 in ((a, -2.0), (2.0, b)):
            m.trect((0, -0.03, 0), (1, 0, 0), (0, 0, 1), x0, x1, 0, zt, K_SHUTTER, 3.2, 3.2, n=(0, -1, 0), cell=1.8)  # noqa: F405
        m.use(trim[2])
        for x0, x1 in ((-2.0, h0), (h1, 2.0)):
            m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), x0, x1, 0, zt, trim[0], 1.6, 1.6, n=(0, -1, 0))
        m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), a, b, zt, fz0, trim[0], 1.6, 1.6, n=(0, -1, 0))
        cols.append(((0, D / 2, top / 2), (W, D, top)))
    else:
        d0, d1 = door_span('right' if lay in ('half', 'burned', 'boarded') else lay, a, b)
        if lay == 'centre':
            wins = [(a, d0 - 0.3), (d1 + 0.3, b)]
        elif lay == 'left':
            wins = [(d1 + 0.4, b)]
        else:
            wins = [(a, d0 - 0.4)]
        hd = 2.45
        m.use(trim[2])
        for x0, x1 in spans_minus(a, b, [*wins, (d0, d1)]):
            m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), x0, x1, 0, zt, trim[0], 1.6, 1.6, n=(0, -1, 0))
        m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), d0, d1, hd, zt, trim[0], 1.6, 1.6, n=(0, -1, 0))
        m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), a, b, zt, fz0, trim[0], 1.6, 1.6, n=(0, -1, 0))
        m.use(face[2])
        for x0, x1 in wins:
            m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), x0, x1, 0, 0.6, face[0], 1.6, 1.6, n=(0, -1, 0))
        if lay == 'boarded':
            # plywood over the glass and the door, flush with the front
            m.use(FRONTS)
            for i, (x0, x1) in enumerate(wins):
                m.qn([V(x0, -0.02, 0.6), V(x1, -0.02, 0.6), V(x1, -0.02, zt), V(x0, -0.02, zt)], FR(f'{key}_window'), (0, -1, 0))
            m.use(trim[2])
            m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), d0, d1, 0, hd, trim[0], 1.6, 1.6, n=(0, -1, 0))
            m.use(FRONTS)
            m.qn([V(d0 + 0.05, -0.02, 0.02), V(d1 - 0.05, -0.02, 0.02), V(d1 - 0.05, -0.02, hd - 0.05), V(d0 + 0.05, -0.02, hd - 0.05)], FR(f'{key}_door'), (0, -1, 0))
            cols.append(((0, D / 2, top / 2), (W, D, top)))
        else:
            for i, (x0, x1) in enumerate(wins):
                reg = FR(f'{key}_window') if len(wins) == 1 else FR_split(f'{key}_window', i, len(wins))
                recess(m, x0, x1, 0.6, zt, 0.12, reg, trim[0], back_slot=FRONTS, reveal_slot=trim[2])
            recess(m, d0, d1, 0.0, hd, 0.9, FR(f'{key}_door'), trim[0], back_slot=FRONTS, reveal_slot=trim[2], div=(1, 2))
            cx = (d0 + d1) / 2
            sill = ((cx, 0.45, -0.065), (d1 - d0, 0.9, 0.17))
            m.use(KIT)  # noqa: F405
            m.box(V(*sill[0]), sill[1], {'-y': K_STOOP, '+z': K_STOOP, '+x': K_CONCRETE, '-x': K_CONCRETE, '+y': K_CONCRETE, '-z': K_CONCRETE}, skip=('+y', '-z', '+x', '-x'), seed=11)  # noqa: F405
            if lay == 'half':
                # the roller shutter half down over the glass, its box under the transom
                m.use(KIT)  # noqa: F405
                for x0, x1 in wins:
                    m.box(V((x0 + x1) / 2, -0.1, zt - 0.12), (x1 - x0, 0.2, 0.24), K_IRON, skip=('+y',), seed=13)  # noqa: F405
                    m.trect((0, -0.03, 0), (1, 0, 0), (0, 0, 1), x0, x1, 1.45, zt - 0.24, K_SHUTTER, 3.2, 3.2, n=(0, -1, 0), cell=1.8)  # noqa: F405
            if lay == 'burned':
                # soot up the front from the glass: dark fans over the transom and the fascia's foot
                m.use(KIT)  # noqa: F405
                for x0, x1 in wins:
                    m.qn([V(x0, -0.013, zt), V(x1, -0.013, zt), V(x1 - 0.6, -0.013, fz0 + 0.5), V(x0 + 0.4, -0.013, fz0 + 0.5)], K_DARK, (0, -1, 0))  # noqa: F405
            flush = [(x0, x1, 0.0) for x0, x1 in spans_minus(-W / 2, W / 2, [*wins, (d0, d1)])]
            cols += shop_cols(W, D, top, hd, 0.9, flush, [(x0, x1, 0.6, 0.12) for x0, x1 in wins])
            cols.append(sill)
    # upper floors
    xs = cf.upper_cols(int(W))
    letters = S.get('upper', 'ABACAD')
    k = 0
    for fl in range(n):
        for x in xs:
            window(f, x, G + 0.35 + fl * 3.0 + 0.7, 1.0, 1.7, WIN[letters[k % len(letters)]])
            k += 1
    f.build()
    if S['wall'] == 'render':
        blown_render(f, sum(map(ord, key)), 3)
    plaque = f'{key}_plaque' if any(fu[0] == 'plaque' for fu in S['furniture']) else None
    front_top(m, W, top, S['top'], wall, xs, plaque if S['top'] == 'pediment' else None)
    downpipe(m, -W / 2 + 0.12, top)
    for fu in S['furniture']:
        kind = fu[0]
        if kind == 'blade':
            blade(m, fu[1], fu[2], FR(f'{key}_blade'), trim)
        elif kind == 'cross':
            x, z = fu[1], fu[2]
            m.use(KIT)  # noqa: F405
            m.tube([V(x, -0.02, z + 0.5), V(x, -0.95, z + 0.5)], 0.022, 4, K_IRON, caps=True)  # noqa: F405
            m.use(trim[2])
            m.box(V(x, -0.62, z), (0.12, 0.72, 0.72), {'+x': FR(f'{key}_cross'), '-x': FR(f'{key}_cross'), '+y': trim[0], '-y': trim[0], '+z': trim[0], '-z': trim[0]}, by_size=False, seed=5)
        elif kind == 'pole':
            x, z = fu[1], fu[2]
            m.use(FRONTS)
            m.cyl(V(x, -0.17, z - 0.42), V(x, -0.17, z + 0.42), 0.075, 8, FR(f'{key}_pole'), caps=False)
            m.use(KIT)  # noqa: F405
            for zz in (z - 0.47, z + 0.47):
                m.cyl(V(x, -0.17, zz - 0.05), V(x, -0.17, zz + 0.05), 0.09, 8, K_IRON, caps=True)  # noqa: F405
                m.box(V(x, -0.08, zz), (0.04, 0.16, 0.04), K_IRON, skip=('+y',), seed=int(zz * 10))  # noqa: F405
        elif kind == 'awning':
            awning(m, fu[1], fu[2], fu[3], f'{key}_awning')
        elif kind == 'banner':
            x, z, w, h = fu[1:5]
            m.use(FRONTS)
            m.qn([V(x - w / 2, -deep - 0.02, z - h / 2), V(x + w / 2, -deep - 0.02, z - h / 2), V(x + w / 2, -deep - 0.02, z + h / 2), V(x - w / 2, -deep - 0.02, z + h / 2)], FR(f'{key}_banner'), (0, -1, 0), [(0, 0), (1, 0), (1, 1), (0, 1)])
        elif kind == 'plaque' and S['top'] != 'pediment':
            m.use(FRONTS)
            z = top - 1.15
            m.qn([V(-0.45, -0.012, z), V(0.45, -0.012, z), V(0.45, -0.012, z + 0.45), V(-0.45, -0.012, z + 0.45)], FR(f'{key}_plaque'), (0, -1, 0), [(0, 0), (1, 0), (1, 1), (0, 1)])
        elif kind == 'ac':
            ac_unit(m, fu[1], fu[2])
    side_walls(m, W, D, top, r=wall[0], t=wall[1], slot=wall[2])
    return finish(m, name, mats, cols, coll)


def tenement_x(mats, coll, key):
    """
    A later tenement of city_fronts.TENEMENTS: painted brick, stucco, bays, a fire escape; two to
    six storeys over a ground floor 0.3 m up two steps. Pivot and frame as SM_Tenement_B.
    """
    T = cf.TENEMENTS[key]
    if T.get('like_b'):
        return tenement_b(mats, coll, T['piece'], wall=wall_of(T['wall']), posters=(G_P_MISSING, G_P_CURFEW), seed=37)  # noqa: F405
    L = cf.tenement_layout(T)
    name = T['piece']
    m = KMesh()
    W, D, G, ST, top = float(T['W']), 9.0, L['G'], L['ST'], L['top']
    wall = wall_of(T['wall'])
    f = Facade(m, W, top, wall[0], wall[1], slot=wall[2])
    f.band(0, 0.4, K_CONCRETE, CONC_T)  # noqa: F405
    cols = []
    if T['door'] == 'centre':
        d0, d1 = -0.6, 0.6
    else:
        d0, d1 = -W / 2 + 0.7, -W / 2 + 1.8
    dz0 = 0.34
    f.hole(d0, d1, dz0, dz0 + 2.35)
    recess(m, d0, d1, dz0, dz0 + 2.35, 0.3, K_DOOR, div=(2, 4))  # noqa: F405
    m.use(KIT)  # noqa: F405
    m.box(V((d0 + d1) / 2, -0.03, dz0 + 2.47), (d1 - d0 + 0.3, 0.12, 0.24), K_SILL, seed=1)  # noqa: F405
    stoop(m, (d0 + d1) / 2, d1 - d0 + 0.3, 2, 0.17, 0.32, 0.0, cols, name)
    letters = 'ABDAECBAAD'
    k = 0
    bays = (-2.3, 2.3) if T.get('bays') else ()
    for fl, sill in enumerate(L['sills']):
        for x in L['cols']:
            if fl == 0 and x - 0.5 < d1 + 0.15 and x + 0.5 > d0 - 0.15:
                continue
            if x in bays and 1 <= fl <= 3:
                continue
            window(f, x, sill, 1.0, 1.7, WIN[letters[k % len(letters)]])
            k += 1
    f.build()
    front_top(m, W, top, T['top'], wall, L['cols'])
    downpipe(m, W / 2 - 0.12, top)
    for x in bays:
        # a bay up floors 1-3: the box out from the wall, a window on its face and a narrow one each side
        z0, z1 = G + ST + 0.35, G + 4 * ST + 0.1
        bw, bd = 1.9, 0.55
        m.use(wall[2])
        m.box(V(x, -bd / 2, (z0 + z1) / 2), (bw, bd, z1 - z0), wall[0], skip=('+y', '-z', '+z'), seed=int(x * 10))
        m.use(KIT)  # noqa: F405
        m.box(V(x, -bd / 2 - 0.02, z1 + 0.06), (bw + 0.12, bd + 0.08, 0.12), K_TARROOF, skip=('+y',), seed=21)  # noqa: F405
        m.box(V(x, -bd / 2, z0 - 0.15), (bw, bd, 0.3), K_SILL, skip=('+y',), seed=22)  # noqa: F405
        for fl in range(3):
            zs = G + (fl + 1) * ST + 0.8
            wl = WIN['ABE'[fl]]
            m.qn([V(x - 0.55, -bd - 0.01, zs), V(x + 0.55, -bd - 0.01, zs), V(x + 0.55, -bd - 0.01, zs + 1.6), V(x - 0.55, -bd - 0.01, zs + 1.6)], wl, (0, -1, 0))
            for s in (-1, 1):
                xx = x + s * (bw / 2 + 0.01)
                m.qn([V(xx, -0.08, zs), V(xx, -bd + 0.08, zs), V(xx, -bd + 0.08, zs + 1.6), V(xx, -0.08, zs + 1.6)], wl, (s, 0, 0), [(0.3, 0), (0.7, 0), (0.7, 1), (0.3, 1)] if s > 0 else [(0.7, 0), (0.3, 0), (0.3, 1), (0.7, 1)])
            m.box(V(x, -bd - 0.04, zs - 0.04), (1.3, 0.1, 0.08), K_SILL, skip=('+y',), seed=fl)  # noqa: F405
    if T.get('escape'):
        fire_escape(m, -2.9, 0.4, [G + ST * i for i in range(1, min(5, T['floors'] + 1))], -2.3)
    if key == 'tenement_c':
        ac_unit(m, 2.6, G + 2 * ST + 0.5)
        poster_quad(m, 1.5, 1.5, 0.45, 0.68, G_P_UNITY, tilt=0.03)  # noqa: F405
    if key == 'tenement_d':
        poster_quad(m, 1.6, 1.45, 0.45, 0.68, G_P_STAY, tilt=-0.02)  # noqa: F405
    side_walls(m, W, D, top, r=wall[0], t=wall[1], slot=wall[2])
    cols.append(((0, D / 2, top / 2), (W, D, top)))
    return finish(m, name, mats, cols, coll)



OK_WIN_FRAME = 0.1    # the window's timber frame, front to the glazing bars' back
OK_WIN_DEEP = 0.85    # the display's back (the painted shop), under BACKING_Y
OK_LEAF_Y = 0.1       # the door leaf's face, back from the building line
OK_LEAF_T = 0.05      # its thickness
OK_DOOR_DEEP = 0.9    # the aisle card behind the door
OK_OPEN_DEEP = 1.5    # SM_OkoyeRepair_Open: the lit vestibule behind the open door
OK_OPEN_SWING = 78.0  # SM_OkoyeRepair_Open: the leaf swung in on its hinges (degrees)


def okoye_display(m):
    """
    Okoye's window (x -2.7..WIN_X1, sill to head): a timber frame with a mullion and a transom
    (the glass is the frame's back plane; no glazing is drawn), and behind it a display box
    OK_WIN_DEEP deep: a baize bed with a console set, a portable still holding snow on top of
    it, another set and two radios; pegboard sides, a shelf across the back with a set and a
    radio, and the shop painted behind (H_BACK: counter, bench lamp, shelves of sets). Lit warm
    by the scene's prelight (1.1b: sets.json main_street bake `day`, okoye_window).
    """
    x0, x1, z0, z1 = -2.7, WIN_X1, WIN_SILL, WIN_HEAD  # noqa: F405
    F, Dp = OK_WIN_FRAME, OK_WIN_DEEP
    h = z1 - z0
    m.use(KIT)  # noqa: F405
    m.qn([V(x0, 0, z0), V(x0, F, z0), V(x0, F, z1), V(x0, 0, z1)], m.sub(K_TRIM, F, h), (1, 0, 0))  # noqa: F405
    m.qn([V(x1, F, z0), V(x1, 0, z0), V(x1, 0, z1), V(x1, F, z1)], m.sub(K_TRIM, F, h), (-1, 0, 0))  # noqa: F405
    m.qn([V(x0, 0, z1), V(x1, 0, z1), V(x1, F, z1), V(x0, F, z1)], m.sub(K_TRIM, x1 - x0, F), (0, 0, -1))  # noqa: F405
    # the sill board, proud of the front, and the glazing bars
    m.box(V((x0 + x1) / 2, -0.02, z0 - 0.025), (x1 - x0 + 0.08, 0.16, 0.05), K_SILL, skip=('+y',), seed=31)  # noqa: F405
    m.box(V(-0.9, F - 0.03, (z0 + z1) / 2), (0.07, 0.06, h), K_TRIM, skip=('+y',), seed=32)  # noqa: F405
    m.box(V((x0 + x1) / 2, F - 0.03, 2.02), (x1 - x0, 0.06, 0.06), K_TRIM, skip=('+y',), seed=33)  # noqa: F405
    # the display box
    m.use(SHOP)  # noqa: F405
    m.qn([V(x0, F, z0), V(x1, F, z0), V(x1, Dp, z0), V(x0, Dp, z0)], H_FELT, (0, 0, 1))  # noqa: F405
    m.qn([V(x0, F, z0), V(x0, Dp, z0), V(x0, Dp, z1), V(x0, F, z1)], H_BOXWALL, (1, 0, 0))  # noqa: F405
    m.qn([V(x1, Dp, z0), V(x1, F, z0), V(x1, F, z1), V(x1, Dp, z1)], H_BOXWALL, (-1, 0, 0))  # noqa: F405
    m.qn([V(x0, Dp, z0), V(x1, Dp, z0), V(x1, Dp, z1), V(x0, Dp, z1)], H_BACK, (0, -1, 0))  # noqa: F405
    m.use(KIT)  # noqa: F405
    m.qn([V(x0, F, z1), V(x1, F, z1), V(x1, Dp, z1), V(x0, Dp, z1)], m.sub(K_TRIM, x1 - x0, Dp - F), (0, 0, -1))  # noqa: F405
    m.use(SHOP)  # noqa: F405

    def unit(c, size, front, turn, seed):
        rot = Matrix.Rotation(math.radians(turn), 3, 'Z')
        m.box(V(*c), size, {'-y': front, '+y': H_VENEER, '+x': H_VENEER, '-x': H_VENEER, '+z': H_VENEER, '-z': H_VENEER},  # noqa: F405
              rot=rot, skip=('-z', '+y'), by_size=False, seed=seed)

    shelf = 1.62
    unit((-2.06, 0.46, z0 + 0.24), (0.58, 0.44, 0.48), H_TV1, 8, 41)  # noqa: F405
    unit((-2.1, 0.5, z0 + 0.48 + 0.17), (0.42, 0.34, 0.34), H_TV2, -4, 42)  # noqa: F405
    unit((-1.28, 0.48, z0 + 0.21), (0.5, 0.4, 0.42), H_TV1, -9, 43)  # noqa: F405
    unit((-0.42, 0.4, z0 + 0.11), (0.42, 0.18, 0.22), H_RADIO, 7, 44)  # noqa: F405
    unit((0.42, 0.52, z0 + 0.1), (0.3, 0.14, 0.2), H_RADIO, -13, 45)  # noqa: F405
    m.box(V((x0 + x1) / 2, Dp - 0.13, shelf), (x1 - x0 - 0.02, 0.26, 0.03), H_VENEER, skip=('+y',), seed=46)  # noqa: F405
    unit((-1.0, Dp - 0.14, shelf + 0.015 + 0.13), (0.32, 0.22, 0.26), H_TV2, 5, 47)  # noqa: F405
    unit((0.3, Dp - 0.12, shelf + 0.015 + 0.1), (0.34, 0.18, 0.2), H_RADIO, -6, 48)  # noqa: F405


def okoye_door_open(m):
    """
    SM_OkoyeRepair_Open's door (2.7's last stretch: Okoye in the doorway with his rig on): the
    leaf swung in OK_OPEN_SWING degrees on its hinges at DOOR_X1, the vestibule opened up to the
    door's full width and OK_OPEN_DEEP deep, a worn floor carried in from the step, the aisle
    painted at its back (H_DOORIN; the emit_doorway part in front of it, okoye_repair, is the
    shop's light the scene burns there). The OPEN card goes with the leaf.
    """
    x0, x1, H = DOOR_X0, DOOR_X1, DOOR_H  # noqa: F405
    L, T, Dp = OK_LEAF_Y, OK_LEAF_T, OK_OPEN_DEEP
    m.use(KIT)  # noqa: F405
    m.qn([V(x0, 0, 0), V(x0, L, 0), V(x0, L, H), V(x0, 0, H)], m.sub(K_TRIM, L, H), (1, 0, 0))  # noqa: F405
    m.qn([V(x1, L, 0), V(x1, 0, 0), V(x1, 0, H), V(x1, L, H)], m.sub(K_TRIM, L, H), (-1, 0, 0))  # noqa: F405
    m.qn([V(x0, 0, H), V(x1, 0, H), V(x1, L, H), V(x0, L, H)], m.sub(K_TRIM, x1 - x0, L), (0, 0, -1))  # noqa: F405
    m.use(SHOP)  # noqa: F405
    m.qn([V(x0, L, 0), V(x0, Dp, 0), V(x0, Dp, H), V(x0, L, H)], H_BOXWALL, (1, 0, 0))  # noqa: F405
    m.qn([V(x1, Dp, 0), V(x1, L, 0), V(x1, L, H), V(x1, Dp, H)], H_BOXWALL, (-1, 0, 0))  # noqa: F405
    m.qn([V(x0, Dp, 0), V(x1, Dp, 0), V(x1, Dp, H), V(x0, Dp, H)], H_DOORIN, (0, -1, 0))  # noqa: F405
    m.use(KIT)  # noqa: F405
    m.qn([V(x0, L, H), V(x1, L, H), V(x1, Dp, H), V(x0, Dp, H)], K_DARK, (0, 0, -1))  # noqa: F405
    m.qn([V(x0, 0.2, 0.06), V(x1, 0.2, 0.06), V(x1, Dp, 0.06), V(x0, Dp, 0.06)], m.sub(K_STOOP, x1 - x0, Dp - 0.2), (0, 0, 1))  # noqa: F405
    # the leaf: hinged at x1, swung in; the bottom panel and kick plate, the stiles and glass above
    R = pk.rot_z(-OK_OPEN_SWING)
    hinge = V(x1 - 0.02, L + T / 2, 0)
    Wl = x1 - x0 - 0.03
    m.use(SHOP)  # noqa: F405
    for z0, z1, face, seed in ((0.01, 0.92, H_PANEL, 71), (0.92, H - 0.01, H_STILE, 72)):  # noqa: F405
        c = hinge + R @ V(-Wl / 2, 0, (z0 + z1) / 2)
        m.box(c, (Wl, T, z1 - z0), {'-y': face, '+y': face, '+x': H_STILE, '-x': H_STILE, '+z': H_STILE, '-z': H_STILE}, rot=R, by_size=False, seed=seed)  # noqa: F405
    m.use(KIT)  # noqa: F405
    for side in (-1, 1):
        c = hinge + R @ V(-Wl / 2, side * (T / 2 + 0.002), 1.47)
        m.box(c, (Wl - 0.22, 0.004, 0.94), K_DARK, rot=R, by_size=False, seed=73 + side)  # noqa: F405
    m.use(SHOP)  # noqa: F405
    # the brass pull on the lock stile, now out in the vestibule; the bell on its spring overhead
    pa, pb = hinge + R @ V(-Wl + 0.055, -0.06, 0.96), hinge + R @ V(-Wl + 0.055, -0.06, 1.34)
    m.cyl(pa, pb, 0.014, 6, H_BRASS, caps=True)  # noqa: F405
    bx = x1 - 0.32
    m.cyl(V(bx, 0.42, H - 0.02), V(bx, 0.42, H - 0.13), 0.018, 6, H_BRASS, caps=True, r1=0.055)  # noqa: F405
    return hinge + R @ V(-Wl, 0, 0)


def okoye_door(m):
    """
    Okoye's door (DOOR_X0..DOOR_X1, 0..DOOR_H): a timber frame to the leaf, set OK_LEAF_Y back;
    the leaf an oxblood timber door (a bottom panel with its brass kick plate and letterbox,
    stiles and rails round a glass panel, a brass pull on the lock stile); behind the glass a
    short vestibule (pegboard sides, the bell on its spring) and the aisle painted at
    OK_DOOR_DEEP (H_DOORIN). The OPEN card hangs just behind the glass (okoye_repair).
    """
    x0, x1, H = DOOR_X0, DOOR_X1, DOOR_H  # noqa: F405
    L, T, Dp = OK_LEAF_Y, OK_LEAF_T, OK_DOOR_DEEP
    m.use(KIT)  # noqa: F405
    m.qn([V(x0, 0, 0), V(x0, L, 0), V(x0, L, H), V(x0, 0, H)], m.sub(K_TRIM, L, H), (1, 0, 0))  # noqa: F405
    m.qn([V(x1, L, 0), V(x1, 0, 0), V(x1, 0, H), V(x1, L, H)], m.sub(K_TRIM, L, H), (-1, 0, 0))  # noqa: F405
    m.qn([V(x0, 0, H), V(x1, 0, H), V(x1, L, H), V(x0, L, H)], m.sub(K_TRIM, x1 - x0, L), (0, 0, -1))  # noqa: F405
    gx0, gx1, gz0, gz1 = x0 + 0.11, x1 - 0.11, 1.0, 1.94
    mid = 0.92
    m.use(SHOP)  # noqa: F405
    m.qn([V(x0, L, 0.0), V(x1, L, 0.0), V(x1, L, mid), V(x0, L, mid)], H_PANEL, (0, -1, 0))  # noqa: F405
    for a, b, c, d in ((x0, gx0, mid, H), (gx1, x1, mid, H), (gx0, gx1, mid, gz0), (gx0, gx1, gz1, H)):
        m.qn([V(a, L, c), V(b, L, c), V(b, L, d), V(a, L, d)], m.sub(H_STILE, b - a, d - c), (0, -1, 0))  # noqa: F405
    # the glass panel's reveal through the leaf
    m.qn([V(gx0, L, gz0), V(gx0, L + T, gz0), V(gx0, L + T, gz1), V(gx0, L, gz1)], m.sub(H_STILE, T, gz1 - gz0), (1, 0, 0))  # noqa: F405
    m.qn([V(gx1, L + T, gz0), V(gx1, L, gz0), V(gx1, L, gz1), V(gx1, L + T, gz1)], m.sub(H_STILE, T, gz1 - gz0), (-1, 0, 0))  # noqa: F405
    m.qn([V(gx0, L, gz0), V(gx1, L, gz0), V(gx1, L + T, gz0), V(gx0, L + T, gz0)], m.sub(H_STILE, gx1 - gx0, T), (0, 0, 1))  # noqa: F405
    m.qn([V(gx0, L + T, gz1), V(gx1, L + T, gz1), V(gx1, L, gz1), V(gx0, L, gz1)], m.sub(H_STILE, gx1 - gx0, T), (0, 0, -1))  # noqa: F405
    # the vestibule behind it and the aisle beyond
    y0 = L + T
    m.qn([V(gx0, y0, 0), V(gx0, Dp, 0), V(gx0, Dp, H), V(gx0, y0, H)], H_BOXWALL, (1, 0, 0))  # noqa: F405
    m.qn([V(gx1, Dp, 0), V(gx1, y0, 0), V(gx1, y0, H), V(gx1, Dp, H)], H_BOXWALL, (-1, 0, 0))  # noqa: F405
    m.qn([V(gx0, Dp, 0), V(gx1, Dp, 0), V(gx1, Dp, H), V(gx0, Dp, H)], (H_DOORIN[0] + 7, H_DOORIN[1], H_DOORIN[2] - 7, H_DOORIN[3]), (0, -1, 0))  # noqa: F405
    m.use(KIT)  # noqa: F405
    m.qn([V(gx0, y0, H), V(gx1, y0, H), V(gx1, Dp, H), V(gx0, Dp, H)], K_DARK, (0, 0, -1))  # noqa: F405
    m.use(SHOP)  # noqa: F405
    # the brass pull on the lock stile (the window side), and the shop bell on its spring
    px = x0 + 0.055
    m.cyl(V(px, L - 0.06, 0.96), V(px, L - 0.06, 1.34), 0.014, 6, H_BRASS, caps=True)  # noqa: F405
    for z in (1.0, 1.3):
        m.cyl(V(px, L - 0.06, z), V(px, L, z), 0.008, 4, H_BRASS, caps=False)  # noqa: F405
    bx = gx1 - 0.14
    m.cyl(V(bx, 0.34, 1.93), V(bx, 0.34, 1.82), 0.018, 6, H_BRASS, caps=True, r1=0.055)  # noqa: F405


def okoye_repair(mats, coll, open_=False):
    """
    Okoye's Repair: a 6 m front under two rendered storeys. A display window 0.85 m deep (sets
    and radios on a baize bed and a shelf, the lit shop painted behind them: okoye_display),
    a real door (an oxblood timber leaf: kick plate, letterbox, brass pull, a glass panel with
    the OPEN card hanging behind it and the aisle beyond: okoye_door), the lightbox sign
    (emit_sign: OKOYE'S REPAIR, the second R dead for eighteen years), a TV . RADIO blade sign
    on an iron bracket. The display and the door are on T_CityShop_D (M_CityShop).
    open_: SM_OkoyeRepair_Open, the same front with its door standing open (okoye_door_open) and
    emit_doorway, the shop's light in the vestibule (2.7: Okoye in the doorway).
    """
    name = 'SM_OkoyeRepair_Open' if open_ else 'SM_OkoyeRepair'
    m = KMesh()
    W, D, G = 6.0, 9.0, 3.9
    top = G + 2 * 3.0 + 0.8
    f = Facade(m, W, top, K_RENDER, RENDER_T)  # noqa: F405
    cols = []
    f.hole(-2.7, 2.7, 0.0, G)
    m.use(KIT)  # noqa: F405
    for s in (-1, 1):
        m.box(V(s * 2.85, -0.06, G / 2), (0.3, 0.12, G), {'-y': K_TRIM, '+x': K_TRIM, '-x': K_TRIM, '+z': K_SILL, '-z': K_CONCRETE, '+y': K_TRIM}, skip=('+y', '-z'), seed=s)  # noqa: F405
    # the lightbox: a deep box; its face (5.0 x 1.25 m, the 4:1 of its 128 x 32 region, so
    # the letters land square and big enough to read across the road) is the emit_ part
    sz0, sz1 = G - 1.43, G - 0.08
    m.box(V(0, -0.16, (sz0 + sz1) / 2), (5.4, 0.32, sz1 - sz0), {'-y': K_DARK, '+y': K_TRIM, '+x': K_TRIM, '-x': K_TRIM, '+z': K_TARROOF, '-z': K_TRIM}, skip=('+y',), seed=2)  # noqa: F405
    e = KMesh()
    e.use(SIGNS)  # noqa: F405
    e.qn([V(-2.5, -0.36, sz0 + 0.05), V(2.5, -0.36, sz0 + 0.05), V(2.5, -0.36, sz1 - 0.05), V(-2.5, -0.36, sz1 - 0.05)], G_OKOYE, (0, -1, 0), [(0, 0), (1, 0), (1, 1), (0, 1)])  # noqa: F405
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
    okoye_display(m)
    if open_:
        leaf_end = okoye_door_open(m)
        e2 = KMesh()
        e2.use(SHOP)  # noqa: F405
        y = OK_OPEN_DEEP - 0.02
        e2.qn([V(DOOR_X0 + 0.02, y, 0.07), V(DOOR_X1 - 0.02, y, 0.07), V(DOOR_X1 - 0.02, y, DOOR_H - 0.02), V(DOOR_X0 + 0.02, y, DOOR_H - 0.02)], H_DOORIN, (0, -1, 0))  # noqa: F405
        doorway = e2.to_object('emit_doorway', mats, coll)
    else:
        okoye_door(m)
    # the OPEN card hanging inside the glass on its string: its own quad at the signs' density
    # (G_OPENCARD, 114 texels/m), so it reads as sharp as the fascia from the door step
    m.use(SIGNS)  # noqa: F405
    cx = (DOOR_X0 + DOOR_X1) / 2
    cy = OK_LEAF_Y + OK_LEAF_T + 0.03
    if not open_:
        m.qn([V(cx - 0.29, cy, 1.11), V(cx + 0.29, cy, 1.12), V(cx + 0.29, cy, 1.41), V(cx - 0.29, cy, 1.40)], G_OPENCARD, (0, -1, 0), [(0, 0), (1, 0), (1, 1), (0, 1)])  # noqa: F405
    m.use(KIT)  # noqa: F405
    for sx in ((-1, 1) if not open_ else ()):
        # its string, up to a hook on the top rail
        a = V(cx + sx * 0.22, cy + 0.005, 1.4)
        b = V(cx + sx * 0.02, cy + 0.005, 1.6)
        m.qn([a, b, b + V(0.006, 0, 0), a + V(0.006, 0, 0)], K_DARK, (0, -1, 0))  # noqa: F405
    m.box(V((DOOR_X0 + DOOR_X1) / 2, 0.1, 0.03), (DOOR_X1 - DOOR_X0, 0.2, 0.06), K_STOOP, skip=('-z',), seed=9)  # noqa: F405
    # blade sign on its bracket, at the east end, both faces painted
    m.tube([V(2.85, -0.02, G + 0.95), V(2.85, -1.05, G + 0.95)], 0.025, 4, K_IRON, caps=True)  # noqa: F405
    m.tube([V(2.85, -0.02, G + 0.35), V(2.85, -0.7, G + 0.95)], 0.018, 4, K_IRON, caps=False)  # noqa: F405
    m.use(SIGNS)  # noqa: F405
    for xx, n in ((2.83, (-1, 0, 0)), (2.87, (1, 0, 0))):
        m.qn([V(xx, -0.15, G - 0.05), V(xx, -1.0, G - 0.05), V(xx, -1.0, G + 0.88), V(xx, -0.15, G + 0.88)], G_BLADE, n, [(0, 0), (1, 0), (1, 1), (0, 1)] if n[0] > 0 else [(1, 0), (0, 0), (0, 1), (1, 1)])  # noqa: F405
    shop_upper(f, m, W, G, 2, [K_WIN_E, K_WIN_B, K_WIN_A, K_WIN_B], (-1.4, 1.4))  # noqa: F405
    f.build()
    blown_render(f, 23, 4)
    cornice(m, W, top - 0.5, depth=0.3, h=0.28)
    coping(m, W, top)
    downpipe(m, -W / 2 + 0.1, top)
    poster_quad(m, -2.95, 1.6, 0.36, 0.54, G_P_STAY2, y=-0.13, tilt=0.02)  # noqa: F405
    side_walls(m, W, D, top, r=K_RENDER, t=RENDER_T)  # noqa: F405
    # the mass steps back with the front: the window 0.14 back over its riser, the door 0.2
    # (the glass: on the glazing bars' face; the door: its leaf)
    cols += shop_cols(W, D, top, DOOR_H, OK_OPEN_DEEP if open_ else OK_LEAF_Y, [(-W / 2, -2.7, 0.0), (WIN_X1, DOOR_X0, 0.0), (DOOR_X1, W / 2, 0.0)],
                      [(-2.7, WIN_X1, WIN_SILL, OK_WIN_FRAME - 0.04)])
    for s in (-1, 1):
        cols.append(((s * 2.85, -0.06, G / 2), (0.3, 0.12, G)))
    socks = [('SOCKET_Door', ((DOOR_X0 + DOOR_X1) / 2, -0.05, DOOR_H / 2)), ('SOCKET_Sign', (0, -0.6, (sz0 + sz1) / 2))]
    if not open_:
        return finish(m, name, mats, cols, coll, socks=socks, emits=[emit])
    # open: the vestibule's floor (her feet on the step's level), the leaf standing in it by its
    # hinge, and SOCKET_Threshold where someone stands in the doorway (on the step, facing out)
    cx = (DOOR_X0 + DOOR_X1) / 2
    cols.append(((cx, OK_OPEN_DEEP / 2, 0.03), (DOOR_X1 - DOOR_X0, OK_OPEN_DEEP, 0.06)))
    lx0, ly1 = min(leaf_end.x, DOOR_X1 - 0.06), max(leaf_end.y, OK_LEAF_Y + 0.1)
    cols.append((((lx0 + DOOR_X1) / 2, (OK_LEAF_Y + ly1) / 2, DOOR_H / 2), (DOOR_X1 - lx0, ly1 - OK_LEAF_Y, DOOR_H)))
    socks.append(('SOCKET_Threshold', (cx - 0.1, 0.35, 0.06)))
    return finish(m, name, mats, cols, coll, socks=socks, emits=[emit, doorway])


# ---------------------------------------------------------------------------
# ground
# ---------------------------------------------------------------------------

# the kerb faces run this far under the road's top: where the road meets the kerb's foot the
# snapped vertices open a crack, and through it the eye finds kerb, not the sky
KERB_FOOT = 0.06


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
        m.qn([V(x0, -Wd / 2, -KERB_FOOT), V(x0 + 1, -Wd / 2, -KERB_FOOT), V(x0 + 1, -Wd / 2, H), V(x0, -Wd / 2, H)], kf, (0, -1, 0), [(i / 4, 0), ((i + 1) / 4, 0), ((i + 1) / 4, 1), (i / 4, 1)])
    if drain:
        # a gully grate in the gutter, the kerb's mouth over it
        m.qn([V(-0.35, -Wd / 2 - 0.45, 0.004), V(0.35, -Wd / 2 - 0.45, 0.004), V(0.35, -Wd / 2 - 0.02, 0.004), V(-0.35, -Wd / 2 - 0.02, 0.004)], S_DRAIN, (0, 0, 1))  # noqa: F405
        m.use(KIT)  # noqa: F405
        m.qn([V(-0.3, -Wd / 2 - 0.005, 0.02), V(0.3, -Wd / 2 - 0.005, 0.02), V(0.3, -Wd / 2 - 0.005, 0.09), V(-0.3, -Wd / 2 - 0.005, 0.09)], K_DARK, (0, -1, 0))  # noqa: F405
    # a dark underlay 5 cm under the slabs, 5 cm past every edge but the kerb's: where two
    # pieces meet at a T (an alley slab against the footway, a footway against a facade)
    # the snapped vertices open pixel cracks, and through them the eye finds this, not the sky
    e = 0.05
    m.use(STREET)  # noqa: F405
    m.qn([V(-L / 2 - e, -Wd / 2 + kerb, H - 0.05), V(L / 2 + e, -Wd / 2 + kerb, H - 0.05), V(L / 2 + e, Wd / 2 + e, H - 0.05), V(-L / 2 - e, Wd / 2 + e, H - 0.05)], kf, (0, 0, 1))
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
        m.qn([V(a, -S / 2, -KERB_FOOT), V(b, -S / 2, -KERB_FOOT), V(b, -S / 2, H), V(a, -S / 2, H)], m.sub(kf, b - a, H), (0, -1, 0))
        m.qn([V(-S / 2, a, H), V(-S / 2 + k, a, H), V(-S / 2 + k, b, H), V(-S / 2, b, H)], m.sub(kt, b - a, k), (0, 0, 1))
        m.qn([V(-S / 2, a, -KERB_FOOT), V(-S / 2, b, -KERB_FOOT), V(-S / 2, b, H), V(-S / 2, a, H)], m.sub(kf, b - a, H), (-1, 0, 0))
    m.qn([V(-S / 2, -S / 2, H), V(-S / 2 + k, -S / 2, H), V(-S / 2 + k, -S / 2 + k, H), V(-S / 2, -S / 2 + k, H)], m.sub(kt, k, k), (0, 0, 1))
    # the slabs' dark underlay (see pavement), past the two inner edges
    e = 0.05
    m.qn([V(-S / 2 + k, -S / 2 + k, H - 0.05), V(S / 2 + e, -S / 2 + k, H - 0.05), V(S / 2 + e, S / 2 + e, H - 0.05), V(-S / 2 + k, S / 2 + e, H - 0.05)], kf, (0, 0, 1))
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
    # boxes on what is there (ENG r2 #11): the front boards and the end boards on their
    # trestles, the trench lip and its plywood, the sand heap, the cones at the open end
    cols = [((0, -0.95, 0.55), (3.6, 0.5, 1.1)), ((-1.85, 0, 0.55), (0.5, 2.0, 1.1)),
            ((0, 0, 0.08), (3.2, 1.5, 0.16)), ((0.2, 1.25, 0.21), (2.2, 0.72, 0.42)),
            ((1.75, -0.9, 0.35), (0.4, 0.4, 0.7)), ((1.75, 0.8, 0.35), (0.4, 0.4, 0.7))]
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


def bus_burned(mats, coll):
    """
    SM_Bus_Burned: a city-line bus that burned where it stopped and was never towed. The shell
    is all that is left: the windows blown out (a few sooted shards still in their frames),
    the inside gutted to seat frames and ash, a hole where the roof gave over the middle, the
    tyres melted flat so it sits nose-down and leans to the kerb, the cream and teal livery
    surviving only at the ends, soot climbing from every window bay. 1.3 (curfew walk) and
    2.2 (Peter's route by day) pass it; in the 2.7 chase a barricade closes it off.

    11 m x 2.5 m x 3 m, pivot at the base centre, front (+X) to the nose, the doors on the kerb
    side (-Y). Its own atlas, T_CityWreck_D (M_CityWreck). Sockets: SOCKET_Door (the front
    doorway at road level, outside), SOCKET_Scuff (road level by the rear wheel on the kerb
    side: 2.2's scuff marks), SOCKET_Roof (the hole in the roof: a smoke wisp or rain drip).
    UCX: the lower body and the upper shell (the roof hole is not a way in).
    """
    name = 'SM_Bus_Burned'
    m = KMesh(density=24)
    m.use(WRECK)  # noqa: F405
    L, Wd = 11.0, 2.5
    X0, X1 = -L / 2, L / 2
    Y = Wd / 2
    ZS, ZW0, ZW1, ZT = 0.3, 1.15, 2.25, 2.95     # sill, window band, roof edge
    FLOOR = 0.62

    def ev(x, z):
        """Side elevation UV on W_SIDE: u along the body (rear 0, nose 1), v sill 0 .. roof edge 1."""
        return ((x - X0) / L, (z - ZS) / (ZT - ZS))

    def side(x0, x1, z0, z1, s, inner=True):
        """A panel of the side wall at y = s*Y, painted from the elevation, its inside charred."""
        pts = [V(x0, s * Y, z0), V(x1, s * Y, z0), V(x1, s * Y, z1), V(x0, s * Y, z1)]
        m.qn(pts, W_SIDE, (0, s, 0), [ev(x0, z0), ev(x1, z0), ev(x1, z1), ev(x0, z1)])  # noqa: F405
        if inner:
            yi = s * (Y - 0.04)
            m.qn([V(x0, yi, z0), V(x1, yi, z0), V(x1, yi, z1), V(x0, yi, z1)], m.sub(W_INSIDE, x1 - x0, z1 - z0), (0, -s, 0))  # noqa: F405

    # window bays: pillars at these x; the bays between are open
    pillars = [X0 + 0.25] + [X0 + 0.95 + 1.12 * k for k in range(8)] + [X1 - 1.55, X1 - 0.12]
    PW = 0.12
    DOOR0, DOOR1 = X1 - 1.5, X1 - 0.55       # the front doorway, kerb side
    ARCH = ((3.75, 0.62), (-2.55, 0.75))     # wheel arches: centre x, half width
    for s in (-1, 1):
        # skirt with the arches cut out (the arch top stays) and the doorway on the kerb side
        cuts = [(a - hw, a + hw) for a, hw in ARCH]
        if s < 0:
            cuts.append((DOOR0, DOOR1))
        cuts.sort()
        x = X0
        for a, b in cuts:
            if a > x:
                side(x, a, ZS, ZW0, s)
            x = b
        side(x, X1, ZS, ZW0, s)
        for a, hw in ARCH:
            side(a - hw, a + hw, 0.98, ZW0, s)
            # the arch's dark inner wall
            yi = s * (Y - 0.36)
            m.qn([V(a - hw, yi, ZS - 0.05), V(a + hw, yi, ZS - 0.05), V(a + hw, yi, 0.98), V(a - hw, yi, 0.98)], m.sub(W_INSIDE, 2 * hw, 0.7), (0, s, 0))  # noqa: F405
        # cant rail above the windows
        for k in range(4):
            a, b = X0 + k * L / 4, X0 + (k + 1) * L / 4
            side(a, b, ZW1, ZT, s)
        # pillars between the open bays (the doorway is open full height)
        for px in pillars:
            if s < 0 and px > DOOR0 - 0.06:
                continue
            side(px - PW / 2, px + PW / 2, ZW0, ZW1, s)
        if s < 0:
            side(DOOR1, X1, ZW0, ZW1, s)
            side(DOOR0 - 0.1, DOOR0, ZW0, ZW1, s)
        # sooted shards still in the frames: a jagged row along the foot of some bays
        for k, px in enumerate(pillars[:-1]):
            nx = pillars[k + 1]
            if (k + (s > 0)) % 3 != 0 or (s < 0 and DOOR0 - 0.3 < nx and px < DOOR1):
                continue
            ys = s * (Y - 0.02)
            a, b = px + PW / 2, nx - PW / 2
            n = 3
            for i in range(n):
                xa = a + (b - a) * i / n
                xb = a + (b - a) * (i + 1) / n
                hgt = 0.18 + 0.22 * ((k * 7 + i * 3) % 5) / 4
                m.qn([V(xa, ys, ZW0), V(xb, ys, ZW0), V((xa + xb) / 2 + 0.05 * (i - 1), ys, ZW0 + hgt)], W_GLASS, (0, s, 0), [(0, 0), (1, 0), (0.5, 1)])  # noqa: F405
    # number plates on the sides near the nose, each written the right way round
    for s in (-1, 1):
        ys = s * (Y + 0.006)
        xa, xb = X1 - 1.4, X1 - 0.85
        uv = [(0, 0), (1, 0), (1, 1), (0, 1)] if s < 0 else [(1, 0), (0, 0), (0, 1), (1, 1)]
        m.qn([V(xa, ys, 0.55), V(xb, ys, 0.55), V(xb, ys, 0.8), V(xa, ys, 0.8)], W_NUM, (0, s, 0), uv)  # noqa: F405

    # --- the nose (x = X1): below and above the windscreen, its pillars; the destination box
    def end(x, s, r, z_hole0, z_hole1):
        def uv(y, z):
            return ((y * s) / Wd + 0.5, (z - ZS) / (ZT - ZS))
        for (y0, y1, z0, z1) in ((-Y, Y, ZS, z_hole0), (-Y, Y, z_hole1, ZT), (-Y, -Y + 0.14, z_hole0, z_hole1), (Y - 0.14, Y, z_hole0, z_hole1), (-0.05, 0.05, z_hole0, z_hole1)):
            pts = [V(x, y0, z0), V(x, y1, z0), V(x, y1, z1), V(x, y0, z1)]
            m.qn(pts, r, (s, 0, 0), [uv(y0, z0), uv(y1, z0), uv(y1, z1), uv(y0, z1)])
            xi = x - s * 0.04
            m.qn([V(xi, y0, z0), V(xi, y1, z0), V(xi, y1, z1), V(xi, y0, z1)], m.sub(W_INSIDE, y1 - y0, z1 - z0), (-s, 0, 0))  # noqa: F405
    end(X1, 1, W_FRONT, 1.3, 2.45)  # noqa: F405
    end(X0, -1, W_BACK, 1.5, 2.5)  # noqa: F405
    # destination box over the windscreen, proud of the nose; a cracked shard left low in the screen
    m.qn([V(X1 + 0.03, -0.75, 2.52), V(X1 + 0.03, 0.75, 2.52), V(X1 + 0.03, 0.75, 2.86), V(X1 + 0.03, -0.75, 2.86)], W_DEST, (1, 0, 0), [(0, 0), (1, 0), (1, 1), (0, 1)])  # noqa: F405
    m.qn([V(X1 - 0.01, 0.1, 1.3), V(X1 - 0.01, 0.9, 1.3), V(X1 - 0.01, 0.35, 1.72)], W_GLASS, (1, 0, 0), [(0, 0), (1, 0), (0.4, 1)])  # noqa: F405
    m.qn([V(X0 - 0.03, -0.45, 0.9), V(X0 - 0.03, 0.45, 0.9), V(X0 - 0.03, 0.45, 1.2), V(X0 - 0.03, -0.45, 1.2)], W_PLATE, (-1, 0, 0), [(1, 0), (0, 0), (0, 1), (1, 1)])  # noqa: F405
    # bumpers (bare steel), a mirror arm bent back on the kerb side
    m.box(V(X1 + 0.08, 0, 0.5), (0.16, Wd + 0.04, 0.22), W_METAL, seed=1)  # noqa: F405
    m.box(V(X0 - 0.08, 0, 0.5), (0.16, Wd + 0.04, 0.22), W_METAL, seed=2)  # noqa: F405
    m.tube([V(X1 - 0.1, -Y, 2.2), V(X1 + 0.15, -Y - 0.3, 2.3), V(X1 + 0.05, -Y - 0.38, 1.95)], 0.02, 4, W_METAL, caps=False)  # noqa: F405
    m.box(V(X1 + 0.05, -Y - 0.38, 1.82), (0.06, 0.18, 0.28), W_METAL, rot=pk.rot_z(25), seed=3)  # noqa: F405

    # --- the floor inside, and ash heaped on it
    for (xa, xb, ya, yb) in ((X0, DOOR0, -Y, Y), (DOOR0, X1, -Y + 0.35, Y), (DOOR1, X1, -Y, -Y + 0.35)):
        m.qn([V(xa, ya, FLOOR), V(xb, ya, FLOOR), V(xb, yb, FLOOR), V(xa, yb, FLOOR)], m.sub(W_INSIDE, xb - xa, yb - ya), (0, 0, 1))  # noqa: F405
    # the underside (seen past the skirt from across the road): dark steel
    m.qn([V(X0, -Y, ZS), V(X1, -Y, ZS), V(X1, Y, ZS), V(X0, Y, ZS)], W_METAL, (0, 0, -1))  # noqa: F405
    for k, (x, y, sx, sy) in enumerate(((-1.2, 0.3, 1.6, 1.0), (1.8, -0.4, 1.2, 0.8), (-3.6, -0.2, 1.0, 1.1))):
        pts = [V(x + sx / 2 * math.cos(a), y + sy / 2 * math.sin(a), FLOOR + 0.01 + (0.08 if j % 2 else 0.0)) for j, a in enumerate(np.linspace(0, 2 * math.pi, 7)[:-1])]
        m.quad(pts, m.sub(W_ASH, sx, sy), [(0.5 + 0.5 * math.cos(a), 0.5 + 0.5 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 7)[:-1]])  # noqa: F405
    # seat frames, both sides, some gone: a pan and a back of black tube each
    for s in (-1, 1):
        for k in range(9):
            if (k * 5 + (s > 0) * 3) % 7 == 0:
                continue
            x = X0 + 1.1 + 0.95 * k
            if s < 0 and x > DOOR0 - 0.6:
                continue
            yc = s * (Y - 0.5)
            m.box(V(x, yc, FLOOR + 0.42), (0.42, 0.82, 0.05), W_SEAT, seed=k * 2 + (s > 0), skip=('-z',))  # noqa: F405
            m.box(V(x - 0.2, yc, FLOOR + 0.75), (0.05, 0.82, 0.6), W_SEAT, rot=Matrix.Rotation(math.radians(-8 * s if k % 2 else 4), 3, 'Y'), seed=k + 20)  # noqa: F405
            m.box(V(x, yc, FLOOR + 0.2), (0.05, 0.05, 0.4), W_SEAT, seed=k + 40, skip=('+z', '-z'))  # noqa: F405

    # --- the roof: a grid of panels (top and the charred underside), the middle bays fallen
    # in; the ribs that held them sag into the cabin
    NU, NV = 11, 3
    HOLE = {(4, 1), (5, 1), (5, 2), (6, 1)}

    CH = 0.16   # the roof's rounded shoulder: in this far from each side, up this much
    YR = Y - CH

    def rz(u, v):
        y = -YR + 2 * YR * v / NV
        return ZT + 0.1 + 0.06 * (1 - (y / YR) ** 2)

    for s in (-1, 1):
        for k in range(4):
            a, b = X0 + k * L / 4, X0 + (k + 1) * L / 4
            m.qn([V(a, s * Y, ZT), V(b, s * Y, ZT), V(b, s * YR, ZT + 0.1), V(a, s * YR, ZT + 0.1)], m.sub(W_ROOF, b - a, 0.2), (0, s, 1))  # noqa: F405
    for x, s in ((X1, 1), (X0, -1)):
        m.qn([V(x, -Y, ZT), V(x, Y, ZT), V(x, YR, ZT + 0.1), V(x, -YR, ZT + 0.1)], m.sub(W_METAL, Wd, 0.1), (s, 0, 0))  # noqa: F405

    for i in range(NU):
        for j in range(NV):
            if (i, j) in HOLE:
                continue
            xa, xb = X0 + L * i / NU, X0 + L * (i + 1) / NU
            ya, yb = -YR + 2 * YR * j / NV, -YR + 2 * YR * (j + 1) / NV
            pts = [V(xa, ya, rz(i, j)), V(xb, ya, rz(i, j)), V(xb, yb, rz(i, j + 1)), V(xa, yb, rz(i, j + 1))]
            m.qn(pts, W_ROOF, (0, 0, 1), [(i / NU, j / NV), ((i + 1) / NU, j / NV), ((i + 1) / NU, (j + 1) / NV), (i / NU, (j + 1) / NV)])  # noqa: F405
            m.qn([p - V(0, 0, 0.05) for p in pts], m.sub(W_INSIDE, xb - xa, yb - ya), (0, 0, -1))  # noqa: F405
    # the hole's ribs: bent hoops dropping into the cabin
    for x in (X0 + L * 4.5 / NU, X0 + L * 5.5 / NU, X0 + L * 6.4 / NU):
        sag = 0.55 if abs(x - (X0 + L * 5.5 / NU)) < 0.1 else 0.3
        m.tube([V(x, -Y, ZT), V(x, -0.3, ZT - sag * 0.6), V(x + 0.1, 0.4, ZT - sag), V(x, Y, ZT)], 0.03, 4, W_METAL, caps=False)  # noqa: F405
    # a slab of roof skin hanging in through the hole
    hx = X0 + L * 5 / NU
    m.qn([V(hx, -0.35, ZT), V(hx + 0.9, -0.35, ZT), V(hx + 0.8, 0.2, ZT - 0.9), V(hx + 0.1, 0.25, ZT - 1.0)], m.sub(W_ROOF, 0.9, 1.0), (0, -0.7, 0.7))  # noqa: F405
    m.qn([V(hx + 0.1, 0.25, ZT - 1.0), V(hx + 0.8, 0.2, ZT - 0.9), V(hx + 0.9, -0.35, ZT), V(hx, -0.35, ZT)], m.sub(W_INSIDE, 0.9, 1.0), (0, 0.7, -0.7))  # noqa: F405

    # --- the doors: two folding leaves hanging open in the doorway, one off its top hinge
    m.box(V(DOOR0 + 0.2, -Y - 0.1, 1.3), (0.4, 0.03, 1.75), W_METAL, rot=pk.rot_z(-35), seed=5)  # noqa: F405
    m.box(V(DOOR1 - 0.18, -Y - 0.12, 1.2), (0.4, 0.03, 1.65), W_METAL, rot=pk.rot_xyz(6, 0, 40), seed=6)  # noqa: F405
    # the step well
    m.qn([V(DOOR0, -Y, ZS + 0.05), V(DOOR1, -Y, ZS + 0.05), V(DOOR1, -Y + 0.35, ZS + 0.05), V(DOOR0, -Y + 0.35, ZS + 0.05)], m.sub(W_INSIDE, 0.95, 0.35), (0, 0, 1))  # noqa: F405
    m.qn([V(DOOR0, -Y + 0.35, ZS + 0.05), V(DOOR1, -Y + 0.35, ZS + 0.05), V(DOOR1, -Y + 0.35, FLOOR), V(DOOR0, -Y + 0.35, FLOOR)], m.sub(W_INSIDE, 0.95, 0.3), (0, -1, 0))  # noqa: F405

    # --- wheels: melted flat, the rims sitting on what is left (front single, rear dual)
    for a, dual in ((3.75, False), (-2.55, True)):
        for s in (-1, 1):
            yw = s * (Y - 0.2)
            c = V(a, yw, 0.4)
            m.cyl(c - V(0, 0.15, 0), c + V(0, 0.15, 0), 0.47, 10, W_TYRE, caps=True, cap_r=W_TYRE)  # noqa: F405
            # the rim disc on the outside face, proud of the slumped rubber
            ro = c + V(0, s * 0.16, 0.04)
            ring = [ro + V(0.33 * math.cos(2 * math.pi * k / 8), 0, 0.33 * math.sin(2 * math.pi * k / 8)) for k in range(8)]
            ids = [m.vert(q) for q in (ring if s < 0 else ring[::-1])]
            uvs = [m._uv(W_RIM, 0.5 + 0.5 * math.cos(2 * math.pi * k / 8), 0.5 + 0.5 * math.sin(2 * math.pi * k / 8)) for k in range(8)]  # noqa: F405
            m.f.append((ids, uvs if s < 0 else uvs[::-1]))
            # the melted rubber pooled on the road around it
            m.qn([V(a - 0.6, yw - 0.3, 0.012), V(a + 0.6, yw - 0.3, 0.012), V(a + 0.6, yw + 0.3, 0.012), V(a - 0.6, yw + 0.3, 0.012)], m.sub(W_TYRE, 1.2, 0.6), (0, 0, 1))  # noqa: F405
    # ash and debris spilled from the doorway onto the road
    dx = (DOOR0 + DOOR1) / 2
    pts = [V(dx + 0.9 * math.cos(a), -Y - 0.45 + 0.42 * math.sin(a) * (1.4 if math.sin(a) < 0 else 0.6), 0.014) for a in np.linspace(0, 2 * math.pi, 9)[:-1]]
    m.quad(pts, m.sub(W_ASH, 1.8, 0.9), [(0.5 + 0.5 * math.cos(a), 0.5 + 0.5 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 9)[:-1]])  # noqa: F405

    # nose down on the melted front tyres, leaning to the kerb
    Rt = Matrix.Rotation(math.radians(1.1), 3, 'Y') @ Matrix.Rotation(math.radians(1.6), 3, 'X')
    for i, v in enumerate(m.v):
        if v.z > 0.02:
            m.v[i] = Rt @ v + V(0, 0, 0.02)
    cols = [((0, 0, (ZS + ZW0) / 2), (L + 0.3, Wd + 0.05, ZW0 - ZS + 0.6)), ((0, 0, (ZW0 + ZT) / 2 + 0.05), (L, Wd, ZT - ZW0 + 0.1))]
    socks = [('SOCKET_Door', (dx, -Y - 0.5, 0.0)), ('SOCKET_Scuff', (-2.55 - 1.2, -Y - 0.7, 0.0)), ('SOCKET_Roof', (X0 + L * 5.5 / NU, 0.2, ZT))]
    return finish(m, name, mats, cols, coll, socks=socks)


# ---------------------------------------------------------------------------

def door_glass(mats, coll):
    """
    SM_DoorGlass_Street: the glazed light in a tenement street door, the one Leah unlocks at the
    end of 1.3 (set over SM_Tenement_A's painted door, 1.5 cm proud of its recess back, above
    the lock rail). A timber bead round a 0.64 x 0.7 m light; the glass itself is the emit_glass
    part (dark sash glass from the atlas), so a scene can give it a material of its own: 1.3
    puts the street behind her in it, and once the figure (Jump 1, the reflection scare).
    Pivot: the bottom of the bead, centred (base centre). SOCKET_Glass: the glass's centre, on
    its face. No collider: it sits inside the door recess's own (SM_Tenement_A).
    """
    name = 'SM_DoorGlass_Street'
    W, H, B, Dp = 0.64, 0.7, 0.05, 0.03
    m = KMesh(density=48)
    m.use(KIT)  # noqa: F405
    # the bead: four battens, mitred square, proud of the glass
    m.box(V(0, -Dp / 2, B / 2), (W + 2 * B, Dp, B), K_TRIM, seed=1)  # noqa: F405
    m.box(V(0, -Dp / 2, H + 1.5 * B), (W + 2 * B, Dp, B), K_TRIM, seed=2)  # noqa: F405
    m.box(V(-W / 2 - B / 2, -Dp / 2, B + H / 2), (B, Dp, H), K_TRIM, seed=3)  # noqa: F405
    m.box(V(W / 2 + B / 2, -Dp / 2, B + H / 2), (B, Dp, H), K_TRIM, seed=4)  # noqa: F405
    e = KMesh(density=48)
    e.use(KIT)  # noqa: F405
    z0, z1 = B, B + H
    e.qn([V(-W / 2, -0.008, z0), V(W / 2, -0.008, z0), V(W / 2, -0.008, z1), V(-W / 2, -0.008, z1)], K_WIN_A, (0, -1, 0))  # noqa: F405
    emit = e.to_object('emit_glass', mats, coll)
    return finish(m, name, mats, [], coll, socks=[('SOCKET_Glass', (0, -0.008, B + H / 2))], emits=[emit])


# ---------------------------------------------------------------------------
# the chase (2.7): the route of 1.3 with its barriers shifted
# ---------------------------------------------------------------------------

COLLAPSE_HX = 6.5             # half its span: building line to building line across Harlow
COLLAPSE_HY = 1.2             # half the heap's depth along the street
CRAWL_X0, CRAWL_X1 = -2.1, -0.9   # the crawl under the fallen platform (1.2 m wide)
CRAWL_H = 1.25                # its boards' underside: crouched (1.10) passes, standing (1.75) does not
KERB_X = 3.5                  # the road's kerbs (Harlow's road is 7 m): the footways are 0.15 up


def heap_profile(n, top):
    """The heap's face on the side n (-1 the -Y side, +1 the +Y side): (y, z) rows from its toe up."""
    return [(n * 1.45, 0.0), (n * 1.25, 0.6), (n * 1.18, 1.3), (n * 0.75, top)]


def heap_face(m, xa, xb, n, top, rng, z_from=0.0):
    """
    One face of the heap from xa to xb: in strips <= 1.3 m wide, from the toe of broken boards
    and rubble (0..0.6 m, pushed out to 1.45 m), up the slumped tarps and sheets (to 1.3 m) and
    the slope over them to the crest (top(x), 0.75 m back). Each strip its own patch and lean.
    """
    cuts = [xa]
    x = xa
    while x < xb - 1e-6:
        nxt = min(xb, x + 0.8 + 0.5 * rng.random())
        for k in (-KERB_X, KERB_X):
            if x + 1e-6 < k < nxt - 1e-6:
                nxt = k
        cuts.append(nxt)
        x = nxt
    for a, b in zip(cuts, cuts[1:]):
        mid = (a + b) / 2
        base = 0.15 if abs(mid) > KERB_X else 0.0
        pa, pb = heap_profile(n, top(a)), heap_profile(n, top(b))
        jit = [(rng.random() - 0.5) * 0.12 for _ in pa]
        roll = rng.random()
        bands = [(S_RUBBLE, 0), (S_TARP if roll < 0.55 else (S_PLY if roll < 0.85 else S_HOARD), 1), (S_TARP, 2)]  # noqa: F405
        m.use(STREET)  # noqa: F405
        for reg, i in bands:
            (ya0, za0), (ya1, za1) = pa[i], pa[i + 1]
            (yb0, zb0), (yb1, zb1) = pb[i], pb[i + 1]
            za0, zb0 = max(za0, z_from, base if i == 0 else za0), max(zb0, z_from, base if i == 0 else zb0)
            if za1 <= z_from + 1e-6:
                continue
            j0, j1 = n * jit[i], n * jit[i + 1]
            pts = [V(a, ya0 + j0, za0), V(b, yb0 + j0, zb0), V(b, yb1 + j1, zb1), V(a, ya1 + j1, za1)]
            h = max(za1, zb1) - min(za0, zb0)
            rr = m.sub(reg, b - a, min(1.6, max(0.2, h)), rng.random(), rng.random())
            m.qn(pts, rr, (0, n, 0.3 if i == 2 else 0.0))


def scaffold_collapsed(mats, coll):
    """
    The scaffold down Harlow's west footway, collapsed across the street (2.7): its last bays
    sheared off the building and came down, boards, tarps, ply and tubes slumped in a heap 2.4 m
    high from building line to building line (13 m), the long standards still leaning from the
    west wall over it, the netting hanging off them, boards fallen against it. One way through: a
    working platform that came down flat on its transoms and stayed up, a crawl 1.2 m wide and
    CRAWL_H (1.25 m) high under its boards (crouched she is 1.10 m: passable; standing 1.75: not).
    Pivot: the middle of Harlow's road at road level (the footways either side 0.15 up, kerbs
    at x +-3.5); the heap runs across X, its toe 2.9 m deep along Y. The crawl's mouths are at
    x CRAWL_X0..CRAWL_X1, y -+1.2. UCX in tiers that stay inside the slumped faces: the toe
    (+-1.4 m, to 0.6), the body (+-1.15, to 1.3), the crest (+-0.75, to 2.4), either side of the
    crawl; over the crawl its platform (+-1.2, CRAWL_H..1.36) and the crest; nothing in the crawl.
    SOCKET_CrawlIn (-Y mouth), SOCKET_CrawlOut (+Y mouth), both on the road.
    """
    import random
    name = 'SM_Scaffold_Collapsed'
    rng = random.Random(2707)
    m = KMesh(density=40)
    HX = COLLAPSE_HX
    r = 0.024
    crest = [(-HX, 2.65), (-5.4, 2.3), (-4.2, 2.7), (-3.1, 2.45), (-2.1, 2.35), (-0.9, 2.3), (0.4, 2.55),
             (1.6, 2.75), (2.9, 2.4), (4.1, 2.6), (5.3, 2.35), (HX, 2.55)]

    def top(x):
        for (xa, za), (xb, zb) in zip(crest, crest[1:]):
            if xa - 1e-6 <= x <= xb + 1e-6:
                return za + (zb - za) * (x - xa) / (xb - xa)
        return 2.4

    for n in (-1, 1):
        heap_face(m, -HX, CRAWL_X0, n, top, rng)
        heap_face(m, CRAWL_X1, HX, n, top, rng)
        # over the crawl: only the slope, from the platform up
        m.use(STREET)  # noqa: F405
        a, b = CRAWL_X0, CRAWL_X1
        m.qn([V(a, n * 1.2, CRAWL_H + 0.1), V(b, n * 1.2, CRAWL_H + 0.1), V(b, n * 0.75, top(b)), V(a, n * 0.75, top(a))],
             m.sub(S_TARP, 1.2, 1.2, 0.4 + 0.3 * n, 0.5), (0, n, 0.3))  # noqa: F405
        # the toe's ends at the crawl, and the heap's ends at the building lines
        for x, nx in ((CRAWL_X0, 1), (CRAWL_X1, -1)):
            m.qn([V(x, n * 1.2, 0.0), V(x, n * 1.45, 0.0), V(x, n * 1.25, 0.6), V(x, n * 1.2, 0.6)], m.sub(S_RUBBLE, 0.3, 0.6), (nx, 0, 0))  # noqa: F405
            m.qn([V(x, n * 1.2, 0.6), V(x, n * 1.25, 0.6), V(x, n * 1.18, 1.3), V(x, n * 1.2, CRAWL_H)], m.sub(S_RUBBLE, 0.3, 0.7, 0.5), (nx, 0, 0))  # noqa: F405
        for x, nx in ((-HX, -1), (HX, 1)):
            prof = heap_profile(n, top(x))
            for (y0, z0), (y1, z1) in zip(prof, prof[1:]):
                m.qn([V(x, 0, max(z0, 0.15)), V(x, y0, max(z0, 0.15)), V(x, y1, z1), V(x, 0, z1)], m.sub(S_PLY, 1.4, 1.2), (nx, 0, 0))  # noqa: F405
    # the crest: tarp across the top between the faces, sagging in the middle
    m.use(STREET)  # noqa: F405
    xs = [p[0] for p in crest]
    for a, b in zip(xs, xs[1:]):
        sag = 0.15 * rng.random()
        for ya, yb in ((-0.75, 0.0), (0.0, 0.75)):
            za0, zb0 = top(a) - (sag if ya == 0.0 else 0), top(b) - (sag if ya == 0.0 else 0)
            za1, zb1 = top(a) - (sag if yb == 0.0 else 0), top(b) - (sag if yb == 0.0 else 0)
            m.qn([V(a, ya, za0), V(b, ya, zb0), V(b, yb, zb1), V(a, yb, za1)], m.sub(S_TARP, b - a, 0.75, rng.random(), rng.random()), (0, 0, 1))  # noqa: F405
    # the crawl from inside: its walls (tarp, ply and a hoarding sheet on the heap's flanks)
    for x, n, seed in ((CRAWL_X0, 1, 0.2), (CRAWL_X1, -1, 0.7)):
        for k in range(3):
            ya, yb = -1.2 + k * 0.8, -1.2 + (k + 1) * 0.8
            reg = (S_TARP, S_PLY, S_RUBBLE)[(k + int(seed * 10)) % 3]  # noqa: F405
            xx = x + n * 0.03 * ((k + 1) % 2)
            m.qn([V(xx, ya, 0.0), V(xx, yb, 0.0), V(xx, yb, CRAWL_H), V(xx, ya, CRAWL_H)], m.sub(reg, 0.8, CRAWL_H, seed, 0.3 * k), (n, 0, 0))
    # the fallen platform over the crawl: two transoms on the heap either side, boards across
    # them (scaffold boards laid along Y, overhanging both mouths), a toe board hanging off it
    for y in (-1.08, 1.08):
        m.cyl(V(CRAWL_X0 - 0.3, y, CRAWL_H + 0.025), V(CRAWL_X1 + 0.3, y, CRAWL_H + 0.025), r, 5, S_GALV, caps=True)  # noqa: F405
    for k in range(5):
        x = CRAWL_X0 - 0.12 + k * 0.36
        tilt = pk.rot_xyz(x=(rng.random() - 0.5) * 3, y=(rng.random() - 0.5) * 4)
        m.box(V(x, (rng.random() - 0.5) * 0.2, CRAWL_H + 0.08), (0.22, 2.75, 0.05), S_PLANK, rot=tilt, seed=40 + k)  # noqa: F405
    m.box(V((CRAWL_X0 + CRAWL_X1) / 2, -1.36, CRAWL_H + 0.01), (1.5, 0.03, 0.18), S_PLANK, rot=pk.rot_xyz(y=6, x=-12), seed=49)  # noqa: F405
    # the platform's last legs at the crawl's corners, bent
    for x in (CRAWL_X0 + 0.04, CRAWL_X1 - 0.04):
        for y in (-1.08, 1.08):
            m.cyl(V(x + 0.03 * (rng.random() - 0.5), y + 0.05, 0.0), V(x, y, CRAWL_H), r, 5, S_GALV, caps=False)  # noqa: F405
    # the long standards: still tied in up the west wall, leaning across the heap and down into
    # the far side; snapped ledgers and braces stuck out of it at every angle
    for y, z1, x2, z2 in ((-0.5, 3.7, 5.8, 1.1), (0.4, 3.3, 4.9, 1.6), (-0.1, 4.0, 6.2, 1.9), (0.6, 2.95, 2.2, 2.4)):
        m.cyl(V(-HX + 0.05, y, z1), V(x2, y + 0.2 * rng.random(), z2), r, 5, S_GALV, caps=True)  # noqa: F405
    for k in range(16):
        n = -1 if k % 2 == 0 else 1
        x = -HX + 0.6 + rng.random() * (2 * HX - 1.2)
        if CRAWL_X0 - 0.3 < x < CRAWL_X1 + 0.3:
            x += 1.6
        z = 0.5 + rng.random() * 1.6
        y = heap_profile(n, top(x))[2][0] * (1.0 if z < 1.3 else 0.8)
        ln = 1.0 + rng.random() * 1.6
        d = Vector((math.cos(rng.random() * math.pi), n * (0.4 + 0.5 * rng.random()), (rng.random() - 0.35) * 0.9)).normalized()
        p0 = V(x, y - n * 0.3, z) - d * (ln * 0.55)
        p1 = V(x, y - n * 0.3, z) + d * (ln * 0.45)
        if abs(p1.y) > 1.38 and p1.z < 0.62:
            p1.z = 0.62
        if abs(p1.y) > 1.25 and p1.z < 1.3:
            p1.y = math.copysign(min(abs(p1.y), 1.4), p1.y)
        m.cyl(p0, p1, r, 4, S_GALV, caps=True)  # noqa: F405
    # boards fallen against the faces, at their own angles, and couplers loose at the toe
    for k in range(12):
        n = -1 if k % 2 == 0 else 1
        x = -HX + 0.5 + rng.random() * (2 * HX - 1.0)
        if CRAWL_X0 - 0.4 < x < CRAWL_X1 + 0.4:
            x = CRAWL_X1 + 0.6 + rng.random() * 2
        lean = 14 + rng.random() * 16
        R = pk.rot_xyz(x=n * lean, y=(rng.random() - 0.5) * 40)
        c = V(x, n * 1.34, 0.9)
        m.box(c, (0.22, 0.04, 1.9), S_PLANK, rot=R, seed=100 + k)  # noqa: F405
    for x, y in ((-2.7, -1.6), (-0.4, -1.7), (1.2, 1.65), (-2.9, 1.55), (2.4, -1.55)):
        m.box(V(x, y, 0.035), (0.09, 0.07, 0.07), S_GALV, rot=pk.rot_z(rng.random() * 90), seed=int(x * 10))  # noqa: F405
    # the netting off the standards, torn, hanging down the slope
    m.use(CUT)  # noqa: F405
    for xa, xb, za, zb, n in ((-6.3, -3.3, 1.5, 3.4, -1), (1.1, 3.9, 1.4, 2.95, -1), (-4.4, -2.3, 1.5, 3.0, 1)):
        y0, y1 = n * 1.22, n * 0.55
        m.qn([V(xa, y0, za), V(xb, y0, za + 0.1), V(xb, y1, zb), V(xa, y1, zb + 0.15)], cut(C_NET), (0, n, 0.3), [(0, 0), (1.0, 0), (1.0, 0.9), (0, 0.9)])  # noqa: F405
    cols = []
    for xa, xb in ((-HX, CRAWL_X0), (CRAWL_X1, HX)):
        cx, w = (xa + xb) / 2, xb - xa
        cols += [((cx, 0, 0.3), (w, 2.8, 0.6)), ((cx, 0, 0.95), (w, 2.3, 0.7)), ((cx, 0, 1.85), (w, 1.5, 1.1))]
    cx, w = (CRAWL_X0 + CRAWL_X1) / 2, CRAWL_X1 - CRAWL_X0
    cols += [((cx, 0, (CRAWL_H + 1.36) / 2), (w, 2.4, 1.36 - CRAWL_H)), ((cx, 0, (1.36 + 2.4) / 2), (w, 1.5, 2.4 - 1.36))]
    return finish(m, name, mats, cols, coll, socks=[('SOCKET_CrawlIn', (cx, -1.2, 0.0)), ('SOCKET_CrawlOut', (cx, 1.2, 0.0))])


TEAR_X0, TEAR_X1, TEAR_H = 0.08, 0.83, 1.9   # SM_Fence_Torn: the gap cut through the mesh


def fence_torn(mats, coll):
    """
    SM_Fence_ChainLink with its mesh cut and peeled back (2.7: the lot's fence, now the only way
    through): the cut runs up the middle stile and along under the top rail, the flap folded
    out and back flat against the panel beside it, the bottom rail sawn through. The gap is
    TEAR_X0..TEAR_X1 (0.75 m) by TEAR_H (1.9 m): a squeeze, but she passes standing. Pivot,
    feet and frame as SM_Fence_ChainLink; the gap's sides and the flap's fold are on -Y (the
    street). UCX: the panel either side of the gap, the mesh over it, the folded flap, the feet.
    SOCKET_Squeeze: the gap's middle at ground level.
    """
    name = 'SM_Fence_Torn'
    m = KMesh(density=40)
    m.use(STREET)  # noqa: F405
    L, H = 3.0, 2.15
    for x in (-L / 2, L / 2):
        m.cyl(V(x, 0, 0.12), V(x, 0, H), 0.025, 6, S_GALV, caps=True)  # noqa: F405
        m.use(KIT)  # noqa: F405
        m.box(V(x, 0, 0.07), (0.6, 0.22, 0.14), K_CONCRETE, seed=int(x * 10))  # noqa: F405
        m.use(STREET)  # noqa: F405
    m.cyl(V(-L / 2, 0, H - 0.03), V(L / 2, 0, H - 0.03), 0.018, 5, S_GALV, caps=False)  # noqa: F405
    # the bottom rail, sawn at both sides of the gap, the cut ends bent down
    m.cyl(V(-L / 2, 0, 0.15), V(TEAR_X0 - 0.02, 0, 0.15), 0.018, 5, S_GALV, caps=True)  # noqa: F405
    m.cyl(V(TEAR_X0 - 0.02, 0, 0.15), V(TEAR_X0 + 0.1, -0.05, 0.05), 0.018, 5, S_GALV, caps=True)  # noqa: F405
    m.cyl(V(TEAR_X1 + 0.02, 0, 0.15), V(L / 2, 0, 0.15), 0.018, 5, S_GALV, caps=True)  # noqa: F405
    m.cyl(V(TEAR_X1 + 0.02, 0, 0.15), V(TEAR_X1 - 0.08, -0.06, 0.04), 0.018, 5, S_GALV, caps=True)  # noqa: F405
    m.box(V(0, 0, H / 2), (0.02, 0.02, H - 0.2), S_GALV, seed=1)  # noqa: F405
    for x in (-L / 2 + 0.06, L / 2 - 0.06):
        m.box(V(x, 0, H + 0.02), (0.05, 0.05, 0.06), S_GALV, seed=int(x * 7))  # noqa: F405
    m.use(CUT)  # noqa: F405
    ch = cut(C_CHAIN)  # noqa: F405
    m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), -L / 2, TEAR_X0, 0.16, H - 0.04, ch, 1.25, 1.25, n=(0, -1, 0))
    m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), TEAR_X1, L / 2, 0.16, H - 0.04, ch, 1.25, 1.25, n=(0, -1, 0))
    m.trect((0, 0, 0), (1, 0, 0), (0, 0, 1), TEAR_X0, TEAR_X1, TEAR_H, H - 0.04, ch, 1.25, 1.25, n=(0, -1, 0))
    # the flap: the cut mesh folded out round the stile at TEAR_X1 and back along the panel
    # (two leaves, creased), its free edge curling off the ground
    w = TEAR_X1 - TEAR_X0
    a1 = V(TEAR_X1, 0, 0.16)
    a2 = V(TEAR_X1, 0, TEAR_H)
    k1 = V(TEAR_X1 + 0.12, -0.2, 0.2)
    k2 = V(TEAR_X1 + 0.1, -0.22, TEAR_H - 0.05)
    e1 = V(TEAR_X1 + w * 0.92, -0.12, 0.32)
    e2 = V(TEAR_X1 + w * 0.88, -0.16, TEAR_H - 0.18)
    m.qn([a1, k1, k2, a2], ch, (0, -1, 0), [(0, 0), (0.25 / 1.25 * 2, 0), (0.25 / 1.25 * 2, 1), (0, 1)])
    m.qn([k1, e1, e2, k2], ch, (0, -1, 0), [(0, 0), (0.6, 0), (0.6, 1), (0, 1)])
    cols = [((( -L / 2 + TEAR_X0) / 2, 0, H / 2), (TEAR_X0 + L / 2, 0.1, H)),
            (((TEAR_X1 + L / 2) / 2, 0, H / 2), (L / 2 - TEAR_X1, 0.1, H)),
            (((TEAR_X0 + TEAR_X1) / 2, 0, (TEAR_H + H) / 2), (TEAR_X1 - TEAR_X0, 0.1, H - TEAR_H)),
            (((TEAR_X1 + e1.x) / 2, -0.13, TEAR_H / 2), (e1.x - TEAR_X1, 0.18, TEAR_H)),
            ((-L / 2, 0, 0.07), (0.6, 0.22, 0.14)), ((L / 2, 0, 0.07), (0.6, 0.22, 0.14))]
    return finish(m, name, mats, cols, coll, socks=[('SOCKET_Squeeze', ((TEAR_X0 + TEAR_X1) / 2, 0, 0))])


def barrier_police(mats, coll):
    """
    A police barricade panel (2.7: the cordon across Cutler at the burned bus): a 2.6 m steel
    frame on splayed feet, three red-and-white boards, the CLOSED plate, Halcyon's curfew notice
    cable-tied on, a beacon on the right-hand post (emit_beacon: the scene's turning light;
    SOCKET_Beacon). Panels butt end to end at 2.6 m. UCX: the panel (1.15 m: too high to step,
    nothing to see through) and its feet.
    """
    name = 'SM_Barrier_Police'
    m = KMesh(density=40)
    m.use(STREET)  # noqa: F405
    L, H = 2.6, 1.15
    for x in (-L / 2 + 0.06, L / 2 - 0.06):
        m.box(V(x, 0, (H + 0.06) / 2), (0.05, 0.05, H - 0.06), S_GALV, seed=int(x * 10))  # noqa: F405
        m.box(V(x, 0, 0.03), (0.07, 0.8, 0.06), S_GALV, seed=int(x * 10) + 1)  # noqa: F405
        m.tube([V(x, -0.36, 0.05), V(x, 0, 0.46), V(x, 0.36, 0.05)], 0.015, 4, S_GALV, caps=False)  # noqa: F405
    rw = (S_BARRIER[0], S_BARRIER[1] + 16, S_BARRIER[2], S_BARRIER[3])  # noqa: F405
    for z0, z1, seed in ((0.14, 0.36, 1), (0.5, 0.72, 2), (0.88, 1.12, 3)):
        for i, (xa, xb) in enumerate(((-L / 2 + 0.09, 0.0), (0.0, L / 2 - 0.09))):
            m.box(V((xa + xb) / 2, 0, (z0 + z1) / 2), (xb - xa, 0.025, z1 - z0), {'-y': rw, '+y': rw, '+x': S_GALV, '-x': S_GALV, '+z': S_GALV, '-z': S_GALV}, by_size=False, seed=seed * 3 + i)  # noqa: F405
    plate = (S_BARRIER[0], S_BARRIER[1], S_BARRIER[2], S_BARRIER[1] + 16)  # noqa: F405
    for y, n in ((-0.016, -1), (0.016, 1)):
        m.qn([V(-0.55, y, 0.47), V(0.55, y, 0.47), V(0.55, y, 0.75), V(-0.55, y, 0.75)], plate, (0, n, 0))
    m.use(SIGNS)  # noqa: F405
    poster_quad(m, 0.85, 0.74, 0.3, 0.45, G_NOTICE, y=-0.02, tilt=0.04)  # noqa: F405
    m.use(STREET)  # noqa: F405
    bx = L / 2 - 0.06
    m.cyl(V(bx, 0, H), V(bx, 0, H + 0.05), 0.055, 6, S_GALV, caps=True)  # noqa: F405
    e = KMesh(density=40)
    e.use(STREET)  # noqa: F405
    e.cyl(V(bx, 0, H + 0.05), V(bx, 0, H + 0.16), 0.045, 6, S_CONE, caps=True, r1=0.03)  # noqa: F405
    beacon = e.to_object('emit_beacon', mats, coll)
    cols = [((0, 0, H / 2), (L, 0.1, H)), ((-L / 2 + 0.06, 0, 0.03), (0.08, 0.8, 0.06)), ((L / 2 - 0.06, 0, 0.03), (0.08, 0.8, 0.06))]
    return finish(m, name, mats, cols, coll, socks=[('SOCKET_Beacon', (bx, 0, H + 0.1))], emits=[beacon])


LOT_WALL_L = 10.0
LOT_WALL_T = 0.3
LOT_NOTCH = (1.0, 2.0)        # the vault: the wall knocked down to 0.85 m along this stretch of X
LOT_NOTCH_H = 0.85


def lot_wall(mats, coll):
    """
    The lot's old party wall (2.7): a brick wall 10 m long, 0.3 thick, its coping long gone,
    the top broken to between 1.0 and 1.2 m (too high to step, too low to stop a vault), knocked
    down to LOT_NOTCH_H (0.85 m) along LOT_NOTCH where the bricks lie on both sides: the vault.
    A crate tipped at its foot. Pivot: the middle of its foot; the wall runs along X, faces -Y
    and +Y. UCX: each stretch of wall at its own broken height, the crate. SOCKET_Vault: the
    notch's middle on the wall top.
    """
    import random
    name = 'SM_LotWall'
    rng = random.Random(2717)
    m = KMesh(density=40)
    m.use(KIT)  # noqa: F405
    L, T = LOT_WALL_L, LOT_WALL_T
    edges = [-L / 2, -4.1, -3.0, -2.2, -1.1, 0.0, LOT_NOTCH[0], LOT_NOTCH[1], 2.9, 3.8, L / 2]
    tops = [1.12, 1.04, 1.18, 1.08, 1.0, 1.06, LOT_NOTCH_H, 1.02, 1.16, 1.1]
    cols = []
    for i, ((a, b), h) in enumerate(zip(zip(edges, edges[1:]), tops)):
        m.box(V((a + b) / 2, 0, h / 2), (b - a, T, h), {'-y': K_BRICK, '+y': K_BRICK, '+x': K_BRICK, '-x': K_BRICK, '+z': K_REVEAL, '-z': K_BRICK}, skip=('-z',), seed=60 + i)  # noqa: F405
        cols.append((((a + b) / 2, 0, h / 2), (b - a, T, h)))
        # a few loose bricks still sitting on the broken top
        if i % 2 == 0 and i != 6:
            x = a + (b - a) * (0.3 + 0.4 * rng.random())
            m.box(V(x, 0.02, h + 0.035), (0.22, 0.1, 0.07), K_REVEAL, rot=pk.rot_z(rng.random() * 20 - 10), seed=80 + i)  # noqa: F405
    # the knocked-down bricks either side of the notch, low (under a step)
    for k in range(9):
        side = -1 if k % 2 else 1
        x = LOT_NOTCH[0] + rng.random() * (LOT_NOTCH[1] - LOT_NOTCH[0])
        y = side * (0.25 + 0.5 * rng.random())
        m.box(V(x, y, 0.035), (0.22, 0.1, 0.07), K_REVEAL, rot=pk.rot_z(rng.random() * 180), seed=90 + k)  # noqa: F405
    # a crate tipped at the wall's foot, clear of the notch
    m.use(STREET)  # noqa: F405
    m.box(V(2.75, -0.42, 0.17), (0.5, 0.36, 0.34), S_BIN, rot=pk.rot_z(14), seed=99)  # noqa: F405
    cols.append(((2.75, -0.42, 0.15), (0.5, 0.36, 0.3), pk.rot_z(14)))
    cx = (LOT_NOTCH[0] + LOT_NOTCH[1]) / 2
    return finish(m, name, mats, cols, coll, socks=[('SOCKET_Vault', (cx, 0, LOT_NOTCH_H))])


def floodlight(mats, coll):
    """
    An old halogen floodlight on a wall bracket (2.7: Okoye's floodlights, blazing at the end of
    the street): a wall plate, an arm out 0.4 m, a yoke, the finned housing tipped 35 degrees
    down, a wire guard over the lens; its cable down the wall in clips. The lens is emit_lamp
    (the scene's light); SOCKET_Light just in front of it, on its axis. Pivot: the wall plate's
    centre on the wall (the building line); it reaches out -Y. No UCX (over head height).
    """
    name = 'SM_Floodlight'
    m = KMesh(density=80)
    m.use(KIT)  # noqa: F405
    m.box(V(0, -0.015, 0), (0.16, 0.03, 0.24), K_IRON, seed=1)  # noqa: F405
    for z in (-0.08, 0.08):
        m.cyl(V(-0.05, -0.03, z), V(-0.05, -0.04, z), 0.012, 4, K_IRON, caps=True)  # noqa: F405
        m.cyl(V(0.05, -0.03, z), V(0.05, -0.04, z), 0.012, 4, K_IRON, caps=True)  # noqa: F405
    m.tube([V(0, -0.03, 0.0), V(0, -0.3, 0.02), V(0, -0.4, 0.02)], 0.022, 5, K_IRON, caps=True)  # noqa: F405
    tilt = pk.rot_xyz(x=35)
    c = V(0, -0.5, -0.02)
    # the yoke: a U either side of the housing, pinned at its middle
    for s in (-1, 1):
        m.tube([V(0, -0.4, 0.02), V(s * 0.25, -0.42, 0.02), c + V(s * 0.25, 0, 0)], 0.012, 4, K_IRON, caps=True)  # noqa: F405
    m.use(STREET)  # noqa: F405
    m.box(c, (0.44, 0.16, 0.32), {'-y': S_GREEN, '+y': S_GREEN, '+x': S_GREEN, '-x': S_GREEN, '+z': S_GREEN, '-z': S_GREEN}, rot=tilt, seed=3)  # noqa: F405
    # heat fins on its back, a bezel round the lens
    for k in range(4):
        m.box(c + tilt @ V(-0.15 + k * 0.1, 0.1, 0), (0.015, 0.05, 0.28), S_GREEN, rot=tilt, seed=10 + k)  # noqa: F405
    for x0, x1, z0, z1 in ((-0.22, 0.22, 0.13, 0.16), (-0.22, 0.22, -0.16, -0.13), (-0.22, -0.19, -0.13, 0.13), (0.19, 0.22, -0.13, 0.13)):
        m.box(c + tilt @ V((x0 + x1) / 2, -0.09, (z0 + z1) / 2), (x1 - x0, 0.03, z1 - z0), S_GALV, rot=tilt, seed=int(z0 * 100))  # noqa: F405
    # the wire guard: three bars across the lens
    for z in (-0.06, 0.0, 0.06):
        m.cyl(c + tilt @ V(-0.2, -0.115, z), c + tilt @ V(0.2, -0.115, z), 0.005, 3, S_GALV, caps=False)  # noqa: F405
    # the cable down the wall
    m.use(KIT)  # noqa: F405
    m.tube([c + tilt @ V(0.1, 0.1, -0.12), V(0.1, -0.05, -0.2), V(0.1, -0.012, -0.32), V(0.1, -0.012, -1.1)], 0.01, 4, K_DARK, caps=True)  # noqa: F405
    e = KMesh(density=80)
    e.use(STREET)  # noqa: F405
    lens = (S_LAMPHEAD[0] + 2, S_LAMPHEAD[1], S_LAMPHEAD[2] - 2, S_LAMPHEAD[1] + 12)  # noqa: F405
    pts = [c + tilt @ V(x, -0.096, z) for x, z in ((-0.19, -0.13), (0.19, -0.13), (0.19, 0.13), (-0.19, 0.13))]
    e.qn(pts, lens, tuple(tilt @ V(0, -1, 0)))
    emit = e.to_object('emit_lamp', mats, coll)
    sock = c + tilt @ V(0, -0.2, 0)
    return finish(m, name, mats, [], coll, socks=[('SOCKET_Light', tuple(sock))], emits=[emit])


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
    lambda M, C: bus_burned(M, C),
    lambda M, C: door_glass(M, C),
    lambda M, C: okoye_repair(M, C, open_=True),
    lambda M, C: scaffold_collapsed(M, C),
    lambda M, C: fence_torn(M, C),
    lambda M, C: barrier_police(M, C),
    lambda M, C: lot_wall(M, C),
    lambda M, C: floodlight(M, C),
    *[(lambda k: (lambda M, C: business(M, C, k)))(k) for k in cf.SHOPS],
    *[(lambda k: (lambda M, C: tenement_x(M, C, k)))(k) for k in cf.TENEMENTS],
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
    pk.plain_names(objs)  # no Blender .001 suffix on a socket or emit part
    for o in bpy.context.view_layer.objects:
        o.select_set(o in objs)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
        export_texcoords=True, export_normals=True, export_vertex_color='ACTIVE', export_attributes=False,
        export_extras=False, export_skins=False, export_animations=False, export_image_format='AUTO',
        export_materials='EXPORT', export_morph=False, export_tangents=False,
    )
    pk.finish_glb(path)  # atlases shared by URI, names checked (art/lib/glbkit.py)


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
            ca.paint_cutout(os.path.join(ROOT, 'art/textures/T_CityCutout_D.png')),
            ca.paint_wreck(os.path.join(ROOT, 'art/textures/T_CityWreck_D.png')),
            ca.paint_shop(os.path.join(ROOT, 'art/textures/T_CityShop_D.png')),
            cfp.paint_fronts(os.path.join(ROOT, 'art/textures/T_CityFronts_D.png'))]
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
