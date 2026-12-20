"""
The childhood apartment (P.1 "The TV Night", P.2 "Morning"): Leah's family flat,
eighteen years before the story, a small late-2000s rental on the third floor.

    <blender python> art/sets/build_flat.py

A set is a kit (art/props/propkit.py conventions): the rooms are level-kit shells in
apartment space (pivot at the apartment origin: the scene places them at [0, 0, 0]),
the furniture and dressing are props (pivot at the base centre, front -Y). Two atlases,
one material each, so the whole set draws in two calls:

  T_FlatShell_D (256)   wallpapers, paint, parquet, carpet, lino, ceiling, skirting,
                       door and window joinery: seamless 0.5 m tiles, mapped one tile
                       per quad (the quads also carry the prelit candle pools)
  T_FlatProps_D (256)   furniture, dishes, the kid's drawings, the calendar, the photos

Shells (apartment space, metres; game frame: +Y up, -Z north; Blender (x, -z, y)):
  SM_Flat_ShellLiving   living room + kitchen corner, x -3..2, z -1..3: archway to the
                       hall (N), the front door opening (E), two windows (S)
  SM_Flat_ShellHall     hall x -0.5..0.5, z -4.6..-1: the parents' door (W), the
                       bathroom (E, a dark tiled box behind an ajar door), Leah's
                       height marks on her door frame
  SM_Flat_ShellBedroom  Leah's room x -1.6..1.6, z -7.6..-4.6, a window (W) with
                       `emit_glass`, and the built-in closet x -0.62..0.62, z -8.35..-7.6

Props (base centre, front -Y = the game's +Z at rotY 0):
  SM_Flat_Door, SM_Flat_FrontDoor, SM_Flat_ClosetDoor (hinge on the +X edge: the scene
  swings it about SOCKET_Hinge), SM_Flat_Bookcase, SM_Flat_Sofa, SM_Flat_Armchair,
  SM_Flat_CoffeeTable, SM_Flat_DiningTable, SM_Flat_Dinner (the meal left mid-way, on the
  table top: pivot at the top's centre), SM_Flat_Radio, SM_Flat_Kitchen, SM_Flat_Fridge,
  SM_Flat_Calendar, SM_Flat_WallPhone, SM_Flat_Photos, SM_Flat_TVCabinet, SM_Flat_CRT
  (`emit_screen`, SOCKET_Light), SM_Flat_ChestTV (the father's rig, dropped face down
  with its belts cut: P.2), SM_Flat_Rug, SM_Flat_Curtains, SM_Flat_CoatHooks,
  SM_Flat_ArchBlanket (P.1: a curtain nailed over the hall arch, drawn aside by the scene),
  SM_Flat_Drawings, SM_Flat_KidBed, SM_Flat_KidDesk, SM_Flat_Dresser, SM_Flat_Toys,
  SM_Flat_ClosetInside, SM_Flat_KidWall (the wall over Leah's bed: her name in painted
  letters, her crayon drawings, the shelf of small treasures, the pencil height chart up to
  nine, glow stars on the ceiling, the socket with the night light pulled out of it and
  dropped: "Lights off"), SM_Flat_KidFloor (her school bag slumped by the desk, the lunch
  tin, her shoes kicked off by the bed), SM_Flat_CRTDead (P.2: the living-room set after
  the night, dark dead glass catching the window, its cord pulled out of the wall),
  SM_Flat_Chest (the parents' tallboy) and SM_Flat_Mattress / SM_Flat_MattressDown (their
  mattress on its end against the front door; slid down flat by morning): the barricade
  SM_Flat_DoorSplinters (P.1: what Leah's door leaves at its latch side when it is burst in:
  the torn jamb chunk with its strike plate, a sliver hanging off the jamb, slivers on the boards)

Each: UCX_<name>_NN collision boxes hugging what is seen, baked AO (and the shells'
grime) in the Col vertex colour. Writes public/assets/models/sets/flat/<SM>.glb,
art/export/unreal/sets/flat/<SM>.fbx (read back by charkit.assert_fbx_unreal_prop),
art/textures/T_FlatShell_D.png, T_FlatProps_D.png, art/source/SM_Flat.blend.
Placement: src/scenes/flat/FlatScene.ts (the same numbers; keep them in step).
"""

import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'props'))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'lib'))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import propkit as pk  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(HERE))
N = 256
H = 2.45           # ceiling
DOOR_H = 2.05      # door openings
TILE = 0.5         # metres per wall / floor tile


def TR(x, y, z):
    """Game coordinates (three.js: +Y up, -Z north) to Blender (Z up)."""
    return Vector((x, -z, y))


# ---------------------------------------------------------------------------
# atlases (pixel rects x0 y0 x1 y1, rows bottom-up)
# ---------------------------------------------------------------------------
# shell
S_WALL_LIV = (0, 192, 64, 256)
S_WALL_HALL = (64, 192, 128, 256)
S_WALL_BED = (128, 192, 192, 256)
S_TILE_BATH = (192, 192, 256, 256)
S_FLOOR_WOOD = (0, 128, 64, 192)
S_CARPET = (64, 128, 128, 192)
S_LINO = (128, 128, 192, 192)
S_CEIL = (192, 128, 256, 192)
S_SKIRT = (0, 112, 64, 128)
S_TRIM = (64, 112, 128, 128)
S_TRIM_MARKS = (128, 112, 192, 128)   # Leah's door frame: pencil height marks
S_SILL = (192, 112, 256, 128)
S_CLOSET_WALL = (0, 64, 64, 112)
S_GLASS = (64, 96, 96, 112)
S_DARK = (96, 96, 128, 112)
S_WIN_FRAME = (128, 96, 192, 112)

# props
P_VENEER = (0, 192, 64, 256)
P_SOFA = (64, 192, 128, 256)
P_BOOKS = (128, 224, 192, 256)
P_RUG = (192, 192, 256, 256)
P_PAINT = (128, 192, 160, 224)        # cream painted wood (doors, desk)
P_FRONT = (160, 192, 192, 224)        # the front door's brown paint
P_ENAMEL = (0, 160, 32, 192)          # fridge / stove white enamel
P_COUNTER = (32, 160, 64, 192)        # laminate worktop
P_CUPBOARD = (64, 160, 96, 192)
P_CRT_FACE = (96, 160, 128, 192)
P_CRT_CASE = (128, 160, 160, 192)
P_SNOW = (160, 160, 192, 192)
P_DRAWINGS = (192, 128, 256, 192)     # four kid drawings, 32 x 32 each
P_DUVET = (0, 128, 64, 160)
P_PLATE = (64, 144, 80, 160)
P_FOOD = (80, 144, 96, 160)
P_GLASS = (96, 144, 112, 160)
P_METAL = (112, 144, 128, 160)
P_CALENDAR = (128, 128, 160, 160)
P_PHOTO = (160, 128, 192, 160)
P_RADIO = (64, 128, 96, 144)
P_COAT = (96, 128, 112, 144)
P_YELLOW = (112, 128, 128, 144)
P_DARK = (0, 112, 16, 128)
P_BRASS = (16, 112, 32, 128)
P_LEATHER = (32, 112, 48, 128)
P_TAPE = (48, 112, 64, 128)
P_CLOTH = (64, 96, 128, 128)          # the kid's clothes in the closet
P_CURTAIN = (128, 64, 192, 128)
P_TOYS = (192, 96, 256, 128)
P_CHAIRFAB = (0, 96, 32, 112)
P_WOOD = (32, 96, 64, 112)
P_PILLOW = (0, 64, 32, 96)
P_BUNNY = (32, 64, 64, 96)
P_CARD = (64, 64, 96, 96)             # cardboard boxes
P_TVBACK = (96, 64, 128, 96)
P_CHEST_FACE = (192, 64, 224, 96)     # the father's set's face (dead)
P_DEADGLASS = (224, 64, 256, 96)      # a dead tube's glass: near black, the window in it, a crack
# Leah's room (the bottom band of the atlas)
P_KIDART = (0, 0, 64, 64)             # four more drawings over her bed, 32 x 32 each
P_HEIGHT = (64, 0, 72, 64)            # the height chart: a strip of card, pencil marks to nine
P_SIGN = (72, 16, 136, 32)            # her name in painted wooden letters
P_BAG = (72, 32, 104, 64)             # the school bag: faded teal canvas, a scuffed reflector
P_LUNCH = (104, 32, 120, 48)          # the lunch tin: rust red, a cartoon worn off
P_SHOES = (120, 32, 136, 48)          # little navy canvas shoes, white toe caps gone grey
P_NIGHT = (104, 48, 120, 64)          # the night light's moon: cream plastic
P_SOCKET = (120, 48, 136, 64)         # a wall socket plate, yellowed
P_STARS = (136, 48, 152, 64)          # glow stars: pale green-white plastic
# the barricade (P.1's front door; P.2 shoved in): the parents' things dragged out of their room
P_TICKING = (160, 0, 224, 48)         # mattress ticking: slate stripes on old cream, a tide mark, the tufts
P_CHEST = (224, 0, 256, 48)           # the parents' tallboy: walnut-effect veneer, scuffed through at the edges


