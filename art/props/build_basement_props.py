"""
Basement props: the set dressing of the flooded tenement basement (the test room, and
the template for the Act 1 basements).

    <blender python> art/props/build_basement_props.py

Builds, from code, one prop family on one atlas (T_BasementProps_D, M_BasementProps):
  SM_Mattress              a stained single mattress, a blanket roll at its head, a grey
                           army blanket dragged half off onto the floor
  SM_Holdall               an olive canvas holdall, zipped, its shoulder strap slack
  SM_Papers                newspaper, a lined note, an envelope, a suit-company flyer:
                           a scatter of sheets, corners lifting
  SM_KitchenChair          a green-painted kitchen chair, chipped to the wood
  SM_KitchenChair_Cardigan the same chair with a cardigan left over its back
  SM_CeilingJoists         the timber joists over the main room (room space), sistered
                           where they cracked, cross-bridged at mid-span
  SM_CeilingServices       conduit from the fuse box to the bulb's junction box and on to
                           the pillar, saddled to the joists; a cast-iron soil pipe over
                           the basin, rag-wrapped where its joint leaks; a dead cable loop
and the decal sheet T_Stains_D (128 px, multiply: white = untouched): drip runs, rust
runs, a flood tide line, a wet rim, a ceiling leak stain, a soot plume, a gap where a
board is gone. Hard-edged, hand-shaped marks, crisp at the texel.

Writes (paths from the repository root):
  art/textures/T_BasementProps_D.png, art/textures/T_Stains_D.png
  public/assets/textures/T_Stains_D.png
  public/assets/models/props/SM_<Name>.glb        (web build, texture embedded)
  art/export/unreal/props/SM_<Name>.fbx           (Unreal, with UCX_ collision)
  art/source/SM_BasementProps.blend

Coordinates: metres, Z up, props face -Y with the pivot at the base centre. The two
level-kit pieces (joists, services) are authored in the room's space, pivot at the floor
centre: three.js (x, y, z) = Blender (x, z, -y), see TR() below.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import propkit as pk  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
FAMILY = 'BasementProps'


def TR(x, y, z):
    """A point given in the game's room coordinates (three.js: Y up, -Z north) in Blender's Z-up frame."""
    return Vector((x, -z, y))


# ---------------------------------------------------------------------------
# atlas (pixels, x0 y0 x1 y1, y up)
# ---------------------------------------------------------------------------
R_TICK = (0, 128, 128, 256)
R_MSIDE = (0, 112, 128, 128)
R_PAINT = (0, 64, 64, 112)
R_JOIST = (64, 64, 128, 112)
R_JOIST_END = (64, 112, 80, 128)
R_BLANKET = (128, 192, 192, 256)
R_CANVAS = (192, 192, 256, 256)
R_NEWS = (128, 128, 192, 192)
R_NOTE = (192, 160, 224, 192)
R_ENVELOPE = (224, 160, 256, 192)
R_FLYER = (192, 128, 256, 160)
R_CONDUIT = (128, 96, 192, 128)
R_IRON = (192, 96, 256, 128)
R_JBOX = (128, 64, 160, 96)
R_STRAP = (160, 64, 192, 96)
R_KNIT = (192, 64, 256, 96)
R_RAG = (0, 32, 32, 64)
R_DARK = (32, 32, 64, 64)
R_WOODRAW = (64, 32, 128, 64)

# decal sheet (128 px)
S_DRIP = (0, 0, 32, 64)
S_RUST = (32, 0, 64, 64)
S_TIDE = (64, 0, 128, 32)
S_WET = (64, 32, 128, 64)
S_RING = (0, 64, 64, 128)
S_SOOT = (64, 64, 96, 128)
S_GAP = (96, 64, 128, 128)


def paint_atlas(path):
    p = pk.Paint(256, seed=11, base=(0.5, 0.5, 0.5))

    # mattress ticking: dirty cream, blue-grey stripes down its length
    p.fill(R_TICK, '#a39a84')
    p.mottle(R_TICK, 40, 0.08, steps=4)
    p.stripes(R_TICK, 11, 3, '#5f6872', 0.7)
    p.stripes(R_TICK, 11, 1, '#6e7884', 0.5, offset=6)
    p.grain(R_TICK, 0.05)
    # what the years did to it: a big sleeper's-sweat bloom, a water stain with tide rings,
    # a rust ring off a bed frame, a burn, a split seam with the stuffing showing
    p.stain(R_TICK, 70, 72, 34, 40, '#7d6436', 0.42, 0.72, 0.3, rings=2)
    p.stain(R_TICK, 30, 25, 20, 16, '#6c5a3c', 0.38, 0.7, 0.4, rings=1)
    p.stain(R_TICK, 104, 112, 16, 12, '#3c3226', 0.5, 0.7, 0.45)
    p.stain(R_TICK, 18, 104, 9, 8, '#6a3c24', 0.35, 0.65, 0.4)
    p.stain(R_TICK, 96, 30, 4, 3, '#140e0a', 0.95, 0.6, 0.3)
    p.stain(R_TICK, 96, 30, 6, 5, '#4a3020', 0.4, 0.8, 0.3)
    for i in range(22):
        p.reg(R_TICK)[96 - i, 54 + (i // 7)] *= 0.4
        p.reg(R_TICK)[96 - i, 55 + (i // 7)] = p.hex('#c8bea4')
    # side band: ticking edge, piping top and bottom, floor dirt wicked up the bottom
    p.fill(R_MSIDE, '#9a917b')
    p.stripes(R_MSIDE, 11, 3, '#5f6872', 0.6)
    p.reg(R_MSIDE)[0:5] *= np.array([0.55, 0.52, 0.48], np.float32)
    p.reg(R_MSIDE)[14:16] *= 0.55
    p.reg(R_MSIDE)[5:6] *= 0.75
    p.mottle(R_MSIDE, 12, 0.1, steps=3)

    # army blanket: grey-green wool, two cream bands near one end, moth holes, a stain
    p.fill(R_BLANKET, '#50544a')
    p.mottle(R_BLANKET, 16, 0.1, steps=4)
    p.grain(R_BLANKET, 0.1, run=2)
    p.stripes(R_BLANKET, 64, 3, '#9c947a', 0.8, axis=1, offset=-8)
    p.stripes(R_BLANKET, 64, 2, '#9c947a', 0.8, axis=1, offset=-14)
    p.stain(R_BLANKET, 40, 26, 11, 8, '#2e2c24', 0.45, 0.7, 0.4)
    for _ in range(6):
        x, y = int(p.rng.random() * 60) + 2, int(p.rng.random() * 60) + 2
        p.reg(R_BLANKET)[y:y + 1, x:x + 2] *= 0.35

    # canvas holdall: olive drab weave, a zip down the middle, seams, dirt at the bottom
    p.fill(R_CANVAS, '#4a4c34')
    p.mottle(R_CANVAS, 14, 0.09, steps=4)
    R = p.reg(R_CANVAS)
    R[::2, ::2] *= 1.06
    R[1::2, 1::2] *= 0.95
    R[30:33] = p.hex('#26241c')
    R[31, ::2] = p.hex('#8a8670')
    R[0:8] *= 0.72
    R[8:9] *= 0.8
    R[:, 0:2] *= 0.6
    R[:, 62:64] *= 0.6
    p.stain(R_CANVAS, 44, 16, 10, 6, '#2c2a1e', 0.45, 0.7, 0.4)
    p.stain(R_CANVAS, 14, 46, 7, 5, '#6e5a3a', 0.35, 0.75, 0.4)
    p.fill((200, 236, 216, 246), '#7a7a62')  # a faded stencilled patch
    p.reg((200, 236, 216, 246))[3:5, 2:14] *= 0.5
    p.grain(R_CANVAS, 0.04)

    # newspaper: yellowed newsprint, a headline, three columns of text, a dark photo block
    p.fill(R_NEWS, '#948e78')
    p.mottle(R_NEWS, 20, 0.06, steps=3)
    N = p.reg(R_NEWS)
    N[52:58, 4:60] = p.hex('#2a2824')
    N[47:49, 4:40] = p.hex('#4a4740')
    for col in range(3):
        x0 = 4 + col * 19
        for y in range(4, 44, 2):
            if col == 1 and 22 < y < 42:
                continue
            ln = 17 - int(p.rng.random() * 5) if p.rng.random() < 0.15 else 17
            N[y, x0:x0 + ln] *= 0.62
    N[23:42, 23:40] = p.hex('#3e3c36')
    p.mottle((151, 151, 168, 170), 4, 0.25)
    p.stain(R_NEWS, 48, 14, 15, 12, '#8a7448', 0.4, 0.68, 0.35, rings=1)
    N[:, 0:1] *= 0.8
    N[:, 63:64] *= 0.8

    # lined note: pale blue rules, a red margin, a few rows of handwriting
    p.fill(R_NOTE, '#a29e8e')
    Nt = p.reg(R_NOTE)
    Nt[2::3, :] *= np.array([0.86, 0.9, 1.02], np.float32)
    Nt[:, 5] *= np.array([1.0, 0.75, 0.75], np.float32)
    for y in range(26, 6, -3):
        x = 7
        while x < 29 and p.rng.random() < 0.94:
            w = 1 + int(p.rng.random() * 4)
            Nt[y + 1, x:x + w] *= 0.4
            if p.rng.random() < 0.4:
                Nt[y + 2, x] *= 0.5
            x += w + 1
    p.stain(R_NOTE, 24, 8, 6, 5, '#8a7a5a', 0.35, 0.7, 0.4)

    # envelope: manila, a stamp, address lines, a postmark ring
    p.fill(R_ENVELOPE, '#86724e')
    p.mottle(R_ENVELOPE, 10, 0.08, steps=3)
    E = p.reg(R_ENVELOPE)
    E[22:28, 23:29] = p.hex('#6a4038')
    E[24:26, 24:28] *= 1.3
    for y in (10, 13, 16):
        E[y, 6:22] *= 0.5
    p.stain(R_ENVELOPE, 22, 23, 4, 4, '#98825a', 0.0, 0.6, 0.1)

    # flyer: the suit company's handout, a black header bar, a static-filled screen box
    p.fill(R_FLYER, '#7e7c76')
    F = p.reg(R_FLYER)
    F[24:30, 3:61] = p.hex('#1e1e1e')
    F[26:28, 8:40] = p.hex('#c4c2b8')
    F[6:21, 6:22] = p.hex('#3a3a3a')
    sn = p.rng.random((13, 14)) > 0.5
    F[7:20, 7:21][sn] = p.hex('#b8b8b0')
    for y in (18, 15, 12, 9):
        F[y, 26:58] *= 0.55
    p.stain(R_FLYER, 50, 8, 9, 6, '#6a6044', 0.35, 0.7, 0.4)

    # chair: dull green gloss gone chalky, chipped through to dark wood at the edges
    p.fill(R_PAINT, '#56654f')
    p.mottle(R_PAINT, 12, 0.08, steps=3)
    p.grain(R_PAINT, 0.04)
    P = p.reg(R_PAINT)
    wood = p.hex('#5e4430')
    for _ in range(26):
        cx, cy = p.rng.random() * 64, p.rng.random() * 48
        if p.rng.random() < 0.6:
            cy = 2 + p.rng.random() * 4 if p.rng.random() < 0.5 else 42 + p.rng.random() * 4
        m = p.stain_mask(64, 48, cx, cy, 1.5 + p.rng.random() * 3.5, 1 + p.rng.random() * 2, 0.5, 2.0)
        P[m] = wood
    P[0:2] *= 0.7
    P[46:48] *= 0.8
    p.stain(R_PAINT, 20, 24, 8, 6, '#3c4234', 0.4, 0.75, 0.4)

    # joists: rough-sawn softwood, grain along u, knots, saw marks, a water tide line, nail holes
    p.fill(R_JOIST, '#5c4836')
    J = p.reg(R_JOIST)
    for y in range(48):
        off = int(3 * math.sin(y * 0.7))
        f = 0.9 + 0.12 * math.sin(y * 1.9 + math.sin(y * 0.33) * 3)
        J[y, :] *= f
        if p.rng.random() < 0.3:
            J[y, max(0, off):] *= 0.88
    for x in range(0, 64, 5):
        J[:, x] *= 0.94
    for (cx, cy) in ((14, 30), (47, 12)):
        m = p.stain_mask(64, 48, cx, cy, 3.5, 2.2, 0.2, 2.0)
        J[m] *= 0.55
        J[int(cy), int(cx) - 1:int(cx) + 2] *= 0.6
    p.stain(R_JOIST, 34, 24, 24, 30, '#3a2e22', 0.35, 0.65, 0.35)
    for x in (6, 31, 58):
        J[38, x] = p.hex('#1a1612')
        J[10, x + 2] = p.hex('#1a1612')
    J[:, 0:1] *= 0.6
    J[:, 63:64] *= 0.6
    p.grain(R_JOIST, 0.06, run=3)
    p.fill(R_JOIST_END, '#6a5440')
    p.stain(R_JOIST_END, 8, 8, 5, 4, '#4e3e2e', 0.4, 0.8, 0.3)

    # raw wood (bridging, chair seat underside)
    p.fill(R_WOODRAW, '#6a5442')
    for y in range(32):
        p.reg(R_WOODRAW)[y, :] *= 0.9 + 0.1 * math.sin(y * 1.3)
    p.grain(R_WOODRAW, 0.08, run=4)

    # conduit: galvanised steel gone dull, rust blooms with a hard edge, a paint run
    p.fill(R_CONDUIT, '#7c807c')
    p.mottle(R_CONDUIT, 10, 0.1, steps=3)
    for _ in range(5):
        p.stain(R_CONDUIT, p.rng.random() * 64, p.rng.random() * 32, 2 + p.rng.random() * 4, 1.5 + p.rng.random() * 3, '#6a4830', 0.55, 0.7, 0.5)
    p.reg(R_CONDUIT)[:, 0:2] *= 0.7

    # cast iron: black-brown, rust bloom, white mineral crust where water has run
    p.fill(R_IRON, '#302c28')
    p.mottle(R_IRON, 8, 0.15, steps=3)
    for _ in range(6):
        p.stain(R_IRON, p.rng.random() * 64, p.rng.random() * 32, 3 + p.rng.random() * 5, 2 + p.rng.random() * 3, '#6c3e22', 0.6, 0.7, 0.5)
    p.stain(R_IRON, 20, 6, 10, 4, '#a09a86', 0.55, 0.8, 0.5)

    # junction box lid: grey enamel, a darker rim, two screw heads, rust round one
    p.fill(R_JBOX, '#6e6f68')
    Jb = p.reg(R_JBOX)
    Jb[0:3] *= 0.6
    Jb[29:32] *= 0.6
    Jb[:, 0:3] *= 0.6
    Jb[:, 29:32] *= 0.6
    Jb[15:17, 6:8] = p.hex('#2a2a28')
    Jb[15:17, 24:26] = p.hex('#2a2a28')
    p.stain(R_JBOX, 25, 15, 4, 3, '#6a4830', 0.5, 0.7, 0.5)

    # webbing strap, knit cardigan, wet rag, black rubber
    p.fill(R_STRAP, '#2e2822')
    p.reg(R_STRAP)[::2] *= 1.15
    p.fill(R_KNIT, '#5c5248')
    p.stripes(R_KNIT, 2, 1, '#463e36', 0.6)
    p.mottle(R_KNIT, 10, 0.08, steps=3)
    p.reg(R_KNIT)[0:3] *= 0.75
    p.stain(R_KNIT, 40, 12, 8, 5, '#3a342c', 0.4, 0.75, 0.4)
    p.fill(R_RAG, '#8e8878')
    p.mottle(R_RAG, 6, 0.12, steps=3)
    p.stain(R_RAG, 16, 10, 12, 8, '#4a3c2a', 0.55, 0.7, 0.4)
    p.fill(R_DARK, '#1a1a1c')
    p.mottle(R_DARK, 6, 0.1)

    p.posterize(32)
    return p.save(path, 'T_BasementProps_D')


def paint_stains(path):
    """Multiply decals: white is untouched. Hard edges, one-texel tide lines, never a blur."""
    p = pk.Paint(128, seed=23, base=(1, 1, 1))

    # drip runs (grey-brown water marks) from a soaked band at the top of the cell
    D = p.reg(S_DRIP)
    band = p.stain_mask(32, 64, 16, 62, 15, 4, 0.4, 3.0)
    D[band] = p.hex('#8a8070')
    p.runs(S_DRIP, 2, 29, 60, 9, (14, 56), '#8c8272', 0.9, (1, 2))
    p.runs(S_DRIP, 4, 27, 60, 4, (30, 58), '#706656', 0.9, (1, 1))
    # rust runs: orange-brown from a fixture, heads wider
    R = p.reg(S_RUST)
    band = p.stain_mask(32, 64, 16, 61, 9, 3, 0.4, 2.0)
    R[band] = p.hex('#9a6a48')
    p.runs(S_RUST, 7, 25, 59, 8, (10, 50), '#a87c5a', 0.9, (1, 2))
    p.runs(S_RUST, 9, 23, 59, 3, (26, 56), '#8a5c3e', 0.9, (2, 2))

    # flood tide line: everything under a wavering line stained green-brown, the line itself
    # darker and crisp, an older, fainter one a hand above it
    T = p.reg(S_TIDE)
    for x in range(64):
        top = int(16 + 2.2 * math.sin(x * 0.31) + 1.4 * math.sin(x * 0.83 + 1))
        old = int(top + 7 + 1.5 * math.sin(x * 0.21 + 2))
        T[:top, x] = p.hex('#7e8270')
        T[: max(0, top - 6), x] = p.hex('#6c7262')
        T[top - 1:top + 1, x] = p.hex('#4e5040')
        if 0 <= old < 32 and (x // 9) % 4 != 3:
            T[old, x] = p.hex('#9a9a88')
    # wet rim: a ragged dark band (soaked concrete beside standing water), two levels
    W = p.reg(S_WET)
    for x in range(64):
        a = int(12 + 4 * math.sin(x * 0.4) + 3 * math.sin(x * 1.3 + 2) + (p.rng.random() - 0.5) * 2)
        b = int(a * 0.55 + 1.5 * math.sin(x * 0.9))
        W[:a, x] = p.hex('#7a7c78')
        W[:max(1, b), x] = p.hex('#5c605e')
    W[0:2, :] = p.hex('#4a4e4e')
    m = p.stain_mask(64, 32, 44, 10, 10, 6, 0.45, 2.5)
    W[m] = p.hex('#5c605e')

    # ceiling leak: a brown bloom with three tide rings, the centre stained darkest
    p.stain(S_RING, 32, 32, 29, 26, '#a68a6a', 0.9, 0.78, 0.3)
    p.stain(S_RING, 30, 33, 21, 18, '#9a7c5a', 0.6, 0.72, 0.3)
    p.stain(S_RING, 33, 31, 13, 11, '#86684a', 0.6, 0.7, 0.35)
    p.stain(S_RING, 31, 32, 6, 5, '#6c5038', 0.7, 0.7, 0.4)

    # soot plume: rises from the bottom edge (a flame below it), widening and breaking up
    S = p.reg(S_SOOT)
    for y in range(64):
        t = y / 63
        hw = 3 + 12 * t ** 0.8
        for x in range(32):
            n = p.noise(32, 64, 4.0, seed=5)[y, x]
            d = abs(x - 16 + 3 * math.sin(y * 0.15)) / hw
            if d < 0.55 + 0.4 * (n - 0.5) * 2 and t < 0.95 - 0.25 * n:
                S[y, x] = p.hex('#4a4642') if d < 0.3 + 0.2 * (n - 0.5) and t < 0.6 else p.hex('#6e6a64')

    # a board gone from the ceiling: near-black void, splintered ends
    G = p.reg(S_GAP)
    G[4:60, 6:26] = p.hex('#141210')
    for y in range(4, 60, 3):
        k = int(p.rng.random() * 3)
        G[y:y + 3, 6 - k:6] = p.hex('#141210')
        G[y:y + 3, 26:26 + int(p.rng.random() * 3)] = p.hex('#141210')
    G[4:6, 6:26] = p.hex('#2a2420')
    G[58:60, 6:26] = p.hex('#2a2420')

    p.posterize(32)
    return p.save(path, 'T_Stains_D')


# ---------------------------------------------------------------------------
# props
# ---------------------------------------------------------------------------

def mattress(mat):
    m = pk.PMesh(density=70)
    W, L, H = 0.84, 1.86, 0.13
    hw, hl = W / 2, L / 2

    def top(u, v):
        x = -hw + u * W
        y = -hl + v * L
        sag = 0.028 * math.sin(math.pi * u) * math.sin(math.pi * min(1, v * 1.1))
        lump = 0.006 * math.sin(u * 9 + v * 13)
        curl = 0.03 * max(0, u - 0.7) / 0.3 * max(0, 0.2 - v) / 0.2  # the foot corner curls up
        return Vector((x * (1 - 0.03 * (u in (0, 1))), y, H - sag + lump + curl))

    nu, nv = 6, 12
    m.grid(top, nu, nv, R_TICK)
    # side walls round the top's edge: a rounded shoulder, then straight down to the floor
    ring = [(i / nu, 0) for i in range(nu)] + [(1, j / nv) for j in range(nv)] + [(1 - i / nu, 1) for i in range(nu)] + [(0, 1 - j / nv) for j in range(nv)]
    pts = []
    for u, v in ring:
        t = top(u, v)
        ox = -1 if u == 0 else (1 if u == 1 else 0)
        oy = -1 if v == 0 else (1 if v == 1 else 0)
        out = Vector((ox, oy, 0))
        pts.append((t, out))
    n = len(pts)
    acc = 0.0
    for i in range(n):
        t0, o0 = pts[i]
        t1, o1 = pts[(i + 1) % n]
        seg = (t1 - t0).length
        span = seg * 70 / 128
        u0 = (acc * 70 / 128) % 1
        if u0 + span > 1:
            u0 = 0.0
        u1 = u0 + span
        acc += seg
        rows0 = [t0, t0 + o0 * 0.012 + Vector((0, 0, -0.035)), Vector((t0.x, t0.y, 0)) + o0 * 0.01]
        rows1 = [t1, t1 + o1 * 0.012 + Vector((0, 0, -0.035)), Vector((t1.x, t1.y, 0)) + o1 * 0.01]
        for k in range(2):
            m.quad([rows0[k + 1], rows1[k + 1], rows1[k], rows0[k]], R_MSIDE, [(u0 % 1, 0.5 * (1 - k) ), (u0 % 1 + (u1 - u0), 0.5 * (1 - k)), (u0 % 1 + (u1 - u0), 1 - 0.5 * k), (u0 % 1, 1 - 0.5 * k)])
    # blanket roll at the head end (a pillow of sorts), squashed, along X
    m2 = pk.PMesh(density=128)
    for s in range(1):
        cy = hl - 0.17
        m2.cyl(Vector((-0.33, cy, H + 0.065)), Vector((0.31, cy - 0.03, H + 0.06)), 0.075, 7, R_BLANKET, caps=True, cap_r=R_BLANKET, phase=0.3)
    # squash the roll
    for i in range(len(m2.v)):
        c = Vector((0, hl - 0.17, H + 0.06))
        d = m2.v[i] - c
        m2.v[i] = c + Vector((d.x, d.y * 1.15, d.z * 0.72))
    # the grey blanket dragged half off, over the +X edge and out across the floor
    def drape(u, v):
        # u across: 0 on the mattress top, 0.55 at its edge, 1 out on the floor; v along
        y = -0.55 + v * 0.95 + 0.06 * math.sin(u * 3)
        if u < 0.5:
            x = 0.05 + u / 0.5 * (hw - 0.03)
            z = H - 0.012 * math.sin(math.pi * u) + 0.012
            z = top(min(1, (x + hw) / W), min(1, (y + hl) / L)).z + 0.012
        elif u < 0.72:
            k = (u - 0.5) / 0.22
            x = hw + 0.02 + 0.1 * k
            z = (H + 0.01) * (1 - k) + 0.008 * k
        else:
            k = (u - 0.72) / 0.28
            x = hw + 0.12 + 0.3 * k
            z = 0.008 + 0.025 * math.sin(math.pi * k) * math.sin(v * 7)
        x += 0.015 * math.sin(v * 9 + u * 4)
        return Vector((x, y, z))
    m2.grid(drape, 7, 5, R_BLANKET)
    off = len(m.v)
    m.v += m2.v
    m.f += [([i + off for i in ids], uvs) for ids, uvs in m2.f]
    ob = m.to_object('SM_Mattress', mat)
    cols = pk.ucx('SM_Mattress', [((0, 0, H / 2 + 0.01), (W + 0.02, L + 0.02, H + 0.02))])
    return ob, cols


def holdall(mat):
    m = pk.PMesh(density=110)
    L = 0.56

    def body(u, v):
        # u round the bag (0 = bottom centre), v along its length. A soft box, not a tube:
        # a squared section, a flat base, the ends only a little rounded, and the top
        # caved in along the zip where the bag is half empty
        a = 2 * math.pi * u
        sa, ca = math.sin(a), math.cos(a)
        y = 0.135 * math.copysign(abs(sa) ** 0.55, sa)
        z = 0.15 - 0.14 * math.copysign(abs(ca) ** 0.55, ca)
        end = math.sin(math.pi * v) ** 0.3
        top = max(0.0, -ca)
        sag = 0.05 * math.sin(math.pi * v) * top ** 2 * (1 - abs(sa))
        x = -L / 2 + v * L
        z = 0.01 + max(0.0, (z - 0.01)) * (0.8 + 0.2 * end) - sag
        y *= 0.85 + 0.15 * end
        y += 0.012 * math.sin(v * 7 + u * 3) * top
        return Vector((x, y, max(0.0, z)))

    m.grid(lambda u, v: body(u, v), 12, 6, R_CANVAS, uv_fn=lambda u, v: (v, u))
    # end panels (fans)
    for v, flip in ((0.0, False), (1.0, True)):
        ring = [body(i / 12, v) for i in range(12)]
        c = sum(ring, Vector()) / len(ring)
        for i in range(12):
            a, b = ring[i], ring[(i + 1) % 12]
            tri = [c, b, a] if not flip else [c, a, b]
            m.quad(tri, R_CANVAS, [(0.5, 0.5), (0.1, 0.1), (0.9, 0.1)])
    # two carry handles looping over the top, and the slack shoulder strap on the floor
    for sx in (-0.09, 0.09):
        path = [Vector((sx, -0.07, 0.25)), Vector((sx, -0.06, 0.31)), Vector((sx - 0.02, -0.01, 0.335)), Vector((sx - 0.03, 0.05, 0.3)), Vector((sx - 0.03, 0.07, 0.25))]
        m.tube(path, 0.013, 4, R_STRAP, caps=False)
    strap = [Vector((-0.26, 0.05, 0.1)), Vector((-0.34, 0.14, 0.012)), Vector((-0.24, 0.3, 0.008)), Vector((0.02, 0.34, 0.008)), Vector((0.22, 0.24, 0.008)), Vector((0.27, 0.08, 0.1))]
    m.tube(strap, 0.012, 4, R_STRAP, caps=False)
    for i in range(len(m.v)):
        m.v[i].z = max(0.0, m.v[i].z)
    ob = m.to_object('SM_Holdall', mat)
    cols = pk.ucx('SM_Holdall', [((0, 0, 0.14), (L, 0.27, 0.28))])
    return ob, cols


def papers(mat):
    m = pk.PMesh()
    rng = np.random.default_rng(7)
    sheets = [
        # (rect, w, h, x, y, rot deg, lift corner, fold)
        (R_NEWS, 0.38, 0.30, 0.05, 0.02, 12, 0.025, True),
        (R_NEWS, 0.36, 0.29, -0.32, 0.18, -28, 0.012, False),
        (R_NOTE, 0.21, 0.27, 0.36, -0.16, 40, 0.02, False),
        (R_FLYER, 0.15, 0.21, -0.15, -0.22, -8, 0.006, False),
        (R_ENVELOPE, 0.16, 0.11, 0.5, 0.18, 71, 0.004, False),
        (R_NEWS, 0.30, 0.24, -0.6, -0.1, 55, 0.03, False),
        (R_NOTE, 0.2, 0.26, 0.18, 0.32, -64, 0.008, False),
    ]
    for k, (r, w, h, x, y, rot, lift, fold) in enumerate(sheets):
        R = pk.rot_z(rot)
        base = 0.006 + k * 0.0025

        def sheet(u, v, w=w, h=h, x=x, y=y, R=R, lift=lift, fold=fold, base=base):
            px = (u - 0.5) * w
            py = (v - 0.5) * h
            z = base + lift * max(0, u - 0.5) * 2 * max(0, v - 0.5) * 2  # one corner lifting
            z += 0.004 * math.sin(u * 3.1) * math.sin(v * 2.3)
            if fold and u > 0.5:
                z += (u - 0.5) * 0.12  # folded back on itself, standing up a little
            return Vector((x, y, 0)) + R @ Vector((px, py, z))

        m.grid(sheet, 2, 2, r)
    ob = m.to_object('SM_Papers', mat)
    return ob, []


def chair(mat, cardigan=False):
    m = pk.PMesh(density=120)
    S = 0.45
    legs = [(-0.18, -0.17), (0.18, -0.17), (-0.18, 0.17), (0.18, 0.17)]
    for i, (x, y) in enumerate(legs):
        h = S - 0.03
        m.box((x, y, h / 2), (0.034, 0.034, h), R_PAINT, seed=i)
    # back legs run on up into the back, raked
    rake = pk.rot_xyz(x=-8)
    for x in (-0.18, 0.18):
        m.box((x, 0.17 + 0.035, S + 0.21), (0.034, 0.03, 0.46), R_PAINT, rot=rake, seed=int(x * 100))
    # seat, apron, stretchers
    m.box((0, 0, S - 0.015), (0.42, 0.4, 0.03), {'+z': R_PAINT, '-z': R_WOODRAW, '+x': R_PAINT, '-x': R_PAINT, '+y': R_PAINT, '-y': R_PAINT})
    for y in (-0.17, 0.17):
        m.box((0, y, S - 0.06), (0.33, 0.018, 0.05), R_PAINT, seed=7)
    for x in (-0.18, 0.18):
        m.box((x, 0, S - 0.06), (0.018, 0.31, 0.05), R_PAINT, seed=8)
        m.box((x, 0, 0.13), (0.02, 0.31, 0.022), R_PAINT, seed=9)
    m.box((0, 0.0, 0.16), (0.33, 0.02, 0.022), R_PAINT, seed=10)
    # back: a broad top rail and a lower rail between the raked uprights
    for z, hh in ((0.86, 0.075), (0.66, 0.03)):
        yy = 0.17 + 0.035 + (z - (S + 0.21)) * math.tan(math.radians(8))
        m.box((0, yy, z), (0.36, 0.022, hh), R_PAINT, rot=rake, seed=int(z * 100))
    if cardigan:
        # a cardigan dropped over the back: hangs down both faces of the back, sleeves down the front
        def drape(u, v):
            # u across the back (x), v from the hem at the front (0) over the top rail to the hem at the back (1)
            x = -0.2 + u * 0.4 + 0.02 * math.sin(v * 5)
            top_y = 0.17 + 0.035 + (0.9 - (S + 0.21)) * math.tan(math.radians(8))
            if v < 0.5:
                k = v / 0.5
                y = top_y - 0.035 + 0.005 * math.sin(u * 7)
                z = 0.56 + k * 0.34
                y -= 0.03 * (1 - k)
            else:
                k = (v - 0.5) / 0.5
                y = top_y + 0.035 + 0.04 * k
                z = 0.9 - k * 0.42
            z -= 0.03 * math.sin(math.pi * u) * (abs(v - 0.5) * 2)
            return Vector((x * (1 - 0.1 * abs(v - 0.5)), y, z))
        m.grid(drape, 4, 6, R_KNIT)
    name = 'SM_KitchenChair_Cardigan' if cardigan else 'SM_KitchenChair'
    ob = m.to_object(name, mat)
    cols = pk.ucx(name, [((0, 0, S / 2), (0.42, 0.42, S)), ((0, 0.205, 0.68), (0.4, 0.06, 0.46))])
    return ob, cols


# the room (game coordinates, three.js frame): joist lines and the clear spans between beams
JOIST_X = [0.3 + 0.5 * k for k in range(-10, 10)]  # one runs right over the bulb
SPANS = [(-3.95, -2.375), (-2.025, 1.625), (1.975, 3.95)]
JOIST_BOTTOM = 2.8
CEILING = 3.0


def joists(mat):
    m = pk.PMesh(density=40)
    rng = np.random.default_rng(3)
    for i, x in enumerate(JOIST_X):
        w = 0.07 + 0.012 * rng.random()
        d = CEILING - JOIST_BOTTOM - 0.012 * rng.random()
        for s, (z0, z1) in enumerate(SPANS):
            # pieces of at most ~1.3 m, each mapped onto the timber strip (atlases do not repeat)
            n = max(1, int(math.ceil((z1 - z0) / 1.3)))
            for k in range(n):
                a = z0 + (z1 - z0) * k / n
                b = z0 + (z1 - z0) * (k + 1) / n
                mid = (a + b) / 2
                sag = 0.008 * math.sin(math.pi * (mid - z0) / (z1 - z0)) if s == 1 else 0
                c = TR(x, CEILING - d / 2 - sag / 2, mid)
                m.box(c, (w, b - a, d + sag), {'+x': R_JOIST, '-x': R_JOIST, '-z': R_JOIST, '+z': R_JOIST, '+y': R_JOIST_END, '-y': R_JOIST_END},
                      skip=('+z', '+y', '-y'), seed=i * 7 + s * 3 + k)
        # sistered joists: a second board bolted alongside where the first cracked
        if i in (5, 13):
            z0, z1 = -1.4, 1.2
            c = TR(x + w / 2 + 0.03, CEILING - 0.09, (z0 + z1) / 2)
            m.box(c, (0.05, z1 - z0, 0.18), R_WOODRAW, skip=('+z', '+y', '-y'), seed=i)
            for z in (z0 + 0.3, 0.0, z1 - 0.3):
                m.box(TR(x + w / 2 + 0.058, CEILING - 0.09, z), (0.008, 0.03, 0.03), R_DARK, seed=i)
    # herringbone bridging at mid-span of the long middle bay, and at the north bay
    for zc in (-0.25, -3.15):
        for i in range(len(JOIST_X) - 1):
            x0 = JOIST_X[i] + 0.04
            x1 = JOIST_X[i + 1] - 0.04
            for flip, dz in ((1, -0.03), (-1, 0.03)):
                p0 = TR(x0, JOIST_BOTTOM + 0.02 if flip > 0 else CEILING - 0.02, zc + dz)
                p1 = TR(x1, CEILING - 0.02 if flip > 0 else JOIST_BOTTOM + 0.02, zc + dz)
                c = (p0 + p1) / 2
                L = (p1 - p0).length
                ang = math.atan2(p1.z - p0.z, p1.x - p0.x)
                m.box(c, (L, 0.035, 0.035), R_WOODRAW, rot=Matrix.Rotation(-ang, 3, 'Y'), skip=('+z',), seed=i + int(zc * 10))
    ob = m.to_object('SM_CeilingJoists', mat)
    return ob, []


def services(mat):
    m = pk.PMesh(density=90)
    cy = JOIST_BOTTOM - 0.02  # conduit centre, clipped to the joists' undersides
    r = 0.016
    # conduit A: up from the fuse box, along the ceiling, then along the bulb's joist to its box
    pathA = [TR(-4.94, 1.36, 2.3), TR(-4.94, cy - 0.05, 2.3), TR(-4.89, cy, 2.3), TR(0.22, cy, 2.3), TR(0.3, cy, 2.22), TR(0.3, cy, -0.4)]
    m.tube(pathA, r, 6, R_CONDUIT, caps=False)
    # conduit C: on from the box to the pillar, then down its north face
    pathC = [TR(0.35, cy, -0.45), TR(1.72, cy, -0.45), TR(1.8, cy, -0.53), TR(1.8, cy, -1.27), TR(1.8, cy - 0.06, -1.33), TR(1.8, 2.5, -1.33)]
    m.tube(pathC, r, 6, R_CONDUIT, caps=False)
    # saddles where the conduit crosses each joist
    for x in JOIST_X:
        if -4.9 < x < 0.2:
            m.box(TR(x, cy - 0.004, 2.3), (0.03, 0.05, 0.042), R_DARK, seed=int(x * 10))
    for z in (1.6, 0.8, 0.0):
        m.box(TR(0.3, cy - 0.004, z), (0.05, 0.03, 0.042), R_DARK, seed=int(z * 10))
    for x in (0.8, 1.3):
        m.box(TR(x, cy - 0.004, -0.45), (0.03, 0.05, 0.042), R_DARK, seed=int(x * 10))
    # the bulb's junction box: a round iron box screwed under the joist, lid down
    jb = TR(0.3, JOIST_BOTTOM - 0.03, -0.45)
    m.cyl(jb + Vector((0, 0, 0.03)), jb - Vector((0, 0, 0.022)), 0.052, 8, R_CONDUIT, caps=True, cap_r=R_JBOX)
    m.cyl(jb - Vector((0, 0, 0.022)), jb - Vector((0, 0, 0.034)), 0.018, 6, R_DARK, caps=True, cap_r=R_DARK)  # the flex's grommet
    # a dead cable: cut off at a joist, hanging in a loop, taped end
    loop = [TR(-1.2, JOIST_BOTTOM, 0.9), TR(-1.22, 2.55, 0.86), TR(-1.3, 2.38, 0.7), TR(-1.38, 2.42, 0.5), TR(-1.4, 2.62, 0.42), TR(-1.38, 2.74, 0.42)]
    m.tube(loop, 0.009, 4, R_DARK, caps=True)
    m.box(TR(-1.2, JOIST_BOTTOM - 0.01, 0.9), (0.03, 0.03, 0.025), R_DARK)
    # the cast-iron soil pipe over the basin: out of the west wall, east under the joists,
    # down into the floor beside the basin. Hubs every metre or so; the one over the water
    # is wrapped in a rag that never stopped it leaking
    py = 2.66
    pr = 0.055
    pz = 3.5
    m.tube([TR(-5.0, py, pz), TR(-1.62, py, pz), TR(-1.5, py - 0.03, pz), TR(-1.47, py - 0.15, pz), TR(-1.47, 0.0, pz)], pr, 8, R_IRON, caps=False)
    for x in (-4.4, -3.1, -1.95):
        m.cyl(TR(x - 0.045, py, pz), TR(x + 0.045, py, pz), pr + 0.014, 8, R_IRON, caps=True, cap_r=R_IRON, phase=0.39)
    m.cyl(TR(-1.47, 0.42, pz), TR(-1.47, 0.52, pz), pr + 0.014, 8, R_IRON, caps=True, cap_r=R_IRON, phase=0.39)
    m.cyl(TR(-1.47, 0.0, pz), TR(-1.47, 0.03, pz), pr + 0.03, 8, R_IRON, caps=True, cap_r=R_IRON, phase=0.39)  # floor collar
    # the rag round the leaking hub over the water, knotted, a tail hanging
    m.cyl(TR(-3.18, py, pz), TR(-3.0, py, pz), pr + 0.026, 7, R_RAG, caps=True, cap_r=R_RAG)
    m.quad([TR(-3.05, py - 0.075, pz - 0.02), TR(-3.0, py - 0.075, pz - 0.01), TR(-2.99, py - 0.2, pz - 0.0), TR(-3.06, py - 0.19, pz - 0.02)], R_RAG)
    # strap hangers up to the joists
    for x in (-4.7, -3.7, -2.7, -1.7):
        m.box(TR(x, (py + JOIST_BOTTOM) / 2 + 0.02, pz), (0.025, 0.006, CEILING - py - 0.02), R_DARK, seed=int(x * 10))
        m.box(TR(x, py - pr - 0.004, pz), (0.025, 0.12, 0.008), R_DARK, seed=int(x * 10) + 1)
    ob = m.to_object('SM_CeilingServices', mat)
    return ob, []


# ---------------------------------------------------------------------------

def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    tex_path = os.path.join(ROOT, 'art/textures/T_BasementProps_D.png')
    img = paint_atlas(tex_path)
    stains_path = os.path.join(ROOT, 'art/textures/T_Stains_D.png')
    paint_stains(stains_path)
    import shutil
    os.makedirs(os.path.join(ROOT, 'public/assets/textures'), exist_ok=True)
    shutil.copyfile(stains_path, os.path.join(ROOT, 'public/assets/textures/T_Stains_D.png'))

    mat = pk.make_material('M_BasementProps', img)
    built = [
        mattress(mat),
        holdall(mat),
        papers(mat),
        chair(mat, False),
        chair(mat, True),
        joists(mat),
        services(mat),
    ]
    jo = built[5][0]
    sv = built[6][0]
    for ob, cols in built:
        for c in cols:
            c.hide_render = True
        if ob.name in ('SM_CeilingJoists', 'SM_CeilingServices'):
            # under the floor above (a plane at the ceiling) and against each other
            other = sv if ob is jo else jo
            pk.bake_ao(ob, occluders=(other,), planes=((CEILING, -1), (0.0, 1)), samples=32, distance=0.3, strength=0.85, lift=0.25)
        elif ob.name == 'SM_Papers':
            pk.bake_ao(ob, planes=((0.0, 1),), samples=16, distance=0.05, strength=0.5, lift=0.5)
        else:
            pk.bake_ao(ob, planes=((0.0, 1),), samples=48, distance=0.25, strength=0.8, lift=0.3)
    for ob, cols in built:
        name = ob.name
        objs = [ob] + cols
        for c in cols:
            c.hide_render = False
        pk_print = f'{name}: {sum(len(p.vertices) - 2 for p in ob.data.polygons)} tris, {len(cols)} UCX'
        print(pk_print)
        export_glb(os.path.join(ROOT, f'public/assets/models/props/{name}.glb'), objs)
        export_fbx(os.path.join(ROOT, f'art/export/unreal/props/{name}.fbx'), objs)
    img.filepath = '//../textures/T_BasementProps_D.png'
    os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art/source/SM_BasementProps.blend'), relative_remap=True)


def export_glb(path, objs):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for o in bpy.context.view_layer.objects:
        o.select_set(o in objs)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
        export_texcoords=True, export_normals=True, export_vertex_color='ACTIVE', export_attributes=False,
        export_extras=False, export_skins=False, export_animations=False, export_image_format='AUTO',
        export_materials='EXPORT', export_morph=False, export_tangents=False,
    )


def export_fbx(path, objs):
    """Unreal preset (see art/README.md): metres in the file with UnitScaleFactor 100 declared (Unreal converts to cm on import), Z up / -Y forward, nothing embedded."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for o in bpy.context.view_layer.objects:
        o.select_set(o in objs)
    bpy.ops.export_scene.fbx(
        filepath=path, use_selection=True, object_types={'MESH'}, global_scale=1.0, apply_unit_scale=True,
        apply_scale_options='FBX_SCALE_ALL', axis_forward='-Y', axis_up='Z', use_space_transform=True,
        bake_space_transform=False, mesh_smooth_type='FACE', colors_type='SRGB', use_tspace=False,
        use_triangles=False, use_custom_props=False, bake_anim=False, path_mode='STRIP', embed_textures=False,
    )


if __name__ == '__main__':
    main()
