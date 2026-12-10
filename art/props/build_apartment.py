"""
Leah's apartment: the hero set of Act 1 (scene 1.1 by morning; 1.5-1.8 by night; 2.4/2.5).

    <blender python> art/props/build_apartment.py

One kit on two atlases, all built from code (propkit), each piece an Unreal static mesh:

  room shell (room space: pivot at the room's floor centre, placed at the origin)
    SM_Apt_Floor        tongue-and-groove boards, worn grey along the walking lines
    SM_Apt_Walls        papered walls with the window and two door openings, reveals,
                        skirting, picture rail; the front-door wall's hallway face
    SM_Apt_Ceiling      plaster with the brown ring of an old leak over the kitchen corner
    SM_Apt_Hallway      the landing outside the front door: lino, two neighbours' doors, a
                        bare bulb (seen when the door opens; the peephole view of 1.7)
  street (seen from the window, three storeys down; pivot base centre, placed 3x)
    SM_Apt_FacadeBlock  the tenement across the street, 18 m of it: brick, sash windows (some
                        curtained, one boarded), shuttered shops on the ground floor
    SM_Apt_Street       18 m of street: asphalt, kerbs, both pavements, a drain
    SM_StreetLamp       a concrete lamp column with a sodium lantern (emit_lamp, SOCKET_Light):
                        the figure of 1.6 stands under it and looks up
  furniture and dressing (pivot base centre, front -Y)
    SM_Apt_Couch, SM_Apt_Blanket_Legs (her legs under the throw, boots on the arm: the
    wake-up), SM_Apt_Blanket_Rumpled, SM_Apt_CoffeeTable, SM_Apt_TableClutter (takeaway,
    two mugs, sleeping pills, the remote, unopened mail), SM_Apt_Rug, SM_Apt_TVCabinet,
    SM_Apt_TV (the 2017 flat panel; emit_screen: the broadcast, SOCKET_Light), SM_Apt_Workbench (pegboard,
    a gutted radio, the iron), SM_Apt_DeskLamp (left on all night: emit_bulb, SOCKET_Light),
    SM_Apt_Stool, SM_Apt_Kitchenette (sink, hob, cabinets, the hood light: emit_light,
    SOCKET_Light; the second mug upside down on the rack), SM_Apt_Fridge (a child's
    drawing, a photo strip), SM_Apt_Window (sash, half-lowered blinds, a dead plant;
    emit_glass), SM_Apt_Radiator, SM_Apt_FrontDoor (three locks, peephole, letter
    slot; pivot at the hinge, bottom), SM_Apt_LockThumb (a deadbolt's thumb turn, pivot
    on its spindle), SM_Apt_DoorChain (pivot at its frame anchor), SM_Apt_DoorFrame,
    SM_Apt_BathroomDoor, SM_Apt_SuitHook (hooks, the charger and its outlet: emit_led; the suit that
    hangs on it, SM_Apt_HungSuit, is built by art/props/build_hung_suit.py),
    SM_Apt_PhotoFrame (her parents; pivot at the nail), SM_Apt_ConsoleTable,
    SM_Apt_MailPile, SM_Apt_Bookshelf, SM_Apt_CeilingLight, SM_Apt_Calendar

Atlases: T_ApartmentShell_D (256 px: floor, wallpaper, plaster, trim, the street) and
T_ApartmentProps_D (256 px: everything in the room; the photo's print is T_AptPhoto_D, 64 x 128,
rendered from the cast by art/sets/build_apartment_photo.py). The CRT's screen uses
T_HalcyonBroadcast_D (art/ui/build_halcyon_broadcast.py). Baked AO in the "Col" vertex colour.

Room frame (three.js, the game's): x east, y up, -z north; the room is x -3..3, z -2.4..2.4,
ceiling 2.55. The window is in the north wall, the front door and the bathroom door in the
south wall; the street is 8 m below the floor. TR() converts a room point to Blender.
"""

import math
import os
import shutil
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import propkit as pk  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

X0, X1, Z0, Z1, H = -3.0, 3.0, -2.4, 2.4, 2.55
WALL_T = 0.15
WIN = (-1.0, 0.4, 0.85, 2.15)  # x0 x1 y0 y1 in the north wall
DOOR = (1.2, 2.1, 2.05)  # front door: x0 x1 height (south wall; hinge on the east jamb)
BATH = (-2.4, -1.6, 2.0)  # bathroom door: x0 x1 height (south wall)
STREET_Y = -8.0
HALL_Z = 3.95  # the landing's far wall
DOOR_STOP = 0.03  # door stop moulding, square section (m)
DOOR_STOP_Z = 2.465  # the front door's stop starts here: just behind its leaf (2.4625)
BATH_STOP_Z = 2.492  # the bathroom door's: behind its leaf (2.49)


def TR(x, y, z):
    """A point in the room frame (three.js: y up, -z north) in Blender's Z-up frame."""
    return Vector((x, -z, y))


# ---------------------------------------------------------------------------
# atlases (pixels x0 y0 x1 y1, rows bottom-up)
# ---------------------------------------------------------------------------

# shell
S_FLOOR = (0, 128, 128, 256)
S_PAPER = (128, 128, 256, 256)
S_PLASTER = (0, 64, 64, 128)
# the street's bills (ART p4r2 #6: one painted poster on every shutter read as seven identical
# posters in a perfect row): the free 64 px cell holds three 32 px bills and the leak strip
S_BILL_HALCYON = (64, 64, 96, 96)    # Halcyon's suit ad: a faceless family in their suits, the logo band
S_BILL_TORN = (96, 64, 128, 96)      # the same ad, half torn away, the shutter and the paste under it
S_BILL_CURFEW = (64, 96, 96, 128)    # the council's curfew notice: cream paper, a red band, the rules
S_BILL_SCRAPS = (96, 96, 112, 128)   # a bill gone: paste scraps, a blue corner, staples (16 x 32)
S_LEAK = (112, 96, 128, 128)         # 1 x 2 m of the facade's brick with the drainpipe's leak down it
S_TRIM = (128, 96, 192, 128)
S_DOOR = (192, 96, 256, 128)
S_BRICK = (0, 0, 64, 64)
S_FWIN = (64, 0, 128, 64)
S_ASPHALT = (128, 64, 192, 96)
S_PAVE = (192, 64, 256, 96)
S_CONC = (128, 32, 192, 64)
S_LINO = (192, 32, 256, 64)
S_SHUTTER = (128, 0, 192, 32)
S_DARK = (192, 0, 224, 32)
S_IRON = (224, 0, 256, 32)

# walls (T_ApartmentWalls_D, 256 px: the room's papers and the ceiling's water mark; ART r5 #2:
# one diamond paper everywhere read as a pattern, not a home). Every 128 px paper cell is
# 1.3 m square and mirror-safe (its stripes and motifs are symmetric about the cell's middle),
# so a wall's tiles can be any cell, either way round, and still meet seamlessly.
W_LIVING = (0, 128, 128, 256)   # the sage-and-cream stripe, sun-faded, a few scuffs
W_DAMP = (128, 128, 256, 256)   # the same, a damp bloom rising from the skirting, mould, a lifted seam
W_GHOST = (0, 0, 128, 128)      # the same, the unfaded oblong where a picture hung, its nail, a hand's grime
W_KITCHEN = (128, 64, 256, 128)  # the kitchen end's older paper (1.3 x 0.65 m): nicotine trellis, grease
W_CEILSTAIN = (128, 0, 256, 64)  # ceiling plaster (2 x 1 m) with the flat upstairs' water mark

# props
P_COUCH = (0, 192, 64, 256)
P_THROW = (64, 192, 128, 256)
P_WOOD = (128, 192, 192, 256)
P_CRT = (192, 192, 256, 256)
P_CRT_PLAIN = (200, 214, 248, 244)  # its plain charcoal middle (the 2017 flat TV's bezel)
P_LAMINATE = (0, 160, 64, 192)
P_CREAM = (64, 160, 128, 192)
P_ENAMEL = (128, 160, 192, 192)
P_METAL = (192, 160, 224, 192)
P_DARK = (224, 160, 256, 192)
P_CARTON = (0, 128, 32, 160)
P_MUG = (32, 128, 64, 160)
P_PAPER = (64, 128, 96, 160)
P_FLYER = (96, 128, 128, 160)
P_PHOTO = (128, 112, 160, 160)
P_FRAME = (160, 128, 192, 160)
P_STRAP = (192, 128, 224, 160)
P_SUITBOX = (224, 128, 256, 160)
P_GLASS = (0, 96, 32, 128)
P_PCB = (32, 96, 64, 128)
P_PEG = (64, 96, 128, 128)
P_RUG = (128, 64, 192, 112)
P_BLIND = (192, 96, 256, 128)
P_BOOT = (0, 64, 32, 96)
P_JEANS = (32, 64, 64, 96)
P_SHADE = (64, 64, 96, 96)
P_LABEL = (96, 64, 128, 96)
P_DRAWING = (192, 64, 224, 96)
P_CALENDAR = (224, 64, 256, 96)
P_BOOKS = (0, 32, 64, 64)
P_PLANT = (64, 32, 96, 64)
P_TOWEL = (96, 32, 128, 64)
P_KNIT = (128, 32, 160, 64)
P_BRASS = (160, 32, 192, 64)
P_TAPES = (192, 32, 256, 64)
P_PAPERSHADE = (0, 0, 32, 32)
P_CABLE = (32, 0, 64, 32)
P_COPPER = (64, 0, 96, 32)
P_LEDR = (96, 0, 112, 16)
P_SCREENOFF = (112, 0, 144, 32)
P_SKIN = (96, 16, 112, 32)
P_COAT = (144, 0, 208, 32)  # the rain mac on the hook (64 x 32: u round the coat, v down it)
# the splashback's glazed tiles, one 16 px tile a cell (14 px of glaze, a texel of grout each side,
# so two cells side by side make a 2 px joint; ART p4r1: a stretched laminate read as rubble):
# P_TILES[k] for the eight variants below (kitchenette() picks one per tile)
P_TILES = (
    (208, 0, 224, 16),    # 0 clean
    (224, 0, 240, 16),    # 1 clean, a chipped corner
    (240, 0, 256, 16),    # 2 cracked across
    (208, 16, 224, 32),   # 3 grease, heavy (over the hob)
    (224, 16, 240, 32),   # 4 grease, light, spatter
    (240, 16, 256, 32),   # 5 missing: the adhesive's comb lines, a shard left in the corner
    (160, 112, 176, 128),  # 6 clean, a dried water tide from the tap
    (176, 112, 192, 128),  # 7 grease, scorched (behind the back burner)
)


def crack(p, r, start, heading, length, seed, core=0.42, branches=1, stain=0.9):
    """
    A plaster crack that holds at 320 x 240 (ART p4r1 #10: one-texel strokes broke into crawling
    dark crumbs under nearest filtering and the dither): a wandering core two texels wide, dark
    brown-grey, a one-texel lighter lip along its lower/right side (the broken edge catching the
    light), and a dirty halo two texels out where damp and dust have worked into it. A branch or two
    leave it, two texels wide too but shorter and paler. Its own rng (seed): the atlas's is untouched.
    """
    R = p.reg(r)
    h, w = R.shape[:2]
    rng = np.random.default_rng(seed)
    coremask = np.zeros((h, w), bool)
    branchmask = np.zeros((h, w), bool)

    def walk(x, y, base, n, mask):
        # jagged, not wavy: straight runs of 2-5 texels, each turned off a slowly drifting course
        pts = []
        ang, left = base, 0
        for _ in range(int(n * 2)):
            if left <= 0:
                base += (rng.random() - 0.5) * 0.35
                ang = base + (rng.random() - 0.5) * 1.5
                left = 4 + int(rng.random() * 7)
            left -= 1
            x += math.cos(ang) * 0.5
            y += math.sin(ang) * 0.5
            pts.append((x, y, ang))
            xi, yi = int(math.floor(x)), int(math.floor(y))
            # two texels across the stroke: the neighbour perpendicular to its run
            if abs(math.cos(ang)) >= abs(math.sin(ang)):
                cells = ((xi, yi), (xi, yi + 1))
            else:
                cells = ((xi, yi), (xi + 1, yi))
            for cx, cy in cells:
                if 0 <= cx < w and 0 <= cy < h:
                    mask[cy, cx] = True
        return pts

    pts = walk(start[0], start[1], heading, length, coremask)
    for b in range(branches):
        x, y, ang = pts[int(len(pts) * (0.3 + 0.45 * rng.random()))]
        walk(x, y, ang + (0.7 if b % 2 == 0 else -0.7) * (0.8 + 0.4 * rng.random()), length * (0.25 + 0.15 * rng.random()), branchmask)
    branchmask &= ~coremask
    allc = coremask | branchmask
    # the halo: two texels out, broken up so it never draws a clean outline
    halo = allc.copy()
    for _ in range(2):
        halo = halo | np.roll(halo, 1, 0) | np.roll(halo, -1, 0) | np.roll(halo, 1, 1) | np.roll(halo, -1, 1)
    halo &= ~allc
    halo &= rng.random((h, w)) < 0.7
    R[halo] = R[halo] * stain + p.hex('#5a4c38') * (1 - stain) * 0.6
    # the lip: below and right of the core, where the broken edge faces the room's light
    lip = (np.roll(allc, -1, 0) | np.roll(allc, 1, 1)) & ~allc
    R[lip] = R[lip] * 0.8 + p.hex('#c4bca6') * 0.2
    dark = p.hex('#2a241c')
    R[coremask] = R[coremask] * core + dark * (1 - core) * 0.5
    R[branchmask] = R[branchmask] * (core + 0.2) + dark * (0.8 - core) * 0.5


def tide_stain(p, r, cx, cy, rx, ry, col, k, rim, rough, rings=0):
    """
    Paint.stain with tide lines two texels wide (the stain's edge and its rings grown by one texel
    inward), so the rings hold as lines at 320 x 240 instead of breaking into a dotted trail. The
    rim is paler to match: two texels at 0.8 read about as dark as one at 0.7 did.
    """
    R = p.reg(r)
    h, w = R.shape[:2]
    c = p.hex(col)

    def edge2(m):
        inner = m & np.roll(m, 1, 0) & np.roll(m, -1, 0) & np.roll(m, 1, 1) & np.roll(m, -1, 1)
        inner2 = inner & np.roll(inner, 1, 0) & np.roll(inner, -1, 0) & np.roll(inner, 1, 1) & np.roll(inner, -1, 1)
        return m & ~inner2

    m = p.stain_mask(w, h, cx, cy, rx, ry, rough)
    R[m] = R[m] * (1 - k) + c * k
    R[edge2(m)] *= rim
    for i in range(rings):
        sc = 0.75 - i * 0.22
        m2 = p.stain_mask(w, h, cx + (p.rng.random() - 0.5) * rx * 0.3, cy + (p.rng.random() - 0.5) * ry * 0.3, rx * sc, ry * sc, rough)
        R[edge2(m2)] *= 0.55 + rim * 0.45
        R[m2] = R[m2] * (1 - k * 0.3) + c * k * 0.3


