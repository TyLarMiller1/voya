"""
SM_LunchTin (model.prop.lunch_tin): Peter's lunch tin, left outside Leah's front door in 2.5
The Lure (script.md Scare map: "Peter's lunch tin left outside her door. Empty."). The tin he
texted her about in 1.2 ("lunch tin's empty, morale low, send help.").

    <blender python> art/props/build_lunch_tin.py

A worker's tin, years old: a pressed-steel box 230 x 150 x 80 mm in a chipped bottle-green
enamel, the paint worn to bare steel along every edge and round the clasp, rust freckles where
the chips are oldest, a dent in the front face; a strip of masking tape on the front with
"PETA" in marker (Dana's hand, so the kids' tins don't get swapped). The lid stands open on its
hinge, tipped back past upright, so a look down from the doorway sees inside: bare tin, wiped
clean, nothing in it. Inside the lid, a pale clean rectangle and four torn corners of tape where
the kids' photo used to be (the same photo is gone from his suit in 2.2). The wire bail handle
lies folded on the lid's back.

Mesh names: `SM_LunchTin`, `UCX_SM_LunchTin_00` (the box; the open lid needs none: nothing
reaches it). Pivot at the base centre, the clasp toward -Y (its front), metres, Z up.
One 128 px atlas T_LunchTin_D (AO in vertex colour). Exports:
public/assets/models/props/SM_LunchTin.glb, art/export/unreal/props/SM_LunchTin.fbx (read back
by charkit.assert_fbx_unreal_prop), art/source/SM_LunchTin.blend.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'lib'))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import propkit as pk  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
N = 128

# --- the tin (metres; x across, -y its front, z up; pivot base centre)
TW, TD, TH = 0.23, 0.15, 0.062      # the box
LH = 0.018                          # the lid's depth
WALL = 0.003
LID_OPEN = -112.0                   # the lid's turn about its hinge (degrees: tipped back past upright)

# --- atlas (128 px, rows bottom-up)
R_PAINT = (0, 64, 64, 128)          # the green enamel outside, chipped
R_TOP = (64, 64, 128, 128)          # the lid's top, the bail's worn track across it
R_IN = (0, 0, 64, 64)               # bare tin inside the box, wiped clean
R_LID_IN = (64, 0, 128, 64)         # inside the lid: the ghost of the photo, its torn tape
R_TAPE = (0, 56, 32, 64)            # inside R_PAINT's bottom band: the masking tape, PETA
R_METAL = (32, 56, 48, 64)          # the clasp, the hinge pin, the bail wire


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

def chip_edges(P, r, k=1.55, width=2):
    """The enamel worn to steel along a region's edges (brighter, greyer), unevenly."""
    A = P.reg(r)
    h, w = A.shape[:2]
    steel = P.hex('#5c5a52')
    for _ in range(90):
        side = int(P.rng.integers(0, 4))
        t = int(P.rng.integers(0, w if side < 2 else h))
        ln = int(P.rng.integers(1, 6))
        d = int(P.rng.integers(0, width))
        if side == 0:
            A[d, t:t + ln] = steel
        elif side == 1:
            A[h - 1 - d, t:t + ln] = steel
        elif side == 2:
            A[t:t + ln, d] = steel
        else:
            A[t:t + ln, w - 1 - d] = steel


