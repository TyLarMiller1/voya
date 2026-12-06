"""
Okoye's Repair, the clutter: eighteen years of sets and suits in a room built for half as
many (scene 1.2; the shop returns in 2.3 and 2.5).

    <blender python> art/props/build_shop_clutter.py

The shop's shell, counter, shelving and bench are build_okoye_shop.py (T_OkoyeShop_D). This
script fills it: one more 256 px atlas, T_ShopClutter_D (M_ShopClutter), drawn at twice the
shell's density (128 texels/m) because the clutter is what the eye lands on, so the whole
dressing adds one draw call. Every piece is an SM_ static mesh, pivot at the base centre (wall
pieces: the bottom centre of their back, against the wall), front +Z in the game's frame
(Blender -Y), UCX_ boxes hugging what can be touched, AO baked to vertex colour:

  SM_DeadSetStack_A     four dead sets stacked by the door, each with its repair ticket on a
                        string, the top one's back off and its chassis showing, a flex coiled on top
  SM_DeadSetStack_B     three sets and a carton in the window corner, a dust sheet half off
  SM_PartsCabinet       a steel cabinet of small drawers (labels in Okoye's capitals); on it the
                        tea: a chrome kettle, four mugs (one chipped, one with the spoon left
                        in), the caddy, a milk bottle, the sugar bag on a tin tray
  SM_ManualShelf        a wall shelf of Halcyon service manuals in their ring binders, the
                        newest white, the oldest yellowed, two lying flat, a box file
  SM_WireSpools         a rod of wire reels on wall brackets, three hooks of coiled flex under it
  SM_SolderStation      the soldering station on the bench: the base and its dial, the iron in
                        its coiled stand, the wet sponge, a reel of solder, helping hands with a
                        magnifier, the desoldering pump
  SM_SuitRack           (replaces the round-1 rack, same asset id) a 2.4 m rail of suits waiting:
                        five chest-and-back units hung by their harness from hangers, each with a
                        paper ticket on a string, one screen out of its housing on wires
  SM_TicketLine         a string across the staff side under the ceiling, tickets pegged along
                        it like washing: the jobs nobody came back for
  SM_HalcyonPoster      the Halcyon compliance poster every shop must show, and the licence
  SM_CeilingHang        ceiling hooks: coils of flex, a chassis hung up out of the way by a wire
  SM_ShopFloorClutter   the staff side's floor: cartons, a chassis, a crate of valves, a coil

Coordinates as build_okoye_shop.py (TR: three.js x, y, z -> Blender x, -z, y). Placements:
src/data/sets.json set `okoye_shop`. Writes art/textures/T_ShopClutter_D.png,
public/assets/models/props/SM_*.glb, art/export/unreal/props/SM_*.fbx (read back by
charkit.assert_fbx_unreal_prop) and art/source/SM_ShopClutter.blend.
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
Q_TV_A = (0, 224, 32, 256)          # a teak console set: dark screen, two knobs, a grille
Q_TV_B = (32, 224, 64, 256)         # a cream portable
Q_TV_C = (64, 224, 96, 256)         # a grey rental set, its screen cracked
Q_TV_D = (96, 224, 128, 256)        # a black portable, the tube gone milky
Q_TVBACK = (128, 224, 160, 256)     # a vented back panel, its maker's label
Q_CHASSIS = (160, 224, 192, 256)    # a chassis: valves, a board, the tube's neck
Q_WOOD = (192, 224, 224, 256)       # teak veneer, lifting at the edges
Q_CREAM = (224, 224, 256, 256)      # cream plastic gone nicotine
Q_GREYP = (0, 192, 32, 224)
Q_BLACKP = (32, 192, 64, 224)
Q_DRAWERS = (64, 192, 128, 224)     # parts drawers: 8 x 4, labels
Q_STEEL = (128, 192, 160, 224)
Q_CARTON = (160, 192, 192, 224)
Q_CARTON2 = (192, 192, 224, 224)    # a carton with the Halcyon stamp
Q_DUST = (224, 192, 256, 224)       # a dust sheet
Q_SPINES = (0, 160, 64, 192)        # binder spines, 8 px each: HALCYON SERVICE, years
Q_SPINES2 = (64, 160, 128, 192)     # older manuals, yellowed, a box file
Q_POSTER = (128, 128, 192, 192)     # the Halcyon compliance poster
Q_LICENCE = (192, 160, 224, 192)    # the licence in its frame
Q_TICKETS = (224, 160, 256, 192)    # repair tickets: 4 x 2, 8 x 16 each
Q_SPOOL = (0, 128, 64, 160)         # wire colours (8 px each) for the reels and coils
Q_KETTLE = (64, 128, 96, 160)
Q_MUGS = (96, 128, 128, 160)        # four mugs, 8 px each
Q_HOUSING = (0, 96, 32, 128)        # suit housing plastic, beige, grimed
Q_SCR_DARK = (32, 96, 64, 128)
Q_SCR_CRACK = (64, 96, 96, 128)
Q_SCR_OUT = (96, 96, 128, 128)      # a housing with the screen out: the tube's neck, wires
Q_WEB = (128, 96, 160, 128)         # harness webbing
Q_SUITBACK = (160, 96, 192, 128)    # a back unit: vents, the Halcyon sticker
Q_TAGS = (192, 64, 256, 128)        # suit tickets: 4 x 2, 16 x 32 each, names in biro
Q_SOLDER = (0, 64, 32, 96)          # the station's face: dial, lamp, the iron's grip
Q_SPONGE = (32, 64, 48, 80)
Q_BRASS = (48, 64, 64, 80)
Q_METAL = (32, 80, 64, 96)
Q_CABLE = (64, 64, 96, 96)
Q_RED = (96, 64, 112, 80)
Q_BLUE = (112, 64, 128, 80)
Q_DARK = (96, 80, 128, 96)
Q_GLASS = (128, 64, 160, 96)
Q_TEA = (160, 64, 192, 96)          # the caddy, the milk bottle's label, the sugar bag
Q_TRAY = (0, 0, 64, 32)             # a tin tray, a brewery's name worn off
Q_SHELF = (64, 32, 128, 64)         # painted shelf board
Q_STRING = (64, 24, 128, 32)
Q_FLEX = (64, 0, 128, 24)
Q_LABELS = (128, 0, 192, 64)        # box labels: VALVES, FUSES, BELTS, EHT
Q_WALLBOARD = (192, 0, 256, 64)     # the spools' backboard: painted ply, pencilled sizes


def P_text(P, x, y, s, col, k=1.0):
    text(P, x, y, s, col, k)


def paint(path):
    P = pk.Paint(N, seed=77)
    rng = P.rng

    def R(r, x0, y0, x1, y1, col, k=1.0):
        rect(P, r[0] + x0, r[1] + y0, r[0] + x1, r[1] + y1, col, k)

    def tv(r, cab, bez, scr, knob='#1a1816', crack=False, milky=False, portable=False):
        P.fill(r, cab)
        P.grain(r, 0.05)
        P.mottle(r, 6, 0.06)
        if portable:
            R(r, 3, 6, 29, 29, bez)
            R(r, 5, 8, 27, 27, scr)
            R(r, 6, 24, 11, 25, '#5a6662')
            for x in range(4, 28, 2):
                R(r, x, 2, x + 1, 5, '#121110')
            R(r, 24, 1, 28, 5, knob)
        else:
            R(r, 2, 6, 22, 29, bez)
            R(r, 3, 7, 21, 28, scr)
            R(r, 4, 24, 9, 25, '#5a6662')
            R(r, 4, 22, 5, 24, '#4a5652')
            for yy in (21, 14):
                R(r, 24, yy, 29, yy + 5, knob)
                R(r, 26, yy + 1, 27, yy + 3, '#8a8578')
            for yy in range(6, 12, 2):
                R(r, 23, yy, 30, yy + 1, '#121110')
            R(r, 2, 1, 30, 4, '#141210')
        if crack:
            cx, cy = r[0] + 14, r[1] + 18
            for a in (0.4, 1.3, 2.4, 3.6, 5.0):
                P.line((0, 0, N, N), (cx, cy), (cx + 9 * math.cos(a), cy + 7 * math.sin(a)), 0.7, '#9aa8a4')
        if milky:
            R(r, 5, 9, 19, 26, '#4a5450', 0.6)
        P.stain(r, rng.random() * 32, rng.random() * 8 + 2, 4, 2, '#2a2418', k=0.3)

    tv(Q_TV_A, '#4a3222', '#18140f', '#1a2220')
    tv(Q_TV_B, '#b0a68a', '#2a2824', '#1e2624', knob='#6a6458', portable=True)
    tv(Q_TV_C, '#5c5e58', '#222322', '#1c2422', crack=True)
    tv(Q_TV_D, '#1e1e1c', '#121212', '#2a302e', knob='#4a4a46', milky=True, portable=True)
    # backs: louvres, a label with the maker's name, a warning in red
    P.fill(Q_TVBACK, '#3a3630')
    for y in range(4, 28, 3):
        R(Q_TVBACK, 4, y, 28, y + 1, '#141210')
    R(Q_TVBACK, 9, 12, 23, 19, '#c8bc98')
    R(Q_TVBACK, 10, 17, 22, 18, '#7a2a20')
    for y in (13, 15):
        R(Q_TVBACK, 10, y, 21, y + 1, '#5a5448')
    P.grain(Q_TVBACK, 0.08)
    # a chassis: the board green-brown, valves in a row, the tube's neck, a wire loom
    P.fill(Q_CHASSIS, '#5a5e50')
    R(Q_CHASSIS, 2, 2, 30, 18, '#3a4430')
    for x in range(4, 28, 5):
        R(Q_CHASSIS, x, 18, x + 3, 27, '#6a7468')
        R(Q_CHASSIS, x + 1, 22, x + 2, 26, '#c8d0c4')
    for _ in range(24):
        x, y = int(rng.integers(3, 29)), int(rng.integers(3, 17))
        R(Q_CHASSIS, x, y, x + int(rng.integers(1, 3)), y + 1, ('#a03a2a', '#c8b060', '#2a3a6a', '#d8d0b8')[int(rng.integers(0, 4))])
    R(Q_CHASSIS, 12, 6, 20, 14, '#1a1a1a')
    P.grain(Q_CHASSIS, 0.08)
    # veneer, plastics, steel
    P.fill(Q_WOOD, '#5a3a24')
    for x in range(32):
        P.reg(Q_WOOD)[:, x] *= 0.86 + 0.24 * math.sin(x * 0.9 + 1.4 * math.sin(x * 0.17)) ** 2
    P.grain(Q_WOOD, 0.06, run=3)
    R(Q_WOOD, 0, 30, 32, 32, '#8a6a4a', 0.6)
    P.fill(Q_CREAM, '#b0a284')
    P.mottle(Q_CREAM, 6, 0.08)
    P.grain(Q_CREAM, 0.04)
    P.fill(Q_GREYP, '#6a6a62')
    P.mottle(Q_GREYP, 6, 0.06)
    P.fill(Q_BLACKP, '#242422')
    P.grain(Q_BLACKP, 0.08)
    P.fill(Q_STEEL, '#6e726c')
    P.mottle(Q_STEEL, 5, 0.08)
    P.grain(Q_STEEL, 0.05)
    for _ in range(5):
        P.stain(Q_STEEL, rng.random() * 32, rng.random() * 32, 2, 2, '#5a4430', k=0.4)
    # parts drawers: 8 x 4 grey fronts, a white label each in Okoye's capitals, brass pulls
    P.fill(Q_DRAWERS, '#5e625c')
    for j in range(4):
        for i in range(8):
            x0, y0 = i * 8, j * 8
            R(Q_DRAWERS, x0, y0, x0 + 8, y0 + 1, '#2a2c28')
            R(Q_DRAWERS, x0, y0, x0 + 1, y0 + 8, '#2a2c28')
            R(Q_DRAWERS, x0 + 2, y0 + 4, x0 + 7, y0 + 7, '#d0c8b0' if (i + j) % 5 else '#c8a878')
            R(Q_DRAWERS, x0 + 3, y0 + 5, x0 + 2 + int(rng.integers(2, 5)), y0 + 6, '#3a3a3a')
            R(Q_DRAWERS, x0 + 3, y0 + 2, x0 + 6, y0 + 3, '#8a7440')
    P.grain(Q_DRAWERS, 0.05)
    # cartons
    for r, stamp in ((Q_CARTON, None), (Q_CARTON2, '#6a2a20')):
        P.fill(r, '#8a7250')
        P.mottle(r, 6, 0.08)
        P.grain(r, 0.07)
        R(r, 0, 13, 32, 18, '#a89a74', 0.85)
        if stamp:
            R(r, 6, 22, 26, 30, stamp, 0.0)
            P_text(P, r[0] + 4, r[1] + 29, 'HALCY', stamp, 0.8)
            R(r, 4, 21, 27, 22, stamp, 0.8)
        else:
            P_text(P, r[0] + 3, r[1] + 10, 'FRAGILE', '#6a2a20', 0.7)
    P.fill(Q_DUST, '#9a9484')
    P.mottle(Q_DUST, 8, 0.1, steps=4)
    P.grain(Q_DUST, 0.06)
    for _ in range(4):
        P.stain(Q_DUST, rng.random() * 32, rng.random() * 32, 4, 3, '#6a6050', k=0.3)
    # binder spines: HALCYON SERVICE MANUAL, a year, the colour of the year's edition
    P.fill(Q_SPINES, '#c8c4b4')
    cols = ['#d4d0c0', '#3a4a6a', '#d4d0c0', '#c8b890', '#3a4a6a', '#d4d0c0', '#7a2a24', '#c8c0a4']
    for i, c in enumerate(cols):
        x0 = i * 8
        R(Q_SPINES, x0, 0, x0 + 8, 32, c)
        R(Q_SPINES, x0, 0, x0 + 1, 32, '#2a2a28', 0.5)
        R(Q_SPINES, x0 + 2, 18, x0 + 7, 27, '#e8e4d8')
        R(Q_SPINES, x0 + 3, 25, x0 + 6, 26, '#3a5a8a')     # the Halcyon mark
        R(Q_SPINES, x0 + 3, 20, x0 + 6, 21, '#3a3a3a')
        R(Q_SPINES, x0 + 3, 8, x0 + 6, 10, '#9a9a90')      # the finger hole
        R(Q_SPINES, x0 + 4, 9, x0 + 5, 10, '#1a1a18')
    P.grain(Q_SPINES, 0.05)
    P.fill(Q_SPINES2, '#a89a70')
    cols2 = ['#a89a70', '#8a7a50', '#4a3a2a', '#b0a47c', '#6a5a3a', '#9a8a5a', '#a09068', '#3a3a34']
    for i, c in enumerate(cols2):
        x0 = i * 8
        R(Q_SPINES2, x0, 0, x0 + 8, 32, c)
        R(Q_SPINES2, x0, 0, x0 + 1, 32, '#2a2418', 0.5)
        R(Q_SPINES2, x0 + 2, 20, x0 + 7, 26, '#d0c8a8', 0.8)
        R(Q_SPINES2, x0 + 3, 22, x0 + 6, 23, '#4a3a2a')
    P.mottle(Q_SPINES2, 6, 0.1)
    P.grain(Q_SPINES2, 0.06)
    # the compliance poster: the Halcyon sunburst over a suited family, CERTIFIED SUIT SERVICE,
    # a licence number, small print
    P.fill(Q_POSTER, '#d0c8b0')
    R(Q_POSTER, 2, 2, 62, 62, '#3a4a6a')
    R(Q_POSTER, 4, 4, 60, 60, '#c8c0a6')
    for a in range(0, 180, 15):
        ca, sa = math.cos(math.radians(a)), math.sin(math.radians(a))
        P.line(Q_POSTER, (32 + 6 * ca, 42 + 6 * sa), (32 + 20 * ca, 42 + 20 * sa), 0.8, '#c8a040')
    R(Q_POSTER, 27, 40, 37, 46, '#c8a040')
    for x, h in ((20, 30), (32, 32), (44, 24)):                       # the family, suits on
        R(Q_POSTER, x - 4, 14, x + 4, h, '#3a4a6a')
        R(Q_POSTER, x - 3, 18, x + 3, h - 4, '#9aa8b0')
        R(Q_POSTER, x - 2, h, x + 2, h + 4, '#a08060')
    P_text(P, Q_POSTER[0] + 8, Q_POSTER[1] + 11, 'CERTIFIED', '#2a3a5a')
    P_text(P, Q_POSTER[0] + 8, Q_POSTER[1] + 60, 'HALCYON', '#2a3a5a')
    for y in (6, 8):
        R(Q_POSTER, 8, y, 56, y + 1, '#6a6a6a', 0.7)
    P.stain(Q_POSTER, 50, 54, 6, 5, '#a89a70', k=0.3)
    P.grain(Q_POSTER, 0.04)
    P.fill(Q_LICENCE, '#3a2a1c')
    R(Q_LICENCE, 3, 3, 29, 29, '#d4ccb4')
    R(Q_LICENCE, 6, 22, 26, 25, '#3a4a6a')
    for y in range(8, 20, 3):
        R(Q_LICENCE, 6, y, 26 - int(rng.integers(0, 6)), y + 1, '#5a5a5a')
    R(Q_LICENCE, 20, 5, 25, 9, '#a03a2a')
    # repair tickets, 8 x 16: buff card, a number in red, a line of biro, the string's eyelet
    for i in range(8):
        x0, y0 = Q_TICKETS[0] + (i % 4) * 8, Q_TICKETS[1] + (i // 4) * 16
        c = ('#c8b488', '#d0c4a0', '#b8a478', '#c4b890')[i % 4]
        rect(P, x0, y0, x0 + 8, y0 + 16, c)
        rect(P, x0 + 3, y0 + 13, x0 + 5, y0 + 14, '#3a3226')
        rect(P, x0 + 1, y0 + 9, x0 + 7, y0 + 11, '#8a2a20', 0.85)
        for y in (4, 6):
            rect(P, x0 + 1, y0 + y, x0 + 2 + int(rng.integers(3, 6)), y0 + y + 1, '#2c3450', 0.8)
        rect(P, x0, y0, x0 + 8, y0 + 1, '#6a5a3a', 0.5)
    # wire: eight insulation colours, 8 px each, a light stripe down each
    for i, c in enumerate(('#8a2a20', '#1e1e1c', '#b8982a', '#3a6a3a', '#2a3a6a', '#c8c4b4', '#6a4a2a', '#7a7a74')):
        x0 = Q_SPOOL[0] + i * 8
        rect(P, x0, Q_SPOOL[1], x0 + 8, Q_SPOOL[3], c)
        rect(P, x0, Q_SPOOL[1], x0 + 8, Q_SPOOL[3], '#ffffff', 0.0)
        for y in range(Q_SPOOL[1], Q_SPOOL[3], 2):
            rect(P, x0, y, x0 + 8, y + 1, '#000000', 0.18)
        rect(P, x0 + 2, Q_SPOOL[1], x0 + 3, Q_SPOOL[3], '#ffffff', 0.18)
    # kettle: chrome with the room in it, the black handle, a limescale tide line
    P.fill(Q_KETTLE, '#9a9a94')
    for x in range(32):
        P.reg(Q_KETTLE)[:, x] *= 0.75 + 0.45 * math.sin(x / 32 * 6.283 * 2) ** 2
    R(Q_KETTLE, 0, 24, 32, 32, '#2a2a28')
    R(Q_KETTLE, 0, 6, 32, 7, '#c8c4b0', 0.6)
    P.grain(Q_KETTLE, 0.05)
    # mugs: brown glaze, cream with a chip, green stripes, a mustard one gone crazed
    for i, (c, s) in enumerate((('#5a3a24', None), ('#c8c0a8', '#8a2a20'), ('#4a6a4a', '#d0c8b0'), ('#a8883a', None))):
        x0 = Q_MUGS[0] + i * 8
        rect(P, x0, Q_MUGS[1], x0 + 8, Q_MUGS[3], c)
        if s:
            for y in range(Q_MUGS[1] + 6, Q_MUGS[3], 8):
                rect(P, x0, y, x0 + 8, y + 2, s)
        rect(P, x0, Q_MUGS[3] - 3, x0 + 8, Q_MUGS[3], '#3a2a1a')         # tea stain inside the rim
    rect(P, Q_MUGS[0] + 10, Q_MUGS[3] - 4, Q_MUGS[0] + 12, Q_MUGS[3], '#8a8270')   # the chip
    P.grain(Q_MUGS, 0.05)
    # suits: housing plastic, dark glass, cracked glass, a housing with its screen out
    P.fill(Q_HOUSING, '#aca690')
    P.mottle(Q_HOUSING, 6, 0.08)
    P.grain(Q_HOUSING, 0.05)
    R(Q_HOUSING, 0, 0, 32, 3, '#6a6454', 0.6)
    for _ in range(4):
        P.stain(Q_HOUSING, rng.random() * 32, rng.random() * 32, 3, 2, '#5a5440', k=0.35)
    P.fill(Q_SCR_DARK, '#9a9480')
    R(Q_SCR_DARK, 3, 3, 29, 29, '#141a18')
    R(Q_SCR_DARK, 5, 24, 11, 26, '#3a4644')
    R(Q_SCR_DARK, 24, 1, 28, 3, '#3a1a14')
    P.reg(Q_SCR_CRACK)[:] = P.reg(Q_SCR_DARK)
    cx, cy = Q_SCR_CRACK[0] + 20, Q_SCR_CRACK[1] + 18
    for a in (0.3, 1.2, 2.2, 3.1, 4.4, 5.5):
        P.line((0, 0, N, N), (cx, cy), (cx + 12 * math.cos(a), cy + 10 * math.sin(a)), 0.8, '#a8b4b0')
    R(Q_SCR_CRACK, 6, 8, 20, 11, '#c8bc94', 0.9)                       # tape across it
    P.fill(Q_SCR_OUT, '#9a9480')
    R(Q_SCR_OUT, 3, 3, 29, 29, '#0e0e0e')
    R(Q_SCR_OUT, 12, 10, 20, 20, '#4a5250')
    for (x, c) in ((6, '#8a2a20'), (9, '#b8982a'), (23, '#2a3a6a'), (26, '#c8c4b4')):
        P.line((0, 0, N, N), (Q_SCR_OUT[0] + x, Q_SCR_OUT[1] + 4), (Q_SCR_OUT[0] + 16, Q_SCR_OUT[1] + 15), 1.0, c)
    P.fill(Q_WEB, '#3e4036')
    P.stripes(Q_WEB, 4, 1, '#2a2c24', 0.6, axis=1)
    P.grain(Q_WEB, 0.1)
    P.fill(Q_SUITBACK, '#a49e88')
    for y in range(6, 26, 3):
        R(Q_SUITBACK, 6, y, 26, y + 1, '#3a3830')
    R(Q_SUITBACK, 20, 26, 30, 31, '#3a4a6a')                           # the Halcyon sticker
    R(Q_SUITBACK, 22, 28, 28, 29, '#c8a040')
    P.grain(Q_SUITBACK, 0.05)
    # suit tickets, 16 x 32: the customer's name, the fault, a date, a price ringed
    for i in range(8):
        x0, y0 = Q_TAGS[0] + (i % 4) * 16, Q_TAGS[1] + (i // 4) * 32
        rect(P, x0, y0, x0 + 16, y0 + 32, ('#cdbf98', '#c4b48c', '#d4caa8', '#bcae84')[i % 4])
        rect(P, x0 + 7, y0 + 28, x0 + 9, y0 + 30, '#3a3226')
        rect(P, x0 + 2, y0 + 23, x0 + 14, y0 + 25, '#8a2a20', 0.8)
        for y in range(6, 21, 3):
            rect(P, x0 + 2, y0 + y, x0 + 3 + int(rng.integers(6, 12)), y0 + y + 1, '#2c3450', 0.75)
        rect(P, x0 + 9, y0 + 2, x0 + 14, y0 + 5, '#8a2a20', 0.4)
    # the soldering station: a grey box, a dial with its scale, the lamp, the iron's grip
    P.fill(Q_SOLDER, '#4a4c48')
    R(Q_SOLDER, 4, 10, 20, 26, '#1e1e1c')
    for a in range(-120, 121, 30):
        ca, sa = math.cos(math.radians(a + 90)), math.sin(math.radians(a + 90))
        rect(P, Q_SOLDER[0] + 12 + int(7 * ca), Q_SOLDER[1] + 18 + int(7 * sa), Q_SOLDER[0] + 13 + int(7 * ca), Q_SOLDER[1] + 19 + int(7 * sa), '#c8c4b0')
    R(Q_SOLDER, 11, 17, 14, 20, '#8a8a84')
    R(Q_SOLDER, 24, 18, 27, 21, '#a02a18')
    R(Q_SOLDER, 2, 2, 30, 6, '#2a2a28')
    P.grain(Q_SOLDER, 0.05)
    P.fill(Q_SPONGE, '#a08a3a')
    P.grain(Q_SPONGE, 0.3)
    P.fill(Q_BRASS, '#8a7440')
    P.grain(Q_BRASS, 0.15)
    P.fill(Q_METAL, '#8a8c86')
    P.grain(Q_METAL, 0.1)
    P.fill(Q_CABLE, '#222220')
    P.stripes(Q_CABLE, 3, 1, '#3a3a36', 0.8, axis=1)
    P.fill(Q_RED, '#8a2a20')
    P.fill(Q_BLUE, '#2a3a5a')
    P.fill(Q_DARK, '#161614')
    P.fill(Q_GLASS, '#6a7a7a')
    R(Q_GLASS, 6, 18, 14, 22, '#a8b8b8')
    # tea: the caddy (red and gold), the milk bottle's foil and label, the sugar bag
    P.fill(Q_TEA, '#7a2420')
    R(Q_TEA, 0, 20, 16, 24, '#c8a040')
    R(Q_TEA, 16, 0, 32, 32, '#d8d4c8')
    R(Q_TEA, 16, 26, 32, 32, '#b8b0a0')
    R(Q_TEA, 18, 10, 30, 16, '#3a5a8a')
    R(Q_TEA, 0, 0, 16, 10, '#d0c8b8')
    R(Q_TEA, 2, 3, 14, 6, '#3a6a8a')
    P.grain(Q_TEA, 0.05)
    P.fill(Q_TRAY, '#6a6458')
    R(Q_TRAY, 4, 4, 60, 28, '#7a2a24')
    R(Q_TRAY, 8, 8, 56, 24, '#5a5246')
    P_text(P, Q_TRAY[0] + 14, Q_TRAY[1] + 19, 'ALE', '#a08a4a', 0.5)
    P.mottle(Q_TRAY, 6, 0.12)
    P.grain(Q_TRAY, 0.06)
    P.fill(Q_SHELF, '#5a4a36')
    P.grain(Q_SHELF, 0.08, run=4)
    R(Q_SHELF, 0, 30, 64, 32, '#7a6a4c', 0.6)
    P.fill(Q_STRING, '#8a7a5a')
    P.grain(Q_STRING, 0.2)
    P.fill(Q_FLEX, '#2a2a28')
    P.stripes(Q_FLEX, 3, 1, '#6a6a64', 0.5)
    # box labels
    P.fill(Q_LABELS, '#8a7454')
    P.grain(Q_LABELS, 0.07)
    for i, (word, col) in enumerate((('VALVES', '#2a2a2a'), ('FUSES', '#7a2a20'), ('BELTS', '#2a2a2a'), ('EHT', '#7a2a20'))):
        y0 = Q_LABELS[1] + 4 + i * 15
        rect(P, Q_LABELS[0] + 4, y0, Q_LABELS[0] + 60, y0 + 11, '#cdc4a8')
        P_text(P, Q_LABELS[0] + 8, y0 + 8, word, col)
    # the spools' backboard: ply painted green once, pencilled wire gauges
    P.fill(Q_WALLBOARD, '#4a5444')
    P.mottle(Q_WALLBOARD, 8, 0.08)
    P.grain(Q_WALLBOARD, 0.06, run=3)
    for i in range(5):
        P_text(P, Q_WALLBOARD[0] + 4 + i * 12, Q_WALLBOARD[1] + 10, ('7', '16', '24', '32', '50')[i], '#2a2a26', 0.7)
    P.posterize(48)
    return P.save(path, 'T_ShopClutter_D')


# ---------------------------------------------------------------------------
# geometry
# ---------------------------------------------------------------------------

def mesh():
    return pk.PMesh(atlas=N, density=128)


def box(m, c, s, r, rot=0.0, by_size=False, seed=0, skip=()):
    shop.box3(m, c, s, r, rot=rot, by_size=by_size, seed=seed, skip=skip)


def boxb(m, base, s, r, **kw):
    box(m, (base[0], base[1] + s[1] / 2, base[2]), s, r, **kw)


def cyl(m, p0, p1, rad, sides, r, **kw):
    m.cyl(TR(*p0), TR(*p1), rad, sides, r, **kw)


def faces(front, side, top=None, back=None):
    """A face dict for box(): front is the game's +Z (Blender -Y)."""
    return {'-y': front, '+y': back or side, '+x': side, '-x': side, '+z': top or side, '-z': side}


