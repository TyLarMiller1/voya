"""
The city's life kit (Phase 8: "beef up the world and the characters living in it"): what
people leave on a street they no longer look after. Dressing for the city kit's blocks
(art/props/build_city_kit.py), laid by art/sets/city_life.py into sets.json `main_street_life`
and `curfew_life`:

    <blender python> art/props/build_city_life.py            # every piece (~20 s)
    <blender python> art/props/build_city_life.py -- only=SM_Life_BagPile,SM_Life_Laundry

Two 512 px atlases (the sharp late-PS2 picture reads them; AO in the `Col` vertex colour):
  M_CityLife     T_CityLife_D      shop displays behind glass, awning canvas, plywood, bin bags,
                                   wet cardboard, a mattress, AC units, dishes, pigeons, cable,
                                   crates, meter boxes, a dumped set, a pavement grate, the blade sign
  M_CityLifeCut  T_CityLifeCut_D   (RGBA, alpha-tested: glTF alphaMode MASK) posters pasted over
                                   posters and torn, litter, wet newspaper, rust and damp runs,
                                   oil, washing on a line, Unity Night bunting, weeds

Frames (metres, Z up, front faces -Y as everywhere in the kit):
  - ground pieces: pivot at the base centre.
  - wall pieces (AC unit, dish, plywood, posters, runs, display, awning, meter, laundry, sign):
    pivot ON the wall plane (y = 0) at the piece's bottom centre, the piece out toward -Y.
  - spans (cables, bunting): pivot at one end's fixing on the wall plane, the span along -Y to
    the far wall SPAN m away (scale Y to the street).
Collision: UCX_ boxes only on what stops a body (the bag pile, the crates, the mattress, the
dumped set); paper, runs and pigeons have none.
Mesh names the game relies on: SM_Life_BladeSign's `emit_steady` and `emit_flicker` (its lit
letters: the scene gives the second a stuttering material), SM_Life_SteamGrate's SOCKET_Steam.

Unreal: SM_ static meshes under props/city/ (FBX twins, read back by
charkit.assert_fbx_unreal_prop), M_CityLife / M_CityLifeCut (masked, two sided).
Source: art/source/SM_CityLife.blend.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'lib'))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402
import propkit as pk  # noqa: E402
import charkit as ck  # noqa: E402
from citykit_atlas import Canvas, ROOT, halcyon_sun, poster, suit_figure  # noqa: E402

N = 512
KIT, CUT = 0, 1
MAT_NAMES = ['M_CityLife', 'M_CityLifeCut']
TEX_NAMES = ['T_CityLife_D', 'T_CityLifeCut_D']
SPAN = 13.0   # building line to building line across a 7 m road and two 3 m footways

# ---- T_CityLife_D regions (x0, y0, x1, y1), rows bottom-up ----
L_DISP_A = (0, 384, 256, 512)     # the grocer's window: ration shelves, mostly bare
L_DISP_B = (256, 384, 512, 512)   # the pawnbroker's: sets, radios, a guitar, tickets
L_DISP_C = (0, 256, 256, 384)     # the laundrette's: machines, one turning, a figure waiting
L_AWNING = (256, 256, 512, 384)   # striped canvas, faded, mildew
L_PLY_A = (0, 128, 96, 256)       # a plywood sheet over a window, sprayed X
L_PLY_B = (96, 128, 192, 256)     # another: two half sheets, a gap, a pasted notice
L_BAG = (192, 128, 320, 256)      # bin-bag plastic
L_CARD = (320, 128, 448, 256)     # wet cardboard, tape, print
L_MATTRESS = (448, 128, 512, 256)
L_AC = (0, 64, 64, 128)           # an AC unit's grille
L_ACSIDE = (64, 64, 128, 128)     # its casing
L_DISH = (128, 64, 192, 128)
L_METAL = (192, 64, 256, 128)     # galvanised bracketry, rust
L_PIGEON = (256, 64, 320, 128)
L_CABLE = (320, 64, 352, 128)
L_CRATE = (352, 64, 416, 128)
L_METER = (416, 64, 512, 128)     # a meter cupboard's door (left 64) and conduit (right 32)
L_GRATE = (0, 0, 64, 64)
L_PAPER = (64, 0, 128, 64)        # a bale of wet newspaper
L_TVFRONT = (128, 0, 192, 64)     # a dumped flat panel: the glass smashed
L_TVSIDE = (192, 0, 256, 64)
L_SIGNBOX = (256, 0, 320, 64)     # the blade sign's box, enamel, rust
L_SIGN_ON = (320, 0, 384, 64)     # its lit letters (ROOMS), drawn by the emit parts
L_DARK = (384, 0, 400, 16)

# ---- T_CityLifeCut_D regions ----
X_POSTERS_A = (0, 320, 256, 512)    # 2.4 x 1.8 m of wall: posters over posters, torn
X_POSTERS_B = (256, 320, 512, 512)
X_LITTER_A = (0, 192, 128, 320)     # 1.6 m square of blown paper and cans
X_LITTER_B = (128, 192, 256, 320)
X_LEAFLETS = (256, 192, 384, 320)   # Halcyon handbills dropped in a drift
X_NEWS = (384, 192, 512, 320)       # newspaper sheets gone to pulp
X_RUN_A = (0, 0, 64, 192)           # rust and damp runs down a wall, 0.8 x 2.4 m
X_RUN_B = (64, 0, 128, 192)
X_OIL = (128, 64, 256, 192)         # an oil and damp patch on the ground, 2 m square
X_CLOTHES = (256, 64, 512, 192)     # six grey garments, 42 texels each
X_BUNTING = (128, 0, 384, 64)       # eight pennants, UNITY NIGHT, sun-bleached
X_WEEDS = (384, 0, 512, 64)         # weeds at a wall's foot


def V(x, y, z):
    return Vector((x, y, z))


class KMesh(pk.PMesh):
    """propkit.PMesh whose faces remember their atlas (material slot)."""

    def __init__(self, density=110.0):
        super().__init__(atlas=N, density=density)
        self.fm = []
        self.cur = KIT

    def use(self, slot):
        self.sync()
        self.cur = slot
        return self

    def sync(self):
        while len(self.fm) < len(self.f):
            self.fm.append(self.cur)

    def qn(self, pts, r, n, uvs=None):
        """A quad (or tri) whose winding is fixed so its normal points along n."""
        p = [Vector(x) for x in pts]
        if (p[1] - p[0]).cross(p[2] - p[0]).dot(Vector(n)) < 0:
            p = p[::-1]
            uvs = (uvs if uvs is not None else [(0, 0), (1, 0), (1, 1), (0, 1)][: len(p)])[::-1]
        return self.quad(p, r, uvs)

    def card(self, x0, x1, z0, z1, y, r, n=(0, -1, 0)):
        """A wall card facing -Y at depth y, the region mapped whole."""
        return self.qn([V(x0, y, z0), V(x1, y, z0), V(x1, y, z1), V(x0, y, z1)], r, n, [(0, 0), (1, 0), (1, 1), (0, 1)])

    def to_object(self, name, mats, collection=None):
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


def socket(name, at, parent, coll):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = 'PLAIN_AXES'
    e.empty_display_size = 0.1
    coll.objects.link(e)
    e.parent = parent
    e.location = Vector(at)
    return e


def finish(m, name, mats, cols, coll, socks=(), emits=()):
    ob = m.to_object(name, mats, coll)
    cobs = pk.ucx(name, cols, coll)
    for e in emits:
        e.parent = ob
    return ob, cobs, list(emits), [socket(n, at, ob, coll) for n, at in socks]


# ---------------------------------------------------------------------------
# painting
# ---------------------------------------------------------------------------

def shade_rows(p, r, lo, hi):
    """A vertical value ramp over a region (bottom lo .. top hi)."""
    R = p.reg(r)
    h = R.shape[0]
    R *= np.linspace(lo, hi, h, dtype=np.float32)[:, None, None]


def display_base(p, r, wall, floor):
    """A shop seen through dirty glass: back wall, floor band, the glass's grime and a dull reflection of the sky."""
    w, h = r[2] - r[0], r[3] - r[1]
    p.fill(r, wall)
    p.rect(r, 0, 0, w, 14, floor)
    shade_rows(p, r, 0.75, 1.05)
    p.mottle(r, 24, 0.08, steps=4)
    return w, h


