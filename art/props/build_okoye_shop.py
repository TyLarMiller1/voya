"""
Okoye's Repair: the shop interior set (scene 1.2; it returns in 2.3, 2.5 and the chase's
end at Okoye's door).

    <blender python> art/props/build_okoye_shop.py

A cramped electronics repair shop on Main Street, by day. Built from code as one kit on
one 256 px atlas (T_OkoyeShop_D, M_OkoyeShop), every piece an SM_ static mesh with
UCX_ collision, AO baked into vertex colour:

  level kit, authored in ROOM space (pivot = the shop floor's centre; place at the origin):
    SM_ShopShell         floor (faded lino, a worn path from the door to the counter),
                         walls (green-painted boards to the dado, nicotine plaster above),
                         ceiling (a water stain over the suits), skirting, dado rail,
                         cornice, the reveals of the window and both doors
    SM_ShopWindow        the shop window (three lights under a transom) and the display
                         bay behind it: felt, radios and a TV with their backs to the
                         shop, the sun-bleached REPAIRS card. `emit_glass`: the panes
    SM_ShopFrontDoor     the street door, closed: glazed top (`emit_glass`, a grimy pane:
                         R_PANE), OKOYE'S REPAIRS in gold leaf on the street side (backwards
                         from in here), letterbox, the hanging card (SORRY, CLOSED to the
                         shop), the shop bell on its coiled spring bracket
    SM_ShopBackDoor      the door to the back workshop (used in 2.3): panelled, frosted
                         WORKSHOP glass, a hasp and padlock, Okoye's coat on a hook
  props, pivot at the base centre, front -Y (three.js +Z):
    SM_ShopCounter       4.0 m: a glass-fronted case of valves at its west end, panelled
                         front, the bell, the till, a receipt spike, a rubber mat, tea
    SM_ShelfTVs          steel shelving, 1.8 m: old sets waiting, repair tags, cartons
    SM_ShelfRadios       the same shelving at 1.2 m: radios, valves, a coil of flex
    SM_TVStack           cartons and two sets stacked by the counter's open end
    SM_Workbench         3.0 m bench: scarred top, pegboard of tools, parts drawers,
                         multimeter, solder, a tray of parts (the soldering station:
                         SM_SolderStation in build_shop_clutter.py)
    SM_BenchLamp         an anglepoise clamped to the bench (`emit_bulb`, SOCKET_Light)
    (SM_Oscilloscope and SM_ScopeKnob, the bench scope the minigame is framed on: their
                         own 128 px atlas in build_scope.py; oscilloscope() and scope_knob()
                         here are the round-1 versions, no longer exported, and R_SCOPE is
                         left unused in this atlas)
    SM_SuitChestUnit     Mrs. Adeyemi's suit: the chest screen unit with its cracked glass
                         (`emit_screen`: dark glass in the atlas; the game swaps in the
                         static when it switches itself on), straps, a repair tag
    (SM_SuitRack, the rail of suits waiting: build_shop_clutter.py; suit_rack() here is
                         the round-1 version, no longer exported)
    SM_Radio             the bakelite radio murmuring the broadcast (`emit_dial`)
    SM_FramedPhoto       Okoye and a friend in homemade TV rigs, years ago
    SM_Calendar          a garage calendar, days crossed off; SM_WallClock; SM_Stool

Coordinates: metres; room-space pieces are written in the game's frame through TR()
(three.js x, y, z = Blender x, z, -y). Storefront (for the street kit, three.js):
the shop interior is x -3..3, z -3.5..3.5 (front wall inner face z = 3.5, 0.2 m thick:
outer face z = 3.7), ceiling 2.9; window opening x -2.7..0.9, sill 0.75, head 2.35;
street door opening x 1.35..2.35 (centre 1.85), 2.15 high, leaf hung on the east jamb.

Writes art/textures/T_OkoyeShop_D.png, public/assets/models/props/SM_*.glb,
art/export/unreal/props/SM_*.fbx (read back by charkit.assert_fbx_unreal_prop) and
art/source/SM_OkoyeShop.blend.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402
import propkit as pk  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
N = 256

# room
RX, RZ, H = 3.0, 3.5, 2.9
WIN = (-2.7, 0.9, 0.75, 2.35)      # x0, x1, sill, head
WIN_TRANSOM = 2.02                 # the transom's centre line
WIN_PIECE = 0.6                    # the window's bars are cut into pieces no longer than this
FDOOR = (1.35, 2.35, 2.15)         # x0, x1, head
BDOOR = (1.6, 2.5, 2.1)
FRONT_T = 0.2
DADO = 1.0
# shell overlap (m): every face of the shell runs this far past each join (walls below the
# floor, above the ceiling and past the corners; floor and ceiling under/over the walls;
# reveals into the wall), so a seam opened by the vertex snap shows the shell, never the sky
OVER = 0.1
# the backing faces inside the front (0.2) and back (0.12) walls, this deep behind the room face:
# a crack along a reveal shows the inside of the wall
BACKING = (0.08, 0.06)
BACK_IN = 0.02
BEHIND = 0.05


def TR(x, y, z):
    """The game's frame (three.js: Y up, +Z out to the street) -> Blender (Z up)."""
    return Vector((x, -z, y))


# ---------------------------------------------------------------------------
# atlas regions (x0, y0, x1, y1; y up)
# ---------------------------------------------------------------------------
R_FLOOR = (0, 192, 64, 256)
R_WALL = (64, 192, 128, 256)
R_WAINS = (128, 192, 192, 256)
R_CEIL = (192, 192, 256, 256)
R_WOOD = (0, 160, 64, 192)
R_PANEL = (0, 128, 64, 160)
R_BENCH = (64, 128, 128, 192)
R_FLOOR_WORN = (128, 128, 192, 192)
R_CEIL_STAIN = (192, 128, 256, 192)
R_TV1 = (0, 96, 32, 128)
R_TV2 = (32, 96, 64, 128)
R_RADIO = (64, 96, 96, 128)
R_SCOPE = (96, 96, 144, 128)     # round-1 scope face (unused): its space now holds the two below
R_PANE = (96, 96, 120, 128)       # window and door glass: a grimy pane (the game's glass material reads it)
R_CARD = (120, 114, 144, 128)     # the door's hanging card, the side that faces the shop: SORRY, CLOSED
R_DRAWERS = (144, 96, 192, 128)
R_PEG = (192, 96, 224, 128)
R_PCB = (224, 96, 256, 128)
R_TVSIDE = (0, 64, 32, 96)
R_GREY = (32, 64, 64, 96)
R_BAKE = (64, 64, 96, 96)
R_HOUSING = (96, 64, 128, 96)
R_SCRDARK = (128, 64, 160, 96)
R_SCRCRACK = (160, 64, 192, 96)
R_METAL = (192, 80, 224, 96)
R_DARKM = (192, 64, 224, 80)
R_BOX = (224, 64, 256, 96)
R_PHOTO = (0, 32, 32, 64)
R_CAL = (32, 32, 64, 64)
R_CLOCK = (64, 32, 96, 64)
R_DGLASS = (96, 32, 128, 64)
R_SIGN = (128, 48, 160, 64)
R_NOTICE = (128, 32, 144, 48)
R_COAT = (144, 32, 160, 48)
R_FELT = (160, 32, 192, 48)
R_VALVES = (160, 48, 192, 64)
R_DOORP = (192, 32, 224, 64)
R_CASEGL = (224, 32, 256, 64)
R_STRAP = (0, 0, 32, 16)
R_TAG = (0, 16, 16, 32)
R_PAPER = (16, 16, 32, 32)
R_MUG = (32, 0, 48, 16)
R_BRASS = (48, 0, 64, 16)
R_CABLE = (32, 16, 64, 32)
R_DIAL = (64, 0, 96, 16)
R_KEYS = (64, 16, 96, 32)
R_MAT = (96, 0, 128, 32)
R_ENAMEL = (128, 0, 144, 16)
R_RED = (144, 0, 160, 16)
R_WEB = (128, 16, 160, 32)
R_GLASS = (160, 0, 192, 32)
R_FRAME = (192, 0, 256, 32)

# a 3x5 pixel font for signage (rows top to bottom)
FONT = {
    'A': ['010', '101', '111', '101', '101'], 'B': ['110', '101', '110', '101', '110'],
    'C': ['011', '100', '100', '100', '011'], 'D': ['110', '101', '101', '101', '110'],
    'E': ['111', '100', '110', '100', '111'], 'F': ['111', '100', '110', '100', '100'],
    'G': ['011', '100', '101', '101', '011'], 'H': ['101', '101', '111', '101', '101'],
    'I': ['111', '010', '010', '010', '111'], 'K': ['101', '101', '110', '101', '101'],
    'L': ['100', '100', '100', '100', '111'], 'M': ['101', '111', '111', '101', '101'],
    'N': ['110', '101', '101', '101', '101'], 'O': ['010', '101', '101', '101', '010'],
    'P': ['110', '101', '110', '100', '100'], 'R': ['110', '101', '110', '101', '101'],
    'S': ['011', '100', '010', '001', '110'], 'T': ['111', '010', '010', '010', '010'],
    'U': ['101', '101', '101', '101', '111'], 'V': ['101', '101', '101', '101', '010'],
    'W': ['101', '101', '111', '111', '101'], 'Y': ['101', '101', '010', '010', '010'],
    '1': ['010', '110', '010', '010', '111'], '2': ['110', '001', '010', '100', '111'],
    '3': ['110', '001', '010', '001', '110'], '4': ['101', '101', '111', '001', '001'],
    '5': ['111', '100', '110', '001', '110'], '6': ['011', '100', '110', '101', '010'],
    '7': ['111', '001', '010', '010', '010'], '8': ['010', '101', '010', '101', '010'],
    '9': ['010', '101', '011', '001', '110'], '0': ['010', '101', '101', '101', '010'],
    '.': ['000', '000', '000', '000', '010'], "'": ['010', '010', '000', '000', '000'],
    '-': ['000', '000', '111', '000', '000'], ' ': ['000', '000', '000', '000', '000'],
}


def text(P, x, y, s, col, k=1.0):
    """Stamp `s` with its top-left at (x, y) (atlas pixels, y up: rows go downward)."""
    c = P.hex(col)
    for ch in s.upper():
        g = FONT.get(ch, FONT[' '])
        for r, row in enumerate(g):
            for cx, bit in enumerate(row):
                if bit == '1':
                    px, py = x + cx, y - r
                    if 0 <= px < N and 0 <= py < N:
                        P.img[py, px] = P.img[py, px] * (1 - k) + c * k
        x += 4


# proportional glyphs for a short sign: the 3x5 face, but I is one column and V five
NARROW = {'I': ['1', '1', '1', '1', '1'], 'V': ['10001', '10001', '01010', '01010', '00100']}


def narrow(P, x, y, s, col, k=1.0):
    """Stamp `s` like text(), each glyph as wide as it is (NARROW overrides), one column apart."""
    c = P.hex(col)
    for ch in s.upper():
        g = NARROW.get(ch) or FONT.get(ch, FONT[' '])
        for r, row in enumerate(g):
            for cx, bit in enumerate(row):
                if bit == '1':
                    px, py = x + cx, y - r
                    if 0 <= px < N and 0 <= py < N:
                        P.img[py, px] = P.img[py, px] * (1 - k) + c * k
        x += len(g[0]) + 1


def rect(P, x0, y0, x1, y1, col, k=1.0):
    c = P.hex(col)
    P.img[y0:y1, x0:x1] = P.img[y0:y1, x0:x1] * (1 - k) + c * k


def tv_face(P, r, cab, bez, screen):
    x0, y0, x1, y1 = r
    P.fill(r, cab)
    P.grain(r, 0.05)
    rect(P, x0 + 2, y0 + 7, x0 + 22, y1 - 3, bez)
    rect(P, x0 + 3, y0 + 8, x0 + 21, y1 - 4, screen)
    # the tube's bulge catches the window: a pale streak top-left
    rect(P, x0 + 4, y1 - 7, x0 + 9, y1 - 6, '#5a6662')
    rect(P, x0 + 4, y1 - 9, x0 + 5, y1 - 7, '#4a5652')
    # control column: two knobs, a speaker grille
    for yy in (y1 - 8, y1 - 14):
        rect(P, x0 + 24, yy, x0 + 29, yy + 4, '#1a1816')
        rect(P, x0 + 26, yy + 1, x0 + 27, yy + 3, '#8a8578')
    for yy in range(y0 + 8, y0 + 15, 2):
        rect(P, x0 + 23, yy, x0 + 30, yy + 1, '#121110')
    rect(P, x0 + 2, y0 + 2, x0 + 30, y0 + 5, '#141210')