def ticket(m, x, y, z, k=0, rot=0.0):
    """A repair ticket hanging on a string from (x, y, z): 6 x 11 cm, turned rot degrees about Y."""
    i = k % 8
    r = (Q_TICKETS[0] + (i % 4) * 8, Q_TICKETS[1] + (i // 4) * 16, Q_TICKETS[0] + (i % 4) * 8 + 8, Q_TICKETS[1] + (i // 4) * 16 + 16)
    a = math.radians(rot)
    ux, uz = math.cos(a) * 0.03, -math.sin(a) * 0.03
    top = y - 0.04
    m.quad([TR(x - ux, top - 0.11, z - uz), TR(x + ux, top - 0.11, z + uz), TR(x + ux, top, z + uz), TR(x - ux, top, z - uz)], r)
    m.quad([TR(x + ux, top - 0.11, z + uz), TR(x - ux, top - 0.11, z - uz), TR(x - ux, top, z - uz), TR(x + ux, top, z + uz)], r)
    m.tube([TR(x, y, z), TR(x, top + 0.002, z)], 0.0018, 3, Q_STRING, caps=False)


def dead_set(m, base, w, h, d, face, side, rot=0.0, back_off=False, tag=None, seed=0):
    """A dead set standing on `base`: cabinet, its face to +Z (game), an optional ticket on its corner."""
    back = Q_CHASSIS if back_off else Q_TVBACK
    boxb(m, base, (w, h, d), faces(face, side, back=back), rot=rot, seed=seed)
    if tag is not None:
        a = math.radians(rot)
        cx = base[0] + math.cos(a) * (w / 2 - 0.03) + math.sin(a) * (d / 2 + 0.01)
        cz = base[2] - math.sin(a) * (w / 2 - 0.03) + math.cos(a) * (d / 2 + 0.01)
        ticket(m, cx, base[1] + h - 0.005, cz, tag, rot + 8)


def flex_coil(m, c, r0, n=3, reg=Q_FLEX, tube=0.008):
    for k in range(n):
        pts = [TR(c[0] + (r0 - 0.008 * k) * math.cos(t * 6.283 / 10), c[1] + tube * (2 * k + 1), c[2] + (r0 - 0.008 * k) * math.sin(t * 6.283 / 10)) for t in range(11)]
        m.tube(pts, tube, 4, reg, caps=False)


def dead_set_stack_a():
    m = mesh()
    dead_set(m, (0, 0, 0), 0.6, 0.5, 0.52, Q_TV_A, Q_WOOD, rot=2, tag=0, seed=1)
    dead_set(m, (0.02, 0.5, -0.02), 0.5, 0.4, 0.44, Q_TV_C, Q_GREYP, rot=-5, tag=3, seed=2)
    dead_set(m, (-0.03, 0.9, 0.01), 0.42, 0.34, 0.38, Q_TV_B, Q_CREAM, rot=7, seed=3)
    dead_set(m, (0.0, 1.24, -0.03), 0.34, 0.26, 0.3, Q_TV_D, Q_BLACKP, rot=-11, back_off=True, tag=5, seed=4)
    flex_coil(m, (0.06, 1.5, -0.02), 0.09)
    m.tube([TR(-0.15, 1.3, -0.2), TR(-0.28, 1.0, -0.26), TR(-0.3, 0.6, -0.24), TR(-0.25, 0.02, -0.2)], 0.006, 4, Q_CABLE, caps=False)
    ob = m.to_object('SM_DeadSetStack_A', MAT)
    cols = ucx_game('SM_DeadSetStack_A', [((0, 0.45, 0), (0.64, 0.9, 0.56)), ((0, 1.2, 0), (0.46, 0.6, 0.42))])
    return ob, cols, [], []


def dead_set_stack_b():
    m = mesh()
    boxb(m, (0, 0, 0), (0.56, 0.42, 0.5), Q_CARTON, by_size=True, seed=1)
    dead_set(m, (0.62, 0, 0.02), 0.6, 0.48, 0.5, Q_TV_C, Q_GREYP, rot=-4, tag=1, seed=2)
    dead_set(m, (0.02, 0.42, 0.0), 0.5, 0.42, 0.46, Q_TV_A, Q_WOOD, rot=6, tag=6, seed=3)
    dead_set(m, (0.6, 0.48, -0.02), 0.36, 0.3, 0.32, Q_TV_B, Q_CREAM, rot=-14, seed=4)
    # the dust sheet thrown over the top set, half slid off: a draped grid
    def drape(u, v):
        x = -0.28 + 0.62 * u
        z = -0.26 + 0.56 * v
        top = 0.86
        edge = max(abs(u - 0.5), abs(v - 0.5)) * 2
        y = top - max(0.0, edge - 0.72) * 1.3 + 0.012 * math.sin(u * 17 + v * 5)
        return TR(x, y, z)
    m.grid(drape, 5, 5, Q_DUST)
    ob = m.to_object('SM_DeadSetStack_B', MAT)
    cols = ucx_game('SM_DeadSetStack_B', [((0.0, 0.43, 0), (0.6, 0.86, 0.54)), ((0.62, 0.39, 0), (0.64, 0.78, 0.54))])
    return ob, cols, [], []


def parts_cabinet():
    """Pivot: base centre against the wall, front +Z. 0.9 x 1.0 x 0.42; the tea on its top."""
    m = mesh()
    W, Hh, D = 0.9, 1.0, 0.42
    boxb(m, (0, 0, 0), (W, Hh, D), faces(Q_STEEL, Q_STEEL), by_size=True)
    # the drawer bank: two panels of 8 x 4 drawers on the front, a plinth
    for k, y in enumerate((0.12, 0.55)):
        m.quad([TR(-W / 2 + 0.02, y, D / 2 + 0.002), TR(W / 2 - 0.02, y, D / 2 + 0.002), TR(W / 2 - 0.02, y + 0.42, D / 2 + 0.002), TR(-W / 2 + 0.02, y + 0.42, D / 2 + 0.002)], Q_DRAWERS)
    boxb(m, (0, 0, D / 2 - 0.02), (W, 0.1, 0.04), Q_DARK)
    for k in range(3):                                                   # two drawers left pulled out
        x = (-0.3, 0.1, 0.25)[k]
        y = (0.33, 0.76, 0.22)[k]
        boxb(m, (x, y, D / 2 + 0.05), (0.1, 0.1, 0.1), faces(Q_DRAWERS, Q_GREYP), seed=k)
    t = Hh
    # tin tray, kettle, mugs, caddy, milk, sugar
    m.quad([TR(-0.38, t + 0.004, 0.18), TR(0.1, t + 0.004, 0.18), TR(0.1, t + 0.004, -0.17), TR(-0.38, t + 0.004, -0.17)], Q_TRAY)
    kx, kz = -0.24, -0.03
    cyl(m, (kx, t + 0.005, kz), (kx, t + 0.02, kz), 0.085, 10, Q_DARK)
    m.cyl(TR(kx, t + 0.02, kz), TR(kx, t + 0.21, kz), 0.08, 10, Q_KETTLE, r1=0.065)
    cyl(m, (kx, t + 0.21, kz), (kx, t + 0.23, kz), 0.05, 8, Q_DARK)
    m.tube([TR(kx - 0.075, t + 0.06, kz), TR(kx - 0.13, t + 0.12, kz), TR(kx - 0.12, t + 0.22, kz), TR(kx - 0.05, t + 0.235, kz)], 0.012, 5, Q_DARK, caps=False)
    m.cyl(TR(kx + 0.07, t + 0.12, kz), TR(kx + 0.13, t + 0.2, kz), 0.018, 5, Q_KETTLE, r1=0.008, caps=False)
    m.tube([TR(kx, t + 0.02, kz - 0.06), TR(kx + 0.15, t + 0.005, kz - 0.15), TR(kx + 0.3, t + 0.005, -0.19), TR(0.45, t - 0.02, -0.21)], 0.004, 4, Q_CABLE, caps=False)
    for i, (mx, mz, rot) in enumerate(((-0.05, 0.08, 20), (0.02, -0.06, -40), (-0.1, -0.1, 90), (0.25, 0.1, 160))):
        r = (Q_MUGS[0] + i * 8, Q_MUGS[1], Q_MUGS[0] + i * 8 + 8, Q_MUGS[3])
        cyl(m, (mx, t + 0.005, mz), (mx, t + 0.1, mz), 0.04, 8, r, phase=math.radians(rot))
        a = math.radians(rot)
        hx, hz = math.cos(a), math.sin(a)
        m.tube([TR(mx + hx * 0.04, t + 0.08, mz + hz * 0.04), TR(mx + hx * 0.065, t + 0.075, mz + hz * 0.065), TR(mx + hx * 0.065, t + 0.03, mz + hz * 0.065), TR(mx + hx * 0.04, t + 0.025, mz + hz * 0.04)], 0.007, 4, r, caps=False)
    cyl(m, (0.02, t + 0.08, -0.06), (0.05, t + 0.16, -0.08), 0.004, 4, Q_METAL)    # the spoon left in
    cyl(m, (0.18, t, -0.08), (0.18, t + 0.14, -0.08), 0.05, 8, Q_TEA)               # the caddy
    cyl(m, (0.18, t + 0.14, -0.08), (0.18, t + 0.155, -0.08), 0.052, 8, Q_BRASS)
    cyl(m, (0.33, t, -0.02), (0.33, t + 0.16, -0.02), 0.032, 7, (Q_TEA[0] + 16, Q_TEA[1], Q_TEA[2], Q_TEA[3]))   # milk
    m.cyl(TR(0.33, t + 0.16, -0.02), TR(0.33, t + 0.2, -0.02), 0.032, 7, (Q_TEA[0] + 16, Q_TEA[1], Q_TEA[2], Q_TEA[3]), r1=0.02)
    boxb(m, (0.33, t, 0.12), (0.1, 0.11, 0.07), (Q_TEA[0], Q_TEA[1], Q_TEA[0] + 16, Q_TEA[1] + 10), rot=-12)         # sugar bag
    ob = m.to_object('SM_PartsCabinet', MAT)
    cols = ucx_game('SM_PartsCabinet', [((0, Hh / 2, 0), (W, Hh, D)), ((-0.1, Hh + 0.12, 0), (0.6, 0.24, 0.36))])
    return ob, cols, [], []


def manual_shelf():
    """A wall shelf, 1.2 m, on two brackets; pivot at the bottom centre of its back (against the wall), front +Z."""
    m = mesh()
    W, D = 1.2, 0.26
    sy = 0.16
    boxb(m, (0, sy, D / 2), (W, 0.025, D), Q_SHELF, by_size=True)
    for x in (-0.45, 0.45):
        boxb(m, (x, 0, 0.012), (0.03, 0.18, 0.024), Q_DARK)
        box(m, (x, sy - 0.07, 0.11), (0.012, 0.012, 0.2), Q_DARK, rot=0)
    x = -W / 2 + 0.03
    i = 0
    rng = np.random.default_rng(5)
    base = sy + 0.0125
    while x < W / 2 - 0.25:
        bw = 0.05 + 0.025 * rng.random()
        bh = 0.31 + 0.03 * rng.random()
        old = i >= 9
        sp = Q_SPINES2 if old else Q_SPINES
        r = (sp[0] + (i % 8) * 8, sp[1], sp[0] + (i % 8) * 8 + 8, sp[3])
        lean = 0 if rng.random() < 0.85 else 6
        boxb(m, (x + bw / 2, base, D / 2 - 0.01), (bw, bh, 0.24), faces(r, Q_CREAM if not old else Q_DUST), rot=0, by_size=False)
        if lean:
            pass
        x += bw + 0.003
        i += 1
    # two lying flat, a box file at the end
    for k in range(2):
        r = (Q_SPINES[0] + (5 + k) * 8, Q_SPINES[1], Q_SPINES[0] + (6 + k) * 8, Q_SPINES[3])
        box(m, (W / 2 - 0.16, base + 0.03 + 0.06 * k, D / 2 - 0.02), (0.31, 0.06, 0.24), faces(r, Q_CREAM, back=r), rot=4 - 7 * k)
    ob = m.to_object('SM_ManualShelf', MAT)
    cols = ucx_game('SM_ManualShelf', [((0, sy + 0.18, D / 2), (W, 0.36, D))])
    return ob, cols, [], []


def wire_spools():
    """Wire reels on a rod between brackets, coils of flex on hooks under it, on a painted board. Pivot: bottom centre against the wall."""
    m = mesh()
    W = 1.1
    m.quad([TR(-W / 2, 0, 0.004), TR(W / 2, 0, 0.004), TR(W / 2, 0.85, 0.004), TR(-W / 2, 0.85, 0.004)], Q_WALLBOARD)
    ry = 0.66
    for x in (-W / 2 + 0.04, W / 2 - 0.04):
        boxb(m, (x, ry - 0.05, 0.08), (0.025, 0.12, 0.16), Q_DARK)
    cyl(m, (-W / 2 + 0.03, ry, 0.12), (W / 2 - 0.03, ry, 0.12), 0.01, 5, Q_METAL)
    x = -W / 2 + 0.09
    for i in range(6):
        wdt = 0.1 + 0.03 * (i % 2)
        r = (Q_SPOOL[0] + i * 8, Q_SPOOL[1], Q_SPOOL[0] + i * 8 + 8, Q_SPOOL[3])
        rad = 0.055 + 0.015 * ((i * 7) % 3)
        cyl(m, (x, ry, 0.12), (x + wdt, ry, 0.12), rad, 10, r)
        for xx in (x - 0.004, x + wdt):
            cyl(m, (xx, ry, 0.12), (xx + 0.006, ry, 0.12), 0.085, 10, Q_CARTON, phase=0.2)
        if i in (1, 4):                                                   # a loose end hanging
            m.tube([TR(x + wdt / 2, ry - rad, 0.12 + 0.03), TR(x + wdt / 2 + 0.02, ry - 0.2, 0.15), TR(x + wdt / 2 - 0.01, ry - 0.36, 0.14)], 0.003, 3, r, caps=False)
        x += wdt + 0.04
    for k, hx in enumerate((-0.35, 0.0, 0.32)):
        cyl(m, (hx, 0.3, 0.0), (hx, 0.3, 0.07), 0.006, 4, Q_METAL)
        r = (Q_SPOOL[0] + (6 + k % 2) * 8, Q_SPOOL[1], Q_SPOOL[0] + (7 + k % 2) * 8, Q_SPOOL[3]) if k != 1 else Q_CABLE
        for j in range(4):
            rr = 0.1 - 0.008 * j
            pts = [TR(hx + rr * math.sin(t * 6.283 / 10) * 0.9, 0.3 - rr - rr * math.cos(t * 6.283 / 10) * 1.15, 0.06 + 0.012 * j) for t in range(11)]
            m.tube(pts, 0.007, 4, r, caps=False)
    ob = m.to_object('SM_WireSpools', MAT)
    cols = ucx_game('SM_WireSpools', [((0, 0.45, 0.09), (W, 0.9, 0.18))])
    return ob, cols, [], []


def solder_station():
    """On the bench (pivot on the bench top), 0.62 x 0.3 m: station, iron in its stand, sponge, solder, helping hands, pump."""
    m = mesh()
    boxb(m, (0, 0, 0), (0.16, 0.1, 0.14), faces(Q_SOLDER, Q_DARK))
    cyl(m, (0.04, 0.1, -0.02), (0.04, 0.12, -0.02), 0.01, 5, Q_RED)
    # the iron's stand: a weighted foot, a coil cone tipped up, the iron sitting in it
    sx = -0.17
    cyl(m, (sx, 0, 0.02), (sx, 0.02, 0.02), 0.06, 8, Q_DARK)
    m.cyl(TR(sx, 0.02, 0.0), TR(sx + 0.02, 0.12, -0.08), 0.03, 6, Q_METAL, r1=0.018, caps=False)
    cyl(m, (sx + 0.02, 0.12, -0.08), (sx + 0.03, 0.16, -0.12), 0.011, 6, (Q_SOLDER[0], Q_SOLDER[1], Q_SOLDER[0] + 8, Q_SOLDER[1] + 8))
    cyl(m, (sx - 0.005, 0.0, 0.04), (sx - 0.02, -0.05, 0.1), 0.003, 3, Q_METAL)
    boxb(m, (sx + 0.03, 0.02, 0.07), (0.07, 0.02, 0.05), Q_SPONGE)
    m.tube([TR(sx + 0.03, 0.16, -0.12), TR(sx + 0.1, 0.15, -0.14), TR(-0.05, 0.08, -0.1), TR(-0.06, 0.04, -0.06)], 0.004, 4, Q_CABLE, caps=False)
    # solder reel on its spindle
    cyl(m, (0.15, 0, 0.06), (0.15, 0.06, 0.06), 0.035, 8, Q_METAL)
    cyl(m, (0.15, 0.06, 0.06), (0.15, 0.07, 0.06), 0.04, 8, Q_RED)
    m.tube([TR(0.15 + 0.035, 0.04, 0.06), TR(0.22, 0.03, 0.09), TR(0.25, 0.005, 0.13)], 0.0015, 3, Q_METAL, caps=False)
    # helping hands: a base, a rod, two crocodile clips on arms, the magnifier
    hx = 0.3
    boxb(m, (hx, 0, 0.0), (0.09, 0.02, 0.07), Q_DARK)
    cyl(m, (hx, 0.02, 0.0), (hx, 0.17, 0.0), 0.004, 4, Q_METAL)
    for s in (-1, 1):
        m.tube([TR(hx, 0.14, 0.0), TR(hx + s * 0.06, 0.15, 0.03), TR(hx + s * 0.08, 0.1, 0.06)], 0.003, 3, Q_METAL, caps=False)
        boxb(m, (hx + s * 0.08, 0.085, 0.06), (0.012, 0.02, 0.03), Q_RED)
    cyl(m, (hx, 0.2, 0.012), (hx, 0.2, 0.0), 0.045, 10, Q_GLASS)
    cyl(m, (hx, 0.17, 0.0), (hx, 0.155, 0.0), 0.004, 4, Q_METAL)
    # the desoldering pump lying by it
    cyl(m, (-0.05, 0.015, 0.11), (0.12, 0.015, 0.13), 0.013, 6, Q_BLUE)
    cyl(m, (0.12, 0.015, 0.13), (0.15, 0.015, 0.135), 0.005, 4, Q_METAL)
    ob = m.to_object('SM_SolderStation', MAT)
    cols = ucx_game('SM_SolderStation', [((0.07, 0.07, 0.02), (0.62, 0.14, 0.3))])
    return ob, cols, [], []


def suit(m, x, top, cz, k, screen, rot=0.0):
    """One suit on a hanger: back unit behind, chest unit in front, the harness over the hanger, a ticket."""
    cyl(m, (x, top + 0.47, cz - 0.04), (x, top + 0.52, cz - 0.04), 0.003, 3, Q_METAL)
    m.tube([TR(x - 0.17, top + 0.36, cz - 0.04), TR(x, top + 0.47, cz - 0.04), TR(x + 0.17, top + 0.36, cz - 0.04)], 0.005, 4, Q_METAL, caps=False)
    for s in (-1, 1):
        m.tube([TR(x + s * 0.13, top + 0.27, cz + 0.06), TR(x + s * 0.15, top + 0.37, cz + 0.0), TR(x + s * 0.15, top + 0.37, cz - 0.08), TR(x + s * 0.12, top + 0.24, cz - 0.14)], 0.013, 4, Q_WEB, caps=False)
    boxb(m, (x, top, cz - 0.15), (0.3, 0.25, 0.08), faces(Q_HOUSING, Q_HOUSING, back=Q_SUITBACK), rot=rot)
    boxb(m, (x, top, cz + 0.05), (0.34, 0.27, 0.12), faces(screen, Q_HOUSING), rot=rot)
    for s in (-1, 1):
        m.tube([TR(x + s * 0.15, top + 0.03, cz + 0.06), TR(x + s * 0.17, top - 0.22, cz + 0.08), TR(x + s * 0.13, top - 0.46, cz + 0.07)], 0.011, 4, Q_WEB, caps=False)
    i = k % 8
    r = (Q_TAGS[0] + (i % 4) * 16, Q_TAGS[1] + (i // 4) * 32, Q_TAGS[0] + (i % 4) * 16 + 16, Q_TAGS[1] + (i // 4) * 32 + 32)
    tx, ty, tz = x + 0.13, top + 0.25, cz + 0.115
    m.tube([TR(tx, ty + 0.03, tz - 0.01), TR(tx + 0.01, ty - 0.02, tz)], 0.0018, 3, Q_STRING, caps=False)
    m.quad([TR(tx - 0.025, ty - 0.12, tz + 0.002), TR(tx + 0.035, ty - 0.125, tz + 0.004), TR(tx + 0.04, ty - 0.02, tz + 0.004), TR(tx - 0.02, ty - 0.015, tz + 0.002)], r)


def suit_rack():
    """A wall rail of five suits waiting for repair (2.4 m), hung by their harness. Pivot base centre on the wall, front +Z."""
    m = mesh()
    W, ry = 2.4, 1.95
    cyl(m, (-W / 2, ry, 0.16), (W / 2, ry, 0.16), 0.014, 6, Q_METAL)
    for x in (-W / 2 + 0.05, 0, W / 2 - 0.05):
        boxb(m, (x, ry - 0.06, 0.08), (0.03, 0.08, 0.17), Q_DARK)
        box(m, (x, ry - 0.02, 0.005), (0.08, 0.14, 0.01), Q_DARK)
    for k, (x, scr, rot) in enumerate(((-0.92, Q_SCR_DARK, -3), (-0.48, Q_SCR_CRACK, 4), (-0.02, Q_SCR_OUT, -2), (0.44, Q_SCR_DARK, 5), (0.9, Q_SCR_CRACK, -4))):
        suit(m, x, ry - 0.48, 0.16, k + 1, scr, rot)
    # the loose screen of the middle one, hung by its wires under the empty housing
    for (dx, c) in ((-0.06, 0), (0.0, 2), (0.06, 4)):
        r = (Q_SPOOL[0] + c * 8, Q_SPOOL[1], Q_SPOOL[0] + c * 8 + 8, Q_SPOOL[3])
        m.tube([TR(-0.02 + dx, ry - 0.46, 0.26), TR(-0.02 + dx * 1.4, ry - 0.62, 0.3), TR(-0.02 + dx * 0.5, ry - 0.76, 0.3)], 0.003, 3, r, caps=False)
    box(m, (-0.02, ry - 0.86, 0.3), (0.26, 0.2, 0.03), faces(Q_SCR_DARK, Q_DARK), rot=8)
    ob = m.to_object('SM_SuitRack', MAT)
    cols = ucx_game('SM_SuitRack', [((0, 1.28, 0.16), (W, 1.15, 0.34))])
    return ob, cols, [], []


TICKET_LINE = 5.6


def ticket_line():
    """A string across the room with tickets pegged on it; pivot under the string's middle on the floor (it runs along X, sags 0.18 m)."""
    m = mesh()
    L, y0, sag = TICKET_LINE, 2.55, 0.18
    pts = [TR(-L / 2 + L * t / 12, y0 - sag * (1 - (2 * t / 12 - 1) ** 2), 0) for t in range(13)]
    m.tube(pts, 0.002, 3, Q_STRING, caps=False)
    rng = np.random.default_rng(9)
    k = 0
    x = -L / 2 + 0.25
    while x < L / 2 - 0.2:
        t = (x + L / 2) / L
        y = y0 - sag * (1 - (2 * t - 1) ** 2)
        ticket(m, x, y + 0.035, 0.0, k, rot=(rng.random() - 0.5) * 50)
        box(m, (x, y - 0.005, 0.0), (0.012, 0.035, 0.008), Q_WOOD, rot=0)
        x += 0.16 + 0.22 * rng.random()
        k += 1
    for xe in (-L / 2, L / 2):                                            # the screw-eyes in the walls
        cyl(m, (xe, y0, -0.01), (xe, y0, 0.01), 0.006, 4, Q_METAL)
    ob = m.to_object('SM_TicketLine', MAT)
    cols = ucx_game('SM_TicketLine', [((0, y0 - 0.15, 0), (L, 0.3, 0.06))])
    return ob, cols, [], []


def halcyon_poster():
    """The compliance poster (0.5 x 0.5) and the licence beside it, flat on the wall. Pivot: bottom centre of the poster."""
    m = mesh()
    m.grid(lambda u, v: TR(-0.25 + 0.5 * u, 0.5 * v, 0.003 + 0.01 * (u * v) ** 3), 2, 2, Q_POSTER)
    for (cx, cy) in ((-0.24, 0.49), (0.24, 0.49), (-0.24, 0.01), (0.24, 0.01)):
        box(m, (cx, cy, 0.004), (0.03, 0.02, 0.002), Q_CREAM)
    # the licence in its frame, a hand's width to the right
    box(m, (0.46, 0.22, 0.012), (0.24, 0.24, 0.024), faces(Q_LICENCE, Q_WOOD))
    ob = m.to_object('SM_HalcyonPoster', MAT)
    cols = ucx_game('SM_HalcyonPoster', [((0.1, 0.25, 0.012), (0.82, 0.5, 0.024))])
    return ob, cols, [], []


def ceiling_hang():
    """Hung from the ceiling (pivot at the ceiling, everything below it): hooks, coils of flex, a chassis up out of the way on a wire."""
    m = mesh()
    for k, (x, z, n) in enumerate(((-0.5, 0.0, 4), (0.15, 0.2, 3), (0.7, -0.1, 5))):
        cyl(m, (x, 0.0, z), (x, -0.06, z), 0.006, 4, Q_METAL)
        r = Q_FLEX if k != 1 else (Q_SPOOL[0] + 2 * 8, Q_SPOOL[1], Q_SPOOL[0] + 3 * 8, Q_SPOOL[3])
        for j in range(n):
            rr = 0.13 - 0.01 * j
            pts = [TR(x + rr * math.sin(t * 6.283 / 10) * 0.9, -0.06 - rr - rr * math.cos(t * 6.283 / 10) * 1.2, z + 0.012 * (j - n / 2)) for t in range(11)]
            m.tube(pts, 0.007, 4, r, caps=False)
    # a chassis on wires from two hooks
    cx, cz = -0.05, -0.45
    for dx in (-0.15, 0.15):
        cyl(m, (cx + dx, 0.0, cz), (cx + dx, -0.06, cz), 0.006, 4, Q_METAL)
        m.tube([TR(cx + dx, -0.06, cz), TR(cx + dx * 0.8, -0.38, cz)], 0.0016, 3, Q_METAL, caps=False)
    box(m, (cx, -0.43, cz), (0.36, 0.08, 0.3), faces(Q_STEEL, Q_STEEL, top=Q_CHASSIS), rot=6)
    ob = m.to_object('SM_CeilingHang', MAT)
    cols = ucx_game('SM_CeilingHang', [((0.1, -0.3, -0.1), (1.6, 0.6, 0.9))])
    return ob, cols, [], []


def floor_clutter():
    """The staff side's floor by the back door (pivot on the floor at its middle; spread 1.1 x 0.7 m)."""
    m = mesh()
    boxb(m, (-0.32, 0, 0.0), (0.42, 0.34, 0.4), Q_CARTON2, by_size=True, rot=4, seed=1)
    boxb(m, (-0.3, 0.34, 0.02), (0.36, 0.24, 0.32), Q_CARTON, by_size=True, rot=-9, seed=2)
    box(m, (-0.29, 0.25, 0.205), (0.3, 0.1, 0.004), (Q_LABELS[0], Q_LABELS[1] + 49, Q_LABELS[2], Q_LABELS[1] + 64), rot=4)
    boxb(m, (0.18, 0, 0.05), (0.42, 0.16, 0.36), faces(Q_STEEL, Q_STEEL, top=Q_CHASSIS), rot=-14)
    boxb(m, (0.42, 0, -0.22), (0.3, 0.14, 0.24), faces(Q_CARTON, Q_CARTON, top=(Q_CHASSIS[0], Q_CHASSIS[1] + 18, Q_CHASSIS[2], Q_CHASSIS[3])), rot=20)
    flex_coil(m, (0.15, 0.16, 0.05), 0.12, n=3, reg=Q_CABLE)
    ob = m.to_object('SM_ShopFloorClutter', MAT)
    cols = ucx_game('SM_ShopFloorClutter', [((-0.31, 0.29, 0.01), (0.46, 0.58, 0.44)), ((0.28, 0.09, -0.05), (0.64, 0.18, 0.6))])
    return ob, cols, [], []


MAT = None


def main():
    global MAT
    bpy.ops.wm.read_factory_settings(use_empty=True)
    img = paint(os.path.join(ROOT, 'art/textures/T_ShopClutter_D.png'))
    MAT = pk.make_material('M_ShopClutter', img)
    builders = [dead_set_stack_a, dead_set_stack_b, parts_cabinet, manual_shelf, wire_spools, solder_station, suit_rack,
                ticket_line, halcyon_poster, ceiling_hang, floor_clutter]
    built = [b() for b in builders]
    for ob, cols, emits, socks in built:
        for c in cols:
            c.hide_render = True
    for ob, cols, emits, socks in built:
        planes = ((0.0, 1),) if ob.name not in ('SM_CeilingHang', 'SM_TicketLine') else ()
        pk.bake_ao(ob, planes=planes, samples=24, distance=0.2, strength=0.75, lift=0.3)
    total = 0
    for ob, cols, emits, socks in built:
        objs = [ob, *emits, *cols, *socks]
        for c in cols:
            c.hide_render = False
        tris = sum(len(p.vertices) - 2 for o in [ob, *emits] for p in o.data.polygons)
        total += tris
        print(f'{ob.name}: {tris} tris, {len(cols)} UCX')
        shop.export_glb(os.path.join(ROOT, f'public/assets/models/props/{ob.name}.glb'), objs)
        pk.export_fbx(os.path.join(ROOT, f'art/export/unreal/props/{ob.name}.fbx'), objs, ob.name, empties=bool(socks))
    print(f'total {total} tris')
    img.filepath = '//../textures/T_ShopClutter_D.png'
    os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art/source/SM_ShopClutter.blend'), relative_remap=True)


if __name__ == '__main__':
    main()
