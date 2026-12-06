"""
Peter's home, the family's clutter: the things a loud house of four leaves where it stands
(scene 1.4 "Sunday Dinner"; the house returns in 2.1).

    <blender python> art/props/build_peter_clutter.py

build_peter_home.py is the house and its furniture (T_PeterHome_D, T_PeterHomeProps_D). This
script dresses it: one more 256 px atlas, T_PeterClutter_D (M_PeterClutter), so the whole
dressing adds one draw call. Static meshes, pivot at the base centre (wall pieces: the bottom
centre of their back, against the wall), front +Z in the game's frame (Blender -Y), UCX_ boxes
hugging what Leah can walk into, AO baked to vertex colour:

  SM_PH_FridgeStickers  the kids' stickers on the fridge, mostly on the lower door at their
                        height: gold stars, a dinosaur, a smiley, a rainbow, a rocket, a heart,
                        GOOD WORK, a cartoon TV; the rare bright colour of the palette. Shares
                        the fridge's pivot (place it with the fridge's pos and rotY)
  SM_PH_Sideboard       the front room's sideboard (south wall, between the window and the door): framed photos stood on a doily (the wedding,
                        the kids on the beach, Peter in his Depot overalls with June on his
                        shoulders, Nan), the fruit bowl, the post, a spider plant
  SM_PH_PhotoWall       five frames over the mantel (the chimney breast), hung a little out of true
  SM_PH_ChairLaundry    the washing brought in and dumped over a dining chair's back: a striped
                        towel, a school jumper, two small T-shirts; the basket on the floor
  SM_PH_PotRail         the kitchen's rail under the wall cupboard: pans, a sieve, a ladle,
                        a whisk, a tea towel
  SM_PH_DishRack        a wire plate rack on the drainer: plates, bowls, mugs upside down
  SM_PH_DoorClutter     by the front door: two school bags slumped against the wall (Milo's
                        covered in badges and stickers), a lunchbox, shoes kicked off big and small
  SM_PH_RugToys         more on the rug: a cardboard box made into a suit (felt-tip static,
                        string straps), a teddy, a ball, picture books, a train
  SM_PH_YardClutter     the yard (room space, placed at the origin): a kid's bike with
                        stabilisers against the wall, pots of geraniums and herbs, a paddling
                        pool leaned on the fence, a scooter, a watering can

Coordinates: TR (three.js x, y, z -> Blender x, -z, y). Placements: src/data/sets.json set
`peter_home`. Writes art/textures/T_PeterClutter_D.png, public/assets/models/props/SM_PH_*.glb,
art/export/unreal/props/SM_PH_*.fbx (read back by charkit.assert_fbx_unreal_prop) and
art/source/SM_PeterClutter.blend.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402
import propkit as pk  # noqa: E402
import build_okoye_shop as shop  # noqa: E402
from build_okoye_shop import TR, text, rect, ucx_game  # noqa: E402

ROOT = shop.ROOT
N = 256

# ---------------------------------------------------------------------------
# atlas (x0, y0, x1, y1; rows bottom-up)
# ---------------------------------------------------------------------------
S_STICK = (0, 192, 128, 256)        # 8 x 4 stickers, 16 x 16 each
S_PHOTOS = (128, 192, 256, 256)     # 4 x 2 photos, 32 x 32 each
S_FR_WOOD = (0, 176, 32, 192)
S_FR_GILT = (32, 176, 64, 192)
S_FR_SILVER = (64, 176, 96, 192)
S_FR_BLACK = (96, 176, 128, 192)
S_VENEER = (0, 128, 64, 176)
S_SBFRONT = (64, 128, 128, 176)     # the sideboard's front: two doors, two drawers
S_DOILY = (128, 160, 160, 192)
S_FRUIT = (160, 160, 192, 192)      # oranges, apples, a banana, the bowl's glaze
S_POST = (192, 160, 224, 192)
S_PLANT = (224, 160, 256, 192)
S_TOWEL = (128, 128, 160, 160)
S_TEE_A = (160, 128, 192, 160)
S_TEE_B = (192, 128, 224, 160)
S_JUMPER = (224, 128, 256, 160)
S_BASKET = (0, 96, 32, 128)
S_BAG_A = (32, 96, 64, 128)         # Milo's: red, badges and stickers
S_BAG_B = (64, 96, 96, 128)         # June's: navy, a reflective strip, a name tag
S_LUNCH = (96, 96, 128, 128)
S_SHOES = (128, 96, 160, 128)       # shoe colours, 8 px each
S_SOLE = (160, 96, 176, 112)
S_DARK = (176, 96, 192, 112)
S_TEDDY = (160, 112, 192, 128)
S_TEDFACE = (192, 96, 224, 128)
S_POOL = (224, 96, 256, 128)
S_BOXSUIT = (0, 64, 32, 96)         # the cardboard suit's front: felt-tip static in a screen
S_CARD = (32, 64, 64, 96)
S_BOOKS = (64, 64, 128, 96)         # four picture book covers, 16 x 32
S_BALL = (128, 64, 160, 96)
S_TRAIN = (160, 64, 192, 96)
S_PANS = (192, 64, 256, 96)         # copper, steel, enamel blue, black iron: 16 px each
S_WOODU = (0, 32, 32, 64)
S_CHROME = (32, 48, 48, 64)
S_PLATES = (48, 32, 112, 64)        # four plate faces 16 x 16 (top row), rims below
S_WIRE = (112, 48, 128, 64)
S_MUGS = (128, 32, 192, 64)         # eight mug glazes, 8 px each
S_TERRA = (192, 32, 224, 64)
S_SOIL = (224, 48, 240, 64)
S_LEAF = (224, 32, 256, 48)
S_BLOOM = (240, 48, 256, 64)
S_BIKE = (0, 0, 32, 32)
S_TYRE = (32, 0, 48, 16)
S_SPOKE = (48, 0, 64, 16)
S_SADDLE = (32, 16, 64, 32)
S_SCOOTER = (64, 0, 96, 32)
S_STRING = (96, 0, 128, 16)
S_TEATOWEL = (96, 16, 128, 32)
S_PLANK = (128, 0, 192, 32)
S_CAN = (192, 0, 224, 32)
S_SPARE = (224, 0, 256, 32)


def paint(path):
    P = pk.Paint(N, seed=41)
    rng = P.rng

    def R(r, x0, y0, x1, y1, col, k=1.0):
        rect(P, r[0] + x0, r[1] + y0, r[0] + x1, r[1] + y1, col, k)

    def disc(cx, cy, rad, col, k=1.0):
        c = P.hex(col)
        for y in range(int(cy - rad - 1), int(cy + rad + 2)):
            for x in range(int(cx - rad - 1), int(cx + rad + 2)):
                if (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= rad * rad and 0 <= x < N and 0 <= y < N:
                    P.img[y, x] = P.img[y, x] * (1 - k) + c * k

    def poly(pts, col):
        c = P.hex(col)
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        for y in range(int(min(ys)), int(max(ys)) + 1):
            for x in range(int(min(xs)), int(max(xs)) + 1):
                px_, py_ = x + 0.5, y + 0.5
                inside = False
                j = len(pts) - 1
                for i in range(len(pts)):
                    xi, yi = pts[i]
                    xj, yj = pts[j]
                    if (yi > py_) != (yj > py_) and px_ < (xj - xi) * (py_ - yi) / (yj - yi + 1e-9) + xi:
                        inside = not inside
                    j = i
                if inside and 0 <= x < N and 0 <= y < N:
                    P.img[y, x] = c

    # --- stickers: each a bold shape with a white die-cut border on a pale ground (the fridge
    # enamel shows round them), big enough to read at 2 m in 320 x 240
    P.fill(S_STICK, '#d8d2c0')

    def cell(i):
        return S_STICK[0] + (i % 8) * 16, S_STICK[1] + (i // 8) * 16

    def star(cx, cy, ro, ri, col):
        pts = []
        for k in range(10):
            a = math.pi / 2 + k * math.pi / 5
            rr = ro if k % 2 == 0 else ri
            pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
        poly(pts, col)

    for i in range(32):
        x0, y0 = cell(i)
        kind = i % 8
        cx, cy = x0 + 8, y0 + 8
        if kind == 0:      # gold star
            star(cx, cy, 8, 3.6, '#f4f0e0')
            star(cx, cy, 6.6, 2.8, '#e8b818')
            star(cx - 1, cy + 1, 3, 1.3, '#fff070')
        elif kind == 1:    # smiley
            disc(cx, cy, 7.5, '#f4f0e0')
            disc(cx, cy, 6.3, '#f0d020')
            R((x0, y0), 5, 9, 7, 11, '#201810')
            R((x0, y0), 9, 9, 11, 11, '#201810')
            for x in range(4, 12):
                yy = 6 - int(round(1.6 * math.sin((x - 4) / 7 * math.pi)))
                R((x0, y0), x, yy, x + 1, yy + 1, '#201810')
        elif kind == 2:    # green dinosaur
            disc(cx, cy, 7.5, '#f4f0e0')
            poly([(x0 + 2, y0 + 4), (x0 + 12, y0 + 4), (x0 + 14, y0 + 7), (x0 + 13, y0 + 12), (x0 + 10, y0 + 13), (x0 + 9, y0 + 10), (x0 + 5, y0 + 9), (x0 + 1, y0 + 6)], '#38a838')
            R((x0, y0), 4, 2, 6, 5, '#38a838')
            R((x0, y0), 9, 2, 11, 5, '#38a838')
            R((x0, y0), 11, 11, 12, 12, '#101010')
            for x in (4, 7, 10):
                R((x0, y0), x, 9, x + 2, 11, '#f0e020')
        elif kind == 3:    # rainbow
            disc(cx, cy - 3, 7.5, '#f4f0e0')
            for rad, col in ((6.5, '#e02828'), (5.3, '#f09018'), (4.2, '#f0e020'), (3.1, '#30a840'), (2.0, '#3060d0')):
                disc(cx, cy - 3, rad, col)
            disc(cx, cy - 3, 1.0, '#f4f0e0')
            R((x0, y0), 0, 0, 16, 5, '#d8d2c0')
            R((x0, y0), 1, 5, 15, 6, '#f4f0e0')
        elif kind == 4:    # rocket
            poly([(x0 + 8, y0 + 15), (x0 + 12, y0 + 10), (x0 + 12, y0 + 4), (x0 + 4, y0 + 4), (x0 + 4, y0 + 10)], '#f4f0e0')
            poly([(x0 + 8, y0 + 14), (x0 + 11, y0 + 10), (x0 + 11, y0 + 5), (x0 + 5, y0 + 5), (x0 + 5, y0 + 10)], '#e03030')
            disc(cx, cy + 2, 1.6, '#80c8f0')
            R((x0, y0), 3, 2, 6, 6, '#3060d0')
            R((x0, y0), 10, 2, 13, 6, '#3060d0')
            R((x0, y0), 6, 1, 10, 4, '#f0a020')
        elif kind == 5:    # heart
            disc(cx - 3, cy + 2, 4.5, '#f4f0e0')
            disc(cx + 3, cy + 2, 4.5, '#f4f0e0')
            poly([(x0 + 1, y0 + 9), (x0 + 15, y0 + 9), (x0 + 8, y0 + 1)], '#f4f0e0')
            disc(cx - 3, cy + 2, 3.4, '#e02868')
            disc(cx + 3, cy + 2, 3.4, '#e02868')
            poly([(x0 + 2.5, y0 + 9), (x0 + 13.5, y0 + 9), (x0 + 8, y0 + 2.5)], '#e02868')
        elif kind == 6:    # GOOD WORK, a teacher's rosette
            disc(cx, cy, 7.5, '#f4f0e0')
            disc(cx, cy, 6.4, '#2860c8')
            disc(cx, cy, 4.6, '#f0c818')
            R((x0, y0), 5, 0, 7, 3, '#2860c8')
            R((x0, y0), 9, 0, 11, 3, '#2860c8')
            R((x0, y0), 6, 7, 10, 9, '#2860c8')
        else:              # a cartoon TV with a face (the kids' suits)
            R((x0, y0), 1, 2, 15, 14, '#f4f0e0')
            R((x0, y0), 2, 3, 14, 13, '#8040c0')
            R((x0, y0), 4, 5, 12, 11, '#c8e0e8')
            R((x0, y0), 6, 8, 7, 9, '#202020')
            R((x0, y0), 9, 8, 10, 9, '#202020')
            R((x0, y0), 6, 6, 10, 7, '#202020')
            R((x0, y0), 5, 13, 6, 15, '#f4f0e0')
            R((x0, y0), 10, 13, 11, 15, '#f4f0e0')
        if i >= 16:        # the second set: worn, half picked off, faded
            P.reg((x0, y0, x0 + 16, y0 + 16))[:] = P.reg((x0, y0, x0 + 16, y0 + 16)) * 0.8 + P.hex('#d8d2c0') * 0.2
            if i % 3 == 0:
                R((x0, y0), 10, 0, 16, 6, '#d8d2c0')

    # --- photos, 32 x 32: the wedding (sepia-warm), the kids on the beach (blue), Peter in his
    # Depot overalls with June on his shoulders, Nan, the four on the sofa, a baby, a school photo
    def photo(i, sky, ground, figs, tint=None):
        x0, y0 = S_PHOTOS[0] + (i % 4) * 32, S_PHOTOS[1] + (i // 4) * 32
        r = (x0, y0, x0 + 32, y0 + 32)
        P.fill(r, '#f4eee0')
        R(r, 3, 3, 29, 29, sky)
        R(r, 2, 2, 30, 12, ground)
        for (fx, fh, body, head) in figs:
            R(r, fx - 2, 8, fx + 3, 8 + fh, body)
            R(r, fx - 1, 8 + fh, fx + 2, 11 + fh, head)
        if tint:
            P.reg(r)[2:30, 2:30] = P.reg(r)[2:30, 2:30] * 0.65 + P.hex(tint) * 0.35
        P.grain(r, 0.05)

    skin, skin2 = '#7a5038', '#5a3828'
    photo(0, '#c8b898', '#8a7a60', [(12, 13, '#e8e4d8', skin), (19, 15, '#2a2a30', skin2)], tint='#a08050')
    photo(1, '#7aa0c0', '#d0c090', [(10, 7, '#e04040', skin), (17, 9, '#f0d020', skin), (24, 6, '#40a0e0', skin)])
    photo(2, '#8a8e90', '#5a5a58', [(15, 16, '#3a5a8a', skin2), (15, 26, '#e04080', skin)])
    photo(3, '#9a8a78', '#6a5a48', [(16, 14, '#6a4a6a', skin)], tint='#8a7050')
    photo(4, '#a08a60', '#6a3a28', [(8, 10, '#3a5a8a', skin2), (13, 7, '#e04040', skin), (19, 7, '#40a060', skin), (25, 11, '#c08040', skin)])
    photo(5, '#e0d8e8', '#e0d8e8', [(16, 6, '#f0f0f0', skin)])
    photo(6, '#4a5a7a', '#4a5a7a', [(16, 12, '#2a3a5a', skin)])
    photo(7, '#b0a888', '#7a8a58', [(11, 12, '#a04030', skin), (21, 13, '#2a3a4a', skin2)], tint='#a09060')
    # frames
    for r, base, hi in ((S_FR_WOOD, '#7a5236', '#9a7050'), (S_FR_GILT, '#b08a3a', '#e0c060'), (S_FR_SILVER, '#a0a4a0', '#d0d4d0'), (S_FR_BLACK, '#3a3632', '#5a5650')):
        P.fill(r, base)
        R(r, 0, 12, 32, 16, hi, 0.7)
        P.grain(r, 0.08)
    # sideboard: veneer and its front (two doors, two drawers, brass handles, a key in a lock)
    P.fill(S_VENEER, '#5a3420')
    for x in range(64):
        P.reg(S_VENEER)[:, x] *= 0.86 + 0.22 * math.sin(x * 0.7 + 1.6 * math.sin(x * 0.11)) ** 2
    P.grain(S_VENEER, 0.05, run=3)
    for _ in range(3):
        P.stain(S_VENEER, rng.random() * 64, rng.random() * 48, 4, 3, '#3a2010', k=0.3, rings=1)
    P.reg(S_SBFRONT)[:] = P.reg(S_VENEER)
    for (a, b, c, d) in ((2, 2, 31, 30), (33, 2, 62, 30), (2, 32, 31, 46), (33, 32, 62, 46)):
        R(S_SBFRONT, a, b, c, b + 1, '#2a1810')
        R(S_SBFRONT, a, b, a + 1, d, '#2a1810')
        R(S_SBFRONT, a, d - 1, c, d, '#8a6040', 0.6)
        R(S_SBFRONT, c - 1, b, c, d, '#8a6040', 0.6)
    for (x, y) in ((27, 15), (36, 15), (15, 38), (47, 38)):
        R(S_SBFRONT, x, y, x + 2, y + 3, '#c8a050')
    R(S_SBFRONT, 0, 0, 64, 2, '#1e120a')
    # doily, fruit, post, plant
    P.fill(S_DOILY, '#e0d8c8')
    for y in range(0, 32, 3):
        for x in range((y // 3) % 2, 32, 3):
            R(S_DOILY, x, y, x + 1, y + 1, '#a8a090')
    P.fill(S_FRUIT, '#e8823a')
    for _ in range(40):
        disc(S_FRUIT[0] + rng.random() * 32, S_FRUIT[1] + rng.random() * 32, 1.5 + rng.random() * 1.5, ('#e8823a', '#c82a20', '#d8c040', '#8ab040')[int(rng.integers(0, 4))])
    R(S_FRUIT, 0, 0, 32, 8, '#3a6a8a')
    P.fill(S_POST, '#ddd6c4')
    for k, col in enumerate(('#e8e0cc', '#c8b890', '#d8d0f0', '#f0e0c0')):
        R(S_POST, 2 + k * 3, 4 + k * 6, 26 + k * 2, 12 + k * 6, col)
        R(S_POST, 6 + k * 3, 8 + k * 6, 18 + k * 2, 9 + k * 6, '#4a4a5a')
        R(S_POST, 20 + k * 2, 9 + k * 6, 24 + k * 2, 11 + k * 6, '#c82a20')
    P.fill(S_PLANT, '#3a6a2a')
    for _ in range(30):
        x, y = S_PLANT[0] + int(rng.integers(0, 32)), S_PLANT[1] + int(rng.integers(0, 32))
        rect(P, x, y, x + 1, y + int(rng.integers(2, 6)), ('#8ab060', '#d0d8a0', '#2a4a1a')[int(rng.integers(0, 3))])
    # fabrics
    P.fill(S_TOWEL, '#c84858')
    P.stripes(S_TOWEL, 8, 3, '#e8d8c8', 1.0, axis=0)
    P.stripes(S_TOWEL, 8, 1, '#28407a', 1.0, axis=0, offset=4)
    P.grain(S_TOWEL, 0.12)
    P.fill(S_TEE_A, '#3a8ad0')
    disc(S_TEE_A[0] + 16, S_TEE_A[1] + 18, 6, '#f0e020')
    star(S_TEE_A[0] + 16, S_TEE_A[1] + 18, 5, 2.2, '#e03030')
    P.grain(S_TEE_A, 0.08)
    P.fill(S_TEE_B, '#e0b830')
    P.stripes(S_TEE_B, 6, 2, '#e05030', 1.0, axis=1)
    P.grain(S_TEE_B, 0.08)
    P.fill(S_JUMPER, '#7a2a2a')
    for y in range(0, 32, 2):
        for x in range(y % 4 // 2, 32, 2):
            R(S_JUMPER, x, y, x + 1, y + 1, '#5a1a1a', 0.6)
    R(S_JUMPER, 12, 22, 20, 28, '#d0b040')
    P.grain(S_JUMPER, 0.06)
    # basket, bags, lunchbox, shoes
    P.fill(S_BASKET, '#b8a070')
    for y in range(0, 32, 4):
        for x in range(0, 32, 4):
            R(S_BASKET, x + (y // 4) % 2 * 2, y, x + 2 + (y // 4) % 2 * 2, y + 3, '#8a7048')
    P.fill(S_BAG_A, '#b82a24')
    R(S_BAG_A, 4, 6, 28, 18, '#8a1e1a')
    R(S_BAG_A, 4, 17, 28, 18, '#2a2a2a')
    for (x, y, c) in ((8, 24, '#f0d020'), (20, 26, '#30a0e0'), (14, 11, '#30c040'), (23, 9, '#f0f0f0'), (7, 13, '#e060a0')):
        disc(S_BAG_A[0] + x, S_BAG_A[1] + y, 3, c)
        disc(S_BAG_A[0] + x, S_BAG_A[1] + y, 1.2, '#202020' if c == '#f0f0f0' else '#f4f0e0')
    star(S_BAG_A[0] + 15, S_BAG_A[1] + 26, 4, 1.7, '#e8b818')
    P.grain(S_BAG_A, 0.06)
    P.fill(S_BAG_B, '#2a3458')
    R(S_BAG_B, 3, 14, 29, 16, '#c8ccd0')
    R(S_BAG_B, 10, 20, 22, 27, '#e8e0cc')
    R(S_BAG_B, 12, 23, 20, 24, '#2a2a6a')
    R(S_BAG_B, 3, 4, 29, 10, '#1e2440')
    P.grain(S_BAG_B, 0.06)
    P.fill(S_LUNCH, '#40a8a0')
    R(S_LUNCH, 4, 6, 28, 26, '#f0e8d0')
    disc(S_LUNCH[0] + 16, S_LUNCH[1] + 16, 7, '#e8b818')
    R(S_LUNCH, 12, 17, 14, 19, '#202020')
    R(S_LUNCH, 18, 17, 20, 19, '#202020')
    R(S_LUNCH, 13, 12, 19, 14, '#202020')
    for i, c in enumerate(('#c82a24', '#2a3a6a', '#e8e0d0', '#5a3420')):
        R(S_SHOES, i * 8, 0, i * 8 + 8, 32, c)
        R(S_SHOES, i * 8, 0, i * 8 + 8, 4, '#d8d0c0' if i < 3 else '#2a1a10')
        R(S_SHOES, i * 8 + 2, 18, i * 8 + 6, 19, '#f0f0f0')
    P.grain(S_SHOES, 0.06)
    P.fill(S_SOLE, '#2a2624')
    P.fill(S_DARK, '#1a1816')
    P.fill(S_TEDDY, '#8a6038')
    P.grain(S_TEDDY, 0.2)
    P.fill(S_TEDFACE, '#8a6038')
    P.grain(S_TEDFACE, 0.2)
    R(S_TEDFACE, 10, 18, 13, 21, '#141210')
    R(S_TEDFACE, 19, 18, 22, 21, '#141210')
    R(S_TEDFACE, 13, 10, 19, 15, '#c8a070')
    R(S_TEDFACE, 15, 13, 17, 15, '#141210')
    R(S_TEDFACE, 6, 0, 26, 6, '#c82a40')
    P.fill(S_POOL, '#3a8ad0')
    for k in range(4):
        disc(S_POOL[0] + 5 + k * 7, S_POOL[1] + 10 + (k % 2) * 10, 2.5, '#f0a020')
    R(S_POOL, 0, 28, 32, 32, '#e8e8f0')
    R(S_POOL, 0, 0, 32, 3, '#2a5a9a')
    # the cardboard suit: felt-tip screen with static scribble, MILO in capitals
    P.fill(S_BOXSUIT, '#a08458')
    P.grain(S_BOXSUIT, 0.06)
    R(S_BOXSUIT, 4, 6, 28, 26, '#202020')
    R(S_BOXSUIT, 5, 7, 27, 25, '#c8c8c0')
    for _ in range(70):
        x, y = int(rng.integers(5, 26)), int(rng.integers(7, 24))
        R(S_BOXSUIT, x, y, x + int(rng.integers(1, 4)), y + 1, ('#202020', '#5a5a5a', '#3050c0')[int(rng.integers(0, 3))])
    text(P, S_BOXSUIT[0] + 9, S_BOXSUIT[1] + 31, 'MILO', '#c82a24')
    R(S_BOXSUIT, 2, 1, 30, 2, '#6a5434')
    P.fill(S_CARD, '#a08458')
    P.grain(S_CARD, 0.07)
    R(S_CARD, 0, 14, 32, 18, '#bca878', 0.8)
    for i, (c, a) in enumerate((('#e8c020', '#3060c0'), ('#30a050', '#e03030'), ('#e05090', '#f0f0f0'), ('#5050c0', '#f0d020'))):
        x0 = i * 16
        R(S_BOOKS, x0, 0, x0 + 16, 32, c)
        disc(S_BOOKS[0] + x0 + 8, S_BOOKS[1] + 14, 5, a)
        R(S_BOOKS, x0 + 2, 25, x0 + 14, 28, '#f4f0e0')
        R(S_BOOKS, x0, 0, x0 + 1, 32, '#202020', 0.4)
    P.fill(S_BALL, '#e8e4dc')
    for k in range(0, 32, 8):
        R(S_BALL, k, 0, k + 4, 32, '#d82828')
    P.fill(S_TRAIN, '#c82828')
    R(S_TRAIN, 0, 0, 32, 8, '#202020')
    R(S_TRAIN, 0, 16, 16, 32, '#2860c8')
    R(S_TRAIN, 16, 16, 32, 32, '#f0c818')
    # kitchen metals and glazes
    for i, (c, hi) in enumerate((('#a85a34', '#e09060'), ('#8a8c88', '#c8ccc8'), ('#2a5a9a', '#e8e8e0'), ('#262422', '#4a4642'))):
        x0 = i * 16
        R(S_PANS, x0, 0, x0 + 16, 32, c)
        R(S_PANS, x0 + 3, 0, x0 + 6, 32, hi, 0.5)
        R(S_PANS, x0, 28, x0 + 16, 32, hi, 0.4)
    P.grain(S_PANS, 0.05)
    P.fill(S_WOODU, '#9a7044')
    P.grain(S_WOODU, 0.1, run=3)
    P.fill(S_CHROME, '#b8bcb8')
    R(S_CHROME, 0, 6, 16, 9, '#e8ece8')
    P.fill(S_PLATES, '#ece6d6')
    for i, rim in enumerate(('#2a5a9a', '#40884a', '#b84030', '#e8e2d2')):
        x0 = i * 16
        disc(S_PLATES[0] + x0 + 8, S_PLATES[1] + 24, 7.5, rim)
        disc(S_PLATES[0] + x0 + 8, S_PLATES[1] + 24, 6, '#f2ece0')
        R(S_PLATES, x0, 0, x0 + 16, 16, rim)
        R(S_PLATES, x0, 6, x0 + 16, 10, '#f2ece0')
    P.fill(S_WIRE, '#c8ccc4')
    for i, c in enumerate(('#c82a24', '#e8e0d0', '#2a5a9a', '#e8b818', '#40884a', '#5a3420', '#e8e0d0', '#c86090')):
        R(S_MUGS, i * 8, 0, i * 8 + 8, 32, c)
        R(S_MUGS, i * 8, 26, i * 8 + 8, 32, '#ece6d6' if c != '#e8e0d0' else '#c8c0b0')
    # yard
    P.fill(S_TERRA, '#a8583a')
    R(S_TERRA, 0, 26, 32, 32, '#c06a48')
    for _ in range(6):
        P.stain(S_TERRA, rng.random() * 32, rng.random() * 26, 3, 2, '#d8d0c0', k=0.35)
    P.grain(S_TERRA, 0.08)
    P.fill(S_SOIL, '#2a2018')
    P.grain(S_SOIL, 0.2)
    P.fill(S_LEAF, '#3a6a2a')
    for _ in range(40):
        x, y = S_LEAF[0] + int(rng.integers(0, 32)), S_LEAF[1] + int(rng.integers(0, 16))
        rect(P, x, y, x + 2, y + 1, ('#5a8a3a', '#2a4a1a')[int(rng.integers(0, 2))])
    P.fill(S_BLOOM, '#3a6a2a')
    for _ in range(14):
        disc(S_BLOOM[0] + rng.random() * 16, S_BLOOM[1] + rng.random() * 16, 1.6, '#d82838')
    P.fill(S_BIKE, '#c82a6a')
    R(S_BIKE, 0, 12, 32, 16, '#f0f0f0')
    for _ in range(5):
        P.stain(S_BIKE, rng.random() * 32, rng.random() * 32, 2, 2, '#6a3a2a', k=0.45)
    P.fill(S_TYRE, '#1e1c1a')
    P.fill(S_SPOKE, '#a8aca8')
    P.fill(S_SADDLE, '#e8e0d0')
    R(S_SADDLE, 0, 0, 32, 8, '#c82a6a')
    P.fill(S_SCOOTER, '#30a0d0')
    R(S_SCOOTER, 0, 0, 32, 6, '#202020')
    P.fill(S_STRING, '#c8b890')
    P.grain(S_STRING, 0.2)
    P.fill(S_TEATOWEL, '#e8e0d0')
    P.stripes(S_TEATOWEL, 6, 2, '#c84040', 1.0, axis=1)
    P.fill(S_PLANK, '#6a5a44')
    P.grain(S_PLANK, 0.1, run=4)
    P.fill(S_CAN, '#5a8a5a')
    R(S_CAN, 0, 0, 32, 4, '#3a5a3a')
    P.grain(S_CAN, 0.08)
    P.fill(S_SPARE, '#7a7468')
    P.posterize(48)
    return P.save(path, 'T_PeterClutter_D')


# ---------------------------------------------------------------------------
# geometry helpers (the game's frame)
# ---------------------------------------------------------------------------

def mesh(d=128):
    return pk.PMesh(atlas=N, density=d)


def box(m, c, s, r, rot=0.0, by_size=False, seed=0, skip=()):
    shop.box3(m, c, s, r, rot=rot, by_size=by_size, seed=seed, skip=skip)


def boxb(m, base, s, r, **kw):
    box(m, (base[0], base[1] + s[1] / 2, base[2]), s, r, **kw)


def cyl(m, p0, p1, rad, sides, r, **kw):
    m.cyl(TR(*p0), TR(*p1), rad, sides, r, **kw)


def faces(front, side, top=None, back=None):
    return {'-y': front, '+y': back or side, '+x': side, '-x': side, '+z': top or side, '-z': side}


def sub(r, i, w, h=None):
    """The i-th w x h cell of region r, row-major from the bottom-left."""
    h = h or w
    per = (r[2] - r[0]) // w
    x0, y0 = r[0] + (i % per) * w, r[1] + (i // per) * h
    return (x0, y0, x0 + w, y0 + h)


def flat(m, c, w, h, r, yaw=0.0, tilt=0.0, lift=0.0):
    """A flat card facing +Z (game) turned `yaw` degrees about Y, rolled `tilt` radians in its plane."""
    a = math.radians(yaw)
    ex = Vector((math.cos(a), 0, -math.sin(a)))
    ey = Vector((0, 1, 0))
    n = Vector((math.sin(a), 0, math.cos(a)))
    ca, sa = math.cos(tilt), math.sin(tilt)
    du, dv = ex * ca + ey * sa, ey * ca - ex * sa
    o = Vector(c) + n * lift
    pts = [o - du * w / 2 - dv * h / 2, o + du * w / 2 - dv * h / 2, o + du * w / 2 + dv * h / 2, o - du * w / 2 + dv * h / 2]
    m.quad([TR(*p) for p in pts], r)


def frame(m, c, w, h, d, fr, ph, yaw=0.0, stand=False, tilt=0.0):
    """A picture frame centred at c; stand: a strut behind. The front is a moulding ring round the
    photo, both in one plane (no print laid over the frame's face: layered faces a few mm apart
    shimmer under the vertex snap, tests/peterHomeCoplanar.test.ts)."""
    a = math.radians(yaw)
    n = Vector((math.sin(a), 0, math.cos(a)))
    ex = Vector((math.cos(a), 0, -math.sin(a)))
    ey = Vector((0, 1, 0))
    box(m, c, (w, h, d), faces(fr, fr), rot=yaw, skip=('-y',))
    m_ = 0.18 * min(w, h)
    o = Vector(c) + n * (d / 2)
    flat(m, o, w - m_, h - m_, ph, yaw, tilt)
    ca, sa = math.cos(tilt), math.sin(tilt)
    du, dv = ex * ca + ey * sa, ey * ca - ex * sa
    pw, phh = (w - m_) / 2, (h - m_) / 2
    outer = [o - ex * w / 2 - ey * h / 2, o + ex * w / 2 - ey * h / 2, o + ex * w / 2 + ey * h / 2, o - ex * w / 2 + ey * h / 2]
    inner = [o - du * pw - dv * phh, o + du * pw - dv * phh, o + du * pw + dv * phh, o - du * pw + dv * phh]
    for i in range(4):
        j = (i + 1) % 4
        m.quad([TR(*outer[i]), TR(*outer[j]), TR(*inner[j]), TR(*inner[i])], fr)
    if stand:
        back = Vector(c) - n * (d / 2)
        cyl(m, tuple(back + Vector((0, h * 0.2, 0))), tuple(back - n * (h * 0.35) + Vector((0, -h / 2, 0))), 0.004, 3, fr)


# ---------------------------------------------------------------------------
# props
# ---------------------------------------------------------------------------

FRIDGE_D, FRIDGE_W = 0.62, 0.58


def fridge_stickers():
    """Stickers on the fridge door (the fridge's pivot and frame: front +Z at z = 0.31)."""
    m = mesh(256)
    zf = FRIDGE_D / 2 + 0.0035
    spots = [  # (x, y, size, sticker, tilt) lower door 0.08 .. 0.58 and the upper door's gaps
        (-0.19, 0.5, 0.075, 0, 0.2), (-0.08, 0.47, 0.065, 2, -0.15), (0.05, 0.5, 0.07, 3, 0.05), (0.18, 0.45, 0.07, 4, -0.3),
        (-0.15, 0.36, 0.07, 1, 0.1), (0.0, 0.33, 0.06, 5, -0.2), (0.14, 0.31, 0.075, 7, 0.15), (-0.2, 0.22, 0.06, 6, -0.1),
        (-0.05, 0.2, 0.07, 8, 0.25), (0.1, 0.18, 0.06, 10, 0.0), (0.22, 0.2, 0.055, 16, 0.4), (-0.12, 0.12, 0.05, 17, 0.0),
        (0.04, 0.1, 0.05, 25, -0.3), (0.21, 1.34, 0.06, 0, 0.3), (-0.23, 1.33, 0.055, 9, -0.2), (0.25, 0.98, 0.05, 11, 0.1),
        (-0.24, 0.86, 0.05, 20, 0.0), (0.0, 0.66, 0.05, 12, 0.2),
    ]
    for (x, y, s, k, t) in spots:
        s *= 1.25 if y < 0.6 else 1.1
        flat(m, (x, y, zf), s, s, sub(S_STICK, k, 16), 0.0, t)
    ob = m.to_object('SM_PH_FridgeStickers', MAT)
    return ob, [], []


def sideboard():
    """1.3 x 0.82 x 0.44, back on the wall (pivot: bottom centre of the back), front +Z."""
    m = mesh()
    W, H, D = 1.3, 0.8, 0.44
    boxb(m, (0, 0.06, D / 2), (W, H - 0.06, D), faces(S_SBFRONT, S_VENEER, top=S_VENEER), by_size=False)
    for x in (-W / 2 + 0.06, W / 2 - 0.06):
        for z in (0.06, D - 0.06):
            cyl(m, (x, 0, z), (x, 0.06, z), 0.022, 5, S_DARK, r1=0.016)
    boxb(m, (0, H, D / 2 + 0.005), (W + 0.02, 0.025, D + 0.02), S_VENEER, by_size=True, skip=('+z',))
    t = H + 0.025
    # the top's face: the doily in its plane and the veneer round it in four strips (a doily laid
    # 2-3 mm over the top shimmered under the vertex snap)
    tx0, tx1, tz0, tz1 = -(W + 0.02) / 2, (W + 0.02) / 2, D / 2 + 0.005 - (D + 0.02) / 2, D / 2 + 0.005 + (D + 0.02) / 2
    dx0, dx1, dz0, dz1 = -0.5, 0.5, D / 2 + 0.02 - 0.15, D / 2 + 0.02 + 0.15

    def top_quad(x0, x1, z0, z1, r, crop=True):
        uv = [((x - tx0) / (tx1 - tx0), (tz1 - zz) / (tz1 - tz0)) for (x, zz) in ((x0, z1), (x1, z1), (x1, z0), (x0, z0))] if crop else None
        m.quad([TR(x0, t, z1), TR(x1, t, z1), TR(x1, t, z0), TR(x0, t, z0)], r, uv)
    top_quad(dx0, dx1, dz0, dz1, S_DOILY, crop=False)
    top_quad(tx0, tx1, dz1, tz1, S_VENEER)
    top_quad(tx0, tx1, tz0, dz0, S_VENEER)
    top_quad(tx0, dx0, dz0, dz1, S_VENEER)
    top_quad(dx1, tx1, dz0, dz1, S_VENEER)
    # the photos stood along the back, a big one leaned
    frame(m, (-0.42, t + 0.13, 0.1), 0.2, 0.25, 0.02, S_FR_GILT, sub(S_PHOTOS, 0, 32), yaw=8, stand=True)
    frame(m, (-0.17, t + 0.1, 0.13), 0.2, 0.17, 0.018, S_FR_WOOD, sub(S_PHOTOS, 1, 32), yaw=-6, stand=True)
    frame(m, (0.08, t + 0.15, 0.08), 0.24, 0.3, 0.02, S_FR_SILVER, sub(S_PHOTOS, 2, 32), yaw=3, stand=True)
    frame(m, (0.31, t + 0.09, 0.14), 0.13, 0.17, 0.016, S_FR_BLACK, sub(S_PHOTOS, 3, 32), yaw=-14, stand=True)
    # the fruit bowl, the post under a stone, the spider plant
    m.cyl(TR(-0.25, t, 0.3), TR(-0.25, t + 0.07, 0.3), 0.08, 9, (S_FRUIT[0], S_FRUIT[1], S_FRUIT[2], S_FRUIT[1] + 8), r1=0.13, caps=False)
    for k, (dx, dz) in enumerate(((-0.04, 0.0), (0.04, 0.02), (0.0, -0.04), (0.02, 0.05), (-0.05, 0.05))):
        cyl(m, (-0.25 + dx, t + 0.04, 0.3 + dz), (-0.25 + dx, t + 0.1, 0.3 + dz), 0.035, 6, (S_FRUIT[0] + k * 6, S_FRUIT[1] + 10, S_FRUIT[0] + k * 6 + 6, S_FRUIT[3]))
    box(m, (0.18, t + 0.01, 0.32), (0.22, 0.02, 0.15), faces(S_POST, S_POST, top=S_POST), rot=-12)
    cyl(m, (0.22, t + 0.02, 0.33), (0.22, t + 0.05, 0.33), 0.03, 6, S_SPARE)
    px, pz = 0.53, 0.24
    cyl(m, (px, t, pz), (px, t + 0.12, pz), 0.07, 8, S_TERRA, r1=0.085)
    for k in range(9):
        a = k * 0.7
        tip = (px + 0.26 * math.cos(a), t + 0.02 + 0.08 * (k % 3), pz + 0.22 * math.sin(a))
        m.tube([TR(px, t + 0.12, pz), TR(px + 0.12 * math.cos(a), t + 0.22, pz + 0.1 * math.sin(a)), TR(*tip)], 0.012, 3, S_PLANT, caps=False)
    ob = m.to_object('SM_PH_Sideboard', MAT)
    cols = ucx_game('SM_PH_Sideboard', [((0, (H + 0.025) / 2, D / 2), (W, H + 0.025, D))])
    return ob, cols, []


def photo_wall():
    """Five frames over the sideboard (pivot: on the wall under the middle frame)."""
    m = mesh()
    specs = [(-0.42, 0.2, 0.28, 0.22, S_FR_WOOD, 4, 2), (0.0, 0.3, 0.3, 0.38, S_FR_GILT, 7, -1), (0.38, 0.22, 0.22, 0.28, S_FR_BLACK, 6, 3),
             (-0.36, 0.55, 0.18, 0.22, S_FR_SILVER, 5, -3), (0.33, 0.6, 0.2, 0.16, S_FR_WOOD, 1, 1)]
    for (x, y, w, h, fr, ph, tilt) in specs:
        a = math.radians(tilt)
        frame(m, (x, y, 0.012), w, h, 0.024, fr, sub(S_PHOTOS, ph, 32), yaw=0.0, tilt=a)
        cyl(m, (x, y + h / 2 + 0.06, 0.0), (x, y + h / 2 + 0.06, 0.01), 0.004, 3, S_CHROME)
        m.tube([TR(x - w * 0.3, y + h * 0.4, 0.004), TR(x, y + h / 2 + 0.058, 0.006), TR(x + w * 0.3, y + h * 0.4, 0.004)], 0.0015, 3, S_STRING, caps=False)
    ob = m.to_object('SM_PH_PhotoWall', MAT)
    cols = ucx_game('SM_PH_PhotoWall', [((0, 0.42, 0.012), (1.1, 0.7, 0.024))])
    return ob, cols, []


def drape(m, x0, x1, rail_y, rail_z, front, back, r, seed=0, rad=0.03, nu=4, nv=8, flare=0.02):
    """A cloth hung over a rail along X: `front` m down the +Z side, `back` m down the -Z side."""
    rng = np.random.default_rng(seed)
    ph = rng.random() * 6.28
    tot = front + math.pi * rad + back

    def at(u, v):
        x = x0 + (x1 - x0) * u
        s = v * tot
        if s < back:
            z, y = rail_z - rad - 0.006 * (back - s) / max(back, 1e-3), rail_y - (back - s)
        elif s < back + math.pi * rad:
            a = math.pi - (s - back) / rad
            z, y = rail_z + rad * math.cos(a), rail_y + rad * math.sin(a)
        else:
            d = s - back - math.pi * rad
            z, y = rail_z + rad + 0.01 * d, rail_y - d
        hang = max(0.0, (rail_y - y))
        z += 0.012 * math.sin(u * 9 + ph) * hang * 3 * (1 if z > rail_z else -1)
        x += (u - 0.5) * flare * hang * 4
        return TR(x, y, z)

    m.grid(at, nu, nv, r)
    m.grid(lambda u, v: at(1 - u, v), nu, nv, r)


def chair_laundry():
    """The washing over a dining chair's back (the chair's pivot and frame: its back rail along X
    at z -0.18, top 0.935), the basket on the floor beside it at +X."""
    m = mesh()
    ry, rz = 0.94, -0.18
    drape(m, -0.2, 0.12, ry, rz, 0.34, 0.42, S_TOWEL, seed=1, rad=0.03)
    drape(m, -0.05, 0.22, ry + 0.012, rz, 0.22, 0.3, S_JUMPER, seed=2, rad=0.04, flare=0.04)
    drape(m, 0.06, 0.24, ry + 0.022, rz, 0.16, 0.2, S_TEE_A, seed=3, rad=0.048)
    drape(m, -0.18, -0.02, ry + 0.03, rz, 0.12, 0.18, S_TEE_B, seed=4, rad=0.056)
    # the basket: a wicker tub, a heap of washing in it, a sock over the rim
    bx, bz = 0.5, 0.05
    cyl(m, (bx, 0.0, bz), (bx, 0.3, bz), 0.2, 10, S_BASKET, r1=0.23, caps=False)
    cyl(m, (bx, 0.0, bz), (bx, 0.03, bz), 0.2, 10, S_BASKET)
    for k, (r, dx, dz, hh) in enumerate(((S_TEE_B, -0.05, 0.03, 0.31), (S_TOWEL, 0.06, -0.04, 0.33), (S_JUMPER, 0.0, 0.07, 0.32))):
        m.cyl(TR(bx + dx, 0.2, bz + dz), TR(bx + dx, hh, bz + dz), 0.13 - 0.02 * k, 7, r, r1=0.04)
    m.tube([TR(bx + 0.2, 0.31, bz), TR(bx + 0.25, 0.28, bz + 0.02), TR(bx + 0.24, 0.16, bz + 0.03)], 0.018, 4, S_TEE_A, caps=False)
    ob = m.to_object('SM_PH_ChairLaundry', MAT)
    cols = ucx_game('SM_PH_ChairLaundry', [((bx, 0.16, bz), (0.48, 0.32, 0.48))])
    return ob, cols, []


def pot_rail():
    """A rail under the wall cupboard, 0.52 m (pivot: the rail's height, on the wall), front +Z."""
    m = mesh()
    W = 0.52
    cyl(m, (-W / 2, 0, 0.05), (W / 2, 0, 0.05), 0.008, 6, S_CHROME)
    for x in (-W / 2 + 0.02, W / 2 - 0.02):
        box(m, (x, 0, 0.025), (0.02, 0.02, 0.05), S_CHROME)
    items = [(-0.21, 'pan', 0.075, 1), (-0.07, 'ladle', 0, 0), (0.02, 'sieve', 0.06, 1), (0.11, 'whisk', 0, 0), (0.21, 'pan', 0.095, 0)]
    for k, (x, kind, rad, col) in enumerate(items):
        m.tube([TR(x, 0.008, 0.05), TR(x + 0.006, -0.025, 0.054), TR(x, -0.035, 0.05)], 0.0025, 3, S_CHROME, caps=False)
        hook = -0.035
        if kind == 'pan':
            reg = (S_PANS[0] + col * 16, S_PANS[1], S_PANS[0] + col * 16 + 16, S_PANS[3])
            box(m, (x, hook - 0.09, 0.055), (0.024, 0.16, 0.012), S_WOODU if col == 0 else S_DARK)
            cyl(m, (x, hook - 0.17 - rad, 0.04), (x, hook - 0.17 - rad, 0.1), rad, 10, reg, phase=0.3)
        elif kind == 'sieve':
            cyl(m, (x, hook - 0.07, 0.055), (x, hook - 0.14, 0.055), 0.004, 3, S_CHROME)
            cyl(m, (x, hook - 0.14 - rad, 0.05), (x, hook - 0.14 - rad, 0.1), rad, 10, S_WIRE, r1=0.03)
        elif kind == 'ladle':
            cyl(m, (x, hook - 0.01, 0.055), (x, hook - 0.26, 0.055), 0.006, 4, S_CHROME)
            cyl(m, (x, hook - 0.29, 0.03), (x, hook - 0.29, 0.085), 0.035, 8, S_CHROME, r1=0.02)
        else:
            cyl(m, (x, hook - 0.01, 0.055), (x, hook - 0.12, 0.055), 0.008, 4, S_WOODU)
            for j in range(4):
                a = j * math.pi / 4
                m.tube([TR(x, hook - 0.12, 0.055), TR(x + 0.03 * math.cos(a), hook - 0.2, 0.055 + 0.03 * math.sin(a)), TR(x, hook - 0.26, 0.055)], 0.002, 3, S_CHROME, caps=False)
    # a tea towel over the rail's end
    drape(m, 0.235, 0.275, 0.0, 0.05, 0.22, 0.2, S_TEATOWEL, seed=6, rad=0.01, nu=2, nv=6)
    ob = m.to_object('SM_PH_PotRail', MAT)
    return ob, [], []


def dish_rack():
    """A wire plate rack on the drainer (pivot on the drainer), plates and bowls, mugs drying."""
    m = mesh(192)
    W, D = 0.36, 0.26
    for x in (-W / 2, W / 2):
        for z in (-D / 2, D / 2):
            cyl(m, (x, 0, z), (x, 0.06, z), 0.003, 3, S_WIRE)
    for z in (-D / 2, D / 2, -0.03, 0.03):
        cyl(m, (-W / 2, 0.02, z), (W / 2, 0.02, z), 0.003, 3, S_WIRE)
    for k in range(9):
        x = -W / 2 + 0.03 + k * 0.037
        cyl(m, (x, 0.02, -0.03), (x, 0.12, -0.05), 0.0025, 3, S_WIRE)
        cyl(m, (x, 0.02, 0.03), (x, 0.1, 0.05), 0.0025, 3, S_WIRE)
    for k in range(6):                                                        # plates on edge
        x = -W / 2 + 0.05 + k * 0.045
        rk = k % 4
        face = (S_PLATES[0] + rk * 16, S_PLATES[1] + 16, S_PLATES[0] + rk * 16 + 16, S_PLATES[3])
        cyl(m, (x - 0.004, 0.12, 0.0), (x + 0.004, 0.12, 0.0), 0.11, 12, (S_PLATES[0] + rk * 16, S_PLATES[1], S_PLATES[0] + rk * 16 + 16, S_PLATES[1] + 16), cap_r=face)
    for k, (x, z) in enumerate(((-0.1, 0.17), (0.0, 0.18), (0.1, 0.16))):    # mugs upside down at the front
        r = sub(S_MUGS, k * 2 + 1, 8, 32)
        cyl(m, (x, 0.0, z), (x, 0.09, z), 0.04, 8, r)
        m.tube([TR(x + 0.04, 0.02, z), TR(x + 0.065, 0.03, z), TR(x + 0.065, 0.07, z), TR(x + 0.04, 0.075, z)], 0.007, 4, r, caps=False)
    for k in range(2):                                                        # bowls stacked at the back
        cyl(m, (0.08, 0.0 + 0.03 * k, -0.17), (0.08, 0.06 + 0.03 * k, -0.17), 0.05, 10, (S_PLATES[0] + 32, S_PLATES[1], S_PLATES[0] + 48, S_PLATES[1] + 16), r1=0.075, caps=False)
    ob = m.to_object('SM_PH_DishRack', MAT)
    return ob, [], []


def backpack(m, base, yaw, lean, r, w=0.3, h=0.36, d=0.15):
    a = math.radians(yaw)
    # body slumped: a box leaned back `lean` degrees toward -Z (the wall), straps flopped forward
    box(m, (base[0], base[1] + h / 2 * math.cos(math.radians(lean)), base[2] - h / 2 * math.sin(math.radians(lean))), (w, h, d), faces(r, (r[0], r[1], r[0] + 8, r[1] + 8), top=(r[0], r[1], r[0] + 8, r[1] + 8)), rot=yaw)
    box(m, (base[0] + 0.0, base[1] + 0.1, base[2] + d / 2 + 0.03), (w * 0.8, 0.14, 0.06), faces((r[0] + 4, r[1] + 4, r[2] - 4, r[1] + 18), r), rot=yaw)
    for s in (-1, 1):
        ox = s * w * 0.3 * math.cos(a)
        oz = -s * w * 0.3 * math.sin(a)
        m.tube([TR(base[0] + ox, base[1] + h * 0.9, base[2] - d / 2 - 0.02), TR(base[0] + ox * 1.1, base[1] + h * 0.6, base[2] - d / 2 - 0.06), TR(base[0] + ox * 1.2, base[1] + 0.02, base[2] - d / 2 - 0.04)], 0.012, 3, S_DARK, caps=False)


def door_clutter():
    """By the front door, against the wall (pivot on the floor at the wall, front +Z into the room)."""
    m = mesh()
    backpack(m, (-0.3, 0, 0.1), 6, 12, S_BAG_A, 0.3, 0.36, 0.15)
    backpack(m, (0.08, 0, 0.12), -10, 18, S_BAG_B, 0.32, 0.38, 0.16)
    boxb(m, (0.38, 0, 0.18), (0.22, 0.08, 0.15), faces(S_LUNCH, (S_LUNCH[0], S_LUNCH[1], S_LUNCH[0] + 4, S_LUNCH[1] + 4), top=S_LUNCH), rot=25)
    shoes = [((-0.35, 0.36), 20, 0.16, 0.06, 0.05, 0), ((-0.2, 0.42), -15, 0.16, 0.06, 0.05, 0), ((0.0, 0.4), 70, 0.17, 0.065, 0.06, 1),
             ((0.12, 0.33), 160, 0.17, 0.065, 0.06, 1), ((0.32, 0.42), 5, 0.27, 0.1, 0.09, 3), ((0.48, 0.38), -8, 0.27, 0.1, 0.09, 3),
             ((-0.5, 0.25), 100, 0.26, 0.095, 0.085, 2)]
    for (xz, yaw, ln, wd, ht, c) in shoes:
        reg = (S_SHOES[0] + c * 8, S_SHOES[1], S_SHOES[0] + c * 8 + 8, S_SHOES[3])
        pk.shoe(m, TR(xz[0], 0, xz[1]), yaw, ln, wd, ht, reg, S_SOLE, roll=(0.6 if yaw in (70, 100) else 0.0))
    ob = m.to_object('SM_PH_DoorClutter', MAT)
    cols = ucx_game('SM_PH_DoorClutter', [((-0.11, 0.19, 0.1), (0.72, 0.38, 0.24))])
    return ob, cols, []


def rug_toys():
    """More on the rug (pivot at the rug's centre)."""
    m = mesh()
    # the cardboard suit: a box with a felt-tip screen, string straps, the scissors left by it
    bx, bz = -0.72, -0.42
    boxb(m, (bx, 0, bz), (0.32, 0.26, 0.12), faces(S_BOXSUIT, S_CARD), rot=-25)
    for s in (-1, 1):
        m.tube([TR(bx + s * 0.1, 0.26, bz - 0.02), TR(bx + s * 0.13, 0.36, bz + 0.0), TR(bx + s * 0.18, 0.2, bz + 0.12), TR(bx + s * 0.22, 0.004, bz + 0.2)], 0.004, 3, S_STRING, caps=False)
    box(m, (bx + 0.25, 0.006, bz + 0.12), (0.12, 0.008, 0.03), S_DARK, rot=40)
    # the teddy, sat up against nothing, slumping
    tx, tz = -0.86, 0.18
    m.cyl(TR(tx, 0.0, tz), TR(tx, 0.16, tz), 0.08, 8, S_TEDDY, r1=0.065)
    cyl(m, (tx, 0.16, tz), (tx, 0.26, tz + 0.01), 0.06, 8, S_TEDDY)
    flat(m, (tx, 0.21, tz + 0.062), 0.08, 0.08, (S_TEDFACE[0] + 4, S_TEDFACE[1] + 6, S_TEDFACE[2] - 4, S_TEDFACE[3] - 2), yaw=20)
    for s in (-1, 1):
        cyl(m, (tx + s * 0.045, 0.27, tz), (tx + s * 0.05, 0.3, tz), 0.022, 5, S_TEDDY)
        cyl(m, (tx + s * 0.07, 0.13, tz), (tx + s * 0.1, 0.05, tz + 0.06), 0.024, 5, S_TEDDY)
        cyl(m, (tx + s * 0.04, 0.03, tz + 0.04), (tx + s * 0.05, 0.03, tz + 0.15), 0.028, 5, S_TEDDY)
    cyl(m, (tx, 0.155, tz + 0.06), (tx, 0.17, tz + 0.06), 0.06, 6, (S_TEDFACE[0] + 6, S_TEDFACE[1], S_TEDFACE[2] - 6, S_TEDFACE[1] + 6))
    # the ball, picture books (one open, face down), the train
    cyl(m, (-0.2, 0.0, -0.8), (-0.2, 0.15, -0.8), 0.075, 8, S_BALL, r1=0.075)
    cyl(m, (-0.2, 0.015, -0.8), (-0.2, 0.165, -0.8), 0.06, 8, S_BALL)
    for k, (x, z, yaw) in enumerate(((-0.36, 0.38, 15), (-0.33, 0.36, -10), (-0.55, -0.82, 40))):
        boxb(m, (x, 0.012 * k if k < 2 else 0, z), (0.2, 0.012, 0.24), faces((S_BOOKS[0] + k * 16, S_BOOKS[1], S_BOOKS[0] + k * 16 + 1, S_BOOKS[1] + 32), S_SPARE, top=(S_BOOKS[0] + k * 16, S_BOOKS[1], S_BOOKS[0] + k * 16 + 16, S_BOOKS[3])), rot=yaw)
    for k in range(3):
        x = 0.45 + k * 0.13
        boxb(m, (x, 0.012, 0.12 - k * 0.03), (0.11, 0.07, 0.06), sub(S_TRAIN, k % 2 + (2 if k else 0), 16), rot=8 * k)
        for dx in (-0.035, 0.035):
            cyl(m, (x + dx, 0.012, 0.15 - k * 0.03), (x + dx, 0.012, 0.155 - k * 0.03), 0.018, 6, S_DARK)
    ob = m.to_object('SM_PH_RugToys', MAT)
    cols = ucx_game('SM_PH_RugToys', [((bx, 0.13, bz), (0.34, 0.26, 0.26)), ((tx, 0.14, tz + 0.04), (0.2, 0.28, 0.24))])
    return ob, cols, []


YL = -0.34          # the yard's paving
ZS = -3.24          # the back wall's outer face


def bike(m, base, heading, lean):
    """A kid's bike with stabilisers. base: the point between the wheels on the ground (game),
    heading: yaw of its front wheel (degrees), lean: degrees it tips toward its left (the wall)."""
    a, l = math.radians(heading), math.radians(lean)
    fw = Vector((math.sin(a), 0, math.cos(a)))       # forward (yaw 0 = +Z)
    left = Vector((math.cos(a), 0, -math.sin(a)))

    def P(u, v, w=0.0):
        up = Vector((0, math.cos(l), 0)) + left * math.sin(l)
        side = left * math.cos(l) - Vector((0, math.sin(l), 0))
        return tuple(Vector(base) + fw * u + up * v + side * w)

    R_W = 0.19
    for u in (-0.3, 0.3):
        ring = [TR(*P(u + R_W * math.cos(t * 6.283 / 12), R_W + R_W * math.sin(t * 6.283 / 12))) for t in range(13)]
        m.tube(ring, 0.022, 5, S_TYRE, caps=False)
        for t in range(3):
            ang = t * math.pi / 3
            m.tube([TR(*P(u + R_W * 0.9 * math.cos(ang), R_W + R_W * 0.9 * math.sin(ang))), TR(*P(u - R_W * 0.9 * math.cos(ang), R_W - R_W * 0.9 * math.sin(ang)))], 0.003, 3, S_SPOKE, caps=False)
        m.cyl(TR(*P(u, R_W, -0.03)), TR(*P(u, R_W, 0.03)), 0.025, 6, S_SPOKE)
    frame_pts = [(-0.3, R_W), (-0.02, 0.24), (0.22, 0.44), (-0.08, 0.44), (-0.02, 0.24)]
    for p0, p1 in zip(frame_pts, frame_pts[1:]):
        m.tube([TR(*P(*p0)), TR(*P(*p1))], 0.017, 5, S_BIKE, caps=False)
    m.tube([TR(*P(-0.3, R_W)), TR(*P(-0.08, 0.44))], 0.014, 5, S_BIKE, caps=False)
    m.tube([TR(*P(0.3, R_W)), TR(*P(0.22, 0.44)), TR(*P(0.2, 0.56))], 0.016, 5, S_BIKE, caps=False)
    m.tube([TR(*P(0.2, 0.56, -0.2)), TR(*P(0.2, 0.58, 0.2))], 0.012, 4, S_SPOKE, caps=False)
    for s in (-1, 1):
        m.cyl(TR(*P(0.2, 0.58, s * 0.17)), TR(*P(0.2, 0.58, s * 0.24)), 0.018, 5, S_SADDLE)
        m.tube([TR(*P(0.2, 0.58, s * 0.24)), TR(*P(0.22, 0.48, s * 0.27)), TR(*P(0.19, 0.4, s * 0.25))], 0.006, 3, (S_POOL[0], S_POOL[3] - 4, S_POOL[2], S_POOL[3]), caps=False)
    m.tube([TR(*P(-0.08, 0.44)), TR(*P(-0.1, 0.52))], 0.012, 4, S_SPOKE, caps=False)
    shop.box3(m, P(-0.1, 0.54), (0.16, 0.035, 0.08), S_SADDLE, rot=heading)
    for s in (-1, 1):                                                         # stabilisers
        m.tube([TR(*P(-0.3, R_W, 0.0)), TR(*P(-0.32, 0.1, s * 0.16)), TR(*P(-0.32, 0.07, s * 0.2))], 0.006, 3, S_SPOKE, caps=False)
        m.cyl(TR(*P(-0.32, 0.07, s * 0.19)), TR(*P(-0.32, 0.07, s * 0.23)), 0.07, 8, S_TYRE)


def yard_clutter():
    """The yard's things (room space: place at the origin)."""
    m = mesh()
    bike(m, (3.78, YL, -5.6), 180, 14)
    # pots along the west wall: a row on the ground, geraniums and herbs, one dead, one tipped
    for k, (x, z, rad, hgt, kind) in enumerate(((-3.75, -4.6, 0.16, 0.26, 'bloom'), (-3.72, -5.1, 0.12, 0.2, 'leaf'), (-3.76, -5.5, 0.19, 0.3, 'bloom'),
                                                 (-3.7, -5.95, 0.1, 0.16, 'dead'), (-3.45, -4.9, 0.09, 0.14, 'leaf'), (-3.5, -6.3, 0.13, 0.2, 'none'))):
        cyl(m, (x, YL, z), (x, YL + hgt, z), rad * 0.75, 8, S_TERRA, r1=rad)
        cyl(m, (x, YL + hgt - 0.02, z), (x, YL + hgt + 0.008, z), rad * 1.05, 8, S_TERRA)
        cyl(m, (x, YL + hgt - 0.03, z), (x, YL + hgt - 0.025, z), rad * 0.95, 8, S_SOIL)
        if kind in ('bloom', 'leaf'):
            reg = S_BLOOM if kind == 'bloom' else S_LEAF
            for j in range(4):
                aj = j * 1.7 + k
                cx, cz = x + rad * 0.5 * math.cos(aj), z + rad * 0.5 * math.sin(aj)
                m.cyl(TR(cx, YL + hgt - 0.03, cz), TR(cx, YL + hgt + rad * 1.4, cz), rad * 0.7, 6, reg, r1=rad * 0.2)
        elif kind == 'dead':
            for j in range(3):
                aj = j * 2.1
                m.tube([TR(x, YL + hgt - 0.03, z), TR(x + 0.05 * math.cos(aj), YL + hgt + 0.2, z + 0.05 * math.sin(aj)), TR(x + 0.12 * math.cos(aj), YL + hgt + 0.25, z + 0.12 * math.sin(aj))], 0.005, 3, S_PLANK, caps=False)
    m.cyl(TR(-3.2, YL + 0.09, -6.0), TR(-3.0, YL + 0.11, -6.15), 0.09, 8, S_TERRA, r1=0.06)          # the tipped one
    # a watering can
    cx_, cz_ = -3.15, -5.3
    cyl(m, (cx_, YL, cz_), (cx_, YL + 0.22, cz_), 0.1, 8, S_CAN)
    cyl(m, (cx_ + 0.08, YL + 0.05, cz_), (cx_ + 0.26, YL + 0.24, cz_), 0.015, 5, S_CAN, r1=0.008)
    m.tube([TR(cx_ - 0.08, YL + 0.2, cz_), TR(cx_, YL + 0.3, cz_), TR(cx_ + 0.06, YL + 0.22, cz_)], 0.01, 4, S_CAN, caps=False)
    # the paddling pool, leaned up on the fence for the winter
    px, pz = -1.6, -7.62
    tilt = math.radians(72)
    c0 = Vector((px, YL + 0.55, pz))
    nrm = Vector((0, math.cos(tilt), math.sin(tilt)))
    m.cyl(TR(*(c0 - nrm * 0.11)), TR(*(c0 + nrm * 0.11)), 0.62, 14, S_POOL)
    # a scooter dropped by the step
    sx, sz = 1.5, -4.4
    box(m, (sx, YL + 0.05, sz), (0.12, 0.025, 0.5), S_SCOOTER, rot=60)
    a = math.radians(60)
    fwd = Vector((math.sin(a), 0, math.cos(a)))
    for s in (-1, 1):
        p = Vector((sx, YL + 0.04, sz)) + fwd * s * 0.27
        m.cyl(TR(p.x - 0.03 * math.cos(a), p.y, p.z + 0.03 * math.sin(a)), TR(p.x + 0.03 * math.cos(a), p.y, p.z - 0.03 * math.sin(a)), 0.04, 6, S_TYRE)
    tip = Vector((sx, YL + 0.05, sz)) + fwd * 0.27
    m.tube([TR(*tip), TR(*(tip + fwd * 0.55 + Vector((0, 0.18, 0))))], 0.014, 4, S_SCOOTER, caps=False)
    ob = m.to_object('SM_PH_YardClutter', MAT)
    cols = ucx_game('SM_PH_YardClutter', [((3.8, YL + 0.33, -5.6), (0.36, 0.66, 0.9)), ((-3.62, YL + 0.25, -5.4), (0.46, 0.5, 1.95)),
                                          ((px, YL + 0.6, pz + 0.05), (1.3, 1.2, 0.35)), ((cx_, YL + 0.13, cz_), (0.3, 0.26, 0.22))])
    return ob, cols, []


MAT = None


def main():
    global MAT
    bpy.ops.wm.read_factory_settings(use_empty=True)
    img = paint(os.path.join(ROOT, 'art/textures/T_PeterClutter_D.png'))
    MAT = pk.make_material('M_PeterClutter', img)
    builders = [fridge_stickers, sideboard, photo_wall, chair_laundry, pot_rail, dish_rack, door_clutter, rug_toys, yard_clutter]
    built = [b() for b in builders]
    for ob, cols, socks in built:
        for c in cols:
            c.hide_render = True
    for ob, cols, socks in built:
        if ob.name in ('SM_PH_FridgeStickers',):
            pk.white_col(ob)
        else:
            planes = () if ob.name in ('SM_PH_PhotoWall', 'SM_PH_PotRail', 'SM_PH_YardClutter') else ((0.0, 1),)
            pk.bake_ao(ob, planes=planes, samples=24, distance=0.2, strength=0.7, lift=0.32)
    total = 0
    for ob, cols, socks in built:
        objs = [ob, *cols, *socks]
        for c in cols:
            c.hide_render = False
        tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
        total += tris
        print(f'{ob.name}: {tris} tris, {len(cols)} UCX')
        shop.export_glb(os.path.join(ROOT, f'public/assets/models/props/{ob.name}.glb'), objs)
        pk.export_fbx(os.path.join(ROOT, f'art/export/unreal/props/{ob.name}.fbx'), objs, ob.name, empties=bool(socks))
    print(f'total {total} tris')
    img.filepath = '//../textures/T_PeterClutter_D.png'
    os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art/source/SM_PeterClutter.blend'), relative_remap=True)


if __name__ == '__main__':
    main()
