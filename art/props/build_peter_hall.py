"""
Peter's home, the entrance and the hall side of the room (scene 1.4 "Sunday Dinner"; 2.1).

    <blender python> art/props/build_peter_hall.py     (after build_peter_home.py: it reads T_PeterHome_D)

The house's shell, furniture and kitchen are build_peter_home.py; the family's clutter is
build_peter_clutter.py. This script dresses the walls a family of four lives against every day
(ART r7 #1: the entrance and hall walls were bare paper in a perfect repeat): one 256 px
atlas, T_PeterHall_D (M_PeterHall), so all of it adds one draw call.

The atlas also carries the wallpaper's wear: eight 64 px variants of T_PeterHome_D's
wallpaper tile (painted from its texels, so a variant cell meets a plain one without a seam):
a second plain field, sun fade (full and stepped at the edge), kid-height scuffs, the hand
grime round a light switch, a patched corner, the clean ghost of a picture taken down and a
damp bloom. build_peter_home.py's shell picks a variant per cell (`paint_hall` is shared so
both scripts write the same PNG).

Pieces (front +Z in the game's frame = Blender -Y; wall pieces pivot on the wall at floor
height, their heights authored in the mesh; UCX_ boxes hug what Leah can walk into; AO baked
to vertex colour):

  SM_PH_CoatRack      the hook board by the front door: Peter's donkey jacket, Dana's mac, the
                      adults' two suits hung by their straps (screens dark), June's pink
                      anorak and Milo's red parka with their hoods, a scarf over a hook
  SM_PH_ShoeRack      a two-tier slatted rack under the coats: work boots, Dana's boots, the
                      kids' trainers, wellies beside it, a furled umbrella leaned on its end
  SM_PH_Radiator      a panel radiator on its brackets, valves and pipes, socks and a kid's
                      gloves drying over it
  SM_PH_PhoneTable    a teak telephone table: the push-button phone and its cord to the wall
                      socket, a notepad and pen, the brass key bowl, the directory underneath
  SM_PH_HallMirror    a wood-framed mirror over the phone table, photos tucked in its frame
  SM_PH_KeyRack       a small board of hooks by the door, keys hanging
  SM_PH_Calendar      the month on a nail, appointments in biro, a pen on a string
  SM_PH_HallPhotos    five frames hung a little out of true: a school photo (June in her
                      suit), the wedding, the beach, Peter with baby Milo, Nan
  SM_PH_HallClock     a round wall clock over the drawings
  SM_PH_KidsDrawings  three crayon drawings taped up at a child's height
  SM_PH_HeightChart   a paper growth chart beside the inner door, pencil marks with names
  SM_PH_SwitchPlate   a light switch (placed by each door, over the grime variant cell)
  SM_PH_Doormat       a coir mat inside the front door, worn through in the middle

Coordinates: TR (three.js x, y, z -> Blender x, -z, y). Placements: src/data/sets.json set
`peter_home`. Writes art/textures/T_PeterHall_D.png, public/assets/models/props/SM_PH_*.glb,
art/export/unreal/props/SM_PH_*.fbx (read back by charkit.assert_fbx_unreal_prop) and
art/source/SM_PeterHall.blend.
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
ATLAS_A = os.path.join(ROOT, 'art/textures/T_PeterHome_D.png')
ATLAS_H = os.path.join(ROOT, 'art/textures/T_PeterHall_D.png')

# ---------------------------------------------------------------------------
# atlas (x0, y0, x1, y1; rows bottom-up)
# ---------------------------------------------------------------------------
# wallpaper variants (64 x 64, the tile T_PeterHome_D A_WALLPAPER repeats every 0.6 m)
WP_BASE2 = (0, 192, 64, 256)
WP_FADE = (64, 192, 128, 256)
WP_FADE_EDGE = (128, 192, 192, 256)   # full fade on its low-u side, stepping out to none
WP_SCUFF = (192, 192, 256, 256)       # for the 0.9-1.2 m row: marks in the tile's upper half
WP_GRIME = (0, 128, 64, 192)          # for the 1.2-1.8 m row: a switch's halo at (16, 12)
WP_PATCH = (64, 128, 128, 192)
WP_STAIN = (0, 64, 64, 128)
WP_GHOST = (64, 64, 128, 128)
WALLPAPER_VARIANTS = (WP_BASE2, WP_FADE, WP_FADE_EDGE, WP_SCUFF, WP_GRIME, WP_PATCH, WP_STAIN, WP_GHOST)
# the grime halo's centre in its tile (texels from the low-u edge, from the tile's bottom)
GRIME_HALO = (16, 12)

H_NAVY = (128, 160, 160, 192)     # Peter's donkey jacket
H_MAC = (160, 160, 192, 192)      # Dana's mac
H_PINK = (192, 160, 224, 192)     # June's anorak
H_RED = (224, 160, 256, 192)      # Milo's parka
H_SCARF = (128, 128, 160, 160)
H_HOUSING = (160, 128, 192, 160)  # the suits' boxes
H_SCREENOFF = (192, 144, 208, 160)
H_WEBBING = (208, 144, 224, 160)
H_BATT = (192, 128, 208, 144)
H_HOOK = (208, 128, 224, 144)
H_MIRROR = (224, 128, 256, 160)
H_DRAWINGS = (128, 96, 256, 128)  # four 32 x 32
H_PHOTOS = (128, 64, 256, 96)     # four 32 x 32
H_RADIATOR = (0, 32, 64, 64)
H_MAT = (0, 0, 48, 32)
H_CLOCK = (48, 16, 64, 32)     # the hall clock's face
H_SOCKS = (64, 32, 96, 64)        # four 8 x 32 strips
H_PHONE = (96, 32, 128, 64)       # the keypad face (top-left 16 x 16), body below
H_VENEER = (128, 32, 160, 64)
H_FRAMES = (160, 32, 192, 64)     # four mouldings 16 x 16: wood, gilt, black, white
H_SWITCH = (192, 48, 208, 64)
H_BRASS = (208, 48, 224, 64)
H_TAPE = (224, 48, 240, 64)
H_PAPER = (240, 48, 256, 64)
H_BOOK = (192, 32, 224, 48)
H_PIPE = (224, 32, 256, 48)
H_SHOES = (64, 16, 128, 32)       # eight uppers 8 x 16
H_SOLE = (64, 0, 80, 16)
H_RUBBER = (80, 0, 96, 16)
H_DARK = (96, 0, 112, 16)
H_METAL = (112, 0, 128, 16)
H_CALENDAR = (128, 0, 160, 32)
H_KEYRACK = (160, 0, 192, 32)
H_FLEX = (192, 0, 224, 16)
H_GLOVE = (192, 16, 224, 32)
H_CHART = (224, 0, 232, 32)
H_UMBRELLA = (232, 0, 256, 32)


def sub(r, i, w, h=None):
    """The i-th w x h cell of region r, row-major from the bottom-left."""
    h = h or w
    per = (r[2] - r[0]) // w
    x0, y0 = r[0] + (i % per) * w, r[1] + (i // per) * h
    return (x0, y0, x0 + w, y0 + h)


def frame_rgn(i):
    return sub(H_FRAMES, i, 16)


# ---------------------------------------------------------------------------
# painting
# ---------------------------------------------------------------------------

def wallpaper_tile():
    """T_PeterHome_D's wallpaper tile, as saved (8-bit), so every script paints the same atlas."""
    img = bpy.data.images.load(ATLAS_A, check_existing=False)
    w, h = img.size
    px = np.array(img.pixels[:], np.float32).reshape(h, w, 4)[:, :, :3]
    bpy.data.images.remove(img)
    tile = px[192:256, 0:64].copy()
    return np.round(tile * 255.0) / 255.0


