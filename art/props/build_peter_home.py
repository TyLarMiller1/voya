"""
Peter's home: the set of scene 1.4 "Sunday Dinner" (and 2.1 "The Visit"), built from code.

    <blender python> art/props/build_peter_home.py

A small terraced house, ground floor, open plan: the living room (west), the dining
table (middle), the kitchen (north-east), the front door and the coats (south-east), and
out of the back door the back step, a paved yard, a board fence and the grey city.
Lived-in and loud: the one warm interior of Act 1, still grimy and real.

Two atlases (256 px, nearest), two materials, and the shell's third (M_PeterHall: the wallpaper
wear variants of build_peter_hall.py, which also builds the coat rack and the hall's dressing):
  T_PeterHome_D       M_PeterHome        architecture, furniture, kitchen, yard, city
  T_PeterHomeProps_D  M_PeterHomeProps   the fridge door (magnets, the Depot 9 badge, the
                                         work rota, the kids' drawings, the Unity Night
                                         flyer), plates, the squash jug, toys, the star

Level-kit pieces are authored in room space (pivot at the room's floor centre, placed at
the origin; three.js (x, y, z) = Blender (x, -z, y), see TR):
  SM_PH_Shell          floors, walls, dado rail, skirting, ceiling (its cells turned and
                       flipped; the leak and the bulbs' browning as decals on atlas B; the
                       wallpaper's wear per tile from T_PeterHall_D: wallpaper_pick),
                       window reveals, the back wall's brick outside, door frames; the
                       walls run WALL_OVER past the ceiling; the brick's weather outside
                       (rising damp, streaks, soot, algae) as alpha-tested decals on
                       T_PeterGrime_D (M_PeterGrime, glTF alphaMode MASK)
  SM_PH_Lino           the kitchen's lino, its own piece (placed with surface 'tile')
  SM_PH_Kitchen        the counter run, sink, wall cupboards, cooker with pots, splashback
  SM_PH_Yard           back step, paving, side walls, the neighbours' back walls over them,
                       the fence, bins, washing line (the
                       family's things in the yard: SM_PH_YardClutter, build_peter_clutter.py)
  SM_PH_City           the grey city over the fence: terraces, towers, a gas holder (no collision)
  SM_PH_KidsCorner     the rug, crayons, blocks, a truck, a doll, drawings taped to the walls
Props (pivot at the base centre, front -Y in Blender = +Z in three.js):
  SM_PH_Fridge         a rounded old fridge, its door a collage (emit-free; UCX)
  SM_PH_Depot9Badge    Peter's Halcyon badge on its clip: magnet-held on the fridge door,
                       a readable hero decal (examinable; a clue for Act 2)
  SM_PH_DiningTable    table, oilcloth, cutlery, glasses, salt, a pot stand
  SM_PH_DiningChair    a spindle chair (placed five times)
  SM_PH_Sofa, SM_PH_Armchair
  SM_PH_TVCabinet      a cabinet with a wood-effect CRT on it; emit_screen (the broadcast)
  SM_PH_PendantShade   a fabric drum shade on a flex; emit_bulb, SOCKET_Light
  SM_PH_FloorLamp      a standard lamp, pleated shade; emit_shade, SOCKET_Light
  SM_PH_Window         sash frame, net curtain, drawn-back curtains; emit_glass (the sky)
  SM_PH_DoorFront, SM_PH_DoorBack (half-glazed: emit_pane), SM_PH_DoorInner: each hinges on
                       its local -X edge (peterHome.ts hingedDoor reads it and the UCX)
  SM_PH_PlateStack, SM_PH_Plate, SM_PH_SquashJug, SM_PH_StarSticker

Writes public/assets/models/props/SM_PH_*.glb, art/export/unreal/props/SM_PH_*.fbx (read back
by charkit.assert_fbx_unreal_prop), art/textures/T_PeterHome_D.png,
art/textures/T_PeterHomeProps_D.png, art/textures/T_PeterGrime_D.png (RGBA),
art/source/SM_PeterHome.blend.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import propkit as pk  # noqa: E402
import build_peter_hall as hall  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
N = 256


def TR(x, y, z):
    """A point in the game's room coordinates (three.js: Y up, -Z north) in Blender's Z-up frame."""
    return Vector((x, -z, y))


# ---------------------------------------------------------------------------
# the room (game coordinates, metres)
# ---------------------------------------------------------------------------
X0, X1 = -3.8, 3.8      # west / east walls (inner faces)
Z0, Z1 = -3.0, 3.2      # north (back) / south (front) walls (inner faces)
H = 2.5                 # ceiling
T = 0.24                # wall thickness
WALL_OVER = 0.08        # the walls run on past the ceiling: the ceiling's T-junctions with them
                        # (vertex-snapped apart by a pixel) show wall behind, never the sky
DADO = 0.9
KITCHEN_X = 0.4         # lino east of this, north of KITCHEN_Z
KITCHEN_Z = -1.2
# openings: (wall, u0, u1, v0, v1); u runs along the wall (x on north/south, z on west/east)
BACK_DOOR = (-0.15, 0.7)
KITCHEN_WIN = (1.45, 2.55)
LIVING_WIN = (-1.3, 0.5)      # west wall, along z
FRONT_DOOR = (2.2, 3.05)
FRONT_WIN = (-2.8, -1.3)
INNER_DOOR = (1.0, 1.85)      # east wall, along z
SILL, HEAD, DOOR_H = 0.9, 2.1, 2.02
COUNTER_H = 0.9

# ---------------------------------------------------------------------------
# atlas A: T_PeterHome_D (pixels x0 y0 x1 y1, y up)
# ---------------------------------------------------------------------------
A_WALLPAPER = (0, 192, 64, 256)
A_DADO = (64, 192, 128, 256)
A_BOARDS = (128, 192, 192, 256)
A_LINO = (192, 192, 256, 256)
A_CEILING = (0, 128, 64, 192)
A_TILES = (64, 128, 128, 192)
A_BRICK = (128, 128, 192, 192)
A_PAVING = (192, 128, 256, 192)
A_FENCE = (0, 96, 64, 128)
A_WOOD = (64, 96, 96, 128)
A_CABINET = (96, 96, 128, 128)
A_GLOSS = (128, 112, 160, 128)
A_PAINTK = (128, 96, 160, 112)   # kitchen wall paint (above the tiles)
A_SOFA = (160, 96, 192, 128)
A_CURTAIN = (192, 96, 224, 128)
A_NET = (224, 96, 256, 128)
A_RUG = (0, 32, 64, 96)
A_DOOR = (64, 32, 96, 96)
A_CITY = (96, 32, 160, 96)
A_SKY = (160, 64, 192, 96)
A_ENAMEL = (160, 32, 176, 64)
A_STEEL = (176, 32, 192, 64)
A_DARK = (192, 32, 208, 48)
A_HOB = (208, 32, 224, 48)
A_CHROME = (192, 48, 208, 64)
A_POT = (208, 48, 224, 64)
A_GALV = (224, 32, 256, 64)
A_WASHING = (192, 64, 256, 96)
A_COAT1 = (0, 0, 32, 32)
A_COAT2 = (32, 0, 64, 32)
A_HOUSING = (64, 0, 96, 32)
A_SCREENOFF = (96, 0, 112, 16)
A_WEBBING = (112, 0, 128, 16)
A_RUBBER = (96, 16, 128, 32)
A_SHADE = (128, 0, 160, 32)
A_BULB = (160, 0, 176, 16)
A_FLEX = (176, 16, 192, 32)
A_TVCASE = (176, 0, 192, 16)
A_TVFACE = (192, 0, 224, 32)
A_TVSCREEN = (224, 0, 256, 32)
A_MOSS = (160, 16, 176, 32)

# atlas B: T_PeterHomeProps_D
B_FRIDGE = (0, 128, 96, 256)      # the upper door, painted base (enamel, magnet shadows, grime)
B_BADGE = (96, 216, 160, 256)     # Peter's Depot 9 badge, 64 x 40
B_DRAW_FAMILY = (96, 168, 160, 216)
B_ROTA = (160, 160, 224, 256)     # the work rota, 64 x 96
B_PHOTO = (224, 224, 256, 256)
B_STAR = (224, 192, 256, 224)
B_DRAW_TALL = (0, 80, 64, 128)    # June's: the tall man waving
B_DRAW_ROCKET = (64, 80, 128, 128)  # Milo's: Unity Night, light-up straps
B_DRAW_HOUSE = (128, 112, 192, 160)
B_FLYER = (192, 96, 256, 160)
B_FRIDGE_LOW = (96, 128, 128, 168)  # the lower door
B_PLATE = (0, 48, 32, 80)
B_JUG = (32, 48, 64, 80)
B_BLOCKS = (64, 48, 128, 80)
B_TRUCK = (128, 48, 160, 80)
B_DOLL = (160, 48, 192, 80)
B_MAGNETS = (192, 48, 256, 96)
B_CRAYON = (128, 80, 192, 112)
B_TAPE = (0, 32, 32, 48)
B_PAPER = (32, 32, 64, 48)
B_CLOTH = (64, 0, 128, 48)        # the table's oilcloth
B_CUTLERY = (0, 0, 32, 32)
B_GLASS = (32, 0, 64, 32)
B_LANYARD = (128, 32, 160, 48)
B_CLIP = (160, 32, 176, 48)
B_FRIDGE_SIDE = (176, 0, 224, 48)  # the fridge's sides: enamel, kick scuffs, a drip, grime at the seams (48 x 48)
B_FRIDGE_TOP = (224, 16, 256, 48)   # its top: dust, a mug ring, a strip of old tape (32 x 32)
B_SPARE = (224, 0, 256, 16)       # dark rubber: door seals, the badge's back
B_LEAK = (128, 0, 160, 32)        # the ceiling's one leak: tide rings under the bathroom (32 x 32)
B_SCORCH = (224, 160, 256, 184)   # a bulb's brown bloom on the ceiling round a rose (32 x 24)


# ---------------------------------------------------------------------------
# pixel type: a hand-set 3x5 and 5x7 face for the badge, rota, flyer and drawings
# ---------------------------------------------------------------------------
F5 = {
    'A': ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
    'B': ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
    'C': ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
    'D': ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
    'E': ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
    'F': ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
    'G': ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
    'H': ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
    'I': ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
    'K': ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
    'L': ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
    'M': ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
    'N': ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
    'O': ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
    'P': ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
    'R': ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
    'S': ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
    'T': ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
    'U': ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
    'V': ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
    'W': ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
    'Y': ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
    '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
    '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
    '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
    '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
    ' ': ['00000'] * 7,
}
F3 = {
    'A': ['010', '101', '111', '101', '101'], 'B': ['110', '101', '110', '101', '110'], 'C': ['011', '100', '100', '100', '011'],
    'D': ['110', '101', '101', '101', '110'], 'E': ['111', '100', '110', '100', '111'], 'F': ['111', '100', '110', '100', '100'],
    'G': ['011', '100', '101', '101', '011'], 'H': ['101', '101', '111', '101', '101'], 'I': ['111', '010', '010', '010', '111'],
    'J': ['001', '001', '001', '101', '010'], 'K': ['101', '101', '110', '101', '101'], 'L': ['100', '100', '100', '100', '111'], 'M': ['101', '111', '111', '101', '101'],
    'N': ['110', '101', '101', '101', '101'], 'O': ['010', '101', '101', '101', '010'], 'P': ['110', '101', '110', '100', '100'],
    'R': ['110', '101', '110', '101', '101'], 'S': ['011', '100', '010', '001', '110'], 'T': ['111', '010', '010', '010', '010'],
    'U': ['101', '101', '101', '101', '111'], 'V': ['101', '101', '101', '101', '010'], 'W': ['101', '101', '111', '111', '101'],
    'Y': ['101', '101', '010', '010', '010'], '0': ['111', '101', '101', '101', '111'], '1': ['010', '110', '010', '010', '111'],
    '2': ['110', '001', '010', '100', '111'], '3': ['110', '001', '010', '001', '110'], '4': ['101', '101', '111', '001', '001'],
    '5': ['111', '100', '110', '001', '110'], '6': ['011', '100', '111', '101', '111'], '7': ['111', '001', '010', '010', '010'],
    '8': ['111', '101', '111', '101', '111'], '9': ['111', '101', '111', '001', '110'], '-': ['000', '000', '111', '000', '000'],
    ':': ['000', '010', '000', '010', '000'], '.': ['000', '000', '000', '000', '010'], '!': ['010', '010', '010', '000', '010'],
    ' ': ['000'] * 5, '/': ['001', '001', '010', '100', '100'],
}


def text(p, r, x, y, s, col, font=F3, k=1.0):
    """Write `s` into region r with its top-left at (x, y) counted from the region's top-left."""
    R = p.reg(r)
    h = R.shape[0]
    c = p.hex(col) if isinstance(col, str) else np.array(col, np.float32)
    cx = x
    for ch in s:
        g = font.get(ch)
        if g is None:
            cx += len(font['A'][0]) + 1
            continue
        for j, row in enumerate(g):
            for i, b in enumerate(row):
                if b == '1':
                    yy = h - 1 - (y + j)
                    xx = cx + i
                    if 0 <= yy < h and 0 <= xx < R.shape[1]:
                        R[yy, xx] = R[yy, xx] * (1 - k) + c * k
        cx += len(g[0]) + 1
    return cx


def px(p, r, x, y, col, k=1.0):
    """One texel, (x, y) from the region's top-left."""
    R = p.reg(r)
    h, w = R.shape[:2]
    yy = h - 1 - y
    if 0 <= yy < h and 0 <= x < w:
        c = p.hex(col) if isinstance(col, str) else np.array(col, np.float32)
        R[yy, x] = R[yy, x] * (1 - k) + c * k


def rect(p, r, x0, y0, x1, y1, col, k=1.0):
    """Fill [x0, x1) x [y0, y1) counted from the region's top-left."""
    R = p.reg(r)
    h = R.shape[0]
    c = p.hex(col) if isinstance(col, str) else np.array(col, np.float32)
    a, b = max(0, h - y1), max(0, h - y0)
    R[a:b, max(0, x0):max(0, x1)] = R[a:b, max(0, x0):max(0, x1)] * (1 - k) + c * k


def crayon(p, r, pts, col, k=0.85, jitter=0.4):
    """A crayon stroke through points (top-left coords): waxy, skipping a texel now and then."""
    for (a, b) in zip(pts, pts[1:]):
        n = int(max(abs(b[0] - a[0]), abs(b[1] - a[1]))) + 1
        for i in range(n):
            t = i / max(1, n - 1)
            if p.rng.random() < 0.12:
                continue
            x = int(round(a[0] + (b[0] - a[0]) * t + (p.rng.random() - 0.5) * jitter))
            y = int(round(a[1] + (b[1] - a[1]) * t + (p.rng.random() - 0.5) * jitter))
            px(p, r, x, y, col, k)


def scribble_fill(p, r, x0, y0, x1, y1, col, k=0.7):
    """Crayon colouring-in: diagonal strokes that miss the edges."""
    for i in range(-(y1 - y0), x1 - x0, 2):
        pts = []
        for j in range(y1 - y0):
            x = x0 + i + j
            if x0 <= x < x1:
                pts.append((x, y0 + j))
        if len(pts) > 1 and p.rng.random() > 0.15:
            crayon(p, r, pts, col, k)


# ---------------------------------------------------------------------------
# painting
# ---------------------------------------------------------------------------

