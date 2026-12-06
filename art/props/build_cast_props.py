"""
The cast's hand props (asset ids in src/data/assets.json):

    <blender python> art/props/build_cast_props.py

SM_PortableTV (model.prop.portable_tv): the small battery TV Leah's mother tunes to
static in P.1 and hands to Leah ("Hold this against you. Like a teddy bear."): a
late-80s black-and-white portable, 0.20 x 0.16 x 0.15 m, a dented charcoal plastic
cabinet, the screen on the left of the face, a speaker grille and the tuning and
volume dials on the right, a channel band window, a webbing carry strap on top, a
telescopic antenna raked back, a strip of masking tape with "KITCHEN" in biro.

Mesh names: `SM_PortableTV` (the cabinet), `emit_screen` (the glass: a 4 x 3 grid
domed out, UVs on a painted frame of snow in the atlas; a scene that wants the moving
static gives it the runtime's static material, as prepareLoadedModel does to a
character's `screen_front`), `SOCKET_Light` (just in front of the glass: the cold
screen light), `SOCKET_Grip` (the middle of the carry strap: parent it to a hand
bone), `UCX_SM_PortableTV_00`. Pivot at the base centre, front -Y, metres; 128 px
atlas `T_CastProps_D`, AO in vertex colour. Exports: public/assets/models/props/
SM_PortableTV.glb, art/export/unreal/props/SM_PortableTV.fbx (read back by
charkit.assert_fbx_unreal_prop), art/source/SM_CastProps.blend.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'lib'))

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
import propkit as pk  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
N = 128
R_CASE = (0, 64, 64, 128)     # cabinet plastic
R_FACE = (64, 64, 128, 128)   # the front: screen bezel left, grille and dials right
R_SNOW = (0, 32, 32, 56)      # the glass's still frame of snow
R_DARK = (32, 32, 48, 48)
R_METAL = (48, 32, 64, 48)
R_STRAP = (0, 0, 64, 8)
R_TAPE = (64, 0, 96, 12)
R_DIAL = (96, 0, 112, 16)


def socket(name, at, parent, coll):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = 'PLAIN_AXES'
    e.empty_display_size = 0.03
    coll.objects.link(e)
    e.parent = parent
    e.location = Vector(at)
    return e


def paint(path):
    P = pk.Paint(N, seed=5)
    P.fill(R_CASE, '#2c2c2a')
    P.mottle(R_CASE, 6, 0.06)
    P.grain(R_CASE, 0.05)
    for _ in range(6):
        x, y = int(P.rng.integers(2, 60)), int(P.rng.integers(66, 126))
        P.reg((x, y, x + 2, y + 1))[:] *= 1.5   # scuffs worn pale
    P.fill(R_FACE, '#323230')
    P.grain(R_FACE, 0.05)
    # the bezel round the screen (left 62 %), the screen hole dark
    P.fill((66, 70, 104, 120), '#1a1a19')
    P.fill((68, 72, 102, 118), '#0c0d0e')
    # grille: rows of slots; the channel window with its band scale; two dials
    for y in range(74, 98, 3):
        P.fill((108, y, 125, y + 1), '#121211')
    P.fill((108, 102, 125, 108), '#8a7e5a')
    for x in range(109, 125, 3):
        P.fill((x, 103, x + 1, 107), '#2a2618')
    P.fill((114, 104, 115, 107), '#9a2a1a')   # the needle
    P.fill((108, 111, 116, 119), '#1e1e1d')
    P.fill((118, 111, 126, 119), '#1e1e1d')
    P.fill((70, 66, 100, 68), '#4a4a46')      # a maker's strip under the screen
    # snow: grey speckle, a faint roll bar
    reg = P.reg(R_SNOW)
    reg[:] = (0.35 + 0.45 * P.rng.random(reg.shape[:2]))[..., None] * P.hex('#b8c4c8')
    reg[10:13] *= 1.25
    P.fill(R_DARK, '#141413')
    P.fill(R_METAL, '#8a8a84')
    P.grain(R_METAL, 0.08)
    P.fill(R_STRAP, '#24262a')
    for x in range(0, 64, 3):
        P.reg((x, 0, x + 1, 8))[:] *= 0.8
    P.fill(R_TAPE, '#b8a878')
    P.grain(R_TAPE, 0.06)
    for x, w in ((70, 3), (75, 2), (79, 3), (84, 2), (88, 3)):
        P.fill((x, 4, x + w, 7), '#2a3060')     # "KITCHEN" in biro, at this size a scrawl
    P.fill(R_DIAL, '#1c1c1b')
    P.fill((103, 6, 105, 14), '#6a6a64')
    P.posterize(48)
    return P.save(path, 'T_CastProps_D')


def portable_tv(mat, coll):
    m = pk.PMesh(atlas=N, density=320)
    W, Hh, D = 0.200, 0.160, 0.150
    z0 = 0.004
    # feet
    for x in (-0.07, 0.07):
        m.box((x, 0.0, z0 / 2), (0.03, D * 0.8, z0), R_DARK, by_size=False)
    # the cabinet: a box whose back tapers in (the tube), the front face mapped whole
    f, bk = -D / 2, D / 2
    t = 0.022
    c = [Vector(p) for p in (
        (-W / 2, f, z0), (W / 2, f, z0), (W / 2, f, z0 + Hh), (-W / 2, f, z0 + Hh),
        (-W / 2 + t, bk, z0 + t * 0.6), (W / 2 - t, bk, z0 + t * 0.6), (W / 2 - t, bk, z0 + Hh - t), (-W / 2 + t, bk, z0 + Hh - t))]
    m.quad([c[0], c[1], c[2], c[3]], R_FACE)
    m.quad([c[5], c[4], c[7], c[6]], R_CASE)
    m.quad([c[1], c[5], c[6], c[2]], R_CASE)
    m.quad([c[4], c[0], c[3], c[7]], R_CASE)
    m.quad([c[3], c[2], c[6], c[7]], R_CASE)
    m.quad([c[4], c[5], c[1], c[0]], R_DARK)
    # a dent in the top right corner: a chamfer box of darker plastic
    # dials proud of the face
    for x, zz in ((0.050, 0.124), (0.080, 0.124)):
        m.cyl((x, f, z0 + zz), (x, f - 0.010, z0 + zz), 0.0095, 6, R_DIAL)
    # the glass recess lip
    sx0, sx1 = -W / 2 + 0.012, -W / 2 + 0.012 + 0.118
    sz0, sz1 = z0 + 0.024, z0 + 0.024 + 0.090
    # carry strap: webbing arched over the top, riveted at the sides
    strap = []
    for k in range(7):
        a = math.pi * k / 6
        strap.append(Vector((-math.cos(a) * (W / 2 + 0.004), 0.010, z0 + Hh - 0.03 + math.sin(a) * 0.055)))
    for i in range(6):
        p0, p1 = strap[i], strap[i + 1]
        n0 = (p0 - Vector((0, 0.010, z0 + Hh - 0.03))).normalized()
        n1 = (p1 - Vector((0, 0.010, z0 + Hh - 0.03))).normalized()
        w = Vector((0, 0.013, 0))
        m.quad([p0 - w, p1 - w, p1 + w, p0 + w], R_STRAP, [(i / 6, 0), ((i + 1) / 6, 0), ((i + 1) / 6, 1), (i / 6, 1)])
        m.quad([p0 + w - n0 * 0.003, p1 + w - n1 * 0.003, p1 - w - n1 * 0.003, p0 - w - n0 * 0.003], R_STRAP, [(i / 6, 0), ((i + 1) / 6, 0), ((i + 1) / 6, 1), (i / 6, 1)])
    for s in (-1, 1):
        m.box((s * (W / 2 + 0.002), 0.010, z0 + Hh - 0.03), (0.004, 0.012, 0.012), R_METAL, by_size=False)
    # telescopic antenna from the back right, raked back and out
    a0 = Vector((W / 2 - 0.03, bk - 0.02, z0 + Hh - 0.005))
    a1 = a0 + Vector((0.06, 0.08, 0.24))
    m.cyl(a0, a0.lerp(a1, 0.5), 0.003, 4, R_METAL)
    m.cyl(a0.lerp(a1, 0.5), a1, 0.002, 4, R_METAL)
    m.box(a1, (0.006, 0.006, 0.006), R_METAL, by_size=False)
    m.box(a0, (0.012, 0.012, 0.008), R_DARK, by_size=False)
    # masking tape label on the top
    tp = z0 + Hh + 0.0008
    m.quad([Vector((-0.07, -0.05, tp)), Vector((-0.01, -0.052, tp)), Vector((-0.01, -0.035, tp)), Vector((-0.07, -0.033, tp))], R_TAPE)
    ob = m.to_object('SM_PortableTV', mat, coll)
    # the glass: a 4 x 3 grid domed out of the recess
    g = pk.PMesh(atlas=N, density=320)

    def fn(u, v):
        bul = 0.004 * (1 - (2 * u - 1) ** 2 * 0.7) * (1 - (2 * v - 1) ** 2 * 0.7)
        return Vector((sx0 + (sx1 - sx0) * u, f - 0.001 - bul, sz0 + (sz1 - sz0) * v))
    g.grid(fn, 4, 3, R_SNOW)
    glass = g.to_object('emit_screen', mat, coll)
    glass.parent = ob
    # face the glass forward (-Y)
    me = glass.data
    if me.polygons[0].normal.y > 0:
        for p in me.polygons:
            p.flip()
    socks = [socket('SOCKET_Light', ((sx0 + sx1) / 2, f - 0.03, (sz0 + sz1) / 2), ob, coll),
             socket('SOCKET_Grip', (0.0, 0.010, z0 + Hh + 0.028), ob, coll)]
    cols = pk.ucx('SM_PortableTV', [((0, 0, z0 + Hh / 2), (W, D, Hh + z0))], coll)
    return ob, [glass], cols, socks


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
    img = paint(os.path.join(ROOT, 'art/textures/T_CastProps_D.png'))
    mat = pk.make_material('M_CastProps', img)
    coll = bpy.context.scene.collection
    ob, emits, cols, socks = portable_tv(mat, coll)
    for c in cols:
        c.hide_render = True
    pk.bake_ao(ob, occluders=tuple(emits), samples=32, distance=0.05, strength=0.7, lift=0.35)
    for e in emits:
        pk.white_col(e)
    for c in cols:
        c.hide_render = False
    objs = [ob, *emits, *cols, *socks]
    tris = sum(len(p.vertices) - 2 for o in [ob, *emits] for p in o.data.polygons)
    print(f'{ob.name}: {tris} tris, {len(emits)} emit, {len(cols)} UCX, sockets {[s.name for s in socks]}')
    export_glb(os.path.join(ROOT, 'public/assets/models/props/SM_PortableTV.glb'), objs)
    pk.export_fbx(os.path.join(ROOT, 'art/export/unreal/props/SM_PortableTV.fbx'), objs, ob.name, empties=True)
    img.filepath = '//../textures/T_CastProps_D.png'
    os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art/source/SM_CastProps.blend'), relative_remap=True)


if __name__ == '__main__':
    main()