def display_glass(p, r):
    """The glass in front of it all: a grey veil at the top (the sky's reflection), runs, hand marks, tape."""
    w, h = r[2] - r[0], r[3] - r[1]
    R = p.reg(r)
    veil = np.clip((np.arange(h) - h * 0.45) / (h * 0.55), 0, 1) ** 1.5 * 0.38
    R[:] = R * (1 - veil[:, None, None]) + p.hex('#8f979a') * veil[:, None, None]
    p.runs(r, 0, w, h - 1, 14, (20, 90), '#6f7370', 0.22)
    p.speckle(r, 260, '#5c5f5a', 0.35)
    p.stain(r, w * 0.2, h * 0.35, 18, 12, '#7d827e', 0.2, 0.9, 0.5)
    p.frame(r, 0, 0, w, h, '#1c1a18', 3, 0.9)
    p.rect(r, w // 2 - 1, 0, w // 2 + 2, h, '#1c1a18', 0.9)   # the glazing bar
    p.grain(r, 0.05)


def shelf(p, r, x0, x1, y, col='#4a3f33'):
    p.rect(r, x0, y, x1, y + 3, col)
    p.rect(r, x0, y - 2, x1, y, '#15120f', 0.6)


def paint_kit(path):
    p = Canvas(N, seed=8101, base=(0.3, 0.3, 0.3))
    rng = p.rng

    # --- the grocer: three shelves, a handful of tins spaced out to look like more, a ration card
    r = L_DISP_A
    w, h = display_base(p, r, '#5b5a4c', '#2d2a25')
    for y in (30, 60, 90):
        shelf(p, r, 8, w - 8, y)
    tins = ['#7c3b2c', '#8a7a3a', '#4a5a6a', '#6f6a5e', '#3d5a44']
    for y in (33, 63, 93):
        x = 12
        while x < w - 20:
            if rng.random() < 0.38:
                tw, th = int(7 + rng.random() * 4), int(10 + rng.random() * 8)
                c = tins[int(rng.random() * len(tins))]
                p.rect(r, x, y, x + tw, y + th, c)
                p.rect(r, x, y + th // 2 - 2, x + tw, y + th // 2 + 2, '#c9c2a8', 0.8)   # the label
                p.rect(r, x, y, x + 1, y + th, '#1a1714', 0.4)
                x += tw + 2
            else:
                x += int(8 + rng.random() * 16)
    # the card: RATION / BOOKS / ONLY, and a hand-lettered NO BREAD
    p.rect(r, 150, 20, 206, 58, '#cfc8ae')
    for t, ty in (('RATION', h - 56), ('BOOKS', h - 46), ('ONLY', h - 36)):
        p.sign_text(r, 152 + (52 - p.sign_width(t, bold=False)) // 2, ty, t, '#2a2420', bold=False)
    p.rect(r, 30, 14, 76, 30, '#b9b29a')
    p.text(r, 33, h - 27, 'NO BREAD', '#5a1e1a')
    display_glass(p, r)

    # --- the pawnbroker: sets nobody redeemed, each with its ticket; one still holding snow
    r = L_DISP_B
    w, h = display_base(p, r, '#4d4038', '#231e1b')
    shelf(p, r, 6, w - 6, 62)
    x = 12
    for k in range(5):
        tw, th = (38, 34) if k % 2 == 0 else (30, 26)
        yb = 14 if k < 3 else 65
        xx = 12 + (k % 3) * 46 + (20 if k >= 3 else 0)
        # 2017: flat panels, a thin black bezel on a foot (the script is set in 2017 from 1.1 on)
        p.rect(r, xx + tw // 2 - 5, yb, xx + tw // 2 + 5, yb + 3, '#1c1d1f')
        p.rect(r, xx, yb + 3, xx + tw, yb + th, ['#1a1b1d', '#26272a', '#141516'][k % 3])
        p.rect(r, xx + 2, yb + 5, xx + tw - 2, yb + th - 2, '#0d0f12')
        if k == 1:
            sn = rng.random((th - 7, tw - 4)).astype(np.float32) * 0.5 + 0.35
            p.reg(r)[yb + 5:yb + th - 2, xx + 2:xx + tw - 2] = sn[:, :, None] * np.array([0.78, 0.84, 0.9], np.float32)
        p.rect(r, xx + 4, yb + th, xx + 14, yb + th + 7, '#d8d0b0')   # the pawn ticket
    # a guitar hung on the back wall, a row of watches on a card, the three balls
    p.rect(r, 196, 40, 202, 104, '#3a2a1c')
    p.stain(r, 199, 38, 13, 17, '#7a4a22', 0.95, 0.8, 0.12)
    p.rect(r, 212, 70, 246, 100, '#22262c')
    for i in range(4):
        for j in range(2):
            p.rect(r, 216 + i * 8, 75 + j * 12, 220 + i * 8, 79 + j * 12, '#b9a56a')
    for cx in (222, 232, 242):
        p.stain(r, cx, 112 if cx != 232 else 106, 4, 4, '#a8862c', 1.0, 0.8, 0.05)
    p.rect(r, 150, 16, 190, 34, '#d2caa8')
    p.text(r, 153, h - 31, 'WE BUY', '#2a2420')
    p.text(r, 156, h - 23, 'SUITS', '#6a1e1a')
    display_glass(p, r)

    # --- the laundrette: a row of machines, one drum turning, a suited figure on the bench
    r = L_DISP_C
    w, h = display_base(p, r, '#6a6f68', '#2c2e2c')
    p.rect(r, 0, 14, w, 20, '#8b8d84')
    for k in range(5):
        x0 = 10 + k * 36
        p.rect(r, x0, 20, x0 + 32, 70, '#b5b7ae')
        p.rect(r, x0, 62, x0 + 32, 70, '#8d9088')
        p.stain(r, x0 + 16, 40, 11, 11, '#15181a' if k != 2 else '#3a4650', 1.0, 0.6, 0.06)
        p.frame(r, x0, 20, x0 + 32, 70, '#55574f', 1, 0.8)
        if k == 4:
            p.rect(r, x0 + 6, 46, x0 + 26, 58, '#d8d2b4')
            p.text(r, x0 + 8, h - 56, 'OUT', '#5a1e1a')
    p.runs(r, 10, 190, 20, 8, (4, 14), '#5a4a3a', 0.5)
    suit_figure(p, r, 224, 14, 6.5, body='#1d2128')
    p.rect(r, 204, 14, 246, 22, '#3a3026')   # the bench
    p.rect(r, 196, 84, 250, 108, '#cfc9b0')
    for t, ty in (('LAST WASH', h - 104), ('BEFORE DUSK', h - 95)):
        p.text(r, 198, ty, t, '#2a2420', adv=5) if len(t) > 9 else p.text(r, 200, ty, t, '#2a2420')
    display_glass(p, r)

    # --- awning canvas: broad faded stripes, mildew bloom from the valance up, bird lime
    r = L_AWNING
    p.fill(r, '#8d8572')
    p.stripes(r, 32, 16, '#5a3a34', 0.75)
    p.mottle(r, 30, 0.14, steps=5)
    shade_rows(p, r, 0.78, 1.0)
    for _ in range(9):
        p.stain(r, rng.random() * 256, rng.random() * 50, 10 + rng.random() * 18, 6 + rng.random() * 10, '#3d4236', 0.45, 0.85, 0.5)
    p.speckle(r, 60, '#d8d6cc', 0.7, 2)
    p.runs(r, 0, 256, 127, 16, (20, 70), '#4a463c', 0.3)
    p.grain(r, 0.07)

    # --- plywood over windows
    for r, seed in ((L_PLY_A, 1), (L_PLY_B, 2)):
        w, h = r[2] - r[0], r[3] - r[1]
        p.fill(r, '#8a7556')
        R = p.reg(r)
        g = p.fbm(w, h, 4, 2)
        R *= (0.82 + 0.3 * np.repeat(g[:, :1], w, 1) * 0 + 0.3 * p.fbm(w, h, 28, 3))[:, :, None]
        for y in range(0, h, 3):
            R[y] *= 0.93 + 0.1 * rng.random()
        p.runs(r, 0, w, h - 1, 10, (30, 110), '#4a3f30', 0.35)
        p.stain(r, w * 0.5, 8, w * 0.6, 14, '#3a3328', 0.5, 0.8, 0.5)   # damp wicking up from the sill
        for (x, y) in ((6, 6), (w - 7, 6), (6, h - 7), (w - 7, h - 7), (w // 2, 6), (w // 2, h - 7)):
            p.rect(r, x, y, x + 2, y + 2, '#2a2620')
        if seed == 1:
            # a sprayed X and a number: the clearance crew's mark
            for t in np.linspace(0, 1, 240):
                for (xa, ya, xb, yb) in ((14, 30, 82, 104), (82, 32, 16, 102)):
                    x, y = int(xa + (xb - xa) * t), int(ya + (yb - ya) * t + 2 * math.sin(t * 9))
                    R[y:y + 3, x:x + 3] = R[y:y + 3, x:x + 3] * 0.25 + p.hex('#a8281c') * 0.75
            p.text(r, 32, 6, 'D9', '#a8281c', scale=3)
        else:
            p.rect(r, 0, h // 2 - 2, w, h // 2 + 1, '#1a1612')   # the gap between two half sheets
            sub = (r[0] + 24, r[1] + 70, r[0] + 72, r[1] + 118)
            poster(p, sub, '#c0bcae', [], '#1e1e1e', fade=0.1, tear=8)
            for t, ty in (('EMPTY', 4), ('BY', 16), ('ORDER', 26)):
                p.sign_text(sub, (48 - p.sign_width(t, bold=False)) // 2, ty, t, '#6a1e1a' if ty == 4 else '#1e1e1e', bold=False)
        p.grain(r, 0.08)

    # --- bin-bag plastic: black, creased, wet highlights
    r = L_BAG
    p.fill(r, '#17181a')
    g = p.fbm(128, 128, 9, 3)
    R = p.reg(r)
    cre = np.abs(np.gradient(g)[0]) + np.abs(np.gradient(g)[1])
    R += (np.clip(cre * 9, 0, 1) ** 2)[:, :, None] * np.array([0.3, 0.32, 0.36], np.float32)
    p.speckle(r, 50, '#5a5e66', 0.6)
    p.grain(r, 0.1)

    # --- wet cardboard
    r = L_CARD
    p.fill(r, '#8b6f4a')
    p.stripes(r, 4, 1, '#7a6040', 0.5, axis=0)
    p.mottle(r, 26, 0.16, steps=5)
    p.stain(r, 40, 30, 46, 34, '#4f3f2c', 0.6, 0.8, 0.5, rings=1)
    p.stain(r, 100, 90, 30, 26, '#4f3f2c', 0.5, 0.8, 0.5)
    p.rect(r, 0, 60, 128, 68, '#b8a888', 0.7)   # parcel tape
    p.text(r, 10, 20, 'HALCYON', '#3a3026', scale=2, k=0.7)
    p.text(r, 14, 40, 'RELIEF', '#3a3026', k=0.7)
    p.grain(r, 0.07)

    # --- mattress ticking, stained
    r = L_MATTRESS
    p.fill(r, '#a59c88')
    p.stripes(r, 8, 2, '#6c7480', 0.6)
    p.mottle(r, 20, 0.12, steps=4)
    p.stain(r, 30, 70, 22, 30, '#6a5a3a', 0.55, 0.7, 0.5, rings=2)
    p.stain(r, 40, 20, 18, 12, '#4a4034', 0.5, 0.75, 0.5)
    p.grain(r, 0.06)

    # --- an AC unit: louvred grille, a maker's plate, rust weeping from the screws
    r = L_AC
    p.fill(r, '#8a8c84')
    p.stripes(r, 4, 2, '#3a3c3a', 0.85, axis=1)
    p.frame(r, 0, 0, 64, 64, '#9a9c94', 4, 1.0)
    p.rect(r, 44, 6, 58, 12, '#2a2c2c')
    p.runs(r, 0, 64, 60, 6, (10, 40), '#7a4a2c', 0.55)
    p.grain(r, 0.08)
    r = L_ACSIDE
    p.fill(r, '#8a8c84')
    p.mottle(r, 14, 0.12, steps=4)
    p.stripes(r, 6, 1, '#5a5c58', 0.6, axis=1, offset=2)
    p.stain(r, 20, 12, 16, 9, '#6a4428', 0.6, 0.75, 0.5)
    p.runs(r, 0, 64, 63, 5, (20, 50), '#6a4a34', 0.45)
    p.grain(r, 0.08)

    # --- a dish: off-white enamel, a rust bloom round the feed arm, lime
    r = L_DISH
    p.fill(r, '#a9aaa2')
    p.mottle(r, 16, 0.1, steps=4)
    p.stain(r, 32, 32, 9, 9, '#7a5234', 0.6, 0.75, 0.4, rings=1)
    p.runs(r, 10, 54, 40, 5, (10, 30), '#6a5a48', 0.4)
    p.speckle(r, 30, '#deddd4', 0.7, 2)
    p.grain(r, 0.06)

    r = L_METAL
    p.fill(r, '#6f716c')
    p.mottle(r, 10, 0.18, steps=4)
    p.stain(r, 20, 44, 14, 10, '#6a3f24', 0.7, 0.75, 0.5)
    p.stain(r, 46, 16, 10, 12, '#6a3f24', 0.6, 0.75, 0.5)
    p.grain(r, 0.1)

    # --- a pigeon: slate back, two dark wing bars, a green-violet neck, a pale rump
    r = L_PIGEON
    p.fill(r, '#6c7078')
    p.rect(r, 0, 20, 64, 26, '#2a2c30')
    p.rect(r, 0, 32, 64, 37, '#2a2c30')
    p.rect(r, 0, 48, 64, 64, '#3d4a48')
    p.rect(r, 0, 56, 64, 60, '#5a4a66', 0.7)
    p.rect(r, 0, 0, 64, 8, '#2a2c30')
    p.rect(r, 0, 8, 64, 14, '#a8aaa8', 0.6)
    p.grain(r, 0.1)

    r = L_CABLE
    p.fill(r, '#141516')
    p.grain(r, 0.2)
    p.speckle(r, 12, '#4a4c50', 0.5)

    # --- a bread crate: faded red plastic lattice
    r = L_CRATE
    p.fill(r, '#7a3a30')
    p.stripes(r, 8, 5, '#1a1210', 0.85, axis=0, offset=2)
    p.stripes(r, 16, 3, '#7a3a30', 1.0, axis=1)
    p.mottle(r, 14, 0.14, steps=4)
    p.frame(r, 0, 0, 64, 64, '#84443a', 5, 1.0)
    p.grain(r, 0.08)

    # --- a meter cupboard door and conduit
    r = (L_METER[0], L_METER[1], L_METER[0] + 64, L_METER[3])
    p.fill(r, '#5d6158')
    p.frame(r, 0, 0, 64, 64, '#3a3d38', 3, 1.0)
    p.rect(r, 18, 30, 46, 50, '#1a1c1c')
    p.stain(r, 32, 40, 8, 8, '#c8c6b4', 0.9, 0.7, 0.08)   # the dial
    p.rect(r, 20, 10, 44, 22, '#b9a13c')
    p.text(r, 22, 44, 'CUT', '#2a2420')
    p.runs(r, 0, 64, 60, 5, (14, 40), '#6a4a2c', 0.5)
    p.grain(r, 0.08)
    r = (L_METER[0] + 64, L_METER[1], L_METER[2], L_METER[3])
    p.fill(r, '#55584f')
    p.stripes(r, 16, 2, '#3a3c38', 0.7, axis=1)
    p.grain(r, 0.12)

    # --- the pavement grate
    r = L_GRATE
    p.fill(r, '#3a3a38')
    p.stripes(r, 6, 3, '#0b0b0c', 0.95, axis=0)
    p.stripes(r, 21, 3, '#3a3a38', 1.0, axis=1)
    p.frame(r, 0, 0, 64, 64, '#4a4844', 4, 1.0)
    p.stain(r, 40, 20, 14, 10, '#6a4a30', 0.4, 0.8, 0.5)
    p.grain(r, 0.12)

    # --- baled newspaper
    r = L_PAPER
    p.fill(r, '#9c978a')
    p.stripes(r, 2, 1, '#6c685e', 0.55, axis=1)
    p.mottle(r, 18, 0.14, steps=4)
    p.stain(r, 20, 20, 24, 16, '#5a564a', 0.55, 0.8, 0.5)
    p.rect(r, 28, 0, 32, 64, '#3a3a36', 0.8)   # the twine
    p.grain(r, 0.08)

    # --- a dumped set (2017: a flat panel): the glass put in with a boot, cracks out from the heel
    r = L_TVFRONT
    p.fill(r, '#17181a')
    p.rect(r, 3, 4, 61, 58, '#0a0b0d')
    for a in np.linspace(0, 2 * math.pi, 13, endpoint=False):
        p.line(r, (24, 34), (24 + 34 * math.cos(a), 34 + 30 * math.sin(a)), 0.5, '#7c8a8c')
    p.stain(r, 24, 34, 5, 4, '#000000', 0.9, 0.5, 0.6)
    p.rect(r, 28, 60, 36, 62, '#3a3c40')
    p.grain(r, 0.06)
    r = L_TVSIDE
    p.fill(r, '#1b1c1e')
    p.stripes(r, 6, 1, '#131415', 0.5, axis=1)
    p.stain(r, 30, 14, 30, 12, '#0e0e0f', 0.5, 0.8, 0.5)
    p.grain(r, 0.08)

    # --- the blade sign
    r = L_SIGNBOX
    p.fill(r, '#2a3034')
    p.mottle(r, 12, 0.15, steps=4)
    p.runs(r, 0, 64, 63, 7, (16, 50), '#6a4428', 0.5)
    p.frame(r, 0, 0, 64, 64, '#1a1c1e', 2, 1.0)
    p.grain(r, 0.08)
    r = L_SIGN_ON
    p.fill(r, '#0a0b0c')
    for i, ch in enumerate('ROOMS'):   # one 12 x 16 cell a letter (SIGN_CELL), tube-white
        p.sign_text(r, i * 12 + 1, 1, ch, '#fff4dc', sx=1, sy=2)
    p.fill(L_DARK, '#070808')
    return p.save(path, TEX_NAMES[KIT])


def ragged(alpha, r, rng, bite=5):
    """Tear the edges of a rectangle's alpha: bites out of the sides, a corner gone."""
    x0, y0, x1, y1 = r
    A = alpha[y0:y1, x0:x1]
    h, w = A.shape
    for x in range(w):
        if rng.random() < 0.5:
            A[:int(rng.random() * bite), x] = 0
        if rng.random() < 0.3:
            A[h - int(rng.random() * bite):, x] = 0
    for y in range(h):
        if rng.random() < 0.35:
            A[y, :int(rng.random() * bite)] = 0
        if rng.random() < 0.35:
            A[y, w - int(rng.random() * bite) - 1:] = 0
    c = int(6 + rng.random() * 10)
    for i in range(c):
        A[0:c - i, w - 1 - i] = 0


def paint_poster_wall(p, alpha, R0, which):
    """Posters over posters on 2.4 x 1.8 m of wall (the kit's own Halcyon copy), the top layer torn back to the one under it."""
    rng = p.rng
    x0, y0, _, _ = R0
    ST = '#141c26'

    def sheet(dx, dy, kind, fade):
        r = (x0 + dx, y0 + dy, x0 + dx + 48, y0 + dy + 72)
        if kind == 'stay':
            poster(p, r, '#a8aaa4', [], ST, sun=(24, 20, 7, '#b08a40', 0.9), fade=fade)
            p.sign_text(r, (48 - p.sign_width('STAY')) // 2, 4, 'STAY', ST, sy=2)
            p.sign_text(r, (48 - p.sign_width('BRIGHT')) // 2, 22, 'BRIGHT', ST)
            p.sign_text(r, (48 - p.sign_width('WEAR IT', bold=False)) // 2, 60, 'WEAR IT', '#4a5462', bold=False)
        elif kind == 'unity':
            poster(p, r, '#2c3a4c', [], '#d8c890', sun=(24, 36, 6, '#d8c890', 0.7), fade=fade)
            p.sign_text(r, (48 - p.sign_width('UNITY')) // 2, 4, 'UNITY', '#e0d098')
            p.sign_text(r, (48 - p.sign_width('NIGHT')) // 2, 13, 'NIGHT', '#e0d098')
            p.sign_text(r, (48 - p.sign_width('30', 2)) // 2, 50, '30', '#c8ccd0', sx=2, sy=2)
        elif kind == 'curfew':
            poster(p, r, '#9c968a', [], '#1e1e1e', fade=fade)
            p.sign_text(r, (48 - p.sign_width('CURFEW')) // 2, 5, 'CURFEW', '#6a1e1a')
            p.sign_text(r, (48 - p.sign_width('DUSK')) // 2, 20, 'DUSK', '#1e1e1e', sy=2)
            p.sign_text(r, (48 - p.sign_width('HALCYON', bold=False)) // 2, 58, 'HALCYON', '#3a4452', bold=False)
        elif kind == 'missing':
            poster(p, r, '#b0aa98', [], '#1e1e1e', fade=fade)
            p.sign_text(r, 0, 4, 'MISSING', '#1e1e1e')
            p.rect(r, 12, 22, 36, 52, '#6a6a64')
            p.rect(r, 18, 28, 30, 46, '#8a8880')
            p.rect(r, 20, 40, 28, 46, '#4a4844')
            p.sign_text(r, (48 - p.sign_width('HAVE YOU', bold=False)) // 2, 53, 'HAVE YOU', '#3a3a36', bold=False)
            p.sign_text(r, (48 - p.sign_width('SEEN HIM' if dx % 2 else 'SEEN HER', bold=False)) // 2, 62, 'SEEN HIM' if dx % 2 else 'SEEN HER', '#3a3a36', bold=False)
        else:  # 'signal'
            poster(p, r, '#a8aaa4', [], ST, fade=fade)
            for t, ty in (('ONE', 6), ('CITY', 18), ('ONE', 36), ('SIGNAL', 48)):
                p.sign_text(r, (48 - p.sign_width(t, bold=len(t) < 6)) // 2, ty, t, ST, bold=len(t) < 6)
        alpha[r[1]:r[3], r[0]:r[2]] = 1
        ragged(alpha, r, rng)
        return r

    if which == 'a':
        # a wall of the missing, the newer Halcyon sheets pasted straight across them
        for i, dx in enumerate((4, 50, 96, 142, 190)):
            sheet(dx, 96 + int(rng.random() * 10), 'missing', 0.1 + 0.08 * (i % 3))
        for i, dx in enumerate((10, 61, 108, 160, 204)):
            sheet(dx, 14 + int(rng.random() * 12), 'missing', 0.15)
        top = [sheet(30, 60, 'stay', 0.04), sheet(120, 52, 'unity', 0.03), sheet(176, 70, 'stay', 0.05)]
    else:
        for i, (dx, kind) in enumerate(((2, 'curfew'), (52, 'signal'), (100, 'curfew'), (150, 'signal'), (200, 'curfew'))):
            sheet(dx, 100 + int(rng.random() * 8), kind, 0.2)
        for i, (dx, kind) in enumerate(((8, 'unity'), (58, 'stay'), (130, 'missing'), (184, 'unity'))):
            sheet(dx, 16 + int(rng.random() * 14), kind, 0.08)
        top = [sheet(88, 56, 'missing', 0.02)]
    # the top layer torn back: a strip ripped off each, the sheet under it showing (alpha stays)
    for r in top:
        w = r[2] - r[0]
        m = p.stain_mask(w, r[3] - r[1], w * (0.2 + 0.6 * rng.random()), 8, 16, 22, 0.6)
        sub = p.img[r[1]:r[3], r[0]:r[2]]
        sub[m] = sub[m] * 0.25 + p.hex('#d8d4c4') * 0.75   # the paper's white back, peeled


def paint_cut(path):
    p = Canvas(N, seed=8202, base=(0.25, 0.25, 0.25))
    rng = p.rng
    alpha = np.zeros((N, N), np.float32)

    paint_poster_wall(p, alpha, X_POSTERS_A, 'a')
    paint_poster_wall(p, alpha, X_POSTERS_B, 'b')

    # --- litter: scraps, flattened cans, a carton, cigarette ends
    paper = ['#b8b4a4', '#a39f90', '#8f8a7a', '#c4bda4', '#7d8288']
    for r, n in ((X_LITTER_A, 34), (X_LITTER_B, 22)):
        x0, y0, x1, y1 = r
        for _ in range(n):
            cx, cy = x0 + 6 + rng.random() * 112, y0 + 6 + rng.random() * 112
            rw, rh = 2 + rng.random() * 6, 2 + rng.random() * 5
            m = p.stain_mask(128, 128, cx - x0, cy - y0, rw, rh, 0.6, 3)
            c = p.hex(paper[int(rng.random() * len(paper))]) * (0.75 + 0.3 * rng.random())
            p.img[y0:y1, x0:x1][m] = c
            alpha[y0:y1, x0:x1][m] = 1
        for _ in range(5):   # cans, crushed
            cx, cy = int(x0 + 10 + rng.random() * 104), int(y0 + 10 + rng.random() * 104)
            p.img[cy:cy + 4, cx:cx + 8] = p.hex(['#6a2a22', '#3a4a5a', '#8a8c88'][int(rng.random() * 3)])
            p.img[cy + 1:cy + 2, cx:cx + 8] *= 1.5
            alpha[cy:cy + 4, cx:cx + 8] = 1
        for _ in range(14):  # cigarette ends
            cx, cy = int(x0 + 4 + rng.random() * 118), int(y0 + 4 + rng.random() * 118)
            p.img[cy, cx:cx + 3] = p.hex('#c8c2ac')
            p.img[cy, cx] = p.hex('#8a5a2c')
            alpha[cy, cx:cx + 3] = 1

    # --- Halcyon handbills dropped in a drift: STAY LIT / STAY SAFE, trodden
    x0, y0, x1, y1 = X_LEAFLETS
    for k in range(9):
        cx, cy = int(x0 + 6 + rng.random() * 86), int(y0 + 6 + rng.random() * 80)
        r = (cx, cy, cx + 28, cy + 38)
        p.fill(r, '#a8aaa4')
        p.mottle(r, 6, 0.12, steps=3)
        for t, ty in (('STAY', 3), ('LIT', 12), ('STAY', 23)):
            p.text(r, (28 - (len(t) * 6 - 1)) // 2, ty, t, '#141c26', k=0.85)
        p.stain(r, 14, 19, 10, 12, '#5a564c', 0.35 + 0.3 * rng.random(), 0.85, 0.6)
        alpha[cy:cy + 38, cx:cx + 28] = 1
        ragged(alpha, r, rng, 3)
        p.frame(r, 0, 0, 28, 38, '#5a584e', 1, 0.5)

    # --- newspaper gone to pulp
    x0, y0, x1, y1 = X_NEWS
    for k in range(5):
        cx, cy = int(x0 + 4 + rng.random() * 60), int(y0 + 4 + rng.random() * 70)
        r = (cx, cy, cx + 58, cy + 44)
        p.fill(r, '#9a968a')
        p.stripes(r, 3, 1, '#5e5c54', 0.55, axis=1)
        p.rect(r, 3, 34, 55, 41, '#2a2a28', 0.85)    # the masthead
        p.rect(r, 30, 6, 54, 28, '#6a6a64', 0.9)     # a photograph
        p.stain(r, 22, 18, 26, 16, '#55524a', 0.5, 0.8, 0.5)
        m = p.stain_mask(58, 44, 29, 22, 30, 23, 0.25)
        alpha[cy:cy + 44, cx:cx + 58][m] = 1

    # --- runs down a wall: rust from a fixing, damp from a broken gutter
    for r, col, n in ((X_RUN_A, '#5a3520', 9), (X_RUN_B, '#2c2f2c', 12)):
        x0, y0, x1, y1 = r
        p.fill(r, col)
        p.mottle(r, 10, 0.25, steps=4)
        A = np.zeros((192, 64), np.float32)
        for _ in range(n):
            x = 6 + rng.random() * 52
            ln = int(60 + rng.random() * 128)
            wd = 1.2 + rng.random() * 3.2
            for i in range(ln):
                y = 191 - i
                x += (rng.random() - 0.5) * 0.5
                ww = max(0.6, wd * (1 - i / ln) ** 0.7)
                A[y, int(max(0, x - ww)):int(min(63, x + ww)) + 1] = 1
        m = p.stain_mask(64, 192, 32, 186, 26, 9, 0.5)   # the bloom at the top
        A[m] = 1
        alpha[y0:y1, x0:x1] = A

    # --- oil and damp on the ground
    x0, y0, x1, y1 = X_OIL
    p.fill(X_OIL, '#101112')
    p.mottle(X_OIL, 12, 0.3, steps=4)
    A = np.zeros((128, 128), bool)
    for (cx, cy, rx, ry) in ((60, 64, 40, 28), (88, 48, 22, 20), (36, 84, 18, 14), (104, 92, 8, 7), (20, 40, 6, 5), (112, 30, 5, 5)):
        A |= p.stain_mask(128, 128, cx, cy, rx, ry, 0.45)
    alpha[y0:y1, x0:x1] = A
    sub = p.img[y0:y1, x0:x1]
    sheen = p.stain_mask(128, 128, 66, 60, 16, 10, 0.5)
    sub[sheen] = sub[sheen] * 0.5 + p.hex('#3a3450') * 0.5

    # --- washing: six garments, all the same wash-grey (rows bottom-up, hung from the top edge)
    x0, y0, x1, y1 = X_CLOTHES
    cols = ['#8e8c84', '#74767a', '#9a968a', '#6a6c66', '#84807a', '#7a7e86']
    for k in range(6):
        gx = x0 + k * 42 + 1
        A = np.zeros((128, 40), np.float32)
        yy, xx = np.mgrid[0:128, 0:40]
        if k == 0:    # a shirt, arms out along the line
            A[(yy > 30) & (xx > 8) & (xx < 32)] = 1
            A[(yy > 96) & (yy < 124)] = 1
        elif k == 1:  # trousers by the waistband
            A[(yy > 14) & (xx > 6) & (xx < 19)] = 1
            A[(yy > 10) & (xx > 21) & (xx < 34)] = 1
            A[(yy > 104) & (xx > 6) & (xx < 34)] = 1
        elif k == 2:  # a sheet
            A[(yy > 20) & (xx > 1) & (xx < 39)] = 1
        elif k == 3:  # a vest
            A[(yy > 50) & (xx > 9) & (xx < 31)] = 1
            A[(yy > 110) & (xx > 16) & (xx < 24)] = 0
        elif k == 4:  # a towel, folded over the line
            A[(yy > 58) & (xx > 8) & (xx < 32)] = 1
        else:         # a child's dress
            A[(yy > 62) & (np.abs(xx - 20) < 6 + (128 - yy) * 0.16)] = 1
            A[(yy > 108) & (np.abs(xx - 20) < 12)] = 1
        A[126:, :] = np.maximum(A[126:, :], 0)
        r = (gx, y0, gx + 40, y1)
        p.fill(r, cols[k])
        R = p.reg(r)
        fold = 0.82 + 0.18 * np.cos(np.arange(40) / 40 * math.pi * (3 + k % 3) + k) ** 2
        R *= fold[None, :, None]
        shade_rows(p, r, 0.78, 1.0)
        p.stain(r, 20, 30 + 8 * k, 10, 7, '#4f4c44', 0.3, 0.9, 0.5)
        if k in (0, 3):   # the suit's strap marks: two pale bands where the harness sat
            p.rect(r, 12, 60, 15, 122, '#b0ada2', 0.5)
            p.rect(r, 25, 60, 28, 122, '#b0ada2', 0.5)
        p.grain(r, 0.06)
        for px in (12, 28):   # pegs
            R[122:128, px:px + 2] = p.hex('#6a553a')
            A[122:128, px:px + 2] = 1
        alpha[y0:y1, gx:gx + 40] = A

    # --- bunting: eight pennants on a cord, the letters of UNITY and a sun, bleached
    x0, y0, x1, y1 = X_BUNTING
    word = ['U', 'N', 'I', 'T', 'Y', '*', '3', '0']
    for k in range(8):
        px = x0 + k * 32
        r = (px, y0, px + 32, y1)
        p.fill(r, ['#2c3a4c', '#8a8672', '#2c3a4c', '#6f6a5c'][k % 4])
        p.mottle(r, 8, 0.18, steps=4)
        A = np.zeros((64, 32), np.float32)
        yy, xx = np.mgrid[0:64, 0:32]
        A[np.abs(xx - 15.5) < (yy - 6) * 0.26] = 1
        A[60:, :] = 1    # the cord
        if k == 5:
            halcyon_sun(p, r, 16, 44, 5, '#d8c890', 0.8)
        elif k != 3 or True:
            if word[k] != '*':
                p.text(r, 11, 12, word[k], '#d8c890', scale=2, k=0.8)
        if k in (2, 6):   # a pennant torn away to a rag
            A[:40, :] = 0
        p.runs(r, 0, 32, 58, 3, (10, 30), '#4a4a44', 0.3)
        alpha[y0:y1, px:px + 32] = A
    p.img[y0 + 60:y1, x0:x1] = p.hex('#1a1a1a')

    # --- weeds at a wall's foot
    x0, y0, x1, y1 = X_WEEDS
    p.fill(X_WEEDS, '#3f4a2c')
    p.mottle(X_WEEDS, 6, 0.3, steps=4)
    A = np.zeros((64, 128), np.float32)
    for _ in range(90):
        x = rng.random() * 127
        hgt = 8 + rng.random() * 50 * (0.4 + 0.6 * math.sin(x / 127 * math.pi) ** 2)
        lean = (rng.random() - 0.5) * 0.5
        for i in range(int(hgt)):
            xi = int(x + lean * i + 1.5 * math.sin(i * 0.2 + x))
            if 0 <= xi < 127:
                A[i, xi:xi + (2 if i < hgt * 0.5 else 1)] = 1
    for _ in range(12):   # dead seed heads
        x, y = int(rng.random() * 120), int(24 + rng.random() * 34)
        if A[max(0, y - 4), x] > 0:
            p.img[y0 + y:y0 + y + 3, x0 + x:x0 + x + 3] = p.hex('#8a7a4a')
            A[y:y + 3, x:x + 3] = 1
    alpha[y0:y1, x0:x1] = A
    p.grain((0, 0, N, N), 0.04)
    return p.save(path, TEX_NAMES[CUT], alpha=alpha)


# ---------------------------------------------------------------------------
# the pieces
# ---------------------------------------------------------------------------

def strand(m, path, rad, r=None):
    """A cable as a three-sided loft through `path` (propkit's tube cuts a run every atlas length: 190 triangles a cable)."""
    rings = []
    for i, p in enumerate(path):
        t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        a = t.cross(V(1, 0, 0))
        a = (a if a.length > 1e-4 else t.cross(V(0, 1, 0))).normalized()
        b = t.cross(a).normalized()
        rings.append([p + (a * math.cos(2 * math.pi * k / 3) + b * math.sin(2 * math.pi * k / 3)) * rad for k in range(3)])
    pk.loft_rings(m, rings, r or L_CABLE)


def shop_display(mats, coll, name, r):
    """What is behind a shop's glass, 2 cm proud of the kit's pane (4.6 x 2.0 m; the pane is 0.12 back from the line)."""
    m = KMesh()
    m.use(KIT)
    m.card(-2.3, 2.3, 0.0, 2.0, 0.1, r)
    return finish(m, name, mats, [], coll)


def awning(mats, coll):
    """A shop's canvas awning left out for years: frame arms, the cloth sagging between them, a torn valance."""
    m = KMesh(density=40)
    m.use(KIT)
    Wd, out, drop = 7.0, 1.5, 0.7
    n = 8
    pts_top, pts_front = [], []
    for i in range(n + 1):
        x = -Wd / 2 + Wd * i / n
        sag = 0.09 * math.sin(i / n * math.pi * 4) ** 2 + (0.16 if i in (5, 6) else 0.0)   # water pooled in two bays
        pts_top.append(V(x, 0.0, drop))
        pts_front.append(V(x, -out, -sag))
    for i in range(n):
        u0, u1 = i / n, (i + 1) / n
        m.qn([pts_front[i], pts_front[i + 1], pts_top[i + 1], pts_top[i]], L_AWNING, (0, -0.4, 1), [(u0, 0.25), (u1, 0.25), (u1, 1), (u0, 1)])
        m.qn([pts_front[i], pts_front[i + 1], pts_top[i + 1], pts_top[i]], L_AWNING, (0, 0.4, -1), [(u0, 0.25), (u1, 0.25), (u1, 1), (u0, 1)])
        # the valance: hanging strips, two of them torn off short
        ln = 0.26 if i not in (2, 6) else 0.08
        a, b = pts_front[i], pts_front[i + 1]
        for nrm in ((0, -1, 0), (0, 1, 0)):
            m.qn([a + V(0, 0, -ln), b + V(0, 0, -ln * (0.6 if i == 3 else 1)), b, a], L_AWNING, nrm, [(u0, 0.0), (u1, 0.0), (u1, 0.25), (u0, 0.25)])
    for x in (-Wd / 2, 0.0, Wd / 2):
        strand(m, [V(x, 0.0, 0.0), V(x, -out, -0.02)], 0.02, L_METAL)
        strand(m, [V(x, 0.0, drop), V(x, -out, 0.0)], 0.016, L_METAL)
    return finish(m, 'SM_Life_Awning', mats, [], coll)


def ply_board(mats, coll, name, r):
    """Plywood screwed over a window (the kit's sash is 1.0 x 1.7-1.75 in a 0.14 recess): a sheet across the face of the wall, crooked."""
    m = KMesh()
    m.use(KIT)
    w, h, t = 1.16, 1.86, 0.018
    R = pk.rot_xyz(0, 1.6 if name.endswith('_A') else -1.1, 0)
    m.box(V(0, -0.02 - t / 2, h / 2 - 0.05), (w, t, h), {'-y': r, '+y': r, '+x': L_DARK, '-x': L_DARK, '+z': L_DARK, '-z': L_DARK}, rot=R, skip=('+y',), by_size=False)
    return finish(m, name, mats, [], coll)


def bag_pile(mats, coll):
    """A week of bags nobody collected, a split one spilling, cardboard slumped against them."""
    m = KMesh(density=90)
    m.use(KIT)
    rng = np.random.default_rng(31)
    bags = [(-0.55, 0.05, 0.62, 0.52, 0.5), (0.05, 0.0, 0.7, 0.6, 0.56), (0.62, 0.08, 0.56, 0.5, 0.44), (-0.25, 0.38, 0.58, 0.5, 0.4),
            (0.35, 0.36, 0.6, 0.5, 0.46), (0.05, 0.14, 0.5, 0.46, 0.4)]
    for i, (x, y, sx, sy, sz) in enumerate(bags):
        zc = sz / 2 + (0.46 if i >= 5 else 0.0)
        # a bag: a squashed octagonal drum pinched at the neck
        rings = []
        for (zz, k) in ((0.0, 0.72), (0.3, 1.0), (0.74, 0.9), (1.0, 0.22)):
            ring = []
            for j in range(6):
                a = 2 * math.pi * j / 6 + i
                wob = 1 + 0.14 * math.sin(3 * a + i * 1.7 + zz * 4)
                ring.append(V(x + math.cos(a) * sx / 2 * k * wob, y + math.sin(a) * sy / 2 * k * wob, zc - sz / 2 + zz * sz))
            rings.append(ring)
        pk.loft_rings(m, rings, L_BAG, cap0=None, cap1=L_BAG)
        m.cyl(V(x, y, zc + sz / 2 - 0.02), V(x + 0.03, y - 0.02, zc + sz / 2 + 0.1), 0.035, 3, L_BAG, caps=False, r1=0.06)
    # slumped cardboard, a bale of newspaper, the split bag's spill
    m.box(V(-0.95, 0.2, 0.3), (0.5, 0.06, 0.62), L_CARD, rot=pk.rot_xyz(0, 14, 12), seed=3)
    m.box(V(0.98, 0.1, 0.17), (0.42, 0.36, 0.34), L_CARD, rot=pk.rot_xyz(0, 0, -18), seed=5)
    m.box(V(0.9, -0.32, 0.09), (0.4, 0.3, 0.18), L_PAPER, rot=pk.rot_xyz(0, 0, 24), seed=7)
    m.use(CUT)
    m.qn([V(-1.0, -0.95, 0.012), V(0.9, -0.95, 0.012), V(0.9, 0.3, 0.012), V(-1.0, 0.3, 0.012)], X_LITTER_A, (0, 0, 1), [(0, 0), (1, 0), (1, 1), (0, 1)])
    return finish(m, 'SM_Life_BagPile', mats, [((0.02, 0.18, 0.3), (1.7, 0.9, 0.6))], coll)


def crates(mats, coll):
    """Relief boxes gone soft in the rain, a bread crate upended on them."""
    m = KMesh(density=90)
    m.use(KIT)
    m.box(V(0, 0, 0.19), (0.6, 0.45, 0.38), L_CARD, rot=pk.rot_xyz(0, 0, 6), seed=1)
    m.box(V(0.05, 0.02, 0.53), (0.52, 0.4, 0.3), L_CARD, rot=pk.rot_xyz(2, 0, -9), seed=2)
    m.box(V(0.62, 0.05, 0.14), (0.5, 0.42, 0.28), L_CARD, rot=pk.rot_xyz(0, -3, 20), seed=3)
    m.box(V(0.6, 0.02, 0.42), (0.44, 0.34, 0.26), L_CRATE, rot=pk.rot_xyz(4, 0, 31), skip=('-z',), by_size=False)
    m.box(V(-0.5, -0.3, 0.015), (0.5, 0.36, 0.03), L_CARD, rot=pk.rot_xyz(0, 0, -30), seed=4)   # one flattened
    return finish(m, 'SM_Life_Crates', mats, [((0.28, 0.02, 0.34), (1.2, 0.5, 0.68))], coll)


def mattress(mats, coll):
    """A mattress put out against the wall, folded by its own weight."""
    m = KMesh(density=70)
    m.use(KIT)
    Wd, th = 1.3, 0.17

    def prof(v):
        # up the wall from the ground, slumping forward at the waist
        z = v * 1.75
        y = -0.42 + 0.34 * v + 0.16 * math.sin(v * math.pi) * (1 if v < 0.6 else 0.4)
        return y, z

    nv = 6
    for j in range(nv):
        (ya, za), (yb, zb) = prof(j / nv), prof((j + 1) / nv)
        v0, v1 = j / nv, (j + 1) / nv
        m.qn([V(-Wd / 2, ya, za), V(Wd / 2, ya, za), V(Wd / 2, yb, zb), V(-Wd / 2, yb, zb)], L_MATTRESS, (0, -1, 0.3), [(0, v0), (1, v0), (1, v1), (0, v1)])
        m.qn([V(-Wd / 2, ya + th, za), V(Wd / 2, ya + th, za), V(Wd / 2, yb + th, zb), V(-Wd / 2, yb + th, zb)], L_MATTRESS, (0, 1, -0.3), [(0, v0), (1, v0), (1, v1), (0, v1)])
        for s in (-1, 1):
            m.qn([V(s * Wd / 2, ya, za), V(s * Wd / 2, ya + th, za), V(s * Wd / 2, yb + th, zb), V(s * Wd / 2, yb, zb)], L_MATTRESS, (s, 0, 0), [(0, v0), (0.12, v0), (0.12, v1), (0, v1)])
    ya, za = prof(1.0)
    m.qn([V(-Wd / 2, ya, za), V(Wd / 2, ya, za), V(Wd / 2, ya + th, za), V(-Wd / 2, ya + th, za)], L_MATTRESS, (0, 0, 1), [(0, 0), (1, 0), (1, 0.1), (0, 0.1)])
    return finish(m, 'SM_Life_Mattress', mats, [((0, -0.16, 0.85), (1.3, 0.5, 1.7))], coll)


def dumped_tv(mats, coll):
    """A flat-panel set thrown out (2017): the glass kicked in, propped against nothing, in the wet."""
    m = KMesh(density=110)
    m.use(KIT)
    R = pk.rot_xyz(-62, 0, 24)
    m.box(V(0, 0, 0.15), (0.86, 0.06, 0.5), {'-y': L_TVFRONT, '+y': L_TVSIDE, '+x': L_TVSIDE, '-x': L_TVSIDE, '+z': L_TVSIDE, '-z': L_TVSIDE}, rot=R, by_size=False)
    # its harness straps trailing
    strand(m, [V(0.12, -0.18, 0.3), V(0.3, -0.42, 0.03), V(0.62, -0.5, 0.02)], 0.018)
    strand(m, [V(-0.14, 0.16, 0.34), V(-0.4, 0.3, 0.03), V(-0.52, 0.62, 0.02)], 0.018)
    m.use(CUT)
    m.qn([V(-0.8, -0.8, 0.012), V(0.8, -0.8, 0.012), V(0.8, 0.8, 0.012), V(-0.8, 0.8, 0.012)], X_LITTER_B, (0, 0, 1), [(0, 0), (1, 0), (1, 1), (0, 1)])
    return finish(m, 'SM_Life_DumpedTV', mats, [((0, 0, 0.16), (0.8, 0.5, 0.32))], coll)


def ac_unit(mats, coll):
    """A window unit on rusted brackets, its drip line and the rust it has wept down the wall."""
    m = KMesh()
    m.use(KIT)
    m.box(V(0, -0.24, 0.24), (0.72, 0.48, 0.46), {'-y': L_AC, '+y': L_ACSIDE, '+x': L_ACSIDE, '-x': L_ACSIDE, '+z': L_ACSIDE, '-z': L_METAL}, skip=('+y',), by_size=False)
    for x in (-0.28, 0.28):
        strand(m, [V(x, -0.46, 0.0), V(x, -0.01, -0.42)], 0.016, L_METAL)
    strand(m, [V(0.3, -0.3, 0.02), V(0.33, -0.32, -0.5), V(0.33, -0.05, -1.3)], 0.011)
    m.use(CUT)
    m.card(-0.42, 0.38, -2.4, 0.0, -0.014, X_RUN_A)
    return finish(m, 'SM_Life_ACUnit', mats, [], coll)


def sat_dish(mats, coll):
    """A dish nobody is allowed any more, turned to the wall, its arm bent."""
    m = KMesh()
    m.use(KIT)
    c = V(0.0, -0.42, 0.42)
    ax = V(0.35, -0.75, 0.56).normalized()
    a = ax.orthogonal().normalized()
    b = ax.cross(a).normalized()
    sides = 7
    rim = [c + ax * 0.1 + (a * math.cos(2 * math.pi * k / sides) + b * math.sin(2 * math.pi * k / sides)) * 0.36 for k in range(sides)]
    for k in range(sides):
        j = (k + 1) % sides
        u0, u1 = 0.5 + 0.5 * math.cos(2 * math.pi * k / sides), 0.5 + 0.5 * math.cos(2 * math.pi * j / sides)
        v0, v1 = 0.5 + 0.5 * math.sin(2 * math.pi * k / sides), 0.5 + 0.5 * math.sin(2 * math.pi * j / sides)
        m.qn([c, rim[k], rim[j]], L_DISH, ax, [(0.5, 0.5), (u0, v0), (u1, v1)])
        m.qn([c, rim[k], rim[j]], L_METAL, -ax, [(0.5, 0.5), (u0, v0), (u1, v1)])
    strand(m, [c + ax * 0.02 - b * 0.3, c + ax * 0.42 - b * 0.06, c + ax * 0.44 + b * 0.02], 0.013, L_METAL)
    strand(m, [V(0, -0.02, 0.0), V(0, -0.2, 0.05), V(0, -0.38, 0.36)], 0.024, L_METAL)
    strand(m, [V(0.02, -0.4, 0.3), V(0.1, -0.2, -0.3), V(0.1, -0.03, -1.1)], 0.009)
    m.use(CUT)
    m.card(-0.3, 0.3, -1.7, 0.06, -0.012, X_RUN_B)
    return finish(m, 'SM_Life_SatDish', mats, [], coll)


def pigeon_into(m, at, yaw, peck=False, scale=1.0):
    """One pigeon, 14 triangles: a body wedge, a head, a tail."""
    cy, sy = math.cos(yaw), math.sin(yaw)

    def P(x, y, z):
        return V(at[0] + (x * cy - y * sy) * scale, at[1] + (x * sy + y * cy) * scale, at[2] + z * scale)

    tilt = -0.05 if peck else 0.03
    nose, tail = P(0, -0.1, 0.1 + tilt), P(0, 0.12, 0.085)
    top, bot = P(0, 0.0, 0.17), P(0, 0.0, 0.045)
    l, r = P(-0.055, 0.0, 0.105), P(0.055, 0.0, 0.105)
    for (a, b, c, n, uv) in ((nose, r, top, (1, -1, 1), 0.8), (nose, top, l, (-1, -1, 1), 0.8), (nose, bot, r, (1, -1, -1), 0.3), (nose, l, bot, (-1, -1, -1), 0.3),
                             (tail, top, r, (1, 1, 1), 0.5), (tail, l, top, (-1, 1, 1), 0.5), (tail, r, bot, (1, 1, -1), 0.2), (tail, bot, l, (-1, 1, -1), 0.2)):
        nn = V(n[0] * cy - n[1] * sy, n[0] * sy + n[1] * cy, n[2])
        m.qn([a, b, c], L_PIGEON, nn, [(0.5, uv + 0.18), (0.9, uv - 0.1), (0.1, uv - 0.1)])
    hz = 0.2 if not peck else 0.04
    hy = -0.11 if not peck else -0.17
    hd = [P(0, hy - 0.05, hz), P(-0.022, hy, hz - 0.02), P(0.022, hy, hz - 0.02), P(0, hy, hz + 0.03), P(0, hy + 0.03, hz - 0.03)]
    for (i, j, k) in ((0, 2, 3), (0, 3, 1), (0, 1, 2), (4, 3, 2), (4, 1, 3), (4, 2, 1)):
        ctr = (hd[i] + hd[j] + hd[k]) / 3 - (hd[1] + hd[2] + hd[3] + hd[4]) / 4
        m.qn([hd[i], hd[j], hd[k]], L_PIGEON, ctr, [(0.5, 0.98), (0.8, 0.8), (0.2, 0.8)])


def pigeons(mats, coll, name, ground):
    m = KMesh()
    m.use(KIT)
    rng = np.random.default_rng(17 if ground else 23)
    if ground:
        for i in range(5):
            a = i * 1.3 + rng.random()
            rr = 0.25 + rng.random() * 0.6
            pigeon_into(m, (math.cos(a) * rr, math.sin(a) * rr * 0.7, 0.0), rng.random() * 6.3, peck=i % 2 == 0)
    else:
        # a row on a ledge or a cable, shoulder to shoulder, one apart from the rest
        for i, x in enumerate((-0.4, -0.22, -0.05, 0.62)):
            pigeon_into(m, (x, -0.06, 0.0), (rng.random() - 0.5) * 0.7 + (math.pi if i == 2 else 0.0))
    return finish(m, name, mats, [], coll)


def cable_span(mats, coll):
    """Two cables slung across the street between the fronts."""
    m = KMesh()
    m.use(KIT)
    n = 5
    for (x, z0, z1, sag, rad) in ((0.0, 0.0, 0.5, 0.85, 0.016), (-0.7, -0.5, 0.2, 1.1, 0.012)):
        path = []
        for i in range(n + 1):
            t = i / n
            path.append(V(x + 0.25 * math.sin(t * math.pi) * (1 if x >= 0 else -1) * 0.3, -SPAN * t, z0 + (z1 - z0) * t - sag * 4 * t * (1 - t)))
        strand(m, path, rad)
    # an insulator bracket at each wall
    for y in (0.0, -SPAN):
        m.box(V(0, y + (0.04 if y == 0 else -0.04) * -1, 0.1), (1.5, 0.06, 0.08), L_METAL, seed=int(y))
    return finish(m, 'SM_Life_CableSpan', mats, [], coll)


def bunting(mats, coll):
    """Unity Night bunting strung across the street a year too early and left: the pennants bleached, two gone."""
    m = KMesh()
    m.use(CUT)
    n = 8
    for i in range(n):
        t0, t1 = i / n, (i + 1) / n

        def at(t):
            return V(0, -SPAN * t, -1.0 * 4 * t * (1 - t))

        a, b = at(t0), at(t1)
        dz = 0.62
        u0, u1 = i / 8, (i + 1) / 8
        # one quad per pennant, hung under the cord (two sided in the material)
        m.qn([a + V(0, 0, -dz), b + V(0, 0, -dz), b + V(0, 0, 0.03), a + V(0, 0, 0.03)], X_BUNTING, (1, 0, 0), [(u0, 0), (u1, 0), (u1, 1), (u0, 1)])
    return finish(m, 'SM_Life_Bunting', mats, [], coll)


def laundry(mats, coll):
    """A washing line run out from a window on a pulley arm: six grey things that never dry."""
    m = KMesh()
    m.use(KIT)
    L = 4.2
    strand(m, [V(-L / 2, -0.02, 0.0), V(-L / 2, -0.55, 0.06)], 0.016, L_METAL)
    strand(m, [V(L / 2, -0.02, 0.0), V(L / 2, -0.55, 0.06)], 0.016, L_METAL)
    line = [V(-L / 2 + L * i / 6, -0.55, 0.06 - 0.16 * 4 * (i / 6) * (1 - i / 6)) for i in range(7)]
    strand(m, line[::2], 0.008)
    m.use(CUT)
    x0, y0, x1, y1 = X_CLOTHES
    for k in range(6):
        a = line[k] + (line[k + 1] - line[k]) * 0.1
        b = line[k] + (line[k + 1] - line[k]) * 0.9
        r = (x0 + k * 42 + 1, y0, x0 + k * 42 + 41, y1)
        hang = [1.05, 1.2, 1.3, 0.8, 0.75, 0.7][k]
        sway = 0.06 * math.sin(k * 2.1)
        m.qn([a + V(0, sway, -hang), b + V(0, sway, -hang), b + V(0, 0, 0.02), a + V(0, 0, 0.02)], r, (0, -1, 0), [(0, 0), (1, 0), (1, 1), (0, 1)])
    return finish(m, 'SM_Life_Laundry', mats, [], coll)


def meter_box(mats, coll):
    """A meter cupboard on the wall, its seal cut, conduit up to the eaves."""
    m = KMesh()
    m.use(KIT)
    door = (L_METER[0], L_METER[1], L_METER[0] + 64, L_METER[3])
    pipe = (L_METER[0] + 64, L_METER[1], L_METER[2], L_METER[3])
    m.box(V(0, -0.09, 0.35), (0.5, 0.18, 0.6), {'-y': door, '+x': pipe, '-x': pipe, '+z': pipe, '-z': pipe, '+y': pipe}, skip=('+y',), by_size=False)
    strand(m, [V(0.12, -0.06, 0.65), V(0.12, -0.06, 2.4), V(0.5, -0.06, 2.8), V(0.5, -0.06, 4.4)], 0.026, pipe)
    strand(m, [V(-0.1, -0.05, 0.05), V(-0.1, -0.05, -0.75)], 0.02, pipe)
    m.use(CUT)
    m.card(-0.5, 0.3, -0.8, 0.1, -0.012, X_RUN_A)
    return finish(m, 'SM_Life_MeterBox', mats, [], coll)


def wall_card(mats, coll, name, r, w, h, y=-0.014):
    m = KMesh()
    m.use(CUT)
    m.card(-w / 2, w / 2, 0.0, h, y, r)
    return finish(m, name, mats, [], coll)


def ground_card(mats, coll, name, r, w, d, z=0.014):
    m = KMesh()
    m.use(CUT)
    m.qn([V(-w / 2, -d / 2, z), V(w / 2, -d / 2, z), V(w / 2, d / 2, z), V(-w / 2, d / 2, z)], r, (0, 0, 1), [(0, 0), (1, 0), (1, 1), (0, 1)])
    return finish(m, name, mats, [], coll)


def weeds(mats, coll):
    """Weeds along a wall's foot: two crossed cards and one flat to the wall."""
    m = KMesh()
    m.use(CUT)
    m.card(-0.9, 0.9, 0.0, 0.7, -0.03, X_WEEDS)
    m.qn([V(-0.6, -0.3, 0.0), V(0.5, -0.02, 0.0), V(0.5, -0.02, 0.55), V(-0.6, -0.3, 0.55)], X_WEEDS, (0.3, -1, 0), [(0.1, 0), (0.9, 0), (0.9, 1), (0.1, 1)])
    return finish(m, 'SM_Life_Weeds', mats, [], coll)


def steam_grate(mats, coll):
    """A pavement grate over the district heat main (the scene raises its steam at SOCKET_Steam)."""
    m = KMesh()
    m.use(KIT)
    m.qn([V(-0.6, -0.4, 0.012), V(0.6, -0.4, 0.012), V(0.6, 0.4, 0.012), V(-0.6, 0.4, 0.012)], L_GRATE, (0, 0, 1), [(0, 0), (1, 0), (1, 1), (0, 1)])
    m.use(CUT)
    m.qn([V(-1.3, -1.1, 0.01), V(1.3, -1.1, 0.01), V(1.3, 1.1, 0.01), V(-1.3, 1.1, 0.01)], X_OIL, (0, 0, 1), [(0, 0), (1, 0), (1, 1), (0, 1)])
    return finish(m, 'SM_Life_SteamGrate', mats, [], coll, socks=[('SOCKET_Steam', (0, 0, 0.05))])


def blade_sign(mats, coll):
    """
    ROOMS, a lodging house's blade sign on a wall bracket: an enamel box 0.5 x 2.3 m, its
    letters down the face on both sides. The lit letters are emit parts: `emit_steady` (R, O, M)
    and `emit_flicker` (the second O and the S: the scene stutters them); the box under them is
    dark where a tube has gone.
    """
    m = KMesh()
    m.use(KIT)
    bw, bh, bt = 0.5, 2.3, 0.16
    cx = -0.55   # the box's centre out from the wall (the bracket spans the gap)
    m.box(V(0, cx, bh / 2), (bt, bw, bh), {'-x': L_DARK, '+x': L_DARK, '-y': L_SIGNBOX, '+y': L_SIGNBOX, '+z': L_SIGNBOX, '-z': L_SIGNBOX}, by_size=False)
    for z in (0.3, bh - 0.3):
        strand(m, [V(0, -0.02, z), V(0, cx + bw / 2, z)], 0.018, L_METAL)
    strand(m, [V(0, -0.02, bh + 0.5), V(0, cx, bh)], 0.012, L_METAL)
    letters = 'ROOMS'
    steady = KMesh()
    steady.use(KIT)
    flick = KMesh()
    flick.use(KIT)
    # each letter one quad a face (its 12 x 16 cell of L_SIGN_ON: the emissive map), 0.3 x 0.4 m
    x0, y0 = L_SIGN_ON[0], L_SIGN_ON[3] - 16
    for i in range(len(letters)):
        z1 = bh - 0.12 - i * 0.43
        z0 = z1 - 0.4
        cell = (x0 + i * 12, y0, x0 + i * 12 + 12, y0 + 16)
        tgt = flick if i in (2, 4) else steady
        for s in (-1, 1):
            x = s * (bt / 2 + 0.004)
            ya, yb = (cx - 0.15, cx + 0.15) if s > 0 else (cx + 0.15, cx - 0.15)
            tgt.qn([V(x, ya, z0), V(x, yb, z0), V(x, yb, z1), V(x, ya, z1)], cell, (s, 0, 0), [(0, 0), (1, 0), (1, 1), (0, 1)])
    e1 = steady.to_object('emit_steady', mats, coll)
    e2 = flick.to_object('emit_flicker', mats, coll)
    return finish(m, 'SM_Life_BladeSign', mats, [], coll, emits=[e1, e2])


def materials(imgs):
    mats = {}
    for slot, (mn, img) in enumerate(zip(MAT_NAMES, imgs)):
        mt = pk.make_material(mn, img)
        if slot == CUT:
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
    lambda M, C: shop_display(M, C, 'SM_Life_Display_Grocer', L_DISP_A),
    lambda M, C: shop_display(M, C, 'SM_Life_Display_Pawn', L_DISP_B),
    lambda M, C: shop_display(M, C, 'SM_Life_Display_Laundry', L_DISP_C),
    lambda M, C: awning(M, C),
    lambda M, C: ply_board(M, C, 'SM_Life_PlyBoard_A', L_PLY_A),
    lambda M, C: ply_board(M, C, 'SM_Life_PlyBoard_B', L_PLY_B),
    lambda M, C: bag_pile(M, C),
    lambda M, C: crates(M, C),
    lambda M, C: mattress(M, C),
    lambda M, C: dumped_tv(M, C),
    lambda M, C: ac_unit(M, C),
    lambda M, C: sat_dish(M, C),
    lambda M, C: pigeons(M, C, 'SM_Life_Pigeons_Ledge', False),
    lambda M, C: pigeons(M, C, 'SM_Life_Pigeons_Ground', True),
    lambda M, C: cable_span(M, C),
    lambda M, C: bunting(M, C),
    lambda M, C: laundry(M, C),
    lambda M, C: meter_box(M, C),
    lambda M, C: wall_card(M, C, 'SM_Life_Posters_A', X_POSTERS_A, 2.4, 1.8),
    lambda M, C: wall_card(M, C, 'SM_Life_Posters_B', X_POSTERS_B, 2.4, 1.8),
    lambda M, C: wall_card(M, C, 'SM_Life_Run_Rust', X_RUN_A, 0.9, 2.7),
    lambda M, C: wall_card(M, C, 'SM_Life_Run_Damp', X_RUN_B, 1.1, 3.3),
    lambda M, C: ground_card(M, C, 'SM_Life_Litter_A', X_LITTER_A, 1.7, 1.7),
    lambda M, C: ground_card(M, C, 'SM_Life_Litter_B', X_LITTER_B, 1.7, 1.7),
    lambda M, C: ground_card(M, C, 'SM_Life_Leaflets', X_LEAFLETS, 1.5, 1.5),
    lambda M, C: ground_card(M, C, 'SM_Life_Newspaper', X_NEWS, 1.4, 1.4),
    lambda M, C: ground_card(M, C, 'SM_Life_Oil', X_OIL, 2.2, 2.2, z=0.01),
    lambda M, C: weeds(M, C),
    lambda M, C: steam_grate(M, C),
    lambda M, C: blade_sign(M, C),
]

# AO by piece: (distance, strength, lift); flat cards carry none
AO_SOLID = (0.35, 0.8, 0.3)
FLAT = ('SM_Life_Display', 'SM_Life_Posters', 'SM_Life_Run', 'SM_Life_Litter', 'SM_Life_Leaflets', 'SM_Life_Newspaper', 'SM_Life_Oil', 'SM_Life_Weeds',
        'SM_Life_Bunting', 'SM_Life_SteamGrate')
WALL = ('SM_Life_ACUnit', 'SM_Life_SatDish', 'SM_Life_PlyBoard', 'SM_Life_MeterBox', 'SM_Life_Laundry', 'SM_Life_Awning', 'SM_Life_BladeSign', 'SM_Life_CableSpan',
        'SM_Life_Pigeons_Ledge')


def export_glb(path, objs):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    pk.plain_names(objs)
    for o in bpy.context.view_layer.objects:
        o.select_set(o in objs)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
        export_texcoords=True, export_normals=True, export_vertex_color='ACTIVE', export_attributes=False,
        export_extras=False, export_skins=False, export_animations=False, export_image_format='AUTO',
        export_materials='EXPORT', export_morph=False, export_tangents=False,
    )
    pk.finish_glb(path)


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    only = None
    for a in argv:
        if a.startswith('only='):
            only = set(a[5:].split(','))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    imgs = [paint_kit(os.path.join(ROOT, f'art/textures/{TEX_NAMES[KIT]}.png')),
            paint_cut(os.path.join(ROOT, f'art/textures/{TEX_NAMES[CUT]}.png'))]
    mats = materials(imgs)
    coll = bpy.context.scene.collection
    built = [b(mats, coll) for b in BUILDERS]
    for ob, cols, emits, socks in built:
        if only and ob.name not in only:
            continue
        for c in cols:
            c.hide_render = True
        if ob.name.startswith(FLAT):
            pk.white_col(ob)
        else:
            dist, strength, lift = AO_SOLID
            planes = () if ob.name.startswith(WALL) else ((0.0, 1),)
            pk.bake_ao(ob, occluders=tuple(emits), planes=planes, samples=24, distance=dist, strength=strength, lift=lift)
        for e in emits:
            pk.white_col(e)
    all_socks = [s for _, _, _, ss in built for s in ss]
    base = {s: s.name.split('.')[0] for s in all_socks}
    total = 0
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
    for img, tn in zip(imgs, TEX_NAMES):
        img.filepath = f'//../textures/{tn}.png'
    os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
    ck.save_blend(os.path.join(ROOT, 'art/source/SM_CityLife.blend'))


if __name__ == '__main__':
    main()