def paint(path):
    P = pk.Paint(N, seed=12)
    rng = P.rng
    # -- floor: faded lino tiles, 4 x 4 per metre, the colours of old tea and dishwater
    P.fill(R_FLOOR, '#5c5a4c')
    x0, y0, _, _ = R_FLOOR
    for i in range(4):
        for j in range(4):
            if (i + j) % 2:
                rect(P, x0 + i * 16, y0 + j * 16, x0 + i * 16 + 16, y0 + j * 16 + 16, '#3c3f38')
    P.mottle(R_FLOOR, 10, 0.12, steps=5)
    P.grain(R_FLOOR, 0.05)
    for i in range(5):
        rect(P, x0 + i * 16 - (1 if i else 0), y0, x0 + i * 16 + (0 if i else 1), y0 + 64, '#2a2a24', 0.5)
        rect(P, x0, y0 + i * 16 - (1 if i else 0), x0 + 64, y0 + i * 16 + (0 if i else 1), '#2a2a24', 0.5)
    for _ in range(3):
        P.stain(R_FLOOR, rng.random() * 64, rng.random() * 64, 3 + rng.random() * 4, 2 + rng.random() * 3, '#2e2a20', k=0.35)
    # worn: the path of forty years of customers, the pattern rubbed to the brown backing
    P.reg(R_FLOOR_WORN)[:] = P.reg(R_FLOOR)
    W = P.reg(R_FLOOR_WORN)
    m = P.stain_mask(64, 64, 32, 32, 30, 24, rough=0.45)
    W[m] = W[m] * 0.55 + P.hex('#6a5a40') * 0.45
    P.grain(R_FLOOR_WORN, 0.08)
    for _ in range(9):
        cx, cy = rng.random() * 64, rng.random() * 64
        P.stain(R_FLOOR_WORN, cx, cy, 2 + rng.random() * 3, 1 + rng.random() * 2, '#3a3022', k=0.4, rough=0.6)
    # walls: nicotine plaster, damp bloom near the bottom of the tile, hairline cracks
    P.fill(R_WALL, '#a89a6c')
    P.mottle(R_WALL, 12, 0.10, steps=6)
    P.mottle(R_WALL, 4, 0.04)
    P.grain(R_WALL, 0.04)
    for _ in range(2):
        xx = int(rng.integers(4, 60))
        yy = int(rng.integers(10, 60))
        for k in range(int(rng.integers(8, 20))):
            P.reg(R_WALL)[max(0, yy - k), min(63, xx + (k // 3) * (1 if k % 2 else -1) % 3)] *= 0.72
    P.stain(R_WALL, 50, 8, 9, 6, '#7c6a40', k=0.3, rim=0.85)
    # wainscot: tongue-and-groove boards painted a tired bottle green, kicked bare at the bottom
    P.fill(R_WAINS, '#3e4a3a')
    P.mottle(R_WAINS, 8, 0.08, steps=4)
    P.stripes(R_WAINS, 8, 1, '#1e241c', k=0.8)
    P.stripes(R_WAINS, 8, 1, '#56624e', k=0.35, offset=1)
    P.grain(R_WAINS, 0.05, run=1)
    for _ in range(14):
        xx = int(rng.integers(0, 62))
        yy = int(rng.integers(0, 12))
        rect(P, R_WAINS[0] + xx, R_WAINS[1] + yy, R_WAINS[0] + xx + int(rng.integers(1, 4)), R_WAINS[1] + yy + 1, '#6a5a44')
    # ceiling: painted plaster boards with battens, grey with old smoke
    P.fill(R_CEIL, '#8a8676')
    P.mottle(R_CEIL, 14, 0.08, steps=5)
    P.grain(R_CEIL, 0.03)
    rect(P, R_CEIL[0], R_CEIL[1], R_CEIL[0] + 64, R_CEIL[1] + 2, '#5c5a50')
    rect(P, R_CEIL[0], R_CEIL[1], R_CEIL[0] + 2, R_CEIL[1] + 64, '#5c5a50')
    P.reg(R_CEIL_STAIN)[:] = P.reg(R_CEIL)
    P.stain(R_CEIL_STAIN, 34, 30, 22, 17, '#6e5e3a', k=0.45, rim=0.6, rings=3, rough=0.5)
    P.stain(R_CEIL_STAIN, 44, 22, 7, 5, '#4e4028', k=0.4, rim=0.7)
    # dark varnished wood (counter top, rails, skirting): grain along u, wear pale at the edge
    P.fill(R_WOOD, '#3e2a1c')
    g = P.noise(64, 32, 2)
    g = np.repeat(P.noise(4, 32, 1)[:, :1], 64, axis=1) * 0.6 + g * 0.4
    P.reg(R_WOOD)[:] *= (0.8 + 0.35 * g)[:, :, None]
    P.grain(R_WOOD, 0.05, run=4)
    rect(P, R_WOOD[0], R_WOOD[3] - 2, R_WOOD[2], R_WOOD[3], '#6a4c30', 0.6)
    for _ in range(4):
        P.stain(R_WOOD, rng.random() * 64, rng.random() * 32, 3, 3, '#1c140c', k=0.25, rim=0.6, rough=0.2)
    # counter front panel: a raised panel in a frame, scuffed by forty years of shins
    P.fill(R_PANEL, '#4a3422')
    P.grain(R_PANEL, 0.05, run=3)
    rect(P, 4, 132, 60, 156, '#3a2818')
    rect(P, 6, 134, 58, 154, '#553c28')
    rect(P, 6, 153, 58, 154, '#6c5038')
    rect(P, 4, 128, 64, 131, '#24180e')
    for _ in range(10):
        xx = int(rng.integers(2, 62))
        rect(P, xx, 131 + int(rng.integers(0, 6)), xx + int(rng.integers(2, 6)), 132 + int(rng.integers(0, 6)), '#7a6048', 0.7)
    # bench top: plywood scarred with burns, cuts, solder splashes, a ring from a mug
    P.fill(R_BENCH, '#8a7454')
    P.mottle(R_BENCH, 10, 0.12, steps=6)
    P.grain(R_BENCH, 0.06, run=5)
    for _ in range(16):
        x, y = rng.random() * 60 + 66, rng.random() * 60 + 130
        P.line(R_BENCH, (x - 64, y - 128), (x - 64 + rng.random() * 9 - 4, y - 128 + rng.random() * 3), 0.6)
    for _ in range(7):
        P.stain(R_BENCH, rng.random() * 64, rng.random() * 64, 1.5 + rng.random() * 2, 1 + rng.random(), '#2a1a10', k=0.6, rim=0.5, rough=0.3)
    for _ in range(12):
        xx, yy = int(rng.integers(66, 126)), int(rng.integers(130, 190))
        rect(P, xx, yy, xx + 1, yy + 1, '#c8c8c0')
    P.stain(R_BENCH, 46, 18, 5, 5, '#5a4630', k=0.0, rim=0.55, rings=1, rough=0.1)
    # TVs and radios
    tv_face(P, R_TV1, '#4a3424', '#18140f', '#1c2422')
    tv_face(P, R_TV2, '#6a6a62', '#242424', '#202826')
    rect(P, R_TV2[0] + 3, R_TV2[1] + 8, R_TV2[0] + 21, R_TV2[1] + 9, '#2e3a36')
    P.fill(R_RADIO, '#5a3c26')
    P.grain(R_RADIO, 0.05)
    rect(P, 66, 98, 94, 112, '#2a2018')
    for xx in range(67, 94, 2):
        rect(P, xx, 99, xx + 1, 111, '#4a3a2a')
    rect(P, 66, 114, 94, 122, '#c8b484')
    for xx in range(68, 93, 3):
        rect(P, xx, 116, xx + 1, 120, '#4a3a24')
    rect(P, 80, 115, 81, 121, '#a02a18')
    rect(P, 68, 123, 74, 126, '#1a1410')
    rect(P, 86, 123, 92, 126, '#1a1410')
    # the scope's face: grey panel, the screen bezel at the left, knobs and legends right
    P.fill(R_SCOPE, '#7a7c74')
    P.grain(R_SCOPE, 0.04)
    rect(P, 97, 98, 122, 126, '#2a2c28')
    rect(P, 99, 100, 120, 124, '#101412')
    for yy in (102, 110, 118):
        for xx in (125, 133):
            rect(P, xx, yy, xx + 6, yy + 6, '#1c1c1a')
            rect(P, xx + 2, yy + 3, xx + 4, yy + 6, '#a8a8a0')
    rect(P, 141, 99, 143, 101, '#3a1a14')
    # parts drawers: a grid of small drawers with paper labels and pulls
    P.fill(R_DRAWERS, '#5a5e58')
    for i in range(6):
        for j in range(4):
            dx, dy = 144 + i * 8, 96 + j * 8
            rect(P, dx + 1, dy + 1, dx + 7, dy + 7, '#6e726a')
            rect(P, dx + 2, dy + 4, dx + 6, dy + 6, '#c8bc98')
            rect(P, dx + 3, dy + 2, dx + 5, dy + 3, '#2a2a26')
            if rng.random() < 0.5:
                rect(P, dx + 2, dy + 5, dx + 2 + int(rng.integers(1, 4)), dy + 6, '#3a3a5a')
    # pegboard
    P.fill(R_PEG, '#9a8460')
    P.grain(R_PEG, 0.05)
    for xx in range(194, 224, 4):
        for yy in range(98, 128, 4):
            rect(P, xx, yy, xx + 1, yy + 1, '#2a2218')
    # circuit board: green, traces, chips, a scorched patch
    P.fill(R_PCB, '#2a4a30')
    P.grain(R_PCB, 0.06)
    for _ in range(14):
        x, y = rng.integers(226, 254), rng.integers(98, 126)
        P.line((0, 0, 256, 256), (x, y), (x + rng.integers(-10, 10), y), 1.0, '#b09a50')
    for _ in range(5):
        x, y = int(rng.integers(226, 250)), int(rng.integers(98, 122))
        rect(P, x, y, x + 5, y + 3, '#141414')
    P.stain(R_PCB, 22, 10, 4, 3, '#14120c', k=0.7)
    # cabinets and plastics
    P.fill(R_TVSIDE, '#4a3424')
    P.grain(R_TVSIDE, 0.06, run=3)
    for yy in range(70, 92, 3):
        rect(P, 8, yy, 24, yy + 1, '#1e1610')
    P.fill(R_GREY, '#6c6c64')
    P.mottle(R_GREY, 6, 0.06)
    P.grain(R_GREY, 0.04)
    P.fill(R_BAKE, '#4e3220')
    P.mottle(R_BAKE, 6, 0.1)
    P.grain(R_BAKE, 0.04)
    # the suit housing: Halcyon's off-white plastic gone the colour of old teeth, vents, a logo
    P.fill(R_HOUSING, '#b0aa94')
    P.mottle(R_HOUSING, 8, 0.07)
    P.grain(R_HOUSING, 0.04)
    for yy in range(68, 76, 2):
        rect(P, 100, yy, 124, yy + 1, '#5a5648')
    text(P, 99, 92, 'HALCYON', '#6a6658', 0.8)
    for _ in range(5):
        x, y = int(rng.integers(98, 126)), int(rng.integers(66, 94))
        rect(P, x, y, x + int(rng.integers(2, 5)), y + 1, '#7a7464')
    # screens: dark glass with a reflection; and the cracked one, a star from the corner
    P.fill(R_SCRDARK, '#1a2220')
    rect(P, 130, 88, 140, 90, '#3a4844')
    rect(P, 130, 84, 132, 88, '#2e3a38')
    P.fill(R_SCRCRACK, '#1a2220')
    rect(P, 162, 88, 170, 90, '#3a4844')
    cx, cy = 186, 70
    for a in (1.9, 2.3, 2.7, 3.1, 1.6):
        ln = 10 + rng.random() * 18
        P.line((0, 0, 256, 256), (cx, cy), (cx + math.cos(a) * ln, cy + math.sin(a) * ln), 1.0, '#8a9894')
    P.line((0, 0, 256, 256), (176, 74), (172, 82), 1.0, '#6a7874')
    rect(P, 184, 68, 189, 72, '#c0ccc8', 0.7)
    P.fill(R_METAL, '#8a8c86')
    P.grain(R_METAL, 0.08, run=3)
    P.fill(R_DARKM, '#262624')
    P.grain(R_DARKM, 0.06)
    P.fill(R_BOX, '#8a7450')
    P.mottle(R_BOX, 6, 0.08)
    rect(P, 224, 78, 256, 81, '#b8a476', 0.6)
    text(P, 228, 92, 'FRAGILE', '#7a3a26', 0.7)
    # the photo: two young men in boxy homemade TV rigs, grinning, a street behind; sepia
    P.fill(R_PHOTO, '#d8ccac')
    rect(P, 2, 34, 30, 62, '#7a6a50')
    rect(P, 3, 35, 29, 50, '#5a4a36')
    rect(P, 3, 50, 29, 61, '#9a8a6a')
    for bx, by in ((7, 38), (18, 37)):
        rect(P, bx + 2, by + 13, bx + 6, by + 17, '#3a2a1e')          # head
        rect(P, bx, by + 4, bx + 8, by + 13, '#2a221a')                # body
        rect(P, bx + 1, by + 6, bx + 7, by + 11, '#c4c0b0')            # the rig's screen
        rect(P, bx + 2, by + 7, bx + 6, by + 10, '#e2ded0')
        rect(P, bx + 2, by, bx + 3, by + 4, '#2a221a')
        rect(P, bx + 5, by, bx + 6, by + 4, '#2a221a')
    rect(P, 14, 49, 16, 54, '#3a2a1e')
    P.mottle(R_PHOTO, 5, 0.08)
    # calendar: a photo of a lake, the grid of days, crosses up to today
    P.fill(R_CAL, '#d6d0bc')
    rect(P, 34, 50, 62, 62, '#5a7484')
    rect(P, 34, 50, 62, 54, '#3a5a46')
    text(P, 38, 48, 'NOV', '#7a2a1e')
    text(P, 46, 61, '2017', '#e4e0d0')   # Phase 8: the year, on a prop (never in dialogue)
    for i in range(7):
        for j in range(5):
            dx, dy = 34 + i * 4, 34 + j * 3
            rect(P, dx, dy, dx + 3, dy + 2, '#bcb6a0')
            if j * 7 + i < 26:
                P.img[dy + 1, dx + 1] = P.hex('#8a2a1e')
    # clock face
    P.fill(R_CLOCK, '#3a3026')
    yy, xx = np.mgrid[0:32, 0:32]
    d = np.hypot(xx - 15.5, yy - 15.5)
    face = P.reg(R_CLOCK)
    face[d < 14] = P.hex('#d6ceb4')
    for k in range(12):
        a = k * math.pi / 6
        px, py = int(80 + math.cos(a) * 11.5), int(48 + math.sin(a) * 11.5)
        P.img[py, px] = P.hex('#1e1a16')
    P.line((0, 0, 256, 256), (80, 48), (80 + 5, 48 + 5), 1.0, '#1a1612')      # hour, ~2 o'clock
    P.line((0, 0, 256, 256), (80, 48), (80 - 1, 48 + 10), 1.0, '#1a1612')     # minute
    face[(d > 13) & (d < 14)] *= 0.7
    # the back door's frosted glass: WORKSHOP in flaking gold, PRIVATE on a card below
    P.fill(R_DGLASS, '#8a948c')
    P.mottle(R_DGLASS, 3, 0.08)
    text(P, 104, 60, 'WORK', '#a88a3a')
    text(P, 104, 54, 'SHOP', '#a88a3a')
    rect(P, 97, 34, 127, 41, '#d6ceb0')
    # PRIVATE in a narrow hand: a 1 px I and a 5 px V, so it never reads PRIUATE at 320x240
    narrow(P, 99, 39, 'PRIVATE', '#2a2420')
    # signs: REPAIRS ALL MAKES (sun-bleached), the notice
    P.fill(R_SIGN, '#c8c0a0')
    text(P, 130, 62, 'REPAIRS', '#8a3a2a', 0.85)
    text(P, 128, 55, 'RADIO-TV', '#3a3a3a', 0.7)
    P.mottle(R_SIGN, 8, 0.06)
    P.fill(R_NOTICE, '#d8d4c4')
    rect(P, 129, 44, 143, 47, '#3a4a6a')
    for yy in range(34, 43, 2):
        rect(P, 130, yy, 141 - int(rng.integers(0, 4)), yy + 1, '#5a5a5a')
    P.fill(R_COAT, '#3a3a34')
    P.grain(R_COAT, 0.1, run=2)
    P.fill(R_FELT, '#5a2a26')
    P.mottle(R_FELT, 4, 0.12)
    rect(P, 160, 44, 192, 48, '#8a5a4a', 0.5)     # bleached where the sun reaches
    P.fill(R_VALVES, '#0e100e')
    for i in range(7):
        x = 162 + i * 4
        rect(P, x, 50, x + 3, 50 + 4 + int(rng.integers(3, 8)), '#5a6a62')
        rect(P, x + 1, 52, x + 2, 56, '#a8b4ac')
    P.fill(R_DOORP, '#4a5444')
    P.mottle(R_DOORP, 6, 0.08)
    P.grain(R_DOORP, 0.05, run=2)
    for _ in range(8):
        x, y = int(rng.integers(194, 222)), int(rng.integers(34, 62))
        rect(P, x, y, x + int(rng.integers(1, 4)), y + int(rng.integers(1, 3)), '#7a6a50')
    P.fill(R_CASEGL, '#141a18')
    for i in range(6):
        x = 226 + i * 5
        rect(P, x, 36, x + 3, 36 + int(rng.integers(6, 14)), '#4a5a52')
        rect(P, x + 1, 38, x + 2, 44, '#9aaaa2')
    rect(P, 224, 60, 256, 62, '#3a4a46')
    # small swatches
    P.fill(R_STRAP, '#3a3a30')
    P.stripes(R_STRAP, 3, 1, '#2a2a22', k=0.7, axis=1)
    P.fill(R_TAG, '#c4ac78')
    rect(P, 2, 24, 14, 25, '#3a3a6a')
    rect(P, 2, 21, 11, 22, '#3a3a6a')
    P.fill(R_PAPER, '#d8d2c0')
    for yy in range(18, 31, 2):
        rect(P, 17, yy, 31 - int(rng.integers(0, 6)), yy + 1, '#8a8678', 0.6)
    P.fill(R_MUG, '#c8c0a8')
    rect(P, 32, 12, 48, 16, '#5a3a20')   # tea, inside the rim
    rect(P, 32, 0, 48, 3, '#8a2a1a')
    P.fill(R_BRASS, '#9a8040')
    P.grain(R_BRASS, 0.1)
    rect(P, 48, 12, 64, 14, '#c8b070', 0.7)
    P.fill(R_CABLE, '#1a1a18')
    rect(P, 32, 24, 64, 26, '#3a3a36')
    P.fill(R_DIAL, '#e8c888')
    for xx in range(66, 95, 3):
        rect(P, xx, 4, xx + 1, 12, '#6a4a20')
    rect(P, 80, 2, 81, 14, '#c02010')
    P.fill(R_KEYS, '#2a2a28')
    for i in range(6):
        for j in range(3):
            rect(P, 66 + i * 5, 18 + j * 4, 69 + i * 5, 21 + j * 4, '#d8d0b8')
    P.fill(R_MAT, '#24282a')
    P.grain(R_MAT, 0.08)
    for yy in range(2, 32, 4):
        rect(P, 96, yy, 128, yy + 1, '#30363a')
    P.fill(R_ENAMEL, '#3e5a48')
    rect(P, 128, 0, 144, 3, '#b8b8a8')
    P.fill(R_RED, '#5a2c24')     # the scarf: rust wool, a faded bruise-blue stripe (the palette's, never primaries)
    rect(P, 152, 0, 160, 16, '#33404c')
    P.fill(R_WEB, '#262624')
    P.stripes(R_WEB, 2, 1, '#1a1a18', k=0.8, axis=1)
    P.fill(R_GLASS, '#2a3432')
    # the shop's glass, as the emissive map of its glass material (sky light x this): clean in the
    # middle where a sleeve has wiped it, a film of street grime thickening to the bottom rail and
    # into the corners, rain runs down from the head, a hand smear at handle height
    gx0, gy0, gx1, gy1 = R_PANE
    pw, ph = gx1 - gx0, gy1 - gy0
    yy, xx = np.mgrid[0:ph, 0:pw]
    u, v = (xx + 0.5) / pw, (yy + 0.5) / ph   # v: 0 bottom .. 1 top
    edge = np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v))
    clean = 0.62 + 0.38 * np.clip(edge * 4.0, 0, 1)                 # corners and rails darker
    clean *= 0.72 + 0.28 * np.clip(v * 2.2, 0, 1)                    # the street's film along the bottom
    pane = np.zeros((ph, pw, 3))
    base = P.hex('#c6ccc6')
    for c in range(3):
        pane[..., c] = base[c] * clean
    for _ in range(9):                                               # rain runs from the head down
        x = int(rng.integers(1, pw - 1))
        top = ph - 1 - int(rng.integers(0, 4))
        ln = int(rng.integers(6, ph - 4))
        pane[max(0, top - ln):top, x] *= 0.8
    for _ in range(14):                                              # specks
        x, y = int(rng.integers(0, pw)), int(rng.integers(0, ph))
        pane[y, x] *= 0.65
    pane[9:14, 3:9] *= 0.82                                          # a palm print by the handle
    P.img[gy0:gy1, gx0:gx1] = pane
    # the hanging card, shop side: a printed CLOSED in red on cream, SORRY over it in black, a red rule
    P.fill(R_CARD, '#d8cfb4')
    cx0, cy0, cx1, cy1 = R_CARD
    rect(P, cx0, cy0, cx1, cy0 + 1, '#7a2a20')
    rect(P, cx0, cy1 - 1, cx1, cy1, '#7a2a20')
    narrow(P, cx0 + 3, cy1 - 3, 'SORRY', '#2a2420')
    text(P, cx0 + 1, cy1 - 8, 'CLOSED', '#9a2e22')
    P.mottle(R_CARD, 4, 0.05)
    P.fill(R_FRAME, '#bab096')
    P.mottle(R_FRAME, 6, 0.08)
    for _ in range(18):
        x, y = int(rng.integers(192, 254)), int(rng.integers(0, 30))
        rect(P, x, y, x + int(rng.integers(1, 5)), y + 1, '#6a5a42')
    P.posterize(48)
    return P.save(path, 'T_OkoyeShop_D')


# ---------------------------------------------------------------------------
# geometry helpers (game frame -> Blender)
# ---------------------------------------------------------------------------

def mesh():
    return pk.PMesh(atlas=N, density=64)


def box3(m, c, s, r, rot=0.0, skip=(), by_size=True, seed=0):
    """Box centred at c (game frame), size (w, h, d) on the game's x, y, z; rot = yaw degrees."""
    m.box(TR(*c), (s[0], s[2], s[1]), r, rot=pk.rot_z(rot) if rot else None, skip=skip, by_size=by_size, seed=seed)


def boxb(m, base, s, r, **kw):
    """Box standing on `base` (bottom centre, game frame)."""
    box3(m, (base[0], base[1] + s[1] / 2, base[2]), s, r, **kw)


def slab(m, c, s, r, piece=0.95, **kw):
    """A long box cut into pieces no longer than `piece` along its longest horizontal side (the atlas never repeats)."""
    w, h, d = s
    if w >= d:
        n = max(1, int(math.ceil(w / piece - 1e-6)))
        for i in range(n):
            box3(m, (c[0] - w / 2 + w * (i + 0.5) / n, c[1], c[2]), (w / n, h, d), r, seed=i, **kw)
    else:
        n = max(1, int(math.ceil(d / piece - 1e-6)))
        for i in range(n):
            box3(m, (c[0], c[1], c[2] - d / 2 + d * (i + 0.5) / n), (w, h, d / n), r, seed=i, **kw)


def cyl3(m, p0, p1, rad, sides, r, **kw):
    m.cyl(TR(*p0), TR(*p1), rad, sides, r, **kw)


def tiles(m, o, u, v, U, V, region, tu, tv, pick=None):
    """
    A rectangle tiled with whole copies of `region` (tu x tv metres each; partial tiles at
    the far edges take the matching part). o, u, v: corner and unit axes (Blender), front
    = u x v. pick(i, j) may return another region for a tile (a worn tile, a stain).
    """
    nu = int(math.ceil(U / tu - 1e-6))
    nv = int(math.ceil(V / tv - 1e-6))
    for j in range(nv):
        for i in range(nu):
            a0, a1 = i * tu, min(U, (i + 1) * tu)
            b0, b1 = j * tv, min(V, (j + 1) * tv)
            rr = (pick(i, j) if pick else None) or region
            pts = [o + u * a0 + v * b0, o + u * a1 + v * b0, o + u * a1 + v * b1, o + u * a0 + v * b1]
            fu, fv = (a1 - a0) / tu, (b1 - b0) / tv
            m.quad(pts, rr, [(0, 0), (fu, 0), (fu, fv), (0, fv)])


def wall(m, o, u, v, U, holes, pick=None):
    """A wall face from the floor to the ceiling, wainscot under DADO, plaster above, with rectangular holes (s0, s1, y0, y1)."""
    cuts = sorted({0.0, U, *[h[0] for h in holes], *[h[1] for h in holes]})
    for a, b in zip(cuts, cuts[1:]):
        if b - a < 1e-4:
            continue
        mid = (a + b) / 2
        spans = [(0.0, H)]
        for s0, s1, y0, y1 in holes:
            if s0 <= mid <= s1:
                nxt = []
                for c0, c1 in spans:
                    if y1 <= c0 or y0 >= c1:
                        nxt.append((c0, c1))
                        continue
                    if y0 > c0:
                        nxt.append((c0, y0))
                    if y1 < c1:
                        nxt.append((y1, c1))
                spans = nxt
        for c0, c1 in spans:
            for lo, hi, reg in ((c0, min(c1, DADO), R_WAINS), (max(c0, DADO), c1, R_WALL)):
                if hi - lo < 1e-4:
                    continue
                oo = o + u * a + v * lo
                tiles(m, oo, u, v, b - a, hi - lo, reg, 1.0, 1.0)


def wall_overlap(m, o, u, v, U, e=OVER):
    """A wall face's overlap strips: below the floor, above the ceiling, past both ends (hidden by the joins)."""
    tiles(m, o - u * e - v * e, u, v, U + 2 * e, e, R_WAINS, 1.0, 1.0)
    tiles(m, o - u * e + v * H, u, v, U + 2 * e, e, R_WALL, 1.0, 1.0)
    for a in (-e, U):
        lo = o + u * a
        tiles(m, lo, u, v, e, DADO, R_WAINS, 1.0, 1.0)
        tiles(m, lo + v * DADO, u, v, e, H - DADO, R_WALL, 1.0, 1.0)


def plane_ring(m, o, u, v, U, V, reg, e=OVER):
    """The ring of a floor or ceiling face past its edges (o, u, v, U, V as for tiles): under/over the walls."""
    tiles(m, o - u * e - v * e, u, v, U + 2 * e, e, reg, 1.0, 1.0)
    tiles(m, o - u * e + v * V, u, v, U + 2 * e, e, reg, 1.0, 1.0)
    tiles(m, o - u * e, u, v, e, V, reg, 1.0, 1.0)
    tiles(m, o + u * U, u, v, e, V, reg, 1.0, 1.0)


def socket(name, at, parent):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = 'PLAIN_AXES'
    e.empty_display_size = 0.05
    bpy.context.scene.collection.objects.link(e)
    e.parent = parent
    e.location = at
    return e


def emit_grid(name, parent, mat, fn, nu, nv, r, flip_to=None):
    g = mesh()
    g.grid(fn, nu, nv, r)
    ob = g.to_object(name, mat)
    ob.parent = parent
    if flip_to is not None:
        me = ob.data
        if me.polygons[0].normal.dot(flip_to) < 0:
            for p in me.polygons:
                p.flip()
    return ob


def ucx_game(name, boxes):
    """UCX boxes given in the game frame: (centre, (w, h, d))."""
    return pk.ucx(name, [(TR(*c), (s[0], s[2], s[1])) for c, s in boxes])


# ---------------------------------------------------------------------------
# level kit (room space)
# ---------------------------------------------------------------------------

def shell(mat):
    m = mesh()
    # floor: 1 m tiles; the path from the street door to the counter is worn through
    def floor_pick(i, j):
        x = -RX + i + 0.5
        z = RZ - j - 0.5
        if (abs(x - 1.6) < 0.8 and z > 0.4) or (abs(x - 0.6) < 0.6 and 0.4 < z < 1.6):
            return R_FLOOR_WORN
        if abs(x + 1.3) < 0.6 and -3.0 < z < -1.8:
            return R_FLOOR_WORN    # in front of the bench: decades of standing
        return None
    tiles(m, TR(-RX, 0, RZ), Vector((1, 0, 0)), Vector((0, 1, 0)), 2 * RX, 2 * RZ, R_FLOOR, 1.0, 1.0, floor_pick)
    plane_ring(m, TR(-RX, 0, RZ), Vector((1, 0, 0)), Vector((0, 1, 0)), 2 * RX, 2 * RZ, R_FLOOR)
    # the street door's threshold: the floor runs out through the wall to the footway's edge (z RZ +
    # FRONT_T), with a dark sill under it down to the footway so the seam between them shows no sky
    tiles(m, TR(FDOOR[0] - OVER, 0, RZ + FRONT_T), Vector((1, 0, 0)), Vector((0, 1, 0)), FDOOR[1] - FDOOR[0] + 2 * OVER, FRONT_T - OVER, R_FLOOR_WORN, 1.0, 1.0)
    tiles(m, TR(FDOOR[0] - OVER, -0.06, RZ + FRONT_T + 0.25), Vector((1, 0, 0)), Vector((0, 1, 0)), FDOOR[1] - FDOOR[0] + 2 * OVER, FRONT_T + 0.15, R_WAINS, 1.0, 1.0)

    # ceiling (faces down): a leak's stain over the suit rack
    def ceil_pick(i, j):
        x = -RX + i + 0.5
        z = -RZ + j + 0.5
        return R_CEIL_STAIN if (x > 1.4 and -2.6 < z < -1.4) or (x < -2.0 and 2.5 < z < 3.5) else None
    tiles(m, TR(-RX, H, -RZ), Vector((1, 0, 0)), Vector((0, -1, 0)), 2 * RX, 2 * RZ, R_CEIL, 1.0, 1.0, ceil_pick)
    plane_ring(m, TR(-RX, H, -RZ), Vector((1, 0, 0)), Vector((0, -1, 0)), 2 * RX, 2 * RZ, R_CEIL)
    # west, east, back, front walls (front: window and door holes)
    wall(m, TR(-RX, 0, RZ), Vector((0, 1, 0)), Vector((0, 0, 1)), 2 * RZ, [])
    wall(m, TR(RX, 0, -RZ), Vector((0, -1, 0)), Vector((0, 0, 1)), 2 * RZ, [])
    wall(m, TR(-RX, 0, -RZ), Vector((1, 0, 0)), Vector((0, 0, 1)), 2 * RX, [(BDOOR[0] + RX, BDOOR[1] + RX, 0, BDOOR[2])])
    front_holes = [(RX - WIN[1], RX - WIN[0], WIN[2], WIN[3]), (RX - FDOOR[1], RX - FDOOR[0], 0, FDOOR[2])]
    wall(m, TR(RX, 0, RZ), Vector((-1, 0, 0)), Vector((0, 0, 1)), 2 * RX, front_holes)
    for o, u in ((TR(-RX, 0, RZ), Vector((0, 1, 0))), (TR(RX, 0, -RZ), Vector((0, -1, 0))),
                 (TR(-RX, 0, -RZ), Vector((1, 0, 0))), (TR(RX, 0, RZ), Vector((-1, 0, 0)))):
        wall_overlap(m, o, u, Vector((0, 0, 1)), 2 * RZ if abs(u.y) > 0 else 2 * RX)
    # backing inside the front and back walls: what a crack along a reveal or a frame shows. Its
    # holes are BACK_IN smaller than the openings, so it runs in behind the frames (they cover
    # more than that), never into the clear opening
    def shrink(h):
        return (h[0] + BACK_IN, h[1] - BACK_IN, h[2] + BACK_IN if h[2] > 0 else h[2], h[3] - BACK_IN)
    wall(m, TR(RX, 0, RZ + BACKING[0]), Vector((-1, 0, 0)), Vector((0, 0, 1)), 2 * RX, [shrink(h) for h in front_holes])
    wall(m, TR(-RX, 0, -RZ - BACKING[1]), Vector((1, 0, 0)), Vector((0, 0, 1)), 2 * RX, [shrink((BDOOR[0] + RX, BDOOR[1] + RX, 0, BDOOR[2]))])
    # and a closed backing box round the rest (the floor, the walls and the ceiling are tiled quad by
    # quad, so a seam between two tiles can open too): the same surface BEHIND (m) behind each, so a
    # crack anywhere shows the room's own wall, floor or ceiling a few centimetres deeper
    e, d = OVER, BEHIND
    tiles(m, TR(-RX - e, -d, RZ), Vector((1, 0, 0)), Vector((0, 1, 0)), 2 * RX + 2 * e, 2 * RZ + e, R_FLOOR, 1.0, 1.0)
    tiles(m, TR(-RX - e, H + d, -RZ - e), Vector((1, 0, 0)), Vector((0, -1, 0)), 2 * RX + 2 * e, 2 * RZ + 2 * e, R_CEIL, 1.0, 1.0)
    for o, u in ((TR(-RX - d, -e, RZ + e), Vector((0, 1, 0))), (TR(RX + d, -e, -RZ - e), Vector((0, -1, 0)))):
        tiles(m, o, u, Vector((0, 0, 1)), 2 * RZ + 2 * e, H + 2 * e, R_WALL, 1.0, 1.0)
    # the back (workshop) door is a closed set piece: the void behind its leaf is shut at the wall's
    # outer face, so a seam between its stiles and panels shows a dark board, never the sky
    tiles(m, TR(BDOOR[0] - e, -e, -RZ - 0.13), Vector((1, 0, 0)), Vector((0, 0, 1)), BDOOR[1] - BDOOR[0] + 2 * e, BDOOR[2] + 2 * e, R_PANEL, 1.0, 1.0)
    # reveals (front wall 0.2 thick, back 0.12): sides, heads, the window's sill board
    def reveal(x0, x1, y0, y1, z, t, sill=False):
        zz = z
        e = OVER
        # head (faces down), run past the sides into the wall; the sides run past the head and the
        # sill (or under the floor) the same way
        m.quad([TR(x0 - e, y1, zz), TR(x1 + e, y1, zz), TR(x1 + e, y1, zz + t), TR(x0 - e, y1, zz + t)], R_WALL)
        for x, sgn in ((x0, 1), (x1, -1)):
            pts = [TR(x, y0 - e, zz), TR(x, y0 - e, zz + t), TR(x, y1 + e, zz + t), TR(x, y1 + e, zz)]
            m.quad(pts[::-1] if sgn > 0 else pts, R_WALL)
        if sill:
            box3(m, (0.5 * (x0 + x1), y0 + 0.015, zz + t * 0.5 - 0.03), (x1 - x0 + 0.1, 0.03, t + 0.08), R_FRAME)
    reveal(WIN[0], WIN[1], WIN[2], WIN[3], RZ, FRONT_T, sill=True)
    reveal(FDOOR[0], FDOOR[1], 0, FDOOR[2], RZ, FRONT_T)
    reveal(BDOOR[0], BDOOR[1], 0, BDOOR[2], -RZ - 0.12, 0.12)
    # skirting, dado rail, cornice round the room (gaps at the doors)
    runs = [
        ((-RX, -RZ), (-RX, RZ), 1), ((RX, -RZ), (RX, RZ), -1),
        ((-RX, -RZ), (BDOOR[0], -RZ), 0), ((BDOOR[1], -RZ), (RX, -RZ), 0),
        ((-RX, RZ), (FDOOR[0], RZ), 0), ((FDOOR[1], RZ), (RX, RZ), 0),
    ]
    for (ax, az), (bx, bz), side in runs:
        L = abs(bx - ax) + abs(bz - az)
        along_x = abs(bx - ax) > 0
        cx, cz = (ax + bx) / 2, (az + bz) / 2
        for y, hh, t, reg in ((0.0, 0.14, 0.025, R_WOOD), (DADO - 0.02, 0.05, 0.03, R_WOOD), (H - 0.09, 0.09, 0.05, R_FRAME)):
            if along_x:
                off = 0.5 * t * (1 if az < 0 else -1)
                slab(m, (cx, y + hh / 2, cz + off), (L, hh, t), reg)
            else:
                slab(m, (cx + 0.5 * t * side, y + hh / 2, cz), (t, hh, L), reg)
    ob = m.to_object('SM_ShopShell', mat)
    cols = ucx_game('SM_ShopShell', [
        ((0, -0.1, 0), (2 * RX, 0.2, 2 * RZ)),
        ((-RX - 0.1, H / 2, 0), (0.2, H, 2 * RZ)),
        ((RX + 0.1, H / 2, 0), (0.2, H, 2 * RZ)),
        ((0.5 * (-RX + BDOOR[0]), H / 2, -RZ - 0.06), (BDOOR[0] + RX, H, 0.12)),
        ((0.5 * (BDOOR[1] + RX), H / 2, -RZ - 0.06), (RX - BDOOR[1], H, 0.12)),
        ((0.5 * (-RX + FDOOR[0]), H / 2, RZ + FRONT_T / 2), (FDOOR[0] + RX, H, FRONT_T)),
        ((0.5 * (FDOOR[1] + RX), H / 2, RZ + FRONT_T / 2), (RX - FDOOR[1], H, FRONT_T)),
    ])
    return ob, cols, [], []


def shop_window(mat):
    m = mesh()
    x0, x1, y0, y1 = WIN
    z = RZ + 0.06
    # frame round the opening, two mullions, a transom. ART r5 #4: the bars were 5 cm (1-2 px at
    # 320x240 from inside the shop), so the vertex snap stepped and doubled them along their length;
    # now 8-9 cm, and every bar is cut into pieces of at most WIN_PIECE (slab), so the snap moves
    # short spans, not one 3.6 m quad, and the atlas's affine swim stays small
    fw, mw, tw = 0.09, 0.08, 0.08
    slab(m, ((x0 + x1) / 2, y1 - fw / 2, z), (x1 - x0, fw, 0.1), R_FRAME, piece=WIN_PIECE)
    slab(m, ((x0 + x1) / 2, y0 + fw / 2, z), (x1 - x0, fw, 0.1), R_FRAME, piece=WIN_PIECE)
    for x, w in ((x0 + fw / 2, fw), (x1 - fw / 2, fw), (x0 + (x1 - x0) / 3, mw), (x0 + 2 * (x1 - x0) / 3, mw)):
        n = int(math.ceil((y1 - y0) / WIN_PIECE - 1e-6))
        for i in range(n):
            box3(m, (x, y0 + (y1 - y0) * (i + 0.5) / n, z), (w, (y1 - y0) / n, 0.1), R_FRAME, seed=i)
    slab(m, ((x0 + x1) / 2, WIN_TRANSOM, z), (x1 - x0, tw, 0.09), R_FRAME, piece=WIN_PIECE)
    # the display bay: a low stage under the glass, felt on top, its front boarded
    bz0, bz1 = RZ - 0.55, RZ
    by = 0.62
    box3(m, ((x0 + x1) / 2, by / 2, (bz0 + bz1) / 2), (x1 - x0 - 0.02, by, bz1 - bz0), R_PANEL)
    tiles(m, TR(x0, by + 0.002, bz1), Vector((1, 0, 0)), Vector((0, 1, 0)), x1 - x0, bz1 - bz0, R_FELT, 0.9, 0.55)
    box3(m, ((x0 + x1) / 2, by - 0.015, bz0 - 0.01), (x1 - x0, 0.04, 0.03), R_WOOD)
    # on show, facing the street: a TV and two radios, their dark vented backs to us (sun-faded
    # casings on top and sides), the card on an easel
    def set_back(cx, w, h, d, face, cab):
        boxb(m, (cx, by, RZ - 0.3), (w, h, d), {'+x': cab, '-x': cab, '+y': R_DARKM, '-y': face, '+z': cab, '-z': cab})
    set_back(-2.15, 0.46, 0.38, 0.38, R_TV1, R_TVSIDE)
    set_back(-1.05, 0.34, 0.2, 0.16, R_RADIO, R_BAKE)
    set_back(0.2, 0.4, 0.34, 0.34, R_TV2, R_GREY)
    # the card: printed side to the street; Okoye cut it from a FRAGILE carton, so its back is the box's print
    cz = RZ - 0.22
    m.quad([TR(-0.55, by + 0.02, cz + 0.02), TR(-0.55, by + 0.32, cz), TR(-0.05, by + 0.32, cz), TR(-0.05, by + 0.02, cz + 0.02)], R_SIGN)
    m.quad([TR(-0.05, by + 0.02, cz + 0.019), TR(-0.05, by + 0.32, cz - 0.001), TR(-0.55, by + 0.32, cz - 0.001), TR(-0.55, by + 0.02, cz + 0.019)], R_BOX)
    box3(m, (-0.3, by + 0.12, cz - 0.08), (0.02, 0.24, 0.02), R_WOOD, rot=0)
    ob = m.to_object('SM_ShopWindow', mat)
    # the glass: three lights below the transom, one above, slightly inside the frame
    glass = []
    m3, h3 = (x1 - x0) / 3, 0.035
    lights = [(x0 + 0.08, x0 + m3 - h3), (x0 + m3 + h3, x0 + 2 * m3 - h3), (x0 + 2 * m3 + h3, x1 - 0.08)]
    gz = RZ + 0.05
    g = mesh()
    for a, b in lights:
        for lo, hi in ((y0 + 0.08, WIN_TRANSOM - h3), (WIN_TRANSOM + h3, y1 - 0.08)):
            g.grid(lambda u, v, a=a, b=b, lo=lo, hi=hi: TR(a + (b - a) * u, lo + (hi - lo) * v, gz), 2, 2, R_PANE)
    gob = g.to_object('emit_glass', mat)
    gob.parent = ob
    glass.append(gob)
    cols = ucx_game('SM_ShopWindow', [
        (((x0 + x1) / 2, by / 2, (bz0 + bz1) / 2), (x1 - x0, by, bz1 - bz0)),
        (((x0 + x1) / 2, (y0 + y1) / 2, RZ + 0.06), (x1 - x0, y1 - y0, 0.1)),
    ])
    return ob, cols, glass, []


def front_door(mat):
    m = mesh()
    x0, x1, hd = FDOOR
    z = RZ + 0.1
    t = 0.05
    # frame
    for x in (x0 + 0.035, x1 - 0.035):
        box3(m, (x, hd / 2, RZ + 0.02), (0.07, hd, 0.1), R_FRAME)
    box3(m, ((x0 + x1) / 2, hd - 0.035, RZ + 0.02), (x1 - x0, 0.07, 0.1), R_FRAME)
    # the leaf: rails and stiles round a bottom panel and the glazing
    lx0, lx1 = x0 + 0.07, x1 - 0.07
    st = 0.1
    box3(m, (lx0 + st / 2, (hd - 0.07) / 2, z), (st, hd - 0.07, t), R_DOORP)
    box3(m, (lx1 - st / 2, (hd - 0.07) / 2, z), (st, hd - 0.07, t), R_DOORP)
    box3(m, ((lx0 + lx1) / 2, 0.12, z), (lx1 - lx0 - 2 * st, 0.24, t), R_DOORP)
    box3(m, ((lx0 + lx1) / 2, 0.92, z), (lx1 - lx0 - 2 * st, 0.12, t), R_DOORP)
    box3(m, ((lx0 + lx1) / 2, hd - 0.07 - 0.06, z), (lx1 - lx0 - 2 * st, 0.12, t), R_DOORP)
    box3(m, ((lx0 + lx1) / 2, 0.55, z + 0.005), (lx1 - lx0 - 2 * st, 0.62, t - 0.02), R_PANEL)
    # letterbox, knob, a kick plate
    box3(m, ((lx0 + lx1) / 2, 0.92, z - 0.03), (0.26, 0.05, 0.012), R_BRASS)
    cyl3(m, (lx0 + 0.06, 1.02, z - 0.025), (lx0 + 0.06, 1.02, z - 0.07), 0.028, 8, R_BRASS)
    box3(m, ((lx0 + lx1) / 2, 0.1, z - 0.028), (lx1 - lx0 - 0.04, 0.18, 0.006), R_METAL)
    # the hanging card in the glass: SORRY, CLOSED to us (the printed side that faces the shop
    # while OPEN faces the street), a card with an edge, on a cord from a hook in the top rail
    cz = z - 0.03
    cw0, cw1, ch0, ch1 = lx0 + 0.25, lx1 - 0.25, 1.56, 1.76
    cyl3(m, ((lx0 + lx1) / 2, 1.88, cz), ((lx0 + lx1) / 2, 1.9, cz), 0.006, 4, R_BRASS)
    # corners from the shop side's bottom-left (the region's x0, y0), so it reads upright from in here
    m.quad([TR(cw1, ch0, cz), TR(cw0, ch0, cz), TR(cw0, ch1, cz), TR(cw1, ch1, cz)], R_CARD)
    box3(m, ((cw0 + cw1) / 2, (ch0 + ch1) / 2, cz + 0.002), (cw1 - cw0, ch1 - ch0, 0.003), R_NOTICE)
    for sx in (cw0 + 0.01, cw1 - 0.01):
        m.tube([TR(sx, ch1, cz), TR((lx0 + lx1) / 2, 1.885, cz)], 0.002, 3, R_CABLE, caps=False)
    # gold-leaf lettering on the street side of the glass, read from the pavement: from inside it
    # is backwards, through the grime (each glyph pixel a small quad of brass, just outside the pane)
    lz = z + 0.004
    px = 0.017
    for word, top in (("OKOYE'S", 1.43), ('REPAIRS', 1.3)):
        cols = len(word) * 4 - 1
        x = (lx0 + lx1) / 2 - cols * px / 2
        for ch in word:
            for r, row in enumerate(FONT.get(ch, FONT[' '])):
                for c, bit in enumerate(row):
                    if bit == '1':
                        a, b = x + c * px, top - r * px
                        m.quad([TR(a, b - px, lz), TR(a + px, b - px, lz), TR(a + px, b, lz), TR(a, b, lz)][::-1], R_BRASS)
            x += 4 * px
    # the bell: a curled spring bracket from the head of the frame, the bell on its end
    bx = x0 + 0.35
    path = [TR(bx, hd + 0.05, RZ - 0.01)]
    for k in range(1, 9):
        a = k * 0.9
        path.append(TR(bx + 0.02 * math.sin(a), hd + 0.05 - 0.02 * math.cos(a) + 0.0, RZ - 0.01 - 0.022 * k))
    m.tube(path, 0.004, 4, R_METAL, caps=False)
    bc = path[-1]
    m.cyl(bc + Vector((0, 0, -0.0)), bc + Vector((0, 0, -0.065)), 0.012, 8, R_BRASS, r1=0.04)
    box3(m, (bx, hd + 0.05, RZ - 0.005), (0.04, 0.04, 0.01), R_BRASS)
    ob = m.to_object('SM_ShopFrontDoor', mat)
    g = mesh()
    gy0, gy1 = 0.98, hd - 0.07 - 0.12
    gx0, gx1 = lx0 + st, lx1 - st
    g.grid(lambda u, v: TR(gx0 + (gx1 - gx0) * u, gy0 + (gy1 - gy0) * v, z), 2, 3, R_PANE)
    gob = g.to_object('emit_glass', mat)
    gob.parent = ob
    sock = socket('SOCKET_Bell', bc + Vector((0, 0, -0.06)), ob)
    cols = ucx_game('SM_ShopFrontDoor', [(((x0 + x1) / 2, hd / 2, z), (x1 - x0, hd, 0.08))])
    return ob, cols, [gob], [sock]


def back_door(mat):
    m = mesh()
    x0, x1, hd = BDOOR
    z = -RZ - 0.03
    t = 0.05
    for x in (x0 + 0.035, x1 - 0.035):
        box3(m, (x, hd / 2, -RZ + 0.01), (0.07, hd, 0.06), R_FRAME)
    box3(m, ((x0 + x1) / 2, hd - 0.035, -RZ + 0.01), (x1 - x0, 0.07, 0.06), R_FRAME)
    lx0, lx1 = x0 + 0.07, x1 - 0.07
    st = 0.1
    for x in (lx0 + st / 2, lx1 - st / 2):
        box3(m, (x, (hd - 0.07) / 2, z), (st, hd - 0.07, t), R_DOORP)
    for y, hh in ((0.12, 0.24), (0.95, 0.12), (hd - 0.13, 0.12)):
        box3(m, ((lx0 + lx1) / 2, y, z), (lx1 - lx0 - 2 * st, hh, t), R_DOORP)
    # two panels below, the frosted glass above
    box3(m, ((lx0 + lx1) / 2, 0.57, z - 0.005), (lx1 - lx0 - 2 * st, 0.64, t - 0.02), R_DOORP)
    gx0, gx1, gy0, gy1 = lx0 + st, lx1 - st, 1.01, hd - 0.19
    m.quad([TR(gx0, gy0, z + 0.012), TR(gx1, gy0, z + 0.012), TR(gx1, gy1, z + 0.012), TR(gx0, gy1, z + 0.012)], R_DGLASS)
    # knob, hasp and padlock, a key hook; Okoye's coat on a peg by the door
    cyl3(m, (lx1 - 0.07, 1.0, z + 0.025), (lx1 - 0.07, 1.0, z + 0.07), 0.028, 8, R_BRASS)
    box3(m, (lx1 - 0.02, 1.2, z + 0.03), (0.12, 0.04, 0.01), R_METAL)
    box3(m, (lx1 + 0.06, 1.2, z + 0.03), (0.05, 0.06, 0.02), R_METAL)
    boxb(m, (lx1 + 0.02, 1.07, z + 0.05), (0.05, 0.06, 0.025), R_BRASS)
    cyl3(m, (lx1 + 0.02, 1.13, z + 0.05), (lx1 + 0.02, 1.17, z + 0.05), 0.012, 6, R_METAL, caps=False)
    # the coat: a dark wool coat hung by its loop, a scarf over it
    px = x0 - 0.35
    cyl3(m, (px, 1.75, -RZ + 0.0), (px, 1.75, -RZ + 0.08), 0.012, 6, R_BRASS)
    coat = [(-0.16, 1.72), (0.16, 1.72), (0.24, 0.95), (-0.24, 0.95)]
    m.quad([TR(px + coat[0][0], coat[0][1], -RZ + 0.07), TR(px + coat[3][0], coat[3][1], -RZ + 0.05), TR(px + coat[2][0], coat[2][1], -RZ + 0.05), TR(px + coat[1][0], coat[1][1], -RZ + 0.07)][::-1], R_COAT)
    boxb(m, (px, 0.95, -RZ + 0.05), (0.48, 0.77, 0.08), R_COAT)
    boxb(m, (px + 0.02, 1.25, -RZ + 0.1), (0.12, 0.48, 0.02), R_RED)
    ob = m.to_object('SM_ShopBackDoor', mat)
    cols = ucx_game('SM_ShopBackDoor', [(((x0 + x1) / 2, hd / 2, z), (x1 - x0, hd, 0.08)), ((px, 1.3, -RZ + 0.06), (0.5, 0.8, 0.12))])
    return ob, cols, [], []


# ---------------------------------------------------------------------------
# props (game frame, pivot base centre, front +Z)
# ---------------------------------------------------------------------------

def counter(mat):
    m = mesh()
    L, Ht, D = 4.0, 0.95, 0.62
    x0, x1 = -L / 2, L / 2
    case_x = x0 + 1.0
    # top: a thick varnished board with an overhang to the customer side
    slab(m, (0, Ht - 0.02, 0.03), (L + 0.04, 0.04, D + 0.06), R_WOOD)
    # carcass: plinth set back, panelled front, the case of valves at the west end
    boxb(m, (0, 0, -0.03), (L - 0.04, 0.08, D - 0.1), R_WOOD)
    n = 4
    for i in range(n):
        cx = case_x + (x1 - case_x) * (i + 0.5) / n
        boxb(m, (cx, 0.08, D / 2 - 0.03), ((x1 - case_x) / n, Ht - 0.12, 0.04), R_PANEL, seed=i)
    for x in [case_x + (x1 - case_x) * k / n for k in range(n + 1)]:
        boxb(m, (x, 0.08, D / 2 - 0.005), (0.05, Ht - 0.12, 0.02), R_WOOD)
    # the case: a glass front (dark, valves inside), a wooden frame, a glass top under the board's lip
    boxb(m, ((x0 + case_x) / 2, 0.08, D / 2 - 0.03), (case_x - x0, 0.25, 0.04), R_PANEL)
    m.quad([TR(x0 + 0.04, 0.34, D / 2 - 0.02), TR(case_x - 0.04, 0.34, D / 2 - 0.02), TR(case_x - 0.04, Ht - 0.06, D / 2 - 0.02), TR(x0 + 0.04, Ht - 0.06, D / 2 - 0.02)], R_CASEGL)
    for x in (x0 + 0.02, case_x):
        boxb(m, (x, 0.08, D / 2 - 0.01), (0.04, Ht - 0.12, 0.03), R_WOOD)
    # ends and back (staff side): open shelves with boxes of parts, a pile of manuals
    for x in (x0 + 0.02, x1 - 0.02):
        boxb(m, (x, 0.08, 0), (0.04, Ht - 0.12, D - 0.06), R_WOOD)
    for y in (0.08, 0.48):
        slab(m, (0, y + 0.01, -0.02), (L - 0.08, 0.02, D - 0.14), R_WOOD)
    for i, (x, w, h) in enumerate(((-1.4, 0.32, 0.22), (-0.9, 0.4, 0.28), (-0.35, 0.3, 0.18), (0.4, 0.36, 0.3), (1.05, 0.3, 0.2), (1.5, 0.4, 0.26))):
        boxb(m, (x, 0.1, -0.08), (w, h, 0.34), R_BOX, rot=(i * 7 % 5) - 2, seed=i)
    for i, x in enumerate((-1.6, -0.6, 0.9)):
        boxb(m, (x, 0.5, -0.06), (0.3, 0.06 + 0.02 * i, 0.22), R_PAPER, rot=4 * i - 3, seed=i)
    # on the top: the bell, the till, a receipt spike, the rubber mat, Okoye's tea
    t = Ht
    cyl3(m, (1.35, t, 0.12), (1.35, t + 0.012, 0.12), 0.045, 8, R_WOOD)
    m.cyl(TR(1.35, t + 0.012, 0.12), TR(1.35, t + 0.06, 0.12), 0.042, 8, R_BRASS, r1=0.012)
    cyl3(m, (1.35, t + 0.06, 0.12), (1.35, t + 0.075, 0.12), 0.006, 4, R_BRASS)
    # till: a body, a raked key bed, a drawer, a pop-up flag window
    tx = -0.95
    boxb(m, (tx, t, -0.05), (0.42, 0.14, 0.4), R_DARKM)
    m.quad([TR(tx - 0.2, t + 0.14, 0.15), TR(tx + 0.2, t + 0.14, 0.15), TR(tx + 0.2, t + 0.27, -0.03), TR(tx - 0.2, t + 0.27, -0.03)], R_KEYS)
    boxb(m, (tx, t + 0.14, -0.14), (0.4, 0.16, 0.18), R_DARKM)
    boxb(m, (tx, t + 0.3, -0.12), (0.22, 0.08, 0.06), R_METAL)
    # receipt spike with a sheaf of slips
    cyl3(m, (-0.42, t, 0.1), (-0.42, t + 0.012, 0.1), 0.04, 6, R_DARKM)
    cyl3(m, (-0.42, t + 0.012, 0.1), (-0.42, t + 0.17, 0.1), 0.003, 4, R_METAL, caps=False)
    for k in range(5):
        box3(m, (-0.42, t + 0.03 + k * 0.012, 0.1), (0.07, 0.002, 0.09), R_PAPER, rot=k * 23)
    # the rubber mat where repairs come over the counter
    m.quad([TR(-0.15, t + 0.003, 0.28), TR(0.55, t + 0.003, 0.28), TR(0.55, t + 0.003, -0.2), TR(-0.15, t + 0.003, -0.2)], R_MAT)
    # tea: a chipped mug on the staff side, cold, a second ring beside it
    cyl3(m, (-0.4, t, -0.18), (-0.4, t + 0.095, -0.18), 0.04, 8, R_MUG)
    m.tube([TR(-0.36, t + 0.075, -0.18), TR(-0.335, t + 0.07, -0.18), TR(-0.335, t + 0.03, -0.18), TR(-0.36, t + 0.025, -0.18)], 0.007, 4, R_MUG, caps=False)
    # a jam jar of screwdrivers and a pen
    cyl3(m, (-1.55, t, -0.12), (-1.55, t + 0.11, -0.12), 0.04, 7, R_GLASS)
    for k, (dx, dz) in enumerate(((0.01, 0.0), (-0.015, 0.01), (0.0, -0.015))):
        cyl3(m, (-1.55 + dx, t + 0.05, -0.12 + dz), (-1.55 + dx * 3, t + 0.2, -0.12 + dz * 3), 0.006, 4, R_RED if k == 1 else R_DARKM)
    ob = m.to_object('SM_ShopCounter', mat)
    # the hull reaches the top board's upper face (Ht + 0.02), not just Ht: a crouched eye level with
    # the counter must not see over a collider that sits under the visible lip (FEEL r5 #9)
    top = Ht + 0.02
    cols = ucx_game('SM_ShopCounter', [((0, top / 2, 0.03), (L + 0.04, top, D + 0.06))])
    return ob, cols, [], []


def shelving(mat, name, W, items):
    m = mesh()
    D, Ht = 0.45, 2.1
    for x in (-W / 2 + 0.02, W / 2 - 0.02):
        for z in (-D / 2 + 0.02, D / 2 - 0.02):
            boxb(m, (x, 0, z), (0.035, Ht, 0.035), R_METAL, seed=int(x * 10 + z * 10))
    levels = (0.06, 0.6, 1.1, 1.58, 2.06)
    for y in levels:
        slab(m, (0, y, 0), (W, 0.025, D), R_GREY, piece=1.0)
        box3(m, (0, y - 0.03, D / 2 - 0.01), (W, 0.04, 0.02), R_METAL)
    # cross-brace at the back
    for k in (0, 1):
        a = TR(-W / 2, 0.1 + k * 1.0, -D / 2 + 0.01)
        b = TR(W / 2, 1.0 + k * 1.0, -D / 2 + 0.01)
        m.tube([a, b], 0.006, 4, R_METAL, caps=False)
    for it in items:
        kind, lvl, x, w, h, d = it[:6]
        rot = it[6] if len(it) > 6 else 0
        y = levels[lvl] + 0.0125
        z = D / 2 - d / 2 - 0.03
        if kind == 'tv1':
            boxb(m, (x, y, z), (w, h, d), {'+x': R_TVSIDE, '-x': R_TVSIDE, '+y': R_TVSIDE, '-y': R_TV1, '+z': R_TVSIDE, '-z': R_DARKM}, rot=rot)
        elif kind == 'tv2':
            boxb(m, (x, y, z), (w, h, d), {'+x': R_GREY, '-x': R_GREY, '+y': R_GREY, '-y': R_TV2, '+z': R_GREY, '-z': R_DARKM}, rot=rot)
        elif kind == 'radio':
            boxb(m, (x, y, z), (w, h, d), {'+x': R_BAKE, '-x': R_BAKE, '+y': R_BAKE, '-y': R_RADIO, '+z': R_BAKE, '-z': R_BAKE}, rot=rot)
        elif kind == 'box':
            boxb(m, (x, y, z), (w, h, d), R_BOX, rot=rot, seed=int(x * 100))
        elif kind == 'valves':
            boxb(m, (x, y, z), (w, h, d), {'+x': R_BOX, '-x': R_BOX, '+y': R_BOX, '-y': R_VALVES, '+z': R_VALVES, '-z': R_BOX}, rot=rot)
        elif kind == 'coil':
            for k in range(3):
                cyl3(m, (x, y + 0.02 * k, z), (x, y + 0.02 * k + 0.018, z), w / 2 - 0.01 * k, 8, R_CABLE, caps=k == 2)
        if kind in ('tv1', 'tv2', 'radio') and it[-1] == 'tag':
            # a repair tag on a string, hanging off the front
            tx = x + w / 2 - 0.05
            ty = y + h
            m.quad([TR(tx, ty - 0.02, z + d / 2 + 0.005), TR(tx + 0.045, ty - 0.03, z + d / 2 + 0.006), TR(tx + 0.048, ty - 0.1, z + d / 2 + 0.008), TR(tx + 0.003, ty - 0.09, z + d / 2 + 0.007)], R_TAG)
    ob = m.to_object(name, mat)
    cols = ucx_game(name, [((0, Ht / 2 + 0.01, 0), (W, Ht + 0.02, D))])
    return ob, cols, [], []


def tv_stack(mat):
    m = mesh()
    boxb(m, (0, 0, 0), (0.62, 0.48, 0.5), R_BOX, seed=1)
    boxb(m, (0.02, 0.48, -0.02), (0.56, 0.42, 0.46), R_BOX, rot=4, seed=2)
    boxb(m, (0, 0.9, 0.02), (0.48, 0.38, 0.38), {'+x': R_TVSIDE, '-x': R_TVSIDE, '+y': R_TVSIDE, '-y': R_TV1, '+z': R_TVSIDE, '-z': R_DARKM}, rot=-6)
    boxb(m, (0.0, 0.0, 0.48), (0.4, 0.34, 0.34), {'+x': R_GREY, '-x': R_GREY, '+y': R_GREY, '-y': R_TV2, '+z': R_GREY, '-z': R_DARKM}, rot=10)
    ob = m.to_object('SM_TVStack', mat)
    cols = ucx_game('SM_TVStack', [((0, 0.64, 0.1), (0.66, 1.28, 0.78))])
    return ob, cols, [], []


def workbench(mat):
    m = mesh()
    W, D, Ht = 3.0, 0.75, 0.9
    slab(m, (0, Ht - 0.02, 0), (W, 0.04, D), R_BENCH, piece=1.0)
    box3(m, (0, Ht - 0.07, D / 2 - 0.02), (W - 0.04, 0.08, 0.03), R_WOOD)
    for x in (-W / 2 + 0.05, -0.5, 0.5, W / 2 - 0.05):
        for z in (-D / 2 + 0.05, D / 2 - 0.06):
            boxb(m, (x, 0, z), (0.06, Ht - 0.04, 0.06), R_WOOD, seed=int(x * 7 + z * 3))
    slab(m, (0, 0.2, 0), (W - 0.1, 0.02, D - 0.1), R_WOOD)
    # under the bench: a chassis waiting, cartons, a crate of dead valves
    boxb(m, (-1.0, 0.21, 0.0), (0.48, 0.3, 0.4), R_BOX, rot=3)
    boxb(m, (-0.35, 0.21, 0.02), (0.44, 0.22, 0.34), {'+x': R_TVSIDE, '-x': R_TVSIDE, '+y': R_PCB, '-y': R_TVSIDE, '+z': R_TVSIDE, '-z': R_TVSIDE})
    boxb(m, (0.9, 0.21, -0.05), (0.5, 0.18, 0.4), {'+x': R_BOX, '-x': R_BOX, '+y': R_VALVES, '-y': R_BOX, '+z': R_BOX, '-z': R_BOX})
    # the pegboard on its battens, tools hung in their outlines
    pz = -D / 2 + 0.02
    tiles(m, TR(-W / 2, Ht + 0.02, pz), Vector((1, 0, 0)), Vector((0, 0, 1)), W, 0.95, R_PEG, 0.5, 0.5)
    for i, x in enumerate((-1.3, -1.1, -0.9, -0.75)):
        boxb(m, (x, 1.35, pz + 0.02), (0.018, 0.2, 0.018), R_RED if i % 2 else R_DARKM)
        boxb(m, (x, 1.55, pz + 0.02), (0.008, 0.08, 0.008), R_METAL)
    for i, x in enumerate((-0.4, -0.25)):
        m.quad([TR(x - 0.03, 1.5, pz + 0.015), TR(x + 0.03, 1.5, pz + 0.015), TR(x + 0.012, 1.3, pz + 0.015), TR(x - 0.012, 1.3, pz + 0.015)], R_RED if i else R_DARKM)
    for k in range(3):
        cyl3(m, (0.45, 1.42, pz + 0.015 + k * 0.012), (0.45, 1.42, pz + 0.025 + k * 0.012), 0.1 - k * 0.012, 10, R_RED if k == 1 else R_CABLE, caps=False)
    box3(m, (0.95, 1.4, pz + 0.04), (0.35, 0.18, 0.04), R_PAPER, rot=0)
    # shelf over the pegboard: two cabinets of parts drawers, jars of screws, a dead radio
    sy = Ht + 1.0
    slab(m, (0, sy, -D / 2 + 0.13), (W, 0.025, 0.24), R_WOOD, piece=1.0)
    for x in (-1.2, -0.65):
        boxb(m, (x, sy + 0.0125, -D / 2 + 0.13), (0.48, 0.32, 0.2), {'+x': R_GREY, '-x': R_GREY, '+y': R_GREY, '-y': R_DRAWERS, '+z': R_GREY, '-z': R_GREY})
    for k, x in enumerate((0.1, 0.22, 0.34)):
        cyl3(m, (x, sy + 0.0125, -D / 2 + 0.14), (x, sy + 0.12, -D / 2 + 0.14), 0.045, 7, R_GLASS)
        cyl3(m, (x, sy + 0.12, -D / 2 + 0.14), (x, sy + 0.14, -D / 2 + 0.14), 0.047, 7, R_RED if k == 1 else R_METAL)
    boxb(m, (0.95, sy + 0.0125, -D / 2 + 0.14), (0.36, 0.22, 0.17), {'+x': R_BAKE, '-x': R_BAKE, '+y': R_BAKE, '-y': R_RADIO, '+z': R_BAKE, '-z': R_BAKE}, rot=-5)
    # on the bench (clear in the middle for the scope and the suit): a reel of solder, a multimeter, a tray of parts; a magnifier
    # (the soldering station itself is SM_SolderStation, build_shop_clutter.py, set at the east end)
    t = Ht
    cyl3(m, (0.65, t, 0.12), (0.65, t + 0.04, 0.12), 0.035, 8, R_METAL)
    cyl3(m, (0.65, t + 0.04, 0.12), (0.65, t + 0.05, 0.12), 0.012, 6, R_DARKM)
    boxb(m, (0.4, t, 0.08), (0.1, 0.035, 0.17), {'+x': R_DARKM, '-x': R_DARKM, '+y': R_KEYS, '-y': R_DARKM, '+z': R_DARKM, '-z': R_DARKM}, rot=12)
    m.tube([TR(0.4, t + 0.03, 0.17), TR(0.32, t + 0.004, 0.26), TR(0.12, t + 0.004, 0.22)], 0.003, 4, R_RED, caps=False)
    boxb(m, (-1.15, t, 0.2), (0.22, 0.03, 0.14), R_METAL, rot=-8)
    for k in range(6):
        boxb(m, (-1.2 + 0.03 * k, t + 0.03, 0.2 + 0.01 * (k % 3)), (0.012, 0.008, 0.02), R_RED if k % 2 else R_PCB)
    # an old chassis opened out at the west end, its board up
    boxb(m, (-1.25, t, -0.1), (0.3, 0.05, 0.36), R_METAL, rot=6)
    m.quad([TR(-1.38, t + 0.06, 0.05), TR(-1.12, t + 0.06, 0.06), TR(-1.13, t + 0.06, -0.26), TR(-1.38, t + 0.06, -0.27)], R_PCB)
    ob = m.to_object('SM_Workbench', mat)
    cols = ucx_game('SM_Workbench', [((0, Ht / 2, 0), (W, Ht, D)), ((0, Ht + 0.5, -D / 2 + 0.13), (W, 1.0, 0.26))])
    return ob, cols, [], []


def bench_lamp(mat):
    """An anglepoise clamped to the bench's back edge, its shade over the work. Pivot: the clamp's foot on the bench top."""
    m = mesh()
    boxb(m, (0, 0, 0), (0.06, 0.05, 0.08), R_DARKM)
    boxb(m, (0, -0.06, -0.035), (0.05, 0.06, 0.012), R_DARKM)
    p0 = Vector((0, 0.05, 0))
    p1 = Vector((0.02, 0.48, 0.12))
    p2 = Vector((0.05, 0.62, 0.48))
    for a, b in ((p0, p1), (p1, p2)):
        for dx in (-0.012, 0.012):
            cyl3(m, (a.x + dx, a.y, a.z), (b.x + dx, b.y, b.z), 0.006, 4, R_ENAMEL, caps=False)
    for p in (p1, p2):
        cyl3(m, (p.x - 0.02, p.y, p.z), (p.x + 0.02, p.y, p.z), 0.012, 6, R_METAL)
    # springs
    cyl3(m, (p0.x + 0.03, p0.y + 0.08, p0.z + 0.02), (p1.x + 0.03, p1.y - 0.1, p1.z - 0.02), 0.008, 5, R_METAL, caps=False)
    # the shade: an enamel cone tipped down toward the work
    sc = p2 + Vector((0, -0.03, 0.06))
    tip = sc + Vector((0, -0.17, 0.08))
    m.cyl(TR(*sc), TR(*tip), 0.03, 10, R_ENAMEL, r1=0.09, caps=False)
    ob = m.to_object('SM_BenchLamp', mat)
    bulb = mesh()
    bc = sc + Vector((0, -0.1, 0.045))
    bulb.cyl(TR(*(bc + Vector((0, 0.03, -0.012)))), TR(*(bc + Vector((0, -0.03, 0.012)))), 0.028, 6, R_DIAL, r1=0.02)
    bob = bulb.to_object('emit_bulb', mat)
    bob.parent = ob
    sock = socket('SOCKET_Light', TR(*(tip + Vector((0, -0.02, 0.01)))), ob)
    cols = ucx_game('SM_BenchLamp', [((0, 0.025, 0), (0.06, 0.05, 0.08))])
    return ob, cols, [bob], [sock]


SCOPE_W, SCOPE_H, SCOPE_D = 0.36, 0.26, 0.40
SCOPE_SCREEN = (-0.165, -0.015, 0.045, 0.215)   # x0, x1, y0, y1 on its face
SCOPE_DIAL = (0.1, 0.07)                         # x, y of the big knob on the face


def oscilloscope(mat):
    m = mesh()
    W, Hh, D = SCOPE_W, SCOPE_H, SCOPE_D
    fz = D / 2
    for x in (-W / 2 + 0.03, W / 2 - 0.03):
        for z in (-D / 2 + 0.04, D / 2 - 0.04):
            boxb(m, (x, 0, z), (0.04, 0.012, 0.04), R_DARKM)
    boxb(m, (0, 0.012, -0.01), (W, Hh, D - 0.02), {'+x': R_GREY, '-x': R_GREY, '+y': R_GREY, '-y': R_SCOPE, '+z': R_GREY, '-z': R_DARKM})
    # a bezel proud round the screen (a hood against the room light), knobs, a carry handle
    sx0, sx1, sy0, sy1 = SCOPE_SCREEN
    yb = 0.012
    for (cx, cy, w, h) in (((sx0 + sx1) / 2, yb + sy1 + 0.012, sx1 - sx0 + 0.04, 0.024), ((sx0 + sx1) / 2, yb + sy0 - 0.012, sx1 - sx0 + 0.04, 0.024),
                           (sx0 - 0.01, yb + (sy0 + sy1) / 2, 0.02, sy1 - sy0), (sx1 + 0.01, yb + (sy0 + sy1) / 2, 0.02, sy1 - sy0)):
        box3(m, (cx, cy, fz + 0.012), (w, h, 0.04), R_DARKM)
    for (x, y) in ((0.04, 0.2), (0.1, 0.2), (0.15, 0.2), (0.04, 0.13), (0.15, 0.13), (0.04, 0.06), (0.15, 0.06)):
        cyl3(m, (x, yb + y, fz - 0.01), (x, yb + y, fz + 0.012), 0.012, 6, R_DARKM)
    cyl3(m, (0.12, yb + 0.03, fz - 0.005), (0.12, yb + 0.03, fz + 0.006), 0.008, 6, R_RED)  # the power lamp's surround
    m.tube([TR(-W / 2 + 0.03, yb + Hh, -0.08), TR(-W / 2 + 0.03, yb + Hh + 0.04, -0.05), TR(W / 2 - 0.03, yb + Hh + 0.04, -0.05), TR(W / 2 - 0.03, yb + Hh, -0.08)], 0.01, 5, R_DARKM, caps=False)
    # the probe lead coiled over the top
    m.tube([TR(-0.08, yb + 0.03, fz + 0.01), TR(-0.12, yb + 0.0, fz + 0.12), TR(0.05, yb - 0.0, fz + 0.16), TR(0.12, yb, fz + 0.08)], 0.004, 4, R_CABLE, caps=False)
    ob = m.to_object('SM_Oscilloscope', mat)
    g = mesh()
    z = fz + 0.001

    def fn(u, v):
        bul = 0.006 * (1 - (2 * u - 1) ** 2 * 0.8) * (1 - (2 * v - 1) ** 2 * 0.8)
        return TR(sx0 + (sx1 - sx0) * u, yb + sy0 + (sy1 - sy0) * v, z + bul)
    # UVs 0..1 over the glass: the live trace is drawn into its own texture (M_..._Emit / a render target)
    g.grid(fn, 4, 3, (0, 0, N, N))
    scr = g.to_object('emit_screen', mat)
    scr.parent = ob
    me = scr.data
    if me.polygons[0].normal.y > 0:
        for p in me.polygons:
            p.flip()
    socks = [socket('SOCKET_Light', TR((sx0 + sx1) / 2, yb + (sy0 + sy1) / 2, fz + 0.08), ob),
             socket('SOCKET_Dial', TR(SCOPE_DIAL[0], yb + SCOPE_DIAL[1], fz), ob)]
    cols = ucx_game('SM_Oscilloscope', [((0, (Hh + 0.012) / 2, 0), (W, Hh + 0.012, D))])
    return ob, cols, [scr], socks


def scope_knob(mat):
    """The tuning knob: a fluted skirt, a cap, a white pointer line. Pivot on its axis at the panel; it faces +Z (three.js)."""
    m = mesh()
    cyl3(m, (0, 0, 0), (0, 0, 0.012), 0.03, 10, R_DARKM, phase=0.3)
    cyl3(m, (0, 0, 0.012), (0, 0, 0.03), 0.024, 10, R_DARKM, phase=0.3)
    box3(m, (0, 0.012, 0.031), (0.004, 0.022, 0.003), R_PAPER)
    ob = m.to_object('SM_ScopeKnob', mat)
    cols = ucx_game('SM_ScopeKnob', [((0, 0, 0.015), (0.06, 0.06, 0.03))])
    return ob, cols, [], []


SUIT_W, SUIT_H, SUIT_D = 0.34, 0.27, 0.12
CRACK_N = 64


def paint_crack(path):
    """
    The cracked screen of Mrs. Adeyemi's unit on its own 64 px texture (T_SuitCrack_D,
    M_SuitCrack; ART r10 #6: the atlas's 32 px cell drawn with straight lines read as a vector
    icon). Pixel-made, no smoothing: the dead tube's dark glass with a faint frozen static and a
    sheen across it; a spider-web crack from an impact by the chipped top-right corner (the
    drop down the stairs): crooked rays of uneven weight, each a light edge with its shadow, two
    broken rings between them, and chipped shards round a black pit at the impact. Rows are y up.
    """
    n = CRACK_N
    P = pk.Paint(n, seed=91)
    rng = np.random.default_rng(1207)
    img = np.zeros((n, n, 3), np.float32)
    base = np.array([0.075, 0.105, 0.098], np.float32)
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    img[:] = base
    # the frozen static: grey grain, every other row a little darker (the tube's lines)
    img += (rng.uniform(-0.035, 0.035, (n, n)) + rng.uniform(-0.015, 0.015, (n, 1)))[..., None]
    img[1::2] *= 0.88
    # the glass's sheen: a soft diagonal band from the top left, the bulge catching the room
    d = (xx - (n - yy)) / n
    img += (0.11 * np.exp(-((d + 0.35) / 0.12) ** 2))[..., None] * np.array([0.9, 1.0, 1.0], np.float32)
    # a vignette into the bezel
    r = np.hypot((xx - n / 2) / (n / 2), (yy - n / 2) / (n / 2))
    img *= (1.0 - 0.35 * np.clip(r - 0.6, 0, 1))[..., None]

    LIGHT = np.array([0.62, 0.68, 0.66], np.float32)
    DARK = np.array([0.02, 0.025, 0.025], np.float32)

    def put(x, y, col, k=1.0):
        xi, yi = int(round(x)), int(round(y))
        if 0 <= xi < n and 0 <= yi < n:
            img[yi, xi] = img[yi, xi] * (1 - k) + col * k

    def crack(x0, y0, x1, y1, w0, w1, bright=1.0):
        steps = int(max(abs(x1 - x0), abs(y1 - y0))) + 1
        for i in range(steps + 1):
            t = i / max(1, steps)
            x, y = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
            w = w0 + (w1 - w0) * t
            put(x + 1, y - 1, DARK, 0.8)                      # its shadow, down-right
            put(x, y, LIGHT, 0.85 * bright)
            if w > 1.4:
                put(x + (1 if (i % 3) else 0), y + (0 if (i % 3) else 1), LIGHT, 0.6 * bright)

    cx, cy = 43.0, 41.0
    rays = []
    angles = np.sort(rng.uniform(0, 2 * np.pi, 9))
    for k, a in enumerate(angles):
        length = rng.uniform(16, 46) if k % 3 else rng.uniform(34, 58)
        pts = [(cx, cy)]
        x, y, ang = cx, cy, a
        seg = 0
        while seg < length:
            step = rng.uniform(3, 7)
            ang += rng.uniform(-0.35, 0.35)
            x, y = x + np.cos(ang) * step, y + np.sin(ang) * step
            pts.append((x, y))
            seg += step
        rays.append(pts)
        w0 = 2.2 if k % 2 == 0 else 1.6
        for i in range(len(pts) - 1):
            t0, t1 = i / (len(pts) - 1), (i + 1) / (len(pts) - 1)
            crack(*pts[i], *pts[i + 1], w0 * (1 - t0) + 1.0 * t0, w0 * (1 - t1) + 1.0 * t1, 1.0 - 0.35 * t1)
        # a hairline branch off the longer rays
        if len(pts) > 4 and rng.random() < 0.7:
            bx, by = pts[len(pts) // 2]
            ba = a + rng.choice((-1, 1)) * rng.uniform(0.5, 0.9)
            crack(bx, by, bx + np.cos(ba) * rng.uniform(5, 10), by + np.sin(ba) * rng.uniform(5, 10), 1.0, 1.0, 0.6)

    def at(pts, rad):
        """The point of a ray at distance `rad` from the impact (or its end)."""
        for p in pts:
            if np.hypot(p[0] - cx, p[1] - cy) >= rad:
                return p
        return None

    # the broken rings: a segment between neighbouring rays at each radius, most of them
    for rad, keep in ((7.0, 0.9), (15.0, 0.7), (25.0, 0.45)):
        for i in range(len(rays)):
            if rng.random() > keep:
                continue
            p, q = at(rays[i], rad), at(rays[(i + 1) % len(rays)], rad)
            if p is not None and q is not None and np.hypot(p[0] - q[0], p[1] - q[1]) < 24:
                crack(p[0], p[1], q[0], q[1], 1.0, 1.0, 0.8)

    # chipped shards between the rays inside the first ring: some lifted (catching light), some
    # sunk (dark), and the black pit of the impact with a bright lip
    for i in range(len(rays)):
        p, q = at(rays[i], 7.0), at(rays[(i + 1) % len(rays)], 7.0)
        if p is None or q is None:
            continue
        tone = 1.45 if i % 3 == 0 else (0.45 if i % 3 == 1 else 1.0)
        for u in np.linspace(0.15, 0.85, 6):
            for v in np.linspace(0.2, 0.8, 4):
                x = cx + (p[0] - cx) * v + (q[0] - p[0]) * u * v
                y = cy + (p[1] - cy) * v + (q[1] - p[1]) * u * v
                xi, yi = int(round(x)), int(round(y))
                if 0 <= xi < n and 0 <= yi < n:
                    img[yi, xi] = np.clip(img[yi, xi] * tone + (0.03 if tone > 1 else 0.0), 0, 1)
    for dx in range(-2, 3):
        for dy in range(-2, 3):
            if dx * dx + dy * dy <= 4:
                put(cx + dx, cy + dy, DARK, 0.95)
    for dx, dy in ((-2, 2), (-1, 3), (1, 3), (3, 1), (-3, 0)):
        put(cx + dx, cy + dy, LIGHT, 0.7)
    P.img = np.clip(img, 0, 1)
    return P.save(path, 'T_SuitCrack_D')


def suit_unit(mat, crack_mat=None):
    """Mrs. Adeyemi's chest unit: the Halcyon screen box, dropped down the stairs. Pivot: bottom centre, screen to +Z."""
    m = mesh()
    W, Hh, D = SUIT_W, SUIT_H, SUIT_D
    boxb(m, (0, 0, -0.01), (W, Hh, D - 0.02), {'+x': R_HOUSING, '-x': R_HOUSING, '+y': R_HOUSING, '-y': R_HOUSING, '+z': R_HOUSING, '-z': R_GREY})
    # bezel lip round the screen, a corner knocked in, strap loops and the webbing hanging
    fz = D / 2 - 0.01
    for (cx, cy, w, h) in ((0, Hh - 0.02, W, 0.04), (0, 0.02, W, 0.04), (-W / 2 + 0.02, Hh / 2, 0.04, Hh), (W / 2 - 0.02, Hh / 2, 0.04, Hh)):
        box3(m, (cx, cy, fz + 0.008), (w, h, 0.016), R_HOUSING)
    box3(m, (W / 2 - 0.03, Hh - 0.025, fz + 0.018), (0.05, 0.04, 0.012), R_GREY, rot=8)   # the chipped corner
    for x in (-W / 2 + 0.05, W / 2 - 0.05):
        box3(m, (x, Hh + 0.012, -0.01), (0.04, 0.024, 0.03), R_DARKM)
        m.tube([TR(x, Hh + 0.02, -0.01), TR(x + 0.01 * (1 if x > 0 else -1), Hh + 0.05, -0.04), TR(x + 0.03 * (1 if x > 0 else -1), Hh - 0.05, -0.07), TR(x + 0.04 * (1 if x > 0 else -1), 0.02, -0.07)], 0.012, 4, R_WEB, caps=False)
    # the repair tag tied to the right loop: ADEYEMI
    m.quad([TR(W / 2 - 0.04, Hh - 0.0, fz + 0.02), TR(W / 2 + 0.02, Hh - 0.02, fz + 0.02), TR(W / 2 + 0.03, Hh - 0.1, fz + 0.022), TR(W / 2 - 0.03, Hh - 0.08, fz + 0.022)], R_TAG)
    ob = m.to_object('SM_SuitChestUnit', mat)
    # the screen on its own 64 px texture (paint_crack), the whole of it across the glass
    g = mesh() if crack_mat is None else pk.PMesh(atlas=CRACK_N, density=64)
    x0, x1, y0, y1 = -W / 2 + 0.04, W / 2 - 0.04, 0.04, Hh - 0.04
    g.grid(lambda u, v: TR(x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, fz + 0.002 + 0.004 * (1 - (2 * u - 1) ** 2) * (1 - (2 * v - 1) ** 2)), 4, 3,
           R_SCRCRACK if crack_mat is None else (0, 0, CRACK_N, CRACK_N))
    scr = g.to_object('emit_screen', mat if crack_mat is None else crack_mat)
    scr.parent = ob
    me = scr.data
    if me.polygons[0].normal.y > 0:
        for p in me.polygons:
            p.flip()
    cols = ucx_game('SM_SuitChestUnit', [((0, Hh / 2, 0), (W, Hh, D))])
    return ob, cols, [scr], []


def suit_rack(mat):
    """A wall rail of suits waiting for repair, hung by their harness; screens dark; tags. Pivot base centre on the wall, front +Z."""
    m = mesh()
    W = 2.2
    ry = 1.9
    cyl3(m, (-W / 2, ry, 0.12), (W / 2, ry, 0.12), 0.014, 6, R_METAL)
    for x in (-W / 2 + 0.05, 0, W / 2 - 0.05):
        boxb(m, (x, ry - 0.06, 0.06), (0.03, 0.08, 0.13), R_DARKM)
        box3(m, (x, ry - 0.02, 0.005), (0.08, 0.14, 0.01), R_DARKM)
    for i, x in enumerate((-0.7, 0.0, 0.7)):
        cz = 0.12
        top = ry - 0.42
        # harness straps over the rail to the unit's shoulders
        for s in (-1, 1):
            m.tube([TR(x + s * 0.12, top + SUIT_H, cz + 0.02), TR(x + s * 0.04, ry + 0.015, cz), TR(x + s * 0.02, ry + 0.015, cz - 0.02), TR(x + s * 0.1, top + SUIT_H, cz - 0.1)], 0.012, 4, R_WEB, caps=False)
        # back unit (behind) and chest unit (front), tilted a little on the hang
        rot = (-4, 3, -2)[i]
        boxb(m, (x, top, cz - 0.12), (0.3, 0.24, 0.08), R_HOUSING, rot=rot)
        face = R_PCB if i == 1 else R_SCRDARK
        boxb(m, (x, top, cz + 0.04), (SUIT_W, SUIT_H, SUIT_D), {'+x': R_HOUSING, '-x': R_HOUSING, '+y': R_HOUSING, '-y': face, '+z': R_HOUSING, '-z': R_HOUSING}, rot=rot)
        # waist straps hanging slack
        for s in (-1, 1):
            m.tube([TR(x + s * 0.15, top + 0.02, cz + 0.05), TR(x + s * 0.17, top - 0.25, cz + 0.07), TR(x + s * 0.14, top - 0.5, cz + 0.06)], 0.011, 4, R_WEB, caps=False)
        m.quad([TR(x + 0.08, top - 0.01, cz + 0.115), TR(x + 0.14, top - 0.015, cz + 0.116), TR(x + 0.145, top - 0.09, cz + 0.118), TR(x + 0.085, top - 0.085, cz + 0.117)], R_TAG)
        if i == 0:
            # masking tape across a crack
            m.quad([TR(x - 0.12, top + 0.2, cz + 0.112), TR(x + 0.02, top + 0.12, cz + 0.112), TR(x + 0.03, top + 0.14, cz + 0.112), TR(x - 0.11, top + 0.22, cz + 0.112)], R_PAPER)
    ob = m.to_object('SM_SuitRack', mat)
    cols = ucx_game('SM_SuitRack', [((0, 1.25, 0.12), (W, 1.0, 0.26))])
    return ob, cols, [], []


def radio(mat):
    m = mesh()
    W, Hh, D = 0.34, 0.2, 0.16
    boxb(m, (0, 0, 0), (W, Hh, D), {'+x': R_BAKE, '-x': R_BAKE, '+y': R_BAKE, '-y': R_RADIO, '+z': R_BAKE, '-z': R_BAKE})
    cyl3(m, (-W / 2, Hh, 0), (W / 2, Hh, 0), D / 2, 8, R_BAKE, caps=True)
    for x in (-0.1, 0.1):
        cyl3(m, (x, 0.035, D / 2), (x, 0.035, D / 2 + 0.018), 0.016, 6, R_DARKM)
    m.tube([TR(W / 2 - 0.02, 0.02, -D / 2), TR(W / 2 + 0.05, 0.004, -D / 2 - 0.1), TR(W / 2 + 0.3, 0.004, -D / 2 - 0.15)], 0.004, 4, R_CABLE, caps=False)
    ob = m.to_object('SM_Radio', mat)
    d = mesh()
    d.quad([TR(-0.11, 0.11, D / 2 + 0.002), TR(0.11, 0.11, D / 2 + 0.002), TR(0.11, 0.155, D / 2 + 0.002), TR(-0.11, 0.155, D / 2 + 0.002)], R_DIAL)
    dob = d.to_object('emit_dial', mat)
    dob.parent = ob
    cols = ucx_game('SM_Radio', [((0, (Hh + D / 2) / 2, 0), (W, Hh + D / 2, D))])
    return ob, cols, [dob], []


def framed_photo(mat):
    m = mesh()
    W, Hh = 0.3, 0.24
    for (cx, cy, w, h) in ((0, Hh - 0.015, W, 0.03), (0, 0.015, W, 0.03), (-W / 2 + 0.015, Hh / 2, 0.03, Hh), (W / 2 - 0.015, Hh / 2, 0.03, Hh)):
        box3(m, (cx, cy, 0.012), (w, h, 0.024), R_WOOD)
    m.grid(lambda u, v: TR(-W / 2 + 0.03 + (W - 0.06) * u, 0.03 + (Hh - 0.06) * v, 0.008), 3, 3, R_PHOTO)
    box3(m, (0, Hh / 2, 0.002), (W - 0.02, Hh - 0.02, 0.004), R_WOOD)
    ob = m.to_object('SM_FramedPhoto', mat)
    cols = ucx_game('SM_FramedPhoto', [((0, Hh / 2, 0.012), (W, Hh, 0.024))])
    return ob, cols, [], []


def calendar(mat):
    m = mesh()
    W, Hh = 0.3, 0.44
    m.grid(lambda u, v: TR(-W / 2 + W * u, Hh * v, 0.004 + 0.006 * v * (1 - v)), 2, 3, R_CAL)
    m.quad([TR(-W / 2, Hh * 0.55, 0.002), TR(-W / 2, Hh, 0.002), TR(W / 2, Hh, 0.002), TR(W / 2, Hh * 0.55, 0.002)], R_PAPER)
    cyl3(m, (0, Hh + 0.02, 0), (0, Hh + 0.02, 0.02), 0.004, 4, R_METAL)
    # Okoye's own notice beside it: the Halcyon compliance card every shop must show
    m.quad([TR(W / 2 + 0.05, 0.12, 0.003), TR(W / 2 + 0.25, 0.12, 0.003), TR(W / 2 + 0.25, 0.38, 0.003), TR(W / 2 + 0.05, 0.38, 0.003)], R_NOTICE)
    ob = m.to_object('SM_Calendar', mat)
    cols = ucx_game('SM_Calendar', [((0.1, 0.22, 0.006), (0.6, 0.46, 0.012))])
    return ob, cols, [], []


def wall_clock(mat):
    m = pk.PMesh(atlas=N, density=110)
    r = 0.15
    cyl3(m, (0, r, 0), (0, r, 0.05), r, 12, R_DARKM, cap_r=R_CLOCK)
    ob = m.to_object('SM_WallClock', mat)
    cols = ucx_game('SM_WallClock', [((0, r, 0.025), (2 * r, 2 * r, 0.05))])
    return ob, cols, [], []


def stool(mat):
    m = mesh()
    cyl3(m, (0, 0.62, 0), (0, 0.66, 0), 0.17, 10, R_WOOD)
    for k in range(4):
        a = k * math.pi / 2 + math.pi / 4
        top = (math.cos(a) * 0.11, 0.62, math.sin(a) * 0.11)
        bot = (math.cos(a) * 0.17, 0.0, math.sin(a) * 0.17)
        cyl3(m, bot, top, 0.016, 5, R_WOOD, caps=False)
    for k in range(4):
        a0 = k * math.pi / 2 + math.pi / 4
        a1 = a0 + math.pi / 2
        cyl3(m, (math.cos(a0) * 0.155, 0.22, math.sin(a0) * 0.155), (math.cos(a1) * 0.155, 0.22, math.sin(a1) * 0.155), 0.01, 4, R_METAL, caps=False)
    ob = m.to_object('SM_Stool', mat)
    cols = ucx_game('SM_Stool', [((0, 0.33, 0), (0.34, 0.66, 0.34))])
    return ob, cols, [], []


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


ROOM_SPACE = {'SM_ShopShell', 'SM_ShopWindow', 'SM_ShopFrontDoor', 'SM_ShopBackDoor'}


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    img = paint(os.path.join(ROOT, 'art/textures/T_OkoyeShop_D.png'))
    mat = pk.make_material('M_OkoyeShop', img)
    crack_mat = pk.make_material('M_SuitCrack', paint_crack(os.path.join(ROOT, 'art/textures/T_SuitCrack_D.png')))
    builders = [shell, shop_window, front_door, back_door, counter,
                lambda mt: shelving(mt, 'SM_ShelfTVs', 1.8, [
                    ('tv1', 0, -0.45, 0.62, 0.5, 0.42, 0, 'tag'), ('box', 0, 0.38, 0.5, 0.36, 0.38, 3),
                    ('tv2', 1, -0.5, 0.42, 0.34, 0.34, -4, 'tag'), ('tv2', 1, 0.05, 0.4, 0.32, 0.32, 6), ('radio', 1, 0.6, 0.34, 0.2, 0.16, 0, 'tag'),
                    ('radio', 2, -0.6, 0.34, 0.2, 0.16, 5), ('radio', 2, -0.15, 0.3, 0.18, 0.15, -3, 'tag'), ('tv1', 2, 0.45, 0.44, 0.36, 0.36, 2),
                    ('box', 3, -0.5, 0.45, 0.3, 0.38, -2), ('valves', 3, 0.05, 0.36, 0.12, 0.3, 4), ('tv2', 3, 0.55, 0.38, 0.3, 0.3, -7, 'tag'),
                    ('box', 4, -0.3, 0.6, 0.3, 0.36, 0), ('box', 4, 0.35, 0.5, 0.22, 0.36, 4)]),
                lambda mt: shelving(mt, 'SM_ShelfRadios', 1.2, [
                    ('radio', 0, -0.3, 0.34, 0.2, 0.16, 3), ('box', 0, 0.3, 0.44, 0.34, 0.38, -2),
                    ('radio', 1, -0.3, 0.34, 0.2, 0.16, -4, 'tag'), ('radio', 1, 0.25, 0.3, 0.18, 0.15, 6),
                    ('valves', 2, -0.25, 0.36, 0.12, 0.3, -3), ('coil', 2, 0.3, 0.26, 0.06, 0.26, 0),
                    ('tv2', 3, 0.0, 0.42, 0.34, 0.34, 4, 'tag'), ('box', 4, 0.0, 0.7, 0.26, 0.36, -3)]),
                tv_stack, workbench, bench_lamp, lambda mt: suit_unit(mt, crack_mat), radio,
                framed_photo, calendar, wall_clock, stool]
    built = [b(mat) for b in builders]
    for ob, cols, emits, socks in built:
        for c in cols:
            c.hide_render = True
    for ob, cols, emits, socks in built:
        if ob.name in ROOM_SPACE:
            pk.bake_ao(ob, occluders=tuple(emits), planes=((H, -1), (0.0, 1)) if ob.name == 'SM_ShopShell' else ((0.0, 1),), samples=24, distance=0.5, strength=0.75, lift=0.3)
        else:
            pk.bake_ao(ob, occluders=tuple(emits), planes=((0.0, 1),), samples=24, distance=0.2, strength=0.75, lift=0.3)
        for e in emits:
            pk.white_col(e)
    total = 0
    for ob, cols, emits, socks in built:
        for o in [*emits, *socks]:
            o['want'] = o.name.split('.')[0]
    for ob, cols, emits, socks in built:
        objs = [ob, *emits, *cols, *socks]
        # several props carry a SOCKET_Light / emit_glass / emit_screen: Blender keeps names
        # unique, so the one being exported takes the plain name for its files
        for o in [*emits, *socks]:
            other = bpy.data.objects.get(o['want'])
            if other is not None and other is not o:
                other.name = other['want'] + '_parked'
            o.name = o['want']
        for c in cols:
            c.hide_render = False
        tris = sum(len(p.vertices) - 2 for o in [ob, *emits] for p in o.data.polygons)
        total += tris
        print(f'{ob.name}: {tris} tris, {len(emits)} emit, {len(cols)} UCX, sockets {[s.name for s in socks]}')
        export_glb(os.path.join(ROOT, f'public/assets/models/props/{ob.name}.glb'), objs)
        pk.export_fbx(os.path.join(ROOT, f'art/export/unreal/props/{ob.name}.fbx'), objs, ob.name, empties=bool(socks))
    print(f'total {total} tris')
    img.filepath = '//../textures/T_OkoyeShop_D.png'
    os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art/source/SM_OkoyeShop.blend'), relative_remap=True)


if __name__ == '__main__':
    main()