def paint_bills(p):
    """
    The street's bills, pasted on the shop shutters opposite (facade_block places them): each a
    32 px sheet for about 0.8 x 1 m, so a texel is 2.5-3 cm and reads as a print at 320 x 240.
    The Halcyon ad is the only saturated colour on the street (the blue the suits are sold in);
    the curfew notice is the city's own paper. Weather on all of them: paste wrinkles, damp
    from the bottom edge, sun-bleached tops.
    """
    def halcyon(r):
        R = p.reg(r)
        p.fill(r, '#4a8cba')
        R[24:32, :] = p.hex('#2a4e70')              # the top band, the tagline in pale strokes
        for x0, x1 in ((3, 12), (14, 21), (23, 28)):
            R[27:29, x0:x1] = p.hex('#c8d8e0')
        # three faceless figures in suits, the middle one taller: heads, shoulders, the box glowing
        for cx, top, w in ((8, 20, 5), (16, 22, 6), (24, 19, 5)):
            R[top - 2:top + 1, cx - 1:cx + 1] = p.hex('#d8c8b0')        # head
            R[6:top - 2, cx - w // 2:cx + (w + 1) // 2] = p.hex('#24303a')  # body
            R[top - 9:top - 4, cx - 2:cx + 2] = p.hex('#b8c4c8')        # the screen, static white
            R[top - 8:top - 5:2, cx - 2:cx + 2] *= 0.7
        R[0:6, :] = p.hex('#e2b048')                 # the logo band, the name in dark strokes
        for x0, x1 in ((4, 7), (8, 10), (11, 14), (15, 17), (18, 21), (22, 24), (25, 28)):
            R[2:4, x0:x1] = p.hex('#3a2a18')
        p.mottle(r, 6, 0.08, steps=4)
        R[24:32, :] = R[24:32, :] * 0.8 + 0.2 * p.hex('#a8b8c0')   # the top bleached
        p.line(r, (0, 14), (31, 17), 0.75)           # paste wrinkles
        p.line(r, (5, 30), (12, 9), 0.85)
        R[0:3, :] *= 0.82                            # damp wicking up from the bottom edge
        p.stain(r, 22, 2, 9, 3, '#3a3830', 0.4, 0.8, 0.5)

    halcyon(S_BILL_HALCYON)
    halcyon(S_BILL_TORN)
    # torn: the right and lower part ripped away in a ragged diagonal, the shutter's slats under it
    # with the paste's dried white skin; one flap left curling at the tear
    T = p.reg(S_BILL_TORN)
    yy, xx = np.mgrid[0:32, 0:32]
    edge = 9 + 0.62 * xx + 3.2 * np.sin(xx * 1.7) + 2.0 * np.cos(xx * 0.6 + 1.3)
    gone = yy < edge - 6
    under = np.ones((32, 32, 3), np.float32) * p.hex('#5a5e60')
    under[1::3] *= 0.7                               # the shutter's slats
    paste = p.noise(32, 32, 3, seed=611) > 0.55
    under[paste] = under[paste] * 0.5 + p.hex('#b8b4a4') * 0.5
    T[gone] = under[gone]
    rim = gone & ~np.roll(gone, -1, 0)
    T[rim] = p.hex('#d8d4c4')                        # the torn paper's white core at the edge
    T[gone & (xx > 26) & (yy > 17)] = p.hex('#a8b0a8')  # a curled flap's back
    # the curfew notice: cream stock, a red band, the crest, rules in rows of type, a stamp
    C = p.reg(S_BILL_CURFEW)
    p.fill(S_BILL_CURFEW, '#c4bea6')
    C[25:31, 1:31] = p.hex('#8e2a22')
    C[27:29, 4:28] = p.hex('#e0d0b8')
    C[20:23, 14:18] = p.hex('#2a2620')               # crest
    for i, y in enumerate(range(17, 3, -2)):
        w = (24, 20, 26, 22, 18, 25, 12)[i]
        C[y, 3:3 + w] = p.hex('#3a3630')
    p.stain(S_BILL_CURFEW, 24, 6, 4, 3, '#7a3028', 0.45, 0.7, 0.2)  # the stamp
    p.mottle(S_BILL_CURFEW, 6, 0.07, steps=4)
    p.stain(S_BILL_CURFEW, 8, 2, 10, 5, '#7a7058', 0.35, 0.85, 0.5)  # damp up from the bottom
    p.line(S_BILL_CURFEW, (31, 31), (22, 31), 0.6)
    p.line(S_BILL_CURFEW, (31, 31), (31, 23), 0.6)
    # scraps: the bill torn down, paste and paper rags on the slats, a blue corner, two staples
    S = p.reg(S_BILL_SCRAPS)
    p.fill(S_BILL_SCRAPS, '#5a5e60')
    S[1::3] *= 0.7
    sk = p.noise(16, 32, 2.5, seed=907) > 0.5
    S[sk] = S[sk] * 0.35 + p.hex('#b4b0a0') * 0.65
    S[25:31, 0:5] = p.hex('#4a8cba')
    S[25:27, 0:5] = p.hex('#2a4e70')
    for x, y in ((12, 29), (3, 4)):
        S[y, x:x + 2] = p.hex('#9a9c98')
    # the leak: the facade's brick with the courses where wall() puts them (x -3.125, z 5.2 / 13.2:
    # u 30 px, v 32 px into S_BRICK), the drainpipe's joint leaking down it: a dark wet tongue
    # under the joint, rust in its middle, green-black algae at its edges, gone by the bottom
    B = p.reg(S_BRICK)
    L = p.reg(S_LEAK)
    for y in range(32):
        for x in range(16):
            L[y, x] = B[(y + 32) % 64, (x + 30) % 64]
    yy, xx = np.mgrid[0:32, 0:16].astype(np.float32)
    wob = 1.4 * np.sin(yy * 0.45) + 0.8 * np.sin(yy * 1.3 + 2.0)
    half = 1.0 + 5.0 * (yy / 31.0) ** 1.4
    d = np.abs(xx - 8 - wob) / half
    wet = (d < 1.0) & (p.noise(16, 32, 2.0, seed=433) > 0.28 * (1 - yy / 31.0))
    L[wet] *= 0.48
    core = wet & (d < 0.35)
    L[core] = L[core] * 0.7 + p.hex('#5a3a22') * 0.3
    alg = wet & ~np.roll(wet, 1, 1) | wet & ~np.roll(wet, -1, 1)
    L[alg] = L[alg] * 0.6 + p.hex('#1e2a1e') * 0.4


def paint_shell(path):
    p = pk.Paint(256, seed=41, base=(0.5, 0.5, 0.5))

    # floorboards: honey pine gone grey-brown, boards along x (u), 8 boards of 16 px,
    # butt joints staggered, nail pairs at the joists, a worn pale track, a burn, old wax
    F = p.reg(S_FLOOR)
    p.fill(S_FLOOR, '#6e5440')
    p.mottle(S_FLOOR, 30, 0.08, steps=4)
    for b in range(8):
        y0 = b * 16
        tone = 0.86 + 0.26 * p.rng.random()
        F[y0:y0 + 16] *= np.array([tone, tone * 0.98, tone * 0.94], np.float32)
        # grain: long faint streaks along the board
        for k in range(5):
            yy = y0 + 2 + int(p.rng.random() * 12)
            F[yy, :] *= 0.9 + 0.06 * p.rng.random()
        F[y0, :] = p.hex('#2a1e16')  # the groove
        F[y0 + 1, :] *= 0.8
        j = int(p.rng.random() * 100) + 10
        F[y0:y0 + 16, j] = p.hex('#2c2018')
        for nx in (j - 6, j + 6, (j + 64) % 128):
            for ny in (y0 + 4, y0 + 11):
                F[ny, nx % 128] = p.hex('#1c1612')
    p.grain(S_FLOOR, 0.05, run=4)
    # the worn track (lighter, greyer: the varnish walked off) across the middle boards
    m = p.stain_mask(128, 128, 64, 60, 70, 30, 0.35, 12)
    F[m] = F[m] * 0.75 + p.hex('#8c7c6c') * 0.25
    p.stain(S_FLOOR, 30, 100, 9, 6, '#3a2a1e', 0.4, 0.7, 0.4)  # a mug's old ring
    p.stain(S_FLOOR, 96, 24, 5, 4, '#2a1c14', 0.7, 0.6, 0.4)  # a cigarette burn (the last tenant's)
    p.stain(S_FLOOR, 100, 80, 14, 10, '#4a382a', 0.25, 0.85, 0.35, rings=1)

    # wallpaper: a faded 70s stripe (sage and nicotine cream) with a small diamond motif,
    # sun-bleached, a seam every 64 px, a tear and a water run, grime at hand height
    P = p.reg(S_PAPER)
    p.fill(S_PAPER, '#8c8a6c')
    p.stripes(S_PAPER, 32, 12, '#7a7e64', 0.8)
    p.stripes(S_PAPER, 32, 2, '#9c9476', 0.6, offset=14)
    for x in range(0, 128, 32):
        for y in range(4, 128, 16):
            cx, cy = x + 22, y + (8 if (x // 32) % 2 else 0)
            for d in range(3):
                for (dx, dy) in ((d, 2 - d), (-d, 2 - d), (d, d - 2), (-d, d - 2)):
                    if 0 <= cx + dx < 128 and 0 <= cy + dy < 128:
                        P[cy + dy, cx + dx] = p.hex('#6c6a52')
    p.mottle(S_PAPER, 22, 0.1, steps=4)
    P[:, 63] *= 0.82
    P[:, 64] *= 1.05
    p.runs(S_PAPER, 80, 120, 127, 3, (40, 100), '#76705a', 0.5, (1, 2))
    p.stain(S_PAPER, 20, 30, 12, 18, '#7e7456', 0.25, 0.85, 0.4)
    # torn corner at a seam, the plaster showing
    for y in range(90, 104):
        w = max(0, 7 - abs(y - 97))
        P[y, 64:64 + w] = p.hex('#a49c84')
        if w:
            P[y, 64 + w] = p.hex('#5c5848')
    p.grain(S_PAPER, 0.04)

    # ceiling plaster: cream gone grey, a faint settlement crack (two texels wide: see crack(); faint,
    # as this cell repeats across the ceiling: the water mark's crack is the one that is seen)
    p.fill(S_PLASTER, '#a49e8e')
    p.mottle(S_PLASTER, 14, 0.08, steps=4)
    p.grain(S_PLASTER, 0.03)
    crack(p, S_PLASTER, (10, 26), 0.3, 34, seed=1907, core=0.74, branches=0, stain=0.96)

    # painted trim (skirting, architraves, frames): gloss cream gone yellow, chipped dark
    p.fill(S_TRIM, '#aca084')
    p.mottle(S_TRIM, 10, 0.06, steps=3)
    for _ in range(14):
        x, y = int(p.rng.random() * 62), int(p.rng.random() * 30)
        p.reg(S_TRIM)[y:y + 2, x:x + 1 + int(p.rng.random() * 3)] = p.hex('#5e4c3a')
    p.reg(S_TRIM)[0:3] *= 0.75
    # door paint: municipal green-grey, fingermarks round the latch side
    p.fill(S_DOOR, '#56625a')
    p.mottle(S_DOOR, 12, 0.07, steps=3)
    p.stain(S_DOOR, 52, 16, 8, 10, '#3e463e', 0.35, 0.9, 0.4)
    p.grain(S_DOOR, 0.04)

    # facade brick: sooty London stock, white-ish mortar gone grey, rain streaks
    B = p.reg(S_BRICK)
    p.fill(S_BRICK, '#5c4e44')
    for row in range(0, 64, 4):
        off = 4 if (row // 4) % 2 else 0
        B[row, :] = p.hex('#7a7468')
        for x in range(off, 64, 8):
            B[row:row + 4, x % 64] = p.hex('#7a7468')
        for x in range(off, 64, 8):
            t = 0.8 + 0.35 * p.rng.random()
            B[row + 1:row + 4, (x + 1) % 64:(x + 8) % 64 or 64] *= t
    p.mottle(S_BRICK, 16, 0.12, steps=4)
    p.runs(S_BRICK, 4, 60, 63, 6, (20, 60), '#2e2824', 0.4, (1, 2))
    # facade window bay: stone sill, frame, dark glass with a sky reflection band, curtain
    W = p.reg(S_FWIN)
    p.fill(S_FWIN, '#5c4e44')
    W[0:6, 4:60] = p.hex('#8c887c')  # sill
    W[6:60, 8:56] = p.hex('#d4d0c4')  # frame paint
    W[9:57, 11:53] = p.hex('#1e2428')  # glass
    W[33:35, 11:53] = p.hex('#d4d0c4')  # meeting rail
    W[9:57, 31:33] = p.hex('#d4d0c4')
    W[40:52, 11:53] *= 1.0 + 0.0
    W[45:52, 11:31] = p.hex('#3a4650')  # the sky in the top panes
    W[44:47, 33:53] = p.hex('#4a5660')
    W[9:33, 12:22] = p.hex('#6a3e34')  # a red curtain drawn half across
    W[60:64, 4:60] = p.hex('#8c887c')  # lintel
    p.mottle(S_FWIN, 8, 0.06)
    # asphalt: wet dark, patched, a white line fragment
    p.fill(S_ASPHALT, '#33363a')
    p.mottle(S_ASPHALT, 6, 0.12, steps=4)
    p.grain(S_ASPHALT, 0.12)
    p.stain(S_ASPHALT, 40, 16, 14, 8, '#26282a', 0.5, 0.9, 0.4)
    # pavement slabs: 2 x 1 slabs, cracked, gum spots
    V = p.reg(S_PAVE)
    p.fill(S_PAVE, '#6c6a64')
    for x in range(0, 64, 16):
        V[:, x] = p.hex('#3e3c38')
    V[0, :] = p.hex('#3e3c38')
    V[16, :] = p.hex('#3e3c38')
    p.mottle(S_PAVE, 6, 0.1, steps=4)
    for _ in range(9):
        x, y = int(p.rng.random() * 64), int(p.rng.random() * 32)
        V[y, x] = p.hex('#2a2826')
    # concrete (kerbs, lamp column), lino for the landing, shop shutters
    p.fill(S_CONC, '#7c7a72')
    p.mottle(S_CONC, 8, 0.1, steps=4)
    p.grain(S_CONC, 0.08)
    p.fill(S_LINO, '#5a5446')
    L = p.reg(S_LINO)
    L[::8, :] *= 0.85
    L[:, ::8] *= 0.85
    p.mottle(S_LINO, 10, 0.1, steps=3)
    p.stain(S_LINO, 30, 16, 18, 8, '#3e3a30', 0.35, 0.9, 0.4)
    p.fill(S_SHUTTER, '#5a5e60')
    p.stripes(S_SHUTTER, 3, 1, '#3a3e40', 0.8, axis=1)
    p.mottle(S_SHUTTER, 8, 0.1)
    p.stain(S_SHUTTER, 40, 4, 22, 5, '#2e2a26', 0.35, 0.85, 0.5)  # road spray along the bottom
    paint_bills(p)
    p.fill(S_DARK, '#1a1816')
    p.fill(S_IRON, '#2c2e2e')
    p.mottle(S_IRON, 6, 0.15)
    p.posterize(32)
    return p.save(path, 'T_ApartmentShell_D')


def paper_base(p, r, fade):
    """
    The living room's paper in one 128 px cell, symmetric about the cell's middle (mirror-safe):
    a faded 70s stripe (sage and nicotine cream), a thin cream pinstripe, a small diamond motif,
    a seam down the middle, the whole sheet sun-faded by `fade`. Nothing in it depends on the
    height (a wall is two tiles tall: a gradient would band at 1.3 m).
    """
    R = p.reg(r)
    p.fill(r, '#8c8a6c')
    x = np.arange(128)
    xm = np.minimum(x, 127 - x)  # distance from the nearer edge, mirrored
    # wide sage stripes centred at 15.5 + 32 k (symmetric), the pinstripes between them
    ph = (x - 15.5) % 32
    wide = (np.abs(ph - 0) <= 6) | (np.abs(ph - 32) <= 6)
    pin = np.abs(ph - 16) <= 0.5
    R[:, wide] = R[:, wide] * 0.2 + p.hex('#7a7e64') * 0.8
    R[:, pin] = R[:, pin] * 0.4 + p.hex('#9c9476') * 0.6
    # diamonds on the cream, between the stripes (x = 31.5 + 32 k, staggered rows)
    for cx in (31, 63, 95):
        for row, y0 in enumerate(range(6, 128, 16)):
            cy = y0 + (8 if (cx // 32) % 2 else 0)
            for d in range(3):
                for (dx, dy) in ((d, 2 - d), (-d, 2 - d), (d, d - 2), (-d, d - 2)):
                    for xx in (cx + dx, 127 - (cx + dx)):
                        if 0 <= xx < 128 and 0 <= cy + dy < 128:
                            R[cy + dy, xx] = p.hex('#6c6a52')
    p.mottle(r, 22, 0.1, steps=4)
    # sun-faded: the whole sheet a little paler and greyer than it was printed
    R[:] = R * (1 - fade) + p.hex('#a8a48c') * fade
    # the seam (the roll's join) down the middle, a hair of shadow and a hair of light
    R[:, 63] *= 0.86
    R[:, 64] *= 1.04
    p.grain(r, 0.035)


def paint_walls(path):
    """T_ApartmentWalls_D: the papers of the room and the ceiling's water mark (see W_*)."""
    p = pk.Paint(256, seed=83, base=(0.5, 0.5, 0.5))
    # living: the plain paper, two small scuffs (a chair back, a knock) and a fly-spot or two
    paper_base(p, W_LIVING, 0.12)
    p.stain(W_LIVING, 40, 34, 6, 3, '#6e6a52', 0.35, 0.85, 0.4)
    p.stain(W_LIVING, 92, 70, 4, 4, '#76705a', 0.25, 0.9, 0.3)
    for (x, y) in ((22, 96), (101, 40), (77, 110)):  # fly spots: two texels, never a lone dark pixel
        Lv = p.reg(W_LIVING)[y:y + 2, x:x + 2]
        Lv[:] = Lv * 0.55 + p.hex('#3a382c') * 0.45

    # damp: the same paper; a bloom rising from the skirting across the cell's right edge
    # (mirrored on the next tile it meets itself), tide lines, black mould freckling the low
    # corner, the seam lifted and curling, a run from the sill above
    paper_base(p, W_DAMP, 0.12)
    D = p.reg(W_DAMP)
    p.stain(W_DAMP, 118, 4, 46, 52, '#6e6648', 0.42, 0.7, 0.45, rings=2)
    p.stain(W_DAMP, 124, 0, 30, 30, '#5c5640', 0.35, 0.75, 0.4, rings=1)
    m = p.stain_mask(128, 128, 120, 6, 40, 34, 0.5)
    rng = p.rng
    # (each freckle a 2 x 2 clump: single dark texels crawled as crumbs at 320 x 240, ART p4r1 #10)
    for _ in range(140):
        x, y = int(rng.random() * 70) + 58, int(rng.random() * 40)
        if m[y, x] and rng.random() < 0.8:
            c = p.hex('#26281e') if rng.random() < 0.6 else p.hex('#3a3c2c')
            Dm = D[y:y + 2, x:x + 2]
            Dm[:] = Dm * 0.35 + c * 0.65
    # the lifted seam: a light curl and its shadow, the bottom half of the join
    for y in range(8, 70):
        D[y, 63] = p.hex('#b0aa90')
        D[y, 62] *= 0.62
    p.runs(W_DAMP, 96, 124, 84, 3, (20, 50), '#6a6450', 0.45, (1, 2))
    p.grain(W_DAMP, 0.03)

    # ghost: the paper, and where a picture hung for twenty years the paper kept its colour (an
    # oblong darker, greener, cleaner than the faded wall round it), a dust line along its top,
    # the nail and the plaster crumb under it; a hand's grime down one side (a light switch once)
    paper_base(p, W_GHOST, 0.12)
    G = p.reg(W_GHOST)
    gx0, gx1, gy0, gy1 = 34, 94, 6, 56
    keep = G[gy0:gy1, gx0:gx1].copy()
    # unfaded: the print's own deeper sage, the stripes stronger (its contrast kept, not just darker)
    lum = keep.mean(axis=2, keepdims=True)
    paper = (lum + (keep - lum) * 1.45) * 0.86 + p.hex('#58644e') * 0.14
    G[gy0:gy1, gx0:gx1] = paper
    G[gy1:gy1 + 1, gx0:gx1] *= 0.66  # the dust ledge along the frame's top
    G[gy0 - 1:gy0, gx0:gx1] *= 0.86
    G[gy0:gy1, gx0 - 1] *= 0.82
    G[gy0:gy1, gx1] *= 0.82
    # it hung from the picture rail (1.95 m, 64 px up an upper tile): the string's two faint grey lines
    # from the hook to the frame's corners, and the hook's own mark under the rail
    nx, ny = (gx0 + gx1) // 2, 62  # 1.92 m: under the rail
    G[ny, nx] = p.hex('#1a1612')
    G[ny - 1, nx - 1:nx + 2] = p.hex('#2a2218')
    p.line(W_GHOST, (nx, ny - 2), (gx0 + 6, gy1), 0.9)
    p.line(W_GHOST, (nx, ny - 2), (gx1 - 6, gy1), 0.9)
    # a hand's grime: a soft grey sheen at shoulder height by the cell's edge, densest at its middle
    m = p.stain_mask(128, 128, 114, 40, 5, 22, 0.5)
    m2 = p.stain_mask(128, 128, 114, 40, 3, 14, 0.4)
    G[m] *= 0.9
    G[m2] *= 0.92
    p.grain(W_GHOST, 0.02)

    # kitchen: an older paper the last tenant put up and the steam has worked at: nicotine yellow,
    # a brown diagonal trellis with small rust flowers, grease freckling, a splash band, the seam
    # (1.3 x 0.65 m: 128 x 64, mirror-safe)
    K = p.reg(W_KITCHEN)
    p.fill(W_KITCHEN, '#a08e5c')
    # a thin diagonal trellis (mirror-safe: the two diagonals swap under x -> 127 - x), a small
    # four-petal flower in rust at every crossing
    for y in range(64):
        for x in range(128):
            a = (x + y) % 16
            b = (x - y) % 16
            if a == 0 or b == 15:
                K[y, x] = K[y, x] * 0.45 + p.hex('#7a6442') * 0.55
    for y in range(64):
        for x in range(128):
            if (x + y) % 16 == 8 and (x - y) % 16 == 7:
                for dx, dy in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)):
                    xx, yy = x + dx, y + dy
                    if 0 <= xx < 128 and 0 <= yy < 64:
                        K[yy, xx] = p.hex('#8c5232') if (dx or dy) else p.hex('#c09a5a')
    p.mottle(W_KITCHEN, 14, 0.12, steps=4)
    for _ in range(160):
        x, y = int(p.rng.random() * 128), int(p.rng.random() * 64)
        K[y, x] *= 0.7 + 0.2 * p.rng.random()
    p.stain(W_KITCHEN, 30, 22, 9, 6, '#7a6438', 0.28, 0.85, 0.5)
    p.stain(W_KITCHEN, 98, 44, 6, 8, '#76603a', 0.25, 0.88, 0.5)
    K[:, 63] *= 0.84
    K[:, 64] *= 1.05
    p.grain(W_KITCHEN, 0.04)

    # ceiling: the shell's plaster (S_PLASTER's colour and grain) and a water mark from the flat
    # upstairs: three tide rings gone brown, a darker heart, a hairline crack through it
    p.fill(W_CEILSTAIN, '#a49e8e')
    p.mottle(W_CEILSTAIN, 14, 0.08, steps=4)
    tide_stain(p, W_CEILSTAIN, 66, 30, 30, 20, '#8c7c5c', 0.38, 0.8, 0.45, rings=3)
    tide_stain(p, W_CEILSTAIN, 70, 32, 10, 7, '#6e5c40', 0.3, 0.86, 0.4)
    p.grain(W_CEILSTAIN, 0.03)
    # the crack the water found: through the mark's heart, out both ways (two texels wide, a lip, a halo)
    crack(p, W_CEILSTAIN, (66, 32), 2.95, 36, seed=2311, core=0.5, branches=1)
    crack(p, W_CEILSTAIN, (68, 33), -0.15, 34, seed=2312, core=0.5, branches=1)
    p.posterize(32)
    return p.save(path, 'T_ApartmentWalls_D')


def paint_props(path):
    p = pk.Paint(256, seed=57, base=(0.5, 0.5, 0.5))
    # couch: brown-olive corduroy, wales along v, the seat worn shiny-pale where she sits
    C = p.reg(P_COUCH)
    p.fill(P_COUCH, '#5a5238')
    p.stripes(P_COUCH, 3, 1, '#4a432c', 0.7)
    p.mottle(P_COUCH, 12, 0.08, steps=4)
    m = p.stain_mask(64, 64, 32, 30, 20, 18, 0.4, 6)
    C[m] = C[m] * 0.8 + p.hex('#7a7258') * 0.2
    p.stain(P_COUCH, 48, 50, 6, 5, '#3a3424', 0.4, 0.8, 0.4)
    p.grain(P_COUCH, 0.05)
    # the throw: granny squares, 8 x 8 of them (ART r9 #8: four big squares a side stretched to
    # 30 cm tiles read as a geometric mass in the wake shot; at ~14 cm each, with rings of colour
    # round a cream centre and a dark joining round, it reads as crochet), mustard, rust, moss
    # and oatmeal, a few faded; the top row (v 0.9..1) is the reverse for the turned-back edge
    p.fill(P_THROW, '#6a5430')
    ring = ['#8a6a2c', '#7a3e28', '#5c5a3a', '#8a7c58', '#6e4a2a']
    for i in range(8):
        for j in range(8):
            x0, y0 = 64 + i * 8, 192 + j * 8
            r = (x0, y0, x0 + 8, y0 + 8)
            R = p.reg(r)
            a, b = ring[(i * 3 + j * 5) % 5], ring[(i + j * 2 + 2) % 5]
            R[:, :] = p.hex(a)
            R[2:6, 2:6] = p.hex(b)
            R[3:5, 3:5] = p.hex('#c8b890')
            R[0, :] = p.hex('#2a2420')
            R[:, 0] = p.hex('#2a2420')
            if (i * 7 + j * 3) % 9 == 0:
                R[:, :] = R * 0.82 + p.hex('#9a9078') * 0.18  # sun-faded
    Rv = p.reg((64, 249, 128, 256))
    Rv[:, :] = Rv * 0.6 + p.hex('#3a3024') * 0.4  # the reverse: the same colours seen through the stitches, darker
    p.grain(P_THROW, 0.1, run=1)
    # wood veneer: teak laminate with grain, a ring, a scorch, edge chips
    p.fill(P_WOOD, '#6a4630')
    Wd = p.reg(P_WOOD)
    for y in range(64):
        Wd[y, :] *= 0.9 + 0.12 * math.sin(y * 0.9 + 2 * math.sin(y * 0.13))
    p.mottle(P_WOOD, 16, 0.08, steps=4)
    p.stain(P_WOOD, 20, 44, 7, 7, '#4a3022', 0.0, 0.6, 0.15)
    p.stain(P_WOOD, 40, 20, 7, 6, '#3a2618', 0.3, 0.7, 0.3)
    p.grain(P_WOOD, 0.05, run=3)
    # CRT plastic: charcoal with a faux-wood band, a speaker grille block, two knobs, a badge
    p.fill(P_CRT, '#2c2c2a')
    p.mottle(P_CRT, 10, 0.06)
    Cr = p.reg(P_CRT)
    Cr[0:14, :] = p.hex('#3a2e24')
    for y in range(2, 12, 2):
        Cr[y, 4:40] = p.hex('#1a1a18')
    Cr[4:10, 46:52] = p.hex('#8a8a84')
    Cr[4:10, 54:60] = p.hex('#8a8a84')
    Cr[58:61, 4:18] = p.hex('#a8a090')
    p.grain(P_CRT, 0.04)
    # kitchen laminate: speckled cream formica, a burn, knife cuts
    p.fill(P_LAMINATE, '#a49a80')
    p.grain(P_LAMINATE, 0.1)
    for _ in range(80):
        x, y = int(p.rng.random() * 64), int(p.rng.random() * 32)
        p.reg(P_LAMINATE)[y, x] = p.hex('#6a6252')
    p.stain(P_LAMINATE, 50, 14, 5, 4, '#3a2a1e', 0.6, 0.6, 0.4)
    for k in range(5):
        p.line(P_LAMINATE, (10 + k * 3, 4), (16 + k * 3, 12), 0.85)
    # cream cupboard paint with a door groove, a handle shadow
    p.fill(P_CREAM, '#b0a688')
    p.mottle(P_CREAM, 10, 0.06, steps=3)
    p.reg(P_CREAM)[:, 31:33] = p.hex('#5a5240')
    p.reg(P_CREAM)[0:3] *= 0.7
    p.stain(P_CREAM, 16, 20, 6, 8, '#8a7c5c', 0.3, 0.9, 0.4)
    # fridge enamel: a rounded 60s white gone to cream, rust at the foot
    p.fill(P_ENAMEL, '#bcb6a2')
    p.mottle(P_ENAMEL, 12, 0.05)
    p.reg(P_ENAMEL)[0:4] = p.hex('#7a5a40')
    p.runs(P_ENAMEL, 4, 60, 6, 5, (2, 6), '#8a6a48', 0.6)
    p.fill(P_METAL, '#8a8c88')
    p.mottle(P_METAL, 6, 0.1)
    p.grain(P_METAL, 0.06)
    p.fill(P_DARK, '#222220')
    p.mottle(P_DARK, 6, 0.1)
    # takeaway carton: white card with a red pagoda print, grease
    p.fill(P_CARTON, '#c8c0aa')
    p.reg(P_CARTON)[10:22, 8:24] = p.hex('#9a2a22')
    p.reg(P_CARTON)[14:18, 12:20] = p.hex('#c8c0aa')
    p.stain(P_CARTON, 22, 6, 6, 4, '#a08a58', 0.4, 0.8, 0.4)
    # mugs: left half hers (chipped white, tea-stained), right half the other one: dark green,
    # a little faded sun printed on it, never stained (it is never used)
    p.fill((32, 128, 48, 160), '#b8b2a2')
    p.reg((32, 128, 48, 160))[26:30, :] = p.hex('#7a5a3a')
    p.fill((48, 128, 64, 160), '#2e4a3a')
    p.reg((48, 128, 64, 160))[12:18, 5:11] = p.hex('#c8a050')
    p.reg((48, 128, 64, 160))[14:16, 3:13] = p.hex('#c8a050')
    # paper: envelopes and window envelopes, an address block, a red FINAL stamp
    p.fill(P_PAPER, '#b6ae98')
    E = p.reg(P_PAPER)
    for y in (8, 11, 14):
        E[y, 6:22] *= 0.55
    E[20:26, 4:16] = p.hex('#8a96a0')
    E[2:6, 18:30] = p.hex('#9a2c24')
    p.mottle(P_PAPER, 8, 0.05)
    # Halcyon flyer: sky blue and white, the halo mark in gold
    p.fill(P_FLYER, '#5aa0d4')
    Fl = p.reg(P_FLYER)
    Fl[18:28, 10:22] = p.hex('#f0c060')
    Fl[8:12, 4:28] = p.hex('#e8eef0')
    Fl[4:6, 6:26] = p.hex('#e8eef0')
    # (unused since the print became T_AptPhoto_D, kept for the atlas layout) the photo of her parents: a seaside before the suits. A grey-green sea, a sand strip,
    # a man and a woman, a small girl on his shoulders, all faded to the cyan side
    Ph = p.reg(P_PHOTO)
    p.fill(P_PHOTO, '#e4dccb')  # the print's white border
    Ph[4:44, 3:29] = p.hex('#8aa0a0')  # sky
    Ph[4:20, 3:29] = p.hex('#b4a888')  # sand
    Ph[18:24, 3:29] = p.hex('#5a7a7c')  # sea
    # father (left, taller), girl on his shoulders, mother (right) arm round him
    Ph[8:30, 9:14] = p.hex('#3e4a5a')
    Ph[30:34, 10:13] = p.hex('#c49a80')
    Ph[33:35, 10:13] = p.hex('#3a2a20')
    Ph[34:40, 9:14] = p.hex('#c86a4a')  # the girl's red coat
    Ph[40:43, 10:13] = p.hex('#c49a80')
    Ph[42:44, 10:13] = p.hex('#4a3020')
    Ph[8:27, 16:21] = p.hex('#7a5a6a')
    Ph[27:31, 17:20] = p.hex('#d0a888')
    Ph[29:32, 16:21] = p.hex('#5a3a2a')
    Ph[20:22, 13:17] = p.hex('#7a5a6a')
    p.mottle((131, 116, 157, 156), 6, 0.08)
    # photo fading: a corner gone to cyan and the varnish crazed
    Ph[30:44, 22:29] = Ph[30:44, 22:29] * 0.7 + p.hex('#a8c4c4') * 0.3
    # picture frame: dark stained wood with a bevel line
    p.fill(P_FRAME, '#3e2a1e')
    p.reg(P_FRAME)[:, 0:2] *= 1.4
    p.mottle(P_FRAME, 6, 0.1)
    # suit webbing: Halcyon grey nylon, stitched, the safety-yellow tab
    p.fill(P_STRAP, '#4c4a40')
    p.stripes(P_STRAP, 2, 1, '#3e3c34', 0.6, axis=1)
    p.reg(P_STRAP)[:, 3] = p.hex('#6a6658')
    p.reg(P_STRAP)[:, 28] = p.hex('#6a6658')
    p.reg(P_STRAP)[12:18, 10:22] = p.hex('#a89436')
    # suit box: off-white ABS, a recessed seam, the halo mark, a serial plate
    p.fill(P_SUITBOX, '#a8a69a')
    p.mottle(P_SUITBOX, 8, 0.05)
    Sb = p.reg(P_SUITBOX)
    Sb[2:4, :] = p.hex('#6a6a62')
    Sb[24:29, 4:9] = p.hex('#c8a040')
    Sb[24:26, 12:28] = p.hex('#4a4a44')
    # dead screen glass, a board, the pegboard
    p.fill(P_GLASS, '#1c2226')
    p.reg(P_GLASS)[20:24, 4:20] = p.hex('#2e383e')
    p.fill(P_PCB, '#2a4a30')
    for _ in range(40):
        x, y = int(p.rng.random() * 30), int(p.rng.random() * 30)
        p.reg(P_PCB)[y:y + 2, x:x + 3] = [p.hex('#8a7a40'), p.hex('#3a2a20'), p.hex('#9a9a90')][int(p.rng.random() * 3)]
    p.stripes(P_PCB, 6, 1, '#4a6a40', 0.5, axis=1)
    p.fill(P_PEG, '#8a7454')
    Pg = p.reg(P_PEG)
    Pg[2::4, 2::4] = p.hex('#2a2218')
    # tool outlines in marker where tools hang (a few missing: she has them out on the bench)
    for (x0, y0, w, h) in ((8, 6, 4, 18), (20, 8, 14, 4), (40, 4, 6, 22)):
        Pg[y0:y0 + h, x0] = p.hex('#1a1612')
        Pg[y0:y0 + h, x0 + w] = p.hex('#1a1612')
        Pg[y0, x0:x0 + w] = p.hex('#1a1612')
        Pg[y0 + h, x0:x0 + w + 1] = p.hex('#1a1612')
    # rug: a worn red-brown oriental, a medallion, fringe ends, a dark coffee stain
    Rg = p.reg(P_RUG)
    p.fill(P_RUG, '#5e2c22')
    Rg[2:46, 2:62] = p.hex('#4a2a24')
    Rg[5:43, 5:59] = p.hex('#6e3426')
    yy, xx = np.mgrid[0:48, 0:64]
    md = (np.abs(xx - 32) / 16 + np.abs(yy - 24) / 12) < 1
    Rg[md] = p.hex('#3a3a44')
    md2 = (np.abs(xx - 32) / 9 + np.abs(yy - 24) / 6) < 1
    Rg[md2] = p.hex('#8a6a3a')
    p.mottle(P_RUG, 8, 0.1, steps=4)
    p.grain(P_RUG, 0.14)
    Rg[:, 0:2] = p.hex('#9a8a6a')
    Rg[:, 62:64] = p.hex('#9a8a6a')
    m = p.stain_mask(64, 48, 46, 30, 8, 6, 0.4, 3)
    Rg[m] *= 0.6
    m = p.stain_mask(64, 48, 30, 18, 22, 10, 0.4, 6)
    Rg[m] = Rg[m] * 0.8 + p.hex('#6a5a50') * 0.2  # worn to the weft down the middle
    # blinds: yellowed white slats
    p.fill(P_BLIND, '#b4ac94')
    p.stripes(P_BLIND, 8, 1, '#7a745e', 0.7, axis=1)
    p.mottle(P_BLIND, 10, 0.08)
    # boots (black leather, scuffed toes, a sole), jeans (worn indigo), lamp shade green
    p.fill(P_BOOT, '#242020')
    p.reg(P_BOOT)[0:6] = p.hex('#3a3630')
    p.mottle(P_BOOT, 4, 0.2)
    p.reg(P_BOOT)[20:26, 10:20] = p.hex('#4a4440')
    p.fill(P_JEANS, '#2e3646')
    p.stripes(P_JEANS, 2, 1, '#3c4456', 0.5)
    p.mottle(P_JEANS, 6, 0.12)
    p.fill(P_SHADE, '#2e4a38')
    p.reg(P_SHADE)[0:6] = p.hex('#c8c2a8')
    p.mottle(P_SHADE, 6, 0.08)
    # labels: the pill bottle (amber with a white label), the remote's buttons
    p.fill(P_LABEL, '#8a4a1a')
    p.reg(P_LABEL)[8:24, 4:28] = p.hex('#d8d4c8')
    for y in (12, 16, 20):
        p.reg(P_LABEL)[y, 6:24] = p.hex('#3a3a3a')
    p.reg(P_LABEL)[0:32, 16:32] = p.hex('#1e1e1e')
    for y in range(4, 28, 5):
        for x in (19, 24, 29):
            p.reg(P_LABEL)[y:y + 2, x - 1:x + 1] = p.hex('#6a6a64')
    p.reg(P_LABEL)[26:29, 18:22] = p.hex('#9a2a22')
    # a child's drawing on the fridge (June's: a house, a sun, two stick figures, one with a box on)
    Dr = p.reg(P_DRAWING)
    p.fill(P_DRAWING, '#d4d0c0')
    Dr[4:5, 2:30] = p.hex('#4a8a3a')
    Dr[5:15, 6:16] = p.hex('#c84a3a')
    Dr[15:20, 5:17] = p.hex('#3a4ac8')
    Dr[24:29, 22:27] = p.hex('#e8b830')
    Dr[5:14, 20] = p.hex('#2a2a2a')
    Dr[5:14, 25] = p.hex('#2a2a2a')
    Dr[9:12, 24:27] = p.hex('#8a8a8a')
    # calendar: a grid of days, the past ones struck through, one circled in red (Unity Night)
    Ca = p.reg(P_CALENDAR)
    p.fill(P_CALENDAR, '#c8c2b0')
    Ca[24:32, :] = p.hex('#5a8ab4')
    for i in range(5):
        for j in range(7):
            x, y = 2 + j * 4, 20 - i * 4
            Ca[y:y + 3, x:x + 3] = p.hex('#9a9484')
            if i * 7 + j < 19:
                Ca[y + 1, x:x + 3] = p.hex('#2a2a2a')
    Ca[2:7, 21:28] = p.hex('#c83a2a')
    Ca[3:6, 22:27] = p.hex('#c8c2b0')
    # the year in the header band (Phase 8: the demo from 1.1 on is 2017; dates live on props, never in dialogue)
    digits = {'2': ['110', '001', '010', '100', '111'], '0': ['111', '101', '101', '101', '111'],
              '1': ['010', '110', '010', '010', '111'], '7': ['111', '001', '010', '010', '010']}
    for i, ch in enumerate('2017'):
        for r_, row in enumerate(digits[ch]):
            for c_, bit in enumerate(row):
                if bit == '1':
                    Ca[30 - r_, 9 + i * 4 + c_] = p.hex('#eef0ea')
    # books and VHS spines; a dead plant; a towel; her sweater knit; brass; tapes
    Bk = p.reg(P_BOOKS)
    for x in range(0, 64, 3):
        Bk[:, x:x + 3] = p.hex(['#4a3a2a', '#2a3a4a', '#6a2a24', '#3a4a34', '#8a7a5a', '#1e1e22'][int(p.rng.random() * 6)])
        Bk[22:24, x:x + 2] = p.hex('#a89a6a')
    p.mottle(P_BOOKS, 6, 0.12)
    p.fill(P_PLANT, '#5a4a2a')
    p.reg(P_PLANT)[16:32, :] = p.hex('#6a5a32')
    p.reg(P_PLANT)[0:16, :] = p.hex('#7a4030')
    p.mottle(P_PLANT, 4, 0.2)
    p.fill(P_TOWEL, '#6a7a7a')
    p.stripes(P_TOWEL, 10, 2, '#4a5a5a', 0.8, axis=1)
    p.grain(P_TOWEL, 0.15)
    p.fill(P_KNIT, '#3a3a3e')
    p.grain(P_KNIT, 0.15, run=2)
    p.stripes(P_KNIT, 2, 1, '#2e2e32', 0.5)
    # polished brass, worn bright where hands go: a sheen from a hot top edge to a dark lower
    # one on every face (the boxes map the whole swatch per face), so a lock reads as metal
    # catching the light even at 320 x 240
    Br = p.reg(P_BRASS)
    top, mid, low = p.hex('#f0d488'), p.hex('#b89046'), p.hex('#5e4620')
    for j in range(Br.shape[0]):
        f = j / (Br.shape[0] - 1)
        Br[j, :] = (top * (1 - f / 0.35) + mid * (f / 0.35)) if f < 0.35 else (mid * (1 - (f - 0.35) / 0.65) + low * ((f - 0.35) / 0.65))
    Br[2:5, 6:26] = p.hex('#fff0b8')  # the hot streak
    p.mottle(P_BRASS, 4, 0.08)
    Tp = p.reg(P_TAPES)
    p.fill(P_TAPES, '#1a1a1a')
    for x in range(0, 64, 4):
        Tp[8:24, x + 1:x + 3] = p.hex(['#c8c0a8', '#d8b040', '#a8b8c8'][int(p.rng.random() * 3)])
    p.fill(P_PAPERSHADE, '#c8b890')
    p.mottle(P_PAPERSHADE, 6, 0.08)
    p.stripes(P_PAPERSHADE, 6, 1, '#a89870', 0.6, axis=1)
    p.fill(P_CABLE, '#1e1e1c')
    p.fill(P_COPPER, '#8a5a3a')
    p.stripes(P_COPPER, 2, 1, '#6a4028', 0.6, axis=1)
    p.fill(P_LEDR, '#40ff60')
    # her hand (warm, a little grey in the morning light; a knuckle line)
    p.fill(P_SKIN, '#a07962')
    p.mottle(P_SKIN, 4, 0.06)
    p.reg(P_SKIN)[6:8, :] = p.reg(P_SKIN)[6:8, :] * 0.85
    # the rain mac on the hook: tea-coloured gabardine gone dull, a seam down each side and the
    # back, the belt loops, a darker damp tide-mark round the hem, the collar's grease line,
    # pocket flaps, a missing button's threads; u runs round the coat, v down it (top = collar)
    Ct = p.reg(P_COAT)
    p.fill(P_COAT, '#6e6248')
    p.mottle(P_COAT, 6, 0.1, steps=4)
    p.stripes(P_COAT, 2, 1, '#62573f', 0.4, axis=1)  # the gabardine's twill
    for x in (0, 16, 32, 48):  # side and back seams, the front edge
        Ct[:, x] = Ct[:, x] * 0.7
    Ct[0:5, :] = Ct[0:5, :] * 0.72 + p.hex('#3e3628') * 0.28  # damp at the hem
    Ct[5, :] = p.hex('#4a4232')
    Ct[28:32, :] = Ct[28:32, :] * 0.78  # the collar's underside and its grease
    for x in (6, 22, 38, 54):  # belt loops at the waist
        Ct[17:20, x:x + 2] = p.hex('#4e4634')
    for x in (4, 40):  # pocket flaps
        Ct[11:13, x:x + 8] = p.hex('#564c38')
        Ct[10, x:x + 8] = p.hex('#3e3628')
    for y in (24, 19, 14):  # buttons down the front edge; the middle one gone, its threads left
        Ct[y:y + 2, 61:63] = p.hex('#2a2620') if y != 19 else p.hex('#8a7a5a')
    p.stain(P_COAT, 44, 22, 5, 4, '#4a4030', 0.35, 0.8, 0.4)
    p.grain(P_COAT, 0.06)
    p.fill(P_SCREENOFF, '#232a2e')
    p.reg(P_SCREENOFF)[18:24, 4:14] = p.hex('#3a464c')
    paint_tiles(p)
    p.posterize(32)
    return p.save(path, 'T_ApartmentProps_D')


def paint_tiles(p):
    """
    The splashback's eight tiles (P_TILES): 1970s glazed squares gone nicotine cream, a cushion
    edge (lit above and left, shaded below and right), grout gone grey-brown; the variants carry
    the room's history: a chip, a crack, grease and its spatter over the hob, a burn behind the
    back ring, the tide line from the tap, one tile gone and its adhesive left. Every mark is at
    least two texels (the tile is ~1:1 on screen from the room). Own rng: the atlas's is untouched.
    """
    rng = np.random.default_rng(613)
    glaze = p.hex('#aea88e')
    grout = p.hex('#6c6758')
    for k, r in enumerate(P_TILES):
        T = p.reg(r)
        tone = 0.94 + 0.1 * rng.random()
        T[:] = glaze * tone
        # glaze: a faint mottle in the firing, a soft sheen across the upper left
        nz = p.fbm(16, 16, 5.0)
        T *= (1 + 0.06 * (nz - 0.5) * 2)[:, :, None]
        T[9:14, 2:7] = T[9:14, 2:7] * 0.85 + p.hex('#d6d2c0') * 0.15
        # the cushion edge: a lit rim along the top, a shaded one along the bottom, the sides alike
        # (so a tile mirrored left to right keeps the hood's light from above)
        T[14, 1:15] = T[14, 1:15] * 0.7 + p.hex('#d8d4c2') * 0.3
        T[1, 1:15] *= 0.8
        T[1:14, 1] *= 0.9
        T[1:14, 14] *= 0.9
        # grout: one texel each side (two between tiles), dirtier toward the bottom of the tile
        g = grout * (0.9 + 0.2 * rng.random())
        T[0, :] = g * 0.85
        T[15, :] = g
        T[:, 0] = g * 0.92
        T[:, 15] = g * 0.92
        if k == 1:  # a chipped corner, the biscuit showing pinkish-grey
            for (y, x0, x1) in ((14, 11, 15), (13, 12, 15), (12, 13, 15)):
                T[y, x0:x1] = p.hex('#8c7c6c')
            T[11, 13:15] = p.hex('#6a5c4e')
        elif k == 2:  # cracked corner to edge: a two-texel dark line, its lip, grime in it
            for i in range(13):
                x, y = 2 + i, 13 - int(i * 0.8 + (1 if 4 < i < 9 else 0))
                T[y, x:x + 2] = T[y, x:x + 2] * 0.5 + p.hex('#3a3226') * 0.3
                if y - 1 >= 1:
                    T[y - 1, x] = T[y - 1, x] * 0.8 + p.hex('#e0dccc') * 0.2
        elif k in (3, 4, 7):  # grease: an amber film, heavier low, a run or two, spatter
            film = {3: 0.62, 4: 0.32, 7: 0.66}[k]
            ys = np.arange(16, dtype=np.float32)[:, None]
            f = film * (1.0 - ys / 22.0) * (0.8 + 0.4 * p.fbm(16, 16, 4.0))
            T[:] = T * (1 - f[:, :, None]) + p.hex('#7a5626') * f[:, :, None]
            for _ in range(3 if k != 4 else 5):
                x, y = 1 + int(rng.random() * 13), 2 + int(rng.random() * 12)
                T[y:y + 2, x:x + 2] = T[y:y + 2, x:x + 2] * 0.62 + p.hex('#6a4820') * 0.38
            if k in (3, 7):
                x = 4 + int(rng.random() * 8)
                T[3:10, x:x + 2] = T[3:10, x:x + 2] * 0.7 + p.hex('#6a4a20') * 0.3
                T[2:4, x:x + 2] *= 0.75
            if k == 7:  # the scorch from a pan pushed back too far
                m = p.stain_mask(16, 16, 8, 3, 6, 4, 0.4, 3)
                T[m] = T[m] * 0.55 + p.hex('#2e2418') * 0.45
            T[0, :] *= 0.8
            T[:, 0] *= 0.85  # the grout round it browned too
            T[:, 15] *= 0.85
            T[15, :] *= 0.9
        elif k == 5:  # missing: grey adhesive in combed ridges, the grout's broken edge, a shard
            T[1:15, 1:15] = p.hex('#6c685c')
            for y in range(2, 15, 3):
                T[y, 1:15] = p.hex('#4e4a40')
            T[1:15, 1] *= 0.6
            T[14, 1:15] *= 0.6
            T[1:5, 10:15] = glaze * 0.9  # the shard still stuck at the bottom right
            T[5, 11:15] = p.hex('#4a4438')
            T[2:5, 10] = p.hex('#4a4438')
            T[2, 11:15] = T[2, 11:15] * 0.8
            T[0, 3:9] = p.hex('#3c382e')  # the grout chipped out with it
            T[15, 5:12] = p.hex('#3c382e')
        elif k == 6:  # limescale from the tap's splash: a dull grey-white film low on the tile, no outline
            m = p.stain_mask(16, 16, 8, 3, 7, 4, 0.35, 3)
            T[m] = T[m] * 0.8 + p.hex('#a8a494') * 0.2
            T[1:3, 1:15] *= 0.9
        p.grain(r, 0.03)


# ---------------------------------------------------------------------------
# geometry helpers
# ---------------------------------------------------------------------------

def breaks(a, b, tile, cell):
    """
    Cut points of [a, b]: every multiple of cell and every tile edge. A cell that does not divide
    the tile (the landing's 0.5 m rows on 1.3 m paper) would otherwise straddle a tile edge and
    map past the atlas rect into its neighbours (ART p4r1 #5: a black and teal band of the street's
    shutters round the landing at 1.3-1.5 m, through the peephole).
    """
    s = {round(a, 6), round(b, 6)}
    for step in (cell, tile):
        k = math.floor(a / step) + 1
        while k * step < b - 1e-6:
            s.add(round(k * step, 6))
            k += 1
    return sorted(s)


def panel(m, P, u0, u1, v0, v1, r, tu, tv, cu, cv):
    """
    A flat surface P(u, v) (room frame, u x v = its normal) over [u0,u1] x [v0,v1], cut into cells
    of cu x cv (Gouraud light needs vertices) and mapped onto atlas rect r once per tu x tv metres
    (an atlas cannot repeat: each tile maps the rect once, continuous across pieces).
    """
    us = breaks(u0, u1, tu, cu)
    vs = breaks(v0, v1, tv, cv)
    for i in range(len(us) - 1):
        a, b = us[i], us[i + 1]
        ti = math.floor((a + b) / 2 / tu)
        ua, ub = a / tu - ti, b / tu - ti
        for j in range(len(vs) - 1):
            c, d = vs[j], vs[j + 1]
            tj = math.floor((c + d) / 2 / tv)
            va, vb = c / tv - tj, d / tv - tj
            m.quad([TR(*P(a, c)), TR(*P(b, c)), TR(*P(b, d)), TR(*P(a, d))], r, [(ua, va), (ub, va), (ub, vb), (ua, vb)])


def panel_tiles(m, P, u0, u1, v0, v1, pick, tu, tv, cu, cv):
    """
    panel() with a cell per tile: pick(ti, tj) -> (atlas rect, mirrored). A mirrored tile reads its
    cell right to left (the papers are mirror-safe), so two neighbours never show the same marks
    the same way round.
    """
    us = breaks(u0, u1, tu, cu)
    vs = breaks(v0, v1, tv, cv)
    for i in range(len(us) - 1):
        a, b = us[i], us[i + 1]
        ti = math.floor((a + b) / 2 / tu)
        ua, ub = a / tu - ti, b / tu - ti
        for j in range(len(vs) - 1):
            c, d = vs[j], vs[j + 1]
            tj = math.floor((c + d) / 2 / tv)
            va, vb = c / tv - tj, d / tv - tj
            r, mir = pick(ti, tj)
            xa, xb = (1 - ua, 1 - ub) if mir else (ua, ub)
            m.quad([TR(*P(a, c)), TR(*P(b, c)), TR(*P(b, d)), TR(*P(a, d))], r, [(xa, va), (xb, va), (xb, vb), (xa, vb)])


def rbox(m, c, size, r, **kw):
    """A box given in the room frame (centre, size x y z)."""
    m.box(TR(*c), (size[0], size[2], size[1]), r, **kw)


def merge(dst, src):
    off = len(dst.v)
    dst.v += src.v
    dst.f += [([i + off for i in ids], uvs) for ids, uvs in src.f]


def join_into(ob, other):
    """Join `other` into `ob` (one mesh, both material slots), with an explicit context, and check it took."""
    n = len(ob.data.polygons) + len(other.data.polygons)
    with bpy.context.temp_override(active_object=ob, object=ob, selected_objects=[ob, other], selected_editable_objects=[ob, other]):
        bpy.ops.object.join()
    assert len(ob.data.polygons) == n, f'join into {ob.name} failed'


def socket(name, at, parent, coll):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = 'PLAIN_AXES'
    e.empty_display_size = 0.05
    coll.objects.link(e)
    e.parent = parent
    e.location = Vector(at)
    return e


def face_dir(ob, axis, sign):
    """Flip every face of a flat emissive part to look along +/- axis (0 x, 1 y, 2 z)."""
    me = ob.data
    for p in me.polygons:
        if p.normal[axis] * sign < 0:
            p.flip()


def soft_box(m, c, size, r, bulge=0.02, nu=3, nv=2, top_only=False, seed=0):
    """A cushion: a box whose top (and sides) bow out a little, cells for the light."""
    cx, cy, cz = c
    sx, sy, sz = size

    def top(u, v):
        b = bulge * math.sin(math.pi * u) * math.sin(math.pi * v)
        return Vector((cx - sx / 2 + u * sx, cy - sy / 2 + v * sy, cz + sz / 2 + b))
    m.grid(top, nu, nv, r)
    if top_only:
        return
    # four sides, slightly convex
    def side(axis, sgn):
        def fn(u, v):
            if axis == 0:
                y = cy - sy / 2 + u * sy if sgn > 0 else cy + sy / 2 - u * sy
                return Vector((cx + sgn * (sx / 2 + bulge * 0.5 * math.sin(math.pi * u) * math.sin(math.pi * v)), y, cz - sz / 2 + v * sz))
            x = cx + sx / 2 - u * sx if sgn > 0 else cx - sx / 2 + u * sx
            return Vector((x, cy + sgn * (sy / 2 + bulge * 0.5 * math.sin(math.pi * u) * math.sin(math.pi * v)), cz - sz / 2 + v * sz))
        return fn
    for axis, sgn, n in ((0, 1, nv), (0, -1, nv), (1, 1, nu), (1, -1, nu)):
        m.grid(side(axis, sgn), n, 1, r)


# ---------------------------------------------------------------------------
# room shell (room space)
# ---------------------------------------------------------------------------

def shell_floor(mat):
    m = pk.PMesh()
    # boards along x; 2 m per atlas tile (64 px/m), cells of 0.5 m; P(u, v) = (u, 0, -v): normal +y
    panel(m, lambda u, v: (u, 0.0, -v), X0, X1, -Z1, -Z0, S_FLOOR, 2.0, 2.0, 0.5, 0.4)
    # the threshold under the front door: a hardwood strip, in two pieces split under the door
    # stop (ART r8 #3): the room's half is baked by the room alone, the landing's by its bulb, so
    # no landing light creeps along the strip under a closed leaf
    # The bathroom's doorway has its own (it used to have none: the boards stopped at the wall line
    # and the gap under its leaf looked down past the building to the street's daylight).
    for (x0, x1, zs) in ((DOOR[0], DOOR[1], DOOR_STOP_Z), (BATH[0], BATH[1], BATH_STOP_Z)):
        zc = zs + DOOR_STOP
        for (za, zb) in ((Z1, zc), (zc, Z1 + WALL_T)):
            rbox(m, ((x0 + x1) / 2, 0.006, (za + zb) / 2), (x1 - x0, 0.012, zb - za), S_TRIM, by_size=False)
    # a dark underlay 2 cm under the boards, out under the walls: a snapped crack where the boards
    # meet a threshold or a wall shows dark, never the street three storeys down
    panel(m, lambda u, v: (u, -0.02, -v), X0 - 0.2, X1 + 0.2, -(Z1 + 0.2), -(Z0 - 0.18), S_DARK, 1, 1, 1.6, 1.3)
    ob = m.to_object('SM_Apt_Floor', mat)
    cols = pk.ucx('SM_Apt_Floor', [(TR(0, -0.1, 0), (X1 - X0 + 0.4, Z1 - Z0 + 0.4, 0.2))])
    return ob, cols


CEIL_STAIN = (0.6, 2.6, -1.4, -0.4)  # x0 x1 z0 z1: the water mark's 2 x 1 m tile (between the couch and the kitchen)


def shell_ceiling(mat, wmat):
    m = pk.PMesh()
    sx0, sx1, sz0, sz1 = CEIL_STAIN
    for (a0, a1, b0, b1) in ((X0, X1, Z0, sz0), (X0, X1, sz1, Z1), (X0, sx0, sz0, sz1), (sx1, X1, sz0, sz1)):
        panel(m, lambda u, v: (u, H, v), a0, a1, b0, b1, S_PLASTER, 1.0, 1.0, 0.5, 0.6)
    w = pk.PMesh()
    # (u, v) = (x, z) from the tile's corner: v runs south, the cell is 2 x 1 m
    panel(w, lambda u, v: (sx0 + u, H, sz0 + v), 0, sx1 - sx0, 0, sz1 - sz0, W_CEILSTAIN, sx1 - sx0, sz1 - sz0, 0.5, 0.5)
    # picture rail / cornice: a cove strip round the top of the walls
    for (c, s) in (((0, H - 0.05, Z0 + 0.025), (X1 - X0, 0.1, 0.05)), ((0, H - 0.05, Z1 - 0.025), (X1 - X0, 0.1, 0.05)),
                   ((X0 + 0.025, H - 0.05, 0), (0.05, 0.1, Z1 - Z0)), ((X1 - 0.025, H - 0.05, 0), (0.05, 0.1, Z1 - Z0))):
        rbox(m, c, s, S_TRIM, skip=('+z',))
    ob = m.to_object('SM_Apt_Ceiling', mat)
    join_into(ob, w.to_object('stain', wmat))
    return ob, []


# Which paper each wall tile is (1.3 m tiles counted from the room's origin; tj 0 below 1.3 m):
# (wall, ti, tj) -> (cell, mirrored); the rest alternate the plain paper's two ways round. The damp
# rises under the window (its two tiles mirror into one bloom at x 0) and by the bathroom door; the
# ghost of a picture hangs over the TV and between the two doors; the kitchen end (the east wall) has its
# own older paper.
PAPER_TILES = {
    ('n', -1, 0): (W_DAMP, False), ('n', 0, 0): (W_DAMP, True),
    ('w', -2, 0): (W_DAMP, True),
    ('w', 0, 1): (W_GHOST, False),
    ('s', 0, 1): (W_GHOST, True),
}


def paper_pick(wall):
    def pick(ti, tj):
        hit = PAPER_TILES.get((wall, ti, tj))
        if hit:
            return hit
        return W_LIVING, (ti + tj + {'n': 0, 's': 1, 'w': 1, 'e': 0}[wall]) % 2 == 1
    return pick


def shell_walls(mat, wmat):
    m = pk.PMesh()
    mp = pk.PMesh()  # the papers, on T_ApartmentWalls_D
    TU = 1.3  # metres per wallpaper repeat
    C = 0.5

    def north(x0, x1, y0, y1):
        panel_tiles(mp, lambda u, v: (u, v, Z0), x0, x1, y0, y1, paper_pick('n'), TU, TU, 0.325, 0.325)

    def south(x0, x1, y0, y1):
        panel_tiles(mp, lambda u, v: (-u, v, Z1), -x1, -x0, y0, y1, paper_pick('s'), TU, TU, 0.325, 0.325)

    def west(z0, z1, y0, y1):
        panel_tiles(mp, lambda u, v: (X0, v, -u), -z1, -z0, y0, y1, paper_pick('w'), TU, TU, 0.325, 0.325)

    def east(z0, z1, y0, y1):
        # the kitchen paper: 1.3 x 0.65 m tiles, alternate rows mirrored
        panel_tiles(mp, lambda u, v: (X1, v, u), z0, z1, y0, y1, lambda ti, tj: (W_KITCHEN, (ti + tj) % 2 == 1), TU, TU / 2, 0.325, 0.325)

    top = H
    wx0, wx1, wy0, wy1 = WIN
    north(X0, wx0, 0, top)
    north(wx1, X1, 0, top)
    north(wx0, wx1, 0, wy0)
    north(wx0, wx1, wy1, top)
    # window reveal (the wall's thickness round the opening, plastered)
    d = WALL_T
    panel(m, lambda u, v: (wx0, v, Z0 - u), 0, d, wy0, wy1, S_PLASTER, 1, 1, d, 0.65)  # west jamb, faces +x
    panel(m, lambda u, v: (wx1, v, Z0 - d + u), 0, d, wy0, wy1, S_PLASTER, 1, 1, d, 0.65)  # east jamb, faces -x
    panel(m, lambda u, v: (u, wy1, Z0 - d + v), wx0, wx1, 0, d, S_PLASTER, 1, 1, 0.35, d)  # head, faces -y
    west(Z0, Z1, 0, top)
    east(Z0, Z1, 0, top)
    dx0, dx1, dh = DOOR
    bx0, bx1, bh = BATH
    south(X0, bx0, 0, top)
    south(bx1, dx0, 0, top)
    south(dx1, X1, 0, top)
    south(bx0, bx1, bh, top)
    south(dx0, dx1, dh, top)
    # door reveals
    for (a0, a1, hh) in ((dx0, dx1, dh), (bx0, bx1, bh)):
        panel(m, lambda u, v, a0=a0: (a0, v, Z1 + u), 0, d, 0, hh, S_TRIM, 1, 1, d, 0.7)
        panel(m, lambda u, v, a1=a1: (a1, v, Z1 + d - u), 0, d, 0, hh, S_TRIM, 1, 1, d, 0.7)
        panel(m, lambda u, v, a0=a0, a1=a1, hh=hh: (u, hh, Z1 + v), a0, a1, 0, d, S_TRIM, 1, 1, 0.45, d)
    # door stops (ART r8 #3: a 1 cm leaf-to-jamb gap let the reveal's landing-lit far half and,
    # at the bathroom, the void behind sparkle through as a dashed bright seam under vertex snap):
    # a 3 x 3 cm stop round each opening just behind its leaf, lapping the leaf's edge by 2 cm,
    # so there is no line of sight past a closed leaf, only the stop's own dark face. The front
    # leaf's back face is at z 2.4625 (mark apt_door 2.44 + DOOR_T / 2), the bathroom's at 2.49;
    # both open into the room, away from their stops.
    # Each stop runs 1 cm into the reveal's plaster, so no snapped sliver opens where it meets it.
    for (a0, a1, hh, zs) in ((dx0, dx1, dh, DOOR_STOP_Z), (bx0, bx1, bh, BATH_STOP_Z)):
        st, emb = DOOR_STOP, 0.01
        w = st + emb
        rbox(m, (a0 + st - w / 2, (hh + emb) / 2, zs + st / 2), (w, hh + emb, st), S_TRIM, by_size=False)
        rbox(m, (a1 - st + w / 2, (hh + emb) / 2, zs + st / 2), (w, hh + emb, st), S_TRIM, by_size=False)
        rbox(m, ((a0 + a1) / 2, hh - st + w / 2, zs + st / 2), (a1 - a0 - 2 * st, w, st), S_TRIM, by_size=False)
    # Dark liners inside the wall round every opening (the doors' jambs and heads, the window's
    # reveal): the shell is single faces, and under the PS1 vertex snap the T-junctions where a
    # reveal meets the paper, the casing or a stop open one-pixel cracks. Behind them was the wall's
    # void, and through it the landing's lit far wall (or the street): a dashed bright seam. Now a
    # crack shows this dark liner, 2 cm behind the plaster. They stop short of z 2.5 (the room's
    # bake; past it the landing's bulb lights a vertex) and inside the wall's faces.
    lz0, lz1, lin = Z1 + 0.002, Z1 + 0.095, 0.02
    for (a0, a1, hh) in ((dx0, dx1, dh), (bx0, bx1, bh)):
        panel(m, lambda u, v, a0=a0: (a0 - lin, v, -u), -lz1, -lz0, 0, hh + lin, S_DARK, 1, 1, 0.1, 0.7)  # faces +x
        panel(m, lambda u, v, a1=a1: (a1 + lin, v, u), lz0, lz1, 0, hh + lin, S_DARK, 1, 1, 0.1, 0.7)  # faces -x
        panel(m, lambda u, v, hh=hh: (u, hh + lin, v), a0 - lin, a1 + lin, lz0, lz1, S_DARK, 1, 1, 0.45, 0.1)  # faces -y
    # and a dark core in the south and north walls, 9 cm behind the paper (in front of the landing's
    # z 2.5 bake line), round the openings: a crack anywhere in those walls (a corner of a casing,
    # the picture rail) shows it, not the landing's lit far wall or the street
    zb = Z1 + 0.09
    for (x0, x1, y0, y1) in ((X0, bx0 - lin, 0, top), (bx1 + lin, dx0 - lin, 0, top), (dx1 + lin, X1, 0, top),
                             (bx0 - lin, bx1 + lin, bh + lin, top), (dx0 - lin, dx1 + lin, dh + lin, top)):
        panel(m, lambda u, v: (-u, v, zb), -x1, -x0, y0, y1, S_DARK, 1, 1, 1.5, 1.3)
    zn = Z0 - 0.09
    for (x0, x1, y0, y1) in ((X0, wx0 - lin, 0, top), (wx1 + lin, X1, 0, top), (wx0 - lin, wx1 + lin, 0, wy0 - lin), (wx0 - lin, wx1 + lin, wy1 + lin, top)):
        panel(m, lambda u, v: (u, v, zn), x0, x1, y0, y1, S_DARK, 1, 1, 1.5, 1.3)
    wz0, wz1 = Z0 - 0.002, Z0 - d + 0.002
    panel(m, lambda u, v: (wx0 - lin, v, -u), -wz0, -wz1, wy0 - lin, wy1 + lin, S_DARK, 1, 1, 0.15, 0.65)  # faces +x
    panel(m, lambda u, v: (wx1 + lin, v, u), wz1, wz0, wy0 - lin, wy1 + lin, S_DARK, 1, 1, 0.15, 0.65)  # faces -x
    panel(m, lambda u, v: (u, wy1 + lin, v), wx0 - lin, wx1 + lin, wz1, wz0, S_DARK, 1, 1, 0.35, 0.15)  # faces -y
    panel(m, lambda u, v: (u, wy0 - lin, -v), wx0 - lin, wx1 + lin, -wz0, -wz1, S_DARK, 1, 1, 0.35, 0.15)  # faces +y
    # behind the bathroom door there is no room (it is never opened): a dark backing across the
    # opening at the wall's far face, so no crack can ever show the void
    panel(m, lambda u, v: (-u, v, Z1 + d - 0.004), -bx1, -bx0, 0, bh, S_DARK, 1, 1, 0.4, 0.5)
    # skirting: a 12 cm board round the room (gaps at the doors)
    sk = 0.12
    for (c, s) in (((0, 0, Z0 + 0.012), (X1 - X0, sk, 0.024)), ((X0 + 0.012, 0, 0), (0.024, sk, Z1 - Z0)),
                   ((X1 - 0.012, 0, 0), (0.024, sk, Z1 - Z0))):
        rbox(m, (c[0], c[1] + sk / 2, c[2]), s, S_TRIM, skip=('-z',))
    for (a, b) in ((X0, bx0), (bx1, dx0), (dx1, X1)):
        rbox(m, ((a + b) / 2, sk / 2, Z1 - 0.012), (b - a, sk, 0.024), S_TRIM, skip=('-z',))
    # picture rail at 1.95 m (on all four walls; the window head cuts it)
    for (c, s) in (((0, 1.95, Z1 - 0.01), (X1 - X0, 0.04, 0.02)), ((X0 + 0.01, 1.95, 0), (0.02, 0.04, Z1 - Z0)),
                   ((X1 - 0.01, 1.95, 0), (0.02, 0.04, Z1 - Z0)), (((X0 + wx0) / 2, 1.95, Z0 + 0.01), (wx0 - X0, 0.04, 0.02)),
                   (((X1 + wx1) / 2, 1.95, Z0 + 0.01), (X1 - wx1, 0.04, 0.02))):
        rbox(m, c, s, S_TRIM)
    # the hallway face of the south wall (seen when the door opens, and through the peephole)
    panel(m, lambda u, v: (u, v, Z1 + d), dx0 - 2.2, dx0, 0, 2.5, S_PAPER, TU, TU, 0.65, 0.5)
    panel(m, lambda u, v: (u, v, Z1 + d), dx1, dx1 + 2.6, 0, 2.5, S_PAPER, TU, TU, 0.65, 0.5)
    panel(m, lambda u, v: (u, v, Z1 + d), dx0, dx1, dh, 2.5, S_PAPER, TU, TU, 0.45, 0.45)
    ob = m.to_object('SM_Apt_Walls', mat)
    join_into(ob, mp.to_object('papers', wmat))
    t = WALL_T
    boxes = [
        (TR(0, top / 2, Z0 - t / 2), (X1 - X0 + 2 * t, t, top)),  # north wall (the window's own UCX closes its opening)
        (TR(X0 - t / 2, top / 2, 0), (t, Z1 - Z0, top)),
        (TR(X1 + t / 2, top / 2, 0), (t, Z1 - Z0, top)),
        (TR((X0 + bx0) / 2, top / 2, Z1 + t / 2), (bx0 - X0, t, top)),
        (TR((bx1 + dx0) / 2, top / 2, Z1 + t / 2), (dx0 - bx1, t, top)),
        (TR((dx1 + X1) / 2, top / 2, Z1 + t / 2), (X1 - dx1, t, top)),
    ]
    # the north wall's UCX must leave the window opening clear for the view ray: split it
    boxes[0] = (TR((X0 + wx0) / 2, top / 2, Z0 - t / 2), (wx0 - X0 + t, t, top))
    boxes.insert(1, (TR((wx1 + X1) / 2, top / 2, Z0 - t / 2), (X1 - wx1 + t, t, top)))
    boxes.insert(2, (TR((wx0 + wx1) / 2, wy0 / 2, Z0 - t / 2), (wx1 - wx0, t, wy0)))
    cols = pk.ucx('SM_Apt_Walls', boxes)
    return ob, cols


def shell_hallway(mat):
    """The landing outside: 1.4 m wide, running east-west behind the south wall."""
    m = pk.PMesh()
    z0, z1 = Z1 + WALL_T, HALL_Z
    xa, xb = -1.5, 5.5
    hh = 2.5
    panel(m, lambda u, v: (u, 0.0, -v), xa, xb, -z1, -z0, S_LINO, 1.0, 1.0, 0.5, 0.45)
    panel(m, lambda u, v: (u, hh, v), xa, xb, z0, z1, S_PLASTER, 1.0, 1.0, 0.7, 0.45)
    panel(m, lambda u, v: (-u, v, z1), -xb, -xa, 0, hh, S_PAPER, 1.3, 1.3, 0.65, 0.5)  # far wall faces -z
    panel(m, lambda u, v: (xa, v, -u), -z1, -z0, 0, hh, S_PAPER, 1.3, 1.3, 0.4, 0.5)  # west end
    panel(m, lambda u, v: (xb, v, u), z0, z1, 0, hh, S_PAPER, 1.3, 1.3, 0.4, 0.5)  # east end (the stairs' way: dark)
    # two neighbours' doors on the far wall, one with a wreath of dead tinsel, one boarded
    for (x, boarded) in ((0.4, False), (3.9, True)):
        rbox(m, (x, 1.02, z1 - 0.02), (0.9, 2.04, 0.04), S_DOOR, skip=('+z',))
        rbox(m, (x, 2.08, z1 - 0.03), (1.04, 0.08, 0.06), S_TRIM)
        for s in (-1, 1):
            rbox(m, (x + s * 0.49, 1.04, z1 - 0.03), (0.06, 2.08, 0.06), S_TRIM)
        rbox(m, (x - 0.33, 1.0, z1 - 0.06), (0.04, 0.12, 0.04), S_IRON, by_size=False)
        if boarded:
            for k, y in enumerate((0.6, 1.2, 1.7)):
                rbox(m, (x, y, z1 - 0.07), (1.0, 0.16, 0.025), S_TRIM, rot=pk.rot_xyz(y=0) @ Matrix.Rotation(math.radians(6 - k * 5), 3, 'Y'))
    # skirting
    rbox(m, ((xa + xb) / 2, 0.06, z1 - 0.012), (xb - xa, 0.12, 0.024), S_TRIM, skip=('-z',))
    ob = m.to_object('SM_Apt_Hallway', mat)
    cols = pk.ucx('SM_Apt_Hallway', [(TR((xa + xb) / 2, -0.1, (z0 + z1) / 2), (xb - xa, z1 - z0, 0.2)),
                                     (TR((xa + xb) / 2, hh / 2, z1 + 0.05), (xb - xa, 0.1, hh))])
    return ob, cols


# ---------------------------------------------------------------------------
# the street (Blender local, pivot base centre, front -Y = toward the viewer)
# ---------------------------------------------------------------------------

def facade_block(mat):
    """18 m of the tenement opposite, five storeys, facing -Y (the viewer); base at z 0 (the street)."""
    m = pk.PMesh(density=16)
    W, FH = 18.0, 3.2
    floors = 5
    top = floors * FH + 0.8

    def wall(x0, x1, z0, z1):
        for i in range(int(math.ceil((x1 - x0) / 4.0 - 1e-6))):
            a = x0 + i * 4.0
            b = min(x1, a + 4.0)
            for j in range(int(math.ceil((z1 - z0) / 4.0 - 1e-6))):
                c = z0 + j * 4.0
                d = min(z1, c + 4.0)
                m.quad([Vector((a, 0, c)), Vector((b, 0, c)), Vector((b, 0, d)), Vector((a, 0, d))], S_BRICK,
                       [((a - x0) % 4 / 4, (c - z0) % 4 / 4), ((a - x0) % 4 / 4 + (b - a) / 4, (c - z0) % 4 / 4),
                        ((a - x0) % 4 / 4 + (b - a) / 4, (c - z0) % 4 / 4 + (d - c) / 4), ((a - x0) % 4 / 4, (c - z0) % 4 / 4 + (d - c) / 4)])

    bays = [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5]
    # ground floor: shop fronts with shutters between brick piers
    wall(-W / 2, W / 2, FH, top)

    def bill(x, z, w, h, r, tilt=0.0, uv=None):
        # a bill pasted on a shutter, centre (x, z), tilted `tilt` degrees, 1.5 cm proud
        c, sn = math.cos(math.radians(tilt)), math.sin(math.radians(tilt))
        pts = [Vector((x + c * u - sn * v, -0.035, z + sn * u + c * v)) for u, v in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2))]
        m.quad(pts, r, uv)

    # every shop its own (ART p4r2 #6): one let go with its shutter half up on a dark front, the
    # Halcyon ad pasted twice at different heights and a tilt, once torn, once torn down to
    # scraps, and the council's curfew notice over it all
    for k in range(len(bays)):
        x = bays[k]
        z0 = 1.55 if k == 1 else 0.2
        m.quad([Vector((x - 1.3, -0.02, z0)), Vector((x + 1.3, -0.02, z0)), Vector((x + 1.3, -0.02, 2.9)), Vector((x - 1.3, -0.02, 2.9))], S_SHUTTER,
               [(0, z0 / 2.9), (1, z0 / 2.9), (1, 1), (0, 1)])
    x = bays[1]
    m.quad([Vector((x - 1.3, -0.015, 0.2)), Vector((x + 1.3, -0.015, 0.2)), Vector((x + 1.3, -0.015, 1.55)), Vector((x - 1.3, -0.015, 1.55))], S_DARK)
    m.box((x, -0.06, 1.52), (2.6, 0.08, 0.07), S_IRON, by_size=False)  # the shutter's bottom bar
    bill(bays[0] - 0.35, 1.45, 0.78, 1.0, S_BILL_HALCYON, 2.5)
    bill(bays[2] + 0.3, 1.05, 0.8, 1.0, S_BILL_TORN, -3.0)
    bill(bays[3] - 0.55, 1.9, 0.55, 0.74, S_BILL_CURFEW, 1.0)
    bill(bays[3] + 0.4, 1.25, 0.78, 1.0, S_BILL_HALCYON, -1.5, [(1, 0), (0, 0), (0, 1), (1, 1)])
    bill(bays[4] + 0.1, 1.5, 0.4, 0.95, S_BILL_SCRAPS, 4.0)
    bill(bays[5] + 0.2, 1.7, 0.78, 1.0, S_BILL_HALCYON, -0.5)
    bill(bays[5] - 0.75, 0.95, 0.55, 0.74, S_BILL_CURFEW, -6.0)
    for x in [-9.0, -6.0, -3.0, 0.0, 3.0, 6.0, 9.0]:
        a, b = max(-W / 2, x - 0.2), min(W / 2, x + 0.2)
        m.box(((a + b) / 2, -0.05, FH / 2), (b - a, 0.1, FH), S_BRICK, by_size=False)
    m.box((0, -0.12, FH - 0.15), (W, 0.24, 0.3), S_CONC)  # fascia
    m.box((0, -0.02, 0.1), (W, 0.04, 0.2), S_CONC)
    # windows on the upper floors: a recessed bay quad each, sills proud
    for f in range(1, floors):
        z = f * FH + 0.7
        for k, x in enumerate(bays):
            # one flat long dead: the sash gone, the room behind it black (never lit in the glows)
            win = S_DARK if (f, k) == (3, 2) else S_FWIN
            m.quad([Vector((x - 0.6, 0.0, z)), Vector((x + 0.6, 0.0, z)), Vector((x + 0.6, 0.0, z + 1.7)), Vector((x - 0.6, 0.0, z + 1.7))], win)
            m.box((x, -0.06, z - 0.03), (1.4, 0.12, 0.08), S_CONC, by_size=False)
            if (f, k) == (2, 4):
                m.box((x, -0.03, z + 0.85), (1.1, 0.03, 1.5), S_TRIM, by_size=False)  # boarded
    # cornice and parapet
    m.box((0, -0.18, top - 0.3), (W, 0.36, 0.25), S_CONC)
    m.box((0, -0.05, top + 0.2), (W, 0.1, 0.5), S_BRICK)
    # drainpipe, its joints, and the leak down the brick under two of them (S_LEAK: the brick's own
    # courses, so the strip meets the wall without a seam)
    m.cyl((-3.0 + 0.35, -0.08, 0.2), (-3.0 + 0.35, -0.08, top - 0.3), 0.05, 5, S_IRON, caps=False)
    for zj in (FH + 0.1, 7.2, 10.4, 15.2):
        m.cyl((-2.65, -0.08, zj - 0.05), (-2.65, -0.08, zj + 0.05), 0.065, 5, S_IRON)
    for za in (5.2, 13.2):
        m.quad([Vector((-3.125, -0.005, za)), Vector((-2.125, -0.005, za)), Vector((-2.125, -0.005, za + 2.0)), Vector((-3.125, -0.005, za + 2.0))], S_LEAK,
               [(0, 0), (1, 0), (1, 1), (0, 1)])
    ob = m.to_object('SM_Apt_FacadeBlock', mat)
    cols = pk.ucx('SM_Apt_FacadeBlock', [((0, 0.25, top / 2), (W, 0.5, top))])
    return ob, cols


def street_block(mat):
    """18 m of street (x), from the facade opposite (y +7.5) to under Leah's window (y -7.5): pavements, kerbs, asphalt."""
    m = pk.PMesh(density=16)
    L = 18.0
    for (y0, y1, z, r) in ((-7.5, -5.0, 0.15, S_PAVE), (-5.0, 5.0, 0.0, S_ASPHALT), (5.0, 7.5, 0.15, S_PAVE)):
        n = 6
        for i in range(n):
            a = -L / 2 + i * L / n
            b = a + L / n
            m.quad([Vector((a, y0, z)), Vector((b, y0, z)), Vector((b, y1, z)), Vector((a, y1, z))], r)
    for y, s in ((-5.0, -1), (5.0, 1)):
        m.box((0, y + s * 0.08, 0.075), (L, 0.16, 0.15), S_CONC)
    # a lane line, broken
    for i in range(6):
        m.quad([Vector((-8 + i * 3, -0.06, 0.004)), Vector((-6.6 + i * 3, -0.06, 0.004)), Vector((-6.6 + i * 3, 0.06, 0.004)), Vector((-8 + i * 3, 0.06, 0.004))], S_PAVE, [(0, 0.95), (1, 0.95), (1, 1), (0, 1)])
    m.box((2.5, 4.6, 0.01), (0.6, 0.3, 0.02), S_IRON, by_size=False)  # drain grate
    ob = m.to_object('SM_Apt_Street', mat)
    return ob, []


def street_lamp(mat, emat, coll):
    m = pk.PMesh(density=64)
    m.cyl((0, 0, 0), (0, 0, 0.5), 0.13, 8, S_CONC)
    m.cyl((0, 0, 0.5), (0, 0, 5.6), 0.09, 8, S_CONC, r1=0.07)
    # the bracket arm out over the road (-Y: toward the viewer, over the street)
    m.cyl((0, 0, 5.5), (0, 0.0, 5.75), 0.07, 6, S_CONC)
    m.cyl((0, 0, 5.72), (0, -1.1, 5.95), 0.045, 6, S_IRON)
    # lantern: a shallow hood over a bowl
    lc = Vector((0, -1.25, 5.88))
    m.cyl(lc + Vector((0, 0, 0.1)), lc + Vector((0, 0, -0.02)), 0.24, 8, S_IRON, r1=0.3)
    ob = m.to_object('SM_StreetLamp', mat, coll)
    e = pk.PMesh(density=64)
    e.cyl(lc + Vector((0, 0, -0.02)), lc + Vector((0, 0, -0.14)), 0.26, 8, S_PAVE, r1=0.16)
    em = e.to_object('emit_lamp', emat, coll)
    em.parent = ob
    socks = [socket('SOCKET_Light', lc + Vector((0, 0, -0.2)), ob, coll)]
    cols = pk.ucx('SM_StreetLamp', [((0, 0, 2.8), (0.26, 0.26, 5.6))], coll)
    return ob, [em], cols, socks


# ---------------------------------------------------------------------------
# furniture
# ---------------------------------------------------------------------------

COUCH_W, COUCH_D = 1.86, 0.88
SEAT = 0.44


def extrude(m, prof, a, b, r, nu=6, warp=None):
    """
    A profile swept straight from `a` to `b` (Vectors): prof is a list of 3D offsets (the
    profile's plane holds the sweep's start at the origin). The rect runs u along the sweep,
    v along the profile's length, so the cloth's wales follow the form. warp(point, k, j) may
    push a point (a sag, a stuffed bay) before it is laid down (k 0..1 along the sweep, j the
    profile index). Returns the vertex rows (one per sweep step).
    """
    lens = [0.0]
    for i in range(1, len(prof)):
        lens.append(lens[-1] + (prof[i] - prof[i - 1]).length)
    total = lens[-1] or 1.0
    rows = []
    for i in range(nu + 1):
        k = i / nu
        row = []
        for j, q in enumerate(prof):
            pt = a.lerp(b, k) + q
            if warp:
                pt = warp(pt, k, j)
            row.append(m.vert(pt))
        rows.append(row)
    for i in range(nu):
        for j in range(len(prof) - 1):
            ids = [rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]]
            uvs = [(i / nu, lens[j] / total), ((i + 1) / nu, lens[j] / total), ((i + 1) / nu, lens[j + 1] / total), (i / nu, lens[j + 1] / total)]
            m.f.append((ids, [m._uv(r, u, v) for u, v in uvs]))
    return rows


def cap(m, pts, r, normal):
    """A flat-ish end cap (a fan round its centroid) over pts, wound to face `normal`."""
    normal = Vector(normal)
    c = sum(pts, Vector()) / len(pts)
    n = Vector()
    for i in range(len(pts)):
        n += (pts[i] - c).cross(pts[(i + 1) % len(pts)] - c)
    if n.dot(normal) < 0:
        pts = pts[::-1]
    lo = [min(p[i] for p in pts) for i in range(3)]
    hi = [max(p[i] for p in pts) for i in range(3)]
    ax = [i for i in range(3) if abs(normal[i]) < 0.5][:2]

    def uv(p):
        return tuple((p[i] - lo[i]) / max(1e-6, hi[i] - lo[i]) for i in ax)
    for i in range(len(pts)):
        p0, p1 = pts[i], pts[(i + 1) % len(pts)]
        ids = [m.vert(c), m.vert(p0), m.vert(p1)]
        m.f.append((ids, [m._uv(r, *uv(q)) for q in (c, p0, p1)]))


def arc(cy, cz, rad, a0, a1, n):
    """Points on a circle in the (y, z) plane, from angle a0 to a1 (degrees), n segments."""
    return [Vector((0, cy + rad * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cz + rad * math.sin(math.radians(a0 + (a1 - a0) * i / n)))) for i in range(n + 1)]


def couch(mat):
    """
    A tired three-seater in olive corduroy (ART r9 #8: it was a box with a box for a back): a
    stuffed back with a rolled top, swept along its width and sunk where she sleeps, rolled
    arms with scrolled fronts, two seat cushions with a gap between them (hers, the left, sunk
    and shiny), two back cushions leaning on the frame, a pleated skirt and turned feet.
    """
    m = pk.PMesh(density=110)
    W, D = COUCH_W, COUCH_D
    hw, hd = W / 2, D / 2
    arm = 0.19
    # plinth under the cushions, and the skirt across the front (pleated, a hand's depth)
    m.box((0, 0.03, 0.2), (W - 0.06, D - 0.12, 0.2), P_COUCH, skip=('-z',))

    def skirt_front(u, v):
        x = -hw + 0.02 + u * (W - 0.04)
        return Vector((x, -hd + 0.035 + 0.008 * math.sin(u * math.pi * 26), 0.07 + v * 0.23))
    m.grid(skirt_front, 26, 1, P_COUCH)
    for x in (-hw + 0.08, hw - 0.08):
        for y in (-hd + 0.1, hd - 0.1):
            m.cyl((x, y, 0.0), (x, y, 0.08), 0.022, 6, P_WOOD, r1=0.03)
    # seat cushions: a pillowed top (hers sunk), a rounded front, the sides showing the gap between them
    cw = 0.78
    for k, x in enumerate((-0.4, 0.4)):
        sag = 0.045 if k == 0 else 0.016
        x0 = x - cw / 2 + 0.006

        def top(u, v, x0=x0, sag=sag):
            bulge = 0.025 * math.sin(math.pi * u) * math.sin(math.pi * v)
            dip = sag * math.sin(math.pi * u) ** 1.5 * math.sin(math.pi * min(1.0, v * 1.15))
            return Vector((x0 + u * (cw - 0.012), -hd + 0.06 + v * 0.6, SEAT + bulge - dip))
        m.grid(top, 5, 4, P_COUCH)

        def front(u, v, x0=x0):
            a = math.radians(90 - 90 * v)  # the front roll, from the top edge round and down to the plinth
            return Vector((x0 + u * (cw - 0.012), -hd + 0.06 - 0.05 * math.cos(a) + 0.008 * math.sin(math.pi * u), SEAT - 0.07 + 0.07 * math.sin(a) - 0.075 * v))
        m.grid(front, 5, 3, P_COUCH)
        for sx, sgn in ((x0, -1), (x0 + cw - 0.012, 1)):
            pts = [Vector((sx, -hd + 0.01, 0.3)), Vector((sx, hd - 0.2, 0.3)), Vector((sx, hd - 0.2, SEAT)), Vector((sx, -hd + 0.06, SEAT))]
            cap(m, pts, P_COUCH, (sgn, 0, 0))
    # the back: a stuffed frame swept the full width, its top a roll, sunk at her end
    by = hd - 0.21
    prof = [Vector((0, by - 0.02, SEAT - 0.02)), Vector((0, by + 0.02, 0.62)), Vector((0, by + 0.05, 0.74))]
    prof += arc(hd - 0.11, 0.76, 0.105, 180, 0, 6)[1:]
    prof += [Vector((0, hd + 0.005, 0.58)), Vector((0, hd - 0.005, 0.3)), Vector((0, hd - 0.03, 0.1))]

    def back_warp(pt, k, j):
        x = pt.x
        # sunk where her head goes (the -X end), and stuffed proud in each of the three bays
        sink = 0.03 * math.exp(-((x + 0.45) / 0.35) ** 2)
        bay = 0.012 * abs(math.sin(math.pi * (x + hw) / (W / 3)))
        if 1 <= j <= 9:
            pt = pt + Vector((0, -bay, -sink if j >= 3 else 0))
        return pt
    rows = extrude(m, prof, Vector((-hw + 0.01, 0, 0)), Vector((hw - 0.01, 0, 0)), P_COUCH, nu=12, warp=back_warp)
    for i, sx in ((0, -1), (12, 1)):
        pts = [Vector(m.v[idx]) for idx in rows[i]]
        cap(m, pts + [Vector((pts[0].x, pts[-1].y, pts[0].z - 0.3))], P_COUCH, (sx, 0, 0))
    # back cushions: two pillows leaning on the frame, the left one creased where her head goes
    lean = Matrix.Rotation(math.radians(-13), 3, 'X')
    for k, x in enumerate((-0.4, 0.4)):
        crease = 0.02 if k == 0 else 0.0
        org = Vector((0, by - 0.05, SEAT + 0.01))

        def back(u, v, x=x, crease=crease, org=org):
            b = 0.06 * math.sin(math.pi * u) * math.sin(math.pi * v) - crease * math.exp(-((v - 0.35) / 0.1) ** 2) * math.sin(math.pi * u)
            return org + lean @ Vector((x - 0.37 + u * 0.74, -b, v * 0.4))
        m.grid(back, 5, 4, P_COUCH)

        def btop(u, v, x=x, org=org):
            p0 = Vector((x - 0.37 + u * 0.74, -0.01 * math.sin(math.pi * u), 0.4))
            p1 = Vector((x - 0.37 + u * 0.74, 0.12, 0.36))
            return org + lean @ p0.lerp(p1, v)
        m.grid(btop, 5, 1, P_COUCH)
        for sx, sgn in ((x - 0.37, -1), (x + 0.37, 1)):
            q = [org + lean @ Vector((sx, yy, zz)) for yy, zz in ((0, 0.0), (0.12, 0.0), (0.12, 0.36), (0, 0.4))]
            cap(m, q, P_COUCH, (sgn, 0, 0))
    # arms: a rolled top swept front to back, a scrolled front panel piped in a darker cord
    for s in (-1, 1):
        xo, xi = s * hw, s * (hw - arm)
        prof = [Vector((xo, 0, 0.07)), Vector((xo + s * 0.006, 0, 0.36)), Vector((xo - s * 0.004, 0, 0.5))]
        prof += [Vector((s * (hw - arm / 2) + s * (arm / 2 + 0.012) * math.cos(math.radians(a)), 0, 0.53 + 0.09 * math.sin(math.radians(a)))) for a in (30, 70, 110, 150)]
        prof += [Vector((xi + s * 0.012, 0, 0.49)), Vector((xi, 0, SEAT + 0.02))]
        a, b = (Vector((0, -hd + 0.02, 0)), Vector((0, hd - 0.06, 0))) if s > 0 else (Vector((0, hd - 0.06, 0)), Vector((0, -hd + 0.02, 0)))
        rows = extrude(m, prof, a, b, P_COUCH, nu=4)
        fr = rows[0] if s > 0 else rows[-1]
        pts = [Vector(m.v[idx]) for idx in fr]
        cap(m, pts + [Vector((xi, pts[0].y, 0.07))], P_COUCH, (0, -1, 0))
        m.tube([p + Vector((0, -0.012, 0)) for p in pts[2:-1]], 0.012, 4, P_DARK, caps=False)
    ob = m.to_object('SM_Apt_Couch', mat)
    cols = pk.ucx('SM_Apt_Couch', [((0, 0, SEAT / 2), (W, D, SEAT)), ((0, hd - 0.12, 0.55), (W, 0.24, 0.6))])
    return ob, cols


def blanket_legs(mat):
    """
    Couch-local (same pivot): Leah lying on her back, head at the -X arm, the crocheted throw
    over her to the shins, boots up on the +X arm, her right hand out on top of the throw
    (ART r9 #8: the wake shot opened on an illegible mass; it now reads as cloth over a body:
    folds pulled from the knees and the hip, the edge turned back at her chest, a rippled hem,
    her sleeve and slack hand in front of the lens).
    """
    m = pk.PMesh(density=110)
    hd = COUCH_D / 2
    leg_y = (-0.17, -0.01)  # her two legs across the seat (front -Y)

    def body_h(x, y):
        """Height of her body under the cloth: chest, belly, hips, two legs, knees a little raised, shins."""
        h = SEAT + 0.02
        if x < -0.25:  # chest and belly
            k = math.exp(-((y + 0.09) / 0.2) ** 2)
            h += (0.19 - 0.05 * max(0, x + 0.6)) * k
        else:
            for ly in leg_y:
                k = math.exp(-((y - ly) / 0.07) ** 2)
                knee = 0.07 * math.exp(-((x - 0.25) / 0.16) ** 2)
                rise = 0.12 * max(0, (x - 0.35) / 0.45)  # up toward the arm
                h = max(h, SEAT + 0.07 + knee + rise * k - (1 - k) * 0.09)
            hip = math.exp(-((x + 0.2) / 0.14) ** 2) * math.exp(-((y + 0.09) / 0.2) ** 2)
            h = max(h, SEAT + 0.02 + 0.15 * hip)  # the hip's swell into the thighs
        return h

    def cloth(u, v):
        x = -0.56 + u * 1.14
        y = -hd - 0.06 + v * 0.8
        h = body_h(x, y)
        # folds pulled diagonally from the knees toward the front edge, a slack ripple over the shins
        h += 0.016 * math.sin(x * 15 - y * 9) * math.exp(-((x - 0.2) / 0.3) ** 2)
        h += 0.01 * math.sin(y * 30 + x * 3) * max(0.0, x - 0.3)
        if y < -hd + 0.03:  # hangs over the front edge of the seat, rippling as it falls
            drop = -hd + 0.03 - y
            h = min(h, SEAT + 0.02 - drop * 2.8)
            y += 0.12 * math.sin(x * 22) * drop
        return Vector((x, y, h))
    m.grid(cloth, 22, 10, P_THROW)

    # the top edge turned back at her chest: a band of the crochet's reverse, a little lifted
    def turn(u, v):
        x = -0.56 - 0.07 * v
        y = -hd - 0.02 + u * 0.72
        return Vector((x, y, body_h(-0.56, y) + 0.012 + 0.02 * math.sin(math.pi * v) + 0.006 * math.sin(u * 19)))
    m.grid(turn, 10, 2, P_THROW, uv_fn=lambda u, v: (u, 0.9 + 0.1 * v))
    # her sweater at the top of the throw
    m.grid(lambda u, v: Vector((-0.74 + u * 0.12, -0.33 + v * 0.48, SEAT + 0.04 + 0.15 * math.sin(math.pi * v) + 0.02 * u)), 2, 4, P_KNIT)
    # her right arm out over the throw: a knit sleeve from her side to the wrist on her belly, the hand slack
    el, wr = Vector((-0.36, -0.3, SEAT + 0.17)), Vector((-0.12, -0.16, SEAT + 0.2))
    d = (wr - el).normalized()
    m.tube([el, el.lerp(wr, 0.5) + Vector((0, 0, 0.018)), wr], 0.042, 6, P_KNIT, caps=True)
    m.cyl(wr - d * 0.025, wr + d * 0.012, 0.047, 6, P_KNIT, caps=False)  # the cuff
    hand = Matrix.Rotation(math.atan2(d.y, d.x), 3, 'Z') @ Matrix.Rotation(math.radians(-12), 3, 'X')
    m.box(wr + hand @ Vector((0.05, 0, -0.008)), (0.085, 0.075, 0.026), P_SKIN, rot=hand, by_size=False)  # palm and back of the hand
    for i, (dy, ln) in enumerate(((-0.026, 0.05), (-0.009, 0.06), (0.008, 0.058), (0.024, 0.046))):
        base = wr + hand @ Vector((0.09, dy, -0.012))
        tip = base + hand @ Vector((ln, 0.004 * i, -0.024 - 0.004 * i))  # curled slack over the cloth
        m.cyl(base, tip, 0.0085, 4, P_SKIN, caps=True)
    m.cyl(wr + hand @ Vector((0.04, 0.04, -0.006)), wr + hand @ Vector((0.085, 0.052, -0.02)), 0.01, 4, P_SKIN, caps=True)  # thumb
    # shins out of the throw and up onto the arm, then the boots, toes up
    for ly in leg_y:
        a = Vector((0.56, ly, SEAT + 0.17))
        b = Vector((0.8, ly, 0.66))
        m.cyl(a, b, 0.055, 6, P_JEANS, caps=False)
        heel = Vector((0.86, ly, 0.67))
        m.cyl(b, heel, 0.06, 6, P_BOOT, caps=True)
        m.box(heel + Vector((0.02, 0, 0.09)), (0.1, 0.1, 0.2), P_BOOT, rot=Matrix.Rotation(math.radians(-14), 3, 'Y'), by_size=False)
        m.box(heel + Vector((0.07, 0, 0.09)), (0.025, 0.11, 0.24), P_BOOT, rot=Matrix.Rotation(math.radians(-14), 3, 'Y'), by_size=False)  # sole
    ob = m.to_object('SM_Apt_Blanket_Legs', mat)
    return ob, []


def blanket_rumpled(mat):
    """Couch-local: the throw kicked down to the +X end of the seat, one corner on the floor."""
    m = pk.PMesh(density=110)
    hd = COUCH_D / 2

    def heap(u, v):
        x = 0.25 + u * 0.55
        y = -hd - 0.05 + v * 0.75
        h = SEAT + 0.03 + 0.12 * math.sin(math.pi * u) * math.sin(math.pi * v) ** 0.7 + 0.03 * math.sin(u * 9 + v * 6)
        h += 0.022 * math.sin(u * 17 - v * 11) * math.sin(math.pi * u)  # the folds of a kicked-off throw
        if y < -hd + 0.02:
            h = SEAT - (-hd + 0.02 - y) * 4.5
        return Vector((x, y, max(0.01, h)))
    m.grid(heap, 10, 8, P_THROW)
    # the corner dragged to the floor
    m.grid(lambda u, v: Vector((0.3 + u * 0.38, -hd - 0.06 - v * 0.32, max(0.008, 0.33 * (1 - v) ** 2 + 0.01 * math.sin(u * 7)))), 3, 3, P_THROW)
    ob = m.to_object('SM_Apt_Blanket_Rumpled', mat)
    return ob, []


def coffee_table(mat):
    m = pk.PMesh(density=128)
    W, D, Ht = 0.95, 0.5, 0.42
    m.box((0, 0, Ht - 0.02), (W, D, 0.04), P_WOOD)
    m.box((0, 0, 0.14), (W - 0.1, D - 0.08, 0.02), P_WOOD)
    for x in (-W / 2 + 0.05, W / 2 - 0.05):
        for y in (-D / 2 + 0.05, D / 2 - 0.05):
            m.cyl((x, y, 0), (x, y, Ht - 0.04), 0.02, 5, P_WOOD, r1=0.025)
    # magazines and a TV guide on the shelf
    for k in range(3):
        m.box((-0.15 + k * 0.03, 0.02, 0.155 + k * 0.006), (0.3, 0.22, 0.006), P_FLYER if k == 2 else P_PAPER, rot=pk.rot_z(8 - k * 9), by_size=False)
    ob = m.to_object('SM_Apt_CoffeeTable', mat)
    cols = pk.ucx('SM_Apt_CoffeeTable', [((0, 0, Ht / 2), (W, D, Ht))])
    return ob, cols


def carton(m, c, rot, open_=False):
    R = pk.rot_z(rot)
    h = 0.085
    # tapered: wider at the top
    b0, b1 = (0.08, 0.06), (0.11, 0.085)
    pts0 = [Vector((sx * b0[0] / 2, sy * b0[1] / 2, 0)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    pts1 = [Vector((sx * b1[0] / 2, sy * b1[1] / 2, h)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    c = Vector(c)
    P0 = [c + R @ p for p in pts0]
    P1 = [c + R @ p for p in pts1]
    for i in range(4):
        m.quad([P0[i], P0[(i + 1) % 4], P1[(i + 1) % 4], P1[i]], P_CARTON)
    if open_:
        # flaps open; the inside dark (old noodles)
        m.quad([P1[0] + Vector((0, 0, -0.01)), P1[1] + Vector((0, 0, -0.01)), P1[2] + Vector((0, 0, -0.01)), P1[3] + Vector((0, 0, -0.01))], P_COPPER)
        for i in (0, 2):
            out = (P1[i] + P1[(i + 1) % 4]) / 2 - c
            out.z = 0
            out.normalize()
            m.quad([P1[i], P1[(i + 1) % 4], P1[(i + 1) % 4] + out * 0.05 + Vector((0, 0, 0.03)), P1[i] + out * 0.05 + Vector((0, 0, 0.03))], P_CARTON)
        # chopsticks stuck in it
        m.cyl(c + Vector((0, 0, 0.05)), c + R @ Vector((0.08, 0.02, 0.22)), 0.004, 4, P_WOOD, caps=False)
        m.cyl(c + Vector((0.01, 0, 0.05)), c + R @ Vector((0.09, 0.035, 0.21)), 0.004, 4, P_WOOD, caps=False)
    else:
        m.quad([P1[0], P1[1], P1[2], P1[3]], P_CARTON)
        m.box(c + Vector((0, 0, h + 0.01)), (0.004, 0.06, 0.02), P_METAL, rot=R, by_size=False)  # the wire handle


def kettle(m, c):
    """
    Leah's jug kettle, its base at c (ART p4r2 #9: a plain can read as a tin): a cream plastic jug
    gone yellow, tapered, on its dark power base with the switch light at the front (the room side,
    -y: the scene's apt_kettle_led mark sits on it), a hinged lid with a knob, the spout toward the
    room (1.5's steam rises from it) and the handle's loop at the back.
    """
    c = Vector(c)
    m.cyl(c, c + Vector((0, 0, 0.04)), 0.082, 8, P_DARK, phase=math.pi / 8)            # the power base
    m.box(c + Vector((0, -0.074, 0.022)), (0.03, 0.012, 0.016), P_DARK, by_size=False)  # its switch
    b0 = c + Vector((0, 0, 0.04))
    m.cyl(b0, b0 + Vector((0, 0, 0.15)), 0.074, 8, P_CREAM, r1=0.058, phase=math.pi / 8)  # the jug
    lid = b0 + Vector((0, 0.008, 0.15))
    m.cyl(lid, lid + Vector((0, 0, 0.014)), 0.052, 8, P_DARK, phase=math.pi / 8)       # the lid
    m.cyl(lid + Vector((0, 0, 0.014)), lid + Vector((0, 0, 0.032)), 0.014, 5, P_DARK)  # its knob
    # spout: a tapering lip out of the shoulder toward the room, tipped up
    m.cyl(b0 + Vector((0, -0.045, 0.115)), b0 + Vector((0, -0.098, 0.152)), 0.026, 5, P_CREAM, r1=0.012)
    # handle: a loop off the back, top and bottom stubs and the grip
    m.tube([b0 + Vector((0, 0.05, 0.145)), b0 + Vector((0, 0.11, 0.14)), b0 + Vector((0, 0.115, 0.04)), b0 + Vector((0, 0.06, 0.025))], 0.013, 5, P_DARK)


def mug(m, c, r_mug, rot=0.0, upside=False):
    c = Vector(c)
    h = 0.095
    if upside:
        m.cyl(c + Vector((0, 0, h)), c, 0.04, 8, r_mug, caps=True)
    else:
        m.cyl(c, c + Vector((0, 0, h)), 0.04, 8, r_mug, caps=False)
        m.cyl(c + Vector((0, 0, 0.0)), c + Vector((0, 0, 0.008)), 0.04, 8, r_mug, caps=True)
        m.cyl(c + Vector((0, 0, h - 0.02)), c + Vector((0, 0, h - 0.019)), 0.036, 8, P_COPPER, caps=True)  # cold tea
    R = pk.rot_z(rot)
    a = c + R @ Vector((0.04, 0, h * 0.75 if not upside else h * 0.25))
    b = c + R @ Vector((0.04, 0, h * 0.25 if not upside else h * 0.75))
    m.tube([a, a + R @ Vector((0.03, 0, 0)), b + R @ Vector((0.03, 0, 0)), b], 0.007, 4, r_mug, caps=False)


def table_clutter(mat):
    """Pivot on the coffee table's top centre: what a week of not sleeping leaves on a table."""
    m = pk.PMesh(density=200)
    carton(m, (-0.3, 0.08, 0), 12, open_=True)
    carton(m, (-0.18, -0.12, 0), -30)
    carton(m, (0.36, 0.14, 0), 70)
    mug(m, (0.05, 0.12, 0), (32, 128, 48, 160), rot=1.2)
    mug(m, (0.16, -0.06, 0), (32, 128, 48, 160), rot=-0.5)
    # sleeping pills: amber bottle, the cap off, two tablets
    m.cyl((0.26, 0.0, 0), (0.26, 0.0, 0.07), 0.018, 6, P_LABEL)
    m.cyl((0.3, -0.03, 0), (0.3, -0.03, 0.012), 0.02, 6, P_CREAM)
    for (x, y) in ((0.22, -0.05), (0.235, -0.07)):
        m.cyl((x, y, 0), (x, y, 0.004), 0.005, 5, P_CREAM)
    # the remote, buttons up
    m.box((-0.02, -0.16, 0.01), (0.05, 0.17, 0.02), {'+z': (112, 64, 128, 96), '-z': P_DARK, '+x': P_DARK, '-x': P_DARK, '+y': P_DARK, '-y': P_DARK}, rot=pk.rot_z(-22), by_size=False)
    # unopened mail, a fan of envelopes, the flyer on top
    for k, (x, y, r) in enumerate(((-0.02, 0.02, 10), (0.0, 0.0, -6), (0.03, 0.03, 24))):
        m.box((x, y, 0.002 + k * 0.002), (0.22, 0.11, 0.002), P_PAPER, rot=pk.rot_z(r), by_size=False)
    m.box((0.05, 0.0, 0.009), (0.15, 0.21, 0.002), P_FLYER, rot=pk.rot_z(-40), by_size=False)
    ob = m.to_object('SM_Apt_TableClutter', mat)
    return ob, []


def rug(mat):
    m = pk.PMesh(density=32)

    def fn(u, v):
        return Vector((-1.0 + u * 2.0, -0.7 + v * 1.4, 0.004 + 0.006 * math.sin(u * 11) * math.sin(v * 3) + (0.01 if (u > 0.85 and v < 0.25) else 0)))
    m.grid(fn, 6, 4, P_RUG)
    ob = m.to_object('SM_Apt_Rug', mat)
    return ob, []


def tv_cabinet(mat):
    m = pk.PMesh(density=128)
    W, D, Ht = 1.1, 0.42, 0.5
    m.box((0, 0, Ht - 0.015), (W, D, 0.03), P_WOOD)
    m.box((0, 0, 0.03), (W, D, 0.03), P_WOOD)
    for x in (-W / 2 + 0.015, W / 2 - 0.015, 0.1):
        m.box((x, 0, Ht / 2), (0.03, D, Ht - 0.06), P_WOOD)
    m.box((0, D / 2 - 0.01, Ht / 2), (W, 0.02, Ht), P_DARK)
    # left: two doors; right: open shelf of VHS tapes and a cable box
    m.box((-0.23, -D / 2 + 0.01, Ht / 2), (0.64, 0.02, Ht - 0.07), P_WOOD)
    m.box((-0.23, -D / 2 - 0.002, Ht / 2), (0.004, 0.024, Ht - 0.1), P_DARK, by_size=False)
    for x in (-0.27, -0.19):
        m.box((x, -D / 2 - 0.01, Ht / 2 + 0.05), (0.02, 0.02, 0.05), P_BRASS, by_size=False)
    m.box((0.33, -0.02, 0.105), (0.4, 0.3, 0.12), {'-y': P_TAPES, '+y': P_DARK, '+z': P_DARK, '-z': P_DARK, '+x': P_DARK, '-x': P_DARK}, by_size=False)
    m.box((0.33, 0.0, 0.32), (0.36, 0.26, 0.08), P_CRT, by_size=False)  # an old decoder box
    for x in (-W / 2 + 0.05, W / 2 - 0.05):
        m.box((x, 0, 0.008), (0.05, D - 0.06, 0.016), P_DARK, by_size=False)
    ob = m.to_object('SM_Apt_TVCabinet', mat)
    cols = pk.ucx('SM_Apt_TVCabinet', [((0, 0, Ht / 2), (W, D, Ht))])
    return ob, cols


SCREEN = (0.42, 0.315)  # the TV's picture (the broadcaster's 4:3 card), centre at CRT_SCREEN_Z
CRT_SCREEN_Z = 0.27
TV_GLASS = (0.60, 0.3375)  # the flat panel's 16:9 glass: the 4:3 picture sits pillarboxed in it


def flat_tv(mat, bmat, coll):
    """
    Phase 8 (the demo from 1.1 on is 2017): her television is a cheap flat panel on its stand at
    the cabinet's front edge (it was a tube set). The picture (`emit_screen`, the broadcast
    card) keeps the tube's rect and plane (SCREEN at CRT_SCREEN_Z, y -0.2225), so the scene's
    OSD quads, mark `apt_tv_screen` and cards are unchanged: Halcyon still broadcasts in 4:3 and
    the set shows it pillarboxed between two black bars of its 16:9 glass. Pivot on the
    cabinet's top, front -Y.
    """
    m = pk.PMesh(density=200)
    sx, sy = SCREEN
    gw, gh = TV_GLASS
    zc = CRT_SCREEN_Z + 0.012
    yf = -0.2215                       # the glass plane (the picture lies 1 mm proud of it)
    T = 0.038                          # the slab
    bz = 0.014
    W, Hp = gw + 2 * bz, gh + 2 * bz + 0.012   # a chin under the glass
    cz = zc - 0.006
    # the slab: its front face is the dark glass (the pillar bars), the back a moulded shell
    m.box((0, yf + T / 2, cz), (W, T, Hp), P_DARK, by_size=False, skip=('-y',))
    # the glass round the picture, in the picture's own plane (the slab's front face is cut, so
    # nothing lies a millimetre behind the picture to shimmer through it)
    bar, lip = (gw - sx) / 2, (gh - sy) / 2
    for sgn in (-1, 1):
        m.box((sgn * (sx / 2 + bar / 2), yf, zc), (bar, 0.002, gh), P_DARK, by_size=False, skip=('+y',))
        m.box((0, yf, zc + sgn * (sy / 2 + lip / 2)), (sx, 0.002, lip), P_DARK, by_size=False, skip=('+y',))
    m.box((0, yf + T + 0.018, cz - 0.02), (W * 0.6, 0.036, Hp * 0.55), P_DARK, by_size=False, skip=('-y',))   # the electronics hump
    # the bezel: four thin rails proud of the glass, the chin the widest (a standby pip on it)
    z0, z1 = zc - gh / 2, zc + gh / 2
    for (cx, czz, w, h) in ((0, z1 + bz / 2, W, bz), (0, z0 - (bz + 0.012) / 2, W, bz + 0.012), (-gw / 2 - bz / 2, zc, bz, gh), (gw / 2 + bz / 2, zc, bz, gh)):
        m.box((cx, yf - 0.004, czz), (w, 0.008, h), P_CRT_PLAIN, by_size=False, skip=('+y',))
    m.box((gw / 2 - 0.03, yf - 0.0085, z0 - (bz + 0.012) / 2), (0.008, 0.001, 0.004), P_LEDR, by_size=False, skip=('+y',))
    # the stand: a neck and a flat foot on the cabinet's top
    m.box((0, yf + T + 0.012, 0.012 + 0.055), (0.09, 0.024, 0.11), P_DARK, by_size=False)
    m.box((0, yf + 0.085, 0.012 + 0.006), (0.36, 0.2, 0.012), P_DARK, by_size=False, skip=('-z',))
    # its lead, down the back of the cabinet
    m.tube([Vector((0.1, yf + T + 0.03, cz - 0.08)), Vector((0.14, yf + T + 0.09, 0.06)), Vector((0.16, 0.2, 0.03)), Vector((0.17, 0.215, -0.2))], 0.005, 4, P_CABLE, caps=False)
    ob = m.to_object('SM_Apt_TV', mat, coll)
    # the picture: flat, one cell (no tube bulge)
    g = pk.PMesh(atlas=256, density=200)

    def fn(u, v):
        return Vector((-sx / 2 + sx * u, yf - 0.001, zc - sy / 2 + sy * v))
    # card 0 of T_HalcyonBroadcast_D: pixels (0, 160)-(128, 256) bottom-up
    g.grid(fn, 1, 1, (0, 160, 128, 256))
    em = g.to_object('emit_screen', bmat, coll)
    em.parent = ob
    face_dir(em, 1, -1)
    socks = [socket('SOCKET_Light', (0, -0.5, zc), ob, coll)]
    cols = pk.ucx('SM_Apt_TV', [((0, yf + 0.06, 0.012 + (cz + Hp / 2 - 0.012) / 2), (W, 0.14, cz + Hp / 2 - 0.012))], coll)
    return ob, [em], cols, socks


def workbench(mat):
    m = pk.PMesh(density=128)
    W, D, Ht = 1.4, 0.6, 0.76
    m.box((0, 0, Ht - 0.025), (W, D, 0.05), P_WOOD)
    for x in (-W / 2 + 0.04, W / 2 - 0.04):
        for y in (-D / 2 + 0.04, D / 2 - 0.04):
            m.box((x, y, (Ht - 0.05) / 2), (0.04, 0.04, Ht - 0.05), P_METAL, by_size=False)
    m.box((0, 0.05, 0.12), (W - 0.1, D - 0.18, 0.02), P_WOOD)  # shelf: boxes of parts
    for k, x in enumerate((-0.45, -0.1, 0.3)):
        m.box((x, 0.06, 0.2), (0.3, 0.32, 0.14), P_CARTON if k != 1 else P_CRT, by_size=False)
    # drawer unit on the right
    m.box((0.48, -0.02, 0.38), (0.36, 0.52, 0.6), P_CREAM)
    for z in (0.18, 0.36, 0.54):
        m.box((0.48, -0.285, z), (0.08, 0.02, 0.02), P_METAL, by_size=False)
    # pegboard on the wall behind (y +0.3), with a few tools hung on it
    m.box((0, D / 2 + 0.015, 1.3), (W, 0.02, 0.7), {'-y': P_PEG, '+y': P_DARK, '+z': P_DARK, '-z': P_DARK, '+x': P_DARK, '-x': P_DARK}, by_size=False)
    for (x, z, w, h) in ((-0.55, 1.35, 0.02, 0.2), (-0.38, 1.5, 0.15, 0.03), (0.2, 1.3, 0.03, 0.25), (0.45, 1.45, 0.12, 0.12)):
        m.box((x, D / 2 - 0.01, z), (w, 0.02, h), P_METAL, by_size=False)
    m.tube([Vector((0.1, D / 2 - 0.01, 1.55)), Vector((0.05, D / 2 - 0.03, 1.3)), Vector((0.15, D / 2 - 0.03, 1.25)), Vector((0.12, D / 2 - 0.01, 1.55))], 0.006, 4, P_CABLE, caps=False)
    # on the top: a gutted radio (case off, the chassis showing), the iron in its stand,
    # a multimeter, a spool of solder, a parts tray, a mug gone cold
    T = Ht
    m.box((-0.15, 0.05, T + 0.07), (0.34, 0.2, 0.14), {'+z': P_PCB, '-y': P_PCB, '+y': P_DARK, '-z': P_DARK, '+x': P_WOOD, '-x': P_WOOD}, rot=pk.rot_z(8), by_size=False)
    m.box((-0.42, 0.12, T + 0.09), (0.3, 0.2, 0.18), P_WOOD, rot=pk.rot_z(-20), by_size=False)  # its case, off
    for k in range(4):
        m.cyl((-0.1 + k * 0.05, 0.05, T + 0.14), (-0.1 + k * 0.05, 0.05, T + 0.17), 0.012, 6, P_GLASS)  # valves
    m.cyl((0.18, -0.12, T), (0.18, -0.12, T + 0.012), 0.05, 6, P_DARK)
    m.cyl((0.18, -0.12, T + 0.012), (0.2, -0.08, T + 0.09), 0.02, 6, P_COPPER, caps=False)  # stand coil
    m.cyl((0.2, -0.08, T + 0.09), (0.06, -0.2, T + 0.05), 0.01, 5, P_DARK)  # iron
    m.tube([Vector((0.2, -0.08, T + 0.09)), Vector((0.32, 0.0, T + 0.02)), Vector((0.45, 0.2, T + 0.005)), Vector((0.6, 0.28, T + 0.3))], 0.004, 4, P_CABLE, caps=False)
    m.box((0.05, -0.2, T + 0.02), (0.08, 0.14, 0.04), P_LABEL, rot=pk.rot_z(25), by_size=False)  # multimeter
    m.cyl((0.35, 0.05, T), (0.35, 0.05, T + 0.04), 0.035, 6, P_METAL)
    m.box((-0.45, -0.17, T + 0.01), (0.28, 0.14, 0.02), P_METAL, by_size=False)
    mug(m, (0.33, -0.18, T), (32, 128, 48, 160), rot=2.0)
    ob = m.to_object('SM_Apt_Workbench', mat)
    cols = pk.ucx('SM_Apt_Workbench', [((0, 0, Ht / 2), (W, D, Ht))])
    return ob, cols


def desk_lamp(mat, emat, coll):
    """An anglepoise in bottle green: base, two arms, the shade turned down on the radio. Left on all night."""
    m = pk.PMesh(density=200)
    m.cyl((0, 0, 0), (0, 0, 0.03), 0.08, 8, P_SHADE)
    j0 = Vector((0, 0, 0.03))
    j1 = Vector((0.04, 0.02, 0.36))
    j2 = Vector((0.3, 0.0, 0.42))
    m.cyl(j0, j1, 0.009, 5, P_METAL, caps=False)
    m.cyl(j1, j2, 0.009, 5, P_METAL, caps=False)
    for j in (j1, j2):
        m.box(j, (0.03, 0.03, 0.03), P_DARK, by_size=False)
    sh = j2 + Vector((0.06, -0.02, -0.03))
    tip = sh + Vector((0.05, -0.02, -0.14))
    m.cyl(sh, tip, 0.03, 8, P_SHADE, r1=0.075, caps=True)
    ob = m.to_object('SM_Apt_DeskLamp', mat, coll)
    e = pk.PMesh(density=200)
    e.cyl(tip + (sh - tip) * 0.2, tip + (sh - tip) * 0.05, 0.035, 6, P_PAPERSHADE, caps=True)
    eb = e.to_object('emit_bulb', emat, coll)
    eb.parent = ob
    socks = [socket('SOCKET_Light', tip - (sh - tip).normalized() * 0.02, ob, coll)]
    cols = pk.ucx('SM_Apt_DeskLamp', [((0, 0, 0.015), (0.16, 0.16, 0.03))], coll)
    return ob, [eb], cols, socks


def stool(mat):
    m = pk.PMesh(density=128)
    m.cyl((0, 0, 0.6), (0, 0, 0.64), 0.17, 8, P_WOOD)
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        m.cyl((math.cos(a) * 0.2, math.sin(a) * 0.2, 0), (math.cos(a) * 0.11, math.sin(a) * 0.11, 0.6), 0.015, 5, P_METAL, caps=False)
    m.tube([Vector((math.cos(a) * 0.17, math.sin(a) * 0.17, 0.2)) for a in [k * math.pi / 2 + math.pi / 4 for k in range(5)]], 0.008, 4, P_METAL, caps=False)
    ob = m.to_object('SM_Apt_Stool', mat)
    cols = pk.ucx('SM_Apt_Stool', [((0, 0, 0.32), (0.36, 0.36, 0.64))])
    return ob, cols


KITCH_W = 1.5


def kitchenette(mat, emat, coll):
    """Base run (sink, hob), tiled splashback, wall cupboards and the hood. Front -Y, wall at +Y 0.3."""
    m = pk.PMesh(density=128)
    W, D, Ht = KITCH_W, 0.6, 0.9
    hw = W / 2
    m.box((0, 0.02, 0.05), (W, D - 0.08, 0.1), P_DARK)  # kick
    m.box((0, 0.02, 0.48), (W, D - 0.04, 0.76), P_CREAM)
    for x in (-0.375, 0.0, 0.375):
        m.box((x, -D / 2 + 0.03, 0.48), (0.36, 0.02, 0.7), P_CREAM, by_size=False)
        m.box((x + 0.14, -D / 2 + 0.015, 0.7), (0.02, 0.02, 0.1), P_METAL, by_size=False)
    # worktop, the sink cut into the left half, the hob on the right
    m.box((0, 0, Ht - 0.02), (W, D, 0.04), {'+z': P_LAMINATE, '-y': P_LAMINATE, '+x': P_LAMINATE, '-x': P_LAMINATE, '+y': P_LAMINATE, '-z': P_DARK})
    sx = -0.35
    m.box((sx, -0.02, Ht + 0.001), (0.44, 0.36, 0.002), P_METAL, by_size=False)
    m.box((sx, -0.02, Ht + 0.002), (0.38, 0.3, 0.002), P_DARK, by_size=False)  # the basin, read from above
    m.cyl((sx, 0.2, Ht), (sx, 0.2, Ht + 0.22), 0.012, 5, P_METAL)
    m.cyl((sx, 0.2, Ht + 0.22), (sx, 0.08, Ht + 0.2), 0.01, 5, P_METAL)
    for dx in (-0.06, 0.06):
        m.cyl((sx + dx, 0.22, Ht), (sx + dx, 0.22, Ht + 0.05), 0.015, 6, P_METAL)
    hx = 0.45
    m.box((hx, -0.02, Ht + 0.006), (0.5, 0.48, 0.012), P_METAL, by_size=False)
    for (x, y, r) in ((hx - 0.12, -0.08, 0.08), (hx + 0.12, 0.08, 0.065)):
        m.cyl((x, y, Ht + 0.012), (x, y, Ht + 0.02), r, 8, P_DARK)
    # a dish rack by the sink with the other mug upside down on it, clean and dry: never used
    m.box((-0.05, 0.02, Ht + 0.01), (0.26, 0.3, 0.02), P_METAL, by_size=False)
    for k in range(5):
        m.box((-0.15 + k * 0.05, 0.02, Ht + 0.06), (0.006, 0.28, 0.1), P_METAL, by_size=False)
    mug(m, (-0.02, -0.06, Ht + 0.02), (48, 128, 64, 160), rot=0.4, upside=True)
    # a kettle, a takeaway bag folded over, a jar of instant coffee
    kettle(m, (0.15, 0.15, Ht))
    m.box((0.68, 0.16, Ht + 0.12), (0.14, 0.09, 0.24), P_CARTON, rot=pk.rot_z(-10), by_size=False)
    m.cyl((-0.65, 0.18, Ht), (-0.65, 0.18, Ht + 0.12), 0.04, 6, P_GLASS)
    # splashback: fifteen tiles by five (10 x 10.4 cm, the 4-inch square of a 1970s kitchen; ART
    # p4r2 #9: 12.5 cm read oversized against the worktop) up to 1.42 m, a quad per tile on one of
    # the P_TILES variants: grease and a scorch over the hob (x 0.2..0.7), a heat crack above it, a
    # crack and one tile gone by the sink, a tide under the tap; the rest clean, chipped now and
    # then, mirrored at random so no two neighbours repeat. Its 1 cm edges on the laminate.
    m.box((0, D / 2 - 0.005, Ht + 0.26), (W, 0.01, 0.52), P_LAMINATE, skip=('+y', '-y'))
    special = {(11, 0): 7, (12, 0): 7, (10, 0): 3, (13, 0): 3, (11, 1): 3, (12, 1): 7, (10, 1): 4, (13, 1): 4,
               (14, 0): 4, (11, 2): 4, (12, 2): 3, (13, 2): 4, (12, 3): 4, (12, 4): 2, (2, 2): 5, (5, 1): 2,
               (3, 0): 6, (4, 0): 6, (4, 1): 6, (7, 3): 2}
    ty = D / 2 - 0.01
    for i in range(15):
        x0 = -hw + i * W / 15
        x1 = x0 + W / 15
        for j in range(5):
            z0, z1 = Ht + j * 0.104, Ht + (j + 1) * 0.104
            hsh = (i * 7 + j * 13 + i * j * 5) % 11
            k = special.get((i, j), 1 if hsh == 3 else 0)
            mir = (hsh % 2 == 1) and k in (0, 1, 6)
            uv = [(1, 0), (0, 0), (0, 1), (1, 1)] if mir else [(0, 0), (1, 0), (1, 1), (0, 1)]
            m.quad([Vector((x0, ty, z0)), Vector((x1, ty, z0)), Vector((x1, ty, z1)), Vector((x0, ty, z1))], P_TILES[k], uv)
    # wall cupboards
    m.box((-0.25, D / 2 - 0.17, 1.8), (1.0, 0.32, 0.66), P_CREAM)
    for x in (-0.5, 0.0):
        m.box((x, D / 2 - 0.335, 1.8), (0.48, 0.02, 0.62), P_CREAM, by_size=False)
        m.box((x + 0.2, D / 2 - 0.35, 1.58), (0.02, 0.02, 0.08), P_METAL, by_size=False)
    # the hood over the hob: a slab with a light under its front lip
    m.box((hx, D / 2 - 0.22, 1.66), (0.56, 0.44, 0.14), P_ENAMEL)
    m.box((hx, D / 2 - 0.12, 2.12), (0.18, 0.18, 0.78), P_ENAMEL)
    ob = m.to_object('SM_Apt_Kitchenette', mat, coll)
    e = pk.PMesh(density=128)
    e.quad([Vector((hx - 0.1, -D / 2 + 0.1, 1.588)), Vector((hx + 0.1, -D / 2 + 0.1, 1.588)), Vector((hx + 0.1, -D / 2 + 0.2, 1.588)), Vector((hx - 0.1, -D / 2 + 0.2, 1.588))], P_PAPERSHADE)
    el = e.to_object('emit_light', emat, coll)
    el.parent = ob
    face_dir(el, 2, -1)
    socks = [socket('SOCKET_Light', (hx, -D / 2 + 0.15, 1.55), ob, coll)]
    cols = pk.ucx('SM_Apt_Kitchenette', [((0, 0, Ht / 2), (W, D, Ht)), ((-0.25, D / 2 - 0.17, 1.8), (1.0, 0.32, 0.66)), ((hx, D / 2 - 0.22, 1.66), (0.56, 0.44, 0.14))], coll)
    return ob, [el], cols, socks


def fridge(mat):
    m = pk.PMesh(density=100)
    W, D, Ht = 0.58, 0.6, 1.45
    soft_box(m, (0, 0.0, Ht / 2), (W, D, Ht), P_ENAMEL, bulge=0.015, nu=2, nv=2)
    m.box((0, -D / 2 - 0.003, 1.08), (W - 0.02, 0.004, 0.006), P_DARK, by_size=False)  # freezer door line
    m.box((W / 2 - 0.06, -D / 2 - 0.03, 1.0), (0.03, 0.03, 0.22), P_METAL, by_size=False)
    m.box((W / 2 - 0.06, -D / 2 - 0.03, 1.2), (0.03, 0.03, 0.1), P_METAL, by_size=False)
    # the child's drawing, a photo strip, a takeaway menu, magnets
    m.box((-0.08, -D / 2 - 0.006, 0.78), (0.2, 0.002, 0.18), P_DRAWING, rot=pk.rot_z(0) @ Matrix.Rotation(math.radians(-4), 3, 'Y'), by_size=False)
    m.box((0.12, -D / 2 - 0.006, 1.28), (0.05, 0.002, 0.15), P_PHOTO, by_size=False)
    m.box((-0.1, -D / 2 - 0.006, 1.25), (0.15, 0.002, 0.2), P_CARTON, rot=Matrix.Rotation(math.radians(6), 3, 'Y'), by_size=False)
    for (x, z) in ((-0.08, 0.87), (0.12, 1.36), (-0.1, 1.35)):
        m.box((x, -D / 2 - 0.01, z), (0.02, 0.008, 0.02), P_LEDR if x > 0 else P_SHADE, by_size=False)
    ob = m.to_object('SM_Apt_Fridge', mat)
    cols = pk.ucx('SM_Apt_Fridge', [((0, 0, Ht / 2), (W, D, Ht))])
    return ob, cols


WIN_W, WIN_H = WIN[1] - WIN[0], WIN[3] - WIN[2]


def window(mat, gmat, coll):
    """Pivot at the bottom centre of the opening on the wall's centre plane; front (-Y) into the room."""
    m = pk.PMesh(density=128)
    W, Hh = WIN_W, WIN_H
    t = WALL_T
    fr = 0.06
    # frame: four members round the opening, set at the outer half of the wall
    yf = 0.02
    # the frame runs 1.5 cm into the reveal all round (ART r8 #3: a frame cut to the opening's
    # exact size butts the plaster, and the joint cracks to the street's light under vertex snap)
    e = 0.015
    fe = fr + e
    for (c, s) in (((0, yf, fr / 2 - e / 2), (W + 2 * e, 0.06, fe)), ((0, yf, Hh - fr / 2 + e / 2), (W + 2 * e, 0.06, fe)),
                   ((-W / 2 + fr / 2 - e / 2, yf, Hh / 2), (fe, 0.06, Hh)), ((W / 2 - fr / 2 + e / 2, yf, Hh / 2), (fe, 0.06, Hh))):
        m.box(c, s, P_CREAM)
    # two sashes: the meeting rail, glazing bars (2 x 2 panes each)
    m.box((0, yf - 0.02, Hh / 2), (W - 2 * fr, 0.05, 0.05), P_CREAM)
    m.box((0, yf - 0.035, Hh * 0.25), (0.03, 0.03, Hh / 2 - fr), P_CREAM, by_size=False)
    m.box((0, yf + 0.005, Hh * 0.75), (0.03, 0.03, Hh / 2 - fr), P_CREAM, by_size=False)
    # inner sill board, proud of the wall, and the stool under it
    m.box((0, -t / 2 - 0.06, -0.02), (W + 0.16, 0.14, 0.035), P_CREAM)
    # on the sill: a dead plant in a cracked pot, a Halcyon pamphlet, a lighter
    pc = Vector((-0.45, -t / 2 - 0.06, 0.0))
    m.cyl(pc, pc + Vector((0, 0, 0.11)), 0.055, 7, P_PLANT, r1=0.07)
    for k in range(7):
        a = k * 2.4
        tip = pc + Vector((math.cos(a) * 0.09, math.sin(a) * 0.06, 0.1 + 0.12 * (k % 3 == 0) + 0.05))
        base = pc + Vector((0, 0, 0.1))
        side = Vector((-math.sin(a), math.cos(a), 0)) * 0.015
        m.quad([base - side, base + side, tip + side * 0.3, tip - side * 0.3], P_PLANT, [(0, 0.55), (1, 0.55), (1, 0.9), (0, 0.9)])
    m.box((0.3, -t / 2 - 0.08, 0.003), (0.1, 0.15, 0.003), P_FLYER, rot=pk.rot_z(18), by_size=False)
    # venetian blind: head rail, slats tilted half open down to 55 % of the height, the cord
    m.box((0, -t / 2 - 0.02, Hh - 0.03), (W - 0.02, 0.05, 0.04), P_BLIND, by_size=False)
    slat_top, slat_bot = Hh - 0.06, Hh * 0.47
    n = 9  # nine slats: their gaps throw the sun's bars (sets.json apartment glows `blinds`)
    tilt = Matrix.Rotation(math.radians(38), 3, 'X')
    for k in range(n):
        z = slat_top - k * (slat_top - slat_bot) / (n - 1)
        bend = Matrix.Rotation(math.radians(14), 3, 'Y') if k == 6 else Matrix.Identity(3)
        m.box((0, -t / 2 - 0.02, z), (W - 0.04, 0.045, 0.003), P_BLIND, rot=tilt @ bend, by_size=False)
    m.box((0, -t / 2 - 0.02, slat_bot - 0.02), (W - 0.03, 0.05, 0.02), P_BLIND, by_size=False)  # bottom rail
    for x in (-0.45, 0.45):
        m.box((x, -t / 2 - 0.02, (slat_top + slat_bot) / 2), (0.004, 0.004, slat_top - slat_bot), P_CABLE, by_size=False)
    m.box((W / 2 - 0.08, -t / 2 - 0.05, slat_bot - 0.25), (0.004, 0.004, 0.5), P_BLIND, by_size=False)
    ob = m.to_object('SM_Apt_Window', mat, coll)
    # the glass: two panes, 4 x 3 cells each (grime and the sky are the runtime's)
    g = pk.PMesh(density=128)
    for (z0, z1, yy) in ((fr, Hh / 2 - 0.025, yf - 0.025), (Hh / 2 + 0.025, Hh - fr, yf + 0.01)):
        g.grid(lambda u, v, z0=z0, z1=z1, yy=yy: Vector((-W / 2 + fr + u * (W - 2 * fr), yy, z0 + v * (z1 - z0))), 4, 3, P_GLASS)
    em = g.to_object('emit_glass', gmat, coll)
    em.parent = ob
    face_dir(em, 1, -1)
    cols = pk.ucx('SM_Apt_Window', [((0, 0, Hh / 2), (W, t, Hh)), ((0, -t / 2 - 0.06, -0.02), (W + 0.16, 0.14, 0.035))], coll)
    return ob, [em], cols, []


def radiator(mat):
    m = pk.PMesh(density=160)
    n = 11
    for k in range(n):
        x = -0.5 + k * 0.1
        m.box((x, 0, 0.32), (0.06, 0.09, 0.56), P_CREAM, by_size=True, seed=k)
        m.cyl((x, -0.045, 0.6), (x, 0.045, 0.6), 0.03, 6, P_CREAM, caps=False)
        m.cyl((x, -0.045, 0.04), (x, 0.045, 0.04), 0.03, 6, P_CREAM, caps=False)
    m.cyl((-0.56, 0, 0.04), (0.56, 0, 0.04), 0.022, 6, P_CREAM)
    m.cyl((-0.56, 0, 0.6), (0.56, 0, 0.6), 0.022, 6, P_CREAM)
    m.cyl((-0.6, 0, 0.04), (-0.6, 0, -0.1), 0.012, 5, P_METAL)
    m.box((-0.6, 0, 0.12), (0.04, 0.04, 0.08), P_BRASS, by_size=False)
    for i in range(len(m.v)):
        m.v[i].z += 0.1
    ob = m.to_object('SM_Apt_Radiator', mat)
    cols = pk.ucx('SM_Apt_Radiator', [((0, 0, 0.42), (1.14, 0.1, 0.64))])
    return ob, cols


DOOR_W = DOOR[1] - DOOR[0] - 0.02
DOOR_H = DOOR[2] - 0.02
DOOR_T = 0.045
# the locks, in the leaf's frame (hinge at x 0, the leaf along +x, interior face -Y)
LOCK_UPPER = (DOOR_W - 0.09, 1.42)
LOCK_LOWER = (DOOR_W - 0.09, 1.0)
CHAIN_Z = 1.62
PEEP_Z = 1.55


def front_door(mat, smat):
    """The leaf, pivot on the hinge axis at the floor; interior face -Y; locks' bodies, peephole, letter slot, knob."""
    m = pk.PMesh(atlas=256, density=128)
    W, Hh, T = DOOR_W, DOOR_H, DOOR_T
    m.box((W / 2, 0, Hh / 2 + 0.01), (W, T, Hh), S_DOOR)
    # four sunk panels: frames proud of the face
    for (x0, x1, z0, z1) in ((0.1, W / 2 - 0.04, 1.1, 1.92), (W / 2 + 0.04, W - 0.1, 1.1, 1.92), (0.1, W / 2 - 0.04, 0.15, 0.95), (W / 2 + 0.04, W - 0.1, 0.15, 0.95)):
        for (c, s) in ((((x0 + x1) / 2, -T / 2 - 0.006, z0), (x1 - x0, 0.012, 0.025)), (((x0 + x1) / 2, -T / 2 - 0.006, z1), (x1 - x0, 0.012, 0.025)),
                       ((x0, -T / 2 - 0.006, (z0 + z1) / 2), (0.025, 0.012, z1 - z0)), ((x1, -T / 2 - 0.006, (z0 + z1) / 2), (0.025, 0.012, z1 - z0))):
            m.box(c, s, S_DOOR, by_size=False)
    ob = m.to_object('SM_Apt_FrontDoor', mat)
    # the hardware on the props atlas: a second mesh would be a second SM; instead it shares
    # the leaf's material slot list (two materials, one mesh)
    h = pk.PMesh(atlas=256, density=256)
    y = -T / 2
    ux, uz = LOCK_UPPER
    # chunky hardware, sized to read from across the room: she checks these every morning.
    # ART r6 #11 (the locks read as flat beige blobs): each piece is now modelled as the
    # hardware it is, with bevels and screws whose faces turn to the light at different
    # angles, so the baked brass glint (brassLight) breaks into highlights and shade.
    # The deadbolt: a rim lock's case (a bevelled cover proud of a back plate, four slotted
    # screws), the keeper's bolt throw plate toward the latch edge, a worn ring round the spindle.
    h.box((ux, y - 0.003, uz), (0.1, 0.006, 0.15), P_DARK, by_size=False)  # the rim plate's shadow on the paint
    h.box((ux, y - 0.008, uz), (0.092, 0.01, 0.132), P_BRASS, by_size=False)  # back plate
    bevel_box(h, (ux, y - 0.022, uz), (0.084, 0.022, 0.122), 0.006, P_BRASS)  # the case's cover
    for sx, sz in ((-0.034, -0.05), (0.034, -0.05), (-0.034, 0.05), (0.034, 0.05)):
        screw(h, (ux + sx, y - 0.033, uz + sz), 0.0045)
    lathe(h, (ux, y - 0.033, uz), (0, -1, 0), [(0.033, 0), (0.033, 0.002), (0.029, 0.004)], 12, P_METAL)  # the spindle's worn ring
    h.box((ux - 0.054, y - 0.006, uz), (0.024, 0.012, 0.044), P_METAL, by_size=False)  # the bolt's throw plate
    lx, lz = LOCK_LOWER
    # the knob lock: a rounded escutcheon with its keyhole, the knob turned on a lathe (rose,
    # neck, a flared collar, a ball with a flattened face), so its silhouette is a knob, not a can
    h.box((lx, y - 0.003, lz + 0.03), (0.084, 0.006, 0.16), P_DARK, by_size=False)  # its shadow on the paint
    bevel_box(h, (lx, y - 0.01, lz + 0.03), (0.07, 0.014, 0.142), 0.005, P_BRASS)  # escutcheon
    for sz in (-0.033, 0.089):
        screw(h, (lx, y - 0.017, lz + sz), 0.004)
    # the keyhole above the knob: a slot and its round top
    h.box((lx, y - 0.0175, lz + 0.052), (0.006, 0.002, 0.014), P_DARK, by_size=False)
    lathe(h, (lx, y - 0.0168, lz + 0.061), (0, -1, 0), [(0.0055, 0), (0.0055, 0.0012)], 8, P_DARK)
    lathe(h, (lx, y - 0.017, lz), (0, -1, 0), [
        (0.028, 0.0), (0.027, 0.004), (0.02, 0.008),       # the rose
        (0.011, 0.01), (0.01, 0.028),                       # the neck
        (0.018, 0.034), (0.03, 0.042), (0.037, 0.052),      # the collar into the ball
        (0.038, 0.06), (0.034, 0.068), (0.024, 0.073), (0.0, 0.075),  # the ball, its flattened face
    ], 12, P_BRASS)
    # chain track on the leaf, near the latch edge: a channel with rounded stops and two screws
    cx = W - 0.12
    bevel_box(h, (cx, y - 0.006, CHAIN_Z), (0.19, 0.012, 0.036), 0.004, P_BRASS)
    h.box((cx + 0.01, y - 0.0125, CHAIN_Z), (0.15, 0.002, 0.012), P_DARK, by_size=False)  # the track's slot
    for sx in (-0.085, 0.085):
        screw(h, (cx + sx, y - 0.012, CHAIN_Z), 0.004)
    lathe(h, (cx + 0.066, y - 0.012, CHAIN_Z), (0, -1, 0), [(0.009, 0), (0.009, 0.004), (0.006, 0.006)], 8, P_BRASS)  # the slot's open end
    # peephole (a brass ring, a dark lens) and the letter slot's inside flap
    h.cyl((W / 2, y, PEEP_Z), (W / 2, y - 0.012, PEEP_Z), 0.014, 8, P_BRASS)
    h.cyl((W / 2, y - 0.012, PEEP_Z), (W / 2, y - 0.013, PEEP_Z), 0.007, 6, P_DARK)
    h.box((W / 2, y - 0.012, 0.85), (0.3, 0.02, 0.07), P_BRASS, by_size=False)
    hob = h.to_object('hw', smat)
    # join the hardware into the leaf (one mesh, two material slots)
    join_into(ob, hob)
    cols = pk.ucx('SM_Apt_FrontDoor', [((W / 2, 0, Hh / 2 + 0.01), (W, T, Hh))])
    return ob, cols


def lathe(m, base, axis, profile, sides, r):
    """
    A turned part: `profile` [(radius, distance along axis)] from `base` along the unit
    `axis`, revolved in `sides` steps (a zero radius closes it to a point). The rect wraps
    once round; its v runs along the profile, so the brass swatch's hot-to-dark sheen falls
    across the curve the way a polished knob catches a light.
    """
    base, ax = Vector(base), Vector(axis).normalized()
    a = ax.orthogonal().normalized()
    b = ax.cross(a).normalized()
    rings = []
    for rad, d in profile:
        c = base + ax * d
        rings.append([c + (a * math.cos(2 * math.pi * k / sides) + b * math.sin(2 * math.pi * k / sides)) * max(rad, 1e-5) for k in range(sides)])
    pk.loft_rings(m, rings, r, cap0=r if profile[0][0] > 1e-4 else None, cap1=r if profile[-1][0] > 1e-4 else None)


def bevel_box(m, c, size, bev, r):
    """A box whose room-facing (-Y) edges are chamfered by `bev`: a lofted cover, its face and four sloped sides."""
    cx, cy, cz = c
    hx, hy, hz = size[0] / 2, size[1] / 2, size[2] / 2
    ring = lambda y, ix, iz: [Vector((cx - ix, y, cz - iz)), Vector((cx + ix, y, cz - iz)), Vector((cx + ix, y, cz + iz)), Vector((cx - ix, y, cz + iz))]  # noqa: E731
    pk.loft_rings(m, [ring(cy + hy, hx, hz), ring(cy - hy + bev, hx, hz), ring(cy - hy, hx - bev, hz - bev)], r, cap1=r)


def screw(m, at, rad):
    """A slotted screw head proud of a plate (facing -Y): a domed head and its dark slot."""
    lathe(m, at, (0, -1, 0), [(rad, 0), (rad * 0.85, rad * 0.5), (rad * 0.45, rad * 0.8)], 6, P_METAL)
    x, y, z = at
    m.box((x, y - rad * 0.82, z), (rad * 1.6, 0.0008, rad * 0.35), P_DARK, by_size=False)


def lock_thumb(mat):
    """
    A deadbolt's thumb turn: pivot on the spindle, interior face -Y; the thumb stands vertical
    (locked). A bevelled rose turned on a lathe and a wing that flares to its ends (a bow-tie
    grip, thinner at the waist), so the turn reads as a part a thumb and finger take.
    """
    m = pk.PMesh(density=256)
    lathe(m, (0, 0, 0), (0, -1, 0), [(0.027, 0.0), (0.027, 0.004), (0.024, 0.008), (0.016, 0.011)], 12, P_BRASS)
    lathe(m, (0, -0.011, 0), (0, -1, 0), [(0.01, 0.0), (0.009, 0.006)], 8, P_BRASS)  # the spindle's boss
    # the wing: rings across its length (z), each a rectangle in x (width) by y (depth)
    rings = []
    for z, w, d in ((-0.034, 0.02, 0.016), (-0.026, 0.022, 0.02), (-0.008, 0.012, 0.022), (0.008, 0.012, 0.022), (0.026, 0.022, 0.02), (0.034, 0.02, 0.016)):
        y0, y1 = -0.009, -0.009 - d
        rings.append([Vector((-w / 2, y0, z)), Vector((w / 2, y0, z)), Vector((w / 2 * 0.8, y1, z)), Vector((-w / 2 * 0.8, y1, z))])
    pk.loft_rings(m, rings, P_BRASS, cap0=P_BRASS, cap1=P_BRASS)
    ob = m.to_object('SM_Apt_LockThumb', mat)
    return ob, []


def chain_link(m, c, d, upright, r):
    """One oval link centred at c, its long axis along the unit vector d (in the x-z plane), flat or upright."""
    L, Wd, wire = 0.012, 0.0062, 0.0021
    side = Vector((0, 1, 0)) if upright else Vector((-d.z, 0, d.x))
    pts = []
    for k in range(9):
        a = 2 * math.pi * k / 8
        pts.append(c + d * (math.cos(a) * L / 2) + side * (math.sin(a) * Wd / 2))
    m.tube(pts, wire, 4, r, caps=False)


def door_chain(mat):
    """
    The chain from its anchor on the frame (pivot) to the knob seated in the leaf's track (+X).
    ART r6 #11 (the chain read as a single pale line): real interlocked oval links of wire,
    alternately flat and upright along the sag (each turned 90 degrees to the last, the way a
    chain hangs), so it reads as links and glints in steps; a bevelled anchor plate with its
    screws and a turned slide knob.
    """
    m = pk.PMesh(density=256)
    bevel_box(m, (0, 0.002, 0), (0.036, 0.012, 0.07), 0.004, P_BRASS)  # anchor plate
    for sz in (-0.024, 0.024):
        screw(m, (0, -0.004, sz), 0.004)
    lathe(m, (0, -0.004, 0.0), (0, -1, 0), [(0.006, 0), (0.005, 0.005)], 6, P_BRASS)  # the eye the chain hangs from
    # the sag: a smooth curve from the anchor's eye to the slide knob, links laid along it at their pitch
    pts = [Vector((0.0, -0.01, 0.0)), Vector((0.05, -0.012, -0.026)), Vector((0.1, -0.012, -0.036)), Vector((0.15, -0.011, -0.024)), Vector((0.196, -0.01, 0.0))]
    lens = [(pts[i + 1] - pts[i]).length for i in range(len(pts) - 1)]
    total = sum(lens)
    pitch = 0.0098  # a link's inside length: each sits halfway into the last
    n = int(total / pitch)
    for k in range(n):
        s = (k + 0.5) * total / n
        i = 0
        while i < len(lens) - 1 and s > lens[i]:
            s -= lens[i]
            i += 1
        a, b = pts[i], pts[i + 1]
        d = (b - a).normalized()
        chain_link(m, a.lerp(b, s / lens[i]), Vector((d.x, 0, d.z)).normalized(), k % 2 == 1, P_BRASS)
    # the slide knob: a stem through the last link, a domed head that rides in the track
    lathe(m, (0.2, -0.004, 0.0), (0, -1, 0), [(0.004, 0), (0.004, 0.012), (0.011, 0.014), (0.012, 0.018), (0.009, 0.022), (0.0, 0.023)], 10, P_BRASS)
    ob = m.to_object('SM_Apt_DoorChain', mat)
    return ob, []


def door_frame(mat, w, hgt, name):
    """Architrave round a door opening, room side (front -Y), pivot at the opening's bottom centre."""
    m = pk.PMesh(atlas=256, density=128)
    a = 0.07
    # ART r8 #3: the casing laps 5 mm into the opening and runs 1 cm back into the wall, so the
    # corner where it meets the reveal is covered, never a butt joint that cracks under snap
    e, back = 0.005, 0.01
    a2 = a + e
    y = (-0.024 + back) / 2
    dep = 0.024 + back
    m.box((-w / 2 - a / 2 + e / 2, y, (hgt - e) / 2 + a / 2), (a2, dep, hgt - e + a), S_TRIM)
    m.box((w / 2 + a / 2 - e / 2, y, (hgt - e) / 2 + a / 2), (a2, dep, hgt - e + a), S_TRIM)
    m.box((0, y, hgt - e + a2 / 2), (w + 2 * a, dep, a2), S_TRIM)
    ob = m.to_object(name, mat)
    return ob, []


def bathroom_door(mat, smat):
    m = pk.PMesh(atlas=256, density=128)
    W, Hh, T = BATH[1] - BATH[0] - 0.02, BATH[2] - 0.02, 0.04
    m.box((0, 0, Hh / 2 + 0.01), (W, T, Hh), S_DOOR)
    for z0, z1 in ((0.15, 0.9), (1.05, 1.85)):
        m.box((0, -T / 2 - 0.006, (z0 + z1) / 2), (W - 0.2, 0.012, z1 - z0), S_DOOR, by_size=False)
    ob = m.to_object('SM_Apt_BathroomDoor', mat)
    h = pk.PMesh(atlas=256, density=200)
    h.cyl((W / 2 - 0.07, -T / 2, 1.0), (W / 2 - 0.07, -T / 2 - 0.06, 1.0), 0.025, 8, P_METAL)
    # a towel on a hook on the door, a dressing gown behind it
    h.box((-0.15, -T / 2 - 0.02, 1.7), (0.04, 0.04, 0.03), P_METAL, by_size=False)
    h.grid(lambda u, v: Vector((-0.32 + u * 0.34, -T / 2 - 0.03 - 0.03 * math.sin(math.pi * u), 1.7 - v * 0.65 + 0.03 * math.sin(u * 6))), 3, 3, P_TOWEL)
    hob = h.to_object('hw', smat)
    join_into(ob, hob)
    cols = pk.ucx('SM_Apt_BathroomDoor', [((0, 0, Hh / 2 + 0.01), (W, T, Hh))])
    return ob, cols


def coat(m, hook):
    """
    A rain mac hung by its collar loop from `hook`: a closed body (u round it, v up it from the
    hem) whose section pinches to the loop at the top and widens to slumped shoulders, flattened
    against the wall behind, with folds that deepen toward the hem; two hanging sleeves, the
    collar turned over round the loop, the hem's lining (P_COAT rect: u round, v up).
    """
    top, hem = hook.z - 0.02, hook.z - 0.92
    cx, cy = hook.x - 0.025, hook.y - 0.005

    def section(v):
        """Half-width, front depth, back depth at height fraction v (0 hem, 1 the loop)."""
        if v > 0.86:  # the collar pinched up to the loop
            f = (v - 0.86) / 0.14
            return 0.125 * (1 - f) + 0.025 * f, 0.065 * (1 - f) + 0.02 * f, 0.04 * (1 - f) + 0.015 * f
        if v > 0.74:  # the shoulders, slumped
            return 0.135, 0.075, 0.045
        return 0.125 + 0.04 * (0.74 - v), 0.07 + 0.02 * (0.74 - v), 0.045

    def body(u, v):
        a = 2 * math.pi * u
        w, df, db = section(v)
        fold = (0.012 + 0.03 * (1 - v) ** 2) * math.sin(a * 7 + 1.3 * v) * (1 if math.sin(a) < 0 else 0.3)
        x = cx + (w + fold * 0.6) * math.cos(a) + 0.012 * math.sin(v * 9) * (1 - v)
        y = cy + (df if math.sin(a) < 0 else db) * math.sin(a) + fold * math.sin(a)
        y = min(y, -0.012)  # never into the wall
        z = hem + (top - hem) * v + 0.015 * math.sin(a * 2) * (1 - v)
        return Vector((x, y, z))
    m.grid(body, 16, 9, P_COAT, uv_fn=lambda u, v: (u, 0.12 + 0.88 * v))
    # the hem from below: the dark lining, a fan to its centre
    ring = [body(i / 16, 0) for i in range(16)]
    c = sum(ring, Vector()) / 16 + Vector((0, 0, 0.12))
    for i in range(16):
        p0, p1 = ring[i], ring[(i + 1) % 16]
        ids = [m.vert(c), m.vert(p1), m.vert(p0)]
        m.f.append((ids, [m._uv(P_COAT, 0.2 + 0.6 * k, 0.04) for k in (0.5, 0, 1)]))
    # sleeves: from the slumped shoulder down the side, a little forward, the cuffs turned
    for sgn in (-1, 1):
        sh = Vector((cx + sgn * 0.12, cy - 0.03, hem + (top - hem) * 0.78))
        el = Vector((cx + sgn * 0.145, cy - 0.05, hem + 0.42))
        cu = Vector((cx + sgn * 0.13, cy - 0.07, hem + 0.2))
        m.tube([sh, el, cu], 0.045, 6, P_COAT, caps=True)
    # the collar turned over round the loop, and the loop itself over the hook
    m.cyl(Vector((cx - 0.06, cy - 0.035, top - 0.11)), Vector((cx + 0.06, cy - 0.035, top - 0.11)), 0.03, 6, P_COAT, caps=True)
    m.tube([Vector((cx - 0.01, cy - 0.02, top - 0.06)), Vector((hook.x, hook.y, hook.z + 0.012)), Vector((cx + 0.01, cy - 0.02, top - 0.06))], 0.005, 3, P_COAT, caps=False)
    # a belt hanging from one loop, its end trailing down the front
    m.tube([Vector((cx + 0.08, cy - 0.075, hem + 0.5)), Vector((cx + 0.09, cy - 0.085, hem + 0.3)), Vector((cx + 0.07, cy - 0.08, hem + 0.12))], 0.012, 4, P_COAT, caps=True)


def suit_hook(mat, emat, coll):
    """Wall-mounted: a three-hook rail at 1.7 m, the outlet and the charger brick below; pivot at the floor under the rail, front -Y."""
    m = pk.PMesh(density=200)
    m.box((0, 0.0, 1.72), (0.5, 0.02, 0.07), P_WOOD, by_size=False)
    for x in (-0.16, 0.0, 0.16):
        m.cyl((x, -0.01, 1.72), (x, -0.07, 1.74), 0.007, 5, P_METAL, caps=False)
        m.cyl((x, -0.07, 1.74), (x, -0.08, 1.79), 0.007, 5, P_METAL)
    # an old rain mac on the left hook (she slept in her clothes; ART r9 #8: it was one dark sheet,
    # a black slab from the side): hung by its loop, so the collar pinches up to the hook, the
    # shoulders slump either side and the body falls in folds to the hem; sleeves hang at its sides
    coat(m, Vector((-0.16, -0.08, 1.775)))
    # outlet low on the wall, the charger plugged in, its cable stub hanging
    m.box((0.08, -0.006, 0.32), (0.08, 0.012, 0.08), P_CREAM, by_size=False)
    m.box((0.08, -0.03, 0.31), (0.06, 0.04, 0.08), P_SUITBOX, by_size=False)
    m.tube([Vector((0.08, -0.05, 0.28)), Vector((0.1, -0.07, 0.12)), Vector((0.06, -0.09, 0.03)), Vector((-0.04, -0.1, 0.01))], 0.005, 4, P_CABLE, caps=False)
    ob = m.to_object('SM_Apt_SuitHook', mat, coll)
    e = pk.PMesh(density=200)
    e.box((0.1, -0.051, 0.34), (0.008, 0.002, 0.008), P_LEDR, by_size=False)
    el = e.to_object('emit_led', emat, coll)
    el.parent = ob
    socks = [socket('SOCKET_Light', (0.1, -0.08, 0.34), ob, coll)]
    cols = pk.ucx('SM_Apt_SuitHook', [((-0.185, -0.07, 1.32), (0.34, 0.13, 0.92))], coll)
    return ob, [el], cols, socks


def photo_frame(mat, photo_mat):
    """
    Her parents, by the door: pivot at the nail (top centre), the frame hanging below it,
    front -Y. The print is its own material (M_AptPhoto, T_AptPhoto_D: rendered from the
    cast by art/sets/build_apartment_photo.py), the frame the props atlas.
    """
    m = pk.PMesh(density=320)
    W, Hh, T = 0.18, 0.24, 0.018
    c = Vector((0, -T / 2 - 0.002, -0.03 - Hh / 2))
    b = 0.022
    for (dx, dz, w, h) in ((0, Hh / 2 - b / 2, W, b), (0, -Hh / 2 + b / 2, W, b), (-W / 2 + b / 2, 0, b, Hh), (W / 2 - b / 2, 0, b, Hh)):
        m.box(c + Vector((dx, 0, dz)), (w, T, h), P_FRAME, by_size=False)
    # the print in its mount: 4 x 4 cells so it never swims at examine distance (the whole of T_AptPhoto_D)
    pw, ph = W - 2 * b, Hh - 2 * b
    pr = pk.PMesh(density=320)
    pr.grid(lambda u, v: c + Vector((-pw / 2 + pw * u, -T / 2 + 0.006, -ph / 2 + ph * v)), 4, 4, (0, 0, 256, 256))
    m.box(c + Vector((0, T / 2 - 0.001, 0)), (W, 0.002, Hh), P_DARK, by_size=False)  # backing board
    m.tube([Vector((-W / 2 + 0.03, -0.004, -0.06)), Vector((0, -0.004, 0.0)), Vector((W / 2 - 0.03, -0.004, -0.06))], 0.0015, 3, P_CABLE, caps=False)  # string
    m.cyl((0, 0.0, 0.0), (0, -0.02, 0.003), 0.003, 4, P_METAL, caps=True)  # nail
    ob = m.to_object('SM_Apt_PhotoFrame', mat)
    join_into(ob, pr.to_object('print', photo_mat))
    return ob, []


def console_table(mat):
    m = pk.PMesh(density=160)
    W, D, Ht = 0.7, 0.26, 0.8
    m.box((0, 0, Ht - 0.015), (W, D, 0.03), P_WOOD)
    for x in (-W / 2 + 0.03, W / 2 - 0.03):
        for y in (-D / 2 + 0.03, D / 2 - 0.03):
            m.cyl((x, y, 0), (x, y, Ht - 0.03), 0.014, 5, P_WOOD, caps=False)
    m.box((0, 0.0, 0.15), (W - 0.06, D - 0.04, 0.015), P_WOOD)
    # key bowl (keys in it), the mail she picked up and never opened
    m.cyl((-0.18, 0.0, Ht), (-0.18, 0.0, Ht + 0.04), 0.07, 8, P_CRT, r1=0.09)
    m.box((-0.18, 0.0, Ht + 0.03), (0.06, 0.02, 0.01), P_BRASS, rot=pk.rot_z(30), by_size=False)
    for k in range(5):
        m.box((0.12 + 0.01 * k, 0.0, Ht + 0.003 + k * 0.003), (0.22, 0.11, 0.002), P_PAPER, rot=pk.rot_z(-12 + k * 7), by_size=False)
    m.box((0.14, 0.01, Ht + 0.02), (0.22, 0.11, 0.002), P_FLYER, rot=pk.rot_z(9), by_size=False)
    # under: shoes kicked off (her other pair), a bag of recycling
    m.box((-0.1, -0.03, 0.04), (0.1, 0.25, 0.08), P_BOOT, rot=pk.rot_z(80), by_size=False)
    m.box((0.05, 0.0, 0.04), (0.1, 0.25, 0.08), P_BOOT, rot=pk.rot_z(100), by_size=False)
    ob = m.to_object('SM_Apt_ConsoleTable', mat)
    cols = pk.ucx('SM_Apt_ConsoleTable', [((0, 0, Ht / 2), (W, D, Ht))])
    return ob, cols


def mail_pile(mat):
    m = pk.PMesh(density=320)
    rng = np.random.default_rng(5)
    for k in range(11):
        x = (rng.random() - 0.5) * 0.45
        y = (rng.random() - 0.5) * 0.3
        r = P_FLYER if k in (3, 8) else P_PAPER
        m.box((x, y, 0.002 + k * 0.0015), (0.22, 0.11, 0.002), r, rot=pk.rot_z(rng.random() * 180), by_size=False)
    ob = m.to_object('SM_Apt_MailPile', mat)
    return ob, []


def bookshelf(mat):
    m = pk.PMesh(density=128)
    W, D, Ht = 1.0, 0.3, 1.1
    for x in (-W / 2 + 0.01, W / 2 - 0.01):
        m.box((x, 0, Ht / 2), (0.02, D, Ht), P_WOOD)
    for z in (0.02, 0.38, 0.74, Ht - 0.01):
        m.box((0, 0, z), (W, D, 0.02), P_WOOD)
    m.box((0, D / 2 - 0.005, Ht / 2), (W, 0.01, Ht), P_DARK)
    # books leaning, VHS tapes, a repaired radio on top, a stack lying flat
    m.box((-0.15, 0.0, 0.03 + 0.12), (0.6, 0.22, 0.24), {'-y': P_BOOKS, '+z': P_PAPER, '+y': P_DARK, '-z': P_DARK, '+x': P_PAPER, '-x': P_PAPER}, by_size=False)
    m.box((0.32, 0.0, 0.39 + 0.1), (0.2, 0.2, 0.2), {'-y': P_TAPES, '+z': P_DARK, '+y': P_DARK, '-z': P_DARK, '+x': P_DARK, '-x': P_DARK}, by_size=False)
    m.box((-0.12, 0.0, 0.39 + 0.11), (0.42, 0.22, 0.22), {'-y': P_BOOKS, '+z': P_PAPER, '+y': P_DARK, '-z': P_DARK, '+x': P_PAPER, '-x': P_PAPER}, rot=pk.rot_z(0) @ Matrix.Rotation(math.radians(-8), 3, 'Y'), by_size=False)
    m.box((0.1, 0.0, 0.75 + 0.06), (0.26, 0.2, 0.12), P_BOOKS, by_size=False)
    m.box((-0.25, 0.0, Ht + 0.08), (0.3, 0.14, 0.16), {'-y': P_CRT, '+z': P_WOOD, '+y': P_WOOD, '-z': P_DARK, '+x': P_WOOD, '-x': P_WOOD}, by_size=False)
    m.cyl((-0.15, -0.075, Ht + 0.1), (-0.15, -0.085, Ht + 0.1), 0.02, 6, P_METAL)
    m.cyl((0.2, 0, Ht), (0.2, 0, Ht + 0.03), 0.06, 8, P_PLANT)  # an empty pot
    ob = m.to_object('SM_Apt_Bookshelf', mat)
    cols = pk.ucx('SM_Apt_Bookshelf', [((0, 0, Ht / 2), (W, D, Ht))])
    return ob, cols


def ceiling_light(mat):
    """Pivot at the ceiling rose (top); a paper lantern, yellowed and dented, off."""
    m = pk.PMesh(density=160)
    m.cyl((0, 0, 0), (0, 0, -0.03), 0.07, 8, P_CREAM)
    m.cyl((0, 0, -0.03), (0, 0, -0.42), 0.004, 4, P_CABLE, caps=False)
    m.cyl((0, 0, -0.42), (0, 0, -0.48), 0.018, 6, P_CREAM)
    rings = [(0.05, -0.44), (0.16, -0.5), (0.2, -0.6), (0.19, -0.7), (0.14, -0.78), (0.06, -0.8)]
    for i in range(len(rings) - 1):
        (r0, z0), (r1, z1) = rings[i], rings[i + 1]
        dent = 0.02 if i == 2 else 0
        m.cyl((0, 0, z0), (0, 0, z1), r0 - dent, 10, P_PAPERSHADE, r1=r1, caps=False)
    ob = m.to_object('SM_Apt_CeilingLight', mat)
    return ob, []


def calendar(mat):
    m = pk.PMesh(density=200)
    m.box((0, -0.002, 0), (0.28, 0.004, 0.36), P_CALENDAR, by_size=False, skip=('-y',))
    # the printed face, upright (a box face runs the atlas along its longer edge: the header band
    # and the year stood on their side)
    m.quad([Vector((-0.14, -0.004, -0.18)), Vector((0.14, -0.004, -0.18)), Vector((0.14, -0.004, 0.18)), Vector((-0.14, -0.004, 0.18))], P_CALENDAR)
    m.cyl((0, 0.0, 0.2), (0, -0.01, 0.2), 0.003, 4, P_METAL)
    ob = m.to_object('SM_Apt_Calendar', mat)
    return ob, []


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


def emit_material(name, image):
    m = pk.make_material(name, image)
    return m


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    shell_img = paint_shell(os.path.join(ROOT, 'art/textures/T_ApartmentShell_D.png'))
    props_img = paint_props(os.path.join(ROOT, 'art/textures/T_ApartmentProps_D.png'))
    walls_img = paint_walls(os.path.join(ROOT, 'art/textures/T_ApartmentWalls_D.png'))
    bc_path = os.path.join(ROOT, 'art/textures/T_HalcyonBroadcast_D.png')
    bc_img = bpy.data.images.load(bc_path)
    smat = pk.make_material('M_ApartmentShell', shell_img)
    pmat = pk.make_material('M_ApartmentProps', props_img)
    wmat = pk.make_material('M_ApartmentWalls', walls_img)
    emat = pk.make_material('M_ApartmentProps_Emit', props_img)
    semat = pk.make_material('M_ApartmentShell_Emit', shell_img)
    bmat = pk.make_material('M_TVBroadcast', bc_img)
    ph_img = bpy.data.images.load(os.path.join(ROOT, 'art/textures/T_AptPhoto_D.png'))
    phmat = pk.make_material('M_AptPhoto', ph_img)
    coll = bpy.context.scene.collection

    # (object, emits, colliders, sockets, ao: 'room' | 'prop' | 'flat' | None)
    built = []

    def add(res, ao='prop'):
        if len(res) == 2:
            ob, cols = res
            emits, socks = [], []
        else:
            ob, emits, cols, socks = res
        built.append((ob, emits, cols, socks, ao))

    add(shell_floor(smat), 'room')
    add(shell_walls(smat, wmat), 'room')
    add(shell_ceiling(smat, wmat), 'room')
    add(shell_hallway(smat), 'room')
    add(facade_block(smat), None)
    add(street_block(smat), None)
    add(street_lamp(smat, semat, coll), None)
    add(couch(pmat))
    add(blanket_legs(pmat))
    add(blanket_rumpled(pmat))
    add(coffee_table(pmat))
    add(table_clutter(pmat), 'flat')
    add(rug(pmat), 'flat')
    add(tv_cabinet(pmat))
    add(flat_tv(pmat, bmat, coll))
    add(workbench(pmat))
    add(desk_lamp(pmat, emat, coll))
    add(stool(pmat))
    add(kitchenette(pmat, emat, coll))
    add(fridge(pmat))
    add(window(pmat, emat, coll))
    add(radiator(pmat))
    add(front_door(smat, pmat), 'flat')
    add(lock_thumb(pmat), None)
    add(door_chain(pmat), None)
    add(door_frame(smat, DOOR[1] - DOOR[0], DOOR[2], 'SM_Apt_DoorFrame'), 'flat')
    add(bathroom_door(smat, pmat), 'flat')
    add(suit_hook(pmat, emat, coll))
    add(photo_frame(pmat, phmat), None)
    add(console_table(pmat))
    add(mail_pile(pmat), 'flat')
    add(bookshelf(pmat))
    add(ceiling_light(pmat), None)
    add(calendar(pmat), None)

    for ob, emits, cols, socks, ao in built:
        for c in cols:
            c.hide_render = True
    total = 0
    for ob, emits, cols, socks, ao in built:
        if ao == 'room':
            pk.bake_ao(ob, planes=(), samples=16, distance=0.35, strength=0.7, lift=0.35)
        elif ao == 'prop':
            pk.bake_ao(ob, occluders=tuple(emits), planes=((0.0, 1),), samples=24, distance=0.12, strength=0.8, lift=0.3)
        elif ao == 'flat':
            pk.bake_ao(ob, planes=((0.0, 1),), samples=12, distance=0.04, strength=0.5, lift=0.5)
        else:
            pk.white_col(ob)
        for e in emits:
            pk.white_col(e)
    # Blender names are unique per file: every prop's sockets and emit parts are exported
    # under their plain names (SOCKET_Light, emit_screen), the others parked meanwhile
    named = [o for _, emits, _, socks, _ in built for o in (*emits, *socks)]
    base = {o: o.name.split('.')[0] for o in named}
    for ob, emits, cols, socks, ao in built:
        name = ob.name
        for i, o in enumerate(named):
            o.name = f'parked_{i}'
        for o in (*emits, *socks):
            o.name = base[o]
        for c in cols:
            c.hide_render = False
        objs = [ob, *emits, *cols, *socks]
        tris = sum(len(p.vertices) - 2 for o in [ob, *emits] for p in o.data.polygons)
        total += tris
        print(f'{name}: {tris} tris, {len(emits)} emit, {len(cols)} UCX, {len(socks)} sockets')
        export_glb(os.path.join(ROOT, f'public/assets/models/props/{name}.glb'), objs)
        pk.export_fbx(os.path.join(ROOT, f'art/export/unreal/props/{name}.fbx'), objs, name, empties=bool(socks))
    for o in named:
        o.name = f'{base[o]}_{o.parent.name if o.parent else "free"}'  # the .blend keeps one per prop, named after it
    print(f'apartment kit: {total} tris in {len(built)} meshes')
    for img, rel in ((shell_img, 'T_ApartmentShell_D.png'), (props_img, 'T_ApartmentProps_D.png'), (walls_img, 'T_ApartmentWalls_D.png')):
        img.filepath = '//../textures/' + rel
    bc_img.filepath = '//../textures/T_HalcyonBroadcast_D.png'
    ph_img.filepath = '//../textures/T_AptPhoto_D.png'
    os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art/source/SM_Apartment.blend'), relative_remap=True)


if __name__ == '__main__':
    main()
