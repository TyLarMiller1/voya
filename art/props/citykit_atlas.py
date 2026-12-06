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
KIT, STREET, SIGNS, CUT = 0, 1, 2, 3
MAT_NAMES = ['M_CityKit', 'M_CityStreet', 'M_CitySigns', 'M_CityCutout']
TEX_NAMES = ['T_CityKit_D', 'T_CityStreet_D', 'T_CitySigns_D', 'T_CityCutout_D']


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
# the sign-writer's display face: 4x5 capitals (the period, apostrophe and space
# narrower), drawn in blocks of sx x sy texels so a stroke is at least one screen
# pixel where the sign is read (ART r1 #11): letters >= 5 px tall at 320x240 from
# the spot where Leah talks about the sign. One face for every street sign that
# has to be read; the 5x7 UI font stays for small print nobody needs to read.
# ---------------------------------------------------------------------------

DISPLAY = {
    'A': ['.##.', '#..#', '####', '#..#', '#..#'],
    'B': ['###.', '#..#', '###.', '#..#', '###.'],
    'C': ['.###', '#...', '#...', '#...', '.###'],
    'D': ['###.', '#..#', '#..#', '#..#', '###.'],
    'E': ['####', '#...', '###.', '#...', '####'],
    'F': ['####', '#...', '###.', '#...', '#...'],
    'G': ['.###', '#...', '#.##', '#..#', '.###'],
    'H': ['#..#', '#..#', '####', '#..#', '#..#'],
    'I': ['###', '.#.', '.#.', '.#.', '###'],
    'K': ['#..#', '#.#.', '##..', '#.#.', '#..#'],
    'L': ['#...', '#...', '#...', '#...', '####'],
    'M': ['#...#', '##.##', '#.#.#', '#...#', '#...#'],
    'N': ['#..#', '##.#', '#.##', '#..#', '#..#'],
    'O': ['.##.', '#..#', '#..#', '#..#', '.##.'],
    'P': ['###.', '#..#', '###.', '#...', '#...'],
    'R': ['###.', '#..#', '###.', '#.#.', '#..#'],
    'S': ['.###', '#...', '.##.', '...#', '###.'],
    'T': ['###', '.#.', '.#.', '.#.', '.#.'],
    'U': ['#..#', '#..#', '#..#', '#..#', '.##.'],
    'W': ['#...#', '#...#', '#.#.#', '##.##', '#...#'],
    'Y': ['#.#', '#.#', '.#.', '.#.', '.#.'],
    '&': ['.#..', '#.#.', '.#.#', '#.#.', '.#.#'],
    '.': ['.', '.', '.', '.', '#'],
    "'": ['#', '#', '.', '.', '.'],
    ' ': ['..', '..', '..', '..', '..'],
}