def paint(path):
    P = pk.Paint(N, seed=25)
    P.fill((0, 0, N, N), '#1c1e1a')
    # the enamel: bottle green gone dull, a hand-made mottle, chips to steel, rust freckles
    P.fill(R_PAINT, '#2c4632')
    P.mottle(R_PAINT, 9, 0.08)
    P.grain(R_PAINT, 0.05)
    chip_edges(P, R_PAINT)
    for _ in range(16):
        P.stain(R_PAINT, P.rng.uniform(0, 64), P.rng.uniform(10, 64), P.rng.uniform(0.8, 2.2), P.rng.uniform(0.8, 2.0), '#6a3a1e', k=0.7, rim=0.8)
    for _ in range(6):  # scuffs from years of site benches
        x0, y0 = P.rng.uniform(0, 60), P.rng.uniform(12, 60)
        P.line(R_PAINT, (x0, y0), (x0 + P.rng.uniform(3, 9), y0 + P.rng.uniform(-1, 1)), 1.15)
    # the lid's top: the same enamel, the bail's polished track, a ring where a mug stood on it
    P.fill(R_TOP, '#2e4834')
    P.mottle(R_TOP, 10, 0.07)
    P.grain(R_TOP, 0.05)
    chip_edges(P, R_TOP, width=3)
    T = P.reg(R_TOP)
    T[30:33, 8:56] *= 1.45
    yy, xx = np.mgrid[0:64, 0:64].astype(np.float32)
    ring = np.abs(np.hypot(xx - 44, yy - 18) - 7) < 0.7
    T[ring] *= 0.72
    for _ in range(8):
        P.stain(R_TOP, P.rng.uniform(0, 64), P.rng.uniform(0, 64), P.rng.uniform(0.8, 2), P.rng.uniform(0.8, 2), '#6a3a1e', k=0.7, rim=0.8)
    # inside the box: bare tinplate, dull, wiped clean (a cloth's arcs), the seams darker; empty
    P.fill(R_IN, '#6e6e68')
    P.mottle(R_IN, 8, 0.06)
    P.grain(R_IN, 0.04)
    I = P.reg(R_IN)
    for k in range(5):
        arc = np.abs(np.hypot(xx - 32, yy - 70 - k * 5) - (40 + k * 5)) < 0.6
        I[arc] *= 1.08
    I[0:2, :] *= 0.7
    I[:, 0:2] *= 0.75
    I[:, 62:64] *= 0.75
    # inside the lid: tin, and the clean pale rectangle where the photo was, four torn tape corners
    P.fill(R_LID_IN, '#5e5e58')
    P.mottle(R_LID_IN, 8, 0.07)
    P.grain(R_LID_IN, 0.05)
    L = P.reg(R_LID_IN)
    L[16:48, 14:50] = L[16:48, 14:50] * 0.7 + P.hex('#9a988e') * 0.3
    L[16:17, 14:50] *= 0.85
    L[47:48, 14:50] *= 0.85
    tape = P.hex('#c8b88a')
    for cx, cy in ((14, 16), (49, 16), (14, 47), (49, 47)):
        L[cy - 3:cy + 3, cx - 3:cx + 3] = tape
        L[cy - 1:cy + 1, cx - 3:cx - 1] *= 0.8
    L[44:48, 46:50] = L[44:48, 46:50] * 0.7  # one corner torn away with the paper
    for _ in range(10):
        P.stain(R_LID_IN, P.rng.uniform(0, 64), P.rng.uniform(0, 64), P.rng.uniform(1, 3), P.rng.uniform(1, 2), '#5a5a52', k=0.3, rim=0.9)
    # the masking tape on the front: cream, its torn ends, PETA in black marker (blocky, 1 px strokes)
    P.fill(R_TAPE, '#c6b688')
    P.grain(R_TAPE, 0.06)
    Tp = P.reg(R_TAPE)
    Tp[:, 0:1] *= 0.8
    Tp[:, 31:32] *= 0.8
    ink = P.hex('#18160f')
    glyphs = {
        'P': ['111', '101', '111', '100', '100'],
        'E': ['111', '100', '110', '100', '111'],
        'T': ['111', '010', '010', '010', '010'],
        'A': ['111', '101', '111', '101', '101'],
    }
    x = 6
    for ch in 'PETA':
        g = glyphs[ch]
        for row, bits in enumerate(g):
            for col, b in enumerate(bits):
                if b == '1':
                    Tp[6 - row, x + col] = ink
        x += 5
    # the clasp, hinge and wire: worn steel
    P.fill(R_METAL, '#8c8a80')
    P.grain(R_METAL, 0.08)
    P.posterize(48)
    return P.save(path, 'T_LunchTin_D')


