"""
Light fixtures: the practical lights every scene hangs its real (and fake) light on.

    <blender python> art/props/build_light_fixtures.py

Builds, from code, one prop family on one atlas (T_LightFixtures_D, 128 px; M_LightFixtures
for the body, M_LightFixtures_Emit for the parts that glow):
  SM_PendantBulb             a bare pear bulb in a bakelite holder under a green enamel
                             coolie shade (white enamel inside, chipped), on a braided flex
  SM_FluorescentBatten       a 1.36 m steel batten hung on two rods: ballast hump, end caps,
                             a feed cable looping up into the ceiling, an opal prismatic
                             diffuser with the dead flies of years collected at its ends
  SM_FluorescentBatten_Dead  the same batten with the diffuser gone and the bare tube hanging
                             out of one lampholder (the dead fixture further down a corridor)
  SM_EmergencyLamp           a wall bulkhead: steel backplate, a ribbed red lens, a wire cage
  SM_CandleStub              a 10 cm stub burnt down crooked: a melted crater, two runs of
                             wax, a pooled foot, a black wick (the flame is runtime: it gutters)

Mesh names the game relies on (src/scenes/testRoom.ts `fixture()`; Unreal: the same parts):
  emit_<part>    the part that is the light source (bulb glass, diffuser, lens). Its own
                 mesh object and material slot M_LightFixtures_Emit: the runtime gives it a
                 flat emissive PS1 material that is not vertex-snapped (a thin bright part
                 must never kink) and drives its intensity with the light's flicker; in
                 Unreal it takes an emissive material instance (MI_LightFixtures_Emit_<Colour>).
  SOCKET_Light   where the light and its halo sit (bulb centre, diffuser centre, lens).
  SOCKET_Flame   the candle's wick tip, where the runtime flame and its halo stand.
                 Unreal imports SOCKET_ empties as static mesh sockets (attach the Point/Spot
                 Light and the halo there; see docs/UNREAL_HANDOFF.md "Practical lights").
  UCX_<name>_NN  convex collision boxes where the fixture is solid (not on the pendant: it swings).

Writes (paths from the repository root):
  art/textures/T_LightFixtures_D.png
  public/assets/models/props/SM_<Name>.glb        (web build, texture embedded)
  art/export/unreal/props/SM_<Name>.fbx           (Unreal: mesh, emit part, UCX_, SOCKET_)
  art/source/SM_LightFixtures.blend

Coordinates: metres, Z up, front -Y. Pivots at the mounting point: the ceiling fixtures
(pendant, battens) hang from their pivot at the top centre (place it on the ceiling or the
junction box), the emergency lamp's pivot is the centre of its backplate on the wall (it
faces -Y, out of the wall), the candle stands on its pivot at the base centre.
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
N = 128

# ---------------------------------------------------------------------------
# atlas (pixels, x0 y0 x1 y1, y up)
# ---------------------------------------------------------------------------
R_ENAMEL = (0, 96, 64, 128)       # green enamel, chipped to black iron
R_ENAMEL_IN = (64, 96, 96, 128)   # white enamel inside the shade, yellowed, fly-specked
R_STEEL = (0, 64, 64, 96)         # cream stove-enamelled steel, dust on top, rust at seams
R_DIFFUSER = (64, 64, 128, 96)    # opal prismatic diffuser (emissive map): flies at the ends
R_TUBE = (96, 112, 128, 128)      # bare tube: white glass, blackened ends
R_LENS = (96, 96, 128, 112)       # red lens, ribbed (emissive map)
R_DARK = (0, 48, 32, 64)          # black flex, wire cage, bakelite
R_BRASS = (32, 48, 48, 64)        # lampholder ring
R_WAX = (0, 16, 32, 48)           # tallow-cream wax, sooted near the top
R_BULB = (32, 16, 48, 32)         # bulb glass (emissive map): a brighter filament band
R_GREY = (48, 32, 64, 48)         # galvanised backplate, screws


def paint_atlas(path):
    p = pk.Paint(N, seed=23, base=(0.5, 0.5, 0.5))
    # green enamel shade outside: bottle green, worn to iron at the rim (bottom rows), chips
    p.fill(R_ENAMEL, '#34463a')
    p.mottle(R_ENAMEL, 10, 0.08, steps=4)
    R = p.reg(R_ENAMEL)
    R[0:3] = p.hex('#1a1a18')
    R[3:4] *= 0.7
    for _ in range(9):
        x, y = int(p.rng.random() * 60), int(p.rng.random() * 28) + 2
        w = 1 + int(p.rng.random() * 3)
        R[y:y + 1 + int(p.rng.random() * 2), x:x + w] = p.hex('#141412')
    p.grain(R_ENAMEL, 0.05)
    # inside: white enamel gone nicotine yellow, darker toward the top where the heat sits
    p.fill(R_ENAMEL_IN, '#c4b88e')
    R = p.reg(R_ENAMEL_IN)
    R *= np.linspace(1.0, 0.55, R.shape[0])[:, None, None]
    for _ in range(14):
        x, y = int(p.rng.random() * 30), int(p.rng.random() * 30)
        R[y, x] *= 0.35
    p.grain(R_ENAMEL_IN, 0.04)
    # steel batten: cream paint, a dust line along the top, rust weeping at the seams
    p.fill(R_STEEL, '#a8a088')
    p.mottle(R_STEEL, 12, 0.07, steps=4)
    R = p.reg(R_STEEL)
    R[28:32] *= np.array([0.78, 0.74, 0.66], np.float32)
    R[0:2] *= 0.6
    p.runs(R_STEEL, 4, 60, 27, 5, (4, 12), '#6a4428', 0.5)
    p.stain(R_STEEL, 50, 12, 7, 4, '#7a5a3a', 0.35, 0.8, 0.4)
    p.grain(R_STEEL, 0.04)
    # diffuser (emissive map: white = full light): prismatic ribs, the flies and dust of
    # years lying in the trough at both ends, a yellowed patch where the tube ran hot
    p.fill(R_DIFFUSER, '#f2f4ee')
    p.stripes(R_DIFFUSER, 4, 1, '#dadcd6', 0.5, axis=1)
    R = p.reg(R_DIFFUSER)
    xs = np.arange(R.shape[1])
    ends = np.clip(1 - np.minimum(xs, R.shape[1] - 1 - xs) / 12.0, 0, 1)
    R *= (1 - 0.45 * ends ** 2)[None, :, None]
    for _ in range(26):
        e = 0 if p.rng.random() < 0.5 else 1
        x = int(p.rng.random() * 9) if e == 0 else R.shape[1] - 1 - int(p.rng.random() * 9)
        y = 4 + int(p.rng.random() * 24)
        R[y:y + 1 + int(p.rng.random() * 2), x:x + 1] = p.hex('#2a2620')
    p.stain(R_DIFFUSER, 40, 16, 10, 6, '#d8c890', 0.35, 0.92, 0.4)
    # bare tube: white glass, ends blackened by a failing cathode
    p.fill(R_TUBE, '#d6d8d2')
    R = p.reg(R_TUBE)
    R[:, 0:4] = p.hex('#383632')
    R[:, 28:32] = p.hex('#4a4842')
    R[:, 4:6] *= 0.7
    R[:, 26:28] *= 0.75
    # red lens: ribbed, the mould line, brighter toward the middle
    p.fill(R_LENS, '#f0d0c8')
    p.stripes(R_LENS, 3, 1, '#a89088', 0.7, axis=0)
    R = p.reg(R_LENS)
    yy = np.abs(np.arange(R.shape[0]) - R.shape[0] / 2) / (R.shape[0] / 2)
    R *= (1 - 0.35 * yy ** 2)[:, None, None]
    # black flex, cage, bakelite: near black with a dull sheen line
    p.fill(R_DARK, '#1c1b19')
    p.stripes(R_DARK, 8, 1, '#3a3834', 0.6, axis=1)
    p.grain(R_DARK, 0.08)
    p.fill(R_BRASS, '#7a6638')
    p.mottle(R_BRASS, 4, 0.2, steps=3)
    # wax: tallow cream, soot near the crater, a darker drip seam
    p.fill(R_WAX, '#d8ccac')
    R = p.reg(R_WAX)
    R *= np.linspace(0.95, 0.7, R.shape[0])[:, None, None]
    R[26:32] *= np.array([0.55, 0.5, 0.45], np.float32)
    p.mottle(R_WAX, 6, 0.06, steps=3)
    # bulb glass: a soft field, the filament band hot across the middle
    # bulb glass: an even hot field, a little cooler toward the neck (top rows), no marks
    # (dark specks on a small bright blob read as a face)
    p.fill(R_BULB, '#fff4e2')
    R = p.reg(R_BULB)
    R[12:16] *= 0.82
    p.fill(R_GREY, '#6e7068')
    p.mottle(R_GREY, 4, 0.12, steps=3)
    p.stain(R_GREY, 8, 8, 4, 3, '#5a4630', 0.4, 0.8, 0.4)
    p.posterize(32)
    return p.save(path, 'T_LightFixtures_D')


def socket(name, at, parent, coll):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = 'PLAIN_AXES'
    e.empty_display_size = 0.05
    coll.objects.link(e)
    e.parent = parent
    e.location = Vector(at)
    return e


def lathe(m, profile, sides, r, phase=0.0, cap_bottom=False, cap_top=False, inside=False):
    """A surface of revolution about Z from (radius, z) pairs (top to bottom); inside flips it."""
    rings = []
    for rad, z in profile:
        rings.append([Vector((math.cos(2 * math.pi * k / sides + phase) * rad, math.sin(2 * math.pi * k / sides + phase) * rad, z)) for k in range(sides)])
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


# ---------------------------------------------------------------------------
# fixtures
# ---------------------------------------------------------------------------

DROP = 0.29  # pivot (cord grip under the junction box) to the bulb's centre


def pendant(mat, emat, coll):
    m = pk.PMesh(atlas=N, density=200)
    # cord grip, braided flex, bakelite holder with a brass ring
    m.cyl((0, 0, 0), (0, 0, -0.03), 0.014, 6, R_DARK)
    m.box((0, 0, -0.03 - (DROP - 0.11) / 2), (0.009, 0.009, DROP - 0.11), R_DARK, by_size=False)
    m.cyl((0, 0, -(DROP - 0.11) - 0.03), (0, 0, -DROP + 0.04), 0.019, 8, R_DARK)
    m.cyl((0, 0, -DROP + 0.04), (0, 0, -DROP + 0.03), 0.021, 8, R_BRASS)
    # coolie shade: green enamel outside, white enamel inside (two shells, a rolled rim)
    top, bot = -DROP + 0.075, -DROP - 0.03
    out = [(0.03, top), (0.075, top - 0.02), (0.15, top - 0.065), (0.2, bot)]
    lathe(m, out, 12, R_ENAMEL, cap_top=True)
    inn = [(0.026, top - 0.004), (0.071, top - 0.023), (0.146, top - 0.067), (0.195, bot + 0.002)]
    lathe(m, inn, 12, R_ENAMEL_IN, inside=True)
    rim = [(0.2, bot), (0.203, bot - 0.004), (0.195, bot + 0.002)]
    lathe(m, rim, 12, R_ENAMEL)
    ob = m.to_object('SM_PendantBulb', mat, coll)
    # the bulb: a pear of glass (the emissive part)
    e = pk.PMesh(atlas=N, density=200)
    c = -DROP
    prof = [(0.016, c + 0.035), (0.022, c + 0.02), (0.04, c + 0.004), (0.052, c - 0.018), (0.05, c - 0.04), (0.034, c - 0.058), (0.012, c - 0.066)]
    lathe(e, prof, 8, R_BULB, cap_bottom=True)
    eb = e.to_object('emit_bulb', emat, coll)
    eb.parent = ob
    socket('SOCKET_Light', (0, 0, c - 0.02), ob, coll)
    return ob, [eb], []


BL = 1.36  # batten length
HANG = 0.07  # rods from the ceiling to the housing's top


def batten_body(m, dead=False):
    """Housing along Y (the long axis), hung HANG under the pivot: a channel, end caps, ballast hump, rods, a feed cable."""
    z0 = -HANG
    m.box((0, 0, z0 - 0.03), (0.11, BL, 0.06), {'+z': R_STEEL, '-z': R_STEEL, '+x': R_STEEL, '-x': R_STEEL, '+y': R_GREY, '-y': R_GREY})
    m.box((0, 0.12, z0 + 0.012), (0.07, 0.42, 0.024), R_STEEL, seed=3)  # ballast hump
    for y in (-0.5, 0.5):
        m.box((0, y, z0 / 2), (0.01, 0.01, HANG), R_DARK, by_size=False)
        m.box((0, y, -0.004), (0.05, 0.05, 0.008), R_GREY, by_size=False)  # ceiling plate
    # end caps: steel, the full width of the channel, down past the diffuser's lip, so the
    # diffuser sits between them (and the dead batten's lampholders show inside them)
    for s in (-1, 1):
        m.box((0, s * (BL / 2 - 0.025), z0 - 0.08), (0.112, 0.05, 0.04), R_STEEL, seed=5 + s)
    # the feed cable: out of one end and up into the ceiling, slack
    path = [(0, -BL / 2 - 0.005, z0 - 0.02), (0, -BL / 2 - 0.06, z0 - 0.035), (0, -BL / 2 - 0.12, z0 + 0.0), (0, -BL / 2 - 0.15, -0.0)]
    m.tube(path, 0.006, 4, R_DARK, caps=False)
    if dead:
        # a corner of the channel kicked in
        m.quad([(0.055, BL / 2 - 0.12, z0 - 0.06), (0.055, BL / 2, z0 - 0.06), (0.03, BL / 2, z0 - 0.075), (0.03, BL / 2 - 0.1, z0 - 0.07)], R_STEEL)


def batten(mat, emat, coll):
    m = pk.PMesh(atlas=N, density=100)
    batten_body(m)
    ob = m.to_object('SM_FluorescentBatten', mat, coll)
    # opal prismatic diffuser: a trapezoid trough under the channel, closed ends (emissive)
    e = pk.PMesh(atlas=N, density=100)
    z0 = -HANG - 0.06
    L = BL - 0.1
    wt, wb, d = 0.1, 0.07, 0.045
    y0, y1 = -L / 2, L / 2
    P = lambda x, y, z: Vector((x, y, z))  # noqa: E731
    # sides and bottom, the texture's u along the length
    secs = [(-wt / 2, z0), (-wb / 2, z0 - d), (wb / 2, z0 - d), (wt / 2, z0)]
    for a, b in zip(secs[:-1], secs[1:]):
        e.quad([P(a[0], y0, a[1]), P(b[0], y0, b[1]), P(b[0], y1, b[1]), P(a[0], y1, a[1])], R_DIFFUSER, [(0, 0), (0, 1), (1, 1), (1, 0)])
    for y, flip in ((y0, False), (y1, True)):
        pts = [P(x, y, z) for x, z in secs]
        e.quad(pts[::-1] if flip else pts, R_DIFFUSER, [(0, 0.2), (0.04, 0), (0.08, 0), (0.12, 0.2)][::-1] if flip else [(0, 0.2), (0.04, 0), (0.08, 0), (0.12, 0.2)])
    ed = e.to_object('emit_diffuser', emat, coll)
    ed.parent = ob
    socket('SOCKET_Light', (0, 0, z0 - d / 2), ob, coll)
    cols = pk.ucx('SM_FluorescentBatten', [((0, 0, -HANG - 0.05), (0.11, BL, 0.1))], coll)
    return ob, [ed], cols


def batten_dead(mat, coll):
    m = pk.PMesh(atlas=N, density=100)
    batten_body(m, dead=True)
    # the bare tube: held by its far lampholder, the near end dropped out and hanging
    z0 = -HANG - 0.075
    a = Vector((0, BL / 2 - 0.04, z0))
    ang = math.radians(38)
    b = a + Vector((0.03, -math.cos(ang) * 1.16, -math.sin(ang) * 1.16))
    m.cyl(a, b, 0.013, 8, R_TUBE, caps=True, cap_r=R_DARK)
    for pnt, k in ((a, 0.0), (b, 1.0)):  # pins
        m.box(pnt + (b - a).normalized() * (0.01 if k == 0 else -0.01), (0.012, 0.012, 0.012), R_BRASS, by_size=False)
    ob = m.to_object('SM_FluorescentBatten_Dead', mat, coll)
    cols = pk.ucx('SM_FluorescentBatten_Dead', [((0, 0, -HANG - 0.05), (0.11, BL, 0.1))], coll)
    return ob, [], cols


def emergency(mat, emat, coll):
    m = pk.PMesh(atlas=N, density=200)
    # galvanised backplate on the wall (pivot at its centre, the wall is the XZ plane at y=0)
    m.box((0, -0.01, 0), (0.24, 0.02, 0.14), R_GREY, by_size=False)
    for x in (-0.1, 0.1):
        for z in (-0.05, 0.05):
            m.box((x, -0.021, z), (0.012, 0.004, 0.012), R_DARK, by_size=False)  # screw heads
    # body: a steel box, rust weeping from the bottom seam
    m.box((0, -0.045, 0.0), (0.19, 0.05, 0.1), R_STEEL, seed=9)
    # wire cage over the lens: four bent bars and a frame
    cy = -0.07
    for x in (-0.06, -0.02, 0.02, 0.06):
        m.tube([(x, cy, 0.048), (x, cy - 0.05, 0.04), (x, cy - 0.06, 0.0), (x, cy - 0.05, -0.04), (x, cy, -0.048)], 0.0035, 4, R_DARK, caps=False)
    m.tube([(-0.075, cy, 0.05), (0.075, cy, 0.05)], 0.004, 4, R_DARK, caps=False)
    m.tube([(-0.075, cy, -0.05), (0.075, cy, -0.05)], 0.004, 4, R_DARK, caps=False)
    m.tube([(-0.075, cy - 0.058, 0.0), (0.075, cy - 0.058, 0.0)], 0.0035, 4, R_DARK, caps=False)
    # a conduit stub down into the wall
    m.cyl((0.08, -0.03, -0.05), (0.08, -0.03, -0.12), 0.01, 6, R_GREY)
    ob = m.to_object('SM_EmergencyLamp', mat, coll)
    # the red lens: a half-barrel along X, ribbed (emissive)
    e = pk.PMesh(atlas=N, density=200)
    segs = 6
    rx = 0.075
    for k in range(segs):
        a0 = math.pi * k / segs
        a1 = math.pi * (k + 1) / segs
        q = lambda x, a: Vector((x, cy - math.sin(a) * 0.045, math.cos(a) * 0.042))  # noqa: E731
        e.quad([q(-rx, a0), q(-rx, a1), q(rx, a1), q(rx, a0)][::-1], R_LENS, [(0, k / segs), (0, (k + 1) / segs), (1, (k + 1) / segs), (1, k / segs)][::-1])
    for x, flip in ((-rx, False), (rx, True)):
        pts = [Vector((x, cy - math.sin(math.pi * k / segs) * 0.045, math.cos(math.pi * k / segs) * 0.042)) for k in range(segs + 1)]
        ids = [e.vert(p) for p in (pts if flip else pts[::-1])]
        e.f.append((ids, [e._uv(R_LENS, 0.5, 0.5)] * len(ids)))
    el = e.to_object('emit_lens', emat, coll)
    el.parent = ob
    socket('SOCKET_Light', (0, cy - 0.03, 0), ob, coll)
    cols = pk.ucx('SM_EmergencyLamp', [((0, -0.06, 0), (0.24, 0.12, 0.14))], coll)
    return ob, [el], cols


CANDLE_H = 0.1


def candle(mat, coll):
    m = pk.PMesh(atlas=N, density=400)
    r = 0.022
    h = CANDLE_H
    # burnt down crooked: the rim higher on one side, a crater round the wick
    sides = 8
    lo = [Vector((math.cos(2 * math.pi * k / sides) * r, math.sin(2 * math.pi * k / sides) * r, 0.006)) for k in range(sides)]
    hi = [Vector((math.cos(2 * math.pi * k / sides) * r * 0.97, math.sin(2 * math.pi * k / sides) * r * 0.97, h - 0.012 + 0.012 * math.cos(2 * math.pi * k / sides - 0.6) + 0.003 * pk.dhash(k, 3))) for k in range(sides)]
    for k in range(sides):
        k1 = (k + 1) % sides
        m.quad([lo[k], lo[k1], hi[k1], hi[k]], R_WAX, [(k / sides, 0), ((k + 1) / sides, 0), ((k + 1) / sides, 1), (k / sides, 1)])
    crater = Vector((0.002, 0.0, h - 0.016))
    for k in range(sides):
        k1 = (k + 1) % sides
        m.quad([hi[k], hi[k1], crater], R_WAX, [(k / sides, 0.85), ((k + 1) / sides, 0.85), (0.5, 0.95)])
    # pooled foot of wax
    foot = [(0.034, 0.0), (0.03, 0.006), (0.022, 0.008)]
    lathe(m, [(f[0], f[1]) for f in foot[::-1]], 8, R_WAX, phase=0.2)
    # two runs of wax down the side, one pooled at the foot
    for ang, ln in ((0.5, 0.06), (2.4, 0.035)):
        d = Vector((math.cos(ang), math.sin(ang), 0))
        t = Vector((-math.sin(ang), math.cos(ang), 0))
        top = d * (r + 0.001) + Vector((0, 0, h - 0.008))
        bot = d * (r + 0.004) + Vector((0, 0, h - 0.008 - ln))
        w = 0.0045
        m.quad([bot - t * w, bot + t * w, top + t * w * 0.7, top - t * w * 0.7], R_WAX, [(0.2, 0.3), (0.4, 0.3), (0.4, 0.8), (0.2, 0.8)])
    # wick
    m.box((crater.x, crater.y, crater.z + 0.007), (0.003, 0.003, 0.014), R_DARK, by_size=False)
    ob = m.to_object('SM_CandleStub', mat, coll)
    socket('SOCKET_Flame', (crater.x, crater.y, crater.z + 0.014), ob, coll)
    cols = pk.ucx('SM_CandleStub', [((0, 0, h / 2), (0.05, 0.05, h))], coll)
    return ob, [], cols


# ---------------------------------------------------------------------------

def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    tex_path = os.path.join(ROOT, 'art/textures/T_LightFixtures_D.png')
    img = paint_atlas(tex_path)
    mat = pk.make_material('M_LightFixtures', img)
    emat = pk.make_material('M_LightFixtures_Emit', img)
    bsdf = emat.node_tree.nodes.get('Principled BSDF')
    tex = [n for n in emat.node_tree.nodes if n.type == 'TEX_IMAGE'][0]
    emat.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Emission Color'])
    bsdf.inputs['Emission Strength'].default_value = 1.0
    coll = bpy.context.scene.collection
    built = [pendant(mat, emat, coll), batten(mat, emat, coll), batten_dead(mat, coll), emergency(mat, emat, coll), candle(mat, coll)]
    for ob, emits, cols in built:
        for c in cols:
            c.hide_render = True
        pk.bake_ao(ob, occluders=tuple(emits), planes=() if ob.name != 'SM_CandleStub' else ((0.0, 1),), samples=32, distance=0.06, strength=0.7, lift=0.35)
        for e in emits:
            pk.white_col(e)
    all_socks = [c for ob, _, _ in built for c in ob.children if c.type == 'EMPTY']
    base = {s: s.name.split('.')[0] for s in all_socks}
    for ob, emits, cols in built:
        socks = [c for c in ob.children if c.type == 'EMPTY']
        # Blender names are unique per file: every fixture's socket is exported under its
        # plain name (SOCKET_Light), the others parked meanwhile
        for i, s in enumerate(all_socks):
            s.name = f'parked_{i}'
        for s in socks:
            s.name = base[s]
        objs = [ob, *emits, *cols, *socks]
        for c in cols:
            c.hide_render = False
        tris = sum(len(p.vertices) - 2 for o in [ob, *emits] for p in o.data.polygons)
        print(f'{ob.name}: {tris} tris, {len(emits)} emit, {len(cols)} UCX, sockets {[s.name for s in socks]}')
        export_glb(os.path.join(ROOT, f'public/assets/models/props/{ob.name}.glb'), objs)
        export_fbx(os.path.join(ROOT, f'art/export/unreal/props/{ob.name}.fbx'), objs)
    for s in all_socks:
        s.name = f'{base[s]}_{s.parent.name}'  # the .blend keeps one per fixture, named after it
    img.filepath = '//../textures/T_LightFixtures_D.png'
    os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art/source/SM_LightFixtures.blend'), relative_remap=True)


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
    """Unreal preset (see art/README.md): metres with UnitScaleFactor 100 declared, Z up / -Y forward; SOCKET_ empties ride along."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for o in bpy.context.view_layer.objects:
        o.select_set(o in objs)
    bpy.ops.export_scene.fbx(
        filepath=path, use_selection=True, object_types={'MESH', 'EMPTY'}, global_scale=1.0, apply_unit_scale=True,
        apply_scale_options='FBX_SCALE_ALL', axis_forward='-Y', axis_up='Z', use_space_transform=True,
        bake_space_transform=False, mesh_smooth_type='FACE', colors_type='SRGB', use_tspace=False,
        use_triangles=False, use_custom_props=False, bake_anim=False, path_mode='STRIP', embed_textures=False,
    )


if __name__ == '__main__':
    main()
