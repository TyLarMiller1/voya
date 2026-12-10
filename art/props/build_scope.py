"""
Okoye's bench oscilloscope and its tuning knob (scene 1.2's minigame, framed close by the
`tune` / `tunePush` shots), on their own 128 px atlas (T_Oscilloscope_D, M_Oscilloscope).

    <blender python> art/props/build_scope.py

The close-up holds the scope's face for most of the minigame, so it carries more texels
than the shop's 256 px kit could spare it (ART r6 #10): the whole front panel is one
128 x 96 region painted like a 70s bench scope's silkscreen (KESTREL D43; INTEN, FOCUS,
GAIN, TIME legends with their tick arcs, the FREQ dial's numbers 1-7 on the knob's
288 degree travel, AC/DC/GND, INPUT, PWR), worn where fingers go. The knobs are knurled
(alternating ridges in the silhouette and in the texture), on silver skirts, with white
pointer lines. The graticule is drawn on the tube by TuningScope (the live canvas).

  SM_Oscilloscope   pivot at the base centre, front +Z (three.js) / -Y (Blender).
                    `emit_screen`: the tube's glass, UVs 0..1 (v = 0 at the top in glTF) for
                    the live canvas; SOCKET_Light in front of the tube; SOCKET_Dial at the
                    FREQ knob's axis on the panel (SM_ScopeKnob goes there), SOCKET_Gain at the
                    GAIN knob's (SM_ScopeGainKnob); one UCX box.
  SM_ScopeGainKnob  the GAIN knob (Phase 8, the minigame's second control): pivot on its axis at
                    the panel (SOCKET_Gain on the scope), turned about its local Z like the FREQ knob.
  SM_ScopeKnob      the FREQ knob: pivot on its axis at the panel, faces +Z (three.js); the
                    game turns it about its local Z (TuningMinigame KNOB_TRAVEL, 288 deg:
                    the pointer runs from the dial's 1 at 234 deg to its 7 at -54 deg).

Writes art/textures/T_Oscilloscope_D.png, public/assets/models/props/SM_Oscilloscope.glb,
SM_ScopeKnob.glb (atlas shared as public/assets/textures/models/T_Oscilloscope_D.png),
art/export/unreal/props/SM_Oscilloscope.fbx, SM_ScopeKnob.fbx (read back by
charkit.assert_fbx_unreal_prop) and art/source/SM_Oscilloscope.blend.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import propkit as pk  # noqa: E402
import build_okoye_shop as shop  # noqa: E402  (TR, the 3x5 font, sockets, UCX, export)

ROOT = shop.ROOT
N = 128
TR = shop.TR

# the scope (metres, game frame; on the face, x from the centre line, y up from the body's bottom)
W, HH, D = 0.36, 0.26, 0.40
YB = 0.012                                    # the feet
FZ = D / 2                                    # the front panel
SCREEN = (-0.165, -0.015, 0.045, 0.215)       # x0, x1, y0, y1 on the face (y from the body's bottom)
DIAL = (0.1, 0.07)                            # the FREQ knob (SOCKET_Dial)
SMALL = {'INTEN': (0.04, 0.205), 'FOCUS': (0.14, 0.205)}
MID = {'GAIN': (0.04, 0.142), 'TIME': (0.14, 0.142)}
GAIN = MID['GAIN']                            # the GAIN knob (SOCKET_Gain; SM_ScopeGainKnob turns there)
BNC = (0.03, 0.03)
LAMP = (0.158, 0.026)
SWITCH = (-0.09, 0.022)                       # the AC/DC/GND slide under the tube

# atlas regions (x0, y0, x1, y1; y up)
F_FACE = (0, 32, 128, 128)
R_SIDE = (0, 0, 32, 32)
R_TOP = (32, 0, 64, 32)
R_DARK = (64, 0, 80, 16)
R_KNURL = (80, 0, 96, 16)
R_SKIRT = (96, 0, 112, 16)
R_RED = (112, 0, 120, 8)
R_WHITE = (120, 0, 128, 8)
R_CABLE = (64, 16, 96, 24)
R_BNC = (96, 16, 112, 32)
R_BACK = (112, 8, 128, 32)

# the 3x5 face, with the extra glyphs the panel needs
FONT = dict(shop.FONT)
FONT['/'] = ['001', '001', '010', '100', '100']
FONT['Q'] = ['010', '101', '101', '110', '011']

INK = '#e6e0cc'      # silkscreen: an off-white enamel
PANEL = '#86877c'


def fx(x):
    return (x + W / 2) / W * (F_FACE[2] - F_FACE[0]) + F_FACE[0]


def fy(y):
    return F_FACE[1] + y / HH * (F_FACE[3] - F_FACE[1])


# ---------------------------------------------------------------------------
# painting
# ---------------------------------------------------------------------------

def put(P, x, y, c, k=1.0):
    x, y = int(round(x)), int(round(y))
    if 0 <= x < N and 0 <= y < N:
        P.img[y, x] = P.img[y, x] * (1 - k) + c * k


def text(P, cx, top, s, col=INK, k=0.92, wear=0.0):
    """Stamp `s` centred on cx with its top row at `top` (y up). `wear`: the share of ink rubbed off."""
    c = P.hex(col)
    x = int(round(cx - (len(s) * 4 - 1) / 2))
    for ch in s.upper():
        g = FONT.get(ch, FONT[' '])
        for r, row in enumerate(g):
            for i, bit in enumerate(row):
                if bit == '1' and P.rng.random() >= wear:
                    put(P, x + i, top - r, c, k)
        x += 4


def rect(P, x0, y0, x1, y1, col, k=1.0):
    c = P.hex(col)
    P.img[y0:y1, x0:x1] = P.img[y0:y1, x0:x1] * (1 - k) + c * k


def ring(P, cx, cy, r, col, k, a0=0.0, a1=360.0, step=None, dots=False):
    """An arc of radius r px (degrees, counter-clockwise from +x); dots: one texel per `step` degrees."""
    c = P.hex(col)
    n = int(abs(a1 - a0) / (step or (40.0 / max(r, 1)))) + 1
    for i in range(n):
        a = math.radians(a0 + (a1 - a0) * i / max(1, n - 1))
        put(P, cx + r * math.cos(a), cy + r * math.sin(a), c, k)


def smudge(P, cx, cy, r, k):
    """Finger grime round a knob: a darker, slightly greasy halo, rough-edged."""
    for y in range(int(cy - r - 1), int(cy + r + 2)):
        for x in range(int(cx - r - 1), int(cx + r + 2)):
            d = math.hypot(x - cx, y - cy) / r
            if d < 1.0 and P.rng.random() < 0.85 - 0.5 * d and 0 <= x < N and 0 <= y < N:
                P.img[y, x] *= 1 - k * (1 - d * 0.6)


def ticks(P, cx, cy, r, n, a0=234.0, a1=-54.0, long_every=0, k=0.9):
    for i in range(n):
        a = math.radians(a0 + (a1 - a0) * i / (n - 1))
        put(P, cx + r * math.cos(a), cy + r * math.sin(a), P.hex(INK), k)
        if long_every and i % long_every == 0:
            put(P, cx + (r + 1) * math.cos(a), cy + (r + 1) * math.sin(a), P.hex(INK), k)


def paint(path):
    P = pk.Paint(N, seed=43)
    # -- the front panel: warm grey enamel, a 1 px bevel (lit from above), worn and smoked
    P.fill(F_FACE, PANEL)
    P.mottle(F_FACE, 12, 0.06, steps=5)
    P.grain(F_FACE, 0.035)
    x0, y0, x1, y1 = F_FACE
    rect(P, x0, y1 - 1, x1, y1, '#a4a598')
    rect(P, x0, y0, x1, y0 + 1, '#4e4f48')
    rect(P, x0, y0, x0 + 1, y1, '#9a9b8e')
    rect(P, x1 - 1, y0, x1, y1, '#5a5b52')
    # a darker anodised strip down the control side, and the seam between the two panels
    cx0 = int(round(fx(-0.004)))
    rect(P, cx0, y0 + 1, x1 - 1, y1 - 1, '#000000', 0.12)
    rect(P, cx0 - 1, y0 + 1, cx0, y1 - 1, '#3e3f38', 0.8)
    # -- the tube's surround (the hood covers the edge; this is what shows inside it)
    sx0, sx1, sy0, sy1 = (int(round(v)) for v in (fx(SCREEN[0]), fx(SCREEN[1]), fy(SCREEN[2]), fy(SCREEN[3])))
    rect(P, sx0 - 3, sy0 - 3, sx1 + 3, sy1 + 3, '#26272a')
    rect(P, sx0 - 1, sy0 - 1, sx1 + 1, sy1 + 1, '#0e1210')
    # brand plate over the tube, its letters part worn
    rect(P, sx0, sy1 + 5, sx0 + 34, sy1 + 13, '#2c2d29')
    text(P, sx0 + 17, sy1 + 11, 'KESTREL', '#d8cfa8', 0.95, wear=0.06)
    text(P, sx1 - 8, sy1 + 11, 'D43', INK, 0.9)
    # CH 1 legend and the AC/DC/GND slide under the tube
    sw = (fx(SWITCH[0]), fy(SWITCH[1]))
    rect(P, int(sw[0]) - 10, int(sw[1]) - 2, int(sw[0]) + 11, int(sw[1]) + 2, '#1c1c1a')
    rect(P, int(sw[0]) - 9, int(sw[1]) - 1, int(sw[0]) - 3, int(sw[1]) + 1, '#b8b8ae')   # the slider, at AC
    text(P, sw[0] - 6, sw[1] + 8, 'AC', INK, 0.9)
    text(P, sw[0] + 7, sw[1] + 8, 'DC', INK, 0.9)
    text(P, sw[0] - 2, sw[1] - 4, 'GND', INK, 0.85, wear=0.12)
    text(P, fx(-0.155) + 7, fy(0.03) + 2, 'CH1', INK, 0.85)
    # -- control legends
    for name, (x, y) in SMALL.items():
        cx, cy = fx(x), fy(y)
        smudge(P, cx, cy, 6.5, 0.18)
        text(P, cx, cy + 11, name, wear=0.05)
        ticks(P, cx, cy, 7, 7)
    for name, (x, y) in MID.items():
        cx, cy = fx(x), fy(y)
        smudge(P, cx, cy, 8, 0.2)
        text(P, cx, cy + 13, name, wear=0.04)
        ticks(P, cx, cy, 8.5, 9, long_every=2)
    # the FREQ dial: a printed ring of numbers 1..7 over the knob's 288 degree travel
    cx, cy = fx(DIAL[0]), fy(DIAL[1])
    smudge(P, cx, cy, 13, 0.26)
    ring(P, cx, cy, 12.5, INK, 0.55, -54, 234, step=6, dots=True)
    for i in range(7):
        a = math.radians(234 - i * 48)
        put(P, cx + 13.5 * math.cos(a), cy + 13.5 * math.sin(a), P.hex(INK), 0.95)
        text(P, cx + 17.5 * math.cos(a) + 0.5, cy + 17.5 * math.sin(a) + 2.5, str(i + 1), INK, 0.92)
    text(P, cx, fy(0.018) + 2, 'FREQ', INK, 0.95)
    # INPUT (the BNC) and the power lamp
    bx, by = fx(BNC[0]), fy(BNC[1])
    text(P, bx, by + 9, 'IN', INK, 0.9)
    ring(P, bx, by, 4, '#3a3a34', 0.9)
    lx, ly = fx(LAMP[0]), fy(LAMP[1])
    text(P, lx - 1, ly + 9, 'PWR', INK, 0.9)
    ring(P, lx, ly, 3.5, '#3a3a34', 0.9)
    # wear: scuffs and chips through to the grey primer, a tea ring, grime in the bottom edge
    for _ in range(26):
        x = P.rng.integers(x0 + 2, x1 - 2)
        y = P.rng.integers(y0 + 2, y1 - 2)
        if sx0 - 3 <= x <= sx1 + 3 and sy0 - 3 <= y <= sy1 + 3:
            continue
        put(P, x, y, P.hex('#b2b3a6'), 0.6)
        if P.rng.random() < 0.4:
            put(P, x + 1, y, P.hex('#5c5d54'), 0.5)
    rect(P, x0 + 1, y0 + 1, x1 - 1, y0 + 4, '#2a2620', 0.25)
    P.stain(F_FACE, 0.86, 0.1, 0.05, 0.03, '#5e5444', k=0.22, rim=0.55)
    # -- the case: grey hammer finish with louvres, a scuffed top, a dark back
    P.fill(R_SIDE, '#6e7068')
    P.grain(R_SIDE, 0.05)
    for yy in range(6, 26, 3):
        rect(P, 6, yy, 26, yy + 1, '#2e302c')
        rect(P, 6, yy + 1, 26, yy + 2, '#8a8c82', 0.5)
    P.fill(R_TOP, '#74766e')
    P.grain(R_TOP, 0.05)
    for _ in range(14):
        x = P.rng.integers(33, 63)
        y = P.rng.integers(1, 31)
        P.line(R_TOP, (x - 32, y), (x - 32 + P.rng.integers(-5, 6), y + P.rng.integers(-2, 3)), 0.45, '#a2a49a')
    P.stain(R_TOP, 0.62, 0.55, 0.22, 0.18, '#4e483a', k=0.3, rim=0.6)
    P.fill(R_BACK, '#2c2d2a')
    P.grain(R_BACK, 0.05)
    P.fill(R_DARK, '#1e1e1c')
    P.grain(R_DARK, 0.04)
    # knurl: one ridge per face round the knob (cyl wraps the rect's width once)
    P.fill(R_KNURL, '#1a1a18')
    P.stripes(R_KNURL, 2, 1, '#3c3c38', 1.0, axis=0)
    P.grain(R_KNURL, 0.03)
    P.fill(R_SKIRT, '#a8aaa2')
    P.stripes(R_SKIRT, 3, 1, '#7c7e76', 0.8, axis=0)
    P.fill(R_RED, '#b0281a')
    rect(P, 114, 4, 116, 6, '#ff8060')
    P.fill(R_WHITE, '#ece8da')
    P.fill(R_CABLE, '#161616')
    P.grain(R_CABLE, 0.04)
    P.fill(R_BNC, '#9a9c94')
    rect(P, 100, 20, 108, 28, '#3a3a36')
    P.posterize(48)
    return P.save(path, 'T_Oscilloscope_D')


# ---------------------------------------------------------------------------
# geometry
# ---------------------------------------------------------------------------

def mesh():
    return pk.PMesh(atlas=N, density=120)


def knurled(m, x, y, z0, z1, r, n, depth=0.12):
    """A knob body facing +Z (game): 2n ridges (alternate radii) round its axis, the front capped dark."""
    pts0, pts1 = [], []
    for k in range(2 * n):
        a = 2 * math.pi * k / (2 * n)
        rr = r * (1 - depth * (k % 2))
        pts0.append(TR(x + rr * math.cos(a), y + rr * math.sin(a), z0))
        pts1.append(TR(x + rr * math.cos(a), y + rr * math.sin(a), z1))
    s = 2 * n
    for k in range(s):
        k1 = (k + 1) % s
        # counter-clockwise seen from outside: the ring runs counter-clockwise seen from +Z
        m.quad([pts0[k], pts0[k1], pts1[k1], pts1[k]], R_KNURL, [(k / s, 0), ((k + 1) / s, 0), ((k + 1) / s, 1), (k / s, 1)])
    # the front: a fan of quads from the centre (one face per pair of ridges)
    c = TR(x, y, z1)
    for k in range(0, s, 2):
        q = [c, pts1[k], pts1[(k + 1) % s], pts1[(k + 2) % s]]
        m.quad(q, R_DARK, [(0.5, 0.5), (1, 0.5), (1, 1), (0.5, 1)])


def knob(m, x, y, z, r, n, skirt=1.3, length=None, pointer=True):
    """A skirted, knurled knob with a white pointer line, standing on the panel at z."""
    L = length or r * 1.1
    cyl3 = shop.cyl3
    cyl3(m, (x, y, z), (x, y, z + 0.003), r * skirt, max(10, n), R_SKIRT, cap_r=R_SKIRT)
    knurled(m, x, y, z + 0.003, z + 0.003 + L, r, n)
    if pointer:
        shop.box3(m, (x, y + r * 0.45, z + 0.003 + L + 0.0006), (max(0.0025, r * 0.16), r * 0.8, 0.0012), R_WHITE)


def oscilloscope(mat):
    m = mesh()
    for x in (-W / 2 + 0.03, W / 2 - 0.03):
        for z in (-D / 2 + 0.04, D / 2 - 0.04):
            shop.boxb(m, (x, 0, z), (0.04, YB, 0.04), R_DARK)
    # the case (its front panel is the explicit face below)
    shop.boxb(m, (0, YB, 0), (W, HH, D), {'+x': R_SIDE, '-x': R_SIDE, '+y': R_SIDE, '-y': R_SIDE, '+z': R_TOP, '-z': R_BACK}, skip=('-y',), by_size=False)
    m.quad([TR(-W / 2, YB, FZ), TR(W / 2, YB, FZ), TR(W / 2, YB + HH, FZ), TR(-W / 2, YB + HH, FZ)], F_FACE)
    # the hood round the tube: four dark bars proud of the panel (inside faces lit by the tube)
    sx0, sx1, sy0, sy1 = SCREEN
    hd, hw = 0.026, 0.012
    for (cx, cy, w, h) in (((sx0 + sx1) / 2, sy1 + hw / 2, sx1 - sx0 + 2 * hw, hw), ((sx0 + sx1) / 2, sy0 - hw / 2, sx1 - sx0 + 2 * hw, hw),
                           (sx0 - hw / 2, (sy0 + sy1) / 2, hw, sy1 - sy0), (sx1 + hw / 2, (sy0 + sy1) / 2, hw, sy1 - sy0)):
        shop.box3(m, (cx, YB + cy, FZ + hd / 2), (w, h, hd), R_DARK, by_size=False)
    # the knobs (the FREQ knob is SM_ScopeKnob, at SOCKET_Dial)
    for (x, y) in SMALL.values():
        knob(m, x, YB + y, FZ, 0.0085, 8)
    # (the GAIN knob is SM_ScopeGainKnob, at SOCKET_Gain: the minigame's second control)
    for name, (x, y) in MID.items():
        if name != 'GAIN':
            knob(m, x, YB + y, FZ, 0.012, 10)
    # the AC/DC/GND slide's thumb, the INPUT BNC, the power lamp
    shop.box3(m, (SWITCH[0] - 0.014, YB + SWITCH[1], FZ + 0.003), (0.014, 0.008, 0.006), R_SKIRT, by_size=False)
    shop.cyl3(m, (BNC[0], YB + BNC[1], FZ), (BNC[0], YB + BNC[1], FZ + 0.012), 0.0075, 8, R_BNC, cap_r=R_BNC)
    shop.cyl3(m, (LAMP[0], YB + LAMP[1], FZ), (LAMP[0], YB + LAMP[1], FZ + 0.006), 0.0065, 8, R_DARK)
    shop.cyl3(m, (LAMP[0], YB + LAMP[1], FZ + 0.006), (LAMP[0], YB + LAMP[1], FZ + 0.01), 0.0045, 8, R_RED, cap_r=R_RED)
    # the carry handle over the top, and the probe lead from the BNC coiled on the bench
    m.tube([TR(-W / 2 + 0.03, YB + HH, -0.08), TR(-W / 2 + 0.03, YB + HH + 0.04, -0.05), TR(W / 2 - 0.03, YB + HH + 0.04, -0.05), TR(W / 2 - 0.03, YB + HH, -0.08)], 0.01, 5, R_DARK, caps=False)
    lead = [(BNC[0], YB + BNC[1], FZ + 0.012), (BNC[0], YB + 0.02, FZ + 0.03), (0.024, 0.01, FZ + 0.05), (0.008, 0.004, FZ + 0.075),
            (-0.04, 0.004, FZ + 0.1), (-0.09, 0.004, FZ + 0.125), (-0.11, 0.004, FZ + 0.16), (-0.08, 0.004, FZ + 0.19),
            (-0.02, 0.004, FZ + 0.2), (0.05, 0.004, FZ + 0.185), (0.1, 0.004, FZ + 0.15), (0.13, 0.004, FZ + 0.1)]
    m.tube([TR(*p) for p in lead], 0.0035, 4, R_CABLE, caps=False)
    ob = m.to_object('SM_Oscilloscope', mat)
    # the glass: a slight bulge, UVs 0..1 over it (the live canvas, not the atlas)
    g = mesh()
    z = FZ + 0.004

    def fn(u, v):
        bul = 0.006 * (1 - (2 * u - 1) ** 2 * 0.8) * (1 - (2 * v - 1) ** 2 * 0.8)
        return TR(sx0 + (sx1 - sx0) * u, YB + sy0 + (sy1 - sy0) * v, z + bul)
    g.grid(fn, 4, 3, (0, 0, N, N))
    scr = g.to_object('emit_screen', mat)
    scr.parent = ob
    me = scr.data
    if me.polygons[0].normal.y > 0:
        for p in me.polygons:
            p.flip()
    socks = [shop.socket('SOCKET_Light', TR((sx0 + sx1) / 2, YB + (sy0 + sy1) / 2, FZ + 0.08), ob),
             shop.socket('SOCKET_Dial', TR(DIAL[0], YB + DIAL[1], FZ), ob),
             shop.socket('SOCKET_Gain', TR(GAIN[0], YB + GAIN[1], FZ), ob)]
    cols = shop.ucx_game('SM_Oscilloscope', [((0, (HH + YB) / 2, 0), (W, HH + YB, D))])
    return ob, cols, [scr], socks


def scope_knob(mat):
    """The FREQ knob: a silver skirt, a knurled body, a white pointer line at the top (value 0.5)."""
    m = mesh()
    knob(m, 0, 0, 0, 0.024, 14, skirt=1.35, length=0.024)
    ob = m.to_object('SM_ScopeKnob', mat)
    cols = shop.ucx_game('SM_ScopeKnob', [((0, 0, 0.015), (0.066, 0.066, 0.03))])
    return ob, cols, [], []


def scope_gain_knob(mat):
    """The GAIN knob (the minigame's second control): the mid knob's size, a little proud, its pointer at the top (value 0.5)."""
    m = mesh()
    knob(m, 0, 0, 0, 0.0135, 12, skirt=1.35, length=0.017)
    ob = m.to_object('SM_ScopeGainKnob', mat)
    cols = shop.ucx_game('SM_ScopeGainKnob', [((0, 0, 0.011), (0.038, 0.038, 0.022))])
    return ob, cols, [], []


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    img = paint(os.path.join(ROOT, 'art/textures/T_Oscilloscope_D.png'))
    mat = pk.make_material('M_Oscilloscope', img)
    built = [oscilloscope(mat), scope_knob(mat), scope_gain_knob(mat)]
    for ob, cols, emits, socks in built:
        for c in cols:
            c.hide_render = True
    for ob, cols, emits, socks in built:
        pk.bake_ao(ob, occluders=tuple(emits), planes=((0.0, 1),), samples=24, distance=0.05 if ob.name in ('SM_ScopeKnob', 'SM_ScopeGainKnob') else 0.2, strength=0.75, lift=0.3)
        for e in emits:
            pk.white_col(e)
    for ob, cols, emits, socks in built:
        objs = [ob, *emits, *cols, *socks]
        for c in cols:
            c.hide_render = False
        tris = sum(len(p.vertices) - 2 for o in [ob, *emits] for p in o.data.polygons)
        print(f'{ob.name}: {tris} tris, {len(emits)} emit, {len(cols)} UCX, sockets {[s.name for s in socks]}')
        shop.export_glb(os.path.join(ROOT, f'public/assets/models/props/{ob.name}.glb'), objs)
        pk.export_fbx(os.path.join(ROOT, f'art/export/unreal/props/{ob.name}.fbx'), objs, ob.name, empties=bool(socks))
    img.filepath = '//../textures/T_Oscilloscope_D.png'
    os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art/source/SM_Oscilloscope.blend'), relative_remap=True)


if __name__ == '__main__':
    main()