# ---------------------------------------------------------------------------
# geometry
# ---------------------------------------------------------------------------

def tin(mat, coll):
    m = pk.PMesh(atlas=N, density=420)
    hw, hd = TW / 2, TD / 2
    # the box's outside: four sides and the bottom (open top), the front pressed in by a dent
    dent = Vector((0.045, -hd + 0.004, TH * 0.45))
    front = []
    nx, nz = 4, 2
    for iz in range(nz + 1):
        row = []
        for ix in range(nx + 1):
            p = Vector((-hw + TW * ix / nx, -hd, TH * iz / nz))
            if 0 < ix < nx and 0 < iz < nz:
                d = (p - dent).length
                p.y += 0.006 * max(0.0, 1 - d / 0.06)
            row.append(p)
        front.append(row)
    for iz in range(nz):
        for ix in range(nx):
            q = [front[iz][ix], front[iz][ix + 1], front[iz + 1][ix + 1], front[iz + 1][ix]]
            uv = [(ix / nx, 0.25 + 0.75 * iz / nz), ((ix + 1) / nx, 0.25 + 0.75 * iz / nz),
                  ((ix + 1) / nx, 0.25 + 0.75 * (iz + 1) / nz), (ix / nx, 0.25 + 0.75 * (iz + 1) / nz)]
            oriented(m, q, R_PAINT, uv, (0, -1, 0))
    corners = [(-hw, -hd), (hw, -hd), (hw, hd), (-hw, hd)]
    for i in (1, 2, 3):
        a, b = corners[i], corners[(i + 1) % 4]
        mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0)
        oriented(m, [(a[0], a[1], 0), (b[0], b[1], 0), (b[0], b[1], TH), (a[0], a[1], TH)], R_PAINT,
                 [(0, 0.25), (1, 0.25), (1, 1), (0, 1)], mid)
    oriented(m, [(c[0], c[1], 0) for c in corners], R_PAINT, [(0, 0), (1, 0), (1, 0.25), (0, 0.25)], (0, 0, -1))
    # the inside: walls and floor of bare tin, the rim between
    ihw, ihd = hw - WALL, hd - WALL
    inner = [(-ihw, -ihd), (ihw, -ihd), (ihw, ihd), (-ihw, ihd)]
    fl = 0.004
    for i in range(4):
        a, b = inner[i], inner[(i + 1) % 4]
        mid = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        oriented(m, [(a[0], a[1], fl), (b[0], b[1], fl), (b[0], b[1], TH), (a[0], a[1], TH)], R_IN,
                 [(0, 0), (1, 0), (1, 0.3), (0, 0.3)], (-mid[0], -mid[1], 0))
        oa, ob = corners[i], corners[(i + 1) % 4]
        oriented(m, [(oa[0], oa[1], TH), (ob[0], ob[1], TH), (b[0], b[1], TH), (a[0], a[1], TH)], R_METAL,
                 [(0, 0), (1, 0), (1, 1), (0, 1)], (0, 0, 1))
    oriented(m, [(c[0], c[1], fl) for c in inner], R_IN, [(0, 0.3), (1, 0.3), (1, 1), (0, 1)], (0, 0, 1))
    # the masking tape across the front, a hair proud of the enamel, left of the dent
    ty = -hd - 0.0008
    oriented(m, [(-0.085, ty, TH * 0.34), (0.0, ty, TH * 0.36), (0.0, ty, TH * 0.66), (-0.085, ty, TH * 0.64)], R_TAPE,
             [(0, 0), (1, 0), (1, 1), (0, 1)], (0, -1, 0))
    # the clasp on the front's top edge, the hinge knuckles along the back
    m.box((0, -hd - 0.003, TH - 0.008), (0.026, 0.006, 0.016), R_METAL, by_size=False)
    for x in (-0.07, 0.07):
        m.cyl((x - 0.02, hd + 0.002, TH), (x + 0.02, hd + 0.002, TH), 0.0035, 5, R_METAL)
    # the lid: a shallow tray, turned open about the hinge line (x axis through the back top edge)
    R = Matrix.Rotation(math.radians(LID_OPEN), 3, 'X')
    hinge = Vector((0, hd + 0.002, TH))

    def L(x, y, z):
        """A point of the closed lid (closed: y -hd..hd, z TH..TH+LH) turned open."""
        return hinge + R @ (Vector((x, y, z)) - hinge)
    lo = [L(c[0], c[1], TH + 0.001) for c in corners]
    hi = [L(c[0] * 0.985, c[1] * 0.975, TH + LH) for c in corners]
    lid_up = R @ Vector((0, 0, 1))
    oriented(m, hi, R_TOP, [(0, 0), (1, 0), (1, 1), (0, 1)], lid_up)
    for i in range(4):
        j = (i + 1) % 4
        mid = Vector(((corners[i][0] + corners[j][0]) / 2, (corners[i][1] + corners[j][1]) / 2, 0))
        oriented(m, [lo[i], lo[j], hi[j], hi[i]], R_PAINT, [(0, 0.25), (1, 0.25), (1, 0.55), (0, 0.55)], R @ mid)
    # inside the lid: the photo's ghost, facing the doorway now the lid is back
    lin = [L(c[0] * 0.97, c[1] * 0.96, TH + 0.004) for c in corners]
    oriented(m, lin, R_LID_IN, [(0, 0), (1, 0), (1, 1), (0, 1)], -lid_up)
    rim = [L(c[0] * 0.97, c[1] * 0.96, TH + 0.001) for c in corners]
    for i in range(4):
        j = (i + 1) % 4
        oriented(m, [lo[i], lo[j], rim[j], rim[i]], R_METAL, [(0, 0), (1, 0), (1, 1), (0, 1)], -lid_up)
        mid = (rim[i] + rim[j]) / 2 - L(0, 0, TH + 0.002)
        oriented(m, [rim[i], rim[j], lin[j], lin[i]], R_LID_IN, [(0, 0), (1, 0), (1, 0.08), (0, 0.08)], -mid)
    # the bail: a wire loop folded flat on the lid's back
    bail = [L(-0.07, 0.0, TH + LH + 0.003), L(-0.07, -0.035, TH + LH + 0.004), L(0.07, -0.035, TH + LH + 0.004), L(0.07, 0.0, TH + LH + 0.003)]
    m.tube(bail, 0.0022, 4, R_METAL, caps=False)
    for x in (-0.07, 0.07):
        m.box(L(x, 0.0, TH + LH + 0.002), (0.01, 0.008, 0.004), R_METAL, rot=R, by_size=False)
    ob = m.to_object('SM_LunchTin', mat, coll)
    cols = pk.ucx('SM_LunchTin', [((0, 0, TH / 2), (TW, TD, TH))], coll)
    return ob, cols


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


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    img = paint(os.path.join(ROOT, 'art/textures/T_LunchTin_D.png'))
    mat = pk.make_material('M_LunchTin', img)
    coll = bpy.context.scene.collection
    ob, cols = tin(mat, coll)
    for c in cols:
        c.hide_render = True
    pk.bake_ao(ob, samples=32, distance=0.03, strength=0.7, lift=0.3)
    for c in cols:
        c.hide_render = False
    objs = [ob, *cols]
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    print(f'SM_LunchTin: {tris} tris, {len(cols)} UCX')
    export_glb(os.path.join(ROOT, 'public/assets/models/props/SM_LunchTin.glb'), objs)
    pk.export_fbx(os.path.join(ROOT, 'art/export/unreal/props/SM_LunchTin.fbx'), objs, ob.name, empties=False)
    img.filepath = '//../textures/T_LunchTin_D.png'
    os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art/source/SM_LunchTin.blend'), relative_remap=True)


if __name__ == '__main__':
    main()
