"""
The apartment's night props (1.5 The Two A.M. Call, 1.6 The Last Call; asset ids in
src/data/assets.json), the pieces the night routine moves:

    <blender python> art/props/build_night_props.py

SM_Apt_Phone (model.apt.phone): Leah's phone lying face up on the coffee table, on speaker
while Peter walks home. The same late-90s candybar she reads Peter's text on in 1.2 (the
first-person rig's `phone`, art/build_fp_arms.py): a slate-blue moulded body 46 x 112 x 19 mm,
rounded at the ends, a grey face plate with the earpiece slot, the maker's bar, the LCD's
window, the two soft keys and the rocker, a 3 x 4 keypad of worn rubber keys (the 5's
nub, the most-used keys polished pale), a stubby aerial at the top right, a scuffed back.
Mesh names: `SM_Apt_Phone`, `emit_screen` (the LCD glass: a flat quad, UV 0..1 across it,
at SCREEN; src/scenes/apartmentNight/tablePhone.ts draws the call on it: caller, timer,
the backlight), `SOCKET_Speaker` (the loudspeaker's grille on the back, where the call is
heard from), `UCX_SM_Apt_Phone_00`. Pivot at the base centre, the earpiece end toward +Y
(its top), face up (+Z), metres.

SM_Apt_TeaMug (model.apt.tea_mug): her mug, the chipped white stoneware one with the old
tea line inside (the kitchenette's rack holds the other mug, never used), on the worktop by
the kettle: a tea bag's string hangs over the rim, its paper tag against the side. Mesh
names: `SM_Apt_TeaMug`, `emit_tea` (the tea's surface inside, hidden until she pours:
the runtime gives it its material), `SOCKET_Steam` (just over the tea),
`UCX_SM_Apt_TeaMug_00`. Pivot at the base centre, the handle toward +X, metres.

One 128 px atlas, T_AptNightProps_D (AO in vertex colour). Exports:
public/assets/models/props/SM_Apt_Phone.glb + SM_Apt_TeaMug.glb,
art/export/unreal/props/SM_Apt_Phone.fbx + SM_Apt_TeaMug.fbx (read back by
charkit.assert_fbx_unreal_prop), art/source/SM_AptNightProps.blend.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'lib'))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402
import propkit as pk  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
N = 128

# --- the phone (metres; x across, +y its top, z up; pivot base centre)
PW, PL, PH = 0.046, 0.112, 0.019
END_R = 0.012                   # the rounded ends' radius (plan)
FACE_Z = PH                     # the face plate's top
SCREEN = (-0.0165, 0.0165, 0.006, 0.036)   # the LCD's window on the face (x0 x1 y0 y1)
KEYS_Y0, KEYS_Y1 = -0.050, -0.012          # the keypad's rows (bottom, top)

# --- the mug (metres; x across, handle +x, z up; pivot base centre)
MR, MH = 0.041, 0.095
TEA_Z = MH - 0.017

# --- atlas (128 px, rows bottom-up)
R_BODY = (0, 64, 64, 128)       # the moulded body round its sides and back
R_FACE = (64, 64, 128, 128)     # the face plate, mapped flat over the face
R_KEY = (0, 48, 16, 64)         # a rubber key's top
R_KEY_WORN = (16, 48, 32, 64)   # a worn one (the most used)
R_LCD = (32, 48, 48, 64)        # the LCD's dead glass (a scene draws on it)
R_AERIAL = (48, 48, 64, 64)
R_MUG = (64, 0, 128, 64)        # the mug's glaze round its side (u round, v up: the inside's tea line near the top)
R_MUG_IN = (0, 0, 32, 32)       # inside the mug, its bottom
R_TEA = (32, 0, 48, 16)         # the tea's surface (the runtime's material reads it as a tint)
R_TAG = (48, 0, 64, 16)         # the tea bag's paper tag
R_STRING = (32, 16, 48, 32)


def socket(name, at, parent, coll):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = 'PLAIN_AXES'
    e.empty_display_size = 0.02
    coll.objects.link(e)
    e.parent = parent
    e.location = Vector(at)
    return e


def oriented(m, pts, r, uvs, outward):
    """A polygon wound to face `outward`."""
    pts = [Vector(p) for p in pts]
    n = (pts[1] - pts[0]).cross(pts[2] - pts[0])
    if n.dot(Vector(outward)) < 0:
        pts, uvs = pts[::-1], uvs[::-1]
    m.quad(pts, r, uvs)


# ---------------------------------------------------------------------------
# paint
# ---------------------------------------------------------------------------

def paint(path):
    P = pk.Paint(N, seed=11)
    P.fill((0, 0, N, N), '#202022')
    # the phone's body: slate-blue moulded plastic, a pebble grain, its edges worn pale and shiny
    P.fill(R_BODY, '#3a4450')
    P.mottle(R_BODY, 10, 0.06)
    P.grain(R_BODY, 0.05)
    B = P.reg(R_BODY)
    B[:, 0:2] *= 1.3
    B[:, 30:32] *= 1.25
    B[:, 62:64] *= 1.3
    for _ in range(40):  # scuffs from pockets and tables
        x, y = int(P.rng.integers(0, 64)), int(P.rng.integers(0, 64))
        B[y:y + 1, x:x + int(P.rng.integers(1, 4))] *= P.rng.uniform(1.15, 1.5)
    # the back's loudspeaker grille (a dot grid) and the battery cover's seam
    for y in range(40, 52, 2):
        for x in range(26, 38, 2):
            B[y, x] *= 0.35
    B[20:21, 6:58] *= 0.6
    # the face plate: mid grey, the earpiece slot, the maker's bar, the soft keys and rocker
    P.fill(R_FACE, '#5c6064')
    P.mottle(R_FACE, 12, 0.05)
    P.grain(R_FACE, 0.04)
    F = P.reg(R_FACE)

    def fpx(x, y):
        return int(round((x + PW / 2) / PW * 63)), int(round((y + PL / 2) / PL * 63))
    a, b = fpx(-0.008, 0.046)
    c, d = fpx(0.008, 0.048)
    F[b:d + 1, a:c] = P.hex('#141516')                     # earpiece slot
    a, b = fpx(SCREEN[0] - 0.002, SCREEN[2] - 0.002)
    c, d = fpx(SCREEN[1] + 0.002, SCREEN[3] + 0.002)
    F[b:d, a:c] = P.hex('#1c1e1e')                         # the window's black surround
    F[d:d + 1, a:c] *= 1.8                                 # its lip catching light
    a, b = fpx(-0.006, 0.0395)
    F[b:b + 1, a:a + 8] = P.hex('#a8aeb2')                 # the maker's bar
    for x0 in (-0.015, 0.009):                             # soft keys
        a, b = fpx(x0, -0.006)
        F[b:b + 3, a:a + 5] = P.hex('#8e9498')
    a, b = fpx(-0.005, -0.009)
    F[b:b + 4, a:a + 7] = P.hex('#26282a')                 # the rocker's well
    for _ in range(10):
        P.stain(R_FACE, P.rng.uniform(0, 64), P.rng.uniform(0, 64), P.rng.uniform(2, 5), P.rng.uniform(1, 3), '#3a3c3e', k=0.25, rim=0.9)
    # keys: pale grey rubber, a dark digit's dot; worn ones polished pale with the print gone
    P.fill(R_KEY, '#9a9ea0')
    P.reg(R_KEY)[6:10, 6:10] = P.hex('#2a2c2e')
    P.reg(R_KEY)[0:2, :] *= 0.6
    P.fill(R_KEY_WORN, '#c2c4c0')
    P.reg(R_KEY_WORN)[7:9, 7:9] = P.hex('#7a7c7c')
    P.reg(R_KEY_WORN)[0:2, :] *= 0.7
    # the LCD's dead glass: dark olive (a scene draws the backlit picture)
    P.fill(R_LCD, '#2e3426')
    P.fill(R_AERIAL, '#2a2e34')
    P.grain(R_AERIAL, 0.08)
    # the mug: chipped white glaze, crazed, a tea line inside the rim, a chip with the brown clay showing
    P.fill(R_MUG, '#c4beae')
    P.mottle(R_MUG, 10, 0.05)
    P.grain(R_MUG, 0.03)
    M = P.reg(R_MUG)
    M[58:61, :] = P.hex('#8a6440')                         # the old tea line (the top band wraps inside the rim)
    M[61:64, :] *= 1.06
    for _ in range(14):                                    # crazing
        x0, y0 = P.rng.uniform(0, 64), P.rng.uniform(4, 56)
        P.line(R_MUG, (x0, y0), (x0 + P.rng.uniform(-5, 5), y0 + P.rng.uniform(-4, 4)), 0.86)
    M[60:64, 18:22] = P.hex('#7a5a44')                     # the chip at the rim
    M[0:3, :] *= 0.75                                      # the unglazed foot
    P.stain(R_MUG, 44, 52, 3, 5, '#9a7a56', k=0.35, rim=0.85)   # a dribble down the side
    P.fill(R_MUG_IN, '#5a4232')
    P.mottle(R_MUG_IN, 6, 0.1)
    # the tea: dark amber with a lighter swirl (the runtime tints it), the tag, the string
    P.fill(R_TEA, '#6a4426')
    T = P.reg(R_TEA)
    yy, xx = np.mgrid[0:16, 0:16].astype(np.float32)
    ring = np.abs(np.hypot(xx - 7.5, yy - 7.5) - 4.5) < 0.8
    T[ring] *= 1.25
    P.fill(R_TAG, '#d6ccb0')
    Tg = P.reg(R_TAG)
    Tg[5:11, 3:13] = P.hex('#b23a2a')                      # the brand's red band
    Tg[7:9, 5:11] = P.hex('#e0d6ba')
    P.fill(R_STRING, '#cfc8b4')
    P.posterize(48)
    return P.save(path, 'T_AptNightProps_D')


# ---------------------------------------------------------------------------
# geometry
# ---------------------------------------------------------------------------

def plan_outline(w, l, r, n_end=4):
    """The phone's plan (x, y): a rectangle with its ends rounded, counter-clockwise from the bottom left."""
    pts = []
    hw = w / 2

    def arc(cx, cy, a0, a1):
        return [(cx + r * math.cos(a0 + (a1 - a0) * k / n_end), cy + r * math.sin(a0 + (a1 - a0) * k / n_end)) for k in range(n_end + 1)]
    pts += arc(-hw + r, -l / 2 + r, math.pi, 1.5 * math.pi)
    pts += arc(hw - r, -l / 2 + r, 1.5 * math.pi, 2 * math.pi)
    pts += arc(hw - r, l / 2 - r, 0.0, 0.5 * math.pi)
    pts += arc(-hw + r, l / 2 - r, 0.5 * math.pi, math.pi)
    return pts