def paint_hall(path):
    """Paint T_PeterHall_D (deterministic: build_peter_home.py and this script write the same file)."""
    P = pk.Paint(N, seed=77, base=(0.45, 0.42, 0.38))
    tile = wallpaper_tile()

    def T(r, x, y, w, h, col, k=1.0):
        """A rect inside region r, (x, y) its top-left counted from the region's top-left."""
        rect(P, r[0] + x, r[3] - y - h, r[0] + x + w, r[3] - y, col, k)

    def dot(r, x, y, col, k=1.0):
        T(r, x, y, 1, 1, col, k)

    def disc(r, cx, cy, rad, col, k=1.0):
        c = P.hex(col)
        x0, y0, x1, y1 = r
        for y in range(int(cy - rad - 1), int(cy + rad + 2)):
            for x in range(int(cx - rad - 1), int(cx + rad + 2)):
                if (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= rad * rad and 0 <= x < x1 - x0 and 0 <= y < y1 - y0:
                    yy = y1 - 1 - y
                    P.img[yy, x0 + x] = P.img[yy, x0 + x] * (1 - k) + c * k

    def stroke(r, pts, col, k=0.85, skip=0.12):
        """A crayon / biro stroke through top-left points, skipping a texel now and then."""
        for a, b in zip(pts, pts[1:]):
            n = int(max(abs(b[0] - a[0]), abs(b[1] - a[1]))) + 1
            for i in range(n):
                t = i / max(1, n - 1)
                if P.rng.random() < skip:
                    continue
                dot(r, int(round(a[0] + (b[0] - a[0]) * t)), int(round(a[1] + (b[1] - a[1]) * t)), col, k)

    def taper(w, h, edge=7.0):
        """0 at the tile's edge rising to 1 `edge` texels in: wear that never reaches a seam."""
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        d = np.minimum(np.minimum(xx, w - 1 - xx), np.minimum(yy, h - 1 - yy))
        return np.clip(d / edge, 0, 1)

    def tint_mask(r, mask, col, k):
        R = P.reg(r)
        c = P.hex(col)
        m = (mask * k)[:, :, None]
        R[:] = R * (1 - m) + c * m

    def scale_mask(r, mask, f):
        R = P.reg(r)
        R *= (1 + (f - 1) * mask)[:, :, None]

    # ---------------------------------------------------------------- wallpaper variants
    for r in WALLPAPER_VARIANTS:
        P.reg(r)[:] = tile
    tp = taper(64, 64)

    # a second plain field: the same paper, another roll (its own mottle, pin holes, a fly speck)
    nz = P.fbm(64, 64, 14)
    nz = np.floor(nz * 3) / 3
    scale_mask(WP_BASE2, tp * (nz - 0.5) * 0.9, 1.08)
    for (x, y) in ((11, 20), (40, 9), (52, 44), (23, 51)):
        dot(WP_BASE2, x, y, '#4a3a2a', 0.7)
    T(WP_BASE2, 30, 33, 1, 1, '#2a2018', 0.8)

    # sun fade: bleached toward a dry pale cream, the sprigs ghosted
    def bleach(r, amount):
        R = P.reg(r)
        g = R.mean(axis=2, keepdims=True)
        pale = g * 0.55 + P.hex('#cbbf9c') * 0.5
        a = amount[:, :, None] if isinstance(amount, np.ndarray) else amount
        R[:] = R * (1 - a) + pale * a
    bleach(WP_FADE, 0.55)
    steps = np.zeros((64, 64), np.float32)
    steps[:, 0:22] = 0.55
    steps[:, 22:43] = 0.36
    steps[:, 43:64] = 0.14
    bleach(WP_FADE_EDGE, steps)
    for r in (WP_FADE, WP_FADE_EDGE):
        P.grain(r, 0.02)

    # kid-height scuffs (the 0.9-1.2 m strip above the dado rail shows the tile's upper half,
    # top-down rows 0-31, row 31 at the rail):
    # rubber and shoe scuffs, a crayon zigzag, a sticky handprint, a nick through to plaster
    S = WP_SCUFF
    for (x, y, w, k) in ((6, 28, 9, 0.35), (19, 30, 5, 0.3), (37, 26, 12, 0.32), (50, 29, 6, 0.4)):
        T(S, x, y, w, 1, '#2a241c', k)
        T(S, x + 2, y - 1, w - 3, 1, '#2a241c', k * 0.5)
    for (x, y) in ((12, 22), (44, 20)):
        T(S, x, y, 4, 2, '#58524a', 0.35)
    stroke(S, [(26, 16), (28, 12), (30, 17), (32, 12), (34, 17), (36, 13)], '#2a4aa0', 0.8)
    stroke(S, [(27, 19), (35, 19)], '#b0302a', 0.6)
    # a small handprint: palm and four fingertips, the grime of a hand that steadied itself
    T(S, 52, 11, 4, 4, '#3a2a18', 0.22)
    for i in range(4):
        dot(S, 51 + i * 2 - (1 if i == 0 else 0), 9 - (1 if i in (1, 2) else 0), '#3a2a18', 0.3)
    T(S, 8, 7, 3, 2, '#d8d4c8', 0.9)
    T(S, 8, 9, 3, 1, '#3a3026', 0.6)
    T(S, 11, 7, 1, 2, '#3a3026', 0.5)

    # the switch's halo: fingers missing the switch for years (stepped, hand-painted levels)
    G = WP_GRIME
    hx, hy = GRIME_HALO
    yy, xx = np.mgrid[0:64, 0:64].astype(np.float32)
    for rx, ry, k in ((12, 10, 0.08), (9, 7.5, 0.1), (6, 5, 0.12)):
        m = (((xx + 0.5 - hx) / rx) ** 2 + ((yy + 0.5 - hy) / ry) ** 2) < 1
        tint_mask(G, m.astype(np.float32), '#3a3022', k)
    for (x, y) in ((24, 47), (25, 50), (23, 53), (9, 44)):
        dot(G, x, y, '#2e2418', 0.35)

    # a patched corner: an offcut of the old paper (sage stripes), its edges lifting, taped
    Pp = WP_PATCH
    T(Pp, 8, 9, 32, 34, '#8a8c6c')
    for i in range(0, 32, 6):
        T(Pp, 8 + i, 9, 2, 34, '#76785a')
    nzp = P.fbm(64, 64, 6)
    pm = np.zeros((64, 64), np.float32)
    pm[63 - 42:63 - 8, 8:40] = 1
    scale_mask(Pp, pm * (nzp - 0.5), 1.25)
    T(Pp, 8, 9, 32, 1, '#3a3426', 0.55)
    T(Pp, 8, 9, 1, 34, '#3a3426', 0.45)
    T(Pp, 8, 43, 32, 1, '#f0e8d0', 0.35)
    T(Pp, 40, 9, 1, 34, '#3a3426', 0.3)
    for (x, y) in ((5, 7), (36, 7), (5, 40), (36, 41)):
        T(Pp, x, y, 7, 3, '#d4c48c', 0.85)
        T(Pp, x, y + 2, 7, 1, '#a8985e', 0.5)
    # the lifted corner: the paper's pale back turned out
    for i in range(5):
        T(Pp, 35 + i, 38 + i, 5 - i, 1, '#d8d0b8', 0.9)

    # damp: a bloom of tide rings from the corner above, a run down from it
    P.stain(WP_STAIN, 30, 40, 18, 13, '#6a5a3a', k=0.32, rim=0.7, rough=0.4, rings=2)
    P.runs(WP_STAIN, 22, 40, 30, 3, (8, 18), '#5a4a30', k=0.35, width=(1, 1))

    # the ghost of a picture taken down: the paper kept its colour under it (darker, warmer),
    # a dust line along its top, the nail still in, a second hole where it was first tried
    Gh = WP_GHOST
    gm = np.zeros((64, 64), np.float32)
    gm[14:48, 15:49] = 1  # Paint rows count up: top-down rows 16..49
    scale_mask(Gh, gm, 0.9)
    tint_mask(Gh, gm, '#8a6a40', 0.12)
    T(Gh, 15, 15, 34, 1, '#3a3022', 0.45)
    T(Gh, 15, 16, 1, 34, '#3a3022', 0.15)
    T(Gh, 31, 9, 2, 2, '#2a2420', 1.0)
    dot(Gh, 31, 9, '#8a8478', 0.8)
    T(Gh, 32, 11, 1, 3, '#2a2018', 0.3)
    dot(Gh, 37, 7, '#2a2018', 0.8)

    # ---------------------------------------------------------------- coats and suits
    def fabric(r, base, mott, cell=6, lines=None):
        P.fill(r, base)
        P.mottle(r, cell, mott, steps=4)
        if lines:
            for (axis, period, col, k) in lines:
                P.stripes(r, period, 1, col, k, axis=axis)
        P.grain(r, 0.05)
    fabric(H_NAVY, '#2c3444', 0.16, lines=[(0, 7, '#1c222c', 0.35)])
    T(H_NAVY, 0, 0, 32, 9, '#3a3430', 0.85)         # the donkey jacket's leather yoke
    T(H_NAVY, 0, 9, 32, 1, '#14181e', 0.7)
    for x in (6, 15, 24):
        T(H_NAVY, x, 14, 2, 2, '#14161a')            # buttons
    fabric(H_MAC, '#8a7040', 0.14, lines=[(1, 9, '#6a5430', 0.3)])
    T(H_MAC, 14, 0, 1, 32, '#5a4626', 0.6)           # the placket
    T(H_MAC, 4, 20, 8, 1, '#5a4626', 0.5)            # a pocket flap
    T(H_MAC, 20, 23, 6, 4, '#6a5838', 0.35)          # a tea stain
    fabric(H_PINK, '#b0607a', 0.18, lines=[(1, 8, '#d888a0', 0.35)])
    T(H_PINK, 15, 0, 2, 32, '#5a5058', 0.8)          # the zip
    T(H_PINK, 0, 26, 32, 2, '#c8c8b8', 0.7)          # a reflective strip
    fabric(H_RED, '#8a2a24', 0.16, lines=[(1, 6, '#6a1e1a', 0.3)])
    T(H_RED, 0, 0, 32, 6, '#bab098', 0.9)            # the hood's fake-fur trim
    P.grain((H_RED[0], H_RED[3] - 6, H_RED[2], H_RED[3]), 0.18, run=1)
    T(H_RED, 15, 6, 2, 26, '#2a1a18', 0.7)
    fabric(H_SCARF, '#8a3a30', 0.1)
    for i in range(0, 32, 8):
        T(H_SCARF, 0, i, 32, 3, '#d8ccb0')
        T(H_SCARF, 0, i + 4, 32, 1, '#2a5a3a')
    fabric(H_HOUSING, '#4e5a52', 0.12)
    for (x, y) in ((2, 2), (28, 2), (2, 28), (28, 28)):
        T(H_HOUSING, x, y, 2, 2, '#2a302c')
        dot(H_HOUSING, x, y, '#8a948c', 0.6)
    T(H_HOUSING, 0, 15, 32, 1, '#2e3632', 0.6)
    for (x, y, w) in ((5, 9, 7), (19, 24, 9), (11, 19, 4)):
        T(H_HOUSING, x, y, w, 1, '#8a948a', 0.45)    # scuffs to the plastic
    P.fill(H_SCREENOFF, '#232a28')
    T(H_SCREENOFF, 2, 2, 4, 1, '#4a5652', 0.8)
    T(H_SCREENOFF, 2, 3, 2, 1, '#4a5652', 0.5)
    P.mottle(H_SCREENOFF, 4, 0.12, steps=3)
    fabric(H_WEBBING, '#3a3c2c', 0.1, cell=3, lines=[(0, 3, '#2a2c20', 0.5)])
    P.fill(H_BATT, '#1c1c1c')
    T(H_BATT, 3, 5, 10, 5, '#b8a040', 0.8)
    P.fill(H_HOOK, '#8a7040')
    T(H_HOOK, 0, 0, 16, 5, '#c8a860', 0.8)
    P.grain(H_HOOK, 0.08)

    # the mirror: smoky glass with the room's warm light blurred in it, desilvering at the edge, a crack
    M = H_MIRROR
    P.fill(M, '#3e4648')
    T(M, 4, 6, 9, 14, '#8a8068', 0.45)               # a window's light
    T(M, 18, 16, 10, 10, '#7a5a3a', 0.35)            # the lamp's warmth
    T(M, 3, 3, 26, 1, '#9aa4a4', 0.3)                # the bevel's catch
    P.mottle(M, 5, 0.15, steps=4)
    for (x, y) in ((1, 26), (2, 29), (29, 1), (30, 27), (27, 30), (1, 4)):
        T(M, x, y, 2, 2, '#1a1e1e', 0.8)
    stroke(M, [(22, 0), (25, 6), (24, 11), (28, 17)], '#c8ccc8', 0.5, skip=0.0)

    # ---------------------------------------------------------------- kids' drawings (crayon on cheap paper)
    for i in range(4):
        r = sub(H_DRAWINGS, i, 32)
        P.fill(r, ['#e0dccc', '#d8d6c8', '#e4dcc4', '#d4d8cc'][i])
        P.grain(r, 0.04)
    d0, d1, d2, d3 = (sub(H_DRAWINGS, i, 32) for i in range(4))
    # 0: the family in a row, everyone a grey square on the chest, the sun with a face
    for k, (x, hgt, col) in enumerate(((5, 17, '#2a3a8a'), (12, 18, '#8a2a5a'), (19, 11, '#2a7a3a'), (25, 10, '#c0402a'))):
        disc(d0, x + 0.5, 30 - hgt - 2, 2.2, '#5a3a28', 0.9)
        stroke(d0, [(x, 30 - hgt), (x, 27)], col)
        stroke(d0, [(x - 3, 30 - hgt + 3), (x + 3, 30 - hgt + 3)], col)
        stroke(d0, [(x, 27), (x - 2, 30)], col)
        stroke(d0, [(x, 27), (x + 2, 30)], col)
        T(d0, x - 1, 30 - hgt + 2, 3, 3, '#6a6a66', 0.9)
    disc(d0, 26, 5, 3.4, '#e8b818', 0.9)
    stroke(d0, [(2, 31), (30, 31)], '#3a8a3a', 0.9)
    # 1: a house with a red door and smoke, MUM written backwards-ish
    stroke(d1, [(5, 28), (5, 14), (16, 5), (27, 14), (27, 28), (5, 28)], '#8a4a22')
    T(d1, 14, 20, 5, 8, '#c02a22', 0.85)
    T(d1, 8, 16, 4, 4, '#3a6ac0', 0.7)
    T(d1, 20, 16, 4, 4, '#3a6ac0', 0.7)
    stroke(d1, [(22, 8), (22, 3), (24, 2), (23, 0)], '#7a7a7a', 0.6)
    text(P, d1[0] + 2, d1[3] - 2, 'MUM', '#c02a6a', 0.85)
    # 2: a rainbow and a dog
    for k, col in enumerate(('#d02a2a', '#e08a20', '#e0c820', '#2a9a3a', '#2a5ac0')):
        for a in range(0, 31, 1):
            ang = math.pi * a / 30
            dot(d2, int(16 + (13 - k) * math.cos(ang)), int(20 - (13 - k) * math.sin(ang)), col, 0.75)
    T(d2, 9, 23, 10, 4, '#6a4a2a', 0.85)
    T(d2, 18, 21, 4, 3, '#6a4a2a', 0.85)
    for x in (10, 13, 15, 18):
        stroke(d2, [(x, 27), (x, 30)], '#6a4a2a')
    # 3: Milo's robot: a box man with dials, MILO 7
    T(d3, 10, 9, 12, 13, '#3a5ac0', 0.6)
    stroke(d3, [(10, 9), (22, 9), (22, 22), (10, 22), (10, 9)], '#1a2a6a')
    T(d3, 13, 3, 6, 6, '#3a5ac0', 0.6)
    dot(d3, 14, 5, '#c02a22')
    dot(d3, 17, 5, '#c02a22')
    disc(d3, 14, 13, 1.6, '#e0c020')
    disc(d3, 18.5, 13, 1.6, '#30a040')
    stroke(d3, [(13, 22), (12, 29)], '#1a2a6a')
    stroke(d3, [(19, 22), (20, 29)], '#1a2a6a')
    stroke(d3, [(10, 12), (4, 8)], '#1a2a6a')
    stroke(d3, [(22, 12), (28, 16)], '#1a2a6a')
    text(P, d3[0] + 7, d3[3] - 26, 'MILO 7', '#2a2a2a', 0.8)

    # ---------------------------------------------------------------- photos (32 x 32, faded prints)
    p0, p1, p2, p3 = (sub(H_PHOTOS, i, 32) for i in range(4))
    # 0: school photo: June in her suit against the mottled blue backdrop, the screen grey
    P.fill(p0, '#3a5078')
    P.mottle(p0, 6, 0.2, steps=4)
    disc(p0, 16, 10, 5.5, '#3a2418')
    disc(p0, 16, 11, 4.4, '#6a4430')
    T(p0, 14, 10, 1, 1, '#1a1010')
    T(p0, 17, 10, 1, 1, '#1a1010')
    T(p0, 9, 17, 14, 15, '#5a6a6a')
    T(p0, 11, 20, 10, 8, '#7a8080')
    P.grain((p0[0] + 11, p0[3] - 28, p0[0] + 21, p0[3] - 20), 0.4)
    # 1: the wedding at a church door: him dark, her white, confetti
    P.fill(p1, '#6a6458')
    T(p1, 6, 4, 20, 28, '#3a3430')
    disc(p1, 12, 10, 2.6, '#4a2a1c')
    T(p1, 9, 13, 6, 19, '#1e1e22')
    disc(p1, 20, 10, 2.6, '#5a3424')
    T(p1, 16, 13, 8, 19, '#d8d4c8')
    for (x, y) in ((4, 6), (27, 8), (24, 4), (8, 22), (26, 18)):
        dot(p1, x, y, '#e8c8d0')
    # 2: the beach: sky, sea, sand, two kids
    P.fill(p2, '#9ab0bc')
    T(p2, 0, 13, 32, 6, '#3a6a7a')
    T(p2, 0, 19, 32, 13, '#c4a878')
    for (x, col) in ((9, '#c03a2a'), (20, '#e0c020')):
        disc(p2, x + 1, 16, 1.8, '#5a3424')
        T(p2, x, 18, 3, 6, col)
        T(p2, x, 24, 1, 3, '#5a3424')
        T(p2, x + 2, 24, 1, 3, '#5a3424')
    # 3: Peter with baby Milo, a warm kitchen
    P.fill(p3, '#7a5a3a')
    T(p3, 0, 0, 32, 10, '#a88a5a')
    disc(p3, 13, 10, 4, '#4a2a1c')
    T(p3, 8, 14, 11, 18, '#3a4a6a')
    disc(p3, 19, 18, 3.6, '#e0dccc')
    disc(p3, 19.5, 17, 1.8, '#6a4430')
    for r in (p0, p1, p2, p3):
        R = P.reg(r)
        g = R.mean(axis=2, keepdims=True)
        R[:] = R * 0.72 + (g * 0.8 + P.hex('#a08050') * 0.25) * 0.28   # the prints gone warm
        P.grain(r, 0.05)

    # ---------------------------------------------------------------- the radiator, pipes, socks
    Rd = H_RADIATOR
    P.fill(Rd, '#cfc4a4')
    for x in range(0, 64, 4):
        T(Rd, x, 0, 1, 32, '#8a826a', 0.75)
        T(Rd, x + 1, 0, 1, 32, '#e4dcc0', 0.4)
    T(Rd, 0, 0, 64, 2, '#6a6250', 0.5)                # dust in the top grille
    T(Rd, 0, 29, 64, 3, '#7a6448', 0.4)              # the bottom browned
    for (x, w) in ((6, 3), (27, 2), (49, 4)):
        T(Rd, x, 27, w, 4, '#7a4a2a', 0.65)          # rust weeping from the seams
    P.runs(Rd, 38, 40, 31, 1, (5, 9), '#e8e0c8', k=0.7)
    P.grain(Rd, 0.04)
    P.fill(H_PIPE, '#9a6a3a')
    T(H_PIPE, 0, 0, 32, 3, '#c89a5a', 0.6)
    T(H_PIPE, 4, 6, 6, 5, '#3a6a5a', 0.55)           # verdigris at a joint
    T(H_PIPE, 20, 10, 8, 6, '#d8d0b8', 0.8)          # the valve head's white plastic
    P.grain(H_PIPE, 0.08)
    for i, (base, mark) in enumerate((('#7a7a76', '#5a5a56'), ('#a02a2a', '#e8e0d0'), ('#3a7a3a', '#e8d040'), ('#26304a', '#3a4a6a'))):
        r = sub(H_SOCKS, i, 8, 32)
        P.fill(r, base)
        for y in range(2, 32, 6 if i != 1 else 4):
            T(r, 0, y, 8, 1, mark, 0.7 if i != 0 else 0.35)
        T(r, 0, 28, 8, 4, '#3a3a36', 0.4)            # the heel and toe worn
        P.grain(r, 0.08)
    P.fill(H_GLOVE, '#c03a6a')
    for x in range(0, 32, 4):
        T(H_GLOVE, x, 0, 1, 16, '#8a2a4a', 0.5)
    T(H_GLOVE, 0, 0, 32, 3, '#e8d8e0', 0.8)
    P.grain(H_GLOVE, 0.06)

    # ---------------------------------------------------------------- the telephone, its table
    Ph = H_PHONE
    P.fill(Ph, '#c8b894')
    P.mottle(Ph, 6, 0.08, steps=3)
    T(Ph, 0, 0, 16, 16, '#b8a884')
    for j in range(4):
        for i in range(3):
            T(Ph, 2 + i * 4, 2 + j * 3 + (1 if j else 0), 3, 2, '#e8e0cc')
            dot(Ph, 3 + i * 4, 2 + j * 3 + (1 if j else 0), '#3a3428', 0.6)
    T(Ph, 0, 16, 32, 1, '#6a5e46', 0.6)
    T(Ph, 18, 3, 10, 6, '#3a3428', 0.25)             # a thumb's grime on the handset rest
    P.grain(Ph, 0.04)
    P.fill(H_FLEX, '#a8987a')
    for x in range(0, 32, 2):
        T(H_FLEX, x, 0, 1, 16, '#7a6c54', 0.6)
    P.fill(H_VENEER, '#6a4024')
    for y in range(0, 32, 3):
        T(H_VENEER, 0, y, 32, 1, '#5a3420', 0.45)
    P.mottle(H_VENEER, 8, 0.12, steps=4)
    T(H_VENEER, 10, 12, 6, 6, '#8a6040', 0.3)        # a cup ring bleached into the lacquer
    T(H_VENEER, 11, 13, 4, 4, '#6a4024', 0.6)
    P.grain(H_VENEER, 0.05, run=3)
    for i, (base, hi) in enumerate((('#5a3a22', '#7a5434'), ('#9a7a3a', '#d0b060'), ('#1e1c1a', '#3a3632'), ('#d8d0c0', '#f0ece0'))):
        r = frame_rgn(i)
        P.fill(r, base)
        T(r, 0, 0, 16, 3, hi, 0.7)
        T(r, 0, 12, 16, 4, '#000000', 0.25)
        P.grain(r, 0.06)
    P.fill(H_SWITCH, '#d8d0bc')
    T(H_SWITCH, 5, 4, 6, 8, '#bcb49e')
    T(H_SWITCH, 5, 4, 6, 3, '#ece6d4')
    T(H_SWITCH, 4, 3, 8, 10, '#3a3020', 0.15)        # the plate's own grime round the rocker
    dot(H_SWITCH, 2, 2, '#5a5448')
    dot(H_SWITCH, 13, 13, '#5a5448')
    P.fill(H_BRASS, '#8a6a2a')
    T(H_BRASS, 0, 0, 16, 5, '#c8a050', 0.7)
    T(H_BRASS, 0, 11, 16, 5, '#4a3a1a', 0.4)
    P.grain(H_BRASS, 0.08)
    P.fill(H_TAPE, '#cfbf84')
    T(H_TAPE, 0, 0, 16, 2, '#a8985e', 0.5)
    P.fill(H_PAPER, '#e0dcc8')
    for y in range(3, 16, 3):
        T(H_PAPER, 1, y, 14, 1, '#8a9ab8', 0.45)
    stroke(H_PAPER, [(2, 4), (5, 3), (8, 5), (12, 4)], '#2a3a8a', 0.8, skip=0.0)
    stroke(H_PAPER, [(2, 7), (9, 7)], '#2a3a8a', 0.7, skip=0.0)
    P.fill(H_BOOK, '#d8b820')
    T(H_BOOK, 0, 0, 32, 4, '#2a2a2a')
    text(P, H_BOOK[0] + 3, H_BOOK[3] - 6, 'PHONE', '#2a2a2a', 0.9)
    T(H_BOOK, 0, 12, 32, 4, '#a08a18', 0.6)
    P.grain(H_BOOK, 0.06)

    # ---------------------------------------------------------------- shoes, wellies, the mat, odds
    for i, col in enumerate(('#1e1c1a', '#4a2e1e', '#c02a2a', '#2a4a9a', '#d8d4cc', '#6a5a4a', '#b0607a', '#3a3a3a')):
        r = sub(H_SHOES, i, 8, 16)
        P.fill(r, col)
        T(r, 0, 0, 8, 2, '#000000', 0.25)
        T(r, 0, 12, 8, 4, '#d8d4cc' if i in (2, 3, 6) else '#000000', 0.5 if i in (2, 3, 6) else 0.3)
        P.grain(r, 0.07)
    P.fill(H_SOLE, '#2a2622')
    T(H_SOLE, 0, 0, 16, 4, '#5a5048', 0.6)
    P.fill(H_RUBBER, '#2a4a2e')
    T(H_RUBBER, 0, 0, 16, 3, '#4a6a4a', 0.6)
    T(H_RUBBER, 0, 12, 16, 4, '#5a4a32', 0.7)        # dried mud
    P.fill(H_DARK, '#1e1c1a')
    P.grain(H_DARK, 0.1)
    P.fill(H_METAL, '#8a8a84')
    T(H_METAL, 0, 0, 16, 4, '#c8c8bc', 0.7)
    P.grain(H_METAL, 0.1)
    Mt = H_MAT
    P.fill(Mt, '#7a5a34')
    P.grain(Mt, 0.22, run=1)
    P.mottle(Mt, 5, 0.12, steps=3)
    T(Mt, 0, 0, 48, 2, '#3a2a18', 0.7)
    T(Mt, 0, 30, 48, 2, '#3a2a18', 0.7)
    text(P, Mt[0] + 10, Mt[3] - 10, 'WELCOME', '#2e2014', 0.55)
    wm = P.stain_mask(48, 32, 26, 16, 14, 8, 0.4)
    R = P.reg(Mt)
    R[wm] = R[wm] * 0.78 + P.hex('#5a4a38') * 0.22  # worn through where everyone stands
    Ck = H_CLOCK
    P.fill(Ck, '#2a2420')
    disc(Ck, 8, 8, 7.2, '#d8ccb0')
    for a in range(12):
        ang = a * math.pi / 6
        dot(Ck, int(round(7.5 + 6 * math.cos(ang))), int(round(7.5 + 6 * math.sin(ang))), '#3a3026', 0.9)
    stroke(Ck, [(8, 8), (5, 11)], '#1a1612', 1.0, skip=0.0)
    stroke(Ck, [(8, 8), (8, 2)], '#1a1612', 1.0, skip=0.0)
    T(Ck, 3, 3, 4, 2, '#fff4dc', 0.25)
    Cl = H_CALENDAR
    P.fill(Cl, '#e4e0d2')
    T(Cl, 0, 0, 32, 12, '#6a8aa0')                   # the month's picture: a grey seafront
    T(Cl, 0, 7, 32, 5, '#4a6a7a')
    T(Cl, 0, 10, 32, 2, '#b8a47a')
    T(Cl, 22, 2, 3, 3, '#e8e4d0', 0.8)
    text(P, Cl[0] + 1, Cl[3] - 13, 'MARCH', '#8a2a22', 0.9)
    for j in range(4):
        for i in range(7):
            x, y = 1 + i * 4 + (1 if i > 3 else 0), 20 + j * 3
            T(Cl, x, y, 3, 2, '#c8c4b4', 0.8)
    for (x, y, col) in ((5, 20, '#2a3a8a'), (13, 23, '#2a3a8a'), (21, 26, '#c02a22'), (9, 29, '#2a3a8a'), (25, 20, '#2a3a8a')):
        T(Cl, x, y, 3, 2, col, 0.8)
    stroke(Cl, [(20, 25), (25, 25), (25, 28), (20, 28), (20, 25)], '#c02a22', 0.8, skip=0.0)  # a birthday ringed
    Kr = H_KEYRACK
    P.fill(Kr, '#6a4a2a')
    for y in range(0, 32, 4):
        T(Kr, 0, y, 32, 1, '#5a3a20', 0.4)
    text(P, Kr[0] + 4, Kr[3] - 3, 'KEYS', '#e0d0a0', 0.8)
    P.grain(Kr, 0.06)
    Ch = H_CHART
    P.fill(Ch, '#e0c858')
    for y in range(0, 32, 3):
        T(Ch, 0, y, 3, 1, '#3a2a10', 0.7)
    for y in (6, 13, 19):
        T(Ch, 2, y, 6, 1, '#2a2a2a', 0.9)            # pencil lines: whose height, when
    T(Ch, 4, 23, 3, 4, '#c8783a', 0.7)
    Um = H_UMBRELLA
    P.fill(Um, '#1e2430')
    for x in range(0, 24, 6):
        T(Um, x, 0, 1, 32, '#141820', 0.7)
    T(Um, 0, 26, 24, 6, '#6a4a2a')                   # the crook handle's wood
    P.posterize(32)
    return P.save(path, 'T_PeterHall_D')


# ---------------------------------------------------------------------------
# geometry helpers (game frame, metres; front +Z)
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


def flat(m, c, w, h, r, tilt=0.0, lift=0.0, nu=1, nv=1):
    """A flat card facing +Z (game), rolled `tilt` radians in its plane; nu x nv quads (a big one never swims)."""
    ca, sa = math.cos(tilt), math.sin(tilt)
    du = Vector((ca, sa, 0))
    dv = Vector((-sa, ca, 0))
    o = Vector(c) + Vector((0, 0, lift))
    m.grid(lambda u, v: TR(*(o + du * (u - 0.5) * w + dv * (v - 0.5) * h)), nu, nv, r)


def flat_top(m, c, w, d, r, rot=0.0):
    """A card lying flat (facing +Y), w along x, d along z, turned `rot` degrees."""
    a = math.radians(rot)
    ex = Vector((math.cos(a), 0, -math.sin(a)))
    ez = Vector((math.sin(a), 0, math.cos(a)))
    o = Vector(c)
    pts = [o - ex * w / 2 + ez * d / 2, o + ex * w / 2 + ez * d / 2, o + ex * w / 2 - ez * d / 2, o - ex * w / 2 - ez * d / 2]
    m.quad([TR(*p) for p in pts], r)


def frame(m, c, w, h, d, fr, ph, tilt=0.0):
    """A picture frame on the wall centred at c, out of true by `tilt` radians, the print inset."""
    ca, sa = math.cos(tilt), math.sin(tilt)
    cx, cy, cz = c
    t = 0.035 * min(1.0, min(w, h) / 0.25) + 0.012
    for (ox, oy, sw, sh) in ((0, h / 2 - t / 2, w, t), (0, -h / 2 + t / 2, w, t), (-w / 2 + t / 2, 0, t, h - 2 * t), (w / 2 - t / 2, 0, t, h - 2 * t)):
        px, py = ox * ca - oy * sa, ox * sa + oy * ca
        bc = TR(cx + px, cy + py, cz)
        m.box(bc, (sw, d, sh), fr, rot=pk.rot_xyz(0, -math.degrees(tilt), 0), skip=('+y',), by_size=False)
    flat(m, (cx, cy, cz + d * 0.2), w - 2 * t + 0.004, h - 2 * t + 0.004, ph, tilt)


def garment(m, x, y, depth, length, width, thick, r, seed, hood=False, lean=0.0, sleeves=True):
    """A coat hung by its loop from a hook at (x, y) `depth` off the wall, broad side along the wall."""
    pk.garment(m, TR(x, y, depth), length, width, thick, r, seed=seed, yaw=90.0, sleeves=sleeves, flare=0.16, folds=0.6,
               sides=8, sleeve_len=0.58, hood=hood, lean=(lean, -0.03))


# ---------------------------------------------------------------------------
# pieces
# ---------------------------------------------------------------------------

def coat_rack():
    """The hook board, 1.05 m at 1.72 m; coats layered two deep so they overlap like real ones."""
    m = mesh(120)
    bw = 1.05
    box(m, (0, 1.72, 0.012), (bw, 0.1, 0.024), faces(H_VENEER, H_VENEER))
    hooks = [-0.45, -0.27, -0.09, 0.09, 0.27, 0.45]
    for x in hooks:
        cyl(m, (x, 1.72, 0.024), (x, 1.75, 0.075), 0.008, 4, H_HOOK)
        cyl(m, (x, 1.75, 0.075), (x, 1.78, 0.085), 0.008, 4, H_HOOK)
    # back layer: Dana's mac and Peter's donkey jacket, long
    garment(m, -0.42, 1.75, 0.085, 0.98, 0.42, 0.1, H_MAC, 3, lean=0.02)
    garment(m, -0.2, 1.75, 0.13, 0.86, 0.46, 0.11, H_NAVY, 5, lean=-0.03)
    # the two suits, hung by their straps from the middle hooks: box screens front and back as
    # one slab, screens dark (off indoors), the straps looping up over the hook
    for k, (x, y, dz) in enumerate(((0.04, 1.3, 0.11), (0.2, 1.26, 0.15))):
        box(m, (x, y, dz), (0.3, 0.26, 0.12), faces(H_HOUSING, H_HOUSING), rot=4 - k * 7, seed=k)
        flat(m, (x, y, dz + 0.0605), 0.24, 0.2, H_SCREENOFF, tilt=math.radians(0), lift=0.001)
        for sx in (-1, 1):
            m.tube([TR(x + sx * 0.11, y + 0.13, dz - 0.01), TR(x + sx * 0.06, 1.6, dz - 0.03), TR(0.09 if k == 0 else 0.27, 1.76, 0.075)], 0.011, 3, H_WEBBING, caps=False)
        box(m, (x + 0.08, y - 0.16, dz + 0.04), (0.06, 0.07, 0.03), H_BATT)
    # front layer: the kids' coats on the low end, hoods up the wall
    garment(m, 0.3, 1.75, 0.2, 0.5, 0.3, 0.09, H_PINK, 7, hood=True, lean=0.03)
    garment(m, 0.45, 1.75, 0.16, 0.6, 0.34, 0.1, H_RED, 9, hood=True, lean=0.05)
    # a scarf over the end hook, hanging long down the wall
    m.tube([TR(-0.45, 1.79, 0.09), TR(-0.5, 1.6, 0.17), TR(-0.53, 1.25, 0.19)], 0.03, 4, H_SCARF, caps=True)
    m.tube([TR(-0.45, 1.79, 0.09), TR(-0.4, 1.55, 0.2), TR(-0.37, 1.1, 0.23)], 0.03, 4, H_SCARF, caps=True)
    ob = m.to_object('SM_PH_CoatRack', MAT)
    cols = ucx_game('SM_PH_CoatRack', [((0, 1.28, 0.13), (bw, 0.98, 0.26))])
    return ob, cols


def shoe_rack():
    """A slatted two-tier rack 0.8 x 0.34 x 0.27, the family's shoes on it, wellies beside it."""
    m = mesh(140)
    W, H, D = 0.8, 0.34, 0.27
    for x in (-W / 2 + 0.01, W / 2 - 0.01):
        boxb(m, (x, 0, D / 2), (0.02, H - 0.02, D), H_VENEER)
    for y in (0.06, 0.22):
        for k in range(3):
            box(m, (0, y, 0.04 + k * 0.095), (W - 0.04, 0.018, 0.06), H_VENEER, seed=k)
    box(m, (0, H - 0.01, D / 2), (W, 0.02, D), H_VENEER)
    shoes = [  # (x, tier y, length, width, height, colour, yaw jitter, boot)
        (-0.3, 0.07, 0.3, 0.11, 0.11, 0, 4, 0.05), (-0.18, 0.07, 0.3, 0.11, 0.11, 0, -3, 0.05),   # Peter's work boots
        (-0.04, 0.07, 0.26, 0.09, 0.09, 1, 6, 0.09), (0.07, 0.07, 0.26, 0.09, 0.09, 1, -2, 0.09),  # Dana's boots
        (0.2, 0.07, 0.25, 0.09, 0.08, 5, 8, 0.0), (0.31, 0.07, 0.25, 0.09, 0.08, 5, 15, 0.0),
        (-0.3, 0.23, 0.18, 0.07, 0.065, 2, -5, 0.0), (-0.2, 0.23, 0.18, 0.07, 0.065, 2, 9, 0.0),   # Milo's red trainers
        (-0.05, 0.23, 0.16, 0.065, 0.06, 6, 2, 0.0), (0.04, 0.23, 0.16, 0.065, 0.06, 6, -6, 0.0),  # June's pink ones
        (0.2, 0.23, 0.17, 0.07, 0.06, 3, 0, 0.0),
    ]
    for (x, y, ln, wd, ht, c, jit, boot) in shoes:
        pk.shoe(m, TR(x, y + 0.009, 0.13), -90 + jit, ln, wd, ht, sub(H_SHOES, c, 8, 16), H_SOLE, boot=boot)
    # one of June's flung off in front; wellies stood beside the rack
    pk.shoe(m, TR(0.18, 0, 0.42), -40, 0.16, 0.065, 0.06, sub(H_SHOES, 3, 8, 16), H_SOLE, roll=0.9)
    for k, x in enumerate((0.48, 0.58)):
        pk.shoe(m, TR(x, 0, 0.14 + 0.03 * k), -95 + 10 * k, 0.24, 0.09, 0.1, H_RUBBER, H_SOLE, boot=0.2)
    # the umbrella leaned in the corner by the rack
    cyl(m, (-0.47, 0.0, 0.1), (-0.5, 0.82, 0.04), 0.012, 5, H_UMBRELLA, r1=0.035)
    cyl(m, (-0.5, 0.82, 0.04), (-0.5, 0.9, 0.04), 0.008, 4, H_UMBRELLA)
    ob = m.to_object('SM_PH_ShoeRack', MAT)
    cols = ucx_game('SM_PH_ShoeRack', [((0.05, H / 2, D / 2 + 0.02), (W + 0.3, H, D + 0.04))])
    return ob, cols


def radiator():
    """A single-panel radiator 0.9 x 0.52, 0.14-0.66 m up, on two brackets; socks and gloves drying on it."""
    m = mesh(140)
    W, y0, y1, z = 0.9, 0.14, 0.66, 0.065
    box(m, (0, (y0 + y1) / 2, z), (W, y1 - y0, 0.05), faces(H_RADIATOR, (H_RADIATOR[0], H_RADIATOR[1], H_RADIATOR[0] + 6, H_RADIATOR[3]), top=(H_RADIATOR[0], H_RADIATOR[3] - 3, H_RADIATOR[2], H_RADIATOR[3])))
    for x in (-0.32, 0.32):
        box(m, (x, y1 - 0.03, 0.02), (0.04, 0.04, 0.04), H_METAL)
        box(m, (x, y0 + 0.04, 0.02), (0.04, 0.04, 0.04), H_METAL)
    for sx in (-1, 1):
        x = sx * (W / 2 + 0.03)
        cyl(m, (sx * W / 2, y0 + 0.04, z), (x, y0 + 0.04, z), 0.014, 5, H_PIPE)
        cyl(m, (x, y0 + 0.04, z), (x, 0.0, z), 0.012, 5, H_PIPE)
        cyl(m, (x, y0 + 0.04, z), (x, y0 + 0.11, z), 0.02, 6, H_PIPE)          # the valve
        cyl(m, (x, y0 + 0.11, z), (x, y0 + 0.15, z), 0.026, 6, (H_PIPE[0] + 20, H_PIPE[1], H_PIPE[0] + 28, H_PIPE[3]))
    # socks over the top: the front leg hanging down the panel, the foot behind
    socks = [(-0.36, 0, 0.17, 0.05), (-0.27, 0, 0.15, -0.04), (-0.06, 1, 0.2, 0.03), (0.04, 1, 0.19, -0.02),
             (0.22, 2, 0.13, 0.06), (0.3, 2, 0.12, -0.05), (0.39, 3, 0.18, 0.02)]
    for (x, c, ln, tilt) in socks:
        r = sub(H_SOCKS, c, 8, 32)
        flat(m, (x + math.sin(tilt) * ln / 2, y1 + 0.01 - ln / 2, z + 0.03), 0.065, ln, r, tilt=tilt, nv=2)
        box(m, (x, y1 + 0.012, z), (0.068, 0.012, 0.07), r)
        flat(m, (x, y1 - 0.06, z - 0.029), 0.065, 0.12, r, tilt=-tilt)
    # June's gloves laid along the top
    for k, x in enumerate((0.1, 0.16)):
        box(m, (x, y1 + 0.02, z), (0.05, 0.014, 0.08), H_GLOVE, rot=12 - 20 * k)
    ob = m.to_object('SM_PH_Radiator', MAT)
    cols = ucx_game('SM_PH_Radiator', [((0, (y1 + 0.03) / 2, 0.06), (W + 0.1, y1 + 0.03, 0.12))])
    return ob, cols


def phone_table():
    """A teak telephone table 0.48 x 0.3, 0.72 high, splayed legs, a shelf for the directory."""
    m = mesh(140)
    W, D, H = 0.48, 0.3, 0.72
    box(m, (0, H - 0.012, D / 2), (W, 0.024, D), faces(H_VENEER, H_VENEER, top=H_VENEER))
    box(m, (0, H - 0.05, D / 2), (W - 0.06, 0.05, D - 0.05), H_VENEER, skip=('+z',))
    for sx in (-1, 1):
        for sz in (0.05, D - 0.05):
            cyl(m, (sx * (W / 2 - 0.05), H - 0.06, sz), (sx * (W / 2 - 0.02), 0.0, sz + (0.02 if sz > 0.1 else -0.02)), 0.017, 5, H_VENEER, r1=0.011)
    box(m, (0, 0.22, D / 2), (W - 0.07, 0.018, D - 0.06), H_VENEER)
    boxb(m, (-0.07, 0.229, D / 2), (0.24, 0.05, 0.2), faces(H_BOOK, (H_BOOK[0], H_BOOK[1], H_BOOK[0] + 6, H_BOOK[1] + 4), top=H_BOOK), rot=4)
    boxb(m, (0.13, 0.229, D / 2), (0.14, 0.02, 0.2), H_PAPER, rot=-9)
    t = H
    # the phone: a squat body with a raked keypad face, the handset in its cradle
    boxb(m, (-0.07, t, 0.15), (0.2, 0.055, 0.2), faces(H_PHONE, H_PHONE, top=(H_PHONE[0] + 16, H_PHONE[1], H_PHONE[2], H_PHONE[1] + 16)), rot=-8)
    m.quad([TR(-0.15, t + 0.055, 0.24), TR(0.01, t + 0.055, 0.24 + 0.022), TR(0.017, t + 0.085, 0.16), TR(-0.143, t + 0.085, 0.138)],
           (H_PHONE[0], H_PHONE[3] - 16, H_PHONE[0] + 16, H_PHONE[3]))
    box(m, (-0.07, t + 0.1, 0.1), (0.22, 0.035, 0.055), faces(H_PHONE, H_PHONE), rot=-8)
    for sx in (-1, 1):
        box(m, (-0.07 + sx * 0.085, t + 0.088, 0.1 - sx * 0.012), (0.05, 0.03, 0.06), H_PHONE, rot=-8)
    m.tube([TR(-0.16, t + 0.1, 0.1), TR(-0.21, t + 0.06, 0.12), TR(-0.2, t + 0.02, 0.16), TR(-0.17, t + 0.04, 0.2), TR(-0.15, t + 0.04, 0.17)], 0.007, 3, H_FLEX, caps=False)
    m.tube([TR(-0.07, t + 0.02, 0.05), TR(-0.1, t - 0.05, 0.01), TR(-0.12, 0.35, 0.008), TR(-0.12, 0.27, 0.008)], 0.004, 3, H_DARK, caps=False)
    box(m, (-0.12, 0.25, 0.01), (0.07, 0.07, 0.02), H_SWITCH)                       # the wall socket
    # the notepad and its pen, the key bowl with the car keys
    box(m, (0.13, t + 0.009, 0.17), (0.1, 0.018, 0.14), faces(H_PAPER, H_PAPER, top=H_PAPER), rot=12)
    cyl(m, (0.09, t + 0.023, 0.12), (0.18, t + 0.023, 0.2), 0.005, 4, H_DARK)
    cyl(m, (0.17, t, 0.07), (0.17, t + 0.035, 0.07), 0.04, 8, H_BRASS, r1=0.065, caps=False)
    cyl(m, (0.17, t, 0.07), (0.17, t + 0.008, 0.07), 0.04, 8, H_BRASS)
    box(m, (0.16, t + 0.02, 0.07), (0.05, 0.012, 0.022), H_METAL, rot=30)
    box(m, (0.19, t + 0.022, 0.08), (0.03, 0.01, 0.03), H_DARK, rot=-20)
    ob = m.to_object('SM_PH_PhoneTable', MAT)
    cols = ucx_game('SM_PH_PhoneTable', [((0, (H + 0.1) / 2, D / 2), (W, H + 0.1, D))])
    return ob, cols


def hall_mirror():
    """A wood-framed mirror over the phone table (1.22-1.82 m), photos tucked in the frame."""
    m = mesh(140)
    c = (0, 1.52, 0.02)
    frame(m, c, 0.44, 0.6, 0.03, frame_rgn(0), H_MIRROR, tilt=0.012)
    # (each 8 mm clear of the moulding's face and of the one under it: layers closer than that shimmer)
    flat(m, (0.15, 1.28, 0.043), 0.075, 0.1, sub(H_PHOTOS, 2, 32), tilt=0.2)
    flat(m, (0.18, 1.33, 0.051), 0.07, 0.09, sub(H_PHOTOS, 0, 32), tilt=-0.12)
    flat(m, (-0.17, 1.77, 0.043), 0.08, 0.06, (H_CALENDAR[0], H_CALENDAR[3] - 12, H_CALENDAR[2], H_CALENDAR[3]), tilt=-0.15)
    ob = m.to_object('SM_PH_HallMirror', MAT)
    return ob, []


def key_rack():
    """A little board of hooks by the front door (1.42 m), the keys and a torch on it."""
    m = mesh(160)
    box(m, (0, 1.45, 0.01), (0.24, 0.07, 0.02), faces(H_KEYRACK, H_KEYRACK))
    for k, x in enumerate((-0.08, -0.027, 0.027, 0.08)):
        cyl(m, (x, 1.43, 0.02), (x, 1.43, 0.045), 0.004, 3, H_METAL)
        if k != 2:
            box(m, (x, 1.395 - 0.01 * k, 0.04), (0.018, 0.06, 0.004), H_METAL, rot=0)
            box(m, (x, 1.36 - 0.01 * k, 0.04), (0.026, 0.02, 0.008), [H_DARK, H_BRASS, H_PINK, H_RED][k])
    ob = m.to_object('SM_PH_KeyRack', MAT)
    return ob, []


def calendar():
    """The calendar on its nail (centre 1.55 m), a pen hung on a string beside it."""
    m = mesh(140)
    cyl(m, (0, 1.76, 0.0), (0, 1.76, 0.02), 0.003, 3, H_METAL)
    flat(m, (0, 1.56, 0.006), 0.26, 0.38, H_CALENDAR, tilt=0.03, nu=2, nv=3)
    m.tube([TR(0.0, 1.76, 0.015), TR(0.11, 1.55, 0.012), TR(0.14, 1.4, 0.012)], 0.002, 3, H_PAPER, caps=False)
    cyl(m, (0.14, 1.4, 0.014), (0.15, 1.27, 0.014), 0.005, 4, H_DARK)
    ob = m.to_object('SM_PH_Calendar', MAT)
    return ob, []


def hall_photos():
    """Five frames over the radiator (1.35-2.0 m), hung a little out of true."""
    m = mesh(140)
    specs = [  # (x, y, w, h, frame, photo, tilt)
        (-0.34, 1.62, 0.22, 0.28, 1, 1, 0.02),
        (-0.05, 1.68, 0.26, 0.2, 0, 2, -0.015),
        (0.24, 1.6, 0.18, 0.24, 3, 0, 0.03),
        (-0.2, 1.33, 0.2, 0.16, 2, 3, -0.025),
        (0.1, 1.38, 0.16, 0.2, 0, 0, 0.01),
    ]
    for (x, y, w, h, fr, ph, tilt) in specs:
        pr = sub(H_PHOTOS, ph, 32)
        if fr == 0 and ph == 0 and y < 1.5:
            pr = (pr[0] + 8, pr[1] + 4, pr[2] - 8, pr[3] - 4)  # a crop of the school photo: June's face
        frame(m, (x, y, 0.012), w, h, 0.022, frame_rgn(fr), pr, tilt)
    ob = m.to_object('SM_PH_HallPhotos', MAT)
    return ob, []


def kids_drawings():
    """Three crayon drawings taped up at a child's height (0.95-1.3 m), the tape gone yellow."""
    m = mesh(140)
    specs = [(-0.24, 1.1, 0.24, 0.24, 0, 0.06), (0.04, 1.14, 0.22, 0.2, 3, -0.08), (0.27, 1.08, 0.2, 0.2, 2, 0.12)]
    for (x, y, w, h, k, tilt) in specs:
        flat(m, (x, y, 0.007), w, h, sub(H_DRAWINGS, k, 32), tilt=tilt, nu=2, nv=2)
        ca, sa = math.cos(tilt), math.sin(tilt)
        for (ox, oy) in ((-w / 2 + 0.02, h / 2 - 0.01), (w / 2 - 0.02, h / 2 - 0.01)):
            flat(m, (x + ox * ca - oy * sa, y + ox * sa + oy * ca, 0.014), 0.05, 0.018, H_TAPE, tilt=tilt + (0.5 if ox < 0 else -0.5))
    ob = m.to_object('SM_PH_KidsDrawings', MAT)
    return ob, []


def height_chart():
    """A paper growth chart taped up beside the inner door (0.3-1.45 m), pencil marks on it."""
    m = mesh(140)
    flat(m, (0, 0.875, 0.007), 0.09, 1.15, H_CHART, nv=4)
    for y in (0.32, 1.43):
        flat(m, (0, y, 0.014), 0.07, 0.02, H_TAPE)
    ob = m.to_object('SM_PH_HeightChart', MAT)
    return ob, []


def hall_clock():
    """A round wall clock high over the kids' drawings (1.86 m), its glass catching the lamp."""
    m = mesh(200)
    cyl(m, (0, 1.86, 0.0), (0, 1.86, 0.045), 0.14, 12, frame_rgn(2), cap_r=H_CLOCK)
    cyl(m, (0, 1.86, 0.045), (0, 1.86, 0.05), 0.14, 12, frame_rgn(1), r1=0.125, caps=False)
    ob = m.to_object('SM_PH_HallClock', MAT)
    return ob, []


SWITCH_Y = 1.31


def switch_plate():
    """A light switch at SWITCH_Y on its pattress (pivot on the wall below it, at the floor)."""
    m = mesh(400)
    box(m, (0, SWITCH_Y, 0.006), (0.086, 0.086, 0.012), faces(H_SWITCH, H_SWITCH))
    box(m, (0, SWITCH_Y + 0.006, 0.014), (0.024, 0.032, 0.006), (H_SWITCH[0] + 5, H_SWITCH[1] + 4, H_SWITCH[0] + 11, H_SWITCH[1] + 12))
    ob = m.to_object('SM_PH_SwitchPlate', MAT)
    return ob, []


def doormat():
    """A coir mat 0.7 x 0.42, 1 cm thick (no collision: Leah walks on it)."""
    m = mesh(90)
    boxb(m, (0, 0, 0), (0.7, 0.01, 0.42), faces((H_MAT[0], H_MAT[1], H_MAT[2], H_MAT[1] + 2), (H_MAT[0], H_MAT[1], H_MAT[2], H_MAT[1] + 2), top=H_MAT))
    ob = m.to_object('SM_PH_Doormat', MAT)
    return ob, []


MAT = None


def main():
    global MAT
    bpy.ops.wm.read_factory_settings(use_empty=True)
    img = paint_hall(ATLAS_H)
    MAT = pk.make_material('M_PeterHall', img)
    builders = [coat_rack, shoe_rack, radiator, phone_table, hall_mirror, key_rack, calendar, hall_photos, hall_clock, kids_drawings, height_chart, switch_plate, doormat]
    built = [b() for b in builders]
    for ob, cols in built:
        for c in cols:
            c.hide_render = True
    for ob, cols in built:
        if ob.name in ('SM_PH_SwitchPlate', 'SM_PH_Doormat', 'SM_PH_HeightChart'):
            pk.white_col(ob)
        else:
            planes = () if ob.name in ('SM_PH_HallMirror', 'SM_PH_Calendar', 'SM_PH_HallPhotos', 'SM_PH_HallClock', 'SM_PH_KidsDrawings', 'SM_PH_KeyRack') else ((0.0, 1),)
            pk.bake_ao(ob, planes=planes, samples=24, distance=0.2, strength=0.7, lift=0.32)
    total = 0
    for ob, cols in built:
        objs = [ob, *cols]
        for c in cols:
            c.hide_render = False
        tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
        total += tris
        print(f'{ob.name}: {tris} tris, {len(cols)} UCX')
        shop.export_glb(os.path.join(ROOT, f'public/assets/models/props/{ob.name}.glb'), objs)
        pk.export_fbx(os.path.join(ROOT, f'art/export/unreal/props/{ob.name}.fbx'), objs, ob.name, empties=False)
    print(f'total {total} tris')
    img.filepath = '//../textures/T_PeterHall_D.png'
    os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art/source/SM_PeterHall.blend'), relative_remap=True)


if __name__ == '__main__':
    main()
