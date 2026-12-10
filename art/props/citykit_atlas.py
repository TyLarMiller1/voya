"""
City kit: the street the demo walks in daylight (1.1b), at curfew (1.3) and in the chase (2.2, 2.7).

    <blender python> art/props/build_city_kit.py
    <blender python> art/props/build_city_kit.py -- only=SM_OkoyeRepair,SM_Car_Sedan   # rebuild some pieces

Builds, from code, a modular kit of street pieces on four atlases (one material each):
  T_CityKit_D      (256)  architecture: brick, render, windows, doors, shutters, stoops,
                           cornices, iron (fire escapes, railings), shop glass
  T_CityStreet_D   (256)  the ground and the furniture: asphalt, paving, kerbs, road paint,
                           ironwork, cars, tarp, barriers, scaffold boards, cones, bins
  T_CitySigns_D    (256)  print and paint: the Halcyon billboard (a torn corner shows the
                           cereal ad it was pasted over), posters (Stay Bright, Unity Night in
                           30 days, curfew, MISSING), shop fascias, Okoye's sign (its second R
                           dead), the ghost sign on the corner store's side wall, street names
  T_CityCutout_D   (128, RGBA, alpha-tested) chain-link, scaffold netting, puddles,
                           the chalk hopscotch grid, a tag, the Halcyon stencil
  T_CityWreck_D    (256)  the burned-out bus: its side as one painted elevation (the city
                           line's cream and teal at the ends, blistered black over rust in
                           the middle, soot plumes over the window bays), nose, tail, roof,
                           the gutted inside, seat frames, melted tyres, scorched rims, the
                           half-burned destination blind
  T_CityShop_D     (256)  Okoye's shopfront: the lit shop painted behind the display (counter,
                           bench lamp, shelves of sets, a cracked suit screen), the aisle seen
                           through the door, sets' and radios' fronts, veneer, baize, pegboard,
                           the door's oxblood timber, kick plate and letterbox, brass

Pieces (SM_<Name>, metres, Z up, front faces -Y):
  facades   SM_Tenement_A (8 m, stoop, fire escape), SM_Tenement_B (6 m, rendered),
            SM_Shopfront_Pawn, SM_Shopfront_Laundry (8 m), SM_Shopfront_Shuttered (8 m),
            SM_CornerStore (8 m, shuttered, the stoop Leah remembers, a ghost sign on its
            side return), SM_OkoyeRepair (6 m: window of sets, glazed door, the sign)
            Pivot: the middle of the frontage at pavement level (the building line); the
            building runs back +Y. They are street-facing shells: the front, the reveals,
            the side walls when `sides`, no roof or back (never seen from the street).
  ground    SM_Pavement_4 (4 x 3 m footway with its kerb on the -Y edge, top at 0.15 m),
            SM_Road_4 (4 x 7 m carriageway with a centre line), SM_Road_Junction (7 x 7 m),
            SM_Road_Crossing (4 x 7 m, zebra worn off), SM_Kerb_Corner (3 x 3 m footway corner)
            Pivot: the piece's base centre; pieces tile at 4 m.
  furniture SM_StreetLamp (emit_lamp, SOCKET_Light), SM_Billboard_Halcyon, SM_BusStop,
            SM_Car_Sedan, SM_Car_Sedan_B, SM_Car_Covered, SM_Fence_ChainLink (3 m panel),
            SM_Barrier_Jersey, SM_Barrier_Crowd, SM_RoadWorks, SM_Scaffold_Bay, SM_Hoarding,
            SM_Hydrant, SM_TrashCan, SM_BinBags, SM_Newsbox, SM_Tree_Bare, SM_StreetSign_Main
  decals    SM_Decal_Hopscotch, SM_Decal_Puddle_A, SM_Decal_Puddle_B (2 cm proud of the ground)

Every solid piece carries UCX_<name>_NN boxes that hug the visible mesh. Baked AO lives in
the Col vertex colour. Writes (paths from the repository root):
  art/textures/T_City{Kit,Street,Signs,Cutout}_D.png
  public/assets/models/city/SM_<Name>.glb         (web build, texture embedded)
  art/export/unreal/props/city/SM_<Name>.fbx      (Unreal, UCX_ collision, SOCKET_/emit_)
  art/source/SM_CityKit.blend

Unreal: import the FBX with Combine Meshes and Import Collision (UCX_); each piece has one
material slot per atlas it uses (M_CityKit, M_CityStreet, M_CitySigns, M_CityCutout: the last
is Masked, opacity from the texture alpha, two-sided). docs/UNREAL_HANDOFF.md "City kit".
"""

import math
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import propkit as pk  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# material slots (one per atlas)
KIT, STREET, SIGNS, CUT = 0, 1, 2, 3   # WRECK = 4 (T_CityWreck_D, defined with its painter)
MAT_NAMES = ['M_CityKit', 'M_CityStreet', 'M_CitySigns', 'M_CityCutout', 'M_CityWreck']
TEX_NAMES = ['T_CityKit_D', 'T_CityStreet_D', 'T_CitySigns_D', 'T_CityCutout_D', 'T_CityWreck_D']


# ---------------------------------------------------------------------------
# the game's pixel font (src/ui/pixelFont.ts): one type for HUD and painted signs
# ---------------------------------------------------------------------------

def load_font():
    src = open(os.path.join(ROOT, 'src/ui/pixelFont.ts'), encoding='utf-8').read()
    body = src[src.index('const G'):]
    body = body[: body.index('};')]
    glyphs = {}
    for m in re.finditer(r"""^\s*(?:'((?:\\.|[^'])*)'|"([^"]*)"|([A-Za-z$_][\w$]*))\s*:\s*'([.# ]*)'""", body, re.M):
        key = m.group(1) if m.group(1) is not None else (m.group(2) if m.group(2) is not None else m.group(3))
        key = key.replace("\\'", "'").replace('\\\\', '\\')
        rows = [r for r in m.group(4).split(' ') if r]
        glyphs[key] = rows
    return glyphs


FONT = load_font()


def text_width(s, scale=1, adv=6):
    return (len(s) * adv - 1) * scale


# ---------------------------------------------------------------------------
# painting helpers on top of propkit.Paint (rows bottom-up)
# ---------------------------------------------------------------------------