def phone(mat, coll):
    m = pk.PMesh(atlas=N, density=900)
    outline = plan_outline(PW, PL, END_R)
    n = len(outline)
    # side walls (a slight taper toward the face), the back plate, the face plate
    z0, z1 = 0.0, FACE_Z
    inset = 0.0012
    lo = [Vector((x, y, z0 + 0.003)) for x, y in outline]
    lo2 = [Vector((x * (1 - inset * 6), y * (1 - inset * 2.5), z0)) for x, y in outline]
    hi = [Vector((x * (1 - inset * 4), y * (1 - inset * 1.5), z1)) for x, y in outline]
    perim = [0.0]
    for i in range(n):
        a, b = outline[i], outline[(i + 1) % n]
        perim.append(perim[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    U = [p / perim[-1] for p in perim]
    for i in range(n):
        j = (i + 1) % n
        mid = (lo[i] + lo[j]) / 2
        oriented(m, [lo[i], lo[j], hi[j], hi[i]], R_BODY, [(U[i], 0.35), (U[i + 1], 0.35), (U[i + 1], 1.0), (U[i], 1.0)], (mid.x, mid.y, 0))
        oriented(m, [lo2[i], lo2[j], lo[j], lo[i]], R_BODY, [(U[i], 0.0), (U[i + 1], 0.0), (U[i + 1], 0.35), (U[i], 0.35)], (mid.x, mid.y, -0.5))
    oriented(m, lo2, R_BODY, [(0.5 + x / PW, 0.5 + y / PL) for x, y in outline], (0, 0, -1))
    oriented(m, hi, R_FACE, [(0.5 + p.x / PW, 0.5 + p.y / PL) for p in hi], (0, 0, 1))
    # the keypad: 3 x 4 keys proud of the face, the most-used worn pale
    worn = {(1, 1), (0, 3), (2, 3), (1, 0)}
    kw, kh = 0.0105, 0.0068
    for row in range(4):
        for col in range(3):
            x = (col - 1) * 0.0132
            y = KEYS_Y1 - 0.0045 - row * 0.0098
            m.box((x, y, FACE_Z + 0.0011), (kw, kh, 0.0022), R_KEY_WORN if (col, row) in worn else R_KEY, by_size=False, skip=('-z',))
    # the rocker
    m.box((0, -0.0075, FACE_Z + 0.0012), (0.012, 0.0055, 0.0024), R_KEY, by_size=False, skip=('-z',))
    # the stubby aerial at the top right
    m.cyl((PW / 2 - 0.009, PL / 2 - 0.004, PH * 0.45), (PW / 2 - 0.009, PL / 2 + 0.014, PH * 0.5), 0.0042, 6, R_AERIAL, r1=0.0034)
    ob = m.to_object('SM_Apt_Phone', mat, coll)
    # the LCD glass, a hair over the face
    g = pk.PMesh(atlas=N, density=900)
    x0, x1, y0, y1 = SCREEN
    zg = FACE_Z + 0.0003
    g.quad([Vector((x0, y0, zg)), Vector((x1, y0, zg)), Vector((x1, y1, zg)), Vector((x0, y1, zg))], R_LCD)
    glass = g.to_object('emit_screen', mat, coll)
    glass.parent = ob
    socks = [socket('SOCKET_Speaker', (0.0, 0.016, 0.0), ob, coll)]
    cols = pk.ucx('SM_Apt_Phone', [((0, 0, PH / 2), (PW, PL, PH))], coll)
    return ob, [glass], cols, socks


def tea_mug(mat, coll):
    m = pk.PMesh(atlas=N, density=600)
    sides = 12
    wall = 0.004
    # outer wall, rim, inner wall, the inside's bottom, the foot
    m.cyl((0, 0, 0.004), (0, 0, MH), MR, sides, R_MUG, caps=False)
    m.cyl((0, 0, 0.0), (0, 0, 0.004), MR - 0.003, sides, R_MUG, caps=False, r1=MR)
    ring_o = [Vector((MR * math.cos(2 * math.pi * k / sides), MR * math.sin(2 * math.pi * k / sides), MH)) for k in range(sides)]
    ring_i = [Vector(((MR - wall) * math.cos(2 * math.pi * k / sides), (MR - wall) * math.sin(2 * math.pi * k / sides), MH)) for k in range(sides)]
    for k in range(sides):
        j = (k + 1) % sides
        oriented(m, [ring_o[k], ring_o[j], ring_i[j], ring_i[k]], R_MUG, [(k / sides, 0.97), ((k + 1) / sides, 0.97), ((k + 1) / sides, 1.0), (k / sides, 1.0)], (0, 0, 1))
    inner_bot = 0.012
    for k in range(sides):
        j = (k + 1) % sides
        a0 = 2 * math.pi * k / sides
        a1 = 2 * math.pi * j / sides
        rr = MR - wall
        q = [Vector((rr * math.cos(a0), rr * math.sin(a0), MH)), Vector((rr * math.cos(a1), rr * math.sin(a1), MH)),
             Vector((rr * math.cos(a1), rr * math.sin(a1), inner_bot)), Vector((rr * math.cos(a0), rr * math.sin(a0), inner_bot))]
        mid = (q[0] + q[1]) / 2
        oriented(m, q, R_MUG, [(k / sides, 0.9), ((k + 1) / sides, 0.9), ((k + 1) / sides, 0.55), (k / sides, 0.55)], (-mid.x, -mid.y, 0))
    bot = [Vector(((MR - wall) * math.cos(2 * math.pi * k / sides), (MR - wall) * math.sin(2 * math.pi * k / sides), inner_bot)) for k in range(sides)]
    oriented(m, bot, R_MUG_IN, [(0.5 + 0.5 * math.cos(2 * math.pi * k / sides), 0.5 + 0.5 * math.sin(2 * math.pi * k / sides)) for k in range(sides)], (0, 0, 1))
    foot = [Vector(((MR - 0.003) * math.cos(2 * math.pi * k / sides), (MR - 0.003) * math.sin(2 * math.pi * k / sides), 0.0)) for k in range(sides)]
    oriented(m, foot, R_MUG, [(0.5 + 0.5 * math.cos(2 * math.pi * k / sides), 0.02) for k in range(sides)], (0, 0, -1))
    # the handle: a flattened loop on the +x side
    hp = [Vector((MR - 0.002, 0, MH * 0.78)), Vector((MR + 0.022, 0, MH * 0.74)), Vector((MR + 0.03, 0, MH * 0.5)), Vector((MR + 0.022, 0, MH * 0.26)),
          Vector((MR - 0.002, 0, MH * 0.22))]
    m.tube(hp, 0.0065, 5, R_MUG, caps=False)
    # the tea bag's string over the rim (toward -y, the side she sees) and its tag against the side
    s0 = Vector((0.006, -(MR - wall - 0.004), TEA_Z - 0.01))
    s1 = Vector((0.008, -MR - 0.001, MH + 0.002))
    s2 = Vector((0.01, -MR - 0.0025, MH - 0.03))
    m.tube([s0, s1, s2], 0.0009, 3, R_STRING, caps=False)
    tz = MH - 0.03
    oriented(m, [Vector((0.0, -MR - 0.0028, tz - 0.02)), Vector((0.02, -MR - 0.0028, tz - 0.02)), Vector((0.02, -MR - 0.0028, tz)),
                 Vector((0.0, -MR - 0.0028, tz))], R_TAG, [(0, 0), (1, 0), (1, 1), (0, 1)], (0, -1, 0))
    ob = m.to_object('SM_Apt_TeaMug', mat, coll)
    t = pk.PMesh(atlas=N, density=600)
    rt = MR - wall - 0.0005
    disc = [Vector((rt * math.cos(2 * math.pi * k / sides), rt * math.sin(2 * math.pi * k / sides), TEA_Z)) for k in range(sides)]
    oriented(t, disc, R_TEA, [(0.5 + 0.5 * math.cos(2 * math.pi * k / sides), 0.5 + 0.5 * math.sin(2 * math.pi * k / sides)) for k in range(sides)], (0, 0, 1))
    tea = t.to_object('emit_tea', mat, coll)
    tea.parent = ob
    socks = [socket('SOCKET_Steam', (0.0, 0.0, TEA_Z + 0.01), ob, coll)]
    cols = pk.ucx('SM_Apt_TeaMug', [((0.006, 0, MH / 2), (2 * MR + 0.012, 2 * MR, MH))], coll)
    return ob, [tea], cols, socks


def export_glb(path, objs):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    pk.plain_names(objs)
    for o in bpy.context.view_layer.objects:
        o.select_set(o in objs)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
        export_texcoords=True, export_normals=True, export_vertex_color='ACTIVE', export_attributes=False,
        export_extras=False, export_skins=False, export_animations=False, export_image_format='AUTO',
        export_materials='EXPORT', export_morph=False, export_tangents=False,
    )
    pk.finish_glb(path)


def ship(build, name, mat, coll, ao):
    ob, emits, cols, socks = build(mat, coll)
    for c in cols:
        c.hide_render = True
    # bake only this prop: hide the other's parts
    others = [o for o in coll.objects if o not in (ob, *emits, *cols, *socks)]
    for o in others:
        o.hide_render = True
    pk.bake_ao(ob, occluders=tuple(emits), **ao)
    for o in others:
        o.hide_render = False
    for e in emits:
        pk.white_col(e)
    objs = [ob, *emits, *cols, *socks]
    tris = sum(len(p.vertices) - 2 for o in [ob, *emits] for p in o.data.polygons)
    print(f'{name}: {tris} tris, emits {[e.name for e in emits]}, {len(cols)} UCX, sockets {[s.name for s in socks]}')
    export_glb(os.path.join(ROOT, f'public/assets/models/props/{name}.glb'), objs)
    pk.export_fbx(os.path.join(ROOT, f'art/export/unreal/props/{name}.fbx'), objs, ob.name, empties=True)
    for c in cols:
        c.hide_render = False
    return objs


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    img = paint(os.path.join(ROOT, 'art/textures/T_AptNightProps_D.png'))
    mat = pk.make_material('M_AptNightProps', img)
    coll = bpy.context.scene.collection
    ship(phone, 'SM_Apt_Phone', mat, coll, dict(samples=32, distance=0.012, strength=0.6, lift=0.35))
    ship(tea_mug, 'SM_Apt_TeaMug', mat, coll, dict(samples=32, distance=0.02, strength=0.7, lift=0.3))
    img.filepath = '//../textures/T_AptNightProps_D.png'
    os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art/source/SM_AptNightProps.blend'), relative_remap=True)


if __name__ == '__main__':
    main()