def paint_shell(path):
    p = pk.Paint(N, seed=21, base=(0.5, 0.5, 0.5))
    rng = p.rng
    # living room: nicotine cream paper, faded double stripes and a small leaf sprig
    p.fill(S_WALL_LIV, '#a89a78')
    p.mottle(S_WALL_LIV, 12, 0.05, steps=4)
    p.stripes(S_WALL_LIV, 16, 1, '#8c7d5c', 0.6, offset=3)
    p.stripes(S_WALL_LIV, 16, 1, '#8c7d5c', 0.45, offset=6)
    R = p.reg(S_WALL_LIV)
    for y0 in (6, 38):
        for x0 in (11, 43):
            for dy in range(5):
                R[y0 + dy, x0] = p.hex('#7c6c4c')
            R[y0 + 3, x0 - 1] = R[y0 + 3, x0 + 1] = p.hex('#86704c')
            R[y0 + 4, x0 - 2] = R[y0 + 4, x0 + 2] = p.hex('#86704c')
    p.grain(S_WALL_LIV, 0.03)
    # hall: cream emulsion over lining paper, scuffs low down, a seam
    p.fill(S_WALL_HALL, '#b2a88a')
    p.mottle(S_WALL_HALL, 10, 0.05, steps=4)
    p.grain(S_WALL_HALL, 0.03)
    p.reg(S_WALL_HALL)[:, 31:32] *= 0.94
    # Leah's room: dusty blue paper, little cream stars and moons, faded
    p.fill(S_WALL_BED, '#6e8290')
    p.mottle(S_WALL_BED, 12, 0.06, steps=4)
    R = p.reg(S_WALL_BED)
    for (x, y) in ((8, 10), (40, 26), (24, 46), (56, 58), (14, 30), (48, 4)):
        R[y, x - 1:x + 2] = p.hex('#c8c0a0')
        R[y - 1:y + 2, x] = p.hex('#c8c0a0')
    for (x, y) in ((30, 12), (6, 52)):
        R[y:y + 3, x] = p.hex('#c8bc94')
        R[y, x + 1] = R[y + 2, x + 1] = p.hex('#c8bc94')
    p.grain(S_WALL_BED, 0.04)
    # bathroom tiles: off-white squares, grey grout, the grout gone black low down
    p.fill(S_TILE_BATH, '#a8aca4')
    p.stripes(S_TILE_BATH, 16, 1, '#5a5c58', 1.0)
    p.stripes(S_TILE_BATH, 16, 1, '#5a5c58', 1.0, axis=1)
    p.grain(S_TILE_BATH, 0.04)
    # parquet: short oak strips in a basket weave, worn pale where people walk
    p.fill(S_FLOOR_WOOD, '#6c4c30')
    R = p.reg(S_FLOOR_WOOD)
    for by in range(4):
        for bx in range(4):
            x0, y0 = bx * 16, by * 16
            vert = (bx + by) % 2 == 0
            for k in range(4):
                tone = 0.82 + 0.3 * rng.random()
                if vert:
                    R[y0:y0 + 16, x0 + k * 4:x0 + k * 4 + 4] *= tone
                    R[y0:y0 + 16, x0 + k * 4] *= 0.72
                else:
                    R[y0 + k * 4:y0 + k * 4 + 4, x0:x0 + 16] *= tone
                    R[y0 + k * 4, x0:x0 + 16] *= 0.72
    p.mottle(S_FLOOR_WOOD, 8, 0.08)
    p.grain(S_FLOOR_WOOD, 0.08, run=2)
    # carpet: a blue-grey loop pile, a darker stain, flattened paths
    p.fill(S_CARPET, '#4e5560')
    p.mottle(S_CARPET, 6, 0.12, steps=5)
    p.grain(S_CARPET, 0.14)
    # kitchen lino: a cream and tan diamond check
    p.fill(S_LINO, '#a89c7c')
    R = p.reg(S_LINO)
    yy, xx = np.mgrid[0:64, 0:64]
    R[((xx // 16) + (yy // 16)) % 2 == 0] *= np.array([0.78, 0.72, 0.62], np.float32)
    p.mottle(S_LINO, 10, 0.08)
    p.grain(S_LINO, 0.05)
    # ceiling: artex swirls, smoke-yellowed
    p.fill(S_CEIL, '#a49e8a')
    p.mottle(S_CEIL, 4, 0.08, steps=3)
    p.grain(S_CEIL, 0.06)
    # joinery: gloss gone yellow, chipped dark at the edges
    for r, col in ((S_SKIRT, '#b4aa8c'), (S_TRIM, '#b0a688'), (S_TRIM_MARKS, '#b0a688'), (S_SILL, '#b8ae90'), (S_WIN_FRAME, '#a49a7c')):
        p.fill(r, col)
        p.grain(r, 0.04)
        R = p.reg(r)
        R[0:1] *= 0.7
        R[-1:] *= 0.85
        for _ in range(5):
            x = int(rng.integers(1, r[2] - r[0] - 2))
            y = int(rng.integers(1, r[3] - r[1] - 1))
            R[y, x:x + 2] *= 0.55
    # height marks: short pencil lines up the frame with a scrawl beside each (u runs up the jamb)
    R = p.reg(S_TRIM_MARKS)
    for u in (28, 33, 38, 43):
        R[3:9, u] = p.hex('#3c3a40')
        R[10:13, u - 1:u + 1] = p.hex('#4a4850')
    p.reg(S_SKIRT)[0:3] *= 0.6   # floor dirt
    # closet: plain magnolia, the dark at the back
    # (brushed emulsion over hardboard: the roller's streaks, pin holes, a hairline at a sheet
    # joint, a grey bloom of fingers and coat shoulders; nothing that repeats as a motif)
    p.fill(S_CLOSET_WALL, '#8c8470')
    p.mottle(S_CLOSET_WALL, 8, 0.06, steps=3)
    R = p.reg(S_CLOSET_WALL)
    for x in range(64):
        R[:, x] *= 0.95 + 0.07 * (0.5 + 0.5 * math.sin(x * 0.83 + 2.1 * math.sin(x * 0.21))) ** 3
    R[:, 47:48] *= 0.86
    R[:, 48:49] *= 1.05
    for _ in range(7):
        x, y = int(rng.integers(1, 63)), int(rng.integers(1, 47))
        R[y, x] *= 0.6
    p.stain(S_CLOSET_WALL, 20, 30, 12, 9, '#7a7262', 0.25, 0.92, 0.55)
    # (at the closest view in P.1 it read as an untextured grey plane) worn emulsion:
    # a broad nicotine-grey bloom, the hardboard's brown where the paint has chipped at the
    # sheet joint and round the pins, a hairline crack wandering down, grubby small-finger
    # smudges and a few pencil scratches; all inside the tile (seamless: nothing crosses its edges)
    p.stain(S_CLOSET_WALL, 46, 14, 13, 8, '#76705e', 0.3, 0.9, 0.5)
    for (cx, cy) in ((47, 6), (48, 21), (47, 37), (12, 9), (31, 41)):
        p.stain(S_CLOSET_WALL, cx, cy, 1.6, 1.2, '#5e4c36', 0.75, 0.8, 0.4)
    x = 9.0
    for y in range(3, 44):
        x += (rng.random() - 0.5) * 1.2
        R[y, int(x)] *= 0.72
        if rng.random() < 0.25:
            R[y, int(x) + 1] *= 0.86
    for (cx, cy) in ((26, 16), (29, 19), (33, 15), (57, 33)):
        p.stain(S_CLOSET_WALL, cx, cy, 1.9, 2.4, '#6c6658', 0.35, 0.95, 0.5)
    p.line(S_CLOSET_WALL, (36, 30), (43, 27), 0.82)
    p.line(S_CLOSET_WALL, (37, 32), (41, 30), 0.86)
    p.line(S_CLOSET_WALL, (54, 8), (58, 12), 0.85)
    p.grain(S_CLOSET_WALL, 0.05)
    p.fill(S_GLASS, '#3a4650')
    p.grain(S_GLASS, 0.05)
    p.fill(S_DARK, '#141312')
    p.posterize(40)
    return p.save(path, 'T_FlatShell_D')


def paint_props(path):
    p = pk.Paint(N, seed=33, base=(0.5, 0.5, 0.5))
    rng = p.rng
    # teak veneer: long grain, ring marks
    p.fill(P_VENEER, '#6a4228')
    R = p.reg(P_VENEER)
    for x in range(64):
        R[:, x] *= 0.86 + 0.24 * math.sin(x * 0.7 + 1.3 * math.sin(x * 0.13)) ** 2
    p.grain(P_VENEER, 0.06, run=4)
    p.stain(P_VENEER, 40, 40, 6, 6, '#3c2416', 0.0, 0.62, 0.15)   # a mug ring
    # sofa: mustard corduroy gone to a dirty khaki brown, the wales running down (desaturated into
    # the palette: under the barricade candle the old mustard read as a lurid orange, ART r6 #4)
    p.fill(P_SOFA, '#6c5e48')
    p.stripes(P_SOFA, 3, 1, '#524636', 0.6)
    p.mottle(P_SOFA, 10, 0.12, steps=4)
    p.stain(P_SOFA, 20, 30, 10, 7, '#3e3428', 0.4, 0.8, 0.4)
    p.stain(P_SOFA, 44, 12, 8, 6, '#4a4232', 0.3, 0.8, 0.5)
    # book spines
    R = p.reg(P_BOOKS)
    x = 0
    cols = ['#6a2a22', '#2a3a4a', '#4a4a2a', '#8a7a5a', '#2a2a28', '#6a5a3a', '#3a4a3a', '#9a8a6a', '#5a2a3a']
    while x < 64:
        w = int(rng.integers(2, 5))
        h = int(rng.integers(22, 32))
        R[0:h, x:x + w] = p.hex(cols[int(rng.integers(0, len(cols)))])
        R[h - 4:h - 3, x:x + w] *= 1.4
        R[0:h, x + w - 1:x + w] *= 0.6
        x += w
    p.grain(P_BOOKS, 0.08)
    # rug: a worn red and brown medallion, the pile gone at the middle
    p.fill(P_RUG, '#5a2a22')
    R = p.reg(P_RUG)
    yy, xx = np.mgrid[0:64, 0:64]
    d = np.maximum(abs(xx - 31.5), abs(yy - 31.5))
    R[(d > 26) & (d < 29)] = p.hex('#8a6a3a')
    R[(d > 20) & (d < 22)] = p.hex('#3a2a22')
    dm = abs(xx - 31.5) + abs(yy - 31.5)
    R[(dm > 10) & (dm < 14)] = p.hex('#8a6a3a')
    p.mottle(P_RUG, 8, 0.15, steps=4)
    p.grain(P_RUG, 0.1)
    for r, col in ((P_PAINT, '#b8ae92'), (P_FRONT, '#4a3226')):
        p.fill(r, col)
        p.mottle(r, 8, 0.05)
        p.grain(r, 0.04)
    p.fill(P_ENAMEL, '#c0bca8')
    p.mottle(P_ENAMEL, 8, 0.05)
    p.grain(P_ENAMEL, 0.03)
    p.fill(P_COUNTER, '#8a8270')
    p.grain(P_COUNTER, 0.12)
    p.fill(P_CUPBOARD, '#7a8a6a')       # sage-green doors
    p.mottle(P_CUPBOARD, 8, 0.06)
    p.reg(P_CUPBOARD)[2:30, 3:4] *= 0.7
    p.reg(P_CUPBOARD)[2:30, 28:29] *= 0.7
    # CRT: a woodgrain-effect plastic cabinet, a black bezel with the screen hole, buttons
    p.fill(P_CRT_CASE, '#4a3424')
    p.stripes(P_CRT_CASE, 5, 1, '#3a281a', 0.7)
    p.fill(P_CRT_FACE, '#1e1d1c')
    p.fill((99, 170, 122, 190), '#0c0c0d')
    p.fill((99, 162, 122, 167), '#2a2a28')
    for x in (101, 105, 109):
        p.fill((x, 163, x + 2, 165), '#6a6a64')
    p.fill((118, 163, 120, 165), '#8a1a10')   # the standby LED, dead
    reg = p.reg(P_SNOW)
    reg[:] = (0.3 + 0.5 * rng.random(reg.shape[:2]))[..., None] * p.hex('#b0bcc4')
    # four kid drawings (crayon on cream): a house with three people and a sun; a cat;
    # MUM DAD ME holding hands; a big TV with lines coming out of it
    p.fill(P_DRAWINGS, '#d4ccb0')
    R = p.reg(P_DRAWINGS)

    def crayon(r0, pts, col, w=1):
        for (a, b) in zip(pts[:-1], pts[1:]):
            n = int(max(abs(b[0] - a[0]), abs(b[1] - a[1]))) + 1
            for i in range(n):
                t = i / max(1, n - 1)
                x = int(round(a[0] + (b[0] - a[0]) * t)) + r0[0]
                y = int(round(a[1] + (b[1] - a[1]) * t)) + r0[1]
                R[y:y + w, x:x + w] = p.hex(col)
    q = [(0, 0), (32, 0), (0, 32), (32, 32)]
    # 1 house
    o = q[0]
    crayon(o, [(6, 4), (6, 16), (24, 16), (24, 4), (6, 4)], '#a02a20')
    crayon(o, [(5, 16), (15, 25), (25, 16)], '#8a2a20')
    crayon(o, [(12, 4), (12, 10), (16, 10), (16, 4)], '#3a3a90')
    R[o[1] + 25:o[1] + 29, o[0] + 25:o[0] + 29] = p.hex('#d8b020')
    for k, x in enumerate((4, 9, 27)):
        crayon(o, [(x, 1), (x, 4)], '#2a2a2a')
    # 2 cat
    o = q[1]
    crayon(o, [(8, 6), (24, 6), (24, 16), (8, 16), (8, 6)], '#c06020')
    crayon(o, [(10, 16), (12, 24), (16, 20), (20, 24), (22, 16)], '#c06020')
    crayon(o, [(24, 10), (29, 18)], '#c06020')
    # 3 MUM DAD ME
    o = q[2]
    for x, h in ((7, 18), (16, 20), (25, 12)):
        crayon(o, [(x, 4), (x, h)], '#2a3a80')
        R[o[1] + h:o[1] + h + 3, o[0] + x - 1:o[0] + x + 2] = p.hex('#c08060')
    crayon(o, [(7, 12), (25, 9)], '#a02a20')
    for x in (4, 6, 14, 18, 22, 26):
        R[o[1] + 27:o[1] + 29, o[0] + x] = p.hex('#202020')
    # 4 the TV with lines coming out (static means safe)
    o = q[3]
    crayon(o, [(10, 8), (22, 8), (22, 18), (10, 18), (10, 8)], '#2a2a2a')
    for y in (10, 12, 14, 16):
        crayon(o, [(12, y), (20, y)], '#7a8a9a')
    for a in range(0, 360, 45):
        ca, sa = math.cos(math.radians(a)), math.sin(math.radians(a))
        crayon(o, [(16 + 9 * ca, 13 + 8 * sa), (16 + 13 * ca, 13 + 12 * sa)], '#d8b020')
    for k in range(4):
        R[q[k][1]:q[k][1] + 32, q[k][0]:q[k][0] + 1] *= 0.8
        R[q[k][1]:q[k][1] + 1, q[k][0]:q[k][0] + 32] *= 0.8
    # duvet: yellow stars on navy, the kid's
    p.fill(P_DUVET, '#2c3450')
    R = p.reg(P_DUVET)
    for _ in range(18):
        x, y = int(rng.integers(2, 62)), int(rng.integers(2, 30))
        R[y, x - 1:x + 2] = p.hex('#c8a838')
        R[y - 1:y + 2, x] = p.hex('#c8a838')
    p.mottle(P_DUVET, 8, 0.08)
    p.fill(P_PLATE, '#c8c4b4')
    p.reg(P_PLATE)[1:15, 1:15] = p.hex('#b8b4a4')
    p.fill(P_FOOD, '#8a5a2a')                # stew, gone cold
    p.grain(P_FOOD, 0.3)
    p.reg(P_FOOD)[4:8, 6:10] = p.hex('#c8a040')
    p.fill(P_GLASS, '#7a8a8a')
    p.fill(P_METAL, '#8a8a84')
    p.grain(P_METAL, 0.1)
    # calendar: a photo of a lighthouse over a month grid, days crossed off in biro
    p.fill(P_CALENDAR, '#d0c8b0')
    R = p.reg(P_CALENDAR)
    R[17:31, 2:30] = p.hex('#4a6a8a')
    R[17:22, 2:30] = p.hex('#6a7a5a')
    R[19:29, 24:26] = p.hex('#c8c0b0')
    for i, ch in enumerate('1999'):   # Phase 8: the prologue's year, on a prop (never in dialogue)
        glyph(R, ch, 3 + i * 4, 3, p.hex('#e8e4d4'))
    for gy in range(5):
        for gx in range(7):
            x, y = 2 + gx * 4, 2 + gy * 3
            R[y, x:x + 3] *= 0.85
            if gy * 7 + gx < 17:
                R[y + 1, x] = R[y, x + 1] = R[y + 1, x + 2] = p.hex('#2a3070')
    R[2:4, 26:29] = p.hex('#a02020')   # a day circled red
    # family photo: three people on a beach, the frame
    p.fill(P_PHOTO, '#3a3024')
    R = p.reg(P_PHOTO)
    R[3:29, 3:29] = p.hex('#8aa0b0')
    R[3:12, 3:29] = p.hex('#b8a880')
    for x, h, c in ((9, 20, '#3a4a6a'), (15, 21, '#6a3a4a'), (21, 13, '#a07040')):
        R[8:h, x:x + 3] = p.hex(c)
        R[h:h + 3, x:x + 3] = p.hex('#c09070')
    p.fill(P_RADIO, '#5a4630')
    R = p.reg(P_RADIO)
    for y in range(2, 14, 2):
        R[y, 2:14] = p.hex('#2a2018')
    R[3:12, 17:30] = p.hex('#c8b888')
    R[7, 18:29] = p.hex('#2a2a2a')
    R[4:11, 22] = p.hex('#a02010')
    p.fill(P_COAT, '#3a3a40')
    p.grain(P_COAT, 0.1)
    p.fill(P_YELLOW, '#9c8442')         # the kid's raincoat: old mustard, not a primary
    p.grain(P_YELLOW, 0.08)
    p.fill(P_DARK, '#161514')
    p.fill(P_BRASS, '#8a7440')
    p.fill(P_LEATHER, '#4a3020')
    p.grain(P_LEATHER, 0.1)
    p.fill(P_TAPE, '#7a7c78')
    p.grain(P_TAPE, 0.08)
    # closet clothes: little shirts, a red coat, a pinafore
    R = p.reg(P_CLOTH)
    for k, c in enumerate(('#8a3028', '#4a6a8a', '#b8a888', '#5a7a4a', '#8a6a9a', '#3a3a48', '#c0a060', '#6a4a3a')):
        R[:, k * 8:(k + 1) * 8] = p.hex(c)
    p.mottle(P_CLOTH, 6, 0.12)
    p.grain(P_CLOTH, 0.08)
    # curtains: heavy brown velour with a faded orange floral
    p.fill(P_CURTAIN, '#5a3a24')
    R = p.reg(P_CURTAIN)
    for y0 in range(4, 64, 20):
        for x0 in range(6, 64, 20):
            ox = x0 + (y0 // 20) % 2 * 10
            for a in range(6):
                ca, sa = math.cos(a * 1.047), math.sin(a * 1.047)
                yy, xx = int(y0 + 3 * sa), int(ox + 3 * ca)
                if 0 <= yy < 64 and 0 <= xx < 64:
                    R[yy, xx] = p.hex('#8a5a2a')
    for x in range(0, 64, 8):
        R[:, x:x + 2] *= 0.7
    p.mottle(P_CURTAIN, 10, 0.1)
    # toys: primary blocks, a doll's dress, a ball
    R = p.reg(P_TOYS)
    for k, c in enumerate(('#8a3a2c', '#3a4a66', '#a08a48', '#46603e')):
        R[:, k * 16:(k + 1) * 16] = p.hex(c)
        R[2:14, k * 16 + 6:k * 16 + 10] *= 1.25
    p.fill(P_CHAIRFAB, '#5a4a3a')
    p.grain(P_CHAIRFAB, 0.12)
    p.fill(P_WOOD, '#7a5a3a')
    p.grain(P_WOOD, 0.1, run=3)
    p.fill(P_PILLOW, '#b8b4a0')
    p.mottle(P_PILLOW, 6, 0.06)
    p.fill(P_BUNNY, '#a49478')
    p.grain(P_BUNNY, 0.15)
    p.reg(P_BUNNY)[20:24, 12:14] = p.hex('#1a1414')
    p.reg(P_BUNNY)[20:24, 18:20] = p.hex('#1a1414')
    p.fill(P_CARD, '#8a7454')
    p.grain(P_CARD, 0.08)
    p.reg(P_CARD)[14:18, :] = p.hex('#9a8c6a')   # tape across the lid
    p.fill(P_TVBACK, '#2a2a28')
    p.stripes(P_TVBACK, 4, 1, '#121212', 1.0, axis=1)
    p.fill(P_CHEST_FACE, '#2a2a2a')
    p.fill((196, 68, 216, 92), '#0e0f10')
    paint_kid_room(p)
    paint_barricade(p)
    p.posterize(40)
    return p.save(path, 'T_FlatProps_D')


def paint_barricade(p):
    """The mattress's ticking and the tallboy's veneer (the barricade's two new pieces, ART r7 #4)."""
    # ticking: slate-blue herringbone stripes on a cream gone to nicotine, the tufts' dimples, an old
    # tide mark and a rust bloom from the springs (u across the width, v along the length)
    p.fill(P_TICKING, '#b4aa92')
    p.stripes(P_TICKING, 6, 2, '#56606c', 0.72)
    p.stripes(P_TICKING, 6, 1, '#7a8088', 0.35, offset=3)
    p.mottle(P_TICKING, 8, 0.1, steps=4)
    p.stain(P_TICKING, 42, 16, 15, 10, '#7e6440', 0.42, 0.7, 0.45, rings=2)
    p.stain(P_TICKING, 12, 36, 6, 5, '#6e4a30', 0.4, 0.72, 0.5)
    R = p.reg(P_TICKING)
    for y in (8, 24, 40):
        for x in (10, 32, 54):
            R[y - 2:y + 3, x - 2:x + 3] *= 0.82
            R[y - 1:y + 2, x - 1:x + 2] *= 0.7
            R[y, x] = p.hex('#2e2e30')
    # the piping round the border, grubby
    R[0:2, :] *= 0.62
    R[46:48, :] *= 0.62
    p.grain(P_TICKING, 0.06)
    # the tallboy: dark walnut-effect veneer, its grain long, scuffed pale at the edges, a ring mark
    p.fill(P_CHEST, '#4a2e1e')
    R = p.reg(P_CHEST)
    for x in range(32):
        R[:, x] *= 0.88 + 0.22 * math.sin(x * 0.9 + 1.1 * math.sin(x * 0.21)) ** 2
    p.grain(P_CHEST, 0.08, run=5)
    R[:, 0:1] = R[:, 0:1] * 0.4 + p.hex('#8a6a4a') * 0.6
    R[:, 31:32] = R[:, 31:32] * 0.4 + p.hex('#8a6a4a') * 0.6
    R[0:2, :] = R[0:2, :] * 0.5 + p.hex('#7a5a3e') * 0.5
    p.stain(P_CHEST, 20, 34, 5, 4, '#2a1a12', 0.0, 0.55, 0.15)
    for k in range(5):
        y = int(p.rng.integers(4, 44))
        x = int(p.rng.integers(2, 24))
        R[y, x:x + int(p.rng.integers(3, 8))] = R[y, x:x + 1] * 0.5 + p.hex('#9a7a58') * 0.5


# a 3 x 5 pixel hand: Leah's name, the height chart's ages
F3 = {
    'L': ['100', '100', '100', '100', '111'], 'E': ['111', '100', '110', '100', '111'], 'A': ['010', '101', '111', '101', '101'],
    'H': ['101', '101', '111', '101', '101'], '5': ['111', '100', '110', '001', '110'], '6': ['011', '100', '111', '101', '111'],
    '7': ['111', '001', '010', '010', '010'], '8': ['111', '101', '111', '101', '111'], '9': ['111', '101', '111', '001', '110'],
    '1': ['010', '110', '010', '010', '111'],
}


def glyph(R, ch, x, y, col, s=1):
    """Draw a F3 glyph into region array R (rows bottom-up) with its top-left at (x, y) from the region's top-left."""
    h = R.shape[0]
    for j, row in enumerate(F3[ch]):
        for i, b in enumerate(row):
            if b == '1':
                yy = h - 1 - (y + j * s)
                R[max(0, yy - s + 1):yy + 1, x + i * s:x + i * s + s] = col


def paint_kid_room(p):
    """Leah's room: four drawings, the height chart, her name, the bag, the tin, shoes, the night light, stars, dead glass."""
    rng = p.rng
    # four crayon drawings on cream: a rainbow over hills; two kids holding hands under a sun;
    # the dog she never had; and the newest, the one her parents never saw: the house at night,
    # one window lit, and a tall black scribble standing beside it
    p.fill(P_KIDART, '#d0c8ac')
    R = p.reg(P_KIDART)

    def cr(o, pts, col, w=1):
        c = p.hex(col)
        for (a, b) in zip(pts[:-1], pts[1:]):
            n = int(max(abs(b[0] - a[0]), abs(b[1] - a[1]))) + 1
            for i in range(n):
                t = i / max(1, n - 1)
                x = int(round(a[0] + (b[0] - a[0]) * t)) + o[0]
                y = int(round(a[1] + (b[1] - a[1]) * t)) + o[1]
                R[y:y + w, x:x + w] = c
    q = [(0, 32), (32, 32), (0, 0), (32, 0)]
    # 1 rainbow (muted crayon), green hills
    o = q[0]
    for k, col in enumerate(('#9a4a3a', '#a8864a', '#6a8a5a', '#4a5a7a')):
        rad = 13 - k * 2
        pts = [(16 + rad * math.cos(a), 10 + rad * math.sin(a)) for a in np.linspace(0, math.pi, 14)]
        cr(o, pts, col)
    cr(o, [(1, 6), (8, 9), (15, 6), (23, 9), (31, 5)], '#4a6a3a')
    # 2 two kids holding hands, a sun with a face
    o = q[1]
    for x in (10, 20):
        cr(o, [(x, 6), (x, 15)], '#3a4a6a')
        cr(o, [(x - 3, 2), (x, 6), (x + 3, 2)], '#3a4a6a')
        R[o[1] + 15:o[1] + 19, o[0] + x - 1:o[0] + x + 2] = p.hex('#b88a6a')
    cr(o, [(7, 11), (23, 11)], '#8a3a2c')
    R[o[1] + 24:o[1] + 29, o[0] + 23:o[0] + 28] = p.hex('#b89a40')
    # 3 a dog (brown, four stick legs, a wagging tail), grass
    o = q[2]
    cr(o, [(8, 12), (22, 12), (22, 18), (8, 18), (8, 12)], '#6a4a2a')
    cr(o, [(22, 17), (27, 21), (27, 16), (22, 15)], '#6a4a2a')
    for x in (9, 12, 18, 21):
        cr(o, [(x, 12), (x, 7)], '#6a4a2a')
    cr(o, [(8, 16), (4, 20)], '#6a4a2a')
    cr(o, [(0, 5), (31, 5)], '#4a6a3a')
    # 4 the house at night, one window lit, a tall black scribble beside it
    o = q[3]
    R[o[1]:o[1] + 32, o[0]:o[0] + 32] = R[o[1]:o[1] + 32, o[0]:o[0] + 32] * 0.4 + p.hex('#2a3044') * 0.6
    cr(o, [(5, 4), (5, 15), (17, 15), (17, 4), (5, 4)], '#8a7a6a')
    cr(o, [(4, 15), (11, 21), (18, 15)], '#8a7a6a')
    R[o[1] + 9:o[1] + 12, o[0] + 8:o[0] + 11] = p.hex('#c8a850')
    for y in range(3, 27):
        x = 24 + int(round(math.sin(y * 1.7) * 1.2))
        R[o[1] + y, o[0] + x - 1:o[0] + x + 2] = p.hex('#121214')
    R[o[1] + 26:o[1] + 29, o[0] + 23:o[0] + 26] = p.hex('#121214')
    cr(o, [(24, 20), (20, 12)], '#121214')
    for k in range(4):
        R[q[k][1]:q[k][1] + 32, q[k][0]:q[k][0] + 1] *= 0.8
        R[q[k][1]:q[k][1] + 1, q[k][0]:q[k][0] + 32] *= 0.8
    p.grain(P_KIDART, 0.05)
    # the height chart: a card strip with ruler ticks; pencil lines with ages 5..9 (v runs up)
    p.fill(P_HEIGHT, '#c8bc98')
    R = p.reg(P_HEIGHT)
    for y in range(0, 64, 4):
        R[y, 0:1 if y % 8 else 2] = p.hex('#6a6050')
    for k, (y, ch) in enumerate(((22, '5'), (29, '6'), (35, '7'), (41, '8'), (46, '9'))):
        R[y, 2:8] = p.hex('#3a3840')
        glyph(R, ch, 4, 64 - (y + 6), p.hex('#3a3840'))
    p.grain(P_HEIGHT, 0.05)
    # her name, four painted wooden letters (each a different faded colour) on a pine board
    p.fill(P_SIGN, '#5e4830')
    p.grain(P_SIGN, 0.08, run=3)
    R = p.reg(P_SIGN)
    for k, (ch, col) in enumerate((('L', '#b87a62'), ('E', '#7a92a6'), ('A', '#c4aa62'), ('H', '#7e9e72'))):
        glyph(R, ch, 6 + k * 14, 3, p.hex(col), s=2)
    # school bag: faded teal canvas, a darker flap, a grey reflector strip, a key-ring charm
    p.fill(P_BAG, '#4a6668')
    p.mottle(P_BAG, 6, 0.1)
    p.grain(P_BAG, 0.08)
    R = p.reg(P_BAG)
    R[18:32, :] *= 0.8
    R[10:12, 4:28] = p.hex('#8a8c88')
    R[20:23, 14:18] = p.hex('#a08a50')
    p.fill(P_LUNCH, '#7a3a2c')
    p.reg(P_LUNCH)[5:11, 4:12] = p.hex('#a8946a')
    p.grain(P_LUNCH, 0.1)
    p.fill(P_SHOES, '#34405a')
    p.reg(P_SHOES)[0:5, :] = p.hex('#9a9a90')
    p.grain(P_SHOES, 0.1)
    p.fill(P_NIGHT, '#c8c0a0')
    p.reg(P_NIGHT)[3:13, 9:13] = p.hex('#a8a080')
    p.fill(P_SOCKET, '#b4ac90')
    R = p.reg(P_SOCKET)
    R[6:11, 4:6] = R[6:11, 10:12] = p.hex('#2a2620')
    R[2:4, 7:9] = p.hex('#2a2620')
    p.fill(P_STARS, '#b0c0a4')
    # a dead tube's glass: near black with a green cast, the grey window bent across it, a
    # bright corner where the light catches the curve, and a crack from a knock
    p.fill(P_DEADGLASS, '#111614')
    R = p.reg(P_DEADGLASS)
    yy, xx = np.mgrid[0:32, 0:32]
    d = np.sqrt((xx - 15.5) ** 2 + (yy - 15.5) ** 2) / 22.0
    R *= (1.0 + 0.6 * d)[..., None]
    band = np.abs((xx * 0.8 + yy) - 34) < 3.5
    R[band] = R[band] * 0.4 + p.hex('#4a5456') * 0.6
    R[24:28, 5:9] = p.hex('#7a8486')
    R[26, 4:10] = p.hex('#8a9496')
    for (a, b) in (((20, 8), (12, 3)), ((20, 8), (27, 2)), ((20, 8), (24, 15))):
        p.line(P_DEADGLASS, a, b, 1.0, '#5a6466')
    p.grain(P_DEADGLASS, 0.04)


def kid_wall(mat, coll):
    """
    The wall over Leah's bed (pivot on the wall at floor level, front -Y; local x runs
    along the wall, the bed's head at -x): LEAH in painted letters, four drawings taped up
    (the last one of the house at night), a little shelf of treasures, the height chart
    with her ages, glow stars on the ceiling over the pillow, and the socket by the head
    of the bed with the night light pulled out of it and dropped on the floor: lights off.
    """
    m = pk.PMesh(atlas=N, density=128)
    # her name over the bed
    m.box((-0.05, -0.012, 1.42), (0.5, 0.02, 0.13), P_SIGN, by_size=False, rot=pk.rot_xyz(0, -2, 0))
    m.box((-0.05, -0.004, 1.5), (0.004, 0.006, 0.06), P_METAL, by_size=False)
    # four drawings, taped, not quite straight
    for (x, z, k, a) in ((-0.62, 1.12, 0, 4), (-0.3, 1.05, 1, -3), (0.06, 1.13, 2, 2), (0.36, 1.02, 3, -7)):
        r = (P_KIDART[0] + (k % 2) * 32, P_KIDART[1] + (1 - k // 2) * 32, P_KIDART[0] + (k % 2) * 32 + 32, P_KIDART[1] + (1 - k // 2) * 32 + 32)
        m.box((x, -0.002, z), (0.24, 0.002, 0.24), r, rot=pk.rot_xyz(0, a, 0), by_size=False)
        for dx in (-0.1, 0.1):
            m.box((x + dx, -0.004, z + 0.11), (0.05, 0.002, 0.02), P_TAPE, by_size=False, rot=pk.rot_xyz(0, a * 3, 0))
    # a small shelf: books, a jar of shells, a tin robot, a framed photo of the three of them
    sx = 0.72
    m.box((sx, -0.08, 1.3), (0.42, 0.16, 0.02), P_WOOD)
    for dx in (-0.16, 0.16):
        m.box((sx + dx, -0.02, 1.25), (0.02, 0.04, 0.08), P_BRASS, by_size=False)
    for k in range(5):
        m.box((sx - 0.17 + k * 0.024, -0.09, 1.31 + 0.07), (0.02, 0.12, 0.14 - 0.01 * (k % 2)), P_BOOKS, by_size=False)
    m.box((sx - 0.02, -0.09, 1.31 + 0.06), (0.02, 0.12, 0.12), P_BOOKS, by_size=False, rot=pk.rot_xyz(0, 22, 0))
    m.cyl((sx + 0.06, -0.08, 1.31), (sx + 0.06, -0.08, 1.4), 0.03, 6, P_GLASS)
    m.box((sx + 0.15, -0.07, 1.31 + 0.065), (0.09, 0.01, 0.12), P_PHOTO, by_size=False, rot=pk.rot_xyz(-8, 0, -10))
    # the height chart by the door end, pinned at the top
    m.quad([Vector((0.965, -0.002, 0.6)), Vector((1.035, -0.002, 0.6)), Vector((1.035, -0.002, 1.5)), Vector((0.965, -0.002, 1.5))], P_HEIGHT)
    m.box((1.0, -0.004, 1.48), (0.02, 0.003, 0.02), P_BRASS, by_size=False)
    # glow stars on the ceiling over the pillow (they faced her when she lay there)
    rng = np.random.default_rng(17)
    for k in range(14):
        x = -0.9 + rng.random() * 1.2
        y = -0.15 - rng.random() * 0.75
        s = 0.035 + 0.02 * rng.random()
        a = rng.random() * math.pi
        pts = [Vector((x + s * math.cos(a + i * 2 * math.pi / 5) * (1 if i % 1 == 0 else 0.5), y + s * math.sin(a + i * 2 * math.pi / 5), H - 0.003)) for i in range(5)]
        m.quad([pts[0], pts[4], pts[3], pts[2]], P_STARS)
        m.quad([pts[0], pts[2], pts[1]], P_STARS, [(0, 0), (1, 0), (0.5, 1)])
    # the socket by the bed's head, the night light pulled out and dropped below it
    m.box((-0.98, -0.006, 0.3), (0.09, 0.012, 0.09), P_SOCKET, by_size=False)
    m.box((-0.95, -0.1, 0.025), (0.07, 0.05, 0.05), P_NIGHT, by_size=False, rot=pk.rot_xyz(0, 0, 32))
    m.cyl((-0.92, -0.12, 0.028), (-0.9, -0.13, 0.03), 0.026, 7, P_NIGHT, r1=0.02)
    m.box((-0.99, -0.07, 0.012), (0.012, 0.03, 0.02), P_METAL, by_size=False, rot=pk.rot_xyz(0, 0, 32))
    ob = m.to_object('SM_Flat_KidWall', mat, coll)
    cols = pk.ucx('SM_Flat_KidWall', [((sx, -0.08, 1.31), (0.42, 0.16, 0.04))], coll)
    return ob, cols, []


def kid_floor(mat, coll):
    """
    The floor of a school night (pivot on the floor; parts spread over 1.6 x 1.2 m): the
    school bag slumped open at (0, 0), its lunch tin beside it, a cardigan dropped half on
    it; her shoes kicked off at (1.5, 1.0), one on its side.
    """
    m = pk.PMesh(atlas=N, density=160)

    # the bag: a lofted slab leaning back, its flap open, a strap looping out
    def bag(u, v):
        w = 0.3 * (1 - 0.15 * v)
        x = (u - 0.5) * w
        bulge = 0.06 * math.sin(u * math.pi) * (0.6 + 0.4 * math.sin(v * math.pi))
        return Vector((x, 0.04 + 0.11 * v - bulge, 0.01 + 0.32 * v * (1 - 0.1 * v)))
    m.grid(bag, 4, 4, P_BAG)
    m.grid(lambda u, v: bag(1 - u, v) + Vector((0, 0.1 - 0.06 * math.sin(u * math.pi), 0)), 4, 4, P_BAG)
    m.box((0.0, -0.06, 0.12), (0.26, 0.012, 0.14), P_BAG, rot=pk.rot_xyz(-50, 0, 6))
    m.tube([(-0.12, 0.08, 0.3), (-0.2, 0.0, 0.05), (-0.28, -0.12, 0.01), (-0.12, -0.18, 0.01)], 0.012, 4, P_BAG, caps=False)
    # the lunch tin, lid ajar
    m.box((0.28, -0.1, 0.045), (0.2, 0.13, 0.09), P_LUNCH, rot=pk.rot_z(-18))
    m.box((0.3, -0.2, 0.06), (0.2, 0.012, 0.13), P_LUNCH, rot=pk.rot_xyz(-60, 0, -18))
    # a cardigan dropped over the bag's foot
    m.grid(lambda u, v: Vector((-0.32 + u * 0.42, -0.05 + v * 0.3, 0.02 + 0.05 * math.sin(u * 7 + v * 3) ** 2)), 4, 3, P_CHAIRFAB)
    # her shoes, kicked off by the bed
    for (x, y, a, side) in ((1.45, 1.0, 20, 0), (1.62, 0.9, 75, 1)):
        R = pk.rot_xyz(0 if not side else 0, 90 if side else 0, a)
        m.box((x, y, 0.03 if not side else 0.04), (0.07, 0.17, 0.06), P_SHOES, rot=R)
    ob = m.to_object('SM_Flat_KidFloor', mat, coll)
    cols = pk.ucx('SM_Flat_KidFloor', [((0, 0.05, 0.16), (0.34, 0.24, 0.32))], coll)
    return ob, cols, []


def crt_dead(mat, coll):
    """
    P.2: the living-room set after the night: the same cabinet, its glass dead (dark, the
    window's grey bent across it, a crack), its mains cord pulled out of the wall and lying
    out across the floor behind it with the plug at the end. The scene tips it on its side.
    """
    ob, cols, emits, socks = crt(mat, coll, name='SM_Flat_CRTDead', dead=True)
    return ob, cols, emits, socks


# ---------------------------------------------------------------------------
# shells: walls / floors / ceilings of quads one tile each, with holes
# ---------------------------------------------------------------------------

class Shell:
    """Builds a room shell in game coordinates (converted with TR), one tile per quad."""

    def __init__(self):
        self.m = pk.PMesh(atlas=N, density=128)
        self.ucx = []

    def _cells(self, a0, a1, holes_a, step=TILE):
        br = {a0, a1}
        k = math.floor(a0 / step) + 1
        while k * step < a1 - 1e-6:
            br.add(round(k * step, 5))
            k += 1
        for h in holes_a:
            for e in h:
                if a0 < e < a1:
                    br.add(round(e, 5))
        return sorted(br)

    def rect(self, origin, ua, va, u0, u1, v0, v1, region, holes=(), normal=None, step=TILE):
        """
        A planar rectangle origin + ua * u + va * v for u in u0..u1, v in v0..v1 (metres),
        split on the tile grid and the hole edges; cells inside a hole (u0,u1,v0,v1) are
        skipped. Each cell maps the part of its tile it covers (seamless tiling). `normal`
        (game space) picks the winding.
        """
        origin, ua, va = Vector(origin), Vector(ua), Vector(va)
        us = self._cells(u0, u1, [(h[0], h[1]) for h in holes], step)
        vs = self._cells(v0, v1, [(h[2], h[3]) for h in holes], step)
        for j in range(len(vs) - 1):
            for i in range(len(us) - 1):
                a, b, c, d = us[i], us[i + 1], vs[j], vs[j + 1]
                cu, cv = (a + b) / 2, (c + d) / 2
                if any(h[0] <= cu <= h[1] and h[2] <= cv <= h[3] for h in holes):
                    continue
                tu = math.floor(cu / step) * step
                tv = math.floor(cv / step) * step
                uvs = [((a - tu) / step, (c - tv) / step), ((b - tu) / step, (c - tv) / step), ((b - tu) / step, (d - tv) / step), ((a - tu) / step, (d - tv) / step)]
                P = [origin + ua * a + va * c, origin + ua * b + va * c, origin + ua * b + va * d, origin + ua * a + va * d]
                self.quad(P, region, uvs, normal)

    def quad(self, pts_game, region, uvs=None, normal=None):
        pts = [TR(*p) for p in pts_game]
        if normal is not None:
            n = (pts[1] - pts[0]).cross(pts[2] - pts[0])
            if n.dot(TR(*normal)) < 0:
                pts = pts[::-1]
                if uvs:
                    uvs = uvs[::-1]
        self.m.quad(pts, region, uvs)

    def box(self, c, size, region, by_size=True):
        """A box in game coordinates (centre, size x y z)."""
        self.m.box(TR(*c), (size[0], size[2], size[1]), region, by_size=by_size, seed=len(self.m.f))

    def wall(self, a, b, region, holes=(), h=H, y0=0.0, inward=None, collide=True, thick=0.12, skirt=True):
        """
        A wall face from floor point a=(x, z) to b along the floor, its face pointing
        `inward` (game vector). Holes (u0, u1, v0, v1) in metres along the wall from a.
        Adds a UCX box behind the face for each solid span, the skirting, and reveals.
        """
        ax, az = a
        bx, bz = b
        L = math.hypot(bx - ax, bz - az)
        ux, uz = (bx - ax) / L, (bz - az) / L
        n = inward
        self.rect((ax, y0, az), (ux, 0, uz), (0, 1, 0), 0, L, 0, h, region, holes, normal=n)
        if skirt:
            sk = [(0.0, L)]
            for hl in holes:
                if hl[2] <= 0.01:
                    sk = [s2 for s in sk for s2 in ((s[0], min(s[1], hl[0])), (max(s[0], hl[1]), s[1])) if s2[1] - s2[0] > 0.02]
            for s0, s1 in sk:
                o = (ax + ux * s0 + n[0] * 0.012, 0, az + uz * s0 + n[2] * 0.012)
                self.rect(o, (ux, 0, uz), (0, 1, 0), 0, s1 - s0, 0, 0.11, S_SKIRT, normal=n, step=0.5)
                top = (ax + ux * s0, 0.11, az + uz * s0)
                self.quad([top, (top[0] + ux * (s1 - s0), 0.11, top[2] + uz * (s1 - s0)), (top[0] + ux * (s1 - s0) + n[0] * 0.012, 0.11, top[2] + uz * (s1 - s0) + n[2] * 0.012), (top[0] + n[0] * 0.012, 0.11, top[2] + n[2] * 0.012)], S_SKIRT, [(0, 0.9), (1, 0.9), (1, 1), (0, 1)], (0, 1, 0))
        # reveals: the opening's sides and head go back through the wall's thickness
        for hl in holes:
            for u in (hl[0], hl[1]):
                p0 = (ax + ux * u, y0 + hl[2], az + uz * u)
                inside = 1 if u == hl[0] else -1
                self.rect(p0, (-n[0], 0, -n[2]), (0, 1, 0), 0, thick, 0, hl[3] - hl[2], S_TRIM, normal=(ux * inside, 0, uz * inside), step=thick + 1e-3)
            p0 = (ax + ux * hl[0], y0 + hl[3], az + uz * hl[0])
            self.rect(p0, (ux, 0, uz), (-n[0], 0, -n[2]), 0, hl[1] - hl[0], 0, thick, S_TRIM, normal=(0, -1, 0), step=2)
            if hl[2] > 0.01:
                p0 = (ax + ux * hl[0], y0 + hl[2], az + uz * hl[0])
                self.rect(p0, (ux, 0, uz), (-n[0], 0, -n[2]), 0, hl[1] - hl[0], 0, thick, S_SILL, normal=(0, 1, 0), step=2)
        if collide:
            spans = [(0.0, L)]
            for hl in holes:
                if hl[2] > 0.5:
                    continue  # a window: the wall below it still blocks
                spans = [s2 for s in spans for s2 in ((s[0], min(s[1], hl[0])), (max(s[0], hl[1]), s[1])) if s2[1] - s2[0] > 0.01]
            for s0, s1 in spans:
                mid = (s0 + s1) / 2
                cx = ax + ux * mid - n[0] * thick / 2
                cz = az + uz * mid - n[2] * thick / 2
                sx = abs(ux) * (s1 - s0) + abs(n[0]) * thick
                sz = abs(uz) * (s1 - s0) + abs(n[2]) * thick
                self.ucx.append(((cx, -cz, h / 2 + y0), (sx, sz, h)))

    def floor(self, x0, x1, z0, z1, region, y=0.0, ceiling=False, collide=True):
        if ceiling:
            self.rect((x0, y, z0), (1, 0, 0), (0, 0, 1), 0, x1 - x0, 0, z1 - z0, region, normal=(0, -1, 0))
        else:
            self.rect((x0, y, z0), (1, 0, 0), (0, 0, 1), 0, x1 - x0, 0, z1 - z0, region, normal=(0, 1, 0))
            if collide:
                self.ucx.append((((x0 + x1) / 2, -(z0 + z1) / 2, y - 0.1), (x1 - x0, z1 - z0, 0.2)))

    def frame(self, a, b, u0, u1, top, inward, region=S_TRIM, w=0.07, d=0.015):
        """Architrave round an opening on a wall (a, b as in wall()): two jamb strips and a head."""
        ax, az = a
        bx, bz = b
        L = math.hypot(bx - ax, bz - az)
        ux, uz = (bx - ax) / L, (bz - az) / L
        n = inward
        for u in (u0 - w, u1):
            c = (ax + ux * (u + w / 2) + n[0] * d / 2, top / 2, az + uz * (u + w / 2) + n[2] * d / 2)
            self.box(c, (abs(ux) * w + abs(n[0]) * d, top, abs(uz) * w + abs(n[2]) * d), region)
        c = (ax + ux * (u0 + u1) / 2 + n[0] * d / 2, top + w / 2, az + uz * (u0 + u1) / 2 + n[2] * d / 2)
        self.box(c, (abs(ux) * (u1 - u0 + 2 * w) + abs(n[0]) * d, w, abs(uz) * (u1 - u0 + 2 * w) + abs(n[2]) * d), region)

    def build(self, name, mat, coll):
        ob = self.m.to_object(name, mat, coll)
        cols = pk.ucx(name, self.ucx, coll)
        return ob, cols


def shell_living(mat, coll):
    s = Shell()
    s.floor(-3.0, -0.75, -1.0, -0.35, S_LINO, collide=False)
    s.floor(-3.0, 2.0, -0.35, 3.0, S_FLOOR_WOOD, collide=False)
    s.floor(-0.75, 2.0, -1.0, -0.35, S_FLOOR_WOOD, collide=False)
    s.ucx.append(((-0.5, -1.0, -0.1), (5.0, 4.0, 0.2)))
    s.floor(-3.0, 2.0, -1.0, 3.0, S_CEIL, y=H, ceiling=True)
    # N wall with the archway to the hall (x -0.5..0.5)
    s.wall((-3.0, -1.0), (2.0, -1.0), S_WALL_LIV, holes=[(2.5, 3.5, 0, 2.1)], inward=(0, 0, 1))
    s.frame((-3.0, -1.0), (2.0, -1.0), 2.5, 3.5, 2.1, (0, 0, 1))
    # E wall: the front door (z 1.55..2.45)
    s.wall((2.0, -1.0), (2.0, 3.0), S_WALL_LIV, holes=[(2.55, 3.45, 0, DOOR_H)], inward=(-1, 0, 0), thick=0.2)
    s.frame((2.0, -1.0), (2.0, 3.0), 2.55, 3.45, DOOR_H, (-1, 0, 0))
    # S wall: two windows (x -2.4..-1.4 and 0..1), sills at 0.9
    s.wall((2.0, 3.0), (-3.0, 3.0), S_WALL_LIV, holes=[(1.0, 2.0, 0.9, 2.05), (3.6, 4.6, 0.9, 2.05)], inward=(0, 0, -1), thick=0.2)
    for u0 in (1.0, 3.6):
        x0 = 2.0 - u0 - 1.0
        # the window itself, set back in the reveal: frame bars and dark glass
        s.rect((x0, 0.9, 3.14), (1, 0, 0), (0, 1, 0), 0, 1.0, 0, 1.15, S_GLASS, normal=(0, 0, -1), step=2)
        for bx in (x0 + 0.02, x0 + 0.5, x0 + 0.98):
            s.box((bx, 1.475, 3.12), (0.05, 1.15, 0.05), S_WIN_FRAME)
        s.box((x0 + 0.5, 1.6, 3.12), (1.0, 0.05, 0.05), S_WIN_FRAME)
        s.box((x0 + 0.5, 0.89, 2.96), (1.14, 0.03, 0.12), S_SILL)
    # W wall
    s.wall((-3.0, 3.0), (-3.0, -1.0), S_WALL_LIV, inward=(1, 0, 0))
    # kitchen splashback tiles over the worktop
    s.rect((-2.35, 0.92, -0.985), (1, 0, 0), (0, 1, 0), 0, 1.6, 0, 0.55, S_TILE_BATH, normal=(0, 0, 1))
    return s.build('SM_Flat_ShellLiving', mat, coll)


def shell_hall(mat, coll):
    s = Shell()
    s.floor(-0.5, 0.5, -4.6, -1.0, S_FLOOR_WOOD)
    s.floor(-0.5, 0.5, -4.6, -1.0, S_CEIL, y=H, ceiling=True)
    # W: the parents' door (z -2.65..-1.85)
    s.wall((-0.5, -1.0), (-0.5, -4.6), S_WALL_HALL, holes=[(0.6, 1.4, 0, DOOR_H)], inward=(1, 0, 0))
    s.frame((-0.5, -1.0), (-0.5, -4.6), 0.6, 1.4, DOOR_H, (1, 0, 0))
    # E: the bathroom (z -3.95..-3.15)
    s.wall((0.5, -4.6), (0.5, -1.0), S_WALL_HALL, holes=[(0.65, 1.45, 0, DOOR_H)], inward=(-1, 0, 0))
    s.frame((0.5, -4.6), (0.5, -1.0), 0.65, 1.45, DOOR_H, (-1, 0, 0))
    # N: Leah's door (x -0.4..0.4); her frame carries the height marks
    s.wall((0.5, -4.6), (-0.5, -4.6), S_WALL_HALL, holes=[(0.1, 0.9, 0, DOOR_H)], inward=(0, 0, 1))
    s.frame((0.5, -4.6), (-0.5, -4.6), 0.1, 0.9, DOOR_H, (0, 0, 1), region=S_TRIM_MARKS)
    # header over the archway, hall side
    s.wall((-0.5, -1.0), (0.5, -1.0), S_WALL_HALL, holes=[(0.0, 1.0, 0, 2.1)], inward=(0, 0, -1), collide=False, skirt=False)
    # the bathroom: a dark tiled box behind its ajar door
    s.floor(0.62, 2.0, -4.4, -2.7, S_TILE_BATH, collide=False)
    s.floor(0.62, 2.0, -4.4, -2.7, S_CEIL, y=H, ceiling=True)
    s.wall((0.62, -2.7), (2.0, -2.7), S_TILE_BATH, inward=(0, 0, -1), collide=False, skirt=False)
    s.wall((2.0, -4.4), (0.62, -4.4), S_TILE_BATH, inward=(0, 0, 1), collide=False, skirt=False)
    s.wall((2.0, -2.7), (2.0, -4.4), S_TILE_BATH, inward=(-1, 0, 0), collide=False, skirt=False)
    return s.build('SM_Flat_ShellHall', mat, coll)


def shell_bedroom(mat, coll):
    s = Shell()
    s.floor(-1.6, 1.6, -7.6, -4.6, S_CARPET)
    s.floor(-1.6, 1.6, -7.6, -4.6, S_CEIL, y=H, ceiling=True)
    s.wall((-1.6, -4.6), (1.6, -4.6), S_WALL_BED, holes=[(1.2, 2.0, 0, DOOR_H)], inward=(0, 0, -1))
    s.frame((-1.6, -4.6), (1.6, -4.6), 1.2, 2.0, DOOR_H, (0, 0, -1))
    s.wall((1.6, -4.6), (1.6, -7.6), S_WALL_BED, inward=(-1, 0, 0))
    # N: the closet opening (x -0.62..0.62)
    s.wall((1.6, -7.6), (-1.6, -7.6), S_WALL_BED, holes=[(0.98, 2.22, 0, DOOR_H)], inward=(0, 0, 1))
    s.frame((1.6, -7.6), (-1.6, -7.6), 0.98, 2.22, DOOR_H, (0, 0, 1))
    # W: the window (z -6.6..-5.6), the glass an emit_ part (night blue / dawn grey)
    s.wall((-1.6, -7.6), (-1.6, -4.6), S_WALL_BED, holes=[(1.0, 2.0, 0.85, 2.0)], inward=(1, 0, 0), thick=0.2)
    for bz in (-6.58, -6.1, -5.62):
        s.box((-1.74, 1.425, bz), (0.05, 1.15, 0.05), S_WIN_FRAME)
    s.box((-1.74, 1.55, -6.1), (0.05, 0.05, 1.0), S_WIN_FRAME)
    s.box((-1.56, 0.84, -6.1), (0.12, 0.03, 1.14), S_SILL)
    # the closet: magnolia box, a shelf and a rail
    s.floor(-0.62, 0.62, -8.35, -7.6, S_CARPET)
    s.floor(-0.62, 0.62, -8.35, -7.6, S_CLOSET_WALL, y=DOOR_H, ceiling=True)
    s.wall((0.62, -8.35), (-0.62, -8.35), S_CLOSET_WALL, inward=(0, 0, 1), h=DOOR_H, skirt=False)
    s.wall((-0.62, -8.35), (-0.62, -7.6), S_CLOSET_WALL, inward=(1, 0, 0), h=DOOR_H, skirt=False)
    s.wall((0.62, -7.6), (0.62, -8.35), S_CLOSET_WALL, inward=(-1, 0, 0), h=DOOR_H, skirt=False)
    s.box((0, 1.72, -8.13), (1.24, 0.025, 0.44), S_TRIM)
    ob, cols = s.build('SM_Flat_ShellBedroom', mat, coll)
    g = pk.PMesh(atlas=N)
    pts = [TR(-1.71, 0.9, -5.62), TR(-1.71, 0.9, -6.58), TR(-1.71, 1.95, -6.58), TR(-1.71, 1.95, -5.62)]
    g.quad(pts, S_GLASS)
    glass = g.to_object('emit_glass', mat, coll)
    glass.parent = ob
    if glass.data.polygons[0].normal.x < 0:
        for poly in glass.data.polygons:
            poly.flip()
    return ob, cols, [glass]


# ---------------------------------------------------------------------------
# props (front -Y, pivot base centre; Blender coordinates)
# ---------------------------------------------------------------------------

def socket(name, at, parent, coll):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = 'PLAIN_AXES'
    e.empty_display_size = 0.05
    coll.objects.link(e)
    e.parent = parent
    e.location = Vector(at)
    return e


def door(mat, coll, name, w, h, region, knob_side=1, chain=False):
    """A panelled door slab 4 cm thick, pivot at the base centre; knob near +X*knob_side."""
    m = pk.PMesh(atlas=N, density=128)
    t = 0.04
    m.box((0, 0, h / 2), (w, t, h), region)
    # four moulded panels proud on both faces
    for fy in (-1, 1):
        for (pz, ph) in ((0.55, 0.7), (1.45, 0.75)):
            for px in (-w * 0.22, w * 0.22):
                m.box((px, fy * (t / 2 + 0.004), pz), (w * 0.32, 0.008, ph), region)
    for fy in (-1, 1):
        kx = knob_side * (w / 2 - 0.07)
        m.box((kx, fy * (t / 2 + 0.012), 1.0), (0.05, 0.024, 0.05), P_BRASS, by_size=False)
        m.box((kx, fy * (t / 2 + 0.004), 1.0), (0.04, 0.008, 0.16), P_BRASS, by_size=False)
    if chain:
        m.box((-0.3, -t / 2 - 0.006, 1.55), (0.1, 0.012, 0.04), P_BRASS, by_size=False)
        m.box((0.0, -t / 2 - 0.004, 1.55), (0.3, 0.004, 0.006), P_METAL, by_size=False)
        m.box((0.0, -t / 2 - 0.006, 1.38), (0.07, 0.012, 0.09), P_BRASS, by_size=False)   # deadbolt
        m.box((0.0, -t / 2 - 0.004, 1.62), (0.02, 0.008, 0.02), P_DARK, by_size=False)   # peephole
    ob = m.to_object(name, mat, coll)
    socket('SOCKET_Hinge', (-knob_side * w / 2, 0, 0), ob, coll)
    cols = pk.ucx(name, [((0, 0, h / 2), (w, t, h))], coll)
    return ob, cols, []


def door_splinters(mat, coll):
    """
    SM_Flat_DoorSplinters (P.1: Leah's bedroom door burst in from the hall): what the burst leaves
    at the latch side. Pivot at the foot of the latch jamb's room face (the scene's mark
    door_splinters, placed at rotY 0), the room toward +Y (Blender; the game's -Z), the opening
    toward +X along the threshold. A chunk of the jamb torn out with the strike plate still screwed to it; a long
    sliver of the jamb's edge hanging off it at the latch, split at its foot; and the floor
    inside the door strewn with slivers of painted wood, raw pale where they split.
    """
    import random
    rnd = random.Random(0xD00B)
    m = pk.PMesh(atlas=N, density=128)
    rot = lambda yaw, tilt=0.0, roll=0.0: (Matrix.Rotation(yaw, 3, 'Z') @ Matrix.Rotation(tilt, 3, 'X') @ Matrix.Rotation(roll, 3, 'Y'))  # noqa: E731
    # the hanging sliver: torn from the jamb edge at latch height, still held by its top nails,
    # swung out into the room and split at its foot into two tongues
    top = 1.32
    ln = 0.52
    tilt = math.radians(17)
    R = rot(math.radians(-6), -tilt, math.radians(4))
    c = Vector((0.025, 0.0, top)) + R @ Vector((0, 0, -ln / 2))
    m.box(c, (0.034, 0.016, ln), {'+x': P_WOOD, '-x': P_PAINT, '+y': P_WOOD, '-y': P_PAINT, '+z': P_WOOD, '-z': P_WOOD}, rot=R)
    foot = Vector((0.025, 0.0, top)) + R @ Vector((0, 0, -ln))
    for k, (dx, l2, a) in enumerate(((-0.009, 0.11, -0.12), (0.01, 0.075, 0.16))):
        R2 = R @ Matrix.Rotation(a, 3, 'Y')
        m.box(foot + R2 @ Vector((dx, 0, -l2 / 2)), (0.012, 0.01, l2), P_WOOD, rot=R2)
    # the jamb chunk with the strike plate, thrown onto the boards
    cy = 0.46
    Rj = rot(math.radians(27))
    m.box((0.22, cy, 0.018), (0.29, 0.045, 0.036), {'+x': P_WOOD, '-x': P_WOOD, '+y': P_PAINT, '-y': P_WOOD, '+z': P_PAINT, '-z': P_WOOD}, rot=Rj)
    m.box(Vector((0.22, cy, 0.0375)) + Rj @ Vector((0.02, 0.0, 0)), (0.11, 0.024, 0.003), P_BRASS, rot=Rj, by_size=False)
    # the slivers: thin, long, splayed out from the latch side into the room (most within 0.9 m)
    for i in range(17):
        L = 0.05 + rnd.random() ** 1.6 * 0.33
        w = 0.008 + rnd.random() * 0.02
        t = 0.005 + rnd.random() * 0.007
        d = 0.08 + rnd.random() ** 0.8 * 0.85
        a = math.radians(-20 + rnd.random() * 95)
        x = 0.06 + math.sin(a) * d * 0.7
        y = 0.05 + math.cos(a) * d
        Rs = rot(rnd.random() * math.pi, 0.0, (rnd.random() - 0.5) * 0.3)
        reg = P_PAINT if i % 3 else P_WOOD
        m.box((x, y, t / 2 + 0.001), (w, L, t), {'+z': reg, '-z': P_WOOD, '+x': P_WOOD, '-x': P_WOOD, '+y': P_WOOD, '-y': P_WOOD}, rot=Rs, seed=i)
    ob = m.to_object('SM_Flat_DoorSplinters', mat, coll)
    cols = pk.ucx('SM_Flat_DoorSplinters', [((0.22, cy, 0.018), (0.29, 0.045, 0.036), Rj)], coll)
    return ob, cols, []


def bookcase(mat, coll):
    m = pk.PMesh(atlas=N, density=128)
    W, D, Hh = 0.9, 0.3, 1.8
    for x in (-W / 2 + 0.01, W / 2 - 0.01):
        m.box((x, 0, Hh / 2), (0.02, D, Hh), P_VENEER)
    m.box((0, D / 2 - 0.005, Hh / 2), (W, 0.01, Hh), P_VENEER)
    shelves = [0.05, 0.45, 0.85, 1.25, 1.79]
    for z in shelves:
        m.box((0, 0, z), (W - 0.04, D, 0.02), P_VENEER)
    rng = np.random.default_rng(4)
    for i, z in enumerate(shelves[:-1]):
        x = -W / 2 + 0.03
        while x < W / 2 - 0.08:
            bw = 0.02 + 0.03 * rng.random()
            bh = 0.2 + 0.12 * rng.random()
            lean = 0 if rng.random() < 0.8 else 12
            m.box((x + bw / 2, 0.0, z + 0.01 + bh / 2), (bw, D * 0.75, bh), P_BOOKS, rot=pk.rot_xyz(0, lean, 0))
            x += bw + 0.002
            if rng.random() < 0.08:
                x += 0.08
    ob = m.to_object('SM_Flat_Bookcase', mat, coll)
    cols = pk.ucx('SM_Flat_Bookcase', [((0, 0, Hh / 2), (W, D, Hh))], coll)
    return ob, cols, []


def sofa(mat, coll):
    m = pk.PMesh(atlas=N, density=128)
    W, D = 1.8, 0.85
    m.box((0, 0, 0.06), (W, D, 0.12), P_DARK)
    m.box((0, 0.05, 0.27), (W - 0.3, D - 0.1, 0.3), P_SOFA)
    for x in (-0.4, 0.4):
        m.box((x, -0.05, 0.47), (0.72, 0.6, 0.12), P_SOFA, rot=pk.rot_xyz(-3, 0, 0))
    m.box((0, D / 2 - 0.1, 0.55), (W - 0.3, 0.2, 0.75), P_SOFA, rot=pk.rot_xyz(8, 0, 0))
    for x in (-W / 2 + 0.08, W / 2 - 0.08):
        m.box((x, 0, 0.36), (0.16, D, 0.5), P_SOFA)
    ob = m.to_object('SM_Flat_Sofa', mat, coll)
    cols = pk.ucx('SM_Flat_Sofa', [((0, 0, 0.36), (W, D, 0.72)), ((0, D / 2 - 0.1, 0.65), (W, 0.2, 0.6))], coll)
    return ob, cols, []


def armchair(mat, coll):
    m = pk.PMesh(atlas=N, density=128)
    W, D = 0.8, 0.8
    m.box((0, 0, 0.06), (W, D, 0.12), P_DARK)
    m.box((0, 0.03, 0.3), (W - 0.24, D - 0.1, 0.34), P_SOFA)
    m.box((0, -0.04, 0.5), (W - 0.26, 0.6, 0.1), P_SOFA, rot=pk.rot_xyz(-4, 0, 0))
    m.box((0, D / 2 - 0.09, 0.6), (W - 0.2, 0.18, 0.8), P_SOFA, rot=pk.rot_xyz(10, 0, 0))
    for x in (-W / 2 + 0.07, W / 2 - 0.07):
        m.box((x, 0, 0.38), (0.14, D, 0.52), P_SOFA)
    # an antimacassar, and a folded blanket left on the arm
    m.box((0, D / 2 - 0.13, 0.94), (0.36, 0.06, 0.2), P_PILLOW, rot=pk.rot_xyz(10, 0, 0))
    m.box((W / 2 - 0.07, -0.05, 0.66), (0.2, 0.4, 0.06), P_DUVET)
    ob = m.to_object('SM_Flat_Armchair', mat, coll)
    cols = pk.ucx('SM_Flat_Armchair', [((0, 0, 0.45), (W, D, 0.9))], coll)
    return ob, cols, []


def coffee_table(mat, coll):
    m = pk.PMesh(atlas=N, density=128)
    m.box((0, 0, 0.4), (0.9, 0.5, 0.04), P_VENEER)
    for x in (-0.4, 0.4):
        for y in (-0.2, 0.2):
            m.box((x, y, 0.19), (0.04, 0.04, 0.38), P_WOOD)
    m.box((0, 0, 0.12), (0.82, 0.42, 0.02), P_VENEER)
    m.box((0.1, 0.05, 0.14), (0.3, 0.22, 0.015), P_CALENDAR)   # a TV guide on the shelf
    ob = m.to_object('SM_Flat_CoffeeTable', mat, coll)
    cols = pk.ucx('SM_Flat_CoffeeTable', [((0, 0, 0.21), (0.9, 0.5, 0.42))], coll)
    return ob, cols, []


def dining_table(mat, coll):
    m = pk.PMesh(atlas=N, density=128)
    W, D, Hh = 1.2, 0.8, 0.75
    m.box((0, 0, Hh - 0.02), (W, D, 0.04), P_VENEER)
    m.box((0, 0, Hh - 0.08), (W - 0.12, D - 0.12, 0.08), P_WOOD)
    for x in (-W / 2 + 0.06, W / 2 - 0.06):
        for y in (-D / 2 + 0.06, D / 2 - 0.06):
            m.box((x, y, (Hh - 0.04) / 2), (0.05, 0.05, Hh - 0.04), P_WOOD)
    # a cloth runner down the middle
    m.box((0, 0, Hh + 0.002), (W * 0.9, 0.3, 0.004), P_PILLOW)
    ob = m.to_object('SM_Flat_DiningTable', mat, coll)
    cols = pk.ucx('SM_Flat_DiningTable', [((0, 0, Hh / 2), (W, D, Hh))], coll)
    return ob, cols, []


def dinner(mat, coll):
    """The meal left mid-way, on a 1.2 x 0.8 table top (pivot at the top's centre)."""
    m = pk.PMesh(atlas=N, density=400)

    def plate(x, y, food=True, half=False):
        m.cyl((x, y, 0.0), (x, y, 0.015), 0.12, 10, P_PLATE, r1=0.115)
        if food:
            m.cyl((x + 0.01, y, 0.015), (x + 0.01, y, 0.025), 0.07 if not half else 0.045, 7, P_FOOD, r1=0.05 if not half else 0.03)
        m.box((x + 0.16, y, 0.004), (0.015, 0.18, 0.006), P_METAL, by_size=False)   # knife
        m.box((x - 0.16, y + 0.02, 0.004), (0.02, 0.17, 0.006), P_METAL, by_size=False, rot=pk.rot_z(8))
    plate(-0.35, -0.24)
    plate(0.35, -0.22, half=True)
    plate(-0.32, 0.25, food=False)
    m.cyl((0.33, 0.24, 0.0), (0.33, 0.24, 0.015), 0.11, 10, P_PLATE)   # Leah's, the fork dropped on the cloth
    m.cyl((0.34, 0.24, 0.015), (0.34, 0.24, 0.022), 0.05, 7, P_FOOD, r1=0.04)
    m.box((0.18, 0.1, 0.004), (0.02, 0.17, 0.006), P_METAL, by_size=False, rot=pk.rot_z(-30))
    # glasses: two standing, one on its side in a dried spill
    for (x, y) in ((-0.15, -0.3), (0.5, 0.05)):
        m.cyl((x, y, 0.0), (x, y, 0.11), 0.035, 7, P_GLASS, r1=0.04)
    m.cyl((0.12, 0.33, 0.035), (0.22, 0.31, 0.035), 0.035, 7, P_GLASS, r1=0.04)
    m.box((0.2, 0.28, 0.0015), (0.2, 0.14, 0.002), P_GLASS, rot=pk.rot_z(10))
    # the pot in the middle, its lid off, a ladle
    m.cyl((-0.05, 0.0, 0.004), (-0.05, 0.0, 0.14), 0.11, 10, P_METAL, r1=0.105)
    m.cyl((-0.05, 0.0, 0.12), (-0.05, 0.0, 0.128), 0.1, 10, P_FOOD)
    m.box((-0.05, 0.13, 0.15), (0.03, 0.05, 0.015), P_DARK)
    m.cyl((0.12, -0.05, 0.004), (0.12, -0.05, 0.012), 0.115, 10, P_METAL)   # lid
    m.box((-0.12, 0.0, 0.2), (0.02, 0.22, 0.01), P_METAL, rot=pk.rot_xyz(40, 0, 0))   # ladle
    # bread on a board
    m.box((-0.45, 0.02, 0.008), (0.22, 0.14, 0.016), P_WOOD)
    m.box((-0.46, 0.02, 0.04), (0.16, 0.08, 0.06), P_CARD)
    # a saucer for the candles
    m.cyl((0.1, 0.06, 0.0), (0.1, 0.06, 0.012), 0.08, 10, P_PLATE)
    ob = m.to_object('SM_Flat_Dinner', mat, coll)
    cols = pk.ucx('SM_Flat_Dinner', [((0, 0, 0.07), (0.9, 0.7, 0.14))], coll)
    return ob, cols, []


def radio(mat, coll):
    m = pk.PMesh(atlas=N, density=400)
    m.box((0, 0, 0.07), (0.26, 0.08, 0.14), P_RADIO, by_size=False)
    m.box((0, -0.041, 0.07), (0.25, 0.002, 0.13), P_RADIO, by_size=False)
    m.box((0, 0, 0.16), (0.2, 0.012, 0.012), P_METAL)
    for x in (-0.1, 0.1):
        m.box((x, 0, 0.15), (0.014, 0.014, 0.03), P_METAL)
    m.cyl((0.1, 0.02, 0.15), (0.2, 0.06, 0.45), 0.002, 4, P_METAL)   # the aerial, pulled out
    ob = m.to_object('SM_Flat_Radio', mat, coll)
    cols = pk.ucx('SM_Flat_Radio', [((0, 0, 0.08), (0.26, 0.08, 0.16))], coll)
    return ob, cols, []


def kitchen(mat, coll):
    """1.6 m run: base units, worktop, sink, a stove, wall cupboards; a kettle."""
    m = pk.PMesh(atlas=N, density=128)
    W, D = 1.6, 0.6
    m.box((0, 0.02, 0.05), (W, D - 0.08, 0.1), P_DARK)
    m.box((0, 0, 0.48), (W, D - 0.02, 0.76), P_CUPBOARD)
    for x in (-0.6, -0.2, 0.2):
        m.box((x, -D / 2 - 0.004, 0.48), (0.38, 0.01, 0.72), P_CUPBOARD)
        m.box((x + 0.15, -D / 2 - 0.012, 0.75), (0.02, 0.01, 0.1), P_METAL, by_size=False)
    m.box((0, 0, 0.88), (W, D, 0.04), P_COUNTER)
    # stove at the +X end: enamel front, four rings, a pan left on one
    m.box((0.6, -D / 2 - 0.006, 0.48), (0.38, 0.012, 0.72), P_ENAMEL)
    m.box((0.6, -D / 2 - 0.006, 0.55), (0.3, 0.014, 0.3), P_DARK)
    for (x, y) in ((0.5, -0.1), (0.7, -0.1), (0.5, 0.12), (0.7, 0.12)):
        m.cyl((x, y, 0.9), (x, y, 0.905), 0.07, 8, P_DARK)
    m.cyl((0.5, -0.1, 0.905), (0.5, -0.1, 0.98), 0.1, 9, P_METAL)
    m.box((0.5, -0.27, 0.95), (0.03, 0.18, 0.02), P_DARK)
    # sink
    m.box((-0.3, 0.0, 0.9), (0.5, 0.4, 0.004), P_METAL)
    m.box((-0.3, 0.0, 0.85), (0.42, 0.32, 0.004), P_DARK)
    m.cyl((-0.3, 0.2, 0.9), (-0.3, 0.2, 1.12), 0.012, 5, P_METAL)
    m.box((-0.3, 0.13, 1.12), (0.024, 0.15, 0.024), P_METAL)
    # kettle, a mug, a bottle of washing-up liquid
    m.cyl((0.15, 0.1, 0.9), (0.15, 0.1, 1.08), 0.08, 8, P_METAL, r1=0.065)
    m.box((0.15, 0.19, 1.0), (0.02, 0.04, 0.12), P_DARK)
    m.cyl((-0.65, -0.05, 0.9), (-0.65, -0.05, 0.99), 0.04, 7, P_PLATE)
    m.cyl((-0.08, 0.2, 0.9), (-0.08, 0.2, 1.1), 0.03, 6, P_YELLOW, r1=0.025)
    # wall cupboards
    m.box((-0.2, 0.12, 1.85), (1.2, 0.34, 0.65), P_CUPBOARD)
    for x in (-0.5, 0.1):
        m.box((x, -0.052, 1.85), (0.58, 0.01, 0.6), P_CUPBOARD)
    ob = m.to_object('SM_Flat_Kitchen', mat, coll)
    cols = pk.ucx('SM_Flat_Kitchen', [((0, 0, 0.45), (W, D, 0.9))], coll)
    return ob, cols, []


def fridge(mat, coll):
    m = pk.PMesh(atlas=N, density=128)
    W, D, Hh = 0.6, 0.62, 1.7
    m.box((0, 0, Hh / 2 + 0.02), (W, D, Hh - 0.04), P_ENAMEL)
    m.box((0, 0.0, 0.02), (W - 0.04, D - 0.04, 0.04), P_DARK)
    m.box((0, -D / 2 - 0.01, 1.3), (W - 0.02, 0.02, 0.76), P_ENAMEL)
    m.box((0, -D / 2 - 0.01, 0.48), (W - 0.02, 0.02, 0.86), P_ENAMEL)
    m.box((W / 2 - 0.05, -D / 2 - 0.03, 0.82), (0.025, 0.02, 0.22), P_METAL)
    # the kid's drawings held on with magnets, a school letter, a photo strip
    for (x, z, k, a) in ((-0.13, 1.33, 0, 4), (0.12, 1.45, 1, -6), (-0.1, 0.72, 2, -3), (0.12, 0.55, 3, 5)):
        r = (P_DRAWINGS[0] + (k % 2) * 32, P_DRAWINGS[1] + (k // 2) * 32, P_DRAWINGS[0] + (k % 2) * 32 + 32, P_DRAWINGS[1] + (k // 2) * 32 + 32)
        m.box((x, -D / 2 - 0.022, z), (0.2, 0.002, 0.2), r, rot=pk.rot_xyz(0, a, 0), by_size=False)
        m.box((x, -D / 2 - 0.027, z + 0.09), (0.025, 0.008, 0.025), P_YELLOW if k % 2 else P_TOYS, by_size=False)
    m.box((0.05, -D / 2 - 0.022, 1.12), (0.13, 0.002, 0.17), P_PILLOW, by_size=False)
    ob = m.to_object('SM_Flat_Fridge', mat, coll)
    cols = pk.ucx('SM_Flat_Fridge', [((0, 0, Hh / 2), (W, D + 0.04, Hh))], coll)
    return ob, cols, []


def calendar(mat, coll):
    m = pk.PMesh(atlas=N, density=400)
    m.box((0, 0, 0.0), (0.3, 0.006, 0.42), P_CALENDAR, by_size=False, skip=('-y',))
    # the printed face, upright (a box face runs the atlas along its longer edge: the photo and
    # the year stood on their side)
    m.quad([Vector((-0.15, -0.003, -0.21)), Vector((0.15, -0.003, -0.21)), Vector((0.15, -0.003, 0.21)), Vector((-0.15, -0.003, 0.21))], P_CALENDAR)
    m.box((0, -0.005, 0.22), (0.006, 0.006, 0.01), P_METAL)
    ob = m.to_object('SM_Flat_Calendar', mat, coll)
    cols = pk.ucx('SM_Flat_Calendar', [((0, 0, 0.0), (0.3, 0.01, 0.42))], coll)
    return ob, cols, []


def wall_phone(mat, coll):
    m = pk.PMesh(atlas=N, density=400)
    m.box((0, 0, 0.0), (0.1, 0.06, 0.2), P_PILLOW, by_size=False)
    m.box((0, -0.04, 0.0), (0.06, 0.04, 0.2), P_PILLOW, by_size=False)
    pts = [Vector((0.0, -0.05, -0.1))]
    for k in range(1, 10):
        pts.append(Vector((0.02 * math.sin(k * 2.1), -0.06 - 0.005 * k, -0.1 - 0.06 * k)))
    m.tube(pts, 0.006, 4, P_DARK, caps=False)
    ob = m.to_object('SM_Flat_WallPhone', mat, coll)
    cols = pk.ucx('SM_Flat_WallPhone', [((0, -0.02, 0.0), (0.1, 0.1, 0.2))], coll)
    return ob, cols, []


def photos(mat, coll):
    """Three framed photos on a wall (pivot at the group's centre, on the wall plane); one hangs crooked."""
    m = pk.PMesh(atlas=N, density=400)
    for (x, z, w, h, a) in ((-0.3, 0.05, 0.22, 0.28, 0), (0.0, 0.1, 0.3, 0.22, -4), (0.28, -0.05, 0.18, 0.24, 2)):
        m.box((x, -0.012, z), (w, 0.024, h), P_PHOTO, rot=pk.rot_xyz(0, a, 0), by_size=False)
    ob = m.to_object('SM_Flat_Photos', mat, coll)
    cols = pk.ucx('SM_Flat_Photos', [((0, -0.012, 0.02), (0.82, 0.03, 0.34))], coll)
    return ob, cols, []


def tv_cabinet(mat, coll):
    m = pk.PMesh(atlas=N, density=128)
    W, D, Hh = 1.0, 0.45, 0.5
    m.box((0, 0, Hh / 2 + 0.04), (W, D, Hh - 0.08), P_VENEER)
    m.box((0, 0, Hh - 0.01), (W + 0.02, D + 0.02, 0.02), P_VENEER)
    for x in (-W / 2 + 0.05, W / 2 - 0.05):
        m.box((x, 0, 0.02), (0.04, D - 0.05, 0.04), P_DARK)
    # the VCR in the open shelf, a stack of tapes
    m.box((-0.18, -D / 2 + 0.02, 0.28), (0.42, 0.02, 0.2), P_DARK)
    m.box((-0.18, -0.02, 0.24), (0.4, 0.32, 0.08), P_DARK)
    m.box((-0.1, -0.18, 0.25), (0.12, 0.004, 0.02), P_METAL)
    for k in range(4):
        m.box((0.28, -0.02, 0.1 + 0.03 * k), (0.19, 0.11, 0.025), P_BOOKS)
    ob = m.to_object('SM_Flat_TVCabinet', mat, coll)
    cols = pk.ucx('SM_Flat_TVCabinet', [((0, 0, Hh / 2), (W, D, Hh))], coll)
    return ob, cols, []


def crt(mat, coll, name='SM_Flat_CRT', dead=False):
    """
    A 20-inch CRT: a woodgrain-effect cabinet, the tube's back tapering, a dark bezel
    (emit_screen). `dead`: the glass is part of the mesh, painted dead (P_DEADGLASS), and the
    mains cord trails out of the back with its plug (crt_dead).
    """
    m = pk.PMesh(atlas=N, density=200)
    W, Hh, D = 0.52, 0.44, 0.46
    f = -D / 2
    m.box((0, f + 0.07, Hh / 2), (W, 0.14, Hh), P_CRT_CASE)
    m.box((0, f - 0.002, Hh / 2), (W - 0.01, 0.004, Hh - 0.01), P_CRT_FACE, by_size=False)
    c = [Vector(p) for p in ((-W / 2 + 0.03, f + 0.14, 0.03), (W / 2 - 0.03, f + 0.14, 0.03), (W / 2 - 0.03, f + 0.14, Hh - 0.03), (-W / 2 + 0.03, f + 0.14, Hh - 0.03),
                              (-0.12, D / 2, 0.1), (0.12, D / 2, 0.1), (0.12, D / 2, 0.34), (-0.12, D / 2, 0.34))]
    m.quad([c[1], c[5], c[6], c[2]], P_TVBACK)
    m.quad([c[4], c[0], c[3], c[7]], P_TVBACK)
    m.quad([c[3], c[2], c[6], c[7]], P_TVBACK)
    m.quad([c[4], c[5], c[1], c[0]], P_TVBACK)
    m.quad([c[5], c[4], c[7], c[6]], P_TVBACK)
    # rabbit-ear aerial on top, a doily under it
    m.box((0, 0.05, Hh + 0.01), (0.1, 0.07, 0.02), P_DARK)
    m.cyl((0, 0.05, Hh + 0.02), (-0.18, 0.12, Hh + 0.4), 0.003, 4, P_METAL)
    m.cyl((0, 0.05, Hh + 0.02), (0.16, 0.02, Hh + 0.42), 0.003, 4, P_METAL)
    m.box((0.06, 0.0, Hh + 0.001), (0.3, 0.24, 0.002), P_PILLOW)
    sx0, sx1, sz0, sz1 = -0.2, 0.15, 0.08, 0.37

    def fn(u, v):
        bul = 0.008 * (1 - (2 * u - 1) ** 2 * 0.7) * (1 - (2 * v - 1) ** 2 * 0.7)
        return Vector((sx0 + (sx1 - sx0) * u, f - 0.006 - bul, sz0 + (sz1 - sz0) * v))
    if dead:
        # the dead glass in the mesh itself (front -Y: the grid's winding faces it)
        # both windings: whichever faces out is drawn, the other is culled
        m.grid(fn, 6, 4, P_DEADGLASS)
        m.grid(lambda u, v: fn(1 - u, v), 6, 4, P_DEADGLASS)
        # the cord: out of the back, along the floor, the plug at its end
        cord = [(0.08, D / 2, 0.12), (0.1, D / 2 + 0.12, 0.012), (0.3, D / 2 + 0.5, 0.008), (0.18, D / 2 + 0.95, 0.008), (0.32, D / 2 + 1.3, 0.008)]
        m.tube(cord, 0.0045, 4, P_DARK)
        m.box((0.33, D / 2 + 1.34, 0.014), (0.035, 0.05, 0.025), P_DARK, rot=pk.rot_z(-20))
        for dx in (-0.008, 0.008):
            m.box((0.34 + dx, D / 2 + 1.37, 0.014), (0.004, 0.02, 0.004), P_BRASS, by_size=False, rot=pk.rot_z(-20))
    ob = m.to_object(name, mat, coll)
    if dead:
        socks = []
        cols = pk.ucx(name, [((0, 0, Hh / 2), (W, D, Hh))], coll)
        return ob, cols, [], socks
    g = pk.PMesh(atlas=N, density=200)
    g.grid(fn, 6, 4, P_SNOW)
    glass = g.to_object('emit_screen', mat, coll)
    glass.parent = ob
    if glass.data.polygons[0].normal.y > 0:
        for poly in glass.data.polygons:
            poly.flip()
    socks = [socket('SOCKET_Light', ((sx0 + sx1) / 2, f - 0.12, (sz0 + sz1) / 2), ob, coll)]
    cols = pk.ucx(name, [((0, 0, Hh / 2), (W, D, Hh))], coll)
    return ob, cols, [glass], socks


def chest_tv(mat, coll):
    """
    The father's 12-inch set after the night: fallen on its back in the hall, the dead glass
    turned up to the grey light (P_DEADGLASS: dark, the window bent across it, cracked), one belt
    still round it with its buckle undone on the face, the other cut across the bezel, their loose
    ends splayed on the floor, the duct tape torn, the cut mains cord trailing.
    """
    m = pk.PMesh(atlas=N, density=200)
    W, Hh, D = 0.36, 0.3, 0.3
    # lying on its back: the face is the top (z D), the tube's back on the floor
    m.box((0, 0, D / 2), (W, Hh, D), P_TVBACK)
    m.box((0, 0, D - 0.004), (W - 0.01, Hh - 0.01, 0.008), P_CHEST_FACE, by_size=False)
    gx0, gx1, gy0, gy1 = -0.14, 0.11, -0.11, 0.1
    def glass(u, v):
        return Vector((gx0 + (gx1 - gx0) * u, gy0 + (gy1 - gy0) * v, D + 0.002 + 0.006 * (1 - (2 * u - 1) ** 2 * 0.7) * (1 - (2 * v - 1) ** 2 * 0.7)))
    m.grid(glass, 4, 3, P_DEADGLASS)
    m.grid(lambda u, v: glass(1 - u, v), 4, 3, P_DEADGLASS)
    for k, x in enumerate((0.135, 0.135)):
        m.cyl((x, -0.04 + 0.07 * k, D), (x, -0.04 + 0.07 * k, D + 0.012), 0.012, 6, P_DARK)
    for s in (-1, 1):
        # belt: round the set's sides, cut, the loose ends lying out on the floor
        m.box((s * (W / 2 + 0.003), s * 0.06, D / 2), (0.006, 0.04, D), P_LEATHER)
        m.box((s * (W / 2 + 0.2), s * 0.09, 0.003), (0.36, 0.04, 0.006), P_LEATHER, rot=pk.rot_z(s * 12))
        m.box((s * (W / 2 + 0.38), s * 0.12, 0.006), (0.03, 0.05, 0.012), P_BRASS, rot=pk.rot_z(s * 12), by_size=False)
    # the upper belt still round it: across the face's top bezel over the glass's edge and down
    # both sides, slack, its buckle (brass, the frame catching the light) undone on the face with
    # the tongue out, so the set reads as worn on a body (ART r10 #3)
    by = gy1 + 0.024
    m.box((0, by, D + 0.004), (W + 0.012, 0.034, 0.006), P_LEATHER)
    for s in (-1, 1):
        m.box((s * (W / 2 + 0.006), by, D / 2 + 0.02), (0.006, 0.034, D - 0.04), P_LEATHER)
    m.box((0.075, by, D + 0.009), (0.046, 0.05, 0.006), P_BRASS, by_size=False)
    m.box((0.075, by, D + 0.012), (0.03, 0.03, 0.004), P_LEATHER, by_size=False)
    m.box((0.14, by + 0.012, D + 0.008), (0.08, 0.03, 0.005), P_LEATHER, rot=pk.rot_z(-16))
    # the lower belt cut across the face's bottom bezel: the cut end lifts off the case
    m.box((-0.07, gy0 - 0.026, D + 0.004), (0.24, 0.034, 0.006), P_LEATHER)
    m.box((0.075, gy0 - 0.03, D + 0.018), (0.07, 0.034, 0.005), P_LEATHER, rot=pk.rot_xyz(y=-24))
    # the duct tape that held it to him, torn: a strip down the right edge over the face, a cross
    # over the top-left corner, a torn tongue hanging off the left side
    m.box((W / 2 - 0.02, 0, D + 0.003), (0.05, Hh + 0.02, 0.004), P_TAPE)
    m.box((-W / 2 + 0.03, 0.04, D - 0.04), (0.004, 0.18, 0.06), P_TAPE)
    m.box((-W / 2 + 0.045, Hh / 2 - 0.045, D + 0.006), (0.13, 0.04, 0.003), P_TAPE, rot=pk.rot_z(42))
    m.box((-W / 2 + 0.045, Hh / 2 - 0.045, D + 0.008), (0.1, 0.036, 0.003), P_TAPE, rot=pk.rot_z(-48))
    m.box((-W / 2 - 0.01, -0.07, D - 0.05), (0.004, 0.05, 0.1), P_TAPE, rot=pk.rot_xyz(y=18))
    # the cut mains cord, out of the back and across the boards, the cut end frayed
    m.tube([(0.1, Hh / 2, 0.08), (0.14, Hh / 2 + 0.12, 0.01), (0.34, Hh / 2 + 0.4, 0.008), (0.26, Hh / 2 + 0.7, 0.008)], 0.005, 4, P_DARK)
    m.box((0.26, Hh / 2 + 0.71, 0.008), (0.012, 0.02, 0.008), P_BRASS, by_size=False)
    ob = m.to_object('SM_Flat_ChestTV', mat, coll)
    cols = pk.ucx('SM_Flat_ChestTV', [((0, 0, D / 2), (W, Hh, D))], coll)
    return ob, cols, []


def rug(mat, coll):
    m = pk.PMesh(atlas=N, density=128)
    m.grid(lambda u, v: Vector(((u - 0.5) * 2.0, (v - 0.5) * 1.4, 0.006 + 0.004 * math.sin(u * 9) * (u > 0.85))), 4, 3, P_RUG)
    ob = m.to_object('SM_Flat_Rug', mat, coll)
    cols = pk.ucx('SM_Flat_Rug', [((0, 0, 0.004), (2.0, 1.4, 0.008))], coll)
    return ob, cols, []


def curtains(mat, coll):
    """A pair of heavy curtains drawn across a 1 m window, pinned together at the middle (a gap at the top)."""
    m = pk.PMesh(atlas=N, density=128)
    Hh = 1.45
    for s in (-1, 1):
        def fn(u, v, s=s):
            x = s * (0.02 + 0.6 * u) - s * 0.02 * (v > 0.85) * (1 - u)
            y = 0.03 * math.sin(u * 7 * math.pi) + 0.01
            return Vector((x, y, 0.75 + v * Hh))
        ids = m.grid(fn, 7, 4, P_CURTAIN)
        if s > 0:
            pass
    m.box((0, 0.06, 0.75 + Hh + 0.04), (1.5, 0.03, 0.03), P_METAL)
    ob = m.to_object('SM_Flat_Curtains', mat, coll)
    # faces both ways (DoubleSide in the web build's prop batch)
    cols = pk.ucx('SM_Flat_Curtains', [((0, 0.02, 0.75 + Hh / 2), (1.3, 0.08, Hh))], coll)
    return ob, cols, []


def arch_blanket(mat, coll):
    """P.1's blackout over the hall arch ("Lights off. Every one of them."): the spare curtain off a
    window, nailed along the arch's head (five nails, a sag between each), hanging to the floor in
    folds that deepen toward the hem, the hem slumped on the boards on the living-room side. Pivot
    at the base centre of the arch opening (1 m wide), front -Y = the living room. The scene draws
    it aside toward the west jamb by scaling about x = -W / 2 (p1.ts ARCH_*). Two skins 5 mm apart
    (each one-sided) so it reads from both rooms."""
    m = pk.PMesh(atlas=N, density=128)
    W, H = 1.12, 2.13
    nails = 4

    def cloth(back):
        def fn(u, v):
            x = (u - 0.5) * W
            # a sag between the nails at the top, gone by a hand's width down
            sag = 0.025 * abs(math.sin(u * nails * math.pi)) * max(0.0, 1 - (1 - v) * 9)
            # folds: shallow at the nails, deeper toward the hem
            fold = (0.012 + 0.03 * (1 - v)) * math.sin(u * 7 * math.pi + 0.6) + 0.008 * math.sin(u * 17 * math.pi)
            y = fold + (0.005 if back else 0)
            z = v * H - sag
            if v < 0.04:  # the hem slumps onto the floor toward the living room
                k = (0.04 - v) / 0.04
                y -= 0.07 * k
                z = max(0.006, z)
            return Vector((x, y, z))
        return fn

    m.grid(cloth(False), 8, 6, P_CURTAIN)
    # the back skin: the same cloth 5 mm behind, wound the other way
    bk = cloth(True)
    m.grid(lambda u, v: bk(1 - u, v), 8, 6, P_CURTAIN)
    for i in range(nails + 1):
        m.box(((i / nails - 0.5) * (W - 0.04), -0.012, H - 0.03), (0.012, 0.016, 0.012), P_METAL)
    ob = m.to_object('SM_Flat_ArchBlanket', mat, coll)
    cols = pk.ucx('SM_Flat_ArchBlanket', [((0, 0.0, H / 2), (W, 0.06, H))], coll)
    return ob, cols, []


def coat_hooks(mat, coll):
    """A hook rail on a wall (pivot on the wall at the rail's foot line, 1.7 m up is the rail): two coats, a kid's mustard raincoat, a bundled scarf."""
    m = pk.PMesh(atlas=N, density=128)
    m.box((0, -0.01, 1.7), (0.9, 0.02, 0.08), P_WOOD)
    for x in (-0.35, -0.12, 0.12, 0.35):
        m.box((x, -0.04, 1.69), (0.015, 0.05, 0.015), P_BRASS, by_size=False)

    def coat(x, length, width, region, depth=0.1):
        def fn(u, v):
            w = width * (0.6 + 0.4 * v ** 0.5)
            return Vector((x + (u - 0.5) * w, -0.05 - depth * math.sin(u * math.pi) * (0.4 + 0.6 * v), 1.68 - length * (1 - v)))
        m.grid(fn, 4, 3, region)
        m.grid(lambda u, v: fn(1 - u, v) + Vector((0, 0.04, 0)) * 0, 4, 3, region)
    coat(-0.32, 1.0, 0.5, P_COAT)
    coat(-0.08, 0.95, 0.46, P_CHAIRFAB)
    coat(0.16, 0.62, 0.32, P_YELLOW)
    m.box((0.36, -0.1, 1.38), (0.24, 0.12, 0.3), P_CHAIRFAB)   # a scarf and hat, bundled
    m.box((0.36, -0.05, 1.56), (0.03, 0.03, 0.14), P_DARK)
    ob = m.to_object('SM_Flat_CoatHooks', mat, coll)
    cols = pk.ucx('SM_Flat_CoatHooks', [((0, -0.08, 1.2), (0.9, 0.16, 1.0))], coll)
    return ob, cols, []


def drawings(mat, coll):
    """Three of Leah's drawings taped to a wall (pivot on the wall at floor level: they hang at her height)."""
    m = pk.PMesh(atlas=N, density=128)
    for (x, z, k, a) in ((-0.25, 1.05, 0, 3), (0.05, 1.15, 3, -4), (0.32, 0.98, 2, 6)):
        r = (P_DRAWINGS[0] + (k % 2) * 32, P_DRAWINGS[1] + (k // 2) * 32, P_DRAWINGS[0] + (k % 2) * 32 + 32, P_DRAWINGS[1] + (k // 2) * 32 + 32)
        m.box((x, -0.002, z), (0.26, 0.002, 0.26), r, rot=pk.rot_xyz(0, a, 0), by_size=False)
        for dx in (-0.12, 0.12):
            m.box((x + dx, -0.004, z + 0.12), (0.05, 0.002, 0.02), P_TAPE, by_size=False)
    ob = m.to_object('SM_Flat_Drawings', mat, coll)
    cols = pk.ucx('SM_Flat_Drawings', [((0.04, -0.003, 1.07), (0.9, 0.006, 0.4))], coll)
    return ob, cols, []


def kid_bed(mat, coll):
    m = pk.PMesh(atlas=N, density=128)
    L, W = 1.7, 0.85
    # length along Y (head at +Y)
    m.box((0, 0, 0.2), (W, L, 0.16), P_WOOD)
    for y in (-L / 2 + 0.02, L / 2 - 0.02):
        m.box((0, y, 0.3 + (0.15 if y > 0 else 0)), (W, 0.04, 0.6 + (0.3 if y > 0 else 0)), P_PAINT)
    m.box((0, 0, 0.34), (W - 0.04, L - 0.08, 0.14), P_PILLOW)

    def duvet(u, v):
        x = (u - 0.5) * (W + 0.06)
        drop = max(0.0, abs(u - 0.5) * 2 - 0.85) / 0.15
        z = 0.47 - drop * 0.25 + 0.03 * math.sin(v * 9 + u * 3) * (1 - drop)
        return Vector((x, -L / 2 + 0.06 + v * (L - 0.5), z))
    m.grid(duvet, 6, 5, P_DUVET)
    m.box((0, L / 2 - 0.25, 0.48), (0.5, 0.3, 0.1), P_PILLOW, rot=pk.rot_xyz(4, 0, 0))
    # the stuffed rabbit, left behind on the pillow
    m.box((0.12, L / 2 - 0.28, 0.58), (0.12, 0.08, 0.12), P_BUNNY)
    m.box((0.12, L / 2 - 0.28, 0.68), (0.09, 0.07, 0.08), P_BUNNY)
    for dx in (-0.025, 0.025):
        m.box((0.12 + dx, L / 2 - 0.27, 0.77), (0.02, 0.02, 0.1), P_BUNNY, rot=pk.rot_xyz(0, dx * 300, 0))
    ob = m.to_object('SM_Flat_KidBed', mat, coll)
    cols = pk.ucx('SM_Flat_KidBed', [((0, 0, 0.3), (W, L, 0.6))], coll)
    return ob, cols, []


def kid_desk(mat, coll):
    m = pk.PMesh(atlas=N, density=128)
    m.box((0, 0, 0.6), (0.8, 0.45, 0.03), P_PAINT)
    for x in (-0.37, 0.37):
        m.box((x, 0, 0.3), (0.04, 0.42, 0.6), P_PAINT)
    # crayons in a tin, a drawing half done, a lamp (off: lights off)
    m.cyl((0.25, 0.1, 0.615), (0.25, 0.1, 0.7), 0.035, 6, P_METAL)
    for k in range(5):
        a = k * 1.25
        m.box((0.25 + 0.015 * math.cos(a), 0.1 + 0.015 * math.sin(a), 0.72), (0.008, 0.008, 0.08), P_TOYS, by_size=False, rot=pk.rot_xyz(8 * math.cos(a), 8 * math.sin(a), 0))
    m.box((-0.05, -0.02, 0.617), (0.28, 0.2, 0.002), (P_DRAWINGS[0] + 32, P_DRAWINGS[1] + 32, P_DRAWINGS[0] + 64, P_DRAWINGS[1] + 64), by_size=False, rot=pk.rot_z(8))
    m.box((-0.12, 0.05, 0.62), (0.1, 0.008, 0.008), P_TOYS, by_size=False, rot=pk.rot_z(30))
    m.cyl((-0.3, 0.12, 0.615), (-0.3, 0.12, 0.63), 0.06, 6, P_DARK)
    m.tube([(-0.3, 0.12, 0.63), (-0.3, 0.14, 0.9), (-0.22, 0.08, 0.98)], 0.008, 4, P_DARK, caps=False)
    m.cyl((-0.22, 0.08, 0.98), (-0.16, 0.04, 0.92), 0.04, 6, P_YELLOW, r1=0.07)
    # her chair, pushed in
    m.box((0, -0.32, 0.32), (0.34, 0.32, 0.03), P_PAINT)
    for x in (-0.15, 0.15):
        for y in (-0.45, -0.19):
            m.box((x, y, 0.16), (0.03, 0.03, 0.32), P_PAINT)
    m.box((0, -0.18, 0.55), (0.34, 0.03, 0.4), P_PAINT)
    ob = m.to_object('SM_Flat_KidDesk', mat, coll)
    cols = pk.ucx('SM_Flat_KidDesk', [((0, -0.1, 0.33), (0.8, 0.65, 0.66))], coll)
    return ob, cols, []


def dresser(mat, coll):
    m = pk.PMesh(atlas=N, density=128)
    W, D, Hh = 0.7, 0.42, 0.85
    m.box((0, 0, Hh / 2), (W, D, Hh), P_PAINT)
    for k in range(3):
        z = 0.15 + k * 0.25
        m.box((0, -D / 2 - 0.006, z), (W - 0.06, 0.012, 0.22), P_PAINT)
        for x in (-0.18, 0.18):
            m.box((x, -D / 2 - 0.016, z + 0.03), (0.03, 0.012, 0.03), P_BRASS, by_size=False)
    # a music box, a hairbrush, a saucer for the candle
    m.box((0.18, 0.04, Hh + 0.04), (0.12, 0.09, 0.08), P_VENEER)
    m.box((-0.05, -0.05, Hh + 0.012), (0.18, 0.05, 0.024), P_TOYS)
    m.cyl((-0.2, 0.0, Hh), (-0.2, 0.0, Hh + 0.012), 0.07, 9, P_PLATE)
    ob = m.to_object('SM_Flat_Dresser', mat, coll)
    socket('SOCKET_Candle', (-0.2, 0.0, Hh + 0.012), ob, coll)
    cols = pk.ucx('SM_Flat_Dresser', [((0, 0, Hh / 2), (W, D, Hh))], coll)
    return ob, cols, []


def mattress(mat, coll, name='SM_Flat_Mattress', down=False):
    """
    The parents' single mattress (0.9 x 1.9 m, 0.17 thick): ticking, piped edges, the middle
    bowed where it has been slept on. Standing (P.1's barricade): on its foot end against the
    front door, its top leaning back LEAN m (toward +Y: into the door); pivot at the base's
    centre, the face to -Y. `down` (P.2, SM_Flat_MattressDown): slid off the door in the night,
    flat on the boards with its far end rucked up against the wall (+Y).
    """
    m = pk.PMesh(atlas=N, density=64)
    W, L, T = 0.9, 1.9, 0.17
    LEAN, BOW = 0.26, 0.035

    def mid(u, v):
        x = (u - 0.5) * W
        if not down:
            return Vector((x, LEAN * v - BOW * math.sin(math.pi * v), v * L))
        # flat on the floor along +Y, the last quarter rucked up: rising and folding back
        y = (v - 0.5) * L
        z = T / 2 + 0.02 * math.sin(math.pi * v)
        if v > 0.72:
            k = (v - 0.72) / 0.28
            z += 0.34 * math.sin(k * math.pi * 0.5) ** 1.5
            y -= 0.18 * k * k
        return Vector((x, y, z))

    def half(u, v):
        # thinner at the piped edges: a pillowy, slept-in edge, never a box
        return T / 2 * (0.7 + 0.3 * math.sin(math.pi * u) ** 0.5) * (0.85 + 0.15 * math.sin(math.pi * v) ** 0.5)

    def normal_side(v):
        # the side the grids call the front (their winding faces it): -Y standing, the top lying
        if not down:
            return Vector((0, -1, 0))
        return Vector((0, 0, 1))

    def face(u, v, s):
        return mid(u, v) + normal_side(v) * (half(u, v) * s)

    nu, nv = 5, 6
    for v0, v1 in ((0.0, 0.5), (0.5, 1.0)):
        # front (-Y standing / underside lying) and back, each half mapping the whole ticking
        m.grid(lambda u, v, a=v0, b=v1: face(u, a + (b - a) * v, 1.0), nu, nv, P_TICKING)
        m.grid(lambda u, v, a=v0, b=v1: face(1 - u, a + (b - a) * v, -1.0), nu, nv, P_TICKING)
    # the four edges: strips from one face to the other, bulged a little outward (the piping)
    edge = (P_TICKING[0], P_TICKING[1], P_TICKING[2], P_TICKING[1] + 6)
    for side in (0.0, 1.0):
        sx = -1 if side == 0.0 else 1

        def fn(sv, v, side=side, sx=sx):
            a = face(side, v, 1.0)
            b = face(side, v, -1.0)
            p = a.lerp(b, sv)
            p.x += sx * 0.012 * math.sin(math.pi * sv)
            return p
        if side == 0.0:
            m.grid(lambda sv, v, f=fn: f(1 - sv, v), 2, 10, edge)
        else:
            m.grid(fn, 2, 10, edge)
    for end in (0.0, 1.0):
        def fe(u, sv, end=end):
            a = face(u, end, 1.0)
            b = face(u, end, -1.0)
            return a.lerp(b, sv)
        if end == 0.0:
            m.grid(fe, 5, 2, edge)
        else:
            m.grid(lambda u, sv, f=fe: f(1 - u, sv), 5, 2, edge)
    ob = m.to_object(name, mat, coll)
    if not down:
        cols = pk.ucx(name, [((0, LEAN / 2, L / 2), (W, T + LEAN, L))], coll)
    else:
        cols = pk.ucx(name, [((0, -0.1, T / 2), (W, L - 0.3, T + 0.02))], coll)
    return ob, cols, []


def chest(mat, coll):
    """
    The parents' tallboy, dragged out of their room for the barricade: walnut-effect veneer on a
    plinth, four drawers (the top one pulled out and crooked, a handle gone from the third: two
    screw holes), the top's edge chipped; front -Y, pivot at the base centre.
    """
    m = pk.PMesh(atlas=N, density=128)
    W, D, Hh = 0.8, 0.45, 1.1
    m.box((0, 0, 0.05), (W - 0.04, D - 0.05, 0.1), P_DARK)
    m.box((0, 0.01, 0.1 + (Hh - 0.13) / 2), (W, D - 0.02, Hh - 0.13), P_CHEST)
    m.box((0, 0.0, Hh - 0.015), (W + 0.03, D + 0.02, 0.03), P_CHEST, rot=pk.rot_z(0.6))
    rows = [0.14, 0.38, 0.62, 0.86]
    for k, z in enumerate(rows):
        out = 0.07 if k == 3 else 0.0
        tilt = pk.rot_z(-2.5) if k == 3 else None
        y = -D / 2 - 0.008 - out
        m.box((0.0, y + (out / 2 if out else 0), z + 0.1), (W - 0.05, 0.016 + out, 0.21), P_CHEST, rot=tilt)
        for hx in (-0.2, 0.2):
            if k == 1 and hx > 0:
                for sx in (-0.03, 0.03):
                    m.box((hx + sx, y - 0.009, z + 0.12), (0.008, 0.004, 0.008), P_DARK, by_size=False)
                continue
            # a brass bow handle: two posts and the grip
            for sx in (-0.035, 0.035):
                m.box((hx + sx, y - 0.016, z + 0.12), (0.008, 0.024, 0.008), P_BRASS, by_size=False)
            m.box((hx, y - 0.03, z + 0.12), (0.085, 0.01, 0.012), P_BRASS, by_size=False)
    ob = m.to_object('SM_Flat_Chest', mat, coll)
    cols = pk.ucx('SM_Flat_Chest', [((0, 0, Hh / 2), (W + 0.03, D + 0.02, Hh))], coll)
    return ob, cols, []


def toys(mat, coll):
    """A scatter on the floor: blocks, a toppled tower, a doll face down, a picture book open."""
    m = pk.PMesh(atlas=N, density=200)
    rng = np.random.default_rng(9)
    for k in range(9):
        x, y = (rng.random() - 0.5) * 0.7, (rng.random() - 0.5) * 0.5
        s = 0.05
        m.box((x, y, s / 2), (s, s, s), P_TOYS, rot=pk.rot_z(rng.random() * 90), by_size=True)
    for k in range(3):
        m.box((0.3, 0.2, 0.025 + 0.05 * k), (0.05, 0.05, 0.05), P_TOYS, rot=pk.rot_z(k * 17))
    m.box((-0.3, 0.15, 0.03), (0.08, 0.26, 0.05), P_CLOTH)
    m.box((-0.3, 0.32, 0.035), (0.07, 0.08, 0.06), P_BUNNY)
    m.box((0.05, -0.25, 0.008), (0.3, 0.2, 0.012), P_CALENDAR, rot=pk.rot_z(-12))
    ob = m.to_object('SM_Flat_Toys', mat, coll)
    cols = pk.ucx('SM_Flat_Toys', [((0, 0, 0.02), (0.9, 0.7, 0.04))], coll)
    return ob, cols, []


# ---------------------------------------------------------------------------
# the closet (P.1's hold-still, P.2's morning): its own 256 px atlas, T_FlatCloset_D
# ---------------------------------------------------------------------------
# The hold-still looks out through the crack for a long beat: the insides of the two leaves
# fill most of the frame, the coats hang at its top corners, her TV sits on the floor in
# front of her. Everything the eye rests on there is drawn here at two to four times the
# props' density: the leaves' inner faces (scuffs, stickers, a coat hook), the coats with
# their folds, the shoes, the toy box, her crayon on the wall.
C_DOOR_IN_L = (0, 128, 64, 256)       # the left leaf's inner face (u across 0.6 m, v up 2.03 m)
C_DOOR_IN_R = (64, 128, 128, 256)     # the right leaf's inner face
C_DOOR_OUT = (128, 128, 192, 256)     # both leaves' bedroom face
C_EDGE = (192, 128, 200, 256)         # the leaves' edges: the paint worn through to the wood
C_BRASS = (200, 240, 216, 256)
C_BOX_IN = (216, 240, 256, 256)       # inside a cardboard box: brown going black
C_TOYBOX = (200, 192, 256, 240)       # the toy box: TOYS in marker, a sticker, tape
C_SHOE_A = (200, 176, 228, 192)       # navy school shoes, scuffed white at the toes
C_SHOE_B = (228, 176, 256, 192)       # red patent party shoes
C_SHOE_C = (200, 160, 228, 176)       # a trainer gone grey
C_WELLY = (228, 160, 256, 176)        # a green welly, mud dried on
C_SOLE = (200, 144, 256, 160)         # rubber soles
C_SLIPPER = (200, 128, 228, 144)      # a towelling slipper
C_DARKC = (228, 128, 256, 144)
C_COAT_RED = (0, 64, 32, 128)         # a duffel coat (u wraps round, v hem -> neck)
C_CARDI = (32, 64, 64, 128)           # the school cardigan
C_RAIN = (64, 64, 96, 128)            # the mustard raincoat
C_PINAFORE = (96, 64, 128, 128)       # a grey check pinafore
C_DRESS = (128, 64, 160, 128)         # a party dress, faded blue sprigs
C_HOODIE = (160, 64, 192, 128)        # a green hoodie, its print cracked
C_GOWN = (192, 64, 224, 128)          # the dressing gown on the door hook
C_LINING = (224, 64, 256, 96)
C_HANGER = (224, 96, 240, 112)
C_RAILM = (240, 96, 256, 112)
C_BLANKET = (224, 112, 256, 128)      # a folded blanket on the shelf
C_BLOCKS = (0, 32, 32, 64)            # letter blocks, 16 px a face
C_TEDDY = (32, 32, 64, 64)            # a worn teddy's fur, one eye
C_DOLL = (0, 0, 32, 32)               # a doll: face, hair, a pink dress
C_TOYCAR = (32, 0, 64, 32)            # a red tin car
C_DRAWING = (64, 0, 128, 64)          # her crayon on the closet wall (0.36 m square)
C_TALLY = (128, 32, 192, 64)          # pencil tallies by the door: the drills she sat through
C_SHELFBOX = (128, 0, 192, 32)        # a shoe box with its label, a carton
C_GAME = (192, 0, 256, 64)            # the board game box's lid, sun-faded


def paint_closet(path):
    p = pk.Paint(N, seed=57, base=(0.5, 0.5, 0.5))
    rng = p.rng

    def put(r, x, y, col, k=1.0):
        R = p.reg(r)
        h, w = R.shape[:2]
        if 0 <= x < w and 0 <= y < h:
            R[y, x] = R[y, x] * (1 - k) + p.hex(col) * k

    def blk(r, x0, y0, x1, y1, col, k=1.0):
        R = p.reg(r)
        R[max(0, y0):y1, max(0, x0):x1] = R[max(0, y0):y1, max(0, x0):x1] * (1 - k) + p.hex(col) * k

    def stroke(r, pts, col, w=1, k=1.0):
        for (a, b) in zip(pts[:-1], pts[1:]):
            n = int(max(abs(b[0] - a[0]), abs(b[1] - a[1]))) + 1
            for i in range(n):
                t = i / max(1, n - 1)
                x = int(round(a[0] + (b[0] - a[0]) * t))
                y = int(round(a[1] + (b[1] - a[1]) * t))
                blk(r, x, y, x + w, y + w, col, k)

    # ---- the leaves: cream gloss over pine, the brush going up the stiles; the moulded
    # panels' bevels; dirt where hands and feet go
    def leaf(r, base, knob_u, inner):
        p.fill(r, base)
        R = p.reg(r)
        for x in range(64):
            R[:, x] *= 0.97 + 0.05 * math.sin(x * 1.9 + 0.7 * math.sin(x * 0.37)) ** 2
        p.mottle(r, 10, 0.06, steps=4)
        # the pine under the gloss shows through as grain running up the leaf (ART r6 #7: the
        # hold looks at these faces for half a minute; they must read as wood, not a dark plane)
        p.grain(r, 0.07 if inner else 0.045, run=1)
        for (u0, u1) in ((8, 28), (36, 56)):
            for (v0, v1) in ((13, 57), (68, 115)):
                # the moulding round each panel: a dark bevel under and beside it, a catch light
                # over and on the other side, two texels wide so it survives the 320x240 pass
                blk(r, u0 - 1, v0 - 1, u1 + 1, v0 + 1, '#3e3a30', 0.8)
                blk(r, u1 - 1, v0, u1 + 1, v1, '#4a4538', 0.7)
                blk(r, u0 - 1, v1 - 1, u1 + 1, v1 + 1, '#e8e0c4', 0.5)
                blk(r, u0 - 1, v0, u0 + 1, v1, '#dcd4b8', 0.4)
                blk(r, u0 + 1, v0 + 1, u1 - 1, v1 - 1, '#000000', 0.06)  # the panel's field sits back a shade
        # hands round the knob: a grey bloom, finger smears
        m = p.stain_mask(64, 128, knob_u, 63, 7, 12, rough=0.5)
        R[m] *= 0.86
        for k in range(5):
            x = knob_u + int(rng.integers(-6, 7))
            y = 60 + int(rng.integers(-8, 9))
            stroke(r, [(x, y), (x + 1, y - 3)], '#6a6250', 1, 0.4)
        # the bottom: kicked, a black scuff band, the paint chipped to the wood here and there
        for k in range(18 if inner else 7):
            x = int(rng.integers(2, 62))
            y = int(rng.integers(1, 14 if inner else 9))
            stroke(r, [(x, y), (x + int(rng.integers(2, 6)), y + int(rng.integers(-1, 2)))], '#1e1c1a', 1, 0.75)
        blk(r, 0, 0, 64, 2, '#4a4436', 0.6)
        for k in range(5):
            x = int(rng.integers(1, 62))
            y = int(rng.integers(2, 120))
            blk(r, x, y, x + int(rng.integers(1, 3)), y + 1, '#7a5a3a', 0.85)
        # the free (latch) edge: fingers and years have worn the gloss through to the pine in a
        # ragged band, chipped; inside the closet it is what the crack's light catches
        fe = (0, 6) if knob_u < 32 else (58, 64)
        for y in range(4, 126, 2):
            if rng.random() < (0.7 if inner else 0.35):
                x0 = fe[0] + int(rng.integers(0, 3)) if fe[0] == 0 else fe[1] - int(rng.integers(1, 5))
                blk(r, x0, y, x0 + int(rng.integers(1, 3)), y + int(rng.integers(1, 3)), '#86643e', 0.75)
        for k in range(14 if inner else 4):
            x = int(rng.integers(fe[0], fe[1]))
            y = int(rng.integers(20, 110))
            blk(r, x, y, x + 1, y + 1, '#5a4028', 0.8)
    leaf(C_DOOR_OUT, '#b4aa8c', 56, False)
    leaf(C_DOOR_IN_L, '#a39a80', 7, True)
    leaf(C_DOOR_IN_R, '#a39a80', 56, True)
    # inside the left leaf, at a sitting nine-year-old's height (0.4-1.0 m): stickers she was not
    # allowed to put anywhere else: gold stars gone ochre, the pale scar of one peeled off, a
    # rainbow; a pencil heart, an L
    # (texels here are 0.94 cm across and 1.6 cm up the leaf: the marks are drawn squat so
    # they land square)
    L = C_DOOR_IN_L
    for (x, y) in ((40, 44), (46, 48), (35, 51)):
        for d in range(-2, 3):
            put(L, x + d, y, '#c8a030')
        for d in (-1, 1):
            put(L, x, y + d, '#c8a030')
    # (the half-peeled cat's face that was here read, a hand's width from her eye at the crack,
    # as a big orange cartoon over the whole climax: Phase 8 P.1 rebuild. Only the pale ghost of
    # its backing paper is left, a torn-off corner of tape)
    blk(L, 18, 41, 22, 44, '#b4ac94', 0.5)
    put(L, 21, 42, '#8a8270')
    for k, col in enumerate(('#a04a3a', '#b08a3a', '#5a7a4a', '#4a5a7a')):
        stroke(L, [(38, 22 + k), (42, 25 + k), (48, 26 + k), (54, 25 + k), (58, 22 + k)], col, 1)
    stroke(L, [(29, 30), (26, 32), (27, 34), (30, 33), (32, 34), (34, 32), (29, 29)], '#4a4a52', 1, 0.7)
    stroke(L, [(10, 30), (10, 27), (13, 27)], '#4a4a52', 1, 0.6)
    # inside the right leaf: a green dinosaur, a school rosette, tape where a picture was
    Rr = C_DOOR_IN_R
    stroke(Rr, [(22, 40), (26, 41), (32, 41), (36, 40), (38, 42), (40, 44), (38, 43), (34, 42), (34, 44), (32, 42), (26, 42), (24, 44), (22, 42), (22, 40)], '#4a7a3a', 1)
    put(Rr, 37, 43, '#1a1414')
    blk(Rr, 12, 30, 18, 34, '#b8902a')
    blk(Rr, 13, 27, 15, 30, '#8a2a24')
    blk(Rr, 15, 27, 17, 30, '#2a3a6a')
    blk(Rr, 42, 58, 48, 61, '#d8d0a8', 0.6)
    blk(Rr, 52, 66, 58, 69, '#d8d0a8', 0.6)
    p.fill(C_EDGE, '#8a6a44')
    p.grain(C_EDGE, 0.12, run=1)
    R = p.reg(C_EDGE)
    for y in range(0, 128, 2):
        if rng.random() < 0.6:
            R[y:y + int(rng.integers(1, 5)), int(rng.integers(0, 8))] = p.hex('#b4aa8c')
    p.fill(C_BRASS, '#8a7440')
    p.grain(C_BRASS, 0.15)
    p.reg(C_BRASS)[10:14, 4:10] = p.hex('#c4ac68')

    # ---- coats: wool, cotton, nylon. u wraps round (the front is u 0.25), v runs hem -> neck
    def fabric(r, base, amp=0.08):
        p.fill(r, base)
        p.mottle(r, 6, amp, steps=5)
        p.grain(r, 0.07, run=1)
        R = p.reg(r)
        for x in range(32):
            R[:, x] *= 0.93 + 0.12 * math.sin(x * 1.25 + 0.5) ** 2
        R[0:2] *= 0.7
        R[60:64] *= 0.75
    fabric(C_COAT_RED, '#6a2824')
    for y in (26, 34, 42, 50):
        blk(C_COAT_RED, 6, y, 10, y + 2, '#c8b890')
        put(C_COAT_RED, 5, y + 1, '#2a2018')
        put(C_COAT_RED, 10, y + 1, '#2a2018')
    for x0 in (3, 11):
        blk(C_COAT_RED, x0, 14, x0 + 5, 16, '#4a1a18')
    fabric(C_CARDI, '#2a3046')
    p.stripes(C_CARDI, 2, 1, '#222838', 0.5, axis=1)
    for y in range(18, 60, 7):
        put(C_CARDI, 8, y, '#8a8a7a')
    blk(C_CARDI, 11, 50, 14, 54, '#a08a3a')
    blk(C_CARDI, 0, 0, 32, 4, '#232a3c')
    fabric(C_RAIN, '#94803e', amp=0.05)
    for x in (3, 19):
        stroke(C_RAIN, [(x, 4), (x + 1, 60)], '#b8a460', 1, 0.45)
    for y in range(16, 58, 9):
        blk(C_RAIN, 7, y, 9, y + 2, '#3a3428')
    blk(C_RAIN, 0, 56, 32, 64, '#7a6a34')
    p.fill(C_PINAFORE, '#5a5a5c')
    p.stripes(C_PINAFORE, 8, 1, '#3a3a40', 0.8)
    p.stripes(C_PINAFORE, 8, 1, '#3a3a40', 0.8, axis=1)
    p.stripes(C_PINAFORE, 8, 1, '#7a3a34', 0.5, offset=4)
    p.mottle(C_PINAFORE, 6, 0.06)
    blk(C_PINAFORE, 0, 0, 32, 2, '#3a3a3c')
    fabric(C_DRESS, '#6a7c94', amp=0.05)
    for _ in range(26):
        x, y = int(rng.integers(0, 31)), int(rng.integers(4, 56))
        put(C_DRESS, x, y, '#c8b8b0')
        put(C_DRESS, x + 1, y, '#a87878')
    blk(C_DRESS, 0, 56, 32, 64, '#c8c4b4')
    blk(C_DRESS, 0, 30, 32, 32, '#4a5a74')
    fabric(C_HOODIE, '#4a583a')
    blk(C_HOODIE, 3, 18, 13, 26, '#3e4a30')
    for a in range(0, 360, 45):
        ca, sa = math.cos(math.radians(a)), math.sin(math.radians(a))
        stroke(C_HOODIE, [(8 + 3 * ca, 44 + 3 * sa), (8 + 5 * ca, 44 + 5 * sa)], '#a8984a', 1, 0.8)
    blk(C_HOODIE, 7, 43, 10, 46, '#b0a050')
    blk(C_HOODIE, 0, 0, 32, 3, '#3c4830')
    fabric(C_GOWN, '#6e6a62', amp=0.1)                                  # towelling gone grey, a faded stripe
    p.stripes(C_GOWN, 10, 2, '#7e6a5a', 0.6, axis=1)
    blk(C_GOWN, 0, 30, 32, 33, '#4e4a44')
    p.fill(C_LINING, '#3a3230')
    p.grain(C_LINING, 0.15)
    p.fill(C_HANGER, '#7a7a74')
    p.grain(C_HANGER, 0.2)
    p.fill(C_RAILM, '#8a8a84')
    p.grain(C_RAILM, 0.1)
    p.fill(C_BLANKET, '#7a5a4a')
    p.stripes(C_BLANKET, 6, 1, '#a08a5a', 0.7, axis=1)
    p.grain(C_BLANKET, 0.12)

    # ---- shoes
    for r, base, toe in ((C_SHOE_A, '#232a3a', '#8a8a84'), (C_SHOE_B, '#7a1e1a', None), (C_SHOE_C, '#9a9890', '#6a6a64'),
                         (C_WELLY, '#3a4a30', None), (C_SLIPPER, '#9a7a80', None)):
        p.fill(r, base)
        p.mottle(r, 4, 0.08)
        p.grain(r, 0.1)
        if toe:
            blk(r, 22, 0, 28, 16, toe, 0.7)
    blk(C_SHOE_B, 4, 8, 24, 10, '#c8a0a0', 0.5)
    blk(C_SHOE_C, 8, 6, 20, 9, '#5a6a8a')
    blk(C_WELLY, 0, 0, 28, 5, '#5a4a34')
    p.fill(C_SOLE, '#2a2826')
    p.grain(C_SOLE, 0.1)
    p.fill(C_DARKC, '#141312')

    # ---- the toy box and what is in it
    p.fill(C_TOYBOX, '#8a7250')
    p.grain(C_TOYBOX, 0.08)
    p.mottle(C_TOYBOX, 8, 0.08)
    blk(C_TOYBOX, 0, 20, 56, 26, '#a89a74', 0.8)
    T3 = {'T': ['111', '010', '010', '010', '010'], 'O': ['111', '101', '101', '101', '111'],
          'Y': ['101', '101', '010', '010', '010'], 'S': ['111', '100', '111', '001', '111']}
    x = 6
    for ch in 'TOYS':
        for j, row in enumerate(T3[ch]):
            for i, b in enumerate(row):
                if b == '1':
                    blk(C_TOYBOX, x + i * 3, 40 - j * 3, x + i * 3 + 3, 43 - j * 3, '#1a1816', 0.9)
        x += 12
    blk(C_TOYBOX, 40, 4, 48, 12, '#c8a030')
    p.fill(C_BOX_IN, '#2a2018')
    p.grain(C_BOX_IN, 0.1)
    for (x0, y0, col) in ((0, 0, '#8a3a2c'), (16, 0, '#3a4a6a'), (0, 16, '#a08a48'), (16, 16, '#46603e')):
        blk(C_BLOCKS, x0, y0, x0 + 16, y0 + 16, col)
        blk(C_BLOCKS, x0 + 1, y0 + 1, x0 + 15, y0 + 15, '#c8bc9c')
        blk(C_BLOCKS, x0 + 2, y0 + 2, x0 + 14, y0 + 14, col)
    for (x0, y0) in ((5, 4), (21, 4), (5, 20), (21, 20)):
        blk(C_BLOCKS, x0, y0, x0 + 6, y0 + 8, '#d8ccac')
    p.grain(C_BLOCKS, 0.06)
    p.fill(C_TEDDY, '#8a6a46')
    p.grain(C_TEDDY, 0.25)
    p.mottle(C_TEDDY, 4, 0.15)
    blk(C_TEDDY, 10, 18, 13, 21, '#141010')
    blk(C_TEDDY, 20, 18, 22, 19, '#5a4430')
    blk(C_TEDDY, 14, 10, 18, 13, '#2a1a12')
    p.fill(C_DOLL, '#a86a7a')
    blk(C_DOLL, 0, 16, 32, 32, '#c8a088')
    blk(C_DOLL, 0, 26, 32, 32, '#6a4a2a')
    blk(C_DOLL, 9, 20, 11, 22, '#2a3a5a')
    blk(C_DOLL, 19, 20, 21, 22, '#2a3a5a')
    blk(C_DOLL, 13, 17, 17, 18, '#a04a4a')
    p.fill(C_TOYCAR, '#8a2a20')
    blk(C_TOYCAR, 4, 18, 28, 26, '#6a8a9a')
    blk(C_TOYCAR, 3, 0, 11, 8, '#1a1816')
    blk(C_TOYCAR, 21, 0, 29, 8, '#1a1816')
    p.grain(C_TOYCAR, 0.08)

    # ---- her crayon on the wall, low, where only a sitting child draws: the closet itself, a
    # girl in it holding a box with the snow lines coming out of it, MUM and DAD outside its
    # door holding hands, a sun she gave a frown, a heart
    D = C_DRAWING
    p.fill(D, '#8c8470')
    p.mottle(D, 8, 0.06, steps=3)
    p.grain(D, 0.04)
    stroke(D, [(6, 6), (6, 50), (34, 50), (34, 6)], '#6a4a3a', 1, 0.9)
    stroke(D, [(20, 6), (20, 50)], '#6a4a3a', 1, 0.7)
    stroke(D, [(15, 14), (15, 24)], '#3a4a7a', 1, 0.9)
    blk(D, 13, 24, 18, 29, '#a07a5a', 0.9)
    stroke(D, [(12, 13), (15, 16), (18, 13)], '#3a4a7a', 1, 0.9)
    blk(D, 11, 15, 19, 20, '#2a2a2a', 0.9)
    for y in (16, 18):
        stroke(D, [(12, y), (18, y)], '#9aaab4', 1, 0.9)
    for a in (-30, 0, 30):
        ca, sa = math.cos(math.radians(a)), math.sin(math.radians(a))
        stroke(D, [(19 + 2 * ca, 17 + 2 * sa), (19 + 7 * ca, 17 + 7 * sa)], '#9aaab4', 1, 0.8)
    for x, h in ((42, 26), (52, 24)):
        stroke(D, [(x, 8), (x, h)], '#7a2a2a', 1, 0.9)
        blk(D, x - 2, h, x + 3, h + 5, '#a07a5a', 0.9)
        stroke(D, [(x - 3, 4), (x, 8), (x + 3, 4)], '#7a2a2a', 1, 0.9)
    stroke(D, [(42, 18), (52, 18)], '#7a2a2a', 1, 0.8)
    blk(D, 50, 50, 58, 58, '#b89a3a', 0.85)
    stroke(D, [(52, 52), (54, 53), (56, 52)], '#5a3a1a', 1, 0.9)
    stroke(D, [(44, 40), (41, 43), (42, 46), (44, 45), (46, 46), (47, 43), (44, 40)], '#a03a3a', 1, 0.9)
    # pencil tallies by the door: five-bar gates, the drills; the newest a little apart
    Tl = C_TALLY
    p.fill(Tl, '#8c8470')
    p.mottle(Tl, 8, 0.06, steps=3)
    p.grain(Tl, 0.04)
    for g in range(4):
        x0 = 4 + g * 14
        for i in range(4):
            stroke(Tl, [(x0 + i * 2, 2 + (i % 2)), (x0 + i * 2, 12 + (i % 2))], '#3c3a40', 1, 0.75)
        stroke(Tl, [(x0 - 1, 3), (x0 + 8, 11)], '#3c3a40', 1, 0.75)
    for i in range(3):
        stroke(Tl, [(8 + i * 2, 18), (8 + i * 2, 27)], '#3c3a40', 1, 0.8)
    # the shelf: a shoe box with its label, a carton
    p.fill(C_SHELFBOX, '#6a5040')
    blk(C_SHELFBOX, 4, 8, 28, 22, '#c8c0a8')
    for y in (11, 14, 17):
        blk(C_SHELFBOX, 7, y, 24, y + 1, '#4a4a4a', 0.7)
    blk(C_SHELFBOX, 32, 0, 64, 32, '#8a7454')
    blk(C_SHELFBOX, 32, 14, 64, 18, '#a89a74', 0.8)
    p.grain(C_SHELFBOX, 0.08)
    p.fill(C_GAME, '#7a3a2c')
    blk(C_GAME, 4, 40, 60, 56, '#b89a3a')
    for k in range(5):
        stroke(C_GAME, [(10 + k * 9, 6), (14 + k * 9, 30)], '#3a5a3a', 2, 0.7)
    stroke(C_GAME, [(8, 30), (20, 20), (30, 28), (44, 14)], '#5a7a3a', 2, 0.8)
    p.mottle(C_GAME, 10, 0.12)
    p.grain(C_GAME, 0.06)
    p.posterize(40)
    return p.save(path, 'T_FlatCloset_D')


def closet_door(mat, coll, name, inner_sign, inner_region, hook=False):
    """
    A closet leaf, 0.6 x 2.03 m, 4 cm thick, pivot at the base centre, hinge on -X (SOCKET_Hinge),
    knob at +X. Both faces are mapped flat across the leaf (u across, v up) so the panels, their
    bevels and the stickers line up with the moulding; `inner_sign` is the face inside the closet
    (+1: Blender +Y, the left leaf; -1: -Y, the right leaf, which is hung turned round).
    `hook`: a coat hook on the inner face with her dressing gown on it.
    """
    m = pk.PMesh(atlas=N, density=128)
    w, h, t = 0.6, 2.03, 0.04

    def face_uv(x, z, sgn):
        u = (x + w / 2) / w if sgn < 0 else (w / 2 - x) / w
        return (u, z / h)

    def flat_quad(x0, x1, z0, z1, y, sgn, reg):
        # tessellated (~10 x 12 cm cells): the faces are Gouraud-lit by a light a hand's breadth
        # away (P.1's hold: her set in her lap), and one quad per face would interpolate its four
        # corners into a flat wash; the grid lets the light fall off across the leaf (ART r6 #7)
        nx = max(1, round(abs(x1 - x0) / 0.1))
        nz = max(1, round(abs(z1 - z0) / 0.12))
        for i in range(nx):
            for j in range(nz):
                a0, a1 = x0 + (x1 - x0) * i / nx, x0 + (x1 - x0) * (i + 1) / nx
                b0, b1 = z0 + (z1 - z0) * j / nz, z0 + (z1 - z0) * (j + 1) / nz
                pts = [Vector((a0, y, b0)), Vector((a1, y, b0)), Vector((a1, y, b1)), Vector((a0, y, b1))]
                uvs = [face_uv(q.x, q.z, sgn) for q in pts]
                if (pts[1] - pts[0]).cross(pts[3] - pts[0]).y * sgn < 0:
                    pts, uvs = pts[::-1], uvs[::-1]
                m.quad(pts, reg, uvs)

    for sgn in (-1, 1):
        reg = inner_region if sgn == inner_sign else C_DOOR_OUT
        flat_quad(-w / 2, w / 2, 0, h, sgn * t / 2, sgn, reg)
        # the moulded panels, 4 mm proud: their faces mapped with the leaf, their sides its paint
        for (pz, ph) in ((0.55, 0.7), (1.45, 0.75)):
            for px in (-w * 0.22, w * 0.22):
                x0, x1, z0, z1 = px - w * 0.16, px + w * 0.16, pz - ph / 2, pz + ph / 2
                yb, yf = sgn * t / 2, sgn * (t / 2 + 0.004)
                flat_quad(x0, x1, z0, z1, yf, sgn, reg)
                cen = Vector((px, (yb + yf) / 2, pz))
                for (a, b) in (((x0, z0), (x1, z0)), ((x1, z0), (x1, z1)), ((x1, z1), (x0, z1)), ((x0, z1), (x0, z0))):
                    q = [Vector((a[0], yb, a[1])), Vector((b[0], yb, b[1])), Vector((b[0], yf, b[1])), Vector((a[0], yf, a[1]))]
                    uvs = [face_uv(v.x, v.z, sgn) for v in q]
                    if (q[1] - q[0]).cross(q[3] - q[0]).dot((q[0] + q[2]) / 2 - cen) < 0:
                        q, uvs = q[::-1], uvs[::-1]
                    m.quad(q, reg, uvs)
        kx = w / 2 - 0.07
        m.box((kx, sgn * (t / 2 + 0.012), 1.0), (0.05, 0.024, 0.05), C_BRASS, by_size=False)
        m.box((kx, sgn * (t / 2 + 0.004), 1.0), (0.04, 0.008, 0.16), C_BRASS, by_size=False)
    m.box((0, 0, h / 2), (w, t, h), C_EDGE, skip=('+y', '-y'), by_size=False)
    for z in (0.25, 1.78):
        m.cyl((-w / 2 - 0.004, 0, z - 0.05), (-w / 2 - 0.004, 0, z + 0.05), 0.008, 5, C_BRASS)
    if hook:
        s = inner_sign
        hy = s * (t / 2 + 0.002)
        m.box((0.0, hy + s * 0.004, 1.52), (0.035, 0.008, 0.07), C_BRASS, by_size=False)
        m.tube([(0.0, hy + s * 0.006, 1.53), (0.0, hy + s * 0.045, 1.52), (0.0, hy + s * 0.052, 1.56)], 0.005, 4, C_BRASS, caps=False)
        # the dressing gown by its loop, hanging flat against the leaf
        pk.garment(m, (0.0, hy + s * 0.045, 1.56), 0.7, 0.3, 0.05, C_GOWN, seed=11, yaw=90.0, flare=0.1, folds=0.6,
                   lining=C_GOWN, hanger=None, sleeve_len=0.55)
    ob = m.to_object(name, mat, coll)
    socket('SOCKET_Hinge', (-w / 2, 0, 0), ob, coll)
    cols = pk.ucx(name, [((0, 0, h / 2), (w, t, h))], coll)
    return ob, cols, []


# her own rail across the closet's mouth (closet_inside's frame: Y back from the closet's centre,
# the leaves at -0.375; Z up): 0.225 m in front of the centre (game z -7.75), 0.72 m long, the
# handle LOW_RAIL_Z up; her clothes hang face-on from it to a hem at about LOW_RAIL_HEM, across a
# standing nine-year-old's eye (1.18 m), so the way in is plainly the dark gap under them
# (the old handle at 0.98 m sat under the frame where she stopped against it)
LOW_RAIL_Y = -0.225
LOW_RAIL_Z = 1.47
LOW_RAIL_X = 0.36
LOW_RAIL_HEM = 1.0


def closet_inside(mat, coll):
    """
    What a kid's closet holds (pivot at the closet floor's centre, 1.24 x 0.75 m; the leaves at
    local -Y, the back wall at +Y 0.375): the rail of her coats and dresses, shoved to both ends
    and bunched, the hangers twisted (she pushed them aside to make room to sit: P.1, P.2 put her
    head at x 0, 0.6-0.8 m up, so nothing hangs within 0.3 m of the middle; the close-ups look
    straight at her through that gap); a pile of shoes in the back-left corner, a welly on its
    side; the toy box at the right, flaps open, a teddy's head and a doll's legs over the rim;
    on the shelf a shoe box, a board game and a folded blanket; her crayon on the left wall and
    pencil tallies by the right jamb. The colliders keep the middle 0.6 m clear (radius 0.3).
    Across the front, just inside the leaves, her own rail: a broom handle her dad hung on two
    cords from the coat rail at her reach (LOW_RAIL_Z), her school things on it face-on (the
    cardigan, the green hoodie, a gingham school dress) with their hems at about LOW_RAIL_HEM,
    her school scarf over one end. A standing nine-year-old (eye 1.18 m, head ~1.33 m) walks
    into a curtain of her own clothes at eye height; crouched (head ~0.93 m) she ducks under
    the hems: P.1's hiding needs the crouch, and the gap below is plainly the way
    in. Its collider is the band of clothes (hem to handle), so she stops
    against what she sees. Her crayon is on the back wall, low, where she sits.
    """
    m = pk.PMesh(atlas=N, density=128)
    rail = 1.62
    m.cyl((-0.6, 0.0, rail), (0.6, 0.0, rail), 0.012, 6, C_RAILM)
    for x in (-0.6, 0.6):
        m.box((x - 0.012 * (1 if x < 0 else -1), 0.0, rail), (0.024, 0.05, 0.05), C_BRASS, by_size=False)
    # coats and dresses: (x, region, length, width, thick, sleeves, flare, folds, yaw)
    hang = [(-0.56, C_COAT_RED, 0.72, 0.38, 0.11, True, 0.14, 0.45, -14), (-0.47, C_RAIN, 0.7, 0.37, 0.09, True, 0.2, 0.55, -8),
            (-0.39, C_CARDI, 0.5, 0.34, 0.06, True, 0.05, 0.4, -18),
            (0.37, C_HOODIE, 0.55, 0.36, 0.08, True, 0.08, 0.5, 12), (0.45, C_PINAFORE, 0.62, 0.32, 0.06, False, 0.32, 0.7, 6),
            (0.54, C_DRESS, 0.76, 0.34, 0.07, False, 0.45, 0.8, 16)]
    for k, (x, reg, L, W, T, slv, fl, fo, yaw) in enumerate(hang):
        pk.garment(m, (x, 0.0, rail), L, W, T, reg, seed=k + 3, yaw=yaw, sleeves=slv, flare=fl, folds=fo,
                   lining=C_LINING, hanger=C_HANGER, sleeve_len=0.55 if reg != C_CARDI else 0.7,
                   lean=((-0.03 if x < 0 else 0.03), 0.02 * ((k % 3) - 1)))
    # the shelf's load
    m.box((-0.42, 0.2, 1.735 + 0.065), (0.32, 0.2, 0.13), C_SHELFBOX, by_size=False, rot=pk.rot_z(4))
    m.box((-0.42, 0.2, 1.735 + 0.135), (0.33, 0.21, 0.01), C_SHELFBOX, by_size=False, rot=pk.rot_z(4))
    m.box((0.28, 0.18, 1.735 + 0.025), (0.42, 0.3, 0.05), C_GAME, by_size=True, rot=pk.rot_z(-7))
    for k in range(3):
        m.box((0.3, 0.2, 1.735 + 0.065 + 0.03 * k), (0.36 - 0.02 * k, 0.28, 0.03), C_BLANKET, by_size=True, rot=pk.rot_z(-3 + 5 * k), seed=k)
    # the shoe pile, back left
    pk.shoe(m, (-0.47, 0.25, 0.0), 80, 0.19, 0.07, 0.065, C_SHOE_A, C_SOLE)
    pk.shoe(m, (-0.38, 0.27, 0.035), 104, 0.19, 0.07, 0.065, C_SHOE_A, C_SOLE, roll=-75)
    pk.shoe(m, (-0.5, 0.12, 0.05), 30, 0.18, 0.068, 0.055, C_SHOE_B, C_SOLE, roll=12, pitch=-14)
    pk.shoe(m, (-0.43, 0.08, 0.0), -20, 0.18, 0.068, 0.055, C_SHOE_B, C_SOLE)
    pk.shoe(m, (-0.53, 0.3, 0.03), 140, 0.2, 0.075, 0.07, C_SHOE_C, C_SOLE, roll=25)
    pk.shoe(m, (-0.36, 0.15, 0.04), 0, 0.2, 0.08, 0.075, C_WELLY, C_SOLE, roll=90, boot=0.16)
    pk.shoe(m, (-0.5, 0.18, 0.1), 66, 0.18, 0.08, 0.05, C_SLIPPER, C_SOLE, roll=-8, pitch=10)
    # the toy box, right, flaps open, its load over the rim
    bx, by, bw, bd, bh = 0.44, 0.18, 0.24, 0.3, 0.24
    for (c, sz) in (((bx, by - bd / 2, bh / 2), (bw, 0.008, bh)), ((bx, by + bd / 2, bh / 2), (bw, 0.008, bh)),
                    ((bx - bw / 2, by, bh / 2), (0.008, bd, bh)), ((bx + bw / 2, by, bh / 2), (0.008, bd, bh))):
        m.box(c, sz, C_TOYBOX, by_size=True, seed=int(c[0] * 100 + c[1] * 10))
    m.quad([Vector((bx - bw / 2 + 0.005, by - bd / 2 + 0.005, 0.18)), Vector((bx + bw / 2 - 0.005, by - bd / 2 + 0.005, 0.18)),
            Vector((bx + bw / 2 - 0.005, by + bd / 2 - 0.005, 0.18)), Vector((bx - bw / 2 + 0.005, by + bd / 2 - 0.005, 0.18))], C_BOX_IN)
    m.box((bx - bw / 2 - 0.045, by, bh - 0.03), (0.1, bd * 0.96, 0.006), C_TOYBOX, rot=pk.rot_xyz(0, 50, 0), by_size=True)
    m.box((bx, by - bd / 2 - 0.05, bh - 0.03), (bw * 0.96, 0.11, 0.006), C_TOYBOX, rot=pk.rot_xyz(-55, 0, 0), by_size=True)
    m.box((bx - 0.04, by + 0.03, 0.25), (0.11, 0.09, 0.1), C_TEDDY, rot=pk.rot_xyz(-20, 10, 15), by_size=False)
    for ex in (-0.04, 0.03):
        m.box((bx - 0.04 + ex, by + 0.05, 0.31), (0.035, 0.02, 0.035), C_TEDDY, rot=pk.rot_xyz(-20, 0, 15), by_size=False)
    for k, (dx, dy) in enumerate(((0.05, -0.04), (0.07, 0.06), (-0.03, -0.07))):
        m.box((bx + dx, by + dy, 0.21 + 0.025 * k), (0.05, 0.05, 0.05), C_BLOCKS, rot=pk.rot_xyz(10 * k, 20 * k, 30 * k), by_size=False)
    for lx in (0.0, 0.025):
        m.cyl((bx + 0.05 + lx, by - 0.09, 0.2), (bx + 0.06 + lx, by - 0.17, 0.32), 0.012, 5, C_DOLL)
    m.box((0.2, 0.0, 0.025), (0.12, 0.06, 0.05), C_TOYCAR, rot=pk.rot_z(-35), by_size=False)
    # her rail: a broom handle on two cords from the coat rail, her school clothes on it face-on
    ly, lz, lx = LOW_RAIL_Y, LOW_RAIL_Z, LOW_RAIL_X
    m.cyl((-lx, ly, lz), (lx, ly, lz), 0.014, 6, C_EDGE)
    for x in (-lx + 0.04, lx - 0.04):
        m.tube([(x, 0.0, rail - 0.01), (x, ly * 0.5, (rail + lz) * 0.5 + 0.01), (x, ly, lz + 0.016)], 0.005, 4, C_LINING, caps=False)
        m.cyl((x - 0.012, ly, lz), (x + 0.012, ly, lz), 0.02, 6, C_LINING)   # the knot round the handle
    # (x, region, length, width, thick, sleeves, flare, folds, yaw jitter, lean): yaw 90 turns the
    # broad side across X (face-on to the room); hems ~LOW_RAIL_HEM, uneven by a few cm
    front = [(-0.2, C_CARDI, 0.36, 0.34, 0.05, True, 0.06, 0.45, 6, (0.01, -0.01)),
             (0.03, C_HOODIE, 0.34, 0.36, 0.06, True, 0.1, 0.55, -4, (0.0, 0.015)),
             (0.22, C_PINAFORE, 0.33, 0.3, 0.045, False, 0.28, 0.7, 9, (-0.01, -0.005))]
    for k, (x, reg, L, W, T, slv, fl, fo, yj, lean) in enumerate(front):
        pk.garment(m, (x, ly, lz), L, W, T, reg, seed=k + 21, yaw=90 + yj, sleeves=slv, flare=fl, folds=fo,
                   lining=C_LINING, hanger=C_HANGER, sleeve_len=0.62, lean=lean)
    # the scarf: folded over the handle's right end, the front end longer, a fringe
    sx0, sx1 = 0.28, 0.35
    m.quad([Vector((sx0, ly - 0.03, lz - 0.3)), Vector((sx1, ly - 0.034, lz - 0.28)), Vector((sx1, ly - 0.03, lz + 0.012)), Vector((sx0, ly - 0.028, lz + 0.012))], C_RAIN)
    m.quad([Vector((sx1, ly + 0.03, lz - 0.2)), Vector((sx0, ly + 0.028, lz - 0.21)), Vector((sx0, ly + 0.028, lz + 0.012)), Vector((sx1, ly + 0.03, lz + 0.012))], C_RAIN)
    m.quad([Vector((sx0, ly - 0.028, lz + 0.012)), Vector((sx1, ly - 0.03, lz + 0.012)), Vector((sx1, ly + 0.03, lz + 0.012)), Vector((sx0, ly + 0.028, lz + 0.012))], C_RAIN)
    # her crayon on the back wall, low, where she sits (seen under the hems from her room); the
    # pencil tallies on the right, by the leaves
    m.quad([Vector((-0.34, 0.372, 0.16)), Vector((0.06, 0.372, 0.16)), Vector((0.06, 0.372, 0.56)), Vector((-0.34, 0.372, 0.56))], C_DRAWING)
    m.quad([Vector((0.617, -0.36, 0.52)), Vector((0.617, -0.36, 0.61)), Vector((0.617, -0.18, 0.61)), Vector((0.617, -0.18, 0.52))], C_TALLY,
           [(1, 0), (1, 1), (0, 1), (0, 0)])
    ob = m.to_object('SM_Flat_ClosetInside', mat, coll)
    cols = pk.ucx('SM_Flat_ClosetInside', [
        ((-0.45, 0.21, 0.09), (0.26, 0.3, 0.18)),        # the shoe pile
        ((0.44, 0.18, 0.13), (0.26, 0.31, 0.26)),        # the toy box
        ((-0.47, 0.0, 1.25), (0.3, 0.42, 0.74)),         # the coats bunched left
        ((0.46, 0.0, 1.22), (0.28, 0.4, 0.8)),           # and right
        ((0.0, LOW_RAIL_Y, (LOW_RAIL_HEM + LOW_RAIL_Z + 0.03) / 2), (2 * LOW_RAIL_X, 0.1, LOW_RAIL_Z + 0.03 - LOW_RAIL_HEM)),   # her clothes on her rail: duck under the hems
    ], coll)
    return ob, cols, []


# ---------------------------------------------------------------------------

def grime(ob, kind):
    """Shell vertex colour: the AO times grime (dirt along the floor, damp under the windows, smoke over the cooker)."""
    me = ob.data
    ca = me.color_attributes.get('Col')
    if ca is None:
        return
    for poly in me.polygons:
        for li, vi in zip(poly.loop_indices, poly.vertices):
            co = me.vertices[vi].co
            x, z, y = co.x, -co.y, co.z
            k = 1.0
            # low dirt and handprints at kid height near doors
            k *= 0.88 + 0.12 * min(1.0, y / 0.45)
            k *= 0.94 + 0.06 * pk.dhash(round(x * 2), round(y * 2), round(z * 2), kind)
            if kind == 'living':
                if 2.5 < z < 3.05 and y < 0.95:
                    k *= 0.86    # damp under the windows
                if -3.0 < x < -0.75 and -1.05 < z < -0.3 and y > 2.0:
                    k *= 0.8     # smoke over the cooker
            if y > H - 0.05:
                k *= 0.92
            c = ca.data[li].color
            ca.data[li].color = (c[0] * k, c[1] * k * 0.99, c[2] * k * 0.97, 1.0)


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
    shell_img = paint_shell(os.path.join(ROOT, 'art/textures/T_FlatShell_D.png'))
    props_img = paint_props(os.path.join(ROOT, 'art/textures/T_FlatProps_D.png'))
    m_shell = pk.make_material('M_FlatShell', shell_img)
    m_props = pk.make_material('M_FlatProps', props_img)
    closet_img = paint_closet(os.path.join(ROOT, 'art/textures/T_FlatCloset_D.png'))
    m_closet = pk.make_material('M_FlatCloset', closet_img)
    coll = bpy.context.scene.collection
    built = []   # (ob, cols, emits, socks, kind)
    for fn, kind in ((shell_living, 'living'), (shell_hall, 'hall')):
        ob, cols = fn(m_shell, coll)
        built.append((ob, cols, [], [], kind))
    ob, cols, emits = shell_bedroom(m_shell, coll)
    built.append((ob, cols, emits, [], 'bedroom'))
    for fn in (bookcase, sofa, armchair, coffee_table, dining_table, dinner, radio, kitchen, fridge, calendar, wall_phone, photos,
               tv_cabinet, chest_tv, rug, curtains, arch_blanket, coat_hooks, drawings, kid_bed, kid_desk, toys,
               kid_wall, kid_floor, chest, door_splinters):
        ob, cols, emits = fn(m_props, coll)
        built.append((ob, cols, emits, [], 'prop'))
    ob, cols, emits, socks = crt(m_props, coll)
    built.append((ob, cols, emits, socks, 'prop'))
    ob, cols, emits, socks = crt_dead(m_props, coll)
    built.append((ob, cols, emits, socks, 'prop'))
    for nm, dn in (('SM_Flat_Mattress', False), ('SM_Flat_MattressDown', True)):
        ob, cols, emits = mattress(m_props, coll, nm, dn)
        built.append((ob, cols, emits, [], 'prop'))
    ob, cols, emits = dresser(m_props, coll)
    built.append((ob, cols, emits, [c for c in ob.children if c.name.startswith('SOCKET_')], 'prop'))
    for name, w, h, reg, side, chain in (('SM_Flat_Door', 0.8, 2.03, P_PAINT, 1, False), ('SM_Flat_FrontDoor', 0.9, 2.03, P_FRONT, 1, True)):
        ob, cols, emits = door(m_props, coll, name, w, h, reg, side, chain)
        built.append((ob, cols, emits, [c for c in ob.children if c.name.startswith('SOCKET_')], 'prop'))
    # the closet: its own atlas (T_FlatCloset_D: one more draw call where it is seen)
    ob, cols, emits = closet_inside(m_closet, coll)
    built.append((ob, cols, emits, [], 'prop'))
    for name, sgn, reg, hook in (('SM_Flat_ClosetDoor', 1, C_DOOR_IN_L, True), ('SM_Flat_ClosetDoorR', -1, C_DOOR_IN_R, False)):
        ob, cols, emits = closet_door(m_closet, coll, name, sgn, reg, hook)
        built.append((ob, cols, emits, [c for c in ob.children if c.name.startswith('SOCKET_')], 'prop'))

    shells = [b[0] for b in built if b[4] != 'prop']
    for ob, cols, emits, socks, kind in built:
        for c in cols:
            c.hide_render = True
        for e in emits:
            e.hide_render = True
    for ob, cols, emits, socks, kind in built:
        if kind != 'prop':
            others = tuple(s for s in shells if s is not ob)
            pk.bake_ao(ob, occluders=others, planes=(), samples=24, distance=0.35, strength=0.85, lift=0.3)
            grime(ob, kind)
        else:
            pk.bake_ao(ob, planes=((0.0, 1),), samples=24, distance=0.2, strength=0.8, lift=0.32)
        for e in emits:
            pk.white_col(e)
    total = 0
    for ob, cols, emits, socks, kind in built:
        objs = [ob, *cols, *emits, *socks]
        for c in cols:
            c.hide_render = False
        tris = sum(len(p.vertices) - 2 for o in [ob, *emits] for p in o.data.polygons)
        total += tris
        print(f'{ob.name}: {tris} tris, {len(cols)} UCX, {len(emits)} emit, {len(socks)} socket')
        export_glb(os.path.join(ROOT, f'public/assets/models/sets/flat/{ob.name}.glb'), objs)
        pk.export_fbx(os.path.join(ROOT, f'art/export/unreal/sets/flat/{ob.name}.fbx'), objs, ob.name, empties=bool(socks))
    print(f'flat kit: {len(built)} meshes, {total} tris')
    shell_img.filepath = '//../textures/T_FlatShell_D.png'
    props_img.filepath = '//../textures/T_FlatProps_D.png'
    closet_img.filepath = '//../textures/T_FlatCloset_D.png'
    os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art/source/SM_Flat.blend'), relative_remap=True)


if __name__ == '__main__':
    main()