def display_width(s, sx, gap=1):
    """Width in texels of `s` in the display face (blocks sx wide, `gap` blocks between letters)."""
    return sum((len(DISPLAY[ch][0]) + gap) * sx for ch in s) - gap * sx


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

    def dtext(self, r, x, y, s, col, sx, sy, gap=1, dead=(), dead_col=None, k=1.0):
        """Display-face text (DISPLAY) with its top-left at (x, y), y from the region's TOP.
        Letters at the indices in `dead` are drawn in `dead_col`: an unlit tube."""
        R = self.reg(r)
        h, w = R.shape[:2]
        c = self.col(col)
        dc = self.col(dead_col) if dead_col is not None else None
        cx = x
        for i, ch in enumerate(s):
            rows = DISPLAY[ch]
            cc = dc if (i in dead and dc is not None) else c
            for ry, row in enumerate(rows):
                for rx, px in enumerate(row):
                    if px != '#':
                        continue
                    X0 = cx + rx * sx
                    Y1 = h - (y + ry * sy)
                    X0c, X1c = max(0, X0), min(w, X0 + sx)
                    Y0c, Y1c = max(0, Y1 - sy), min(h, Y1)
                    if X0c < X1c and Y0c < Y1c:
                        R[Y0c:Y1c, X0c:X1c] = R[Y0c:Y1c, X0c:X1c] * (1 - k) + cc * k
            cx += (len(rows[0]) + gap) * sx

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

    # render: tired sage paint, blown in patches down to the brick
    p.fill(K_RENDER, '#6f7a6e')
    p.tmottle(K_RENDER, 16, 0.12, steps=4)
    p.streaks(K_RENDER, 10, '#3a3e36', 0.22, (1, 3))
    R = p.reg(K_RENDER)
    yy, xx = np.mgrid[0:64, 0:64]
    joint = (yy % 4 == 3) | (((xx + 4 * ((yy // 4) % 2)) % 8) == 7)
    for cx, cy, rx, ry in ((18, 40, 9, 6), (46, 14, 6, 5), (52, 50, 4, 7)):
        m = p.stain_mask(64, 64, cx, cy, rx, ry, 0.45)
        R[m] = p.hex('#5a3c30')
        R[m & joint] = p.hex('#3e3a34')
        edge = m & ~(np.roll(m, 1, 0) & np.roll(m, -1, 0) & np.roll(m, 1, 1) & np.roll(m, -1, 1))
        R[edge] = p.hex('#a4ab9c')
    for _ in range(3):
        p.crack(K_RENDER, int(p.rng.random() * 64), int(p.rng.random() * 64), 40, 0.5)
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
    p.stain(K_SHOPWIN, 44, 30, 6, 4, '#1a1e20', 0.9, 1.0, 0.4)
    p.rect(K_SHOPWIN, 0, 0, 64, 2, '#2a2824')
    p.rect(K_SHOPWIN, 8, 36, 46, 48, '#c4bca4')
    p.text(K_SHOPWIN, 10, 18, 'CLOSED', '#6a2a20')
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
    p.rect(K_OKOYEDOOR, 5, 33, 27, 43, '#c0b496')
    p.text(K_OKOYEDOOR, 5, 22, 'OPEN', '#4a2a1a', k=0.95)
    p.line(K_OKOYEDOOR, (9, 43), (16, 50), 0.8, '#2a2620')
    p.line(K_OKOYEDOOR, (23, 43), (16, 50), 0.8, '#2a2620')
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
    p = Canvas(256, seed=55, base=(0.4, 0.4, 0.4))

    # --- the billboard: STAY BRIGHT. STAY SAFE. in the display face, big enough to read
    # from her corner 18 m off (ART r1 #11: 4-texel strokes, letters 20 texels tall: >= 5 px
    # at 320x240 there), a faceless family of suits under Halcyon's sun, their screens
    # snowing. Rain has washed it; the bottom-left corner has torn away and the cereal ad it
    # was pasted over shows through, a big bowl and a spoon: the one bright thing on the
    # street, and what she remembers it selling.
    B = G_BILLBOARD
    p.fill(B, '#b4b6b0')
    R = p.reg(B)
    for y in range(128):
        R[y] *= 0.88 + 0.12 * (y / 127)
    p.mottle(B, 16, 0.05, steps=3)
    p.dtext(B, (256 - display_width('STAY BRIGHT.', 4)) // 2, 6, 'STAY BRIGHT.', '#1a2434', 4, 4)
    p.dtext(B, (256 - display_width('STAY SAFE.', 4)) // 2, 32, 'STAY SAFE.', '#1a2434', 4, 4)
    # the family, bottom right: two parents and two children, the same faceless suit
    halcyon_sun(p, B, 226, 62, 9, '#b8924a', 0.8)
    for k, (x, s_) in enumerate(((150, 5.4), (176, 6.0), (204, 4.2), (226, 3.6))):
        suit_figure(p, B, x, 6, s_, body=['#262a30', '#2c3036', '#22262c', '#30343a'][k])
    p.rect(B, 128, 0, 256, 6, '#3a3e40')  # the ground line under them
    p.text(B, 132, 118, 'HALCYON', '#5a6068', scale=1)
    # vertical paper seams, the sheets lifting at their edges
    for x in range(32, 256, 32):
        R[:, x] *= 0.8
        R[:, x + 1] *= 1.05
    p.streaks(B, 22, '#6a6c6a', 0.14, (1, 3))
    p.runs(B, 0, 256, 126, 14, (20, 70), '#585a5c', 0.25)
    # the tear: a ragged edge from the left side down to the bottom; under it the cereal ad,
    # a sunshine box with a white bowl heaped with flakes and a spoon standing in it
    tear_w, tear_h = 112, 62
    edge = [int(tear_h * (1 - (x / tear_w) ** 1.6) + 5 * math.sin(x * 0.37) + 3 * math.sin(x * 1.1)) for x in range(tear_w)]
    bowl = p.hex('#e2dccc')
    bowl_dark = p.hex('#9a9282')
    rim = p.hex('#8a3a2a')
    flake = p.hex('#c88a2e')
    flake_dark = p.hex('#9a6420')
    ad = p.hex('#c09a36')
    spoon = p.hex('#b8bcbc')
    for x in range(tear_w):
        top = max(0, min(128, edge[x]))
        for y in range(top):
            col = ad * (0.9 + 0.1 * ((x // 6 + y // 6) % 2))
            # the bowl: a half ellipse, rim stripe at its top, flakes heaped above
            bx, by = (x - 50) / 34.0, (y - 8) / 20.0
            if by >= 0 and bx * bx + by * by < 1 and y < 28:
                col = bowl if bx < 0.55 else bowl_dark
                if 24 <= y < 28:
                    col = rim
            fx, fy = (x - 50) / 32.0, (y - 30) / 10.0
            if y >= 28 and fx * fx + fy * fy < 1:
                col = flake if (x * 5 + y * 3) % 7 else flake_dark
            # the spoon: a handle rising out of the flakes to the right, its bowl buried
            if 34 <= y <= 56 and abs((x - 64) - (y - 34) * 0.7) < 2.2:
                col = spoon if (x + y) % 5 else spoon * 0.8
            R[y, x] = col
        if top > 0:
            R[max(0, top - 2):top, x] = p.hex('#e6e2d6')  # the torn paper's white core
            if top < 128:
                R[top, x] *= 0.55
    p.reg(B)[:] = np.clip(p.reg(B), 0, 1)
    p.grain(B, 0.035)

    # --- posters
    poster(p, G_P_STAY, '#a8aaa4', [('STAY', 4, 2, '#1e2a3a'), ('BRIGHT', 20, 1, '#1e2a3a'), ('WEAR IT', 38, 1, '#4a5462')], '#1e2a3a', sun=(24, 14, 6, '#b08a40', 0.9), fade=0.1)
    poster(p, G_P_UNITY, '#2c3a4c', [('UNITY', 3, 1, '#d8c890'), ('NIGHT', 12, 1, '#d8c890'), ('IN 30', 26, 1, '#c8ccd0'), ('DAYS', 35, 1, '#c8ccd0')], '#d8c890', sun=(24, 23, 3, '#d8c890', 0.7), fade=0.05)
    poster(p, G_P_CURFEW, '#9c968a', [('CURFEW', 3, 1, '#5a1e1a'), ('DUSK TO', 14, 1, '#1e1e1e'), ('DAWN', 23, 1, '#1e1e1e'), ('HALCYON', 38, 1, '#3a4452')], '#1e1e1e', fade=0.12, tear=7)
    poster(p, G_P_MISSING, '#b0aa98', [('MISSING', 2, 1, '#1e1e1e'), ('HAVE YOU', 32, 1, '#3a3a36'), ('SEEN HER', 40, 1, '#3a3a36')], '#1e1e1e', fade=0.08)
    # the photo on the MISSING sheet: a photocopied face, grey on grey
    p.rect(G_P_MISSING, 14, 18, 34, 37, '#6a6a64')
    p.rect(G_P_MISSING, 19, 22, 29, 33, '#8a8880')
    p.rect(G_P_MISSING, 18, 31, 30, 36, '#3a3a36')
    p.rect(G_P_MISSING, 21, 27, 23, 28, '#3a3a36')
    p.rect(G_P_MISSING, 26, 27, 28, 28, '#3a3a36')
    for x in range(4, 46, 6):
        p.rect(G_P_MISSING, x, 0, x + 1, 5, '#5a5850')

    # --- bus shelter ad: UNITY NIGHT, suits hand in hand under the sun
    A = G_BUSAD
    p.fill(A, '#22303e')
    for y in range(64):
        p.reg(A)[y] *= 0.8 + 0.4 * (y / 63)
    halcyon_sun(p, A, 32, 44, 7, '#d8c070', 0.9)
    p.text(A, 2, 2, 'UNITY', '#e0d4a0', scale=2)
    p.text(A, 2, 46, 'NIGHT', '#e0d4a0', scale=2)
    for k, x in enumerate(range(6, 64, 10)):
        suit_figure(p, A, x, 4, 2.4, body='#12161c')
    p.rect(A, 0, 0, 64, 4, '#12161c')
    p.text(A, 19, 36, '30 DAYS', '#c8ccd0', scale=1)
    p.streaks(A, 6, '#3a4654', 0.2, (1, 2))
    p.frame(A, 0, 0, 64, 64, '#101418', 1)

    # --- Okoye's sign: a dark lightbox, cream tube letters in the display face (the face is
    # 5.2 x 0.78 m, the region 128 x 32: 3-texel blocks keep every stroke >= 1 px from across
    # the street, ART r1 #11); the second R's tube dead for eighteen years: a dark tube, the
    # letter missing, nothing else.
    O = G_OKOYE
    p.fill(O, '#181614')
    p.mottle(O, 6, 0.08, steps=3)
    p.rect(O, 0, 0, 128, 1, '#3a342a')
    p.rect(O, 0, 31, 128, 32, '#3a342a')
    p.dtext(O, (128 - display_width("OKOYE'S", 3)) // 2, 0, "OKOYE'S", '#f2dca4', 3, 3)
    p.dtext(O, (128 - display_width('REPAIR', 3)) // 2, 16, 'REPAIR', '#f2dca4', 3, 3, dead=(5,), dead_col='#34302a')
    p.runs(O, 2, 126, 2, 4, (2, 3), '#2e281e', 0.4)

    # --- corner store fascia: GROCERY / DELI, sign-writer's letters flaking
    S = G_STORESIGN
    p.fill(S, '#2c4a3a')
    p.mottle(S, 8, 0.14, steps=3)
    p.frame(S, 0, 0, 64, 32, '#8a7a4a', 1)
    p.text(S, (64 - text_width('GROCERY')) // 2, 6, 'GROCERY', '#c8b880')
    p.text(S, (64 - text_width('DELI')) // 2, 18, 'DELI', '#c8b880')
    for _ in range(14):
        x, y = int(p.rng.random() * 60), int(p.rng.random() * 28)
        p.rect(S, x, y, x + 3, y + 2, '#4a4a3a', 0.8)
    p.runs(S, 0, 64, 30, 5, (6, 20), '#1a2a22', 0.5)

    # shop fascias: the display face, rows 3 texels (the 5.6 x 0.7 m board halves the
    # region's height on screen), as wide as the word allows
    for r, word, bg, ink, sx in ((G_PAWN, 'PAWN & LOAN', '#3a2a22', '#b8a070', 1), (G_LAUNDRY, 'LAUNDRY', '#384650', '#c8ccd0', 2)):
        p.fill(r, bg)
        p.mottle(r, 6, 0.14, steps=3)
        p.dtext(r, max(1, (64 - display_width(word, sx)) // 2), 1, word, ink, sx, 3)
        p.frame(r, 0, 0, 64, 16, '#1a1816', 1, 0.6)
        p.runs(r, 0, 64, 14, 4, (4, 10), '#1a1816', 0.4)

    # --- ghost sign: COLD DRINKS sign-written on the brick long ago, all but gone
    Gh = G_GHOST
    bricks(p, Gh, '#5e3a2e', '#6a6456', 8, 4, 0.14, seed=3)
    p.rect(Gh, 4, 4, 92, 28, '#7a6e5a', 0.35)
    p.text(Gh, (96 - text_width('COLD', 2)) // 2, 4, 'COLD', '#b8ac8c', scale=2, k=0.4)
    p.text(Gh, (96 - text_width('DRINKS')) // 2, 20, 'DRINKS', '#b8ac8c', k=0.35)
    p.streaks(Gh, 10, '#2a2622', 0.2, (1, 3))
    p.grain(Gh, 0.06)

    p.fill(G_MAINST, '#24463a')
    p.text(G_MAINST, 2, 1, 'MAIN', '#d0d4c8')
    p.fill(G_TIMETABLE, '#c0bcae')
    for y in range(2, 14, 2):
        p.rect(G_TIMETABLE, 2, y, 14, y + 1, '#4a4a44')
    p.fill(G_DARKSIGN, '#2a2824')

    poster(p, G_P_STAY2, '#a8aaa4', [('STAY', 6, 1, '#1e2a3a'), ('LIT', 15, 1, '#1e2a3a'), ('STAY', 28, 1, '#1e2a3a'), ('SAFE', 37, 1, '#1e2a3a')], '#1e2a3a', fade=0.2, tear=6)
    poster(p, G_NOTICE, '#c0bcae', [('DUSK', 4, 1, '#5a1e1a'), ('SUITS', 16, 1, '#1e1e1e'), ('ON', 25, 1, '#1e1e1e'), ('STAY', 37, 1, '#3a4452')], '#1e1e1e', fade=0.05)

    # Okoye's blade sign: TV . RADIO, the same cream on black, both sides painted
    Bl = G_BLADE
    p.fill(Bl, '#1c1a18')
    p.frame(Bl, 0, 0, 64, 32, '#4a4438', 1)
    p.text(Bl, (64 - text_width('TV', 2)) // 2, 2, 'TV', '#d8c490', scale=2)
    p.text(Bl, (64 - text_width('RADIO')) // 2, 20, 'RADIO', '#d8c490')
    p.runs(Bl, 1, 63, 2, 4, (2, 4), '#3a3226', 0.5)

    p.posterize(48)
    return p.save(path, 'T_CitySigns_D')


# ---------------------------------------------------------------------------
# T_CityCutout_D: alpha-tested (RGBA, 128 px)
# ---------------------------------------------------------------------------

def paint_cutout(path):
    p = Canvas(128, seed=77, base=(0.3, 0.3, 0.3))
    alpha = np.zeros((128, 128), np.float32)

    # chain-link: galvanised diamonds 8 texels across (tiles in 64), a few links rusted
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

    # puddles: the grey sky laid flat, a dark tide edge, grit; hard-edged shapes
    for r, seed, blobs in ((C_PUDDLE_A, 1, ((32, 16, 26, 12), (18, 20, 10, 7), (48, 12, 10, 6))), (C_PUDDLE_B, 2, ((24, 16, 18, 11), (44, 18, 14, 9)))):
        x0, y0, x1, y1 = r
        w, h = x1 - x0, y1 - y0
        m = np.zeros((h, w), bool)
        for cx, cy, rx, ry in blobs:
            m |= p.stain_mask(w, h, cx, cy, rx, ry, 0.35)
        R = p.reg(r)
        sky = np.linspace(0.85, 1.05, w)[None, :, None] * p.hex('#6e7a82')
        R[:] = sky
        R *= (1 + 0.08 * (p.fbm(w, h, 6) - 0.5))[:, :, None]
        edge = m & ~(np.roll(m, 1, 0) & np.roll(m, -1, 0) & np.roll(m, 1, 1) & np.roll(m, -1, 1))
        R[edge] = p.hex('#2a2c2e')
        for _ in range(8):
            x, y = int(p.rng.random() * w), int(p.rng.random() * h)
            R[y, x] = p.hex('#3a3c3e')
        alpha[y0:y1, x0:x1] = m.astype(np.float32)

    # hopscotch: chalk, half washed away by the night's rain
    x0, y0, x1, y1 = C_HOPSCOTCH
    R = p.reg(C_HOPSCOTCH)
    R[:] = p.hex('#c8c4b8')
    A = np.zeros((64, 32), np.float32)
    boxes = [(8, 24, 2, 14), (8, 24, 14, 26), (2, 16, 26, 38), (16, 30, 26, 38), (8, 24, 38, 50), (2, 16, 50, 60), (16, 30, 50, 60)]
    for a, b, c, d in boxes:
        A[c, a:b + 1] = 1
        A[d, a:b + 1] = 1
        A[c:d + 1, a] = 1
        A[c:d + 1, b] = 1
    for k, (a, b, c, d) in enumerate(boxes):
        ch = str(k + 1)
        rows = FONT[ch]
        for ry, row in enumerate(rows):
            for rx, px in enumerate(row):
                if px == '#':
                    X = (a + b) // 2 - 2 + rx
                    Y = (c + d) // 2 + 3 - ry
                    if 0 <= X < 32 and 0 <= Y < 64:
                        A[Y, X] = 1
    wash = p.fbm(32, 64, 6)
    A[wash < 0.42] = 0
    A[(wash < 0.5) & (p.rng.random((64, 32)) < 0.5)] = 0
    pink = p.rng.random((64, 32)) < 0.18
    R[pink] = p.hex('#c8a4a8')
    alpha[y0:y1, x0:x1] = A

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

    return p.save(path, 'T_CityCutout_D', alpha=alpha)