class Canvas(pk.Paint):
    """propkit.Paint plus tileable noise, pixel text and a few street marks."""

    def tnoise(self, w, h, cell):
        """Value noise that tiles across w x h (grid wraps), smoothstepped."""
        gx = max(1, int(round(w / cell)))
        gy = max(1, int(round(h / cell)))
        g = self.rng.random((gy, gx)).astype(np.float32)
        ys = np.arange(h) * gy / h
        xs = np.arange(w) * gx / w
        y0 = np.floor(ys).astype(int)
        x0 = np.floor(xs).astype(int)
        fy = (ys - y0)[:, None]
        fx = (xs - x0)[None, :]
        fy = fy * fy * (3 - 2 * fy)
        fx = fx * fx * (3 - 2 * fx)
        y1 = (y0 + 1) % gy
        x1 = (x0 + 1) % gx
        y0 %= gy
        x0 %= gx
        a = g[y0][:, x0]
        b = g[y0][:, x1]
        c = g[y1][:, x0]
        d = g[y1][:, x1]
        return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy

    def tfbm(self, w, h, cell, octaves=3):
        s = np.zeros((h, w), np.float32)
        amp, tot = 1.0, 0.0
        for _ in range(octaves):
            s += self.tnoise(w, h, cell) * amp
            tot += amp
            amp *= 0.5
            cell = max(2.0, cell / 2)
        return s / tot

    def tmottle(self, r, cell, amp, steps=None):
        R = self.reg(r)
        h, w = R.shape[:2]
        nz = self.tfbm(w, h, cell)
        if steps:
            nz = np.floor(nz * steps) / steps + 0.5 / steps
        R *= (1 + amp * (nz - 0.5) * 2)[:, :, None]

    def col(self, c):
        return self.hex(c) if isinstance(c, str) else np.array(c, np.float32)

    def text(self, r, x, y, s, col, scale=1, k=1.0, adv=6, dead=(), dead_col=None, shadow=None):
        """Pixel text with its top-left at (x, y) measured from the region's TOP-left (rows down)."""
        R = self.reg(r)
        h, w = R.shape[:2]
        c = self.col(col)
        dc = self.col(dead_col) if dead_col is not None else None
        for i, ch in enumerate(s):
            rows = FONT.get(ch) or FONT.get(ch.upper())
            if not rows:
                continue
            cc = dc if (i in dead and dc is not None) else c
            for ry, row in enumerate(rows):
                for rx, px in enumerate(row):
                    if px != '#':
                        continue
                    for sy in range(scale):
                        for sx in range(scale):
                            X = x + (i * adv + rx) * scale + sx
                            Y = h - 1 - (y + ry * scale + sy)
                            if 0 <= X < w and 0 <= Y < h:
                                if shadow is not None and 0 <= Y - 1 < h and X + 1 < w:
                                    R[Y - 1, X + 1] = R[Y - 1, X + 1] * 0.4 + self.col(shadow) * 0.6
                                R[Y, X] = R[Y, X] * (1 - k) + cc * k

    @staticmethod
    def sign_glyph(ch, bold=True):
        """A glyph of the game's pixel font as a 0/1 array (rows down); `bold` thickens every
        vertical stroke one font pixel to the right (6 x 7): the sign-writer's face."""
        rows = FONT.get(ch) or FONT.get(ch.upper()) or []
        g = np.zeros((7, 6 if bold else 5), np.uint8)
        for ry, row in enumerate(rows[:7]):
            for rx, px in enumerate(row[:5]):
                if px == '#':
                    g[ry, rx] = 1
                    if bold:
                        g[ry, rx + 1] = 1
        return g

    @staticmethod
    def sign_width(s, sx=1, bold=True, gap=1):
        """Width in texels of sign_text(s) (no trailing gap)."""
        adv = (6 if bold else 5) + gap
        return (len(s) * adv - gap) * sx

    def sign_text(self, r, x, y, s, col, sx=1, sy=1, bold=True, gap=1, k=1.0, dead=(), dead_col=None, shadow=None):
        """
        Signage lettering, sized to be read at 320x240 from across a street: the pixel font
        made bold (two-texel stems at sx 1), scaled sx by sy texels per font pixel (a fascia
        painted on a stretched quad uses sx != sy so the letters land square on the wall),
        `gap` font pixels between letters. (x, y) is the top-left from the region's TOP.
        `dead` letters (indices) are drawn as their unlit tube: the plain (not bold) glyph's
        outline only, in dead_col: a dark tube and a missing letter. `shadow`: a one-texel
        drop shadow (down-right) under each lit letter.
        """
        R = self.reg(r)
        h, w = R.shape[:2]
        c = self.col(col)
        adv = ((6 if bold else 5) + gap) * sx
        mask = np.zeros((h, w), bool)
        for i, ch in enumerate(s):
            ox = x + i * adv
            if i in dead:
                g = self.sign_glyph(ch, bold=False)
                cc = self.col(dead_col if dead_col is not None else '#2a2622')
                # the tube: one texel wide along the middle of each stroke
                for ry in range(7):
                    for rx in range(5):
                        if not g[ry, rx]:
                            continue
                        X = ox + rx * sx + sx // 2 + (sx // 2 if bold else 0)
                        for yy in range(sy):
                            Y = h - 1 - (y + ry * sy + yy)
                            if 0 <= X < w and 0 <= Y < h:
                                R[Y, X] = R[Y, X] * 0.3 + cc * 0.7
                        if rx + 1 < 5 and g[ry, rx + 1]:
                            for xx in range(sx):
                                Y = h - 1 - (y + ry * sy + sy // 2)
                                if 0 <= X + xx < w and 0 <= Y < h:
                                    R[Y, X + xx] = R[Y, X + xx] * 0.3 + cc * 0.7
                continue
            g = self.sign_glyph(ch, bold)
            gh, gw = g.shape
            for ry in range(gh):
                for rx in range(gw):
                    if not g[ry, rx]:
                        continue
                    X0 = ox + rx * sx
                    Ytop = h - 1 - (y + ry * sy)
                    for yy in range(sy):
                        Y = Ytop - yy
                        if 0 <= Y < h:
                            a, b = max(0, X0), min(w, X0 + sx)
                            if a < b:
                                mask[Y, a:b] = True
        if shadow is not None:
            sh = np.zeros_like(mask)
            sh[:-1, 1:] = mask[1:, :-1]
            sh &= ~mask
            R[sh] = R[sh] * 0.35 + self.col(shadow) * 0.65
        R[mask] = R[mask] * (1 - k) + c * k

    def rect(self, r, x0, y0, x1, y1, col, k=1.0):
        """Fill [x0,x1) x [y0,y1) inside a region (rows bottom-up)."""
        R = self.reg(r)
        R[y0:y1, x0:x1] = R[y0:y1, x0:x1] * (1 - k) + self.col(col) * k

    def frame(self, r, x0, y0, x1, y1, col, t=1, k=1.0):
        self.rect(r, x0, y0, x1, y0 + t, col, k)
        self.rect(r, x0, y1 - t, x1, y1, col, k)
        self.rect(r, x0, y0, x0 + t, y1, col, k)
        self.rect(r, x1 - t, y0, x1, y1, col, k)

    def streaks(self, r, count, col, k=0.25, width=(1, 3), full=True):
        """Rain streaks: vertical washes the full height of the region (so a tiling wall still tiles)."""
        R = self.reg(r)
        h, w = R.shape[:2]
        c = self.col(col)
        for _ in range(count):
            x = int(self.rng.random() * w)
            wd = int(width[0] + self.rng.random() * (width[1] - width[0] + 1))
            kk = k * (0.5 + 0.5 * self.rng.random())
            y0 = 0 if full else int(self.rng.random() * h * 0.6)
            for dx in range(wd):
                xx = (x + dx) % w
                R[y0:, xx] = R[y0:, xx] * (1 - kk) + c * kk

    def speckle(self, r, n, col, k=1.0, size=1):
        R = self.reg(r)
        h, w = R.shape[:2]
        c = self.col(col)
        for _ in range(n):
            x = int(self.rng.random() * (w - size + 1))
            y = int(self.rng.random() * (h - size + 1))
            R[y:y + size, x:x + size] = R[y:y + size, x:x + size] * (1 - k) + c * k

    def crack(self, r, x, y, n, f=0.45, wrap=True):
        """A crooked one-texel crack walked from (x, y)."""
        R = self.reg(r)
        h, w = R.shape[:2]
        dx, dy = (1 if self.rng.random() < 0.5 else -1), (1 if self.rng.random() < 0.5 else -1)
        for _ in range(n):
            if wrap:
                x %= w
                y %= h
            if 0 <= x < w and 0 <= y < h:
                R[y, x] *= f
            if self.rng.random() < 0.55:
                x += dx
            else:
                y += dy
            if self.rng.random() < 0.08:
                dx = -dx


def bricks(p, r, base, mortar, bw=8, bh=4, var=0.12, seed=0):
    """Running bond, tileable (the region is a multiple of the brick): bw x bh texels incl. a one-texel joint."""
    R = p.reg(r)
    h, w = R.shape[:2]
    rng = np.random.default_rng(seed)
    b = p.col(base)
    mo = p.col(mortar)
    for row in range(h // bh):
        off = (bw // 2) * (row % 2)
        for col in range(w // bw + 1):
            x0 = col * bw - off
            v = 1 + var * (rng.random() - 0.5) * 2
            hue = np.array([1 + 0.06 * (rng.random() - 0.5), 1, 1 - 0.06 * (rng.random() - 0.5)], np.float32)
            for x in range(x0, x0 + bw - 1):
                xx = x % w
                R[row * bh: row * bh + bh - 1, xx] = b * v * hue
        R[row * bh + bh - 1, :] = mo
        for col in range(w // bw + 1):
            R[row * bh: row * bh + bh, (col * bw - off + bw - 1) % w] = mo


# ---------------------------------------------------------------------------
# atlas regions (x0, y0, x1, y1 in pixels of that atlas, y up)
# ---------------------------------------------------------------------------
# T_CityKit_D
K_BRICK = (0, 128, 128, 256)      # 3.2 m square at 40 texels/m, tiles
K_BRICK2 = (128, 192, 192, 256)   # yellow stock brick, 1.6 m, tiles
K_RENDER = (192, 192, 256, 256)   # painted render, 1.6 m, tiles
K_WIN_A = (128, 152, 152, 192)    # sash window, dark glass
K_WIN_B = (152, 152, 176, 192)    # nets in the lower sash
K_WIN_C = (176, 152, 200, 192)    # boarded
K_WIN_D = (200, 152, 224, 192)    # taped X, blind half down
K_WIN_E = (224, 152, 248, 192)    # a pot plant long dead, a hand-lettered card
K_SILL = (128, 144, 192, 152)     # stone sill / lintel strip
K_CORNICE = (128, 128, 192, 144)  # moulded cornice band
K_STOOP = (192, 128, 256, 152)    # worn stone steps
K_SHUTTER = (0, 64, 64, 128)      # roller shutter, 3.2 m tiles across
K_SHOPWIN = (64, 64, 128, 128)    # whitewashed shop glass
K_OKOYEWIN = (128, 64, 192, 128)  # Okoye's window: sets on shelves
K_DOOR = (192, 64, 224, 128)      # panelled street door with fanlight
K_OKOYEDOOR = (224, 64, 256, 128)  # glazed shop door, OPEN card, bell
K_SHOPDOOR = (0, 0, 32, 64)       # shop door papered over
K_CONCRETE = (32, 0, 96, 32)      # plinth / render base, tiles 1.6 m
K_IRON = (96, 0, 128, 32)         # black iron with rust
K_TRIM = (128, 0, 160, 32)        # dark painted timber (shopfront)
K_PIPE = (160, 0, 176, 32)        # cast-iron downpipe
K_AC = (176, 0, 208, 32)          # a window air-conditioner's face
K_GRILLE = (208, 0, 240, 32)      # basement window bars
K_DARK = (240, 0, 256, 16)        # flat near-black (recess backs)
K_REVEAL = (32, 32, 96, 64)       # brick reveal strip (window jambs)
K_FIREGRATE = (96, 32, 128, 64)   # fire escape grating
K_TARROOF = (128, 32, 192, 64)    # parapet coping / tar
K_SHOPWIN2 = (192, 32, 256, 64)   # a shop's dark glass with stock left on display

# T_CityStreet_D
S_ASPHALT = (0, 128, 128, 256)    # 4 m square at 32 texels/m, tiles
S_PAVE = (128, 128, 256, 256)     # 4 m square of 1 m flags, tiles
S_KERB = (0, 112, 128, 128)       # 4 m of kerb: face (rows 0-5) and top
S_LINE_Y = (0, 104, 64, 112)      # worn yellow centre line
S_LINE_W = (64, 104, 128, 112)    # worn white
S_MANHOLE = (128, 96, 160, 128)
S_DRAIN = (160, 96, 192, 128)
S_HYDRANT = (192, 96, 224, 128)
S_NEWSBOX = (224, 96, 256, 128)
S_PAINT_A = (0, 64, 64, 96)       # car paint: oxblood, rust at the sills
S_PAINT_B = (64, 64, 128, 96)     # car paint: faded teal
S_CARGLASS = (128, 64, 160, 96)
S_CARFRONT = (160, 64, 192, 96)
S_CARBACK = (192, 64, 224, 96)
S_TYRE = (224, 64, 256, 96)
S_TARP = (0, 32, 64, 64)
S_GALV = (64, 32, 96, 64)         # galvanised steel
S_GREEN = (96, 32, 128, 64)       # municipal green paint, chipped
S_BARRIER = (128, 32, 192, 64)    # red/white board (top), CLOSED plate (bottom)
S_PLANK = (192, 32, 256, 64)      # scaffold boards
S_CONE = (0, 0, 32, 32)
S_RUBBLE = (32, 0, 64, 32)
S_LAMPHEAD = (64, 0, 96, 32)
S_PLY = (96, 0, 128, 32)          # weathered plywood
S_BIN = (128, 0, 160, 32)
S_BAG = (160, 0, 192, 32)
S_HOARD = (192, 0, 256, 32)       # painted hoarding

# T_CitySigns_D
G_BILLBOARD = (0, 128, 256, 256)
G_P_STAY = (0, 80, 48, 128)
G_P_UNITY = (48, 80, 96, 128)
G_P_CURFEW = (96, 80, 144, 128)
G_P_MISSING = (144, 80, 192, 128)
G_BUSAD = (192, 64, 256, 128)
G_OKOYE = (0, 48, 128, 80)
G_STORESIGN = (128, 48, 192, 80)  # GROCERY / DELI
G_PAWN = (0, 32, 64, 48)
G_LAUNDRY = (64, 32, 128, 48)
G_GHOST = (0, 0, 96, 32)          # COLD DRINKS ghost sign on brick
G_MAINST = (96, 16, 128, 24)
G_TIMETABLE = (96, 0, 112, 16)
G_P_STAY2 = (128, 0, 160, 48)     # the small Stay Bright sticker / handbill
G_NOTICE = (160, 0, 192, 48)      # Halcyon notice: CURFEW AT DUSK (bus stop)
G_BLADE = (192, 0, 256, 32)       # Okoye's blade sign TV . RADIO
G_DARKSIGN = (112, 0, 128, 16)    # dead sign board
G_OPENCARD = (192, 32, 256, 64)   # Okoye's OPEN card in the door glass (0.56 x 0.28 m: 114 texels/m)

# T_CityCutout_D (128 px; doubled when used as UVs on the 256 grid: cut())
C_CHAIN = (0, 64, 64, 128)
C_NET = (64, 64, 128, 128)
C_PUDDLE_A = (0, 32, 64, 64)
C_PUDDLE_B = (0, 0, 64, 32)
C_HOPSCOTCH = (64, 0, 96, 64)
C_TAG = (96, 32, 128, 64)
C_STENCIL = (96, 0, 128, 32)


def cut(r):
    return tuple(v * 2 for v in r)


# ---------------------------------------------------------------------------
# T_CityKit_D: architecture
# ---------------------------------------------------------------------------

def sash_window(p, r, glass='#1b2126', frame='#8a8475', variant='a'):
    x0, y0, x1, y1 = r
    w, h = x1 - x0, y1 - y0
    p.fill(r, frame)
    p.mottle(r, 6, 0.08, steps=3)
    # two sashes of dark glass, a glazing bar up the middle
    p.rect(r, 2, 2, w - 2, h // 2 - 1, glass)
    p.rect(r, 2, h // 2 + 1, w - 2, h - 2, glass)
    # the overcast sky caught in the upper sash: a cold diagonal sheen
    for i in range(h // 2 - 4):
        xx = 3 + i // 2
        if xx < w - 3:
            p.rect(r, xx, h // 2 + 2 + i, min(w - 2, xx + 4), h // 2 + 3 + i, '#55626c', 0.55)
    p.rect(r, w // 2, 2, w // 2 + 1, h - 2, frame, 0.9)
    p.rect(r, 2, h // 2 - 1, w - 2, h // 2 + 1, frame)
    p.rect(r, 0, 0, w, 2, '#5c574c')
    p.reg(r)[2:4, 2:w - 2] *= 0.7
    if variant == 'b':
        # yellowed nets in the lower sash, gathered in the middle
        for y in range(3, h // 2 - 1):
            p.rect(r, 2, y, w - 2, y + 1, '#a29a84' if (y % 2) else '#8e8772', 0.85)
        p.rect(r, w // 2 - 2, 3, w // 2 + 2, h // 2 - 2, '#6a6454', 0.5)
    elif variant == 'c':
        # boarded: grey boards, nail heads, a Halcyon notice stapled on
        p.rect(r, 1, 1, w - 1, h - 1, '#5a5446')
        for yy in range(1, h - 1, (h - 2) // 3):
            p.rect(r, 1, yy, w - 1, yy + 1, '#2c2a24')
            for xx in (2, w - 4):
                p.rect(r, xx, yy + 2, xx + 1, yy + 3, '#1e1c18')
        p.mottle(r, 5, 0.14, steps=3)
        p.rect(r, 5, h - 16, w - 6, h - 5, '#a8a490')
        p.rect(r, 6, h - 8, w - 7, h - 7, '#2a3440')
        p.rect(r, 6, h - 11, w - 9, h - 10, '#4a4a44')
        p.rect(r, 6, h - 13, w - 8, h - 12, '#4a4a44')
        p.runs(r, 2, w - 2, h - 2, 4, (6, 14), '#3a362c', 0.45)
    elif variant == 'd':
        # a blind half down over glass taped in an X
        p.rect(r, 2, h // 2 + 6, w - 2, h - 2, '#a09a86')
        for yy in range(h // 2 + 6, h - 2, 2):
            p.rect(r, 2, yy, w - 2, yy + 1, '#7e7868')
        p.rect(r, 2, h // 2 + 5, w - 2, h // 2 + 6, '#4a4638')
        n = h // 2 - 4
        for t in range(n):
            xa = 2 + int(t * (w - 5) / n)
            p.rect(r, xa, 2 + t, xa + 1, 3 + t, '#8c8466', 0.8)
            p.rect(r, w - 3 - xa + 2, 2 + t, w - 2 - xa + 2, 3 + t, '#8c8466', 0.8)
    elif variant == 'e':
        # a dead plant on the sill, a card in the corner of the glass
        p.rect(r, 4, 3, 9, 7, '#5a3a28')
        p.rect(r, 5, 7, 6, 12, '#3a3424')
        p.rect(r, 7, 7, 8, 10, '#3a3424')
        p.rect(r, 6, 11, 8, 12, '#4a4228')
        p.rect(r, w - 10, h // 2 + 3, w - 3, h // 2 + 9, '#b0a88c')
        p.rect(r, w - 9, h // 2 + 6, w - 4, h // 2 + 7, '#3c3a34')
        p.rect(r, w - 9, h // 2 + 4, w - 5, h // 2 + 5, '#3c3a34')
    p.grain(r, 0.05)


def paint_kit(path):
    p = Canvas(256, seed=21, base=(0.4, 0.4, 0.4))

    # brick: oxblood-brown, soot, the rain's long washes (full height, so it still tiles)
    bricks(p, K_BRICK, '#5e3a2e', '#6a6456', 8, 4, 0.14, seed=3)
    p.tmottle(K_BRICK, 32, 0.12, steps=4)
    p.streaks(K_BRICK, 16, '#2a2622', 0.22, (1, 4))
    p.streaks(K_BRICK, 6, '#8a8676', 0.12, (2, 5))
    for _ in range(5):
        x, y = int(p.rng.random() * 110) + 9, int(p.rng.random() * 110) + 9
        p.stain(K_BRICK, x, y, 6 + p.rng.random() * 8, 4 + p.rng.random() * 6, '#3c2a22', 0.35, 0.85, 0.4)
    p.speckle(K_BRICK, 40, '#7a6a5a', 0.6)
    p.grain(K_BRICK, 0.06)

    bricks(p, K_BRICK2, '#7a6c54', '#5c584c', 8, 4, 0.12, seed=4)
    p.tmottle(K_BRICK2, 16, 0.12, steps=4)
    p.streaks(K_BRICK2, 8, '#2e2a24', 0.25, (1, 3))
    p.grain(K_BRICK2, 0.06)

    # render: tired sage paint. The tile carries only what reads as surface (mottle, rain
    # streaks, grain, one faint hairline): it repeats every 1.6 m, so any feature with a
    # shape (the old blown patches, three cracks) stood on an exact grid down a whole front
    # (ART r4 #6). The places blown down to the brick are geometry, scattered per facade
    # (build_city_kit.blown_render).
    p.fill(K_RENDER, '#6f7a6e')
    p.tmottle(K_RENDER, 16, 0.12, steps=4)
    p.streaks(K_RENDER, 10, '#3a3e36', 0.22, (1, 3))
    p.crack(K_RENDER, int(p.rng.random() * 64), int(p.rng.random() * 64), 22, 0.3)
    p.grain(K_RENDER, 0.05)

    sash_window(p, K_WIN_A, variant='a')
    sash_window(p, K_WIN_B, variant='b')
    sash_window(p, K_WIN_C, variant='c')
    sash_window(p, K_WIN_D, variant='d')
    sash_window(p, K_WIN_E, frame='#6c7266', variant='e')

    p.fill(K_SILL, '#8c897c')
    p.mottle(K_SILL, 4, 0.1, steps=3)
    p.reg(K_SILL)[6:8] *= 0.7
    p.reg(K_SILL)[0:1] *= 0.6
    p.grain(K_SILL, 0.06)

    # cornice: bands of moulding, dentils, soot run down from it
    p.fill(K_CORNICE, '#77746a')
    R = p.reg(K_CORNICE)
    for y, f in ((0, 0.45), (1, 0.6), (4, 0.7), (5, 1.15), (6, 1.1), (9, 0.55), (10, 1.2), (13, 0.75), (14, 1.15), (15, 0.9)):
        R[y] *= f
    for x in range(0, 64, 4):
        R[2:4, x] *= 0.55
    p.mottle(K_CORNICE, 6, 0.12, steps=3)
    p.runs(K_CORNICE, 0, 64, 3, 6, (2, 3), '#2a2824', 0.5)

    # stoop: worn sandstone, darker where feet go, a chipped nosing
    p.fill(K_STOOP, '#7a766a')
    p.mottle(K_STOOP, 8, 0.1, steps=3)
    p.stain(K_STOOP, 32, 12, 18, 6, '#55524a', 0.45, 0.9, 0.3)
    p.reg(K_STOOP)[0:2] *= 0.6
    p.reg(K_STOOP)[22:24] *= 1.12
    for _ in range(6):
        x = int(p.rng.random() * 60)
        p.rect(K_STOOP, x, 22, x + 2, 24, '#4a463e')
    p.speckle(K_STOOP, 30, '#9a968a', 0.5)
    p.grain(K_STOOP, 0.06)

    # roller shutter: galvanised slats, rust weeping from the slats, a tag, the padlock eye
    p.fill(K_SHUTTER, '#6b6e6c')
    R = p.reg(K_SHUTTER)
    for y in range(64):
        R[y] *= (0.78, 1.0, 1.1, 0.9)[y % 4]
    p.tmottle(K_SHUTTER, 16, 0.08)
    p.runs(K_SHUTTER, 0, 64, 62, 9, (10, 40), '#5a3a26', 0.5)
    p.runs(K_SHUTTER, 0, 64, 30, 6, (6, 20), '#4a3020', 0.4)
    for i in range(26):
        x = 10 + i
        y = 30 + int(4 * math.sin(i * 0.6)) + (i // 9)
        p.rect(K_SHUTTER, x, y, x + 1, y + 2, '#2a1e22', 0.85)
    for i in range(18):
        x = 30 + i
        y = 24 + int(3 * math.sin(i * 0.9 + 1))
        p.rect(K_SHUTTER, x, y, x + 1, y + 1, '#6a2a22', 0.75)
    p.rect(K_SHUTTER, 29, 0, 35, 3, '#2a2a28')
    p.rect(K_SHUTTER, 31, 3, 33, 5, '#3a3a36')
    p.grain(K_SHUTTER, 0.05)

    # whitewashed glass: lime swirls, a wiped peephole, a CLOSED card
    p.fill(K_SHOPWIN, '#9c9a8e')
    R = p.reg(K_SHOPWIN)
    for k in range(9):
        cx, cy, rr = p.rng.random() * 64, p.rng.random() * 64, 8 + p.rng.random() * 14
        for t in np.linspace(0, math.pi * 1.6, 60):
            x = int(cx + rr * math.cos(t + k))
            y = int(cy + rr * math.sin(t + k) * 0.6)
            if 0 <= x < 64 and 0 <= y < 64:
                R[y, x] *= 0.82
    p.tmottle(K_SHOPWIN, 16, 0.08)
    # the wiped peephole low and right, clear of the card (ART r7 #11: its rim touched the D's
    # foot and the card read "CLOSEQ" at 320 x 240)
    p.stain(K_SHOPWIN, 55, 14, 5, 4, '#1a1e20', 0.9, 1.0, 0.4)
    p.rect(K_SHOPWIN, 0, 0, 64, 2, '#2a2824')
    # the card with a clear margin round the word (the swirls ran up to the D)
    p.rect(K_SHOPWIN, 5, 35, 51, 49, '#c4bca4')
    p.text(K_SHOPWIN, 11, 18, 'CLOSED', '#6a2a20')
    p.grain(K_SHOPWIN, 0.04)

    # Okoye's window: a dark shop, shelves of sets, one screen still holding snow
    p.fill(K_OKOYEWIN, '#121416')
    for sy in (4, 24, 44):
        p.rect(K_OKOYEWIN, 0, sy, 64, sy + 2, '#3a2c20')
    rng = np.random.default_rng(7)
    for sy in (6, 26, 46):
        x = 2
        while x < 60:
            w = int(8 + rng.random() * 8)
            hgt = int(9 + rng.random() * 7)
            if x + w > 62:
                break
            body = ['#4a463c', '#2e2c28', '#5a4a34', '#3c3e3a'][int(rng.random() * 4)]
            p.rect(K_OKOYEWIN, x, sy, x + w, sy + hgt, body)
            if rng.random() < 0.75:
                p.rect(K_OKOYEWIN, x + 1, sy + 2, x + w - 3, sy + hgt - 2, '#1c2226')
                p.rect(K_OKOYEWIN, x + w - 2, sy + 2, x + w - 1, sy + 4, '#8a7a5a')
            else:
                for yy2 in range(sy + 2, sy + hgt - 2):
                    p.rect(K_OKOYEWIN, x + 2, yy2, x + w - 2, yy2 + 1, '#5a5448' if yy2 % 2 else '#3a362e')
            x += w + 1 + int(rng.random() * 2)
    R = p.reg(K_OKOYEWIN)
    sn = rng.random((8, 10)) * 0.5 + 0.35
    R[28:36, 26:36] = (sn[:, :, None] * np.array([0.78, 0.84, 0.86], np.float32)).astype(np.float32)
    p.rect(K_OKOYEWIN, 4, 55, 60, 63, '#b4aa8c')
    p.text(K_OKOYEWIN, 5, 1, 'ALL MAKES', '#3a2a20', k=0.9)
    for i in range(40):
        p.rect(K_OKOYEWIN, 20 + i // 2, 63 - i, 26 + i // 2, 64 - i, '#56636c', 0.22)
    p.rect(K_OKOYEWIN, 0, 0, 64, 2, '#6a6458', 0.6)
    p.grain(K_OKOYEWIN, 0.05)

    # street door: four panels, bottle green worn to grey wood, brass letterbox, fanlight
    p.fill(K_DOOR, '#2c4236')
    p.mottle(K_DOOR, 6, 0.1, steps=3)
    for (a, b, c, d) in ((4, 6, 14, 26), (18, 6, 28, 26), (4, 30, 14, 50), (18, 30, 28, 50)):
        p.frame(K_DOOR, a, b, c, d, '#1c2c24')
        p.rect(K_DOOR, a + 1, d - 1, c - 1, d, '#3e5a4a')
    p.rect(K_DOOR, 0, 52, 32, 64, '#5c584a')
    p.rect(K_DOOR, 2, 54, 30, 62, '#1a2024')
    for x in range(4, 30, 5):
        p.rect(K_DOOR, x, 54, x + 1, 62, '#5c584a')
    p.rect(K_DOOR, 10, 28, 22, 30, '#8a7442')
    p.rect(K_DOOR, 26, 26, 28, 30, '#7a6a44')
    p.stain(K_DOOR, 16, 6, 12, 5, '#6a6a5c', 0.6, 0.9, 0.5)
    p.stain(K_DOOR, 27, 40, 3, 7, '#6a6a5c', 0.5, 0.9, 0.5)
    p.grain(K_DOOR, 0.06)

    # Okoye's door: aluminium, glass, an OPEN card on a string, PUSH worn off the kick plate
    p.fill(K_OKOYEDOOR, '#7a7a74')
    p.rect(K_OKOYEDOOR, 3, 4, 29, 60, '#161a1c')
    for i in range(28):
        p.rect(K_OKOYEDOOR, 6 + i // 3, 58 - i * 2 + 1, 10 + i // 3, 60 - i * 2, '#4a565e', 0.3)
    p.rect(K_OKOYEDOOR, 3, 22, 29, 24, '#6a6a64')
    # the OPEN card itself is its own quad on T_CitySigns_D (G_OPENCARD, at the sign's density):
    # here only its string to the suction hook, and the card's shadow on the glass
    p.rect(K_OKOYEDOOR, 7, 34, 26, 35, '#0c0e10', 0.6)
    p.line(K_OKOYEDOOR, (9, 42), (16, 50), 0.8, '#2a2620')
    p.line(K_OKOYEDOOR, (23, 42), (16, 50), 0.8, '#2a2620')
    p.rect(K_OKOYEDOOR, 15, 50, 17, 51, '#3e4446')
    p.rect(K_OKOYEDOOR, 26, 26, 28, 32, '#3a3832')
    p.rect(K_OKOYEDOOR, 0, 0, 32, 4, '#4a4a46')
    p.grain(K_OKOYEDOOR, 0.05)

    # a dead shop's door papered over with newsprint
    p.fill(K_SHOPDOOR, '#3a3630')
    p.rect(K_SHOPDOOR, 3, 6, 29, 58, '#8c887a')
    for y in range(8, 56, 2):
        p.rect(K_SHOPDOOR, 5, y, 27, y + 1, '#6a665a', 0.7)
    p.rect(K_SHOPDOOR, 5, 46, 27, 52, '#3c3a34', 0.6)
    p.rect(K_SHOPDOOR, 4, 6, 28, 10, '#b4ac94', 0.7)
    p.stain(K_SHOPDOOR, 20, 30, 6, 10, '#5a5444', 0.5, 0.8, 0.4)
    p.grain(K_SHOPDOOR, 0.06)

    p.fill(K_CONCRETE, '#5e5c56')
    p.tmottle(K_CONCRETE, 16, 0.12, steps=4)
    p.speckle(K_CONCRETE, 50, '#44423e', 0.6)
    p.grain(K_CONCRETE, 0.07)

    p.fill(K_IRON, '#211f1d')
    p.mottle(K_IRON, 6, 0.2, steps=3)
    for _ in range(4):
        p.stain(K_IRON, p.rng.random() * 32, p.rng.random() * 32, 3, 2, '#4e2e1c', 0.6, 0.9, 0.5)
    p.runs(K_IRON, 0, 32, 30, 4, (6, 20), '#4a2c1c', 0.5)

    p.fill(K_TRIM, '#2a2b25')
    p.mottle(K_TRIM, 6, 0.12, steps=3)
    for _ in range(6):
        p.stain(K_TRIM, p.rng.random() * 32, p.rng.random() * 32, 2, 1.5, '#5a4a36', 0.7, 0.9, 0.4)
    p.grain(K_TRIM, 0.08, run=3)

    p.fill(K_PIPE, '#1e2420')
    p.mottle(K_PIPE, 4, 0.2, steps=3)
    p.reg(K_PIPE)[:, 4:6] *= 1.4

    p.fill(K_AC, '#8a8676')
    for y in range(4, 28, 2):
        p.rect(K_AC, 3, y, 29, y + 1, '#4a483e')
    p.runs(K_AC, 2, 30, 4, 4, (4, 4), '#5a3a26', 0.6)
    p.frame(K_AC, 0, 0, 32, 32, '#5c5a50')

    p.fill(K_GRILLE, '#101214')
    for x in range(2, 32, 5):
        p.rect(K_GRILLE, x, 0, x + 2, 32, '#2a2622')
    p.rect(K_GRILLE, 0, 14, 32, 16, '#2a2622')
    p.runs(K_GRILLE, 0, 32, 30, 3, (6, 16), '#4a2c1c', 0.5)

    p.fill(K_DARK, '#0e0f10')

    bricks(p, K_REVEAL, '#4e3228', '#55504a', 8, 4, 0.14, seed=9)
    p.reg(K_REVEAL)[:] *= 0.8
    p.grain(K_REVEAL, 0.06)

    p.fill(K_FIREGRATE, '#0c0c0c')
    for x in range(0, 32, 3):
        p.rect(K_FIREGRATE, x, 0, x + 1, 32, '#2c2826')
    for y in range(0, 32, 8):
        p.rect(K_FIREGRATE, 0, y, 32, y + 1, '#2c2826')
    p.runs(K_FIREGRATE, 0, 32, 31, 4, (8, 20), '#4a2c1c', 0.5)

    p.fill(K_TARROOF, '#3a3834')
    p.tmottle(K_TARROOF, 16, 0.12, steps=3)
    p.reg(K_TARROOF)[0:3] *= 0.7

    # dark shop glass with what was left on display: a dummy's torso, a price card
    p.fill(K_SHOPWIN2, '#14181a')
    p.rect(K_SHOPWIN2, 8, 2, 18, 22, '#3a3630')
    p.rect(K_SHOPWIN2, 11, 22, 15, 26, '#4a4438')
    p.rect(K_SHOPWIN2, 30, 2, 60, 6, '#2a2620')
    p.rect(K_SHOPWIN2, 36, 6, 44, 12, '#a89c80', 0.7)
    for i in range(24):
        p.rect(K_SHOPWIN2, 20 + i, 31 - i, 24 + i, 32 - i, '#4a565e', 0.25)
    p.grain(K_SHOPWIN2, 0.05)

    p.posterize(48)
    return p.save(path, 'T_CityKit_D')


# ---------------------------------------------------------------------------
# T_CityStreet_D: ground and furniture
# ---------------------------------------------------------------------------

def paint_street(path):
    p = Canvas(256, seed=33, base=(0.4, 0.4, 0.4))

    # asphalt: wet and dark, aggregate, cracks sealed with tar, a patch, an oil bloom
    p.fill(S_ASPHALT, '#34373a')
    p.tmottle(S_ASPHALT, 32, 0.14, steps=5)
    p.tmottle(S_ASPHALT, 8, 0.06)
    p.speckle(S_ASPHALT, 500, '#4a4c4e', 0.5)
    p.speckle(S_ASPHALT, 300, '#26282a', 0.6)
    for _ in range(7):
        p.crack(S_ASPHALT, int(p.rng.random() * 128), int(p.rng.random() * 128), 70, 0.45)
    for _ in range(3):
        p.crack(S_ASPHALT, int(p.rng.random() * 128), int(p.rng.random() * 128), 60, 0.25)
    p.rect(S_ASPHALT, 70, 20, 104, 44, '#2c2e30', 0.7)
    p.frame(S_ASPHALT, 70, 20, 104, 44, '#202224', 1, 0.8)
    p.stain(S_ASPHALT, 30, 90, 10, 7, '#1e1e22', 0.45, 0.85, 0.4, rings=1)
    p.stain(S_ASPHALT, 96, 100, 5, 4, '#22222a', 0.4, 0.9, 0.4)
    p.grain(S_ASPHALT, 0.05)

    # paving: 1 m flags each its own grey, cracks, gum, a sunken wet one, weeds in the joints
    p.fill(S_PAVE, '#6a6862')
    R = p.reg(S_PAVE)
    rng = np.random.default_rng(5)
    for j in range(4):
        for i in range(4):
            R[j * 32:(j + 1) * 32, i * 32:(i + 1) * 32] *= 0.86 + 0.24 * rng.random()
    p.tmottle(S_PAVE, 16, 0.08, steps=4)
    p.stain(S_PAVE, 80, 48, 13, 11, '#46464a', 0.5, 0.85, 0.3)
    for j in range(4):
        R[j * 32, :] = p.hex('#2e2e2c')
        R[:, j * 32] = p.hex('#2e2e2c')
    for _ in range(14):
        x, y = int(rng.random() * 4) * 32, int(rng.random() * 128)
        R[y:y + 2, x:x + 1] = p.hex('#3a4a2c')
    for _ in range(5):
        p.crack(S_PAVE, int(rng.random() * 128), int(rng.random() * 128), 30, 0.55)
    p.speckle(S_PAVE, 40, '#8c8a82', 0.7)
    p.speckle(S_PAVE, 30, '#2c2c2a', 0.4)
    p.grain(S_PAVE, 0.05)

    # kerb: dark wet face (rows 0-5), granite top with joints every metre
    p.fill(S_KERB, '#706e68')
    p.rect(S_KERB, 0, 0, 128, 6, '#3c3c3a')
    p.rect(S_KERB, 0, 6, 128, 7, '#2a2a28')
    for x in range(0, 128, 32):
        p.rect(S_KERB, x, 0, x + 1, 16, '#2a2a28')
    p.mottle(S_KERB, 6, 0.1, steps=3)
    p.speckle(S_KERB, 40, '#8a8880', 0.5)

    p.fill(S_LINE_Y, '#8a7a3e')
    p.mottle(S_LINE_Y, 4, 0.25, steps=3)
    for _ in range(30):
        x = int(p.rng.random() * 62)
        p.rect(S_LINE_Y, x, 0, x + 2, 8, '#34373a', 0.8)
    p.fill(S_LINE_W, '#9a9a92')
    p.mottle(S_LINE_W, 4, 0.25, steps=3)
    for _ in range(36):
        x = int(p.rng.random() * 62)
        p.rect(S_LINE_W, x, 0, x + 2, 8, '#34373a', 0.8)

    p.fill(S_MANHOLE, '#34373a')
    R = p.reg(S_MANHOLE)
    yy, xx = np.mgrid[0:32, 0:32]
    d = np.sqrt((xx - 15.5) ** 2 + (yy - 15.5) ** 2)
    R[d < 15] = p.hex('#2a2826')
    R[d < 13.5] = p.hex('#3a3632')
    hatch = ((xx + yy) % 4 == 0) | ((xx - yy) % 4 == 0)
    R[(d < 12) & hatch] = p.hex('#24221e')
    R[(d > 12.6) & (d < 13.5)] = p.hex('#1c1a18')
    p.stain(S_MANHOLE, 20, 10, 5, 3, '#4e3020', 0.5, 0.9, 0.4)

    p.fill(S_DRAIN, '#1a1a1a')
    for x in range(1, 32, 4):
        p.rect(S_DRAIN, x, 2, x + 2, 30, '#3a3834')
    p.frame(S_DRAIN, 0, 0, 32, 32, '#2a2826', 2)
    p.stain(S_DRAIN, 16, 8, 8, 4, '#3a3020', 0.5, 0.9, 0.4)

    # hydrant: municipal red long gone to brick-brown
    p.fill(S_HYDRANT, '#5c2a22')
    p.mottle(S_HYDRANT, 4, 0.18, steps=3)
    for _ in range(5):
        p.stain(S_HYDRANT, p.rng.random() * 32, p.rng.random() * 32, 2, 2, '#3a2a22', 0.6, 0.9, 0.4)
    p.rect(S_HYDRANT, 0, 28, 32, 32, '#4a4844')
    p.rect(S_HYDRANT, 0, 0, 32, 3, '#2a2422')

    # newsbox: the Halcyon Daily behind its little window: ZERO LOST
    p.fill(S_NEWSBOX, '#3a4a54')
    p.rect(S_NEWSBOX, 3, 10, 29, 28, '#b0aa94')
    p.text(S_NEWSBOX, 4, 5, 'ZERO', '#1c1c1c')
    p.text(S_NEWSBOX, 4, 13, 'LOST', '#1c1c1c')
    p.rect(S_NEWSBOX, 3, 10, 29, 12, '#5a5a54')
    p.rect(S_NEWSBOX, 3, 2, 29, 7, '#2a3238')
    p.mottle(S_NEWSBOX, 6, 0.1)

    p.fill(S_PAINT_A, '#4e2624')
    p.mottle(S_PAINT_A, 8, 0.12, steps=4)
    p.rect(S_PAINT_A, 0, 22, 64, 32, '#5e3a34', 0.5)
    for _ in range(8):
        p.stain(S_PAINT_A, p.rng.random() * 64, p.rng.random() * 6, 3, 2, '#5a3220', 0.7, 0.85, 0.4)
    p.rect(S_PAINT_A, 0, 12, 64, 13, '#2a1614', 0.7)
    p.speckle(S_PAINT_A, 20, '#6a5048', 0.4)
    p.grain(S_PAINT_A, 0.05)
    p.fill(S_PAINT_B, '#3c5452')
    p.mottle(S_PAINT_B, 8, 0.12, steps=4)
    p.rect(S_PAINT_B, 0, 22, 64, 32, '#66746c', 0.5)
    for _ in range(6):
        p.stain(S_PAINT_B, p.rng.random() * 64, p.rng.random() * 8, 3, 2, '#5a3a26', 0.7, 0.85, 0.4)
    p.rect(S_PAINT_B, 0, 12, 64, 13, '#1c2a28', 0.7)
    p.grain(S_PAINT_B, 0.05)

    p.fill(S_CARGLASS, '#1a1e22')
    for i in range(20):
        p.rect(S_CARGLASS, 4 + i, 31 - i, 10 + i, 32 - i, '#5c6870', 0.35)
    p.speckle(S_CARGLASS, 40, '#3c444a', 0.6)
    p.rect(S_CARGLASS, 0, 0, 32, 4, '#4a4a44', 0.6)

    p.fill(S_CARFRONT, '#3a3a36')
    p.rect(S_CARFRONT, 2, 8, 30, 20, '#141414')
    for x in range(3, 29, 2):
        p.rect(S_CARFRONT, x, 9, x + 1, 19, '#4a4a46')
    p.rect(S_CARFRONT, 1, 22, 9, 29, '#8a8a7a')
    p.rect(S_CARFRONT, 23, 22, 31, 29, '#8a8a7a')
    p.rect(S_CARFRONT, 2, 23, 8, 28, '#a8a490')
    p.rect(S_CARFRONT, 24, 23, 30, 28, '#4a4a42')
    p.rect(S_CARFRONT, 0, 0, 32, 6, '#6a6a64')

    p.fill(S_CARBACK, '#3a3a36')
    p.rect(S_CARBACK, 1, 20, 9, 28, '#5a1c18')
    p.rect(S_CARBACK, 23, 20, 31, 28, '#5a1c18')
    p.rect(S_CARBACK, 10, 9, 22, 17, '#a8a48c')
    p.rect(S_CARBACK, 0, 0, 32, 6, '#6a6a64')

    p.fill(S_TYRE, '#1a1a1a')
    R = p.reg(S_TYRE)
    d = np.sqrt((xx - 15.5) ** 2 + (yy - 15.5) ** 2)
    R[d < 9] = p.hex('#4a4a46')
    R[d < 4] = p.hex('#2a2a28')
    R[(d > 14) & (d < 16)] = p.hex('#121212')

    # tarp: blue-grey, folds, leaf litter, a puddle's dried tide marks
    p.fill(S_TARP, '#46505a')
    for x in range(0, 64, 9):
        p.rect(S_TARP, x, 0, x + 2, 32, '#353e46', 0.7)
        p.rect(S_TARP, x + 2, 0, x + 3, 32, '#56606a', 0.6)
    p.mottle(S_TARP, 8, 0.12, steps=3)
    p.stain(S_TARP, 40, 18, 12, 6, '#3a3a34', 0.4, 0.8, 0.4, rings=2)
    p.speckle(S_TARP, 18, '#5a4a2c', 0.9, 2)

    p.fill(S_GALV, '#7a7c78')
    p.mottle(S_GALV, 6, 0.15, steps=3)
    p.speckle(S_GALV, 40, '#5c5e5a', 0.6)
    p.fill(S_GREEN, '#2e4034')
    p.mottle(S_GREEN, 6, 0.12, steps=3)
    for _ in range(10):
        p.stain(S_GREEN, p.rng.random() * 32, p.rng.random() * 32, 2, 1.5, '#4a3a2c', 0.7, 0.9, 0.4)

    # barrier: red/white board (top half), a CLOSED plate (bottom half)
    R = p.reg(S_BARRIER)
    for y in range(16, 32):
        for x in range(64):
            R[y, x] = p.hex('#7a2a24') if ((x + y) // 6) % 2 == 0 else p.hex('#a8a498')
    p.rect(S_BARRIER, 0, 0, 64, 16, '#a4a092')
    p.frame(S_BARRIER, 0, 0, 64, 16, '#6a2a24')
    p.text(S_BARRIER, 14, 4, 'CLOSED', '#1e1e1e')
    p.mottle(S_BARRIER, 8, 0.12, steps=3)
    p.runs(S_BARRIER, 0, 64, 30, 6, (4, 12), '#4a4038', 0.5)

    p.fill(S_PLANK, '#6a5a44')
    for y in range(0, 32, 8):
        p.rect(S_PLANK, 0, y, 64, y + 1, '#2a241c')
    p.grain(S_PLANK, 0.12, run=4)
    p.mottle(S_PLANK, 8, 0.15, steps=3)
    for y in range(0, 32, 8):
        p.rect(S_PLANK, 0, y + 1, 64, y + 2, '#8a7a60', 0.4)
        p.rect(S_PLANK, 2, y + 3, 4, y + 6, '#5a5a5a')
        p.rect(S_PLANK, 60, y + 3, 62, y + 6, '#5a5a5a')

    p.fill(S_CONE, '#8a4224')
    p.rect(S_CONE, 0, 12, 32, 20, '#a8a49a')
    p.mottle(S_CONE, 4, 0.15, steps=3)
    p.rect(S_CONE, 0, 0, 32, 3, '#2a2a28')

    p.fill(S_RUBBLE, '#5a564e')
    for _ in range(30):
        x, y = int(p.rng.random() * 30), int(p.rng.random() * 30)
        c = ['#6a4434', '#7a766c', '#3a3834', '#4a4640'][int(p.rng.random() * 4)]
        p.rect(S_RUBBLE, x, y, x + 2 + int(p.rng.random() * 3), y + 2, c)
    p.grain(S_RUBBLE, 0.1)

    # lamp head: grey alloy body; the lens (rows 0-11) is what the emit_ part samples
    p.fill(S_LAMPHEAD, '#5a5c5a')
    p.mottle(S_LAMPHEAD, 4, 0.12, steps=3)
    p.rect(S_LAMPHEAD, 2, 0, 30, 12, '#b8a884')
    for x in range(4, 30, 4):
        p.rect(S_LAMPHEAD, x, 0, x + 1, 12, '#8a7c62')
    p.stain(S_LAMPHEAD, 20, 26, 4, 2, '#3a3020', 0.5, 0.9, 0.4)

    p.fill(S_PLY, '#7a6c56')
    p.grain(S_PLY, 0.1, run=5)
    p.mottle(S_PLY, 8, 0.2, steps=3)
    p.runs(S_PLY, 0, 32, 30, 5, (10, 26), '#4a3e30', 0.45)
    p.reg(S_PLY)[0:4] *= 0.6

    p.fill(S_BIN, '#2e3a30')
    for x in range(0, 32, 4):
        p.rect(S_BIN, x, 0, x + 1, 32, '#24302a')
    p.mottle(S_BIN, 4, 0.15, steps=3)
    p.rect(S_BIN, 0, 28, 32, 32, '#3a463c')
    p.runs(S_BIN, 0, 32, 27, 4, (6, 14), '#1a1c18', 0.5)

    p.fill(S_BAG, '#141516')
    for _ in range(10):
        x, y = int(p.rng.random() * 30), int(p.rng.random() * 30)
        p.rect(S_BAG, x, y, x + 3, y + 1, '#3a3c40')
    p.mottle(S_BAG, 5, 0.3, steps=3)

    # hoarding: plywood painted Halcyon blue-grey, KEEP OUT, fly-posted
    p.fill(S_HOARD, '#3e4852')
    p.grain(S_HOARD, 0.08, run=5)
    p.mottle(S_HOARD, 8, 0.12, steps=3)
    for x in (0, 32):
        p.rect(S_HOARD, x, 0, x + 1, 32, '#2a3036')
    p.text(S_HOARD, 4, 3, 'KEEP', '#a8a498', k=0.9)
    p.text(S_HOARD, 4, 12, 'OUT', '#a8a498', k=0.9)
    p.rect(S_HOARD, 38, 6, 58, 28, '#a09a86')
    p.rect(S_HOARD, 40, 20, 56, 25, '#2a3440')
    p.rect(S_HOARD, 40, 10, 54, 12, '#4a4a44')
    p.runs(S_HOARD, 0, 64, 30, 6, (8, 22), '#2a2e30', 0.4)

    p.posterize(48)
    return p.save(path, 'T_CityStreet_D')


# ---------------------------------------------------------------------------
# T_CitySigns_D: print and paint
# ---------------------------------------------------------------------------

def halcyon_sun(p, r, cx, cy, rad, col, k=1.0):
    """Halcyon's mark: a ring with eight short rays (a sun, or a screen's glow)."""
    R = p.reg(r)
    h, w = R.shape[:2]
    c = p.col(col)
    yy, xx = np.mgrid[0:h, 0:w]
    d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
    m = (d >= rad - 1) & (d < rad + 0.5)
    ang = np.arctan2(yy - cy, xx - cx)
    rays = (d > rad + 1.5) & (d < rad * 1.7 + 1) & (np.abs(((ang / (math.pi / 4)) + 0.5) % 1 - 0.5) < 0.12)
    m |= rays
    R[m] = R[m] * (1 - k) + c * k


# The billboard's poster face: condensed capitals 4 font pixels wide and 7 tall, strokes one
# font pixel, counters two (the cross-bars and bowls stay open at a stroke a screen pixel wide);
# punctuation and the space are narrower. Only the letters a Halcyon board uses.
BILLBOARD_FONT = {
    'S': ['.###', '#...', '#...', '.##.', '...#', '...#', '###.'],
    'T': ['####', '.##.', '.##.', '.##.', '.##.', '.##.', '.##.'],
    'A': ['.##.', '#..#', '#..#', '####', '#..#', '#..#', '#..#'],
    'Y': ['#..#', '#..#', '#..#', '.##.', '.##.', '.##.', '.##.'],
    'B': ['###.', '#..#', '#..#', '###.', '#..#', '#..#', '###.'],
    'R': ['###.', '#..#', '#..#', '###.', '#.#.', '#..#', '#..#'],
    'I': ['###', '.#.', '.#.', '.#.', '.#.', '.#.', '###'],
    'G': ['.###', '#...', '#...', '#.##', '#..#', '#..#', '.###'],
    'H': ['#..#', '#..#', '#..#', '####', '#..#', '#..#', '#..#'],
    'F': ['####', '#...', '#...', '###.', '#...', '#...', '#...'],
    'E': ['####', '#...', '#...', '###.', '#...', '#...', '####'],
    '.': ['..', '..', '..', '..', '..', '##', '##'],
    ' ': ['..'],
}


def billboard_text(p, r, x, y, s, col, shadow, sx=4, sy=5, gap=1):
    """Draw `s` in BILLBOARD_FONT, top-left (x, y) from the region's top; each font pixel sx x sy
    texels, `gap` font pixels between letters, a one-texel drop shadow down-right."""
    R = p.reg(r)
    h = R.shape[0]
    for layer, (dx, dy, c) in enumerate(((1, 1, shadow), (0, 0, col))):
        ox = x
        for ch in s:
            rows = BILLBOARD_FONT[ch]
            for ry, row in enumerate(rows):
                for rx, px in enumerate(row):
                    if px != '#':
                        continue
                    top = y + ry * sy + dy
                    p.rect(r, ox + rx * sx + dx, h - (top + sy), ox + (rx + 1) * sx + dx, h - top, c, 0.6 if layer == 0 else 1.0)
            ox += (len(rows[0]) + gap) * sx


def suit_figure(p, r, x, y, s, body='#2a2e34', screen=True):
    """A suited citizen in print: hood, coat, the boxy chest screen full of snow (x, y = feet, bottom-up)."""
    R = p.reg(r)
    b = p.col(body)
    h, w = R.shape[:2]

    def row(yy, x0, x1):
        if 0 <= yy < h:
            R[yy, max(0, x0):min(w, x1)] = b
    # legs (two, a gap between), the coat to the knee, square shoulders, a hood
    leg = max(1, int(0.55 * s))
    for yy in range(int(3 * s)):
        row(y + yy, x - leg - max(1, int(0.25 * s)), x - max(1, int(0.25 * s)) + 0)
        row(y + yy, x + max(1, int(0.25 * s)), x + leg + max(1, int(0.25 * s)))
    for yy in range(int(3 * s), int(9 * s)):
        t = (yy - 3 * s) / (6 * s)
        half = int(s * (1.25 - 0.15 * t)) + 1
        row(y + yy, x - half, x + half)
    for yy in range(int(9 * s), int(9.5 * s)):
        row(y + yy, x - int(0.8 * s), x + int(0.8 * s))
    for yy in range(int(9.5 * s), int(11.4 * s)):
        t = (yy - 9.5 * s) / (1.9 * s)
        half = int(0.75 * s * math.sqrt(max(0.0, 1 - (2 * t - 1) ** 2))) + 1
        row(y + yy, x - half, x + half)
    if screen:
        sy0, sy1 = y + int(5.6 * s), y + int(8.2 * s)
        sx0, sx1 = x - int(0.95 * s), x + int(0.95 * s)
        sn = p.rng.random((sy1 - sy0, sx1 - sx0)) * 0.45 + 0.45
        R[sy0:sy1, sx0:sx1] = (sn[:, :, None] * np.array([0.8, 0.86, 0.9], np.float32)).astype(np.float32)


def poster(p, r, bg, lines, ink, sun=None, fade=0.0, tear=None):
    """A pasted poster: paper, lines of type (text, y from top, scale), weather."""
    x0, y0, x1, y1 = r
    w, h = x1 - x0, y1 - y0
    p.fill(r, bg)
    p.mottle(r, 8, 0.08, steps=3)
    for s, ty, sc, col in lines:
        p.text(r, (w - text_width(s, sc)) // 2, ty, s, col or ink, scale=sc)
    if sun:
        halcyon_sun(p, r, *sun)
    if fade:
        p.reg(r)[:] = p.reg(r) * (1 - fade) + p.hex('#9a978a') * fade
    p.runs(r, 0, w, h - 1, 3, (h // 3, h - 4), '#5a5650', 0.25)
    p.stain(r, w * 0.7, h * 0.2, w * 0.3, h * 0.12, '#7a756a', 0.3, 0.85, 0.5)
    if tear:
        # a torn corner: the wall (brick-dark) where the paper is gone
        R = p.reg(r)
        for i in range(tear):
            R[0:tear - i, w - 1 - i] = p.hex('#3a2a24')
    p.frame(r, 0, 0, w, h, '#4a4640', 1, 0.5)
    p.grain(r, 0.05)


def paint_signs(path):
    """
    Print and paint, sized for the PSX frame: every word the player is meant to read is the
    pixel font made bold (Canvas.sign_text), big enough on its quad to keep two-texel stems
    and at least 5 screen pixels of letter height from where the script points at it (the
    billboard from the corner of Main, Okoye's lightbox from across the road at 1.1b's spot).
    Fascias painted on quads wider than their region use sx/sy so letters land square.
    """
    p = Canvas(256, seed=55, base=(0.4, 0.4, 0.4))
    ST = '#141c26'   # Halcyon navy-black ink

    # --- the billboard (6.4 x 3.2 m, 2:1 like its region): one slogan in two bold lines,
    # the faceless family under Halcyon's sun on the right, the brand on a navy foot. Rain
    # has washed it; the bottom-left corner has torn away and the cereal ad it was pasted
    # over shows through: a big white bowl and a spoon on sunshine yellow, the one bright thing.
    B = G_BILLBOARD
    p.fill(B, '#bfc0b8')
    R = p.reg(B)
    for y in range(128):
        R[y] *= 0.84 + 0.16 * (y / 127)
    p.tmottle(B, 24, 0.05, steps=3)
    # navy foot band with the brand
    p.rect(B, 0, 0, 256, 20, '#26344a')
    p.sign_text(B, 256 - p.sign_width('HALCYON', 2) - 10, 128 - 20 + 3, 'HALCYON', '#d4cfbc', sx=2, sy=2)
    # the slogan in the billboard's own poster face (BILLBOARD_FONT: condensed, 4 font pixels
    # wide, one-pixel strokes and two-pixel counters), each font pixel 4 x 5 texels (0.1 x
    # 0.125 m). ART r6 #6: at two texels per font pixel the bold sign font sampled to half a
    # screen pixel from the corner of Main (14-20 m) and "STAY BRIGHT. / STAY SAFE." read
    # "STIY DRIGHT / STIY SOFF."; now a stroke is ~1 screen pixel and a counter ~2 there, a
    # letter ~9 px tall, the whole width of the board given to the words.
    billboard_text(p, B, 6, 5, 'STAY BRIGHT.', ST, '#7c7e78')
    billboard_text(p, B, 6, 46, 'STAY SAFE.', ST, '#7c7e78')
    p.sign_text(B, 8, 88, 'ONE CITY. ONE SIGNAL.', '#46526a', bold=False)
    # the family: flat, faceless, their chest screens snowing, under the sun, beside STAY SAFE.
    halcyon_sun(p, B, 243, 98, 6, '#c09440', 0.9)
    for k, (x, sc) in enumerate(((201, 5.6), (220, 5.8), (237, 4.2), (249, 3.0))):
        suit_figure(p, B, x, 20, sc, body=['#20252c', '#1c2128', '#232830', '#262b32'][k])
    # vertical paper seams, the sheets lifting at their edges
    for x in range(32, 256, 32):
        R[20:, x] *= 0.78
        R[20:, x + 1] *= 1.05
    p.streaks(B, 18, '#6a6c6a', 0.16, (1, 3))
    p.runs(B, 0, 256, 126, 12, (16, 60), '#5a5c5c', 0.28)
    # the tear: a ragged diagonal off the bottom-left corner; under it, the cereal ad
    TW = 120
    edge = [int(40 + 6 * math.sin(x * 0.23) + 3 * math.sin(x * 0.61) - x * 0.45) for x in range(TW)]
    yel = p.hex('#d0a02c')
    for x in range(TW):
        top = max(0, edge[x])
        for y in range(top):
            col = yel * (0.9 if (x * 7 + y * 13) % 11 == 0 else 1.0)
            # the bowl: a red body under a white rim, flakes heaped in it
            bx, by = (x - 36) / 28.0, (y - 20) / 13.0
            if bx * bx + by * by < 1 and y < 20:
                col = p.hex('#b8362a')
            if bx * bx + ((y - 20) / 3.5) ** 2 < 1:
                col = p.hex('#efe8d6')
            if bx * bx * 1.1 + ((y - 23) / 5.0) ** 2 < 0.8 and y >= 20:
                col = p.hex('#e29a2e') if (x * 5 + y * 11) % 7 > 1 else p.hex('#9a5a1c')
            # the spoon: its bowl in the heap, the handle rising up and left out of it
            if 10 <= x <= 32 and abs(y - (25 + (32 - x) * 0.85)) < 1.6:
                col = p.hex('#dcdfdc')
            if (x - 34) ** 2 / 14 + (y - 25) ** 2 / 5 < 1:
                col = p.hex('#c8ccc8')
            R[y, x] = col
        if top > 0:
            R[max(0, top - 1):top + 1, x] = p.hex('#e8e4d8')  # the torn paper's white core
            if top + 1 < 128:
                R[top + 1, x] *= 0.62
    p.reg(B)[:] = np.clip(p.reg(B), 0, 1)
    p.grain(B, 0.035)

    # --- posters (0.5 x 0.75 m on a 48 px square: texels 1.5x tall); headlines bold
    poster(p, G_P_STAY, '#a8aaa4', [], ST, sun=(24, 13, 6, '#b08a40', 0.9), fade=0.1)
    p.sign_text(G_P_STAY, (48 - p.sign_width('STAY')) // 2, 2, 'STAY', ST, sy=2)
    p.sign_text(G_P_STAY, (48 - p.sign_width('BRIGHT')) // 2, 19, 'BRIGHT', ST)
    p.sign_text(G_P_STAY, (48 - p.sign_width('WEAR IT', bold=False)) // 2, 38, 'WEAR IT', '#4a5462', bold=False)
    poster(p, G_P_UNITY, '#2c3a4c', [], '#d8c890', sun=(24, 22, 4, '#d8c890', 0.7), fade=0.05)
    p.sign_text(G_P_UNITY, (48 - p.sign_width('UNITY')) // 2, 3, 'UNITY', '#e0d098')
    p.sign_text(G_P_UNITY, (48 - p.sign_width('NIGHT')) // 2, 11, 'NIGHT', '#e0d098')
    p.sign_text(G_P_UNITY, (48 - p.sign_width('30', 2)) // 2, 29, '30', '#c8ccd0', sx=2, sy=2)
    p.sign_text(G_P_UNITY, (48 - p.sign_width('2017', bold=False)) // 2, 41, '2017', '#a8acb0', bold=False)   # Phase 8: the year, on a prop
    poster(p, G_P_CURFEW, '#9c968a', [], '#1e1e1e', fade=0.12, tear=7)
    p.sign_text(G_P_CURFEW, (48 - p.sign_width('CURFEW')) // 2, 3, 'CURFEW', '#6a1e1a')
    p.sign_text(G_P_CURFEW, (48 - p.sign_width('DUSK')) // 2, 14, 'DUSK', '#1e1e1e', sy=2)
    p.sign_text(G_P_CURFEW, (48 - p.sign_width('HALCYON', bold=False)) // 2, 38, 'HALCYON', '#3a4452', bold=False)
    poster(p, G_P_MISSING, '#b0aa98', [], '#1e1e1e', fade=0.08)
    p.sign_text(G_P_MISSING, 0, 3, 'MISSING', '#1e1e1e')
    p.sign_text(G_P_MISSING, (48 - p.sign_width('HAVE YOU', bold=False)) // 2, 32, 'HAVE YOU', '#3a3a36', bold=False)
    p.sign_text(G_P_MISSING, (48 - p.sign_width('SEEN HER', bold=False)) // 2, 40, 'SEEN HER', '#3a3a36', bold=False)
    # the photo on the MISSING sheet: a photocopied face, grey on grey
    p.rect(G_P_MISSING, 14, 18, 34, 37, '#6a6a64')
    p.rect(G_P_MISSING, 19, 22, 29, 33, '#8a8880')
    p.rect(G_P_MISSING, 18, 31, 30, 36, '#3a3a36')
    p.rect(G_P_MISSING, 21, 27, 23, 28, '#3a3a36')
    p.rect(G_P_MISSING, 26, 27, 28, 28, '#3a3a36')
    for x in range(4, 46, 6):
        p.rect(G_P_MISSING, x, 0, x + 1, 5, '#5a5850')

    # --- bus shelter ad (1.1 x 1.8 m on 64 px: texels 1.6x tall): UNITY over the sun, NIGHT
    # over the suits hand in hand, 30 DAYS at the foot
    A = G_BUSAD
    p.fill(A, '#22303e')
    for y in range(64):
        p.reg(A)[y] *= 0.8 + 0.4 * (y / 63)
    p.sign_text(A, (64 - p.sign_width('UNITY')) // 2, 3, 'UNITY', '#e4d8a4', shadow='#0c1016')
    halcyon_sun(p, A, 32, 46, 5, '#d8c070', 0.9)
    p.sign_text(A, (64 - p.sign_width('NIGHT')) // 2, 24, 'NIGHT', '#e4d8a4', shadow='#0c1016')
    for x in range(7, 64, 10):
        suit_figure(p, A, x, 9, 1.9, body='#10141a')
    p.rect(A, 0, 0, 64, 9, '#10141a')
    p.sign_text(A, (64 - p.sign_width('30 DAYS', bold=False)) // 2, 56, '30 DAYS', '#c8ccd0', bold=False)
    p.streaks(A, 6, '#3a4654', 0.2, (1, 2))
    p.frame(A, 0, 0, 64, 64, '#101418', 1)

    # --- Okoye's lightbox (5.2 x 1.3 m on 128 x 32: square texels): OKOYE'S over REPAIR in
    # cream, bold, two texels to a font pixel; the last R's tube dead for eighteen years: a
    # dark tube where the letter was, nothing lit
    O = G_OKOYE
    p.fill(O, '#1a1816')
    p.mottle(O, 6, 0.1, steps=3)
    p.frame(O, 0, 0, 128, 32, '#3e3a30', 1)
    cream = '#f2dca4'
    p.sign_text(O, (128 - p.sign_width("OKOYE'S", 2)) // 2, 1, "OKOYE'S", cream, sx=2, sy=2)
    p.sign_text(O, (128 - p.sign_width('REPAIR', 2)) // 2, 16, 'REPAIR', cream, sx=2, sy=2, dead=(5,), dead_col='#3a342c')
    p.runs(O, 2, 126, 1, 5, (1, 3), '#3a3226', 0.4)
    # wear (ART r9 #13: the crispest thing on the street): the face lit unevenly by the three tubes
    # behind it (bright bands, dim ends where the tubes' cathodes blacken), the second O on a dying
    # tube (half bright, gone pink: wear, not a flicker), dead flies collected along the bottom of the
    # box, a crack across the acrylic, a rust-brown water stain from the top corner, soot down the face
    R = p.reg(O)
    h, w = R.shape[:2]
    lit = R.sum(axis=2) > 1.5
    yy = np.arange(h, dtype=np.float32)[:, None]
    xx = np.arange(w, dtype=np.float32)[None, :]
    tubes = np.maximum.reduce([np.exp(-((yy - ty) / 3.5) ** 2) for ty in (6.0, 15.5, 25.0)])
    f = (0.72 + 0.28 * tubes) * (0.7 + 0.3 * np.sin(np.pi * (xx + 6) / (w + 12)))
    f = f * (1 + 0.06 * np.sin(xx * 0.9 + yy * 0.4))
    R[lit] = R[lit] * f[lit][:, None]
    ox = (128 - p.sign_width("OKOYE'S", 2)) // 2 + 2 * 14
    seg = R[16:31, ox:ox + 12]
    m2 = seg.sum(axis=2) > 1.0
    seg[m2] = seg[m2] * 0.4 + p.col('#a86a5a') * 0.2
    rng = np.random.default_rng(13)
    for _ in range(26):  # flies along the bottom edge (rows bottom-up)
        x = int(rng.integers(3, 125))
        R[1 + int(rng.integers(0, 3)), x] = p.col('#141210')
    for k in range(70):  # the crack: a jagged diagonal from the lower left
        x = 18 + k
        y = int(3 + k * 0.32 + 1.2 * math.sin(k * 0.7))
        if 0 <= y < h:
            R[y, x] = R[y, x] * 0.45
            if k % 9 == 0 and y + 1 < h:
                R[y + 1, x] = R[y + 1, x] * 0.6
    st = (xx - 118) ** 2 / 90 + (yy - 28) ** 2 / 40 < 1
    R[st] = R[st] * 0.62 + p.col('#5a3a22') * 0.25
    p.runs(O, 6, 122, 31, 9, (3, 10), '#26201a', 0.35)

    # --- corner store fascia (2.6 x 0.85 m on 64 x 32: texels 1.5x wide): GROCERY / DELI,
    # sign-writer's letters flaking
    S = G_STORESIGN
    p.fill(S, '#2c4a3a')
    p.mottle(S, 8, 0.14, steps=3)
    p.frame(S, 0, 0, 64, 32, '#8a7a4a', 1)
    p.sign_text(S, (64 - p.sign_width('GROCERY')) // 2, 2, 'GROCERY', '#d8c88c', sy=2)
    p.sign_text(S, (64 - p.sign_width('DELI', 2)) // 2, 17, 'DELI', '#d8c88c', sx=2, sy=2)
    for _ in range(10):
        x, y = int(p.rng.random() * 60), int(p.rng.random() * 28)
        p.rect(S, x, y, x + 2, y + 1, '#4a4a3a', 0.7)
    p.runs(S, 0, 64, 30, 5, (6, 20), '#1a2a22', 0.4)

    # --- shop fascias (5.6 x 0.7 m on 64 x 16: texels 2x wide): the name, two texels a font pixel tall
    for r, word, bg, ink in ((G_PAWN, 'PAWN SHOP', '#3a2a22', '#d0b478'), (G_LAUNDRY, 'LAUNDRY', '#384650', '#d4d8dc')):
        p.fill(r, bg)
        p.mottle(r, 6, 0.14, steps=3)
        p.frame(r, 0, 0, 64, 16, '#1a1816', 1)
        p.sign_text(r, (64 - p.sign_width(word)) // 2, 1, word, ink, sy=2)
        p.runs(r, 0, 64, 1, 4, (1, 3), '#1a1816', 0.4)

    # --- ghost sign: COLD DRINKS sign-written on the brick long ago, all but gone
    Gh = G_GHOST
    bricks(p, Gh, '#5e3a2e', '#6a6456', 8, 4, 0.14, seed=3)
    p.rect(Gh, 4, 4, 92, 28, '#7a6e5a', 0.35)
    p.sign_text(Gh, (96 - p.sign_width('COLD', 2)) // 2, 3, 'COLD', '#b8ac8c', sx=2, sy=2, k=0.42)
    p.sign_text(Gh, (96 - p.sign_width('DRINKS')) // 2, 19, 'DRINKS', '#b8ac8c', k=0.36)
    p.streaks(Gh, 10, '#2a2622', 0.2, (1, 3))
    p.grain(Gh, 0.06)

    # street name blade (0.9 x 0.18 m on 32 x 8)
    p.fill(G_MAINST, '#24463a')
    p.sign_text(G_MAINST, (32 - p.sign_width('MAIN')) // 2, 0, 'MAIN', '#e4e8dc')
    p.fill(G_TIMETABLE, '#c0bcae')
    for y in range(2, 14, 2):
        p.rect(G_TIMETABLE, 2, y, 14, y + 1, '#4a4a44')
    p.fill(G_DARKSIGN, '#2a2824')

    poster(p, G_P_STAY2, '#a8aaa4', [], ST, fade=0.2, tear=6)
    for t, ty in (('STAY', 4), ('LIT', 13), ('STAY', 26), ('SAFE', 35)):
        p.sign_text(G_P_STAY2, (32 - p.sign_width(t)) // 2, ty, t, ST)
    poster(p, G_NOTICE, '#c0bcae', [], '#1e1e1e', fade=0.05)
    p.sign_text(G_NOTICE, (32 - p.sign_width('DUSK')) // 2, 3, 'DUSK', '#6a1e1a')
    for t, ty in (('SUITS', 15), ('ON', 24)):
        p.sign_text(G_NOTICE, (32 - p.sign_width(t, bold=False)) // 2, ty, t, '#1e1e1e', bold=False)
    p.sign_text(G_NOTICE, (32 - p.sign_width('STAY', bold=False)) // 2, 37, 'STAY', '#3a4452', bold=False)

    # Okoye's blade sign (0.85 x 0.93 m on 64 x 32: texels 2.2x tall): TV . RADIO, cream on black
    Bl = G_BLADE
    p.fill(Bl, '#1a1816')
    p.frame(Bl, 0, 0, 64, 32, '#3e3a30', 1)
    p.sign_text(Bl, (64 - p.sign_width('TV', 3)) // 2, 2, 'TV', '#e4cc94', sx=3, sy=2)
    p.sign_text(Bl, (64 - p.sign_width('RADIO')) // 2, 21, 'RADIO', '#e4cc94')
    p.runs(Bl, 1, 63, 1, 4, (1, 3), '#3a3226', 0.4)

    # Okoye's OPEN card: sun-faded board, OPEN in sign-writer's oxblood, COME IN under it in
    # biro-blue capitals, tape yellowed at two corners, a crease where it was folded into a bag
    Oc = G_OPENCARD
    p.fill(Oc, '#cbbf9e')
    p.mottle(Oc, 8, 0.06, steps=4)
    p.frame(Oc, 0, 0, 64, 32, '#7a6a4c', 1)
    p.frame(Oc, 2, 2, 62, 30, '#8a3426', 1)
    p.sign_text(Oc, (64 - p.sign_width('OPEN', 2)) // 2, 5, 'OPEN', '#7a2418', sx=2, sy=2, shadow='#a49478')
    p.text(Oc, (64 - text_width('COME IN')) // 2, 21, 'COME IN', '#2c3a5a', k=0.9)
    p.rect(Oc, 41, 0, 42, 32, '#a89a78', 0.5)
    p.rect(Oc, 0, 27, 6, 32, '#d8c88a', 0.55)
    p.rect(Oc, 58, 27, 64, 32, '#d8c88a', 0.55)
    p.rect(Oc, 30, 29, 34, 31, '#2a2620')
    p.stain(Oc, 9, 6, 5, 3, '#a8977a', 0.25, 0.9, 0.5)
    p.grain(Oc, 0.04)

    p.posterize(48)
    return p.save(path, 'T_CitySigns_D')


# ---------------------------------------------------------------------------
# T_CityWreck_D: the burned-out bus (and later wrecks), 256 px
# ---------------------------------------------------------------------------

# The side is one painted elevation (u along the 11 m body, front at u 1; v up the 3 m
# side): the city line's cream and teal survive at the ends, the middle where the fire
# took hold is blistered black over rust, a soot plume climbs from every window bay.
W_SIDE = (0, 160, 256, 256)
W_FRONT = (0, 96, 64, 160)       # the nose: windscreen hole, destination box, grille, lamps
W_BACK = (64, 96, 128, 160)      # the tail: engine louvres, the rear window gone
W_ROOF = (128, 96, 256, 160)     # roof skin: blistered, rust, soot, a hole's ragged edge
W_INSIDE = (0, 32, 64, 96)       # gutted inside: charred walls, ash
W_SEAT = (64, 64, 96, 96)        # seat frames, springs
W_TYRE = (96, 64, 128, 96)       # melted rubber
W_RIM = (128, 64, 160, 96)       # a scorched steel wheel
W_GLASS = (160, 64, 192, 96)     # what glass is left: sooted, crazed
W_METAL = (192, 64, 256, 96)     # bare scorched steel, rust (bumpers, ribs, doors)
W_ASH = (64, 32, 128, 64)        # ash and melted debris on the road under it
W_DEST = (128, 32, 192, 64)      # the destination blind, half burned: NOT IN SER...
W_PLATE = (192, 32, 256, 64)     # the HALCYON LINE plate at the tail
W_NUM = (0, 0, 32, 16)           # the fleet number, 417, on each side by the nose (its own quad: reads right both sides)

WRECK = 4


def scorch(p, r, cx, cy, rx, ry, k=0.9, rust=0.35):
    """A burn: black at the heart, a rusted ring, a blistered brown rim (rows bottom-up)."""
    R = p.reg(r)
    h, w = R.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    nz = p.fbm(w, h, max(2.0, min(rx, ry) * 0.5), 3)
    d = np.sqrt(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2) + (nz - 0.5) * 0.7
    black = p.hex('#121110')
    rustc = p.hex('#5a2e1a')
    brown = p.hex('#3e3226')
    m1 = d < 0.65
    m2 = (d >= 0.65) & (d < 0.85)
    m3 = (d >= 0.85) & (d < 1.0)
    R[m3] = R[m3] * (1 - k * 0.6) + brown * k * 0.6
    R[m2] = R[m2] * (1 - k) + (rustc * rust + black * (1 - rust)) * k
    R[m1] = R[m1] * (1 - k) + black * k
    # flecks of rust through the black
    fl = m1 & (p.rng.random((h, w)) < 0.06)
    R[fl] = rustc


def soot_plume(p, r, x0, x1, y0, height, k=0.75):
    """Soot licked up from an opening: a dark tongue widening and fading as it climbs (rows bottom-up)."""
    R = p.reg(r)
    h, w = R.shape[:2]
    c = p.hex('#0e0d0c')
    for y in range(y0, min(h, y0 + height)):
        t = (y - y0) / max(1, height)
        spread = int((x1 - x0) * (0.15 + 0.5 * t))
        wob = int(2 * math.sin(y * 0.7 + x0))
        a, b = max(0, x0 - spread + wob), min(w, x1 + spread + wob)
        kk = k * (1 - t) ** 1.4
        R[y, a:b] = R[y, a:b] * (1 - kk) + c * kk


def paint_wreck(path):
    p = Canvas(256, seed=417, base=(0.2, 0.2, 0.2))

    # --- the side elevation (u: rear 0 -> front 1 over 11 m; v: 0 at the sill line 0.3 m ->
    # 1 at the roof edge 2.95 m). Window band v 0.32..0.74 (holes in the mesh: painted dark
    # so a jitter crack never shows paint), skirt below, cant rail above.
    S = W_SIDE
    p.fill(S, '#8e8a78')                      # the cream of the city line
    R = p.reg(S)
    h, w = R.shape[:2]
    p.rect(S, 0, 22, 256, 30, '#2e5a56')       # the teal waist stripe
    p.rect(S, 0, 0, 256, 6, '#3a3a36')         # rubbing strip / skirt foot
    p.tmottle(S, 10, 0.12, steps=4)
    # window band: dark (the mesh cuts it open; behind it the inside)
    p.rect(S, 0, 31, 256, 71, '#0c0c0c')
    # the fire: hottest from mid-body to the rear door, the engine end blistered too
    scorch(p, S, 120, 50, 95, 60, k=0.95, rust=0.4)
    scorch(p, S, 28, 40, 40, 44, k=0.85, rust=0.55)
    scorch(p, S, 205, 70, 30, 26, k=0.7, rust=0.6)
    # soot plumes from each window bay over the cant rail
    for x in range(8, 256, 24):
        soot_plume(p, S, x, x + 14, 70, 26, k=0.8 if 40 < x < 200 else 0.5)
    # blistered paint: pale flakes at the edge of the burn
    for _ in range(140):
        x, y = int(p.rng.random() * w), int(p.rng.random() * h)
        if R[y, x].mean() > 0.25:
            continue
        if p.rng.random() < 0.3:
            R[y, x] = p.hex('#6a5e4c')
    # panel seams and rivet lines
    for x in range(0, 256, 32):
        R[0:31, x] *= 0.6
        R[71:, x] *= 0.6
    for x in range(2, 256, 4):
        R[20, x] *= 0.7
        R[86, x] *= 0.7
    # rust runs from every rivet line down the skirt
    p.runs(S, 0, 256, 30, 30, (4, 18), '#5a2e1a', 0.45)
    p.grain(S, 0.07)

    # --- the nose: windscreen opening (dark), the destination box above it, lamps, grille
    F = W_FRONT
    p.fill(F, '#8a8674')
    p.rect(F, 0, 24, 64, 53, '#0c0c0c')        # windscreen hole (the mesh cuts it: z 1.3..2.45)
    p.rect(F, 0, 16, 64, 22, '#2e5a56')
    p.rect(F, 6, 6, 18, 12, '#1a1a18')         # headlamp sockets, empty
    p.rect(F, 46, 6, 58, 12, '#1a1a18')
    for y in range(2, 16, 2):
        p.rect(F, 22, y, 42, y + 1, '#1e1e1c')  # the grille
    scorch(p, F, 30, 40, 40, 30, k=0.85, rust=0.5)
    soot_plume(p, F, 6, 58, 56, 8, k=0.8)
    p.grain(F, 0.07)

    # --- the tail: louvres over the engine bay, the rear window gone
    Bk = W_BACK
    p.fill(Bk, '#86826e')
    p.rect(Bk, 4, 34, 60, 56, '#0c0c0c')
    for y in range(6, 26, 3):
        p.rect(Bk, 8, y, 56, y + 1, '#161614')
    scorch(p, Bk, 32, 20, 34, 26, k=0.95, rust=0.45)
    soot_plume(p, Bk, 4, 60, 56, 8, k=0.85)
    p.rect(Bk, 18, 28, 46, 32, '#2a2622')      # number plate, unreadable
    p.grain(Bk, 0.07)

    # --- roof: blistered, rust blooms, soot, the hole's ragged edge charred
    Rf = W_ROOF
    p.fill(Rf, '#6c685a')
    p.tmottle(Rf, 12, 0.15, steps=4)
    scorch(p, Rf, 60, 32, 50, 30, k=0.95, rust=0.5)
    for _ in range(10):
        p.stain(Rf, p.rng.random() * 128, p.rng.random() * 64, 5, 3, '#5a2e1a', 0.6, 0.8, 0.5)
    p.grain(Rf, 0.08)

    # --- inside: charred to the frame, ash heaped against the walls
    I = W_INSIDE
    p.fill(I, '#141312')
    p.mottle(I, 6, 0.3, steps=3)
    for _ in range(12):
        p.stain(I, p.rng.random() * 64, p.rng.random() * 64, 4, 3, '#2a2420', 0.6, 0.8, 0.5)
    p.rect(I, 0, 0, 64, 6, '#3a3632')          # ash along the floor line
    p.grain(I, 0.1)

    # --- seat frames: black tube with rust, springs
    Se = W_SEAT
    p.fill(Se, '#181716')
    for x in range(0, 32, 4):
        p.rect(Se, x, 0, x + 1, 32, '#3a2416')
    for y in range(3, 32, 5):
        p.rect(Se, 0, y, 32, y + 1, '#2c2a28')
    p.grain(Se, 0.1)

    # --- melted tyre: slumped rubber, a bead of wire showing
    T = W_TYRE
    p.fill(T, '#151515')
    p.mottle(T, 4, 0.3, steps=3)
    for y in range(4, 32, 7):
        p.rect(T, 0, y, 32, y + 1, '#2a2826')
    p.stain(T, 16, 10, 10, 4, '#262422', 0.6, 0.7, 0.5)
    p.grain(T, 0.08)

    # --- wheel rim: scorched steel, bolt ring, rust
    Wh = W_RIM
    p.fill(Wh, '#3a3632')
    yy, xx = np.mgrid[0:32, 0:32]
    d = np.sqrt((xx - 15.5) ** 2 + (yy - 15.5) ** 2)
    Rw = p.reg(Wh)
    Rw[(d > 13)] = p.hex('#1a1918')
    Rw[(d > 6) & (d < 7.5)] = p.hex('#24221f')
    Rw[d < 3] = p.hex('#121110')
    scorch(p, Wh, 18, 12, 14, 12, k=0.6, rust=0.7)
    p.grain(Wh, 0.08)

    # --- what is left of the glass: soot film, crazing
    Gl = W_GLASS
    p.fill(Gl, '#2a2e2e')
    p.mottle(Gl, 6, 0.25, steps=3)
    for _ in range(4):
        p.crack(Gl, int(p.rng.random() * 32), int(p.rng.random() * 32), 30, f=1.8, wrap=False)
    soot_plume(p, Gl, 0, 32, 0, 32, k=0.5)
    p.grain(Gl, 0.06)

    # --- bare scorched steel
    M = W_METAL
    p.fill(M, '#2c2a27')
    p.tmottle(M, 8, 0.25, steps=4)
    for _ in range(8):
        p.stain(M, p.rng.random() * 64, p.rng.random() * 32, 6, 3, '#5a2e1a', 0.55, 0.8, 0.5)
    p.runs(M, 0, 64, 30, 6, (6, 20), '#4a2618', 0.5)
    p.grain(M, 0.08)

    # --- ash and melted debris pooled on the road
    As = W_ASH
    p.fill(As, '#2a2826')
    p.mottle(As, 6, 0.3, steps=4)
    p.speckle(As, 120, '#4a4642', 0.8)
    p.speckle(As, 60, '#0e0d0c', 0.9)
    for _ in range(5):
        p.stain(As, p.rng.random() * 64, p.rng.random() * 32, 7, 4, '#141312', 0.8, 0.6, 0.5)
    p.grain(As, 0.1)

    # --- the destination blind, scorched from the left: "...T IN SER..." survives
    D = W_DEST
    p.fill(D, '#0c0c0c')
    p.sign_text(D, 2, 4, 'NOT IN', '#d8b44c', k=0.9)
    p.sign_text(D, 2, 13, 'SERVICE', '#d8b44c', k=0.9)
    scorch(p, D, 4, 18, 18, 22, k=1.0, rust=0.2)
    scorch(p, D, 62, 6, 14, 10, k=1.0, rust=0.2)
    p.rect(D, 0, 0, 64, 2, '#1e1d1b')
    p.rect(D, 0, 22, 64, 32, '#1e1d1b')

    # --- the tail plate: HALCYON LINE, a sun, the fleet number
    Pl = W_PLATE
    p.fill(Pl, '#26344a')
    p.sign_text(Pl, (64 - p.sign_width('HALCYON')) // 2, 3, 'HALCYON', '#d4cfbc')
    p.sign_text(Pl, (64 - p.sign_width('LINE', bold=False)) // 2, 12, 'LINE', '#a8a490', bold=False)
    halcyon_sun(p, Pl, 32, 7, 3, '#c09440', 0.9)
    scorch(p, Pl, 52, 8, 18, 14, k=0.9, rust=0.4)
    p.grain(Pl, 0.06)

    p.reg((0, 0, 256, 32))[:] = p.hex('#1a1918')   # spare row (future wrecks)
    p.fill(W_NUM, '#8a8674')
    p.sign_text(W_NUM, (32 - p.sign_width('417')) // 2, 4, '417', '#1c2a2c')
    scorch(p, W_NUM, 28, 4, 8, 6, k=0.8, rust=0.5)
    p.reg((0, 32, 256, 256))[:] = np.clip(p.reg((0, 32, 256, 256)), 0, 1)
    p.posterize(40)
    return p.save(path, 'T_CityWreck_D')


# ---------------------------------------------------------------------------
# T_CityCutout_D: alpha-tested (RGBA, 128 px)
# ---------------------------------------------------------------------------

def paint_cutout(path):
    p = Canvas(128, seed=77, base=(0.3, 0.3, 0.3))
    alpha = np.zeros((128, 128), np.float32)

    # chain-link: galvanised diamonds 8 texels across (tiles in 64), a few links rusted; repainted
    # at 256 by paint_chain_fine (kept here: the rng it draws keeps every later region as it was)
    x0, y0, x1, y1 = C_CHAIN
    for y in range(y0, y1):
        for x in range(x0, x1):
            u, v = (x - x0) % 8, (y - y0) % 8
            if u == v or u == 7 - v:
                alpha[y, x] = 1
                p.img[y, x] = p.hex('#8a8c88') * (0.85 + 0.3 * p.rng.random())
    p.runs(C_CHAIN, 0, 64, 60, 5, (10, 30), '#6a4a34', 0.6)

    # scaffold netting: dense green mesh with a torn hole
    x0, y0, x1, y1 = C_NET
    for y in range(y0, y1):
        for x in range(x0, x1):
            if (x + y) % 2 == 0 or (y % 3 == 0):
                alpha[y, x] = 1
                p.img[y, x] = p.hex('#2e4a3a') * (0.8 + 0.3 * p.rng.random())
    m = p.stain_mask(64, 64, 40, 30, 9, 13, 0.5)
    alpha[y0:y1, x0:x1][m] = 0
    p.streaks(C_NET, 8, '#1a2a22', 0.3)

    # a spray tag (black) and the Halcyon stencil (a sun, dull white)
    x0, y0, x1, y1 = C_TAG
    R = p.reg(C_TAG)
    R[:] = p.hex('#1a1416')
    A = np.zeros((32, 32), np.float32)
    for t in np.linspace(0, 1, 160):
        x = int(3 + 26 * t)
        y = int(16 + 8 * math.sin(t * 13) * (1 - t * 0.4) + 2 * math.sin(t * 41))
        A[max(0, y - 1):y + 1, x:x + 1] = 1
    alpha[y0:y1, x0:x1] = A
    x0, y0, x1, y1 = C_STENCIL
    R = p.reg(C_STENCIL)
    R[:] = p.hex('#b4b2a8')
    sub = Canvas(32, seed=3, base=(0, 0, 0))
    halcyon_sun(sub, (0, 0, 32, 32), 15.5, 15.5, 7, '#ffffff', 1.0)
    A = (sub.img[:, :, 0] > 0.5).astype(np.float32)
    A[(p.rng.random((32, 32)) < 0.25)] = 0
    alpha[y0:y1, x0:x1] = A

    # ART r8 #4: the atlas is 256 px now. The 128 px marks above are doubled texel for texel (the
    # chain-link, the netting, the tag and the stencil look exactly as they did); the puddles and
    # the hopscotch are painted at the full 256 (their regions are 128 x 64 and 64 x 128 texels).
    q = Canvas(256, seed=78, base=(0.3, 0.3, 0.3))
    q.img = np.repeat(np.repeat(p.img, 2, 0), 2, 1)
    alpha = np.repeat(np.repeat(alpha, 2, 0), 2, 1)
    paint_puddles(q, alpha)
    paint_hopscotch(q, alpha)
    paint_chain_fine(q, alpha)
    return q.save(path, 'T_CityCutout_D', alpha=alpha)


def paint_chain_fine(q, alpha):
    """
    The chain-link at the atlas's full 256 (FEEL p4r6 #1: walked up to, the doubled 128 px mesh, a
    2-texel wire on 16-texel diamonds, i.e. 4 cm wire on 31 cm diamonds over the fence's 1.25 m
    repeat, blew up into a full-screen checkerboard). Now a 1-texel wire (1 cm) on 8-texel diamonds
    (7.8 cm, close to real 5-6 cm mesh: 16 across the repeat, which still tiles in the 128-texel
    region), galvanised grey with the rust runs the 128 px paint gave it (sampled from the doubled
    image where it ran red-brown). Painted after every other region with its own seed, so the
    netting, the tag, the stencil, the puddles and the hopscotch are byte for byte what they were.
    """
    x0, y0, x1, y1 = cut(C_CHAIN)
    w, h = x1 - x0, y1 - y0
    rng = np.random.default_rng(7701)
    old = q.img[y0:y1, x0:x1].copy()
    yy, xx = np.mgrid[0:h, 0:w]
    u, v = xx % 8, yy % 8
    wire = (u == v) | (u == 7 - v)
    galv = q.hex('#8a8c88')
    shade = (0.85 + 0.3 * rng.random((h, w)))[:, :, None]
    # the holes carry the wire's own grey (alpha 0: never drawn), so the distance mips, averaging
    # wire and hole, keep the mesh's colour instead of darkening it
    R = galv[None, None, :] * shade
    # the old paint's rust runs (red over green by a margin): the wire there takes the rust's colour
    rust = (old[:, :, 0] - old[:, :, 1]) > 0.05
    R = np.where(rust[:, :, None], old * (0.9 + 0.2 * rng.random((h, w)))[:, :, None], R)
    q.img[y0:y1, x0:x1] = R
    alpha[y0:y1, x0:x1] = wire.astype(np.float32)


# 4 x 4 ordered-dither thresholds (0..15): the same Bayer matrix as the post pass's dither, so the
# painted transitions and the screen's own dither read as one grain
BAYER4 = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]], np.float32) / 16.0 + 1 / 32.0


def _erode(m):
    return m & np.roll(m, 1, 0) & np.roll(m, -1, 0) & np.roll(m, 1, 1) & np.roll(m, -1, 1)


def _depth(m, n):
    """Texels' depth inside mask m (0 at the edge), counted up to n."""
    d = np.zeros(m.shape, np.int32)
    cur = m.copy()
    for k in range(n):
        cur = _erode(cur)
        d[cur] = k + 1
    return d


def paint_puddles(q, alpha):
    """
    Rain water lying in the footway's low spots (ART r8 #4: they read as stickers: a hard, jagged,
    near-white rim brighter than the sky). Now each puddle is a dark wet halo that soaks into the
    flags (its outer two texels an ordered-dither stipple, so the alpha-cut edge breaks into the
    concrete instead of drawing an outline) round a film of water a little darker than the
    overcast it mirrors, a darker tide line where the water meets the wet ground (dithered into
    it), a faint smear of sky across the film and grit. Unlit, everything sits under the flags'
    own grey (#6a6862): the puddle is the darkest thing on the footway, never the brightest.
    """
    wet = q.hex('#4a4a46')
    tide = q.hex('#383a3b')
    film = q.hex('#525b60')
    sky = q.hex('#6a7378')
    for r, seed, blobs in ((C_PUDDLE_A, 1, ((32, 16, 26, 12), (18, 20, 10, 7), (48, 12, 10, 6))), (C_PUDDLE_B, 2, ((24, 16, 18, 11), (44, 18, 14, 9)))):
        x0, y0, x1, y1 = cut(r)
        w, h = x1 - x0, y1 - y0
        water = np.zeros((h, w), bool)
        halo = np.zeros((h, w), bool)
        for cx, cy, rx, ry in blobs:
            # the water, and the wet ground round it 5-7 texels (9-13 cm) wider; nothing touches the region's edge
            water |= q.stain_mask(w, h, cx * 2, cy * 2, rx * 2 - 4, ry * 2 - 4, 0.3)
            halo |= q.stain_mask(w, h, cx * 2, cy * 2, rx * 2 + 3, ry * 2 + 3, 0.22)
        halo[:2, :] = halo[-2:, :] = False
        halo[:, :2] = halo[:, -2:] = False
        water &= _erode(_erode(halo))
        R = q.img[y0:y1, x0:x1]
        yy, xx = np.mgrid[0:h, 0:w]
        bay = BAYER4[yy % 4, xx % 4]
        # the wet ground: darker toward the water, mottled
        dh = _depth(halo, 6)
        k = np.clip(dh / 6.0, 0, 1)[:, :, None]
        nz = q.fbm(w, h, 6)[:, :, None]
        R[:] = (q.hex('#56564f') * (1 - k) + wet * k) * (0.92 + 0.16 * nz)
        # the film: the sky's grey a little darkened, a soft lighter smear where it catches the sky
        dw = _depth(water, 4)
        streak = q.fbm(w, h, 14)
        f = film * (0.94 + 0.1 * np.linspace(0, 1, w)[None, :, None]) * (0.96 + 0.08 * q.fbm(w, h, 4)[:, :, None])
        f = np.where((streak > 0.58)[:, :, None] & (dw >= 3)[:, :, None], f * 0.55 + sky * 0.45, f)
        R[water] = f[water]
        # the tide line: dithered half and half between the wet ground and the water's edge
        edge_w = water & (dw == 0)
        R[edge_w] = tide
        ring = halo & ~water & (dh >= 4) & (bay < 0.5)
        R[ring & _erode(_erode(halo))] = tide * 0.5 + wet * 0.5
        # grit on the bottom and on the wet ground
        for _ in range(26):
            x, y = int(q.rng.random() * w), int(q.rng.random() * h)
            if halo[y, x]:
                R[y, x] = R[y, x] * 0.72
        # alpha: solid, but the halo's outer two texels stipple out on the Bayer pattern (75 %, then 40 %)
        A = halo.astype(np.float32)
        A[(dh == 0) & halo & (bay >= 0.4)] = 0
        A[(dh == 1) & halo & (bay >= 0.75)] = 0
        alpha[y0:y1, x0:x1] = A


def paint_hopscotch(q, alpha):
    """
    The faded hopscotch on the footway (1.1b's memory spot; ART r8 #4: at 32 x 64 texels, washed
    out per texel, it read as scattered white specks). 64 x 128 texels over 1.15 x 2.3 m: three-
    texel (5 cm) strokes laid as continuous lines with a hand's wobble, the numbers 1-7 in the
    game's pixel font at double size, a HOME arc at the top. Half washed away by the night's rain
    the way chalk goes: the strokes fade in long soft stretches and break in a few long gaps (low-
    frequency noise along the stroke), never per texel, so at 320 x 240 from standing height it is
    still a grid. One box was gone over again in pink.
    """
    x0, y0, x1, y1 = cut(C_HOPSCOTCH)
    w, h = x1 - x0, y1 - y0
    A = np.zeros((h, w), np.float32)
    box_id = np.full((h, w), -1, np.int32)
    rng = np.random.default_rng(11)
    # boxes in the 128 px plan (x0 x1 y0 y1), doubled: 1 | 2 | 3 4 | 5 | 6 7 | 8, from the bottom
    plan = [(8, 24, 2, 14), (8, 24, 14, 26), (2, 16, 26, 38), (16, 30, 26, 38), (8, 24, 38, 50), (2, 16, 50, 60), (16, 30, 50, 60)]
    plan = [(a * 2, b * 2, c * 2, d * 2) for a, b, c, d in plan]
    T = 3

    def stroke(xa, ya, xb, yb, k):
        n = int(max(abs(xb - xa), abs(yb - ya))) + 1
        wob = rng.random() * 6.28
        for i in range(n):
            t = i / max(1, n - 1)
            x = xa + (xb - xa) * t
            y = ya + (yb - ya) * t
            # a hand's line: half a texel of wander, slow
            o = 0.6 * math.sin(t * 5.0 + wob)
            if xa == xb:
                x += o
            else:
                y += o
            for dy in range(-1, T - 1):
                for dx in range(-1, T - 1):
                    X, Y = int(round(x)) + dx, int(round(y)) + dy
                    if 0 <= X < w and 0 <= Y < h:
                        A[Y, X] = 1
                        box_id[Y, X] = k

    for k, (a, b, c, d) in enumerate(plan):
        stroke(a, c, b, c, k)
        stroke(a, d, b, d, k)
        stroke(a, c, a, d, k)
        stroke(b, c, b, d, k)
    # HOME: a half-round over the top pair
    for i in range(80):
        t = math.pi * i / 79
        X, Y = 32 + 26 * math.cos(t), 120 + 6 * math.sin(t)
        for dy in range(-1, 2):
            for dx in range(-1, 2):
                Xi, Yi = int(round(X)) + dx, int(round(Y)) + dy
                if 0 <= Xi < w and 0 <= Yi < h:
                    A[Yi, Xi] = 1
                    box_id[Yi, Xi] = 9
    # the numbers, double size, upright to someone standing at box 1 (rows are bottom-up)
    labels = ['1', '2', '3', '4', '5', '6', '7']
    for k, (a, b, c, d) in enumerate(plan):
        rows = FONT[labels[k]]
        gw = max(len(r) for r in rows) * 2
        for ry, row in enumerate(rows):
            for rx, px in enumerate(row):
                if px == '#':
                    for sy in range(2):
                        for sx in range(2):
                            X = (a + b) // 2 - gw // 2 + rx * 2 + sx
                            Y = (c + d) // 2 + len(rows) - 1 - ry * 2 - sy
                            if 0 <= X < w and 0 <= Y < h:
                                A[Y, X] = 1
                                box_id[Y, X] = k
    # washed: long soft fades (colour) and a few long breaks (alpha), never texel by texel
    fade = q.fbm(w, h, 18)
    lumps = q.fbm(w, h, 7)
    A[(fade < 0.3) & (lumps < 0.5)] = 0
    A[(fade < 0.4) & (lumps < 0.3)] = 0
    R = q.img[y0:y1, x0:x1]
    chalk = q.hex('#c4c0b4')
    pink = q.hex('#c49ea2')
    base = np.where((box_id == 4)[:, :, None], pink, chalk)
    k = np.clip(0.62 + 0.5 * (fade - 0.4), 0.55, 0.95)[:, :, None]
    # faded chalk is the flags' grey showing through the dust
    R[:] = base * k + q.hex('#6a6862') * (1 - k)
    alpha[y0:y1, x0:x1] = A


# ---------------------------------------------------------------------------
# T_CityShop_D: Okoye's shopfront seen from the street (256 px)
# ---------------------------------------------------------------------------

# ART r5 #5: the window and the door used to be two flat dark cards (K_OKOYEWIN, K_OKOYEDOOR,
# 0.14 / 0.2 m recesses). Now the window is a display 0.85 m deep (felt bed, pegboard sides,
# sets and radios on it and on a shelf) in front of a painted interior (the counter, the bench
# lamp's pool, shelves of sets, the cracked suit screen on the counter), and the door is a
# timber leaf (oxblood paint, brass kick plate, letterbox, a pull, a glass panel) with the
# shop's aisle seen through its glass. Painted in the light of the shop's lamps (the warm pool
# is in the texture); 1.1b's prelight adds the warm interior bake on top.
SHOP = 5
H_BACK = (0, 128, 256, 256)       # the interior behind the display (3.6 x 1.6 m): counter, lamp, shelves of sets
H_DOORIN = (0, 0, 64, 128)        # the aisle seen through the door glass (1.0 x 2.15 m)
H_TV1 = (64, 64, 128, 128)        # a console set's front: walnut cabinet, dark screen, knobs, speaker cloth
H_TV2 = (128, 64, 192, 128)       # a cream portable's front, its screen holding snow
H_RADIO = (192, 96, 256, 128)     # a Bakelite radio's front: dial, grille, two knobs
H_VENEER = (192, 64, 256, 96)     # walnut veneer (cabinet sides and tops, the shelf)
H_FELT = (64, 32, 128, 64)        # the display bed: faded green baize, dust, rings
H_BOXWALL = (128, 32, 192, 64)    # pegboard (the display's sides and the vestibule's)
H_PANEL = (192, 0, 256, 64)       # the door's bottom panel: oxblood paint, brass kick plate, letterbox
H_STILE = (64, 0, 128, 32)        # the door's stiles and rails: oxblood paint worn to the wood
H_BRASS = (128, 0, 160, 32)       # brass: the pull, the bell
MAT_NAMES.append('M_CityShop')
TEX_NAMES.append('T_CityShop_D')


def lamp_pool(p, r, cx, cy, rx, ry, gain, warm='#ffb466', base=0.62):
    """Light the region as its lamp lights it: `base` everywhere, up to base + gain at (cx, cy)
    (an elliptical falloff), the lit part pushed toward `warm`."""
    R = p.reg(r)
    h, w = R.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    d = np.sqrt(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2)
    k = (np.clip(1 - d, 0, 1) ** 1.6)[:, :, None]
    R[:] = R * (base + gain * k) + p.hex(warm) * (0.18 * k)


def set_on_shelf(p, r, x, y, w, h, rng, screen=True):
    """A small set as the back shelves show it: a body, a dark screen (or a grille), a knob."""
    body = ['#5a3c22', '#a89c80', '#2c2a26', '#6a6a60', '#7a4e2c'][int(rng.random() * 5)]
    p.rect(r, x, y, x + w, y + h, body)
    p.rect(r, x, y + h - 1, x + w, y + h, '#000000', 0.25)
    if screen:
        p.rect(r, x + 1, y + 2, x + w - 3, y + h - 2, '#1a2224')
        p.rect(r, x + 2, y + h - 4, x + 4, y + h - 3, '#5a6a6a')
        p.rect(r, x + w - 2, y + 2, x + w - 1, y + 4, '#8a7a5a')
    else:
        for yy in range(y + 2, y + h - 2, 2):
            p.rect(r, x + 2, yy, x + w - 2, yy + 1, '#4a4438')
        p.rect(r, x + w - 4, y + h - 4, x + w - 2, y + h - 2, '#c8b88c')


def paint_shop(path):
    p = Canvas(256, seed=1718, base=(0.2, 0.18, 0.15))
    rng = np.random.default_rng(31)

    # --- the interior behind the display (rows bottom-up: the sill line at 0, the head at 127)
    B = H_BACK
    p.fill(B, '#5c4a34')                                   # back wall: yellowed distemper
    p.tmottle(B, 24, 0.1, steps=4)
    p.stain(B, 40, 118, 26, 10, '#4a3a28', 0.5, 0.85, 0.4)  # damp under the ceiling
    p.runs(B, 20, 70, 118, 5, (8, 26), '#4a3a28', 0.35)
    # a doorway to the workroom, a bead curtain across it
    p.rect(B, 96, 30, 126, 120, '#1e1812')
    for x in range(97, 126, 2):
        for y in range(31, 119, 3):
            p.rect(B, x, y, x + 1, y + 2, ['#6a4a2a', '#3a2a1a', '#8a5a2a'][(x // 2 + y // 3) % 3], 0.8)
    # three long shelves of sets against the wall, either side of the doorway
    for sy in (46, 76, 104):
        for xa, xb in ((4, 92), (130, 252)):
            p.rect(B, xa, sy - 2, xb, sy, '#3a2818')
            p.rect(B, xa, sy - 3, xb, sy - 2, '#000000', 0.35)
            x = xa + 2
            while x < xb - 10:
                w = int(10 + rng.random() * 9)
                hgt = int(9 + rng.random() * 7)
                if x + w > xb - 2:
                    break
                if rng.random() < 0.85:
                    set_on_shelf(p, B, x, sy, w, min(hgt, 26 if sy < 100 else 18), rng, screen=rng.random() < 0.7)
                x += w + 1 + int(rng.random() * 3)
    # a calendar, a clock, the rota of jobs pinned by the doorway
    p.rect(B, 70, 108, 88, 126, '#c4b898')
    p.rect(B, 70, 120, 88, 126, '#8a2a22')
    for yy in range(109, 119, 3):
        p.rect(B, 72, yy, 86, yy + 1, '#7a7060', 0.7)
    yy, xx = np.mgrid[0:128, 0:256]
    clock = ((xx - 238) ** 2 + (yy - 118) ** 2) <= 36
    p.reg(B)[clock] = p.hex('#d4ccb4')
    p.line(B, (238, 118), (238, 122), 1.0, '#1a1612')
    p.line(B, (238, 118), (241, 117), 1.0, '#1a1612')
    for i, y in enumerate(range(62, 72, 3)):
        p.rect(B, 130 + i, y, 142 + i, y + 2, '#d8d0b8', 0.9)
    # the counter across the bottom: a dark boarded front, its worn top catching the lamp
    p.rect(B, 0, 0, 256, 24, '#3a2616')
    for x in range(0, 256, 14):
        p.rect(B, x, 0, x + 1, 24, '#24180e')
    p.rect(B, 0, 24, 256, 28, '#8a6640')
    p.rect(B, 0, 27, 256, 28, '#b08a5a')
    p.runs(B, 0, 256, 23, 6, (4, 14), '#22160c', 0.4)
    # on the counter: trays of parts, the scope with its green trace, the bench lamp, and a
    # suit's screen propped against the wall, cracked (Mrs. Adeyemi's, waiting for Leah)
    for x0 in (12, 36, 58):
        p.rect(B, x0, 28, x0 + 18, 33, '#4a3826')
        p.speckle((B[0] + x0 + 1, B[1] + 31, B[0] + x0 + 17, B[1] + 33), 10, '#a89a70', 0.9)
    p.rect(B, 118, 28, 150, 50, '#5a5c56')
    p.rect(B, 121, 32, 139, 47, '#0c1610')
    for x in range(122, 139):
        y = int(39.5 + 4 * math.sin((x - 122) * 0.7))
        p.rect(B, x, y, x + 1, y + 1, '#5ac874')
    for y in (36, 42):
        p.rect(B, 142, y, 146, y + 3, '#2a2824')
    p.rect(B, 164, 28, 182, 31, '#2e2a24')                  # the lamp's base
    p.line(B, (172, 31), (160, 56), 1.0, '#3a3a34')          # its arm
    p.line(B, (160, 56), (178, 64), 1.0, '#3a3a34')
    p.rect(B, 172, 58, 192, 66, '#2e3a30')                  # its shade
    p.rect(B, 174, 57, 190, 58, '#fff0c8')                  # the bulb under it
    p.rect(B, 206, 28, 230, 48, '#7a7a76')                  # the suit screen, propped
    snow = rng.random((18, 22)) * 0.35 + 0.35
    p.reg(B)[29:47, 207:229] = (snow[:, :, None] * np.array([0.86, 0.9, 0.92], np.float32))
    p.line(B, (209, 46), (221, 33), 1.0, '#1a1a18')
    p.line(B, (221, 33), (227, 30), 1.0, '#1a1a18')
    # a hanging lamp over the counter's far end
    p.line(B, (58, 127), (58, 116), 1.0, '#1a1410')
    p.rect(B, 50, 108, 67, 116, '#3a3a2e')
    p.rect(B, 52, 107, 65, 108, '#ffe0a0')
    # the lamps' light: the bench lamp's pool over the counter's middle, the hanging lamp's
    lamp_pool(p, B, 178, 40, 120, 72, 0.95)
    lamp_pool(p, B, 58, 92, 60, 40, 0.35, base=1.0)
    p.grain(B, 0.05)

    # --- the aisle through the door glass (u across the door, v up it: the glass shows rows 56-116)
    A = H_DOORIN
    p.fill(A, '#5a4832')
    p.tmottle(A, 16, 0.1, steps=4)
    # the lino running back, checks foreshortened
    for y in range(0, 40):
        for x in range(0, 64):
            if ((x // (6 + y // 8)) + (y // 5)) % 2:
                p.reg(A)[y, x] = p.hex('#4a3c2a') if y < 39 else p.hex('#3a2e20')
            else:
                p.reg(A)[y, x] = p.hex('#6a5a40')
    # shelves of sets on the left, running back
    for sy in (44, 66, 88, 108):
        p.rect(A, 0, sy - 2, 22, sy, '#3a2818')
        x = 1
        while x < 18:
            w = int(7 + rng.random() * 5)
            set_on_shelf(p, A, x, sy, min(w, 21 - x), int(8 + rng.random() * 6), rng, screen=rng.random() < 0.7)
            x += w + 1
    # the counter's end on the right, a job ticket and a soldering iron on its top
    p.rect(A, 44, 0, 64, 52, '#3a2616')
    p.rect(A, 42, 52, 64, 56, '#8a6640')
    p.rect(A, 48, 56, 56, 60, '#c8bc9c')
    p.line(A, (52, 57), (62, 62), 1.0, '#2a2824')
    # the back: the bead curtain, the workroom's light through it
    p.rect(A, 26, 40, 40, 104, '#2a1e14')
    for x in range(27, 40, 2):
        for y in range(41, 103, 3):
            p.rect(A, x, y, x + 1, y + 2, ['#8a5a2a', '#5a3a1e', '#a6703a'][(x + y) % 3], 0.85)
    p.rect(A, 44, 72, 62, 110, '#3a2818')
    for y in (80, 96):
        p.rect(A, 44, y - 1, 62, y, '#24180e')
        set_on_shelf(p, A, 46, y, 8, 8, rng, screen=False)
        set_on_shelf(p, A, 55, y, 6, 9, rng)
    lamp_pool(p, A, 36, 80, 40, 60, 0.9)
    p.rect(A, 0, 124, 64, 128, '#1c140e')
    p.grain(A, 0.05)

    # --- a console set's front
    T = H_TV1
    p.fill(T, '#5a3a20')
    p.grain(T, 0.12, run=4)
    p.rect(T, 0, 0, 64, 5, '#24180e')
    p.rect(T, 4, 10, 46, 58, '#2e2014')
    p.rect(T, 6, 12, 44, 56, '#141c1e')
    for i in range(12):
        p.rect(T, 9 + i, 52 - i, 13 + i, 53 - i, '#4e5e62', 0.5)
    p.rect(T, 30, 14, 42, 22, '#d8ccaa')                    # a price tag on the glass
    p.rect(T, 32, 18, 40, 19, '#8a2a22')
    p.rect(T, 32, 16, 37, 17, '#3a3a34')
    p.rect(T, 49, 6, 61, 32, '#4a3a26')                     # speaker cloth
    for x in range(50, 61, 2):
        p.rect(T, x, 7, x + 1, 31, '#6a5638')
    for cy in (40, 50):
        p.rect(T, 51, cy, 59, cy + 7, '#1e1a16')
        p.rect(T, 54, cy + 2, 56, cy + 5, '#9a8a5a')
    p.stain(T, 20, 6, 10, 3, '#6a5a44', 0.4, 0.9, 0.4)

    # --- a cream portable, still holding snow
    T = H_TV2
    p.fill(T, '#a69a7c')
    p.mottle(T, 8, 0.06, steps=3)
    p.rect(T, 0, 58, 64, 64, '#3a3630')
    p.rect(T, 4, 8, 48, 54, '#5a564a')
    sn = rng.random((44, 42)) * 0.4 + 0.3
    p.reg(T)[9:53, 5:47] = sn[:, :, None] * np.array([0.84, 0.88, 0.9], np.float32)
    for y in range(9, 53, 3):
        p.rect(T, 5, y, 47, y + 1, '#000000', 0.18)
    p.rect(T, 52, 36, 60, 44, '#2a2622')
    p.rect(T, 52, 22, 60, 30, '#2a2622')
    for y in range(6, 18, 2):
        p.rect(T, 52, y, 60, y + 1, '#5a5446')
    p.stain(T, 56, 50, 4, 3, '#6a5e46', 0.5, 0.9, 0.4)

    # --- a Bakelite radio
    T = H_RADIO
    p.fill(T, '#4a2c1a')
    p.mottle(T, 6, 0.1, steps=3)
    p.rect(T, 5, 12, 33, 27, '#c4b48a')
    for x in range(7, 32, 3):
        p.rect(T, x, 20, x + 1, 25, '#5a4a30')
    p.rect(T, 18, 14, 19, 26, '#a02a1e')
    p.rect(T, 37, 4, 60, 28, '#7a6440')
    for x in range(38, 60, 2):
        p.rect(T, x, 4, x + 1, 28, '#5a4a2e')
    for cx in (9, 25):
        p.rect(T, cx, 3, cx + 5, 8, '#24160c')
        p.rect(T, cx + 2, 5, cx + 3, 7, '#8a7a5a')

    # --- veneer, baize, pegboard
    T = H_VENEER
    p.fill(T, '#5c3e24')
    R = p.reg(T)
    for y in range(32):
        R[y, :] *= 0.9 + 0.2 * math.sin(y * 1.7 + math.sin(y * 0.4) * 2)
    p.grain(T, 0.1, run=6)
    p.stain(T, 40, 16, 6, 3, '#3a2616', 0.5, 0.8, 0.4, rings=1)

    T = H_FELT
    p.fill(T, '#34402e')
    p.tmottle(T, 12, 0.12, steps=3)
    p.stain(T, 18, 10, 7, 5, '#5a5a48', 0.45, 0.85, 0.4, rings=1)
    p.stain(T, 48, 24, 5, 4, '#26301f', 0.5, 0.8, 0.4)
    p.speckle(T, 60, '#7a7a66', 0.35)
    p.rect(T, 30, 6, 40, 12, '#d0c4a2')
    p.rect(T, 32, 9, 38, 10, '#8a2a22')
    p.grain(T, 0.06)

    T = H_BOXWALL
    p.fill(T, '#6a5438')
    p.tmottle(T, 12, 0.08, steps=3)
    for y in range(2, 32, 4):
        for x in range(2, 64, 4):
            p.rect(T, x, y, x + 1, y + 1, '#2a2016')
    p.line(T, (10, 30), (14, 12), 1.0, '#1c1a18')
    p.line(T, (14, 12), (22, 18), 1.0, '#1c1a18')
    p.rect(T, 40, 18, 52, 26, '#c8bc9c', 0.9)
    p.grain(T, 0.05)

    # --- the door: oxblood timber worn at the edges, brass kick plate, letterbox
    T = H_STILE
    p.fill(T, '#5a221c')
    p.mottle(T, 6, 0.12, steps=3)
    p.speckle(T, 40, '#7a5a3c', 0.8)
    p.speckle(T, 16, '#2a1410', 0.8, size=2)
    p.grain(T, 0.08, run=3)

    T = H_PANEL
    p.fill(T, '#5a221c')
    p.mottle(T, 8, 0.1, steps=3)
    p.frame(T, 4, 18, 60, 60, '#3a1410', t=2)
    p.frame(T, 6, 20, 58, 58, '#7a3a2e', t=1)
    p.rect(T, 0, 0, 64, 16, '#8a7444')                      # the kick plate
    p.mottle((T[0], T[1], T[2], T[1] + 16), 4, 0.12, steps=3)
    for i in range(10):
        x = int(rng.random() * 56)
        p.line(T, (x, 2 + int(rng.random() * 10)), (x + 6, 4 + int(rng.random() * 10)), 0.8, '#5a4a2a')
    p.rect(T, 0, 15, 64, 16, '#3a2e18')
    p.rect(T, 20, 38, 44, 45, '#9a8450')                    # the letterbox
    p.rect(T, 22, 40, 42, 43, '#141210')
    p.speckle(T, 30, '#7a5a3c', 0.8)
    p.stain(T, 50, 24, 6, 4, '#3a1810', 0.5, 0.8, 0.4)
    p.grain(T, 0.06)

    T = H_BRASS
    p.fill(T, '#8c7440')
    p.mottle(T, 4, 0.18, steps=3)
    p.rect(T, 0, 12, 32, 15, '#c8b070')
    p.speckle(T, 30, '#3a3020', 0.7)

    p.posterize(48)
    return p.save(path, 'T_CityShop_D')