def paint_a(path):
    p = pk.Paint(N, seed=41, base=(0.5, 0.5, 0.5))

    # wallpaper: nicotine-yellowed cream, a faded trellis of brown-rose sprigs, a seam,
    # a sun-bleached band and the grime of hands at shoulder height
    p.fill(A_WALLPAPER, '#a8946a')
    p.mottle(A_WALLPAPER, 18, 0.08, steps=4)
    R = p.reg(A_WALLPAPER)
    for j in range(0, 64, 16):
        for i in range(0, 64, 16):
            ox = 8 if (j // 16) % 2 else 0
            cx, cy = (i + ox) % 64, j + 8
            for dx, dy, c in ((0, 0, '#7a5a44'), (1, 0, '#7a5a44'), (0, 1, '#86684c'), (-1, 1, '#8e6e50'), (1, 2, '#6a7050'), (2, 3, '#6a7050'), (-1, -1, '#916c56')):
                xx, yy = (cx + dx) % 64, (cy + dy) % 64
                R[yy, xx] = R[yy, xx] * 0.35 + p.hex(c) * 0.65
    p.stripes(A_WALLPAPER, 64, 1, '#8a7650', 0.5, offset=31)  # the paper's seam
    p.grain(A_WALLPAPER, 0.04)

    # dado: a scuffed sage gloss below the rail, kicked and knocked
    p.fill(A_DADO, '#5c6450')
    p.mottle(A_DADO, 12, 0.07, steps=3)
    for _ in range(14):
        x, y = int(p.rng.random() * 60), int(p.rng.random() * 30)
        p.reg(A_DADO)[y:y + 1, x:x + 3] *= 0.72
    p.reg(A_DADO)[0:6] *= 0.8
    p.grain(A_DADO, 0.03)

    # floorboards: honey boards worn pale down the middle, dark gaps, nail heads
    p.fill(A_BOARDS, '#6a4a2e')
    R = p.reg(A_BOARDS)
    for b in range(4):
        x0 = b * 16
        tone = [1.0, 0.9, 1.08, 0.95][b]
        R[:, x0:x0 + 16] *= tone
        R[:, x0:x0 + 1] = p.hex('#24170e')
        for k in range(5):
            y = int(p.rng.random() * 64)
            R[y, x0 + 2:x0 + 14] *= 0.86  # grain lines
        R[(b * 23) % 64, x0 + 3] = p.hex('#2a2a26')
        R[(b * 23) % 64, x0 + 12] = p.hex('#2a2a26')
        R[(b * 37 + 30) % 64, x0:x0 + 16] = p.hex('#2a1a10')  # a butt joint
    p.mottle(A_BOARDS, 10, 0.1, steps=4)
    p.grain(A_BOARDS, 0.05, run=3)

    # kitchen lino: a worn cream and terracotta check, scuffed through to the backing
    p.fill(A_LINO, '#a49274')
    R = p.reg(A_LINO)
    for j in range(4):
        for i in range(4):
            if (i + j) % 2:
                R[j * 16:(j + 1) * 16, i * 16:(i + 1) * 16] = p.hex('#7c4a36')
    p.mottle(A_LINO, 14, 0.1, steps=4)
    p.stain(A_LINO, 36, 30, 16, 12, '#5a4836', 0.35, 0.8, 0.4)
    p.stain(A_LINO, 12, 50, 7, 5, '#3e3022', 0.4, 0.75, 0.4)
    p.grain(A_LINO, 0.05)

    # ceiling: artex in a nicotine cream, its swirls a low stipple of arcs. No blot in the tile
    # (it stamped a leak ring every 0.6 m, ART r5 #8): the house's one leak and the bulbs'
    # browning are decals on atlas B (B_LEAK, B_SCORCH), and the cells turn and flip (shell)
    p.fill(A_CEILING, '#a29a80')
    p.mottle(A_CEILING, 9, 0.05, steps=4)
    R = p.reg(A_CEILING)
    for k in range(14):
        cx, cy = p.rng.random() * 64, p.rng.random() * 64
        rad = 3 + p.rng.random() * 5
        a0 = p.rng.random() * 6.283
        for t in range(18):
            a = a0 + t * 0.16
            x, y = int(cx + math.cos(a) * rad) % 64, int(cy + math.sin(a) * rad) % 64
            R[y, x] *= 0.93 if t % 3 else 1.05
    p.grain(A_CEILING, 0.05)

    # splashback tiles: 4-inch cream with a brown rose tile now and then, grout gone grey
    p.fill(A_TILES, '#b4aa8c')
    R = p.reg(A_TILES)
    for j in range(0, 64, 11):
        R[j:j + 1] = p.hex('#6a6252')
    for i in range(0, 64, 11):
        R[:, i:i + 1] = p.hex('#6a6252')
    for (i, j) in ((1, 2), (4, 4), (3, 0)):
        x, y = i * 11 + 4, j * 11 + 4
        R[y:y + 3, x:x + 3] = p.hex('#7a4a3a')
        R[y + 1, x + 1] = p.hex('#b48a5a')
    p.mottle(A_TILES, 12, 0.06, steps=3)
    p.runs(A_TILES, 4, 60, 40, 5, (6, 18), '#8a7648', 0.35)

    # brick: London stock, dirty yellow-brown, sooty, one patch repointed
    p.fill(A_BRICK, '#6a5a44')
    R = p.reg(A_BRICK)
    for row in range(8):
        y = row * 8
        R[y:y + 1] = p.hex('#4a4438')
        off = 8 if row % 2 else 0
        for x in range(off, 64 + 16, 16):
            R[y:y + 8, x % 64:(x % 64) + 1] = p.hex('#4a4438')
        for x in range(0, 64, 16):
            t = 0.85 + 0.3 * p.rng.random()
            R[y + 1:y + 8, (x + off + 1) % 64:(x + off + 1) % 64 + 15] *= t
    p.mottle(A_BRICK, 10, 0.12, steps=4)
    p.runs(A_BRICK, 0, 64, 63, 4, (10, 30), '#2a2620', 0.4)
    p.grain(A_BRICK, 0.06)

    # yard paving: grey slabs, moss in the joints, a dark wet patch
    p.fill(A_PAVING, '#6c6c66')
    R = p.reg(A_PAVING)
    R[0:2] = p.hex('#3e4436')
    R[:, 0:2] = p.hex('#3e4436')
    R[31:33] = p.hex('#3e4436')
    R[:, 31:33] = p.hex('#3e4436')
    p.mottle(A_PAVING, 8, 0.1, steps=4)
    p.stain(A_PAVING, 40, 20, 14, 10, '#44463e', 0.45, 0.8, 0.4)
    p.grain(A_PAVING, 0.07)

    # fence boards: silvered softwood, green algae at the foot, a rusty nail line
    p.fill(A_FENCE, '#6e6a5e')
    R = p.reg(A_FENCE)
    for b in range(0, 64, 9):
        R[:, b:b + 1] = p.hex('#2e2c26')
        R[:, b + 1:b + 9] *= 0.9 + 0.2 * p.rng.random()
    R[0:6] = R[0:6] * 0.6 + p.hex('#3e4a30') * 0.4
    R[22, ::9] = p.hex('#5a3420')
    p.grain(A_FENCE, 0.08, run=4)

    # furniture wood: a dark varnished teak, rubbed lighter on the edges
    p.fill(A_WOOD, '#4a2e1c')
    p.mottle(A_WOOD, 6, 0.1, steps=3)
    p.grain(A_WOOD, 0.08, run=6)
    # kitchen cabinet: cream painted door, a frame, a chrome handle, finger grime
    p.fill(A_CABINET, '#a89a78')
    R = p.reg(A_CABINET)
    R[0:2] *= 0.7
    R[30:32] *= 0.75
    R[:, 0:2] *= 0.75
    R[:, 30:32] *= 0.7
    R[4:28, 4:5] *= 0.85
    R[4:28, 27:28] *= 1.08
    R[14:18, 25:27] = p.hex('#9c9c94')
    R[12:20, 21:27] *= 0.88
    p.mottle(A_CABINET, 8, 0.05, steps=3)
    # gloss woodwork: off-white gone yellow, chipped
    p.fill(A_GLOSS, '#b0a88a')
    p.mottle(A_GLOSS, 6, 0.06, steps=3)
    for _ in range(5):
        x, y = int(p.rng.random() * 30), int(p.rng.random() * 14)
        p.reg(A_GLOSS)[y, x:x + 2] = p.hex('#5a4a36')
    p.fill(A_PAINTK, '#9a9a78')
    p.mottle(A_PAINTK, 6, 0.08, steps=3)
    # sofa: brown corduroy, ribs, a worn arm, a faded cushion dent
    p.fill(A_SOFA, '#5a3e2a')
    p.stripes(A_SOFA, 3, 1, '#3e2a1c', 0.55)
    p.mottle(A_SOFA, 8, 0.12, steps=4)
    p.stain(A_SOFA, 20, 20, 7, 5, '#6e5440', 0.4, 0.9, 0.3)
    # curtains: heavy mustard with a brown geometric print; nets greyed
    p.fill(A_CURTAIN, '#8a6a2e')
    R = p.reg(A_CURTAIN)
    for j in range(0, 32, 8):
        for i in range(0, 32, 8):
            R[j + 2:j + 6, i + 3:i + 5] = p.hex('#5a3e1e')
            R[j + 3:j + 5, i + 2:i + 6] = p.hex('#5a3e1e')
    p.stripes(A_CURTAIN, 4, 1, '#6a5020', 0.35)
    p.mottle(A_CURTAIN, 8, 0.08, steps=3)
    p.fill(A_NET, '#b8b4a4')
    R = p.reg(A_NET)
    R[::2, ::2] *= 0.86
    R[0:5] *= 0.82
    p.mottle(A_NET, 6, 0.06)

    # rug: a worn red-and-blue Persian-ish rug, the middle walked grey
    p.fill(A_RUG, '#6a2a22')
    R = p.reg(A_RUG)
    R[3:61, 3:61] = p.hex('#3a3e5a')
    R[7:57, 7:57] = p.hex('#7a3226')
    for k in range(4):
        R[14 + k * 9:18 + k * 9, 14:50] = p.hex('#9a7a4a') * 0.8 + R[14 + k * 9:18 + k * 9, 14:50] * 0.2
    R[24:40, 28:36] = p.hex('#2e3450')
    p.stripes(A_RUG, 4, 1, '#c2b090', 0.25)
    p.mottle(A_RUG, 10, 0.14, steps=4)
    p.stain(A_RUG, 32, 32, 20, 16, '#6a5a4c', 0.3, 0.95, 0.3)
    p.grain(A_RUG, 0.1, run=2)
    # panel door: four panels in cream gloss, fingerprints by the handle side
    p.fill(A_DOOR, '#aaa086')
    R = p.reg(A_DOOR)
    for (y0, y1) in ((4, 26), (32, 60)):
        R[y0:y1, 4:14] *= 0.86
        R[y0:y1, 18:28] *= 0.86
        R[y0:y0 + 1, 4:14] *= 0.8
        R[y0:y0 + 1, 18:28] *= 0.8
    R[26:34, 1:4] *= 0.8
    p.mottle(A_DOOR, 6, 0.05, steps=3)

    # the city over the fence: lit and dark windows on grey concrete, rain streaks
    p.fill(A_CITY, '#5a5e60')
    R = p.reg(A_CITY)
    for j in range(2, 64, 6):
        for i in range(2, 64, 5):
            lit = p.rng.random()
            c = '#2c3034' if lit < 0.7 else ('#8a8468' if lit < 0.93 else '#a08a5a')
            R[j:j + 3, i:i + 3] = p.hex(c)
    p.runs(A_CITY, 0, 64, 63, 9, (20, 50), '#3a3e40', 0.4)
    p.mottle(A_CITY, 12, 0.08, steps=3)
    # overcast sky through the glass (emissive): flat pale grey, a lighter band low
    p.fill(A_SKY, '#b4bcbe')
    R = p.reg(A_SKY)
    for j in range(32):
        R[j] *= 0.84 + 0.16 * (j / 31)
    p.mottle(A_SKY, 12, 0.04, steps=3)

    p.fill(A_ENAMEL, '#c2bca6')
    p.mottle(A_ENAMEL, 4, 0.05, steps=3)
    # old enamel: grime gathered toward the edges, a chip gone to rust, a run of something dried
    R = p.reg(A_ENAMEL)
    R[0:2] *= 0.82
    R[:, 0] *= 0.88
    R[:, 15] *= 0.88
    R[11:13, 4:6] = p.hex('#5a3a22')
    R[12, 6] = p.hex('#8a6a4a')
    p.runs(A_ENAMEL, 9, 12, 30, 1, (8, 12), '#a49c84', 0.4)
    p.grain(A_ENAMEL, 0.03)
    p.fill(A_STEEL, '#7a7c78')
    p.mottle(A_STEEL, 4, 0.1, steps=3)
    p.fill(A_DARK, '#1e1c1a')
    p.fill(A_HOB, '#2a2826')
    R = p.reg(A_HOB)
    R[3:13, 3:13] = p.hex('#141210')
    R[6:10, 6:10] = p.hex('#3a3632')
    p.fill(A_CHROME, '#a4a8a6')
    p.mottle(A_CHROME, 3, 0.15, steps=3)
    # enamel pot: chipped teal with a black rim
    p.fill(A_POT, '#3e6a66')
    R = p.reg(A_POT)
    R[14:16] = p.hex('#1a1c1c')
    R[4:6, 3:5] = p.hex('#1a1c1c')
    R[9, 11:13] = p.hex('#1a1c1c')
    p.fill(A_GALV, '#7a7c76')
    p.mottle(A_GALV, 6, 0.12, steps=3)
    p.stripes(A_GALV, 8, 1, '#5a5c58', 0.5, axis=1)
    # washing: a kid's yellow t-shirt, a blue jumper, grey socks, a striped towel
    p.fill(A_WASHING, '#8a8a84')
    rect(p, A_WASHING, 0, 0, 16, 32, '#b09a3a')
    rect(p, A_WASHING, 16, 0, 32, 32, '#3e4e6a')
    rect(p, A_WASHING, 32, 0, 40, 32, '#6e6a64')
    for j in range(0, 32, 6):
        rect(p, A_WASHING, 40, j, 64, j + 3, '#8a3e2e')
    p.mottle(A_WASHING, 6, 0.08, steps=3)

    # coats: a camel wool coat, a dark green anorak
    p.fill(A_COAT1, '#7a6244')
    p.mottle(A_COAT1, 4, 0.1, steps=3)
    p.stripes(A_COAT1, 16, 1, '#5a4630', 0.5, axis=0, offset=8)
    p.fill(A_COAT2, '#34402e')
    p.mottle(A_COAT2, 4, 0.12, steps=3)
    p.stripes(A_COAT2, 8, 1, '#262e22', 0.5, axis=1)
    # suit housing (adult, off, hung up): grey ABS, a Halcyon sticker, scuffs
    p.fill(A_HOUSING, '#4e5254')
    R = p.reg(A_HOUSING)
    R[1:31, 1:2] *= 0.7
    R[1:31, 30:31] *= 1.15
    p.mottle(A_HOUSING, 4, 0.08, steps=3)
    rect(p, A_HOUSING, 4, 24, 14, 29, '#3e7a76')
    text(p, A_HOUSING, 5, 24, 'H', '#d8d8c8')
    p.fill(A_SCREENOFF, '#16191a')
    R = p.reg(A_SCREENOFF)
    R[11:13, 2:6] = p.hex('#3a4044')  # a dead glass's dull reflection
    p.fill(A_WEBBING, '#2e2c26')
    p.stripes(A_WEBBING, 2, 1, '#3a3830', 0.6, axis=1)
    p.fill(A_RUBBER, '#2a2a26')
    rect(p, A_RUBBER, 0, 0, 16, 16, '#3a4a2e')  # green wellies
    rect(p, A_RUBBER, 16, 0, 32, 16, '#7a2e26')  # June's red wellies
    p.mottle(A_RUBBER, 3, 0.1, steps=3)
    # fabric lampshade: a warm parchment with a fringe band, scorched brown at the top
    p.fill(A_SHADE, '#b49a6a')
    R = p.reg(A_SHADE)
    R[0:4] = p.hex('#7a5a36')
    R[28:32] *= 0.7
    p.stripes(A_SHADE, 3, 1, '#a08a5c', 0.5)
    p.fill(A_BULB, '#fff0d8')
    p.fill(A_FLEX, '#5a3e2a')
    p.fill(A_TVCASE, '#4a3624')
    p.grain(A_TVCASE, 0.1, run=4)
    # the TV's face: a wood-effect surround, the speaker grille right, dials
    p.fill(A_TVFACE, '#3a2a1c')
    R = p.reg(A_TVFACE)
    R[2:30, 2:22] = p.hex('#141414')
    for j in range(4, 28, 2):
        R[j, 24:30] = p.hex('#2a2018')
    R[24:27, 25:28] = p.hex('#8a8a80')
    R[18:21, 25:28] = p.hex('#8a8a80')
    # the broadcast (emissive): the Halcyon ident. Teal field, a pale sun-disc logo with
    # rays, the wordmark under it, a channel bug: the brand's colour glowing in the house
    p.fill(A_TVSCREEN, '#2e6e6a')
    R = p.reg(A_TVSCREEN)
    for j in range(32):
        R[j] *= 0.8 + 0.25 * (j / 31)
    yy, xx = np.mgrid[0:32, 0:32]
    d = np.sqrt((xx - 16) ** 2 + (yy - 19) ** 2)
    R[(d < 6)] = p.hex('#d8e6d4')
    R[(d >= 6) & (d < 7)] = p.hex('#8ab6ac')
    for a in range(8):
        ang = a * math.pi / 4
        for rr in range(8, 11):
            x, y = int(round(16 + math.cos(ang) * rr)), int(round(19 + math.sin(ang) * rr))
            if 0 <= x < 32 and 0 <= y < 32:
                R[y, x] = p.hex('#c0d8cc')
    text(p, A_TVSCREEN, 4, 23, 'HALCYON', '#e0ece0')
    rect(p, A_TVSCREEN, 26, 1, 30, 4, '#e0ece0', 0.7)
    p.fill(A_MOSS, '#3a4a2a')
    p.mottle(A_MOSS, 3, 0.2, steps=3)

    p.posterize(32)
    return p.save(path, 'T_PeterHome_D')


# Fridge magnets: twelve 16 x 16 designs in B_MAGNETS, as a family collects them (fruit, a
# letter for each kid, a seaside souvenir, a Halcyon giveaway). Magnet k reads the tile at
# column k % 4, UV row k // 4; UV rows count up from the region's bottom while rect()/px() count
# down from its top, so tile (col, row) is painted at top-y (2 - row) * 16 (the r3 magnets read
# the region's unpainted bottom row: blank grey squares, ART r4 #6).
MAGNET_ART = [
    # (base, [(x0, y0, x1, y1, colour), ...] in the tile, top-left origin)
    ('#b8a890', [(3, 4, 13, 14, '#b02a22'), (4, 3, 12, 15, '#b02a22'), (7, 1, 9, 4, '#4a3a22'), (9, 2, 12, 4, '#3a7a2a'), (5, 6, 7, 8, '#e07a6a')]),   # an apple
    ('#b8a890', [(2, 6, 14, 10, '#e0c03a'), (3, 5, 12, 6, '#e0c03a'), (4, 10, 13, 11, '#c09a2a'), (13, 5, 15, 7, '#5a4a22')]),                    # a banana
    ('#3a8a3a', [(4, 4, 7, 7, '#f0f0e0'), (9, 4, 12, 7, '#f0f0e0'), (5, 5, 6, 6, '#1a1a1a'), (10, 5, 11, 6, '#1a1a1a'), (5, 10, 11, 11, '#1a3a1a')]),  # a frog's face
    ('#2a5aa0', [(3, 3, 5, 13, '#f0e8d0'), (11, 3, 13, 13, '#f0e8d0'), (5, 4, 7, 7, '#f0e8d0'), (9, 4, 11, 7, '#f0e8d0'), (7, 6, 9, 9, '#f0e8d0')]),  # M for Milo
    ('#d07a2a', [(8, 3, 11, 11, '#f0e8d0'), (4, 10, 11, 13, '#f0e8d0'), (4, 8, 6, 11, '#f0e8d0'), (6, 3, 13, 5, '#f0e8d0')]),                    # J for June
    ('#b8a890', [(6, 1, 10, 5, '#8a3aa0'), (6, 9, 10, 13, '#8a3aa0'), (2, 5, 6, 9, '#8a3aa0'), (10, 5, 14, 9, '#8a3aa0'), (6, 5, 10, 9, '#e0c03a'), (7, 13, 9, 16, '#3a7a2a')]),  # a flower
    ('#5a8ab0', [(0, 9, 16, 16, '#d8c49a'), (0, 7, 16, 9, '#2a5a80'), (11, 2, 14, 5, '#f0d040'), (2, 11, 9, 13, '#c03a2a'), (1, 1, 10, 3, '#f0e8d0')]),  # a seaside souvenir: sun, sea, sand
    ('#2e6e6a', [(4, 4, 12, 12, '#d8e6d4'), (5, 5, 11, 11, '#2e6e6a'), (7, 7, 9, 9, '#d8e6d4'), (2, 13, 14, 15, '#d8e6d4')]),                  # a Halcyon giveaway: the sun-disc
    ('#e0c03a', [(4, 5, 6, 7, '#2a2a1a'), (10, 5, 12, 7, '#2a2a1a'), (4, 10, 12, 11, '#2a2a1a'), (3, 9, 4, 10, '#2a2a1a'), (12, 9, 13, 10, '#2a2a1a')]),  # a smiley
    ('#b8a890', [(4, 5, 12, 12, '#c0302a'), (5, 12, 11, 14, '#c0302a'), (5, 3, 11, 5, '#3a7a2a'), (6, 7, 7, 8, '#f0e070'), (9, 9, 10, 10, '#f0e070')]),  # a strawberry
    ('#b8a890', [(3, 2, 13, 4, '#c08a3a'), (4, 4, 12, 7, '#e0b04a'), (5, 7, 11, 10, '#e0b04a'), (7, 10, 9, 14, '#e0b04a'), (6, 5, 8, 7, '#b02a22'), (9, 8, 10, 9, '#b02a22')]),  # a pizza slice
    ('#b8a890', [(3, 4, 7, 8, '#c02a3a'), (9, 4, 13, 8, '#c02a3a'), (4, 7, 12, 10, '#c02a3a'), (6, 10, 10, 12, '#c02a3a'), (7, 12, 9, 13, '#c02a3a'), (4, 5, 5, 6, '#f08a8a')]),  # a heart
]


def paint_magnets(p):
    r = B_MAGNETS
    p.fill(r, '#5a5652')
    for k, (base, marks) in enumerate(MAGNET_ART):
        ox, oy = (k % 4) * 16, (2 - k // 4) * 16
        rect(p, r, ox, oy, ox + 16, oy + 16, base)
        for (x0, y0, x1, y1, c) in marks:
            rect(p, r, ox + x0, oy + y0, ox + x1, oy + y1, c)
        # worn plastic: a dull rim, a highlight on the top-left
        rect(p, r, ox, oy + 15, ox + 16, oy + 16, '#000000', 0.25)
        rect(p, r, ox + 15, oy, ox + 16, oy + 16, '#000000', 0.2)
        rect(p, r, ox + 1, oy + 1, ox + 4, oy + 2, '#ffffff', 0.3)


def paint_ceiling_decals(p):
    """
    The ceiling's history: the one leak under the bathroom (tide rings gone brown, a darker
    heart where it still weeps) and the brown bloom a hot bulb leaves round its rose. Both on
    the ceiling's own cream and stipple, fading to it at the edges, so the quad never shows.
    """
    for r, kind in ((B_LEAK, 'leak'), (B_SCORCH, 'scorch')):
        p.fill(r, '#a29a80')
        p.mottle(r, 9, 0.05, steps=4)
        R = p.reg(r)
        h, w = R.shape[:2]
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        d = np.sqrt(((xx - w / 2 + 0.5) / (w / 2)) ** 2 + ((yy - h / 2 + 0.5) / (h / 2)) ** 2)
        if kind == 'leak':
            p.stain(r, 15, 17, 10, 8, '#8a7650', 0.32, 0.8, 0.4, rings=2)
            p.stain(r, 17, 15, 5, 4, '#6e5634', 0.38, 0.75, 0.45)
            p.stain(r, 22, 9, 3, 2, '#7a6440', 0.25, 0.7, 0.4)
        else:
            k = np.clip(1.0 - d, 0, 1) ** 1.6
            R[:] = R * (1 - 0.32 * k[..., None]) + p.hex('#6a5434') * (0.32 * k[..., None])
        # back to the plain ceiling at the rim (the quad's edge never reads)
        edge = np.clip((d - 0.78) / 0.22, 0, 1)[..., None]
        R[:] = R * (1 - edge) + p.hex('#a29a80') * edge
        p.grain(r, 0.04)


def paint_b(path):
    p = pk.Paint(N, seed=77, base=(0.6, 0.6, 0.6))

    # the fridge's upper door: cream enamel gone yellow round the handle, grime in the
    # rim, rust freckles at the hinge, the ghost squares of things taped up and taken down
    p.fill(B_FRIDGE, '#bab29a')
    p.mottle(B_FRIDGE, 14, 0.05, steps=3)
    R = p.reg(B_FRIDGE)
    R[:, 0:3] *= 0.8
    R[:, 93:96] *= 0.78
    R[0:3] *= 0.75
    R[125:128] *= 0.8
    for (x, y, w, h) in ((60, 20, 18, 14), (8, 96, 14, 10)):
        R[y:y + h, x:x + w] *= 1.06
        R[y:y + 1, x:x + w] *= 0.9
    R[40:80, 84:90] *= 0.86  # fingers by the handle
    for _ in range(9):
        x, y = 88 + int(p.rng.random() * 6), 100 + int(p.rng.random() * 25)
        R[y, x] = p.hex('#6a4a2a')
    # what is left of things taped up and torn down: yellowed tape, a corner of paper still under it
    for (x, y, w, h) in ((58, 18, 8, 3), (76, 31, 3, 7), (6, 94, 9, 3), (20, 104, 3, 8), (70, 112, 8, 3)):
        rect(p, B_FRIDGE, x, y, x + w, y + h, '#c8b878', 0.8)
        rect(p, B_FRIDGE, x, y, x + w, y + 1, '#a89858', 0.6)
    rect(p, B_FRIDGE, 7, 97, 12, 100, '#d4d0c2', 0.9)   # a scrap of paper caught under the tape
    # June's star stickers (the gold star of her game), one half peeled; Milo's green dinosaur
    for (sx, sy, peel) in ((12, 40, False), (80, 74, False), (16, 120, True)):
        for dy in range(5):
            for dx in range(5):
                if abs(dx - 2) + abs(dy - 2) <= (2 if dy >= 2 else 1) and not (peel and dx > 2):
                    px(p, B_FRIDGE, sx + dx, sy + dy, '#e0b030' if (dx + dy) % 3 else '#f4d060')
        if peel:
            px(p, B_FRIDGE, sx + 3, sy + 2, '#a8a08a')
    for (dx, dy) in ((0, 2), (1, 1), (2, 1), (3, 1), (4, 2), (4, 3), (1, 3), (3, 3), (5, 0), (6, 0)):
        px(p, B_FRIDGE, 84 + dx, 52 + dy, '#3a7a3a')
    # thumb-greasy grime round the handle, a drip down from the top seal
    p.stain(B_FRIDGE, 88, 60, 5, 18, '#968c70', 0.35, 0.92, 0.4)
    p.runs(B_FRIDGE, 30, 60, 126, 2, (6, 14), '#9e9478', 0.35)
    p.grain(B_FRIDGE, 0.03)
    p.fill(B_FRIDGE_LOW, '#b6ae96')
    p.mottle(B_FRIDGE_LOW, 8, 0.05, steps=3)
    p.reg(B_FRIDGE_LOW)[0:4] *= 0.7
    # the lower door at a five-year-old's height: wax crayon loops, a scuff of shoe at the foot
    r = B_FRIDGE_LOW
    for i in range(18):
        t = i / 17
        x = int(6 + 18 * t + 3 * math.sin(t * 9))
        y = int(14 + 6 * math.sin(t * 6.5))
        px(p, r, x, y, '#b0402e', 0.8)
        px(p, r, x + 1, y, '#b0402e', 0.5)
    for i in range(10):
        t = i / 9
        px(p, r, int(10 + 10 * t), int(22 + 3 * math.cos(t * 7)), '#3a5a9a', 0.75)
    p.stain(r, 16, 4, 9, 2, '#7a7262', 0.4, 0.85, 0.5)
    p.grain(r, 0.03)

    # the fridge's sides (48 x 48, u along the height): the same cream gone yellow, darker toward
    # the floor, a scuff band where feet and the mop hit it, a drip from the worktop, grime in the seams
    r = B_FRIDGE_SIDE
    p.fill(r, '#b4ac94')
    p.mottle(r, 10, 0.05, steps=3)
    R = p.reg(r)
    for i in range(48):
        R[:, i] *= 0.8 + 0.2 * min(1.0, i / 20)     # u is the height: darker at the floor
    R[:, 0:3] *= 0.82                               # the kick scuffs
    R[0:2] *= 0.8                                   # the seams front and back
    R[46:48] *= 0.8
    for _ in range(14):
        x, y = int(p.rng.random() * 8), int(p.rng.random() * 48)
        R[y, x] = R[y, x] * 0.6
    p.stain(r, 30, 20, 4, 3, '#8e8468', 0.3, 0.85, 0.4)
    for k in range(2):                               # drips from the worktop's edge, run sideways (u = height)
        y0 = 12 + 18 * k
        for i in range(10 + 5 * k):
            R[y0 + (i // 6), 47 - i] = R[y0 + (i // 6), 47 - i] * 0.6 + p.hex('#968c72') * 0.4
    p.grain(r, 0.03)
    # its top (32 x 32): a film of dust and kitchen grease, the ring a mug left, a strip of tape
    # that once held a takeaway menu, two crumbs and a rust freckle at the corner
    r = B_FRIDGE_TOP
    p.fill(r, '#aca48a')
    p.mottle(r, 8, 0.07, steps=3)
    R = p.reg(r)
    R[0:2] *= 0.82
    R[30:32] *= 0.82
    R[:, 0:2] *= 0.82
    R[:, 30:32] *= 0.82
    yy, xx = np.mgrid[0:32, 0:32]
    dd = np.sqrt((xx - 20.5) ** 2 + (yy - 12.5) ** 2)
    R[(dd > 2.0) & (dd < 3.0)] *= 0.74                # the mug ring (a 9 cm mug)
    R[(dd <= 2.0)] *= 0.95
    rect(p, r, 4, 6, 16, 9, '#c4b06e', 0.75)           # tape, yellowed
    rect(p, r, 4, 6, 16, 7, '#a08c50', 0.5)
    for (x, y) in ((24, 24), (9, 20)):
        px(p, r, x, y, '#6a4a2a')
    rect(p, r, 28, 27, 31, 30, '#7a4a2a', 0.6)
    p.grain(r, 0.04)

    # PETER'S BADGE (64 x 40): Halcyon teal band with the sun-disc and the wordmark, his
    # photo, DEPOT 9 in big type, his name, the shift, an ID number and a barcode; worn
    # at the clip hole, a thumb smudge, the laminate's corner peeling
    r = B_BADGE
    p.fill(r, '#d8d4c4')
    rect(p, r, 0, 0, 64, 11, '#2e6e6a')
    rect(p, r, 2, 2, 9, 9, '#d8e6d4')       # the disc
    rect(p, r, 3, 3, 8, 8, '#2e6e6a', 0.35)
    px(p, r, 5, 5, '#d8e6d4')
    text(p, r, 11, 3, 'HALCYON', '#e8f0e4')
    rect(p, r, 41, 2, 63, 9, '#245652')      # the STAFF tab: five 3-wide letters (19 px) inside the card
    text(p, r, 43, 3, 'STAFF', '#c8dcd4')
    # photo: Peter, a dark-haired man's head and shoulders on pale blue
    rect(p, r, 2, 13, 17, 33, '#8a9eaa')
    rect(p, r, 6, 15, 13, 23, '#8a6a52')     # face
    rect(p, r, 6, 15, 13, 17, '#2a2420')     # hair
    px(p, r, 8, 19, '#2a2420')
    px(p, r, 11, 19, '#2a2420')
    rect(p, r, 8, 21, 11, 22, '#5a4234')
    rect(p, r, 4, 24, 15, 33, '#4a5040')     # jacket
    rect(p, r, 9, 24, 10, 30, '#c8c0a8')     # collar
    text(p, r, 20, 13, 'DEPOT 9', '#1a1a1a', font=F5)
    text(p, r, 20, 22, 'PETER', '#2a2a2a')
    text(p, r, 20, 28, 'NIGHTS', '#7a2e26')
    text(p, r, 46, 28, 'D9', '#2a2a2a')
    for i in range(20, 62):  # barcode
        if (i * 7 + (i // 3)) % 3:
            rect(p, r, i, 34, i + 1, 39, '#1a1a1a')
    text(p, r, 2, 34, '0417', '#3a3a3a')
    p.stain(r, 36, 5, 6, 3, '#a49e8c', 0.3, 0.9, 0.3)  # a thumb on the laminate
    rect(p, r, 60, 36, 64, 40, '#ece8dc', 0.8)        # peeling corner catching light
    # years in a pocket (ART r7 #3: it read as a clean UI card): the photo faded toward the
    # laminate's yellow, the print gone warm and a little grey all over, the corners rubbed dark,
    # scratches through the laminate, a second thumb print, the barcode worn where it is swiped
    rect(p, r, 2, 13, 17, 33, '#c8bc98', 0.3)
    R = p.reg(r)
    g = R.mean(axis=2, keepdims=True)
    R[:] = R * 0.82 + (g * 0.6 + p.hex('#8a7a58') * 0.45) * 0.18
    for (x, y) in ((0, 0), (63, 0), (0, 39), (63, 39)):
        px(p, r, x, y, '#5a5244', 0.85)
    for x in range(1, 63, 3):
        px(p, r, x, 39, '#6a6252', 0.35)
        px(p, r, x + 1, 0, '#1e3e3c', 0.35)
    for (x0, y0, ln, dx) in ((6, 30, 22, 1), (24, 12, 16, 1), (41, 20, 14, -1), (15, 36, 9, 1), (48, 31, 12, 1)):
        for i in range(ln):
            if (i * 5 + x0) % 7 != 0:
                px(p, r, x0 + i, y0 - (i // 3) * dx, '#f0ecdc', 0.3)
    p.stain(r, 50, 30, 5, 4, '#9a9280', 0.22, 0.92, 0.35)
    for x in (27, 28, 41, 52, 53):
        rect(p, r, x, 35, x + 1, 38, '#d8d4c4', 0.55)
    # the laminate's sheen: one soft diagonal of the kitchen's light across it
    for i in range(64):
        for d in range(4):
            px(p, r, i, int(i * 0.55) - 8 + d, '#fff4dc', 0.09 if d in (0, 3) else 0.14)

    # the work rota (64 x 96), photocopied grey, Peter's row highlighted in orange pen
    r = B_ROTA
    p.fill(r, '#c4c2b6')
    p.mottle(r, 10, 0.05, steps=3)
    text(p, r, 2, 2, 'HALCYON DIST.', '#2a2a2a')
    text(p, r, 2, 9, 'DEPOT 9 ROTA', '#1a1a1a')
    rect(p, r, 2, 15, 62, 16, '#4a4a44')
    days = 'MTWTFSS'
    for i, d in enumerate(days):
        text(p, r, 26 + i * 5, 18, d, '#2a2a2a')
    names = ['ABEL', 'PETER', 'KOVAC', 'OSEI', 'MARR', 'LYND', 'TULLY', 'BRAE']
    for j, nm in enumerate(names):
        y = 26 + j * 8
        if nm == 'PETER':
            rect(p, r, 1, y - 1, 63, y + 6, '#d89a4a', 0.55)
        text(p, r, 2, y, nm, '#2a2a2a')
        for i in range(7):
            code = 'N' if (nm == 'PETER' and i not in (5, 6)) else ('D' if (j + i) % 3 else '-')
            text(p, r, 26 + i * 5, y, code, '#1a1a1a' if code != '-' else '#7a7a74')
        rect(p, r, 2, y + 6, 62, y + 7, '#9a9a90')
    # a biro note at the bottom: a heart and "LOVE U" in a kid's hand (over the photocopy)
    crayon(p, r, [(6, 90), (4, 88), (6, 86), (8, 88), (6, 90)], '#2a3a8a', 0.9, 0)
    text(p, r, 12, 87, 'LOVE U DAD', '#2a3a8a')
    p.runs(r, 0, 64, 95, 2, (3, 8), '#8a8a80', 0.25)

    # June's drawing of the family: five figures, the kids with boxes of scribbled
    # static on their chests, a yellow sun, a star stuck in the corner
    r = B_DRAW_FAMILY
    p.fill(r, '#d4d0c4')
    crayon(p, r, [(0, 40), (64, 40)], '#4a7a3a', 0.8)
    for i, (x, hgt, col) in enumerate(((8, 26, '#2a3a6a'), (19, 24, '#8a2a4a'), (31, 18, '#3a6a3a'), (41, 14, '#a03a2a'), (52, 22, '#2a2a2a'))):
        top = 40 - hgt
        crayon(p, r, [(x, top), (x + 2, top - 1), (x + 4, top), (x + 4, top + 3), (x, top + 3), (x, top)], col, 0.9, 0)
        crayon(p, r, [(x + 2, top + 4), (x + 2, 34)], col)
        crayon(p, r, [(x + 2, 34), (x, 40)], col)
        crayon(p, r, [(x + 2, 34), (x + 4, 40)], col)
        crayon(p, r, [(x - 2, top + 7), (x + 6, top + 7)], col)
        if i in (2, 3):  # the kids: boxes on their chests, scribbled grey
            scribble_fill(p, r, x, top + 6, x + 5, top + 11, '#6a6a6a', 0.8)
    crayon(p, r, [(56, 2), (60, 6), (56, 10), (52, 6), (56, 2)], '#d8b02a', 0.9, 0)
    scribble_fill(p, r, 53, 3, 60, 10, '#e0c03a', 0.8)
    text(p, r, 3, 3, 'JUNE', '#8a2a4a')

    # June's other drawing: the house, the family small at the door, and at the edge a
    # very tall thin figure, no box on its chest, long arm raised: waving
    r = B_DRAW_TALL
    p.fill(r, '#d0ccbe')
    crayon(p, r, [(0, 42), (64, 42)], '#4a7a3a', 0.8)
    crayon(p, r, [(8, 42), (8, 24), (20, 14), (32, 24), (32, 42)], '#7a3a2a', 0.9)
    scribble_fill(p, r, 9, 25, 32, 42, '#b06a4a', 0.5)
    rect(p, r, 17, 32, 22, 42, '#3a2a1a', 0.8)
    for x in (12, 16, 24, 27):
        crayon(p, r, [(x, 36), (x, 41)], '#2a2a2a')
        crayon(p, r, [(x - 1, 34), (x + 1, 34)], '#2a2a2a')
    # the tall man: grey-black, twice the house's height, thin, one arm up
    tm = '#1a1a1e'
    crayon(p, r, [(51, 4), (53, 3), (55, 4), (55, 7), (51, 7), (51, 4)], tm, 0.95, 0)
    crayon(p, r, [(53, 8), (53, 30)], tm, 0.95, 0)
    crayon(p, r, [(53, 30), (50, 42)], tm, 0.95, 0)
    crayon(p, r, [(53, 30), (56, 42)], tm, 0.95, 0)
    crayon(p, r, [(53, 11), (60, 3), (62, 1)], tm, 0.95, 0)   # the waving arm
    crayon(p, r, [(61, 0), (63, 2)], tm, 0.95, 0)
    crayon(p, r, [(53, 11), (47, 22)], tm, 0.95, 0)
    crayon(p, r, [(55, 2), (58, 1)], '#d8d4c4', 1.0, 0)
    px(p, r, 52, 5, '#d0ccbe')
    px(p, r, 54, 5, '#d0ccbe')
    crayon(p, r, [(36, 6), (40, 2), (44, 6)], '#d8b02a', 0.8)

    # Milo's drawing: UNITY NIGHT, a kid with glowing straps (yellow zigzags), stars
    r = B_DRAW_ROCKET
    p.fill(r, '#cfd0c6')
    scribble_fill(p, r, 0, 0, 64, 48, '#2a2e5a', 0.6)
    text(p, r, 4, 3, 'UNITY NITE', '#e0c03a')
    x, top = 30, 14
    crayon(p, r, [(x, top), (x + 5, top), (x + 5, top + 5), (x, top + 5), (x, top)], '#c08a6a', 0.9, 0)
    rect(p, r, x - 1, top + 6, x + 6, top + 16, '#6a6a6a', 0.8)
    crayon(p, r, [(x - 2, top + 6), (x + 2, top + 11), (x + 7, top + 6)], '#f0e040', 1.0, 0)
    crayon(p, r, [(x - 2, top + 16), (x + 2, top + 11), (x + 7, top + 16)], '#f0e040', 1.0, 0)
    crayon(p, r, [(x + 1, top + 17), (x, top + 26)], '#3a3a3a')
    crayon(p, r, [(x + 4, top + 17), (x + 5, top + 26)], '#3a3a3a')
    for (sx, sy) in ((8, 16), (52, 12), (14, 36), (54, 34), (46, 24)):
        crayon(p, r, [(sx - 1, sy), (sx + 1, sy)], '#f0e040', 1.0, 0)
        crayon(p, r, [(sx, sy - 1), (sx, sy + 1)], '#f0e040', 1.0, 0)
    text(p, r, 4, 40, 'MILO 8', '#e0e0e0')

    # a house and a sun (older, faded, curling): Milo's from years back
    r = B_DRAW_HOUSE
    p.fill(r, '#cac2a6')
    crayon(p, r, [(10, 40), (10, 22), (30, 10), (50, 22), (50, 40)], '#8a5a3a', 0.6)
    crayon(p, r, [(4, 8), (8, 4), (12, 8), (8, 12), (4, 8)], '#c0a040', 0.6, 0)
    rect(p, r, 26, 30, 33, 40, '#5a4a3a', 0.5)
    p.stain(r, 50, 40, 10, 6, '#a89a7a', 0.3, 0.8, 0.4)

    # the Unity Night flyer: Halcyon teal, "FREE LIGHT-UP STRAPS FOR EVERY CHILD"
    r = B_FLYER
    p.fill(r, '#d6d8d0')
    rect(p, r, 0, 0, 64, 14, '#2e6e6a')
    text(p, r, 3, 2, 'HALCYON', '#e8f0e4')
    text(p, r, 3, 8, 'PRESENTS', '#b8d4cc')
    text(p, r, 3, 17, 'UNITY NIGHT', '#1a2a2a', font=F5)
    text(p, r, 3, 27, 'FREE LIGHT-UP', '#2a2a2a')
    text(p, r, 3, 33, 'STRAPS FOR', '#2a2a2a')
    text(p, r, 3, 39, 'EVERY CHILD!', '#7a2e26')
    # a kid in a glowing suit, smiling face drawn on the photo by somebody's biro
    rect(p, r, 48, 45, 62, 62, '#8a9a98')
    rect(p, r, 52, 46, 58, 50, '#b08a6a')
    rect(p, r, 50, 51, 60, 61, '#3a3e40')
    rect(p, r, 52, 52, 58, 57, '#c8d4d4')
    crayon(p, r, [(50, 51), (55, 56), (60, 51)], '#f0e040', 1.0, 0)
    text(p, r, 3, 50, 'STAY BRIGHT', '#2e6e6a')
    rect(p, r, 3, 57, 36, 58, '#2e6e6a')

    # family photo (polaroid): five people in front of a grey sea, a white border
    r = B_PHOTO
    p.fill(r, '#dad6ca')
    rect(p, r, 2, 2, 30, 24, '#7a8a90')
    rect(p, r, 2, 15, 30, 24, '#8a8070')
    for i, (x, c) in enumerate(((5, '#3a3a40'), (10, '#7a3a3a'), (15, '#3a5a3a'), (19, '#a04a2a'), (24, '#2a2a2a'))):
        hgt = [9, 8, 6, 5, 9][i]
        rect(p, r, x, 20 - hgt, x + 3, 20, c)
        rect(p, r, x, 20 - hgt - 2, x + 3, 20 - hgt, '#a07a5a')

    # the gold star sticker (also June's): shiny, a highlight, the edge lifting
    r = B_STAR
    p.fill(r, '#c8941e')
    yy, xx = np.mgrid[0:32, 0:32]
    R = p.reg(r)
    R[(xx + yy < 22)] = p.hex('#f0c43a')
    R[(abs(xx - 10) < 3) & (abs(yy - 20) < 3)] = p.hex('#fff0a0')

    # plates: off-white with a blue rim band; the jug: orange squash in pressed glass
    r = B_PLATE
    p.fill(r, '#c8c4b4')
    R = p.reg(r)
    d = np.sqrt((xx - 15.5) ** 2 + (yy - 15.5) ** 2)
    R[(d > 12) & (d < 14)] = p.hex('#3a5a8a')
    R[(d > 7) & (d < 8)] = p.hex('#a8a494')
    r = B_JUG
    # the squash jug (ART r10 #5: it read as a flat orange tube): orange squash deepening to
    # the base, pressed vertical ribs, the bright meniscus, the empty glass above it tinted
    # grey-green with a sticky tide line, two highlight streaks and a dark foot
    R = p.reg(r)
    for y in range(32):
        k = y / 21.0
        R[y] = p.hex('#7a3a10') * (1 - min(k, 1)) + p.hex('#d48a34') * min(k, 1)
    R[22:32] = p.hex('#6c7a76')
    for x in range(0, 32, 4):
        R[:, x] *= 0.93
        R[:, x + 1] *= 0.97
    R[21:23] = p.hex('#f2b866')
    R[23] = p.hex('#a07038')
    R[:, 4:6] = R[:, 4:6] * 0.45 + p.hex('#ffe6b0') * 0.55
    R[:, 19] = R[:, 19] * 0.7 + p.hex('#f0d8a8') * 0.3
    R[22:32, 4:6] = R[22:32, 4:6] * 0.4 + p.hex('#e8f0ec') * 0.6
    R[31] = p.hex('#3c4644')
    R[0:2] = R[0:2] * 0.55
    rng = np.random.default_rng(1404)
    R[:] *= (1.0 + rng.uniform(-0.06, 0.06, R.shape[:2]))[..., None]

    # toys: alphabet blocks, a red truck, a rag doll, crayons, magnets
    r = B_BLOCKS
    p.fill(r, '#b8a070')
    for i, (c, ch) in enumerate((('#a03a2a', 'A'), ('#2a5a8a', 'B'), ('#3a7a3a', 'C'), ('#c09a2a', 'D'))):
        x0 = i * 16
        rect(p, r, x0 + 1, 1, x0 + 15, 15, '#d8ccb0')
        rect(p, r, x0 + 3, 3, x0 + 13, 13, c)
        text(p, r, x0 + 6, 5, ch, '#e8e0c8')
        rect(p, r, x0 + 1, 17, x0 + 15, 31, c)
    r = B_TRUCK
    p.fill(r, '#a02a22')
    rect(p, r, 0, 20, 32, 32, '#1a1a1a')
    rect(p, r, 4, 2, 14, 10, '#8aa0b0')
    p.mottle(r, 4, 0.12, steps=3)
    r = B_DOLL
    p.fill(r, '#6a4a7a')
    rect(p, r, 8, 0, 24, 12, '#c89a7a')
    rect(p, r, 8, 0, 24, 3, '#6a3a1a')
    px(p, r, 12, 6, '#1a1a1a')
    px(p, r, 19, 6, '#1a1a1a')
    rect(p, r, 0, 20, 32, 32, '#a08a6a')
    paint_magnets(p)
    r = B_CRAYON
    p.fill(r, '#d0cab4')
    for i, c in enumerate(('#c03a2a', '#e0c03a', '#3a8a3a', '#2a5aa0', '#8a3aa0', '#1a1a1a', '#d07a2a', '#6a3a1a')):
        rect(p, r, i * 8, 0, i * 8 + 6, 32, c)
    p.fill(B_TAPE, '#c8bc8a')
    p.mottle(B_TAPE, 4, 0.1, steps=3)
    p.fill(B_PAPER, '#d0ccbe')
    # oilcloth: a faded orange-and-brown check on cream, a burn ring, crumbs
    r = B_CLOTH
    p.fill(r, '#c4b48e')
    R = p.reg(r)
    for j in range(0, 48, 8):
        R[j:j + 4] = R[j:j + 4] * 0.6 + p.hex('#c06a2a') * 0.4
    for i in range(0, 64, 8):
        R[:, i:i + 4] = R[:, i:i + 4] * 0.7 + p.hex('#8a4a22') * 0.3
    p.stain(r, 40, 20, 6, 5, '#6a4a2a', 0.4, 0.6, 0.3)
    p.mottle(r, 8, 0.06, steps=3)
    p.fill(B_CUTLERY, '#9a9c98')
    p.mottle(B_CUTLERY, 3, 0.15, steps=3)
    p.fill(B_GLASS, '#8a9a98')
    p.reg(B_GLASS)[:, 2:5] = p.hex('#c8d4d0')
    p.fill(B_LANYARD, '#2e6e6a')
    p.stripes(B_LANYARD, 6, 2, '#d8e6d4', 0.8, axis=0)
    p.fill(B_CLIP, '#8a8a86')
    p.fill(B_SPARE, '#5a5a56')
    paint_ceiling_decals(p)

    p.posterize(32)
    return p.save(path, 'T_PeterHomeProps_D')


# ---------------------------------------------------------------------------
# atlas G: T_PeterGrime_D (128 px RGBA, alpha-tested: glTF alphaMode MASK) - the back wall's
# weather, as decals 6 mm proud of the brick outside (the brick tile itself repeats every
# 0.64 m, so a stain painted into it would repeat too). Every mark is an ordered dither of
# opaque texels over holes, so the brick's own pattern shows through the gaps and the grime
# reads as a darkening, the PS1 way (no blending). Pixels x0 y0 x1 y1, y up, 100 px/m.
# ---------------------------------------------------------------------------
NG = 128
G_DAMP = (0, 0, 128, 32)       # rising damp along the wall's foot: wet dark brick, a salt tide line
G_RUNS = (0, 32, 64, 96)       # streaks hanging from an edge (a sill, a lintel's ends)
G_SOOT = (64, 32, 128, 64)     # a soot bloom rising from the door head (the kitchen's breath)
G_GREEN = (64, 64, 128, 128)   # green algae in a damp corner, thickest at the bottom-left

BAYER4 = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]], np.float32) / 16 + 1 / 32


def paint_grime(path):
    """The yard side's weather (atlas G). Returns the image; alpha is the dithered coverage."""
    p = pk.Paint(NG, seed=73, base=(0.2, 0.18, 0.15))
    alpha = np.zeros((NG, NG), np.float32)
    yy, xx = np.mgrid[0:NG, 0:NG]
    bayer = BAYER4[yy % 4, xx % 4]

    def cover(r, density, col, mottle=0.0):
        """Opaque texels where `density` (h x w, 0..1) beats the Bayer threshold, painted `col`."""
        x0, y0, x1, y1 = r
        on = density > bayer[y0:y1, x0:x1]
        c = p.hex(col)
        R = p.reg(r)
        shade = 1 + mottle * (p.fbm(x1 - x0, y1 - y0, 5) - 0.5) * 2 if mottle else np.ones((y1 - y0, x1 - x0), np.float32)
        R[on] = (c[None, :] * shade[on][:, None])
        alpha[y0:y1, x0:x1][on] = 1.0

    # rising damp: dense and dark at the foot, thinning to a ragged tide line, a pale salt line on it
    x0, y0, x1, y1 = G_DAMP
    w, h = x1 - x0, y1 - y0
    nz = p.fbm(w, 1, 9)[0]
    tide = 15 + 11 * (nz - 0.5) * 2 + 4 * (p.fbm(w, 1, 3)[0] - 0.5) * 2
    ys = np.arange(h)[:, None].astype(np.float32)
    d = np.clip(1.1 - 0.75 * ys / np.maximum(tide[None, :], 1), 0, 1) * (ys < tide[None, :])
    d *= 0.75 + 0.5 * p.fbm(w, h, 4)
    cover(G_DAMP, d, '#3a352a', mottle=0.2)
    salt = (np.abs(ys - tide[None, :]) < 1.0) * 0.55 * (p.fbm(w, h, 3) > 0.42)
    cover(G_DAMP, salt, '#8c8672')

    # streaks: a thin wet line under the edge, then a few hair-thin runs falling from it, solid
    # near the top (a stain, not a pattern) and breaking up into the dither as they dry out
    x0, y0, x1, y1 = G_RUNS
    w, h = x1 - x0, y1 - y0
    d = np.zeros((h, w), np.float32)
    d[h - 2:h, :] = 0.55 * (p.fbm(w, 2, 4) > 0.35)
    rng = p.rng
    for _ in range(6):
        x = int(rng.random() * (w - 2))
        ln = int(14 + rng.random() * (h - 18))
        wd = 1 if rng.random() < 0.7 else 2
        for i in range(ln):
            y = h - 2 - i
            if rng.random() < 0.06:
                x = min(w - wd, max(0, x + (1 if rng.random() < 0.5 else -1)))
            f = i / ln
            d[y, x:x + wd] = np.maximum(d[y, x:x + wd], 1.0 if f < 0.45 else 1.0 - (f - 0.45) * 1.6)
    cover(G_RUNS, d, '#3a3328', mottle=0.15)

    # soot: a bloom rising from the bottom edge, widest at its foot, gone by the top
    x0, y0, x1, y1 = G_SOOT
    w, h = x1 - x0, y1 - y0
    xs = (np.arange(w)[None, :] - w / 2) / (w / 2)
    ys = np.arange(h)[:, None] / h
    d = np.clip((1 - ys * 1.25) * (1 - np.abs(xs) ** 2 * (0.6 + ys)), 0, 1) * 0.75
    d *= 0.6 + 0.8 * p.fbm(w, h, 6)
    cover(G_SOOT, d, '#2a2722', mottle=0.15)

    # algae: a corner patch, green-black in the crevice, olive at its creeping edge
    x0, y0, x1, y1 = G_GREEN
    w, h = x1 - x0, y1 - y0
    r = np.sqrt((np.arange(w)[None, :] / w) ** 2 + (np.arange(h)[:, None] / h) ** 2 * 1.6)
    edge = 0.8 + 0.35 * (p.fbm(w, h, 7) - 0.5) * 2
    d = np.clip(1.05 - r / edge, 0, 1) * 1.1
    cover(G_GREEN, np.clip(d - 0.15, 0, 1), '#3e4a2e', mottle=0.3)
    cover(G_GREEN, np.clip(d * 1.4 - 0.75, 0, 1), '#1f2618')

    p.posterize(32)
    return p.save(path, 'T_PeterGrime_D', alpha=alpha)


def grime_decals(mat_g):
    """
    The back wall's weather outside (atlas G, 6 mm proud of the brick, facing the yard): rising
    damp along its foot either side of the step (each 1.28 m run a different cut of the strip),
    streaks under the kitchen window's sill and down from the door lintel's ends, a soot bloom
    over the door head, algae in the corners. Joined into SM_PH_Shell as its alpha-tested slot.
    """
    m = pk.PMesh(atlas=NG, density=100)
    zd = Z0 - T - 0.006

    def decal(xa, xb, y0, y1, r, u0=0.0, u1=1.0, z=zd):
        """A quad on the wall's outside from x xa (east) to xb (west), y0..y1; u0..u1 of region r."""
        m.quad([TR(xa, y0, z), TR(xb, y0, z), TR(xb, y1, z), TR(xa, y1, z)], r, [(u0, 0), (u1, 0), (u1, 1), (u0, 1)])

    # rising damp: the yard is 0.34 below the floor; 0.36 m of it, in runs of up to 1.28 m
    cuts = (0.0, 0.37, 0.71, 0.18, 0.55)
    k = 0
    for (a, b) in ((X1 + T, BACK_DOOR[1]), (BACK_DOOR[0], X0 - T)):
        x = a
        while x - b > 0.05:
            nx = max(b, x - 1.28 * (0.6 + 0.4 * ((k * 7) % 3) / 2))
            u0 = cuts[k % len(cuts)]
            span = (x - nx) / 1.28
            decal(x, nx, -0.345, -0.345 + 0.32 * (1.1 + 0.15 * (k % 2)), G_DAMP, u0 * (1 - span), u0 * (1 - span) + span)
            x = nx
            k += 1
    # streaks under the kitchen window's sill (its bottom at SILL + 0.03) and from the lintels' ends
    decal(KITCHEN_WIN[1] + 0.04, KITCHEN_WIN[0] - 0.04, SILL + 0.03 - 0.62, SILL + 0.03, G_RUNS)
    decal(BACK_DOOR[1] + 0.12, BACK_DOOR[1] - 0.0, DOOR_H - 0.5, DOOR_H, G_RUNS, 0.1, 0.32)
    decal(BACK_DOOR[0] + 0.0, BACK_DOOR[0] - 0.12, DOOR_H - 0.38, DOOR_H, G_RUNS, 0.6, 0.82)
    decal(KITCHEN_WIN[1] + 0.12, KITCHEN_WIN[1], HEAD - 0.44, HEAD, G_RUNS, 0.4, 0.62)
    # soot over the door head (above the lintel: DOOR_H + 0.14), under the window's lintel too
    decal(BACK_DOOR[1] + 0.2, BACK_DOOR[0] - 0.2, DOOR_H + 0.14, DOOR_H + 0.14 + 0.42, G_SOOT)
    # algae: the corners where the side walls meet the house, at the foot
    # (8 mm out over the damp they overlap: one plane for both shimmered)
    decal(X1 + T, X1 + T - 0.6, -0.345, -0.345 + 0.6, G_GREEN, z=zd - 0.008)
    decal(X0 - T + 0.6, X0 - T, -0.345, -0.345 + 0.6, G_GREEN, 1.0, 0.0, z=zd - 0.008)
    return m.to_object('SM_PH_Shell_Grime', mat_g)


# ---------------------------------------------------------------------------
# geometry helpers
# ---------------------------------------------------------------------------

class Pick:
    """A cell's texture when it is not a plain rect: `r` on the mesh `alt` (another atlas) if given,
    mirrored along u when `flip` (wallpaper wear, build_peter_hall.py's variants)."""

    def __init__(self, r, flip=False, alt=None):
        self.r, self.flip, self.alt = r, flip, alt


def tiled(m, origin, du, dv, u_cuts, v_cuts, region_fn, tile_u, tile_v, skip=None, uv_var=False):
    """
    A flat surface cut into cells at u_cuts x v_cuts (metres along du / dv, unit vectors in
    game space), each cell mapped onto its region as if the texture repeated every
    tile_u x tile_v metres (the atlas cannot repeat: the geometry does). Cells inside an
    opening (skip(u, v) true at the cell centre) are left out. Front faces the du x dv side.
    uv_var: each whole tile is turned and flipped by a hash of its index (one of eight; square
    tiles only), so a plain field never shows its period. region_fn may return a Pick (another
    mesh's atlas, a mirrored tile).
    """
    us = sorted(set(round(u, 4) for u in u_cuts))
    vs = sorted(set(round(v, 4) for v in v_cuts))
    # add tile boundaries
    def split(vals, tile):
        out = set(vals)
        a, b = vals[0], vals[-1]
        k = math.floor(a / tile) + 1
        while k * tile < b - 1e-4:
            out.add(round(k * tile, 4))
            k += 1
        return sorted(out)
    us = split(us, tile_u)
    vs = split(vs, tile_v)
    o = Vector(origin)
    du, dv = Vector(du), Vector(dv)
    for j in range(len(vs) - 1):
        for i in range(len(us) - 1):
            u0, u1, v0, v1 = us[i], us[i + 1], vs[j], vs[j + 1]
            cu, cv = (u0 + u1) / 2, (v0 + v1) / 2
            if skip and skip(cu, cv):
                continue
            r = region_fn(cu, cv)
            mm, flip = m, False
            if isinstance(r, Pick):
                mm, flip, r = (r.alt or m), r.flip, r.r
            tu = math.floor(cu / tile_u) * tile_u
            tv = math.floor(cv / tile_v) * tile_v
            uv = [((u0 - tu) / tile_u, (v0 - tv) / tile_v), ((u1 - tu) / tile_u, (v0 - tv) / tile_v), ((u1 - tu) / tile_u, (v1 - tv) / tile_v), ((u0 - tu) / tile_u, (v1 - tv) / tile_v)]
            if uv_var:
                ti, tj = int(math.floor(cu / tile_u)), int(math.floor(cv / tile_v))
                k = ((ti * 73856093) ^ (tj * 19349663)) & 7
                uv = [_turn_uv(a, b, k) for a, b in uv]
            if flip:
                uv = [(1 - a, b) for a, b in uv]
            pts = [o + du * u0 + dv * v0, o + du * u1 + dv * v0, o + du * u1 + dv * v1, o + du * u0 + dv * v1]
            mm.quad([TR(*p) for p in pts], r, uv)


def _turn_uv(u, v, k):
    """(u, v) in the unit tile, turned by k & 3 quarter turns and mirrored when k & 4."""
    if k & 4:
        u = 1 - u
    for _ in range(k & 3):
        u, v = 1 - v, u
    return (u, v)


def gbox(m, c, size, r, skip=(), seed=0, rot_y=0.0):
    """A box given in game space: centre c (x, y, z), size (sx, sy, sz) along game x, y, z."""
    R = Matrix.Rotation(math.radians(rot_y), 3, 'Z')
    m.box(TR(*c), (size[0], size[2], size[1]), r, rot=R, skip=tuple(_skipmap(s) for s in skip), seed=seed)


def _skipmap(s):
    # game faces -> Blender faces (game +y = Blender +z, game +z = Blender -y)
    return {'+x': '+x', '-x': '-x', '+y': '+z', '-y': '-z', '+z': '-y', '-z': '+y'}[s]


def join(ob, *others):
    """Join `others` into `ob` (a material slot each on one static mesh)."""
    sel = [ob, *others]
    want = len({mat.name for o in sel for mat in o.data.materials})
    for o in bpy.context.view_layer.objects:
        o.select_set(o in sel)
    bpy.context.view_layer.objects.active = ob
    with bpy.context.temp_override(active_object=ob, object=ob, selected_objects=sel, selected_editable_objects=sel):
        bpy.ops.object.join()
    assert len(ob.data.materials) == want, f'join failed: {ob.name}'


def gucx(c, size):
    return (TR(*c), (size[0], size[2], size[1]))


def socket(name, at, parent, coll):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = 'PLAIN_AXES'
    e.empty_display_size = 0.05
    coll.objects.link(e)
    e.parent = parent
    e.location = Vector(at)
    return e


def lathe(m, profile, sides, r, cap_bottom=False, cap_top=False, inside=False, at=(0, 0, 0)):
    """Surface of revolution about Blender Z from (radius, z) pairs, top to bottom."""
    ax = Vector(at)
    rings = [[ax + Vector((math.cos(2 * math.pi * k / sides) * rad, math.sin(2 * math.pi * k / sides) * rad, z)) for k in range(sides)] for rad, z in profile]
    for i in range(len(rings) - 1):
        for k in range(sides):
            a, b = rings[i][k], rings[i][(k + 1) % sides]
            c, d = rings[i + 1][(k + 1) % sides], rings[i + 1][k]
            u0, u1 = k / sides, (k + 1) / sides
            v0, v1 = 1 - i / (len(rings) - 1), 1 - (i + 1) / (len(rings) - 1)
            if inside:
                m.quad([a, d, c, b], r, [(u0, v0), (u0, v1), (u1, v1), (u1, v0)])
            else:
                m.quad([d, c, b, a], r, [(u0, v1), (u1, v1), (u1, v0), (u0, v0)])
    if cap_bottom:
        ids = [m.vert(q) for q in rings[-1][::-1]]
        m.f.append((ids, [m._uv(r, 0.5 + 0.5 * math.cos(2 * math.pi * k / sides), 0.5 + 0.5 * math.sin(2 * math.pi * k / sides)) for k in range(sides)][::-1]))
    if cap_top:
        ids = [m.vert(q) for q in rings[0]]
        m.f.append((ids, [m._uv(r, 0.5 + 0.5 * math.cos(2 * math.pi * k / sides), 0.5 + 0.5 * math.sin(2 * math.pi * k / sides)) for k in range(sides)]))


def decal(m, c, w, h, r, normal='+z', lift=0.0, tilt=0.0):
    """A flat paper (drawing, flyer) of w x h centred at c (game space) on a wall facing `normal`."""
    cx, cy, cz = c
    if normal == '+z':
        du, dv, n = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
    elif normal == '-z':
        du, dv, n = Vector((-1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, -1))
    elif normal == '+x':
        du, dv, n = Vector((0, 0, -1)), Vector((0, 1, 0)), Vector((1, 0, 0))
    else:
        du, dv, n = Vector((0, 0, 1)), Vector((0, 1, 0)), Vector((-1, 0, 0))
    if tilt:
        ca, sa = math.cos(tilt), math.sin(tilt)
        du, dv = du * ca + dv * sa, dv * ca - du * sa
    o = Vector(c) + n * lift
    pts = [o - du * w / 2 - dv * h / 2, o + du * w / 2 - dv * h / 2, o + du * w / 2 + dv * h / 2, o - du * w / 2 + dv * h / 2]
    m.quad([TR(*p) for p in pts], r)


def tape(m, c, normal, ang=0.6):
    """A strip of yellowed tape over a corner."""
    decal(m, c, 0.05, 0.016, B_TAPE, normal, lift=0.007, tilt=ang)


# ---------------------------------------------------------------------------
# level kit (room space)
# ---------------------------------------------------------------------------

def in_lino(x, z):
    return x > KITCHEN_X and z < KITCHEN_Z


# Wallpaper wear (ART r7 #1: the paper was one tile in a perfect repeat on every wall). Each 0.6 m
# tile above the dado picks a variant from T_PeterHall_D (build_peter_hall.py, painted from this
# atlas's tile so they meet without a seam): sun fade beside the windows (full in the first tile,
# stepped out in the next, toward the glass), kid-height scuffs along the 0.9-1.2 m row where the
# family passes (the hall side, the kids' corner), the switches' grime halos (the switch plates in
# sets.json sit on these cells: hall.GRIME_HALO), a patched corner over the coats, the ghost of
# a picture taken down, a damp bloom in the living room's corner; every other tile is one of two
# plain rolls, mirrored or not by a hash. Walls: 'n' u = x, 's' u = 3.8 - x, 'w' u = z + 3.0,
# 'e' u = 3.2 - z (the u each wall's `tiled` runs along); a tile is (floor(u / 0.6), floor(v / 0.6)).
WALL_WINDOWS = {  # (u0, u1) of each window, its sill and head
    'n': [], 's': [(X1 - FRONT_WIN[1], X1 - FRONT_WIN[0], SILL, HEAD)], 'w': [(LIVING_WIN[0] - Z0, LIVING_WIN[1] - Z0, SILL, HEAD)], 'e': [],
}
WALL_SPECIAL = {  # (wall, ti, tj): variant, mirrored
    ('e', 4, 2): ('WP_GRIME', False),   # the switch by the inner door (z 0.65)
    ('s', 3, 2): ('WP_GRIME', False),   # the switch by the front door (x 1.85)
    ('n', -1, 2): ('WP_GRIME', False),  # the switch by the back door (x -0.45)
    ('e', 0, 3): ('WP_PATCH', False),   # the corner over the coat rack, patched
    ('n', -2, 2): ('WP_GHOST', False),  # a picture taken down over the TV corner
    ('w', 5, 2): ('WP_GHOST', True),
    ('w', 0, 3): ('WP_STAIN', False),   # damp in the corner behind the TV
}
WALL_SCUFF = {'s': (0.0, 3.4, 0.4), 'e': (0.0, 4.4, 0.35), 'n': (-3.8, -0.15, 0.3), 'w': (0.0, 6.2, 0.15)}  # u range, odds


def wallpaper_pick(wall, cu, cv, hall_mesh):
    """The wallpaper for the cell centred at (cu, cv) on `wall` (WALL_* above): a Pick."""
    ti, tj = math.floor(cu / 0.6), math.floor(cv / 0.6)
    h = pk.dhash(ord(wall), ti, tj, 3.7)
    H = lambda name, flip=False: Pick(getattr(hall, name), flip, hall_mesh)  # noqa: E731
    sp = WALL_SPECIAL.get((wall, ti, tj))
    if sp:
        return H(*sp)
    tc = ti * 0.6 + 0.3
    for (u0, u1, lo, hi) in WALL_WINDOWS[wall]:
        d = max(u0 - tc, tc - u1)
        if tj >= 1 and d < 0.45:
            return H('WP_FADE')
        if tj >= 1 and d < 1.05:
            return H('WP_FADE_EDGE', tc < u0)  # the strong side toward the glass
    a, b, odds = WALL_SCUFF[wall]
    if tj == 1 and a <= tc <= b and h < odds:
        return H('WP_SCUFF', pk.dhash(ti, tj, 9.1) < 0.5)
    flip = pk.dhash(ti, tj, ord(wall), 5.3) < 0.5
    if pk.dhash(ti, tj, ord(wall), 1.9) < 0.5:
        return H('WP_BASE2', flip)
    return Pick(A_WALLPAPER, flip)


def shell(mat, mat_b, mat_h, mat_g):
    m = pk.PMesh(density=100)
    mh = pk.PMesh(density=100)
    # floors: boards everywhere but the kitchen's lino (SM_PH_Lino, its own piece: tile underfoot)
    # u = x, v = -z (so the quad faces +y)
    tiled(m, (0, 0, 0), (1, 0, 0), (0, 0, -1), [X0, KITCHEN_X, X1], [-Z1, -KITCHEN_Z, -Z0], lambda u, v: A_BOARDS, 0.8, 0.8,
          skip=lambda u, v: in_lino(u, -v))
    # the back step's threshold through the back door
    tiled(m, (0, 0, 0), (1, 0, 0), (0, 0, -1), [BACK_DOOR[0], BACK_DOOR[1]], [-Z0, -Z0 + T], lambda u, v: A_GLOSS, 0.8, 0.8)
    # ceiling (faces down): u = x, v = z
    tiled(m, (0, H, 0), (1, 0, 0), (0, 0, 1), [X0, X1], [Z0, Z1], lambda u, v: A_CEILING, 0.6, 0.6, uv_var=True)

    def wall_region_fn(kitchen, wall):
        def f(u, v):
            if kitchen(u):
                if COUNTER_H - 0.02 < v < 1.5:
                    return A_TILES
                return A_PAINTK if v >= 1.5 else A_CABINET
            return A_DADO if v < DADO else wallpaper_pick(wall, u, v, mh)
        return f

    def opening_skip(ops):
        def f(u, v):
            for (a, b, lo, hi) in ops:
                if a < u < b and lo < v < hi:
                    return True
            return False
        return f

    # north (back) wall, inner face toward +z; u = x running east, v = height
    ops_n = [(BACK_DOOR[0], BACK_DOOR[1], 0, DOOR_H), (KITCHEN_WIN[0], KITCHEN_WIN[1], SILL + 0.1, HEAD)]
    tiled(m, (0, 0, Z0), (1, 0, 0), (0, 1, 0), [X0, X1, BACK_DOOR[0], BACK_DOOR[1], KITCHEN_WIN[0], KITCHEN_WIN[1], 0.9, KITCHEN_X],
          [0, DADO, COUNTER_H, 1.5, SILL + 0.1, HEAD, DOOR_H, H, H + WALL_OVER], wall_region_fn(lambda u: u > 0.9, 'n'), 0.6, 0.6, opening_skip(ops_n))
    # south (front) wall, inner face toward -z; u runs west (x decreasing): origin at X1
    ops_s = [(X1 - FRONT_DOOR[1], X1 - FRONT_DOOR[0], 0, DOOR_H), (X1 - FRONT_WIN[1], X1 - FRONT_WIN[0], SILL, HEAD)]
    tiled(m, (X1, 0, Z1), (-1, 0, 0), (0, 1, 0), [0, X1 - X0, X1 - FRONT_DOOR[1], X1 - FRONT_DOOR[0], X1 - FRONT_WIN[1], X1 - FRONT_WIN[0]],
          [0, DADO, SILL, HEAD, DOOR_H, H, H + WALL_OVER], wall_region_fn(lambda u: False, 's'), 0.6, 0.6, opening_skip(ops_s))
    # west wall, inner face toward +x; u runs south (z increasing) from Z0
    ops_w = [(LIVING_WIN[0] - Z0, LIVING_WIN[1] - Z0, SILL, HEAD)]
    tiled(m, (X0, 0, Z0), (0, 0, 1), (0, 1, 0), [0, Z1 - Z0, LIVING_WIN[0] - Z0, LIVING_WIN[1] - Z0], [0, DADO, SILL, HEAD, H, H + WALL_OVER],
          wall_region_fn(lambda u: False, 'w'), 0.6, 0.6, opening_skip(ops_w))
    # east wall, inner face toward -x; u runs north (z decreasing) from Z1
    ops_e = [(Z1 - INNER_DOOR[1], Z1 - INNER_DOOR[0], 0, DOOR_H)]
    tiled(m, (X1, 0, Z1), (0, 0, -1), (0, 1, 0), [0, Z1 - Z0, Z1 - INNER_DOOR[1], Z1 - INNER_DOOR[0], Z1 - (-2.4)],
          [0, DADO, COUNTER_H, 1.5, DOOR_H, H, H + WALL_OVER], wall_region_fn(lambda u: False, 'e'), 0.6, 0.6, opening_skip(ops_e))
    # the kitchen's east wall above the counter: tiles behind the cooker
    # (the cooker covers x 3.15-3.8 on the north wall; tiles there come from the north wall)

    # reveals: the wall's thickness round every opening (gloss on door jambs, paint on window reveals)
    def jamb(corners, lo, hi, r, flip):
        """A tall reveal face in rows as tall as its region is at 100 px/m (A_GLOSS: 16 px, 0.16 m),
        so the paint's chips stay chips instead of stretching into 12 cm dashes down a 2 m jamb.
        `corners(y0, y1)` gives the row's quad (depth along u, height along v)."""
        x0, y0, x1, y1 = r
        rh = (y1 - y0) / 100
        uw = min(1.0, T / ((x1 - x0) / 100))
        rows = max(1, round((hi - lo) / rh))
        for k in range(rows):
            q = corners(lo + (hi - lo) * k / rows, lo + (hi - lo) * (k + 1) / rows)
            uvs = [(0, 0), (uw, 0), (uw, 1), (0, 1)]
            if flip:
                q, uvs = q[::-1], uvs[::-1]
            m.quad(q, r, uvs)

    def reveal_ns(z_in, sgn, a, b, lo, hi, r):
        zo = z_in + sgn * T  # outside face
        # jambs
        for x, nx in ((a, 1), (b, -1)):
            jamb(lambda y0, y1, x=x: [TR(x, y0, z_in), TR(x, y0, zo), TR(x, y1, zo), TR(x, y1, z_in)], lo, hi, r, (nx > 0) == (sgn > 0))
        # head
        q = [TR(a, hi, z_in), TR(a, hi, zo), TR(b, hi, zo), TR(b, hi, z_in)]
        if sgn < 0:
            q = q[::-1]
        m.quad(q, r)
        if lo > 0:  # sill
            q = [TR(a, lo, z_in), TR(b, lo, z_in), TR(b, lo, zo), TR(a, lo, zo)]
            if sgn < 0:
                q = q[::-1]
            m.quad(q, A_GLOSS)

    reveal_ns(Z0, -1, BACK_DOOR[0], BACK_DOOR[1], 0, DOOR_H, A_GLOSS)
    reveal_ns(Z0, -1, KITCHEN_WIN[0], KITCHEN_WIN[1], SILL + 0.1, HEAD, A_PAINTK)
    reveal_ns(Z1, 1, FRONT_DOOR[0], FRONT_DOOR[1], 0, DOOR_H, A_GLOSS)
    reveal_ns(Z1, 1, FRONT_WIN[0], FRONT_WIN[1], SILL, HEAD, A_DADO)

    def reveal_we(x_in, sgn, a, b, lo, hi, r):
        xo = x_in + sgn * T
        for z, nz in ((a, 1), (b, -1)):
            jamb(lambda y0, y1, z=z: [TR(x_in, y0, z), TR(xo, y0, z), TR(xo, y1, z), TR(x_in, y1, z)], lo, hi, r, (nz > 0) == (sgn > 0))
        q = [TR(x_in, hi, a), TR(x_in, hi, b), TR(xo, hi, b), TR(xo, hi, a)]
        if sgn > 0:
            q = q[::-1]
        m.quad(q, r)
        if lo > 0:
            q = [TR(x_in, lo, a), TR(xo, lo, a), TR(xo, lo, b), TR(x_in, lo, b)]
            if sgn > 0:
                q = q[::-1]
            m.quad(q, A_GLOSS)

    reveal_we(X0, -1, LIVING_WIN[0], LIVING_WIN[1], SILL, HEAD, A_DADO)
    reveal_we(X1, 1, INNER_DOOR[0], INNER_DOOR[1], 0, DOOR_H, A_GLOSS)

    # back wall outside: brick, facing north (-z), from the yard; down past the yard's slabs (0.34
    # below the floor) so no sky shows through under it (the white strip along the wall's foot)
    zo = Z0 - T
    tiled(m, (X1 + T, 0, zo), (-1, 0, 0), (0, 1, 0), [0, X1 - X0 + 2 * T, X1 + T - BACK_DOOR[1], X1 + T - BACK_DOOR[0], X1 + T - KITCHEN_WIN[1], X1 + T - KITCHEN_WIN[0]],
          [-0.36, SILL + 0.1, HEAD, DOOR_H, 2.8], lambda u, v: A_BRICK, 0.64, 0.64,
          opening_skip([(X1 + T - BACK_DOOR[1], X1 + T - BACK_DOOR[0], -1, DOOR_H), (X1 + T - KITCHEN_WIN[1], X1 + T - KITCHEN_WIN[0], SILL + 0.1, HEAD)]))
    # a gutter line and a stone lintel over the back door and the window outside
    gbox(m, ((BACK_DOOR[0] + BACK_DOOR[1]) / 2, DOOR_H + 0.07, zo - 0.03), (BACK_DOOR[1] - BACK_DOOR[0] + 0.24, 0.14, 0.06), A_PAVING, skip=('-y',))
    gbox(m, ((KITCHEN_WIN[0] + KITCHEN_WIN[1]) / 2, HEAD + 0.07, zo - 0.03), (KITCHEN_WIN[1] - KITCHEN_WIN[0] + 0.24, 0.14, 0.06), A_PAVING, skip=('-y',))
    gbox(m, ((KITCHEN_WIN[0] + KITCHEN_WIN[1]) / 2, SILL + 0.06, zo - 0.05), (KITCHEN_WIN[1] - KITCHEN_WIN[0] + 0.1, 0.06, 0.12), A_PAVING)

    # skirting and dado rail (gloss), round each wall, broken at doors
    sk = 0.12
    def run_x(z, x0, x1, y, hgt, dep, sgn, r=A_GLOSS):
        if x1 - x0 > 0.02:
            gbox(m, ((x0 + x1) / 2, y + hgt / 2, z + sgn * dep / 2), (x1 - x0, hgt, dep), r, skip=('-y',))
    def run_z(x, z0, z1, y, hgt, dep, sgn, r=A_GLOSS):
        if z1 - z0 > 0.02:
            gbox(m, (x + sgn * dep / 2, y + hgt / 2, (z0 + z1) / 2), (dep, hgt, z1 - z0), r, skip=('-y',))
    # north: living part only (the kitchen has its counters)
    ar = 0.07  # an architrave's width: the runs stop at its outer edge, never behind it
    run_x(Z0, X0, BACK_DOOR[0] - ar, 0, sk, 0.02, 1)
    run_x(Z0, BACK_DOOR[1] + ar, 0.9, 0, sk, 0.02, 1)
    run_x(Z0, X0, BACK_DOOR[0] - ar, DADO - 0.02, 0.04, 0.025, 1)
    run_x(Z0, BACK_DOOR[1] + ar, 0.9, DADO - 0.02, 0.04, 0.025, 1)
    run_x(Z1, X0, FRONT_DOOR[0] - ar, 0, sk, 0.02, -1)
    run_x(Z1, FRONT_DOOR[1] + ar, X1, 0, sk, 0.02, -1)
    run_x(Z1, X0, FRONT_WIN[0], DADO - 0.02, 0.04, 0.025, -1)
    run_x(Z1, FRONT_WIN[1], FRONT_DOOR[0] - ar, DADO - 0.02, 0.04, 0.025, -1)
    run_x(Z1, FRONT_DOOR[1] + ar, X1, DADO - 0.02, 0.04, 0.025, -1)
    run_z(X0, Z0, Z1, 0, sk, 0.02, 1)
    run_z(X0, Z0, LIVING_WIN[0], DADO - 0.02, 0.04, 0.025, 1)
    run_z(X0, LIVING_WIN[1], Z1, DADO - 0.02, 0.04, 0.025, 1)
    run_z(X1, -1.2, INNER_DOOR[0] - ar, 0, sk, 0.02, -1)
    run_z(X1, INNER_DOOR[1] + ar, Z1, 0, sk, 0.02, -1)
    run_z(X1, -1.2, INNER_DOOR[0] - ar, DADO - 0.02, 0.04, 0.025, -1)
    run_z(X1, INNER_DOOR[1] + ar, Z1, DADO - 0.02, 0.04, 0.025, -1)
    # door architraves (inside)
    for (a, b, z, sgn) in ((BACK_DOOR[0], BACK_DOOR[1], Z0, 1), (FRONT_DOOR[0], FRONT_DOOR[1], Z1, -1)):
        for x in (a - 0.035, b + 0.035):
            gbox(m, (x, DOOR_H / 2, z + sgn * 0.012), (0.07, DOOR_H, 0.024), A_GLOSS, skip=('-y',))
        gbox(m, ((a + b) / 2, DOOR_H + 0.035, z + sgn * 0.012), (b - a + 0.14, 0.07, 0.024), A_GLOSS)
    for z in (INNER_DOOR[0] - 0.035, INNER_DOOR[1] + 0.035):
        gbox(m, (X1 - 0.012, DOOR_H / 2, z), (0.024, DOOR_H, 0.07), A_GLOSS, skip=('-y',))
    gbox(m, (X1 - 0.012, DOOR_H + 0.035, (INNER_DOOR[0] + INNER_DOOR[1]) / 2), (0.024, 0.07, INNER_DOOR[1] - INNER_DOOR[0] + 0.14), A_GLOSS)
    # a chimney breast on the west wall's south end (the old fireplace, boarded, the gas
    # fire in front of it): depth to the room, a mantel with clutter
    cb_z0, cb_z1 = 1.2, 2.5
    gbox(m, (X0 + 0.2, H / 2, (cb_z0 + cb_z1) / 2), (0.4, H, cb_z1 - cb_z0), {'+x': A_WALLPAPER, '-x': A_WALLPAPER, '+z': A_WALLPAPER, '-z': A_WALLPAPER, '+y': A_CEILING, '-y': A_CEILING}, skip=('-x', '-y', '+y'))
    gbox(m, (X0 + 0.43, 1.12, (cb_z0 + cb_z1) / 2), (0.14, 0.05, cb_z1 - cb_z0 + 0.12), A_WOOD)
    gbox(m, (X0 + 0.41, 0.3, (cb_z0 + cb_z1) / 2), (0.05, 0.6, 0.7), A_DARK)       # the gas fire's box
    gbox(m, (X0 + 0.45, 0.25, (cb_z0 + cb_z1) / 2), (0.05, 0.3, 0.5), A_HOB)        # its radiants (dark: off)
    gbox(m, (X0 + 0.5, 0.02, (cb_z0 + cb_z1) / 2), (0.26, 0.04, 1.0), A_TILES)      # the hearth
    # mantel clutter: a clock, a candlestick, a vase, a stack of post
    gbox(m, (X0 + 0.44, 1.23, 1.5), (0.08, 0.17, 0.14), A_WOOD)
    gbox(m, (X0 + 0.44, 1.22, 1.95), (0.08, 0.15, 0.08), A_POT)
    gbox(m, (X0 + 0.44, 1.16, 2.3), (0.12, 0.03, 0.18), A_NET)

    ob = m.to_object('SM_PH_Shell', mat)
    cols = []
    # walls, in pieces round the openings (doors have their own collision)
    cols += [gucx((X0 - T / 2, H / 2, (Z0 + Z1) / 2), (T, H, Z1 - Z0 + 2 * T))]
    cols += [gucx((X1 + T / 2, H / 2, (Z0 + INNER_DOOR[0]) / 2), (T, H, INNER_DOOR[0] - Z0 + T)),
             gucx((X1 + T / 2, H / 2, (INNER_DOOR[1] + Z1) / 2), (T, H, Z1 - INNER_DOOR[1] + T)),
             gucx((X1 + T / 2, (DOOR_H + H) / 2, sum(INNER_DOOR) / 2), (T, H - DOOR_H, INNER_DOOR[1] - INNER_DOOR[0]))]
    cols += [gucx(((X0 + BACK_DOOR[0]) / 2, H / 2, Z0 - T / 2), (BACK_DOOR[0] - X0, H, T)),
             gucx(((BACK_DOOR[1] + X1) / 2, H / 2, Z0 - T / 2), (X1 - BACK_DOOR[1], H, T)),
             gucx((sum(BACK_DOOR) / 2, (DOOR_H + H) / 2, Z0 - T / 2), (BACK_DOOR[1] - BACK_DOOR[0], H - DOOR_H, T))]
    cols += [gucx(((X0 + FRONT_DOOR[0]) / 2, H / 2, Z1 + T / 2), (FRONT_DOOR[0] - X0, H, T)),
             gucx(((FRONT_DOOR[1] + X1) / 2, H / 2, Z1 + T / 2), (X1 - FRONT_DOOR[1], H, T)),
             gucx((sum(FRONT_DOOR) / 2, (DOOR_H + H) / 2, Z1 + T / 2), (FRONT_DOOR[1] - FRONT_DOOR[0], H - DOOR_H, T))]
    cols += [gucx((X0 + 0.2, H / 2, (cb_z0 + cb_z1) / 2), (0.4, H, cb_z1 - cb_z0)),
             gucx((X0 + 0.5, 0.02, (cb_z0 + cb_z1) / 2), (0.26, 0.04, 1.0))]
    # the floorboards: one slab under the whole room (its top is the floor, y 0)
    cols += [gucx((0, -0.05, (Z0 + Z1) / 2), (X1 - X0, 0.1, Z1 - Z0))]
    # the ceiling's history on atlas B, 8 mm under it (faces down; 3 mm shimmered): the leak over the sink,
    # the bulbs' browning round the two pendants' roses (sets.json peter_home pendant rows)
    md = pk.PMesh(density=100)
    for (cx, cz, w, d, r) in ((1.78, -2.42, 0.64, 0.52, B_LEAK), (1.55, 0.35, 0.56, 0.42, B_SCORCH), (2.55, -1.85, 0.5, 0.38, B_SCORCH)):
        pts = [(cx - w / 2, H - 0.008, cz - d / 2), (cx + w / 2, H - 0.008, cz - d / 2), (cx + w / 2, H - 0.008, cz + d / 2), (cx - w / 2, H - 0.008, cz + d / 2)]
        md.quad([TR(*q) for q in pts], r)
    join(ob, md.to_object('SM_PH_Shell_Decals', mat_b), mh.to_object('SM_PH_Shell_Wear', mat_h), grime_decals(mat_g))
    return ob, pk.ucx('SM_PH_Shell', cols)


def lino(mat):
    """The kitchen's lino (east of KITCHEN_X, north of KITCHEN_Z), at the floor; its collider
    rises 1 mm over the boards' so the ground there is tile (sets.json row surface 'tile')."""
    m = pk.PMesh(density=100)
    tiled(m, (0, 0, 0), (1, 0, 0), (0, 0, -1), [KITCHEN_X, X1], [-KITCHEN_Z, -Z0], lambda u, v: A_LINO, 0.8, 0.8)
    ob = m.to_object('SM_PH_Lino', mat)
    cols = [gucx(((KITCHEN_X + X1) / 2, -0.0245, (Z0 + KITCHEN_Z) / 2), (X1 - KITCHEN_X, 0.051, KITCHEN_Z - Z0))]
    return ob, pk.ucx('SM_PH_Lino', cols)


def kitchen(mat):
    m = pk.PMesh(density=110)
    d = 0.6
    zb = Z0 + d  # counter front
    # base units along the north wall, x 0.9 .. 3.15 (the sink under the window), then the cooker
    xs = [0.9, 1.45, 2.0, 2.55, 3.15]
    for i in range(len(xs) - 1):
        a, b = xs[i], xs[i + 1]
        gbox(m, ((a + b) / 2, 0.06, Z0 + d / 2 - 0.03), (b - a, 0.12, d - 0.08), A_DARK, skip=('-y', '+y'))          # plinth, set back
        gbox(m, ((a + b) / 2, 0.5, zb - 0.01), (b - a - 0.012, 0.76, 0.02), A_CABINET, skip=('-z', '-y'), seed=i)     # doors
        gbox(m, ((a + b) / 2, 0.5, Z0 + d / 2), (b - a, 0.76, d - 0.04), A_CABINET, skip=('+z', '-z', '-y', '+y'), seed=i + 9)
    # the worktop: brown-flecked laminate (wood region), edged
    gbox(m, (2.02, COUNTER_H - 0.02, Z0 + d / 2 + 0.01), (2.28, 0.04, d + 0.02), A_WOOD, skip=('-y',))
    # the sink: a stainless bowl set in, a drainer, a mixer tap, a washing-up bottle and a sponge
    sx = 2.0
    gbox(m, (sx, COUNTER_H + 0.006, Z0 + 0.32), (0.5, 0.012, 0.4), A_STEEL)
    gbox(m, (sx, COUNTER_H - 0.1, Z0 + 0.32), (0.4, 0.02, 0.32), A_DARK)
    gbox(m, (sx + 0.45, COUNTER_H + 0.005, Z0 + 0.32), (0.36, 0.01, 0.4), A_STEEL)
    m.cyl(TR(sx, COUNTER_H, Z0 + 0.08), TR(sx, COUNTER_H + 0.24, Z0 + 0.08), 0.014, 6, A_CHROME)
    m.cyl(TR(sx, COUNTER_H + 0.24, Z0 + 0.08), TR(sx, COUNTER_H + 0.22, Z0 + 0.24), 0.012, 6, A_CHROME)
    m.cyl(TR(sx - 0.32, COUNTER_H, Z0 + 0.12), TR(sx - 0.32, COUNTER_H + 0.2, Z0 + 0.12), 0.03, 6, A_POT)          # washing-up liquid
    gbox(m, (sx - 0.36, COUNTER_H + 0.015, Z0 + 0.3), (0.09, 0.03, 0.06), A_WASHING)
    # mugs (the plate rack on the drainer: SM_PH_DishRack, build_peter_clutter.py)
    for k, x in enumerate((1.12, 1.24, 2.84)):
        m.cyl(TR(x, COUNTER_H, Z0 + 0.15), TR(x, COUNTER_H + 0.1, Z0 + 0.15), 0.042, 7, A_POT if k == 1 else A_ENAMEL)
    # bread bin, a kettle, a radio (the low talk), a tin of tea
    gbox(m, (1.2, COUNTER_H + 0.11, Z0 + 0.2), (0.34, 0.22, 0.22), A_ENAMEL)
    m.cyl(TR(2.82, COUNTER_H, Z0 + 0.3), TR(2.82, COUNTER_H + 0.2, Z0 + 0.3), 0.09, 8, A_CHROME, r1=0.07)
    gbox(m, (2.66, COUNTER_H + 0.08, Z0 + 0.13), (0.26, 0.16, 0.1), A_TVCASE)
    gbox(m, (2.62, COUNTER_H + 0.09, Z0 + 0.1835), (0.1, 0.06, 0.007), A_DARK)
    m.cyl(TR(1.62, COUNTER_H, Z0 + 0.14), TR(1.62, COUNTER_H + 0.14, Z0 + 0.14), 0.05, 6, A_POT)
    # wall cupboards: left of the window and right of it over the cooker hood
    for (a, b) in ((0.9, 1.4), (2.6, 3.15)):
        gbox(m, ((a + b) / 2, 1.85, Z0 + 0.16), (b - a, 0.7, 0.32), {'+z': A_CABINET, '-z': A_CABINET, '+x': A_CABINET, '-x': A_CABINET, '-y': A_DARK, '+y': A_DARK}, skip=('-z',))
    # a shelf over the window with jars, a calendar on the wall
    gbox(m, (2.0, 2.18, Z0 + 0.08), (1.2, 0.03, 0.16), A_WOOD)
    for k, x in enumerate((1.55, 1.7, 1.86, 2.1, 2.3, 2.45)):
        hgt = 0.1 + 0.05 * (k % 3)
        m.cyl(TR(x, 2.195, Z0 + 0.08), TR(x, 2.195 + hgt, Z0 + 0.08), 0.035, 6, A_POT if k % 2 else A_GLOSS)
    # the cooker: an old white gas cooker, 4 rings, an eye-level grill, a pan on the boil,
    # a frying pan, a pot with its lid, a tea towel on the oven door
    cx0, cx1 = 3.17, 3.78
    cxc = (cx0 + cx1) / 2
    gbox(m, (cxc, 0.45, Z0 + 0.3), (cx1 - cx0, 0.9, 0.6), {'+z': A_ENAMEL, '-z': A_ENAMEL, '+x': A_ENAMEL, '-x': A_ENAMEL, '+y': A_HOB, '-y': A_DARK})
    gbox(m, (cxc, 0.42, Z0 + 0.605), (0.46, 0.4, 0.012), A_DARK)       # the oven glass
    gbox(m, (cxc, 0.68, Z0 + 0.62), (0.5, 0.02, 0.02), A_CHROME)       # door handle
    gbox(m, (cxc + 0.1, 0.5, Z0 + 0.625), (0.16, 0.3, 0.008), A_WASHING)  # tea towel
    for k in range(4):
        gbox(m, (cx0 + 0.08 + k * 0.15, 0.83, Z0 + 0.61), (0.04, 0.04, 0.03), A_DARK)  # knobs
    gbox(m, (cxc, 1.55, Z0 + 0.12), (cx1 - cx0, 0.2, 0.24), A_ENAMEL)  # eye-level grill
    gbox(m, (cxc, 1.44, Z0 + 0.125), (cx1 - cx0 - 0.04, 0.03, 0.21), A_DARK)
    for k in range(3):  # its back panel
        gbox(m, (cxc, 1.05 + k * 0.15, Z0 + 0.02), (cx1 - cx0, 0.15, 0.03), A_ENAMEL, skip=('-z',), seed=k)
    # pots: the big stew pot (back left, lid ajar), a saucepan (front right), a frying pan
    pot_x, pot_z = cx0 + 0.17, Z0 + 0.18
    m.cyl(TR(pot_x, 0.91, pot_z), TR(pot_x, 1.12, pot_z), 0.13, 10, A_POT)
    m.cyl(TR(pot_x, 1.12, pot_z), TR(pot_x + 0.02, 1.14, pot_z + 0.02), 0.135, 10, A_POT, r1=0.03)  # lid, ajar
    m.cyl(TR(pot_x + 0.02, 1.14, pot_z + 0.02), TR(pot_x + 0.02, 1.17, pot_z + 0.02), 0.015, 5, A_DARK)
    sp_x, sp_z = cx1 - 0.16, Z0 + 0.42
    m.cyl(TR(sp_x, 0.91, sp_z), TR(sp_x, 1.03, sp_z), 0.09, 8, A_CHROME)
    gbox(m, (sp_x + 0.18, 1.0, sp_z), (0.2, 0.025, 0.03), A_DARK)        # its handle
    m.cyl(TR(sp_x + 0.02, 1.02, sp_z), TR(sp_x - 0.02, 1.13, sp_z - 0.1), 0.008, 4, A_WOOD)  # a wooden spoon in it
    m.cyl(TR(cx0 + 0.17, 0.905, Z0 + 0.45), TR(cx0 + 0.17, 0.95, Z0 + 0.45), 0.12, 10, A_DARK)
    gbox(m, (cx0 + 0.02, 0.93, Z0 + 0.5), (0.2, 0.02, 0.03), A_DARK, rot_y=20)
    # an extractor hood over it, greasy
    gbox(m, (cxc, 1.98, Z0 + 0.22), (cx1 - cx0, 0.16, 0.44), {'+z': A_STEEL, '-z': A_STEEL, '+x': A_STEEL, '-x': A_STEEL, '-y': A_DARK, '+y': A_STEEL})
    # end of the run: a tall broom cupboard against the east wall south of the cooker? no: the
    # east wall's corner shelf with cookbooks
    gbox(m, (X1 - 0.12, 1.6, -1.95), (0.24, 0.03, 0.5), A_WOOD)
    for k in range(5):
        gbox(m, (X1 - 0.12, 1.715, -2.15 + k * 0.07), (0.17, 0.2, 0.05), [A_POT, A_COAT2, A_CURTAIN, A_WASHING, A_COAT1][k], seed=k)
    ob = m.to_object('SM_PH_Kitchen', mat)
    cols = pk.ucx('SM_PH_Kitchen', [gucx((2.03, COUNTER_H / 2, Z0 + 0.3), (2.26, COUNTER_H, 0.6)),
                                    gucx((cxc, 0.45, Z0 + 0.3), (cx1 - cx0, 0.9, 0.6))])
    return ob, cols


def yard(mat):
    m = pk.PMesh(density=90)
    # the back step: two concrete steps down, chipped, a mat
    sx0, sx1 = BACK_DOOR[0] - 0.25, BACK_DOOR[1] + 0.25
    zs = Z0 - T
    gbox(m, ((sx0 + sx1) / 2, -0.09, zs - 0.25), (sx1 - sx0, 0.18, 0.5), A_PAVING)
    gbox(m, ((sx0 + sx1) / 2, -0.26, zs - 0.7), (sx1 - sx0 + 0.2, 0.16, 0.4), A_PAVING)
    # the yard, 0.34 below the floor: slabs
    yl = -0.34
    tiled(m, (0, yl, 0), (1, 0, 0), (0, 0, -1), [X0 - T, X1 + T], [-zs, -zs + 4.6], lambda u, v: A_PAVING, 0.64, 0.64)
    # side walls (neighbours' yard walls): brick, 1.9 m, coping on top
    zf = zs - 4.6
    for x, sgn in ((X0 - T, 1), (X1 + T, -1)):
        o = (x, yl, zs) if sgn > 0 else (x, yl, zf)
        du = (0, 0, -1) if sgn > 0 else (0, 0, 1)
        tiled(m, o, du, (0, 1, 0), [0, 4.6], [0, 1.9], lambda u, v: A_BRICK, 0.64, 0.64)
        gbox(m, (x - sgn * 0.12, yl + 1.92, (zs + zf) / 2), (0.28, 0.06, 4.6), A_PAVING)
    # the neighbours' back walls either side, over the yard walls (a terrace runs on: from the
    # yard the corner of the house never shows sky past it), each with its kitchen window, dark
    for xa, sgn in ((X1 + T, 1), (X0 - T, -1)):
        # 2 cm behind the house's brick and 0.15 m under it, so the joint has brick behind it, not sky
        o = (xa + 3.0, yl, zs + 0.02) if sgn > 0 else (xa + 0.15, yl, zs + 0.02)
        tiled(m, o, (-1, 0, 0), (0, 1, 0), [0, 3.15], [0, 2.8 - yl], lambda u, v: A_BRICK, 0.64, 0.64)
        wx = xa + sgn * 1.7
        gbox(m, (wx, yl + 0.34 + SILL + 0.55, zs - 0.01), (0.95, 1.1, 0.02), A_DARK, skip=('+z',))
        gbox(m, (wx, yl + 0.34 + SILL - 0.03, zs - 0.05), (1.05, 0.06, 0.1), A_PAVING, skip=('+z',))
        gbox(m, (wx, yl + 0.34 + SILL + 1.17, zs - 0.03), (1.15, 0.14, 0.06), A_PAVING, skip=('+z',))
    # the fence across the end: boards on rails, posts, one board split
    tiled(m, (X0 - T, yl, zf), (1, 0, 0), (0, 1, 0), [0, X1 - X0 + 2 * T], [0, 1.85], lambda u, v: A_FENCE, 0.64, 0.92)
    for x in np.linspace(X0 - T + 0.05, X1 + T - 0.05, 5):
        gbox(m, (x, yl + 0.95, zf + 0.05), (0.08, 1.9, 0.08), A_FENCE)
    for y in (0.35, 1.5):
        gbox(m, (0, yl + y, zf + 0.03), (X1 - X0 + 2 * T, 0.08, 0.05), A_FENCE)
    # bins: two galvanised dustbins by the wall, a recycling crate
    for k, x in enumerate((X1 - 0.45, X1 - 1.0)):
        m.cyl(TR(x, yl, zs - 0.55), TR(x, yl + 0.72, zs - 0.55), 0.25, 10, A_GALV, r1=0.27)
        m.cyl(TR(x, yl + 0.72, zs - 0.55), TR(x + 0.03 * k, yl + 0.78, zs - 0.55), 0.29, 10, A_GALV, r1=0.12)
    gbox(m, (X1 - 0.6, yl + 0.13, zs - 1.2), (0.5, 0.26, 0.34), A_POT)
    # a washing line pole to pole, the kids' washing pegged out (it will not dry)
    pa, pb = TR(X0 + 0.3, yl, zs - 1.6), TR(X1 - 1.6, yl, zf + 0.4)
    m.cyl(pa, pa + Vector((0, 0, 2.0)), 0.025, 5, A_STEEL)
    m.cyl(pb, pb + Vector((0, 0, 2.0)), 0.025, 5, A_STEEL)
    la, lb = pa + Vector((0, 0, 1.95)), pb + Vector((0, 0, 1.95))
    m.tube([la, la.lerp(lb, 0.5) - Vector((0, 0, 0.14)), lb], 0.005, 3, A_DARK, caps=False)
    for k, (t, w, h, r) in enumerate(((0.18, 0.32, 0.36, A_WASHING), (0.38, 0.4, 0.5, A_WASHING), (0.6, 0.1, 0.2, A_WASHING), (0.68, 0.1, 0.2, A_WASHING), (0.82, 0.45, 0.7, A_WASHING))):
        c = la.lerp(lb, t) - Vector((0, 0, 0.14 * math.sin(math.pi * t) + h / 2))
        dirv = (lb - la).normalized()
        q = [c - dirv * w / 2 - Vector((0, 0, h / 2)), c + dirv * w / 2 - Vector((0, 0, h / 2)), c + dirv * w / 2 + Vector((0, 0, h / 2)), c - dirv * w / 2 + Vector((0, 0, h / 2))]
        sub = [A_WASHING[0] + (k % 4) * 16, A_WASHING[1], A_WASHING[0] + (k % 4) * 16 + 16, A_WASHING[3]]
        m.quad(q, tuple(sub))
        m.quad(q[::-1], tuple(sub))
    # a football (the kid's bike, the pots, the pool and the scooter: SM_PH_YardClutter,
    # build_peter_clutter.py)
    m.cyl(TR(-0.4, yl, zf + 1.4), TR(-0.4, yl + 0.18, zf + 1.4), 0.1, 6, A_WASHING)
    # a galvanised mop bucket by the wall (was a bare enamel cube: it read as a white box) and two
    # old pots stacked upside down beside it
    m.cyl(TR(-2.2, yl, zs - 1.0), TR(-2.2, yl + 0.3, zs - 1.0), 0.13, 9, A_GALV, r1=0.16)
    m.cyl(TR(-2.2, yl + 0.29, zs - 1.0), TR(-2.2, yl + 0.31, zs - 1.0), 0.165, 9, A_DARK, caps=False)
    for k in range(2):
        m.cyl(TR(-1.86, yl + 0.06 * k, zs - 0.9), TR(-1.86, yl + 0.06 * k + 0.14, zs - 0.9), 0.1, 7, A_POT, r1=0.075)
    # moss along the foot of the walls
    gbox(m, (0, yl + 0.005, zf + 0.15), (X1 - X0, 0.01, 0.3), A_MOSS)
    ob = m.to_object('SM_PH_Yard', mat)
    cols = pk.ucx('SM_PH_Yard', [
        gucx((0, yl - 0.05, zs - 2.3), (X1 - X0 + 2 * T, 0.1, 4.6)),
        gucx(((sx0 + sx1) / 2, -0.09, zs - 0.25), (sx1 - sx0, 0.18, 0.5)),
        gucx(((sx0 + sx1) / 2, -0.26, zs - 0.7), (sx1 - sx0 + 0.2, 0.16, 0.4)),
        gucx((X0 - T - 0.12, yl + 0.95, (zs + zf) / 2), (0.24, 1.9, 4.6)),
        gucx((X1 + T + 0.12, yl + 0.95, (zs + zf) / 2), (0.24, 1.9, 4.6)),
        gucx((0, yl + 0.95, zf - 0.04), (X1 - X0 + 2 * T, 1.9, 0.08)),
        gucx((X1 - 0.72, yl + 0.39, zs - 0.55), (1.1, 0.78, 0.6)),
    ])
    return ob, cols


def city(mat):
    """The grey city over the fence: terrace backs, a tower block, a gas holder, chimneys."""
    m = pk.PMesh(density=12)
    yl = -0.34
    zf = Z0 - T - 4.6
    rng = np.random.default_rng(9)
    # the terrace behind (backs of houses), 6 m on, 7 m tall, pitched roofs, chimneys
    z = zf - 4.0
    for k in range(7):
        x0 = -8.4 + k * 2.4
        hgt = 6.0 + rng.random() * 0.4
        gbox(m, (x0 + 1.2, yl + hgt / 2, z), (2.4, hgt, 1.0), A_BRICK, skip=('-y', '-z'), seed=k)
        m.quad([TR(x0, yl + hgt, z + 0.5), TR(x0 + 2.4, yl + hgt, z + 0.5), TR(x0 + 2.4, yl + hgt + 1.6, z - 0.6), TR(x0, yl + hgt + 1.6, z - 0.6)], A_DARK)
        if k % 2 == 0:
            gbox(m, (x0 + 1.2, yl + hgt + 1.8, z - 0.4), (0.5, 1.0, 0.4), A_BRICK, skip=('-y',), seed=k + 20)
        for w in range(2):
            gbox(m, (x0 + 0.6 + w * 1.2, yl + 1.6 + 2.8 * (k % 2), z + 0.51), (0.7, 1.1, 0.02), A_SKY if (k + w) % 5 == 1 else A_DARK, skip=('-z',))
    # the tower block, further off (18 m), a slab with its lit grid
    z = zf - 8.5
    gbox(m, (4.0, yl + 8.0, z), (7.0, 16.0, 2.6), {'+z': A_CITY, '-z': A_CITY, '+x': A_CITY, '-x': A_CITY, '+y': A_DARK, '-y': A_DARK}, skip=('-y', '-z'))
    gbox(m, (-5.5, yl + 6.0, z + 0.5), (4.6, 12.0, 2.4), {'+z': A_CITY, '-z': A_CITY, '+x': A_CITY, '-x': A_CITY, '+y': A_DARK, '-y': A_DARK}, skip=('-y', '-z'))
    # the gas holder's frame to the west, a skeletal ring of columns
    gx, gz = -6.8, zf - 6.5
    for k in range(10):
        a = 2 * math.pi * k / 10
        x, zz = gx + math.cos(a) * 3.0, gz + math.sin(a) * 3.0
        m.cyl(TR(x, yl, zz), TR(x, yl + 10.0, zz), 0.15, 4, A_STEEL)
    for y in (3.5, 7.0, 10.0):
        pts = [TR(gx + math.cos(2 * math.pi * k / 10) * 3.0, yl + y, gz + math.sin(2 * math.pi * k / 10) * 3.0) for k in range(11)]
        m.tube(pts, 0.08, 3, A_STEEL, caps=False)
    ob = m.to_object('SM_PH_City', mat)
    return ob, []


def kids_corner(mat):
    """The rug and what's on it, and the drawings taped up round the living room (room space, props atlas)."""
    m = pk.PMesh(density=300)
    # (the rug itself is on atlas A: it lives in SM_PH_Rug below)
    # alphabet blocks: a tower half knocked down
    for k, (x, y, z, a) in enumerate(((-2.4, 0.03, -0.9, 0), (-2.4, 0.09, -0.9, 10), (-2.33, 0.03, -0.82, 30), (-2.2, 0.03, -1.05, 50), (-2.52, 0.03, -0.74, 75))):
        b = B_BLOCKS
        sub = (b[0] + (k % 4) * 16, b[1] + 16, b[0] + (k % 4) * 16 + 16, b[3])
        face = (b[0] + (k % 4) * 16, b[1], b[0] + (k % 4) * 16 + 16, b[1] + 16)
        gbox(m, (x, y, z), (0.06, 0.06, 0.06), {'+x': face, '-x': face, '+z': face, '-z': face, '+y': sub, '-y': sub}, rot_y=a)
    # the red truck, on its side
    gbox(m, (-1.9, 0.045, -0.55), (0.24, 0.09, 0.1), B_TRUCK, rot_y=-20)
    for dx in (-0.08, 0.08):
        m.cyl(TR(-1.9 + dx, 0.0, -0.49), TR(-1.9 + dx, 0.0, -0.47), 0.03, 6, B_TRUCK)
    # the rag doll face down, arms out
    gbox(m, (-2.75, 0.02, -0.4), (0.1, 0.04, 0.24), B_DOLL, rot_y=35)
    gbox(m, (-2.75, 0.018, -0.4), (0.26, 0.024, 0.05), B_DOLL, rot_y=35)
    # crayons spilled out of their tin, a drawing in progress
    # (one card lying 8 mm over the boards: the drawing is the paper; a sheet with a drawing laid
    # over it shimmered)
    m.quad([TR(-2.25, 0.008, -1.19), TR(-1.95, 0.008, -1.19), TR(-1.95, 0.008, -1.41), TR(-2.25, 0.008, -1.41)], B_DRAW_HOUSE)
    m.cyl(TR(-1.8, 0.0, -1.45), TR(-1.8, 0.08, -1.45), 0.04, 6, B_MAGNETS)
    for k in range(6):
        a = 0.5 + k * 0.9
        x, z = -1.95 + math.cos(a) * 0.12, -1.25 + math.sin(a) * 0.12
        m.cyl(TR(x, 0.006, z), TR(x + math.cos(a + 1) * 0.09, 0.006, z + math.sin(a + 1) * 0.09), 0.006, 4, (B_CRAYON[0] + k * 8, B_CRAYON[1], B_CRAYON[0] + k * 8 + 6, B_CRAYON[3]))
    # drawings taped to the north wall round the TV, and one on the inner door (east)
    zf = Z0 + 0.007
    for (x, y, w, h, r, t) in ((-3.3, 1.45, 0.3, 0.22, B_DRAW_FAMILY, 0.05), (-1.75, 1.55, 0.3, 0.22, B_DRAW_ROCKET, -0.04), (-1.4, 1.2, 0.26, 0.2, B_DRAW_HOUSE, 0.08)):
        decal(m, (x, y, zf), w, h, r, '+z', 0.0, t)
        tape(m, (x - w / 2 + 0.02, y + h / 2 - 0.01, zf), '+z', 0.6)
        tape(m, (x + w / 2 - 0.02, y + h / 2 - 0.01, zf), '+z', -0.6)
    # the tall man: low on the wall by the back door, where June can reach, a little crooked
    decal(m, (-0.55, 0.78, zf), 0.3, 0.22, B_DRAW_TALL, '+z', 0.0, -0.09)
    tape(m, (-0.68, 0.9, zf), '+z', 0.5)
    ob = m.to_object('SM_PH_KidsCorner', mat)
    return ob, []


# ---------------------------------------------------------------------------
# props (pivot at the base centre, front toward Blender -Y = game +z)
# ---------------------------------------------------------------------------

def rug(mat):
    m = pk.PMesh(density=40)
    w, d = 2.2, 1.5
    m.quad([Vector((-w / 2, -d / 2, 0.006)), Vector((w / 2, -d / 2, 0.006)), Vector((w / 2, d / 2, 0.006)), Vector((-w / 2, d / 2, 0.006))], A_RUG)
    # a folded corner
    m.quad([Vector((w / 2 - 0.25, -d / 2, 0.006)), Vector((w / 2, -d / 2 + 0.25, 0.006)), Vector((w / 2 - 0.05, -d / 2 + 0.1, 0.02))], A_RUG)
    ob = m.to_object('SM_PH_Rug', mat)
    return ob, []


def _ring(n, rx, ry, cx=0.5, cy=0.5, wob=None):
    return [(cx + rx * math.cos(2 * math.pi * i / n) * (wob(i) if wob else 1), cy + ry * math.sin(2 * math.pi * i / n) * (wob(i) if wob else 1)) for i in range(n)]


def _rrect(w, h, c=0.12):
    x0, x1, y0, y1 = 0.5 - w / 2, 0.5 + w / 2, 0.5 - h / 2, 0.5 + h / 2
    return [(x0 + c, y0), (x1 - c, y0), (x1, y0 + c), (x1, y1 - c), (x1 - c, y1), (x0 + c, y1), (x0, y1 - c), (x0, y0 + c)]


# Each magnet's outline in its 16 x 16 tile (u right, v up, counter-clockwise; MAGNET_ART order):
# shaped plastic, not a box (ART r7 #3: the blue magnet under the badge read as a shapeless block).
MAGNET_SHAPES = [
    _ring(10, 0.46, 0.46, 0.5, 0.45),                                             # apple
    [(0.06, 0.5), (0.2, 0.36), (0.5, 0.3), (0.8, 0.36), (0.96, 0.56), (0.9, 0.66), (0.78, 0.52), (0.5, 0.48), (0.2, 0.55), (0.1, 0.62)],  # banana
    _ring(10, 0.47, 0.44),                                                         # frog
    _rrect(0.9, 0.9, 0.14),                                                        # M (a letter tile)
    _rrect(0.9, 0.9, 0.14),                                                        # J
    _ring(16, 0.48, 0.48, wob=lambda i: 1.0 if i % 2 == 0 else 0.72),             # flower
    _rrect(0.98, 0.86, 0.1),                                                       # seaside souvenir
    _ring(10, 0.47, 0.47),                                                         # Halcyon sun-disc
    _ring(10, 0.48, 0.48),                                                         # smiley
    [(0.5, 0.08), (0.78, 0.3), (0.84, 0.62), (0.66, 0.84), (0.34, 0.84), (0.16, 0.62), (0.22, 0.3)],  # strawberry
    [(0.5, 0.06), (0.88, 0.84), (0.8, 0.92), (0.2, 0.92), (0.12, 0.84)],         # pizza slice
    [(0.5, 0.12), (0.88, 0.5), (0.9, 0.7), (0.74, 0.84), (0.5, 0.72), (0.26, 0.84), (0.1, 0.7), (0.12, 0.5)],  # heart
]


def magnet_tile(k):
    mr = B_MAGNETS
    return (mr[0] + (k % 4) * 16, mr[1] + (k // 4) * 16, mr[0] + (k % 4) * 16 + 16, mr[1] + (k // 4) * 16 + 16)


def magnet(mb, cx, cz, yf, k, size=0.036, depth=0.009, turn=0.0):
    """A fridge magnet on a door whose face is the plane y = yf (front -Y): its outline
    (MAGNET_SHAPES[k]) extruded `depth` off the door, a bevel round the face, the tile's art
    planar-mapped on it (the sides take the art's rim colour), turned `turn` radians on the door."""
    r = magnet_tile(k)
    pts = MAGNET_SHAPES[k]
    area = sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts)))
    if area < 0:
        pts = pts[::-1]
    ca, sa = math.cos(turn), math.sin(turn)
    ucx = sum(p[0] for p in pts) / len(pts)
    vcx = sum(p[1] for p in pts) / len(pts)

    def at(u, v, y):
        x, z = (u - 0.5) * size, (v - 0.5) * size
        return Vector((cx + x * ca - z * sa, y, cz + x * sa + z * ca))
    inner = [(ucx + (u - ucx) * 0.8, vcx + (v - vcx) * 0.8) for u, v in pts]
    yb, yf2, yt = yf - 0.0005, yf - depth, yf - depth - 0.0025
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        (u0, v0), (u1, v1) = pts[i], pts[j]
        (a0, b0), (a1, b1) = inner[i], inner[j]
        mb.quad([at(u0, v0, yb), at(u1, v1, yb), at(u1, v1, yf2), at(u0, v0, yf2)], r, [(u0, v0), (u1, v1), (u1, v1), (u0, v0)])
        mb.quad([at(u0, v0, yf2), at(u1, v1, yf2), at(a1, b1, yt), at(a0, b0, yt)], r, [(u0, v0), (u1, v1), (a1, b1), (a0, b0)])
        mb.quad([at(ucx, vcx, yt - 0.0005), at(a0, b0, yt), at(a1, b1, yt)], r, [(ucx, vcx), (a0, b0), (a1, b1)])


def fridge(mat_a, mat_b):
    """A rounded 1960s fridge, 0.58 x 0.62 x 1.42, door hinged on its left. Front -Y."""
    m = pk.PMesh(density=120)
    w, d, h = 0.58, 0.62, 1.42
    # the kick plinth, set back under the body (atlas A)
    m.box((0, 0.05, 0.03), (w - 0.06, d - 0.12, 0.06), A_DARK, skip=('-z',))
    ob = m.to_object('SM_PH_Fridge', mat_a)
    # the body and the doors are on atlas B: its own worn sides and top (ART r4 #6: they were the
    # flat cream A_ENAMEL tile), the collage base; built in a second mesh joined below
    mb = pk.PMesh(density=170)
    mb.box((0, 0.02, (h + 0.06) / 2), (w, d - 0.04, h - 0.06), {'+x': B_FRIDGE_SIDE, '-x': B_FRIDGE_SIDE, '+y': B_FRIDGE_SIDE, '+z': B_FRIDGE_TOP, '-z': B_SPARE},
           skip=('-y',), by_size=False)
    yf = -d / 2
    # upper door: the front panel (collage base), a rounded top edge band, a chrome handle
    mb.quad([Vector((-w / 2, yf, 0.6)), Vector((w / 2, yf, 0.6)), Vector((w / 2, yf, h - 0.03)), Vector((-w / 2, yf, h - 0.03))], B_FRIDGE)
    mb.quad([Vector((-w / 2, yf, h - 0.03)), Vector((w / 2, yf, h - 0.03)), Vector((w / 2, yf + 0.04, h)), Vector((-w / 2, yf + 0.04, h))], B_FRIDGE_LOW)
    mb.quad([Vector((-w / 2, yf, 0.08)), Vector((w / 2, yf, 0.08)), Vector((w / 2, yf, 0.58)), Vector((-w / 2, yf, 0.58))], B_FRIDGE_LOW)
    mb.quad([Vector((-w / 2, yf + 0.01, 0.58)), Vector((w / 2, yf + 0.01, 0.58)), Vector((w / 2, yf, 0.6)), Vector((-w / 2, yf, 0.6))], B_SPARE)
    mb.quad([Vector((-w / 2, yf + 0.02, 0.0)), Vector((w / 2, yf + 0.02, 0.0)), Vector((w / 2, yf, 0.08)), Vector((-w / 2, yf, 0.08))], B_SPARE)
    mb.box((w / 2 - 0.05, yf - 0.025, 0.95), (0.03, 0.03, 0.3), B_CUTLERY)
    # the collage: items as flat cards a few mm proud, held by magnets
    def card(cx, cz, cw, ch, r, lift=0.0065, tilt=0.0):
        ca, sa = math.cos(tilt), math.sin(tilt)
        du = Vector((ca, 0, sa)) * cw / 2
        dv = Vector((-sa, 0, ca)) * ch / 2
        o = Vector((cx, yf - lift, cz))
        mb.quad([o - du - dv, o + du - dv, o + du + dv, o - du + dv], r)
    def mag(cx, cz, k, size=0.036, turn=0.0):
        magnet(mb, cx, cz, yf, k, size=size, turn=turn)
    card(-0.12, 1.16, 0.15, 0.22, B_ROTA, tilt=0.03)           # the rota (top left)
    mag(-0.12, 1.26, 0, turn=0.2)
    card(0.12, 1.2, 0.18, 0.18, B_FLYER, tilt=-0.05)           # the Unity Night flyer
    mag(0.1, 1.28, 1, size=0.044, turn=-0.3)
    card(0.0, 0.88, 0.22, 0.165, B_DRAW_FAMILY, tilt=0.02)     # June's family drawing
    mag(-0.09, 0.95, 2, turn=0.1)
    mag(0.085, 0.955, 4, turn=-0.12)                           # J for June, on her drawing
    card(-0.17, 0.72, 0.1, 0.1, B_PHOTO, tilt=-0.12)           # the polaroid
    mag(-0.17, 0.77, 9, size=0.032)
    card(0.16, 0.7, 0.16, 0.12, B_DRAW_ROCKET, tilt=0.06)      # Milo's rocket kid
    mag(0.16, 0.75, 3, size=0.034, turn=0.08)                  # M for Milo, on his
    # stray magnets holding nothing
    for k, (x, z, t) in enumerate(((0.22, 1.05, 0.4), (-0.22, 1.0, -0.2), (0.05, 0.64, 0.1), (-0.05, 1.33, 0.0))):
        mag(x, z, (6, 11, 10, 5)[k], size=0.034, turn=t)
    obb = mb.to_object('SM_PH_Fridge_Door', mat_b)
    # join the door mesh into the fridge (two material slots)
    join(ob, obb)
    cols = pk.ucx('SM_PH_Fridge', [((0, 0, h / 2), (w, d, h))])
    return ob, cols


BADGE_W, BADGE_H = 0.088, 0.055


def badge(mat_b):
    """Peter's Depot 9 badge: a laminated card on a teal lanyard, the clip; pivot at the card's
    bottom centre, the face toward -Y. Hung on the fridge door by a magnet over the lanyard."""
    m = pk.PMesh(density=700)
    w, h = BADGE_W, BADGE_H
    # hung off true (it swung on the clip when the door shut): the card turns TILT about its clip,
    # standing a hair off the door at its foot (the laminate curls); a 4 x 3 grid so the hero
    # decal never swims under affine mapping
    TILT = math.radians(-5.5)
    ca, sa = math.cos(TILT), math.sin(TILT)
    pivot = Vector((0, 0, h))

    def card(u, v, y):
        x, z = -w / 2 + w * u, h * v - h
        return pivot + Vector((x * ca - z * sa, y - 0.0012 * (1 - v), x * sa + z * ca))
    m.grid(lambda u, v: card(u, v, -0.0015), 4, 3, B_BADGE)
    m.grid(lambda u, v: card(1 - u, v, 0.0), 1, 1, B_SPARE)
    # the clip, bent out from the card (a thumb has levered it), and the lanyard looping up to
    # the Halcyon magnet that holds it, the slack coiled beside the card
    m.box((0, -0.0045, h + 0.008), (0.014, 0.004, 0.017), B_CLIP, rot=pk.rot_xyz(-28, 0, 4))
    m.box((0, -0.0015, h + 0.002), (0.006, 0.003, 0.006), B_SPARE)
    pts = [Vector((0, -0.007, h + 0.016)), Vector((-0.02, -0.005, h + 0.06)), Vector((-0.012, -0.005, h + 0.11)), Vector((0.03, -0.005, h + 0.13)), Vector((0.07, -0.004, h + 0.09)), Vector((0.08, -0.004, h + 0.03)), Vector((0.06, -0.004, -0.01))]
    m.tube(pts, 0.004, 3, B_LANYARD, caps=False)
    magnet(m, 0.01, h + 0.125, 0.0, 7, size=0.038, depth=0.011, turn=0.15)
    ob = m.to_object('SM_PH_Depot9Badge', mat_b)
    return ob, []


def dining_table(mat_a, mat_b):
    m = pk.PMesh(density=120)
    w, d, h = 1.5, 0.86, 0.74
    # the top's own +y face is left out: the oilcloth is the table's top surface (a
    # cloth 2 mm over a kept top face z-fought in sweeping wedges under the vertex snap)
    gbox(m, (0, h - 0.025, 0), (w, 0.05, d), A_WOOD, skip=('+y',))
    for sx in (-1, 1):
        for sz in (-1, 1):
            gbox(m, (sx * (w / 2 - 0.06), (h - 0.05) / 2, sz * (d / 2 - 0.06)), (0.05, h - 0.05, 0.05), A_WOOD, skip=('-y',), seed=sx + sz * 3)
    gbox(m, (0, h - 0.09, 0), (w - 0.1, 0.08, d - 0.1), A_WOOD, skip=('+y',))
    ob = m.to_object('SM_PH_DiningTable', mat_a)
    mb = pk.PMesh(density=200)
    # the oilcloth over the top, hanging a little over the edges
    tiled_b = lambda: None  # noqa: E731
    cw, cd = w + 0.08, d + 0.08
    yy = h
    mb.grid(lambda u, v: TR(-cw / 2 + cw * u, yy, cd / 2 - cd * v), 4, 2, B_CLOTH)
    for sz in (-1, 1):
        q = [TR(-cw / 2, yy, sz * cd / 2), TR(cw / 2, yy, sz * cd / 2), TR(cw / 2, yy - 0.09, sz * (cd / 2 + 0.005)), TR(-cw / 2, yy - 0.09, sz * (cd / 2 + 0.005))]
        mb.quad(q if sz > 0 else q[::-1], B_CLOTH)
    for sx in (-1, 1):
        q = [TR(sx * cw / 2, yy, -cd / 2), TR(sx * cw / 2, yy, cd / 2), TR(sx * (cw / 2 + 0.005), yy - 0.09, cd / 2), TR(sx * (cw / 2 + 0.005), yy - 0.09, -cd / 2)]
        mb.quad(q if sx < 0 else q[::-1], B_CLOTH)
    # cutlery at five places, glasses, salt and pepper, a pot stand in the middle
    places = [(-0.5, 0.3), (0.0, 0.3), (0.5, 0.3), (-0.5, -0.3), (0.5, -0.3)]
    for k, (x, z) in enumerate(places):
        for dx in (-0.14, 0.14):
            gbox(mb, (x + dx, yy + 0.004, z), (0.018, 0.006, 0.18), B_CUTLERY, seed=k)
        mb.cyl(TR(x + 0.17, yy, z - 0.12 * (1 if z > 0 else -1)), TR(x + 0.17, yy + 0.11, z - 0.12 * (1 if z > 0 else -1)), 0.032, 7, B_GLASS)
    mb.cyl(TR(0.0, yy, 0.0), TR(0.0, yy + 0.012, 0.0), 0.11, 8, B_CLOTH)
    mb.cyl(TR(-0.2, yy, -0.02), TR(-0.2, yy + 0.08, -0.02), 0.02, 6, B_CUTLERY)
    mb.cyl(TR(-0.15, yy, 0.03), TR(-0.15, yy + 0.08, 0.03), 0.02, 6, B_MAGNETS)
    obb = mb.to_object('SM_PH_DiningTable_Cloth', mat_b)
    join(ob, obb)
    cols = pk.ucx('SM_PH_DiningTable', [gucx((0, h / 2, 0), (w, h, d))])
    return ob, cols


def dining_chair(mat):
    m = pk.PMesh(density=150)
    s = 0.45
    gbox(m, (0, s - 0.02, 0), (0.42, 0.035, 0.4), A_WOOD)
    for sx in (-1, 1):
        for sz in (-1, 1):
            gbox(m, (sx * 0.18, (s - 0.02) / 2, sz * 0.17), (0.035, s - 0.02, 0.035), A_WOOD, skip=('-y',), seed=sx + 2 * sz)
    # the back (toward -z in game = +y in Blender, behind the sitter), spindles, a rail; the
    # posts stop inside the rail, the rail stands a centimetre proud of them all round
    for sx in (-1, 1):
        gbox(m, (sx * 0.18, s + 0.225, -0.18), (0.035, 0.45, 0.035), A_WOOD, seed=sx)
    gbox(m, (0, s + 0.45, -0.18), (0.42, 0.07, 0.05), A_WOOD)
    for k in range(3):
        gbox(m, (-0.08 + k * 0.08, s + 0.22, -0.18), (0.018, 0.38, 0.018), A_WOOD, seed=k)
    gbox(m, (0, s + 0.005, 0.02), (0.36, 0.03, 0.34), A_SOFA)  # a flat cushion (its underside sunk into the seat)
    ob = m.to_object('SM_PH_DiningChair', mat)
    cols = pk.ucx('SM_PH_DiningChair', [gucx((0, s / 2, 0), (0.42, s, 0.4)), gucx((0, s + 0.25, -0.18), (0.42, 0.5, 0.05))])
    return ob, cols


def sofa(mat):
    m = pk.PMesh(density=60)
    w, d = 1.9, 0.86
    gbox(m, (0, 0.24, 0.02), (w, 0.3, d - 0.04), A_SOFA)                       # base
    gbox(m, (0, 0.05, 0.02), (w - 0.06, 0.1, d - 0.1), A_DARK, skip=('+y',))   # kick
    for k in range(3):  # seat cushions, sagging in the middle one (Peter's seat)
        sag = 0.03 if k == 1 else 0.0
        gbox(m, (-0.58 + k * 0.58, 0.46 - sag, 0.08), (0.56, 0.14, 0.62), A_SOFA, seed=k)
    gbox(m, (0, 0.62, -0.32), (w - 0.02, 0.62, 0.22), A_SOFA)                  # back (between the arms)
    for k in range(3):
        gbox(m, (-0.58 + k * 0.58, 0.74, -0.18), (0.54, 0.36, 0.12), A_SOFA, seed=k + 5)
    for sx in (-1, 1):
        gbox(m, (sx * (w / 2 - 0.095), 0.48, 0.03), (0.21, 0.3, d - 0.03), A_SOFA, seed=sx + 10)  # arms (1 cm proud: no shared faces)
    # a crocheted throw over one arm, a cushion with a dent
    gbox(m, (-(w / 2 - 0.1), 0.65, 0.0), (0.24, 0.03, 0.6), A_CURTAIN)
    gbox(m, (0.66, 0.62, -0.08), (0.36, 0.3, 0.12), A_CURTAIN, rot_y=-12)
    ob = m.to_object('SM_PH_Sofa', mat)
    cols = pk.ucx('SM_PH_Sofa', [gucx((0, 0.27, 0.02), (w, 0.54, d - 0.04)), gucx((0, 0.62, -0.32), (w, 0.62, 0.22))])
    return ob, cols


def armchair(mat):
    m = pk.PMesh(density=60)
    w, d = 0.86, 0.84
    gbox(m, (0, 0.24, 0.02), (w, 0.3, d - 0.04), A_SOFA)
    gbox(m, (0, 0.46, 0.08), (0.5, 0.13, 0.6), A_SOFA)
    gbox(m, (0, 0.64, -0.31), (w - 0.02, 0.66, 0.2), A_SOFA)
    for sx in (-1, 1):
        gbox(m, (sx * (w / 2 - 0.085), 0.48, 0.03), (0.19, 0.3, d - 0.03), A_SOFA, seed=sx)
    # a newspaper folded on the seat
    gbox(m, (0.05, 0.532, 0.1), (0.3, 0.012, 0.22), A_NET, rot_y=14)
    ob = m.to_object('SM_PH_Armchair', mat)
    cols = pk.ucx('SM_PH_Armchair', [gucx((0, 0.3, 0.0), (w, 0.6, d))])
    return ob, cols


def tv_cabinet(mat, emat, coll):
    m = pk.PMesh(density=150)
    w, d, h = 1.0, 0.42, 0.55
    gbox(m, (0, h / 2, 0), (w, h, d), A_WOOD)
    gbox(m, (-0.25, h / 2, d / 2 + 0.005), (0.46, h - 0.08, 0.01), A_CABINET, skip=('-z',))
    gbox(m, (0.25, h / 2, d / 2 + 0.005), (0.46, h - 0.08, 0.01), A_CABINET, skip=('-z',))
    # Phase 8 (2017): the family's flat-screen on its stand at the cabinet's front edge (it was a
    # 22-inch tube set in a wood-effect cabinet). The picture (emit_screen) keeps the tube's rect
    # and plane, pillarboxed in the 16:9 glass, so the scene's light and programme are unchanged.
    ty = h
    sw, sh = 0.4, 0.31
    cx = -0.07
    zc = -0.02 + 0.46 / 2 + 0.0125          # the picture's plane (the old tube's glass)
    gw, gh = 0.56, sh                        # the 16:9 glass (the picture fills its height)
    bz, T = 0.014, 0.038
    pw, ph = gw + 2 * bz, gh + 2 * bz + 0.012
    pc = ty + 0.07 + sh / 2                  # the picture's centre height
    gbox(m, (cx, pc - 0.006, zc - 0.001 - T / 2), (pw, ph, T), A_DARK, skip=('+z',))
    # the glass either side of the picture, in the picture's own plane (the slab's front face is cut:
    # nothing lies behind the picture to shimmer through it)
    bar = (gw - sw) / 2
    for sgn in (-1, 1):
        gbox(m, (cx + sgn * (sw / 2 + bar / 2), pc, zc - 0.001), (bar, gh, 0.002), A_DARK, skip=('-z',))
    gbox(m, (cx, pc - 0.03, zc - T - 0.018), (pw * 0.6, ph * 0.55, 0.036), A_DARK, skip=('+z',))
    for (dx, dy, w_, h_) in ((0, gh / 2 + bz / 2, pw, bz), (0, -gh / 2 - (bz + 0.012) / 2, pw, bz + 0.012), (-gw / 2 - bz / 2, 0, bz, gh), (gw / 2 + bz / 2, 0, bz, gh)):
        gbox(m, (cx + dx, pc + dy, zc + 0.003), (w_, h_, 0.008), A_GLOSS, skip=('-z',))
    gbox(m, (cx, ty + 0.045, zc - T - 0.012), (0.09, 0.09, 0.024), A_DARK)
    gbox(m, (cx, ty + 0.006, zc - 0.09), (0.34, 0.012, 0.2), A_DARK, skip=('-y',))
    # the doily, the framed photo and the china dog keep their place on the cabinet's top, beside the set
    gbox(m, (0.37, ty + 0.005, -0.04), (0.2, 0.01, 0.24), A_NET)
    gbox(m, (0.36, ty + 0.08, -0.08), (0.1, 0.14, 0.02), A_GLOSS, rot_y=-14)
    gbox(m, (0.4, ty + 0.06, 0.06), (0.06, 0.11, 0.1), A_ENAMEL)
    # video tapes on the shelf below (nobody has thrown them out)
    for k in range(4):
        gbox(m, (0.12 + k * 0.03, 0.15, 0.08), (0.025, 0.19, 0.11), A_DARK, seed=k)
    ob = m.to_object('SM_PH_TVCabinet', mat, coll)
    # the screen (emissive): flat, one cell
    e = pk.PMesh(density=200)
    e.grid(lambda u, v: TR(cx - sw / 2 + sw * u, ty + 0.07 + sh * v, zc), 1, 1, A_TVSCREEN)
    es = e.to_object('emit_screen', emat, coll)
    es.parent = ob
    socket('SOCKET_Light', TR(cx, ty + 0.07 + sh / 2, zc + 0.15), ob, coll)
    cols = pk.ucx('SM_PH_TVCabinet', [gucx((0, h / 2, 0), (w, h, d)), gucx((cx, ty + (pc + ph / 2 - ty) / 2, zc - 0.08), (pw, pc + ph / 2 - ty, 0.2))])
    return ob, [es], cols


def pendant_shade(mat, emat, coll):
    """A fabric drum shade on a flex from a ceiling rose. Pivot at the ceiling (top centre)."""
    m = pk.PMesh(density=200)
    drop = 0.6
    m.cyl((0, 0, 0), (0, 0, -0.025), 0.05, 8, A_GLOSS)
    m.box((0, 0, -0.025 - (drop - 0.08) / 2), (0.007, 0.007, drop - 0.08), A_FLEX, by_size=False)
    m.cyl((0, 0, -drop + 0.06), (0, 0, -drop + 0.02), 0.018, 6, A_DARK)
    lathe(m, [(0.17, -drop + 0.1), (0.2, -drop - 0.12)], 12, A_SHADE)
    ob = m.to_object('SM_PH_PendantShade', mat, coll)
    e = pk.PMesh(density=200)
    c = -drop - 0.02
    lathe(e, [(0.016, c + 0.04), (0.035, c + 0.01), (0.04, c - 0.02), (0.028, c - 0.045), (0.01, c - 0.055)], 8, A_BULB, cap_bottom=True)
    eb = e.to_object('emit_bulb', emat, coll)
    eb.parent = ob
    socket('SOCKET_Light', (0, 0, c - 0.02), ob, coll)
    return ob, [eb], []


def floor_lamp(mat, emat, coll):
    m = pk.PMesh(density=200)
    m.cyl((0, 0, 0), (0, 0, 0.03), 0.16, 10, A_WOOD, r1=0.14)
    m.cyl((0, 0, 0.03), (0, 0, 1.38), 0.016, 6, A_WOOD)
    ob = m.to_object('SM_PH_FloorLamp', mat, coll)
    e = pk.PMesh(density=200)
    # the pleated shade glows from inside: it is the emissive part (outside and in)
    prof = [(0.12, 1.62), (0.22, 1.36)]
    sides = 14
    for i in range(sides):
        a0, a1 = 2 * math.pi * i / sides, 2 * math.pi * (i + 1) / sides
        r_out = 1.0 if i % 2 == 0 else 0.93
        q = [Vector((math.cos(a0) * prof[1][0] * r_out, math.sin(a0) * prof[1][0] * r_out, prof[1][1])), Vector((math.cos(a1) * prof[1][0], math.sin(a1) * prof[1][0], prof[1][1])),
             Vector((math.cos(a1) * prof[0][0], math.sin(a1) * prof[0][0], prof[0][1])), Vector((math.cos(a0) * prof[0][0] * r_out, math.sin(a0) * prof[0][0] * r_out, prof[0][1]))]
        e.quad(q, A_SHADE, [(i / sides, 0), ((i + 1) / sides, 0), ((i + 1) / sides, 1), (i / sides, 1)])
        e.quad(q[::-1], A_SHADE)
    es = e.to_object('emit_shade', emat, coll)
    es.parent = ob
    socket('SOCKET_Light', (0, 0, 1.45), ob, coll)
    cols = pk.ucx('SM_PH_FloorLamp', [((0, 0, 0.7), (0.3, 0.3, 1.4))])
    return ob, [es], cols


def window(mat, emat, coll):
    """A sash window to fit a 1.1 x 1.2 m opening (scaled to the opening), frame flush with the
    inner wall face; net curtain, drawn-back curtains under a pelmet. Pivot at the sill's centre on the
    wall's inner face; the room is toward -Y (Blender)."""
    m = pk.PMesh(density=150)
    w, h = 1.1, 1.2
    t = 0.05
    yb = 0.1  # the glass sits 10 cm into the reveal
    for x in (-w / 2 + t / 2, w / 2 - t / 2):
        m.box((x, yb, h / 2), (t, 0.08, h), A_GLOSS)
    for z in (t / 2, h - t / 2, h / 2):
        m.box((0, yb, z), (w - 2 * t, 0.08 if z != h / 2 else 0.1, t), A_GLOSS)
    m.box((0, yb - 0.01, h * 0.75), (0.02, 0.05, h / 2 - t), A_GLOSS)  # the glazing bar (inside the rails' faces)
    # the net: a half-height veil over the lower sash, sagging on its wire
    # (its wire under the meeting rail: the veil never runs up behind the rail's face)
    m.grid(lambda u, v: Vector((-w / 2 + t + (w - 2 * t) * u, yb - 0.05, t + (h / 2 - 1.5 * t - 0.012) * v + 0.01 * math.sin(math.pi * u))), 3, 1, A_NET)
    # curtains drawn back to each side, a pole over the top
    for sx in (-1, 1):
        for k in range(3):
            x = sx * (w / 2 + 0.06 + k * 0.06)
            m.box((x, -0.06 - 0.02 * (k % 2), h / 2 + 0.05), (0.07, 0.05, h + 0.32), A_CURTAIN, seed=k + (3 if sx > 0 else 0))
    # a pelmet board over the curtains' heads (ART r10 #7: the 14 mm pole was under a pixel from
    # across the room and crawled under the vertex snap; a 16 cm board with its end returns
    # reads solid at 320 x 240), its bead along the foot
    m.box((0, -0.11, h + 0.25), (w + 0.66, 0.07, 0.16), A_WOOD)
    m.box((0, -0.15, h + 0.17), (w + 0.70, 0.03, 0.02), A_WOOD)
    ob = m.to_object('SM_PH_Window', mat, coll)
    e = pk.PMesh(density=100)
    e.grid(lambda u, v: Vector((-w / 2 + t + (w - 2 * t) * u, yb + 0.02, t + (h - 2 * t) * v)), 2, 2, A_SKY)
    eg = e.to_object('emit_glass', emat, coll)
    eg.parent = ob
    socket('SOCKET_Light', (0, -0.3, h / 2), ob, coll)
    return ob, [eg], []


def door(mat, emat, coll, name, glazed=False):
    """A panel door 0.85 x 2.02, closed, in its frame line; front -Y. Pivot at the base centre."""
    m = pk.PMesh(density=60)
    w, h, t = 0.85, 2.02, 0.045
    m.box((0, 0, h / 2), (w, t, h), {'+x': A_GLOSS, '-x': A_GLOSS, '+z': A_GLOSS, '-z': A_GLOSS}, skip=('+y', '-y'), by_size=False)
    # the two faces as 3 x 6 grids: a 2 m slab seen from a step away is one big affine quad
    # otherwise, its panels sheared along the diagonal (ART r7: the front door at the spawn)
    m.grid(lambda u, v: Vector((-w / 2 + w * u, -t / 2, h * v)), 3, 6, A_DOOR)
    m.grid(lambda u, v: Vector((w / 2 - w * u, t / 2, h * v)), 3, 6, A_DOOR)
    # handle, a key in the lock, a letter plate or a kid's drawing
    m.box((w / 2 - 0.08, -t / 2 - 0.03, 1.0), (0.11, 0.02, 0.02), A_CHROME)
    m.box((w / 2 - 0.08, t / 2 + 0.03, 1.0), (0.11, 0.02, 0.02), A_CHROME)
    m.box((w / 2 - 0.08, -t / 2 - 0.004, 0.94), (0.03, 0.008, 0.07), A_CHROME)
    emits = []
    if glazed:
        # the upper half is glass in a wired frame: a 2 x 2 pane, a curtain behind it
        m.box((0, -t / 2 - 0.003, 1.55), (0.6, 0.006, 0.66), A_GLOSS)
        e = pk.PMesh(density=100)
        # (1 cm proud of the frame: at 4 mm the snapped pane z-fought its frame in halves)
        e.grid(lambda u, v: Vector((-0.27 + 0.54 * u, -t / 2 - 0.012, 1.25 + 0.6 * v)), 2, 2, A_SKY)
        ep = e.to_object('emit_pane', emat, coll)
        emits.append(ep)
        m.box((0, -t / 2 - 0.016, 1.55), (0.02, 0.006, 0.6), A_GLOSS)
        m.box((0, -t / 2 - 0.016, 1.55), (0.54, 0.006, 0.02), A_GLOSS)
    ob = m.to_object(name, mat, coll)
    for e in emits:
        e.parent = ob
    cols = pk.ucx(name, [((0, 0, h / 2), (w, t + 0.04, h))])
    return ob, emits, cols


def plate_stack(mat_b):
    m = pk.PMesh(density=300)
    for k in range(5):
        z = k * 0.018
        m.cyl((0, 0, z), (0, 0, z + 0.006), 0.115, 10, B_PLATE, r1=0.125, cap_r=B_PLATE)
        m.cyl((0, 0, z + 0.006), (0, 0, z + 0.018), 0.125, 10, B_PLATE, r1=0.13, caps=False)
    ob = m.to_object('SM_PH_PlateStack', mat_b)
    return ob, []


def plate(mat_b):
    m = pk.PMesh(density=300)
    m.cyl((0, 0, 0), (0, 0, 0.008), 0.115, 10, B_PLATE, r1=0.125, cap_r=B_PLATE)
    m.cyl((0, 0, 0.008), (0, 0, 0.02), 0.125, 10, B_PLATE, r1=0.132, caps=False)
    ob = m.to_object('SM_PH_Plate', mat_b)
    return ob, []


def squash_jug(mat_b):
    m = pk.PMesh(density=300)
    # ART r10 #5: 12 sides (an 8-sided jug read as a crayon box in the hand), the profile with a
    # lip and a pressed shoulder; B_JUG paints the squash, the meniscus and the empty glass
    lathe(m, [(0.047, 0.222), (0.05, 0.215), (0.06, 0.2), (0.066, 0.16), (0.066, 0.06), (0.062, 0.02), (0.055, 0.0)], 12, B_JUG, cap_bottom=True, cap_top=True)
    m.tube([Vector((0, 0.06, 0.18)), Vector((0, 0.1, 0.16)), Vector((0, 0.1, 0.06)), Vector((0, 0.062, 0.04))], 0.008, 4, B_GLASS, caps=False)
    ob = m.to_object('SM_PH_SquashJug', mat_b)
    return ob, []


def star_sticker(mat_b, emat_b, coll):
    """June's gold star: a 7 cm foil star (emit_glint: the scene glints it, slowly) set
    in a 10 cm paper rosette, the card 8 mm thick so it stands off whatever it is stuck on (a
    sticker flat on a door z-fights it under the vertex snap). Pivot: the card's foot on the
    surface; the face toward -Y; the star's centre 5 cm up."""
    m = pk.PMesh(density=300)
    R0, R1, RC, T = 0.035, 0.015, 0.05, 0.008
    c = Vector((0, -T, RC))
    star, ring = [], []
    for k in range(10):
        a = math.pi / 2 + k * math.pi / 5
        r = R0 if k % 2 == 0 else R1
        star.append(c + Vector((math.cos(a) * r, 0, math.sin(a) * r)))
        ring.append(c + Vector((math.cos(a) * RC, 0, math.sin(a) * RC)))
    pr = B_PAPER

    def uv(p):
        return (0.5 + (p.x - c.x) / (2 * RC), 0.5 + (p.z - c.z) / (2 * RC))
    # the card's face: a quad from each star edge out to the rosette's rim (coplanar with the
    # foil, never under it)
    for k in range(10):
        j = (k + 1) % 10
        m.quad([star[k], ring[k], ring[j], star[j]], pr, [uv(star[k]), uv(ring[k]), uv(ring[j]), uv(star[j])])
    # its edge back to the surface
    for k in range(10):
        j = (k + 1) % 10
        a, b = ring[k], ring[j]
        m.quad([a, a + Vector((0, T, 0)), b + Vector((0, T, 0)), b], pr, [(0, 0), (0, 0.15), (1, 0.15), (1, 0)])
    ob = m.to_object('SM_PH_StarSticker', mat_b, coll)
    e = pk.PMesh(density=300)
    for k in range(10):
        a, b = star[k], star[(k + 1) % 10]
        ua = (0.5 + (a.x - c.x) / (2 * R0), 0.5 + (a.z - c.z) / (2 * R0))
        ub = (0.5 + (b.x - c.x) / (2 * R0), 0.5 + (b.z - c.z) / (2 * R0))
        e.quad([c, a, b], B_STAR, [(0.5, 0.5), ua, ub])
    eg = e.to_object('emit_glint', emat_b, coll)
    eg.parent = ob
    return ob, [eg], []


# ---------------------------------------------------------------------------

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
    bpy.ops.wm.read_factory_settings(use_empty=True)
    img_a = paint_a(os.path.join(ROOT, 'art/textures/T_PeterHome_D.png'))
    img_b = paint_b(os.path.join(ROOT, 'art/textures/T_PeterHomeProps_D.png'))
    img_h = hall.paint_hall(hall.ATLAS_H)  # the wallpaper's wear (reads T_PeterHome_D, just saved)
    mat_a = pk.make_material('M_PeterHome', img_a)
    mat_b = pk.make_material('M_PeterHomeProps', img_b)
    mat_h = pk.make_material('M_PeterHall', img_h)
    img_g = paint_grime(os.path.join(ROOT, 'art/textures/T_PeterGrime_D.png'))
    mat_g = pk.make_material('M_PeterGrime', img_g)
    # alpha clip (glTF alphaMode MASK): the grime's dithered coverage through "greater than 0.5"
    nt = mat_g.node_tree
    gtex = [n for n in nt.nodes if n.type == 'TEX_IMAGE'][0]
    gt = nt.nodes.new('ShaderNodeMath')
    gt.operation = 'GREATER_THAN'
    gt.inputs[1].default_value = 0.5
    nt.links.new(gtex.outputs['Alpha'], gt.inputs[0])
    nt.links.new(gt.outputs[0], nt.nodes.get('Principled BSDF').inputs['Alpha'])
    emat = pk.make_material('M_PeterHome_Emit', img_a)
    bsdf = emat.node_tree.nodes.get('Principled BSDF')
    tex = [n for n in emat.node_tree.nodes if n.type == 'TEX_IMAGE'][0]
    emat.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Emission Color'])
    bsdf.inputs['Emission Strength'].default_value = 1.0
    coll = bpy.context.scene.collection
    # an emissive twin of the props atlas (June's star foil: emit_glint)
    emat_b = pk.make_material('M_PeterHomeProps_Emit', img_b)
    bsdf_b = emat_b.node_tree.nodes.get('Principled BSDF')
    tex_b = [n for n in emat_b.node_tree.nodes if n.type == 'TEX_IMAGE'][0]
    emat_b.node_tree.links.new(tex_b.outputs['Color'], bsdf_b.inputs['Emission Color'])
    bsdf_b.inputs['Emission Strength'].default_value = 1.0

    level = [shell(mat_a, mat_b, mat_h, mat_g), lino(mat_a), kitchen(mat_a), yard(mat_a), city(mat_a), kids_corner(mat_b)]
    props2 = [rug(mat_a), fridge(mat_a, mat_b), badge(mat_b), dining_table(mat_a, mat_b), dining_chair(mat_a), sofa(mat_a), armchair(mat_a),
              plate_stack(mat_b), plate(mat_b), squash_jug(mat_b)]
    props3 = [tv_cabinet(mat_a, emat, coll), pendant_shade(mat_a, emat, coll), floor_lamp(mat_a, emat, coll), window(mat_a, emat, coll),
              door(mat_a, emat, coll, 'SM_PH_DoorFront'), door(mat_a, emat, coll, 'SM_PH_DoorBack', glazed=True), door(mat_a, emat, coll, 'SM_PH_DoorInner'),
              star_sticker(mat_b, emat_b, coll)]
    built = [(ob, [], cols) for ob, cols in level + props2] + props3

    level_names = {'SM_PH_Shell', 'SM_PH_Lino', 'SM_PH_Kitchen', 'SM_PH_Yard', 'SM_PH_City', 'SM_PH_KidsCorner'}
    shell_ob = built[0][0]
    for ob, emits, cols in built:
        for c in cols:
            c.hide_render = True
    for ob, emits, cols in built:
        if ob.name == 'SM_PH_City':
            pk.white_col(ob)
        elif ob.name in level_names:
            occ = (shell_ob,) if ob is not shell_ob else ()
            pk.bake_ao(ob, occluders=occ, planes=(), samples=24, distance=0.35, strength=0.8, lift=0.3)
        elif ob.name in ('SM_PH_Depot9Badge', 'SM_PH_StarSticker', 'SM_PH_Plate', 'SM_PH_PlateStack', 'SM_PH_Rug'):
            pk.white_col(ob)
        else:
            pk.bake_ao(ob, occluders=tuple(emits), planes=((0.0, 1),), samples=32, distance=0.2, strength=0.75, lift=0.32)
        for e in emits:
            pk.white_col(e)

    # Blender names are unique per file: each prop's emit_/SOCKET_ children are exported
    # under their plain names (emit_glass, SOCKET_Light), the others parked meanwhile
    kids = [c for ob, _, _ in built for c in ob.children]
    base = {c: c.name.split('.')[0] for c in kids}
    tally = 0
    for ob, emits, cols in built:
        mine = list(ob.children)
        for i, c in enumerate(kids):
            c.name = f'parked_{i}'
        for c in mine:
            c.name = base[c]
        socks = [c for c in mine if c.type == 'EMPTY']
        objs = [ob, *emits, *cols, *socks]
        for c in cols:
            c.hide_render = False
        tris = sum(len(p.vertices) - 2 for o in [ob, *emits] for p in o.data.polygons)
        tally += tris
        print(f'{ob.name}: {tris} tris, {len(emits)} emit, {len(cols)} UCX, sockets {[s.name for s in socks]}')
        export_glb(os.path.join(ROOT, f'public/assets/models/props/{ob.name}.glb'), objs)
        pk.export_fbx(os.path.join(ROOT, f'art/export/unreal/props/{ob.name}.fbx'), objs, ob.name, empties=bool(socks))
    print(f'total {tally} tris (each prop once)')
    for c in kids:
        c.name = f'{base[c]}_{c.parent.name}'
    img_a.filepath = '//../textures/T_PeterHome_D.png'
    img_b.filepath = '//../textures/T_PeterHomeProps_D.png'
    img_h.filepath = '//../textures/T_PeterHall_D.png'
    img_g.filepath = '//../textures/T_PeterGrime_D.png'
    os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art/source/SM_PeterHome.blend'), relative_remap=True)


if __name__ == '__main__':
    main()
