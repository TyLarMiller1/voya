"""
The apartment's fuse box (1.7 The Long Night; asset id model.apt.fuse_box in src/data/assets.json):

    <blender python> art/props/build_fuse_box.py

SM_Apt_FuseBox: a tenement's old consumer unit on the wall by the bathroom door: a grey enamelled
steel box 300 x 380 x 80 mm, its door hanging open to the left and kept that way (the hinge has
dropped), a row of six black breakers under a red main switch, a hand-written label strip, the
cable coming down to it from the ceiling in a painted conduit. When the power goes in 1.7 she
resets it here by her phone's light.
Mesh names: `SM_Apt_FuseBox`, `SOCKET_Switch` (the main switch: where her hand goes and the click
is heard), `UCX_SM_Apt_FuseBox_00`. Pivot on the wall at the box's bottom centre, facing -Y, metres.

One 128 px atlas, T_AptFuseBox_D (AO in vertex colour). Exports:
public/assets/models/props/SM_Apt_FuseBox.glb, art/export/unreal/props/SM_Apt_FuseBox.fbx,
art/source/SM_AptFuseBox.blend.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'lib'))

import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import propkit as pk  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
N = 128
W, H, D = 0.30, 0.38, 0.08
SWITCH = (0.0, -0.07, 0.285)

R_STEEL = (0, 64, 64, 128)
R_PANEL = (64, 64, 128, 128)
R_DOOR = (0, 0, 64, 64)
R_LABEL = (64, 40, 128, 64)
R_BLACK = (64, 20, 84, 40)
R_RED = (88, 20, 108, 40)
R_PIPE = (112, 0, 128, 40)


def paint(path):
    P = pk.Paint(N, seed=17)
    P.fill((0, 0, N, N), '#3a3c3a')
    for r, c in ((R_STEEL, '#7c8078'), (R_PANEL, '#6c706a'), (R_DOOR, '#84887e')):
        P.fill(r, c)
        P.mottle(r, 9, 0.07)
        P.grain(r, 0.035)
    P.runs(R_STEEL, 4, 60, 62, 6, (12, 26), '#6a4a30', k=0.5)
    P.runs(R_DOOR, 6, 58, 62, 5, (8, 20), '#6a4a30', k=0.45)
    P.stain(R_DOOR, 48, 26, 9, 12, '#3c3a34', k=0.45, rim=0.8)      # years of thumbs at the catch
    DR = P.reg(R_DOOR)                                               # the wiring card, taped inside the door
    DR[18:50, 14:44] = P.hex('#b8ae90')
    for i in range(8):
        P.line(R_DOOR, (17, 22 + i * 3.4), (24 + (i * 7) % 16, 22 + i * 3.4), 0.5)
    DR[48:53, 12:20] = P.hex('#8c7c50')
    B = P.reg(R_PANEL)
    B[0:2, :] *= 0.7
    B[62:64, :] *= 1.15
    P.stain(R_PANEL, 32, 50, 12, 9, '#4a3a2c', k=0.4, rim=0.8)       # scorched round the main switch
    P.fill(R_LABEL, '#c0b698')
    for i in range(6):                                               # each circuit's name, in biro
        x = 4 + i * 10
        P.line(R_LABEL, (x, 14), (x + 6, 15 - i % 2), 0.4)
        P.line(R_LABEL, (x, 9), (x + 4 + i % 3, 9), 0.45)
    P.fill(R_BLACK, '#1c1c1e')
    P.grain(R_BLACK, 0.05)
    P.reg(R_BLACK)[14:17, 4:16] = P.hex('#a09c90')
    P.fill(R_RED, '#8c2418')
    P.grain(R_RED, 0.05)
    P.reg(R_RED)[15:18, 3:17] = P.hex('#c89a88')
    P.fill(R_PIPE, '#9a937e')
    P.mottle(R_PIPE, 8, 0.08)
    P.posterize(48)
    return P.save(path, 'T_AptFuseBox_D')


def build(mat, coll):
    m = pk.PMesh(atlas=N, density=170)
    t = 0.006
    # the shell: back, four sides, and the panel set back inside it
    m.box((0, -D / 2, t / 2), (W, D, t), R_STEEL)
    m.box((0, -D / 2, H - t / 2), (W, D, t), R_STEEL)
    for s in (-1, 1):
        m.box((s * (W / 2 - t / 2), -D / 2, H / 2), (t, D, H - 2 * t), R_STEEL)
    y = -0.045
    m.quad([Vector((-W / 2 + t, y, t)), Vector((W / 2 - t, y, t)), Vector((W / 2 - t, y, H - t)), Vector((-W / 2 + t, y, H - t))], R_PANEL)
    # six breakers, one of them down; the label strip under them; the red main over them
    for i in range(6):
        x = -0.1 + i * 0.04
        m.box((x, y - 0.012, 0.16), (0.032, 0.024, 0.075), R_BLACK, by_size=False)
        up = -1 if i == 3 else 1
        m.box((x, y - 0.029, 0.16 + up * 0.009), (0.014, 0.014, 0.018), R_BLACK, rot=Matrix.Rotation(math.radians(-25 * up), 3, 'X'))
    m.quad([Vector((-0.12, y - 0.002, 0.075)), Vector((0.12, y - 0.002, 0.075)), Vector((0.12, y - 0.002, 0.11)), Vector((-0.12, y - 0.002, 0.11))], R_LABEL)
    m.box((0, y - 0.012, 0.285), (0.085, 0.024, 0.075), R_BLACK)
    m.box((0, y - 0.034, 0.272), (0.05, 0.022, 0.034), R_RED, by_size=False, rot=Matrix.Rotation(math.radians(24), 3, 'X'))
    # the door, open past square and dropped on its hinge
    a = math.radians(118)
    r = Matrix.Rotation(-a, 3, 'Z') @ Matrix.Rotation(math.radians(2.5), 3, 'Y')
    hinge = Vector((-W / 2, -D, H / 2))
    centre = hinge + r @ Vector((W / 2, 0, -0.006))
    m.box(centre, (W, 0.006, H), {'+x': R_STEEL, '-x': R_STEEL, '+z': R_STEEL, '-z': R_STEEL, '-y': R_STEEL, '+y': R_STEEL}, rot=r)
    face = [Vector((s * W * 0.485, 0.0038, z * H * 0.485)) for s, z in ((1, -1), (-1, -1), (-1, 1), (1, 1))]
    m.quad([centre + r @ p for p in face], R_DOOR)
    # the conduit up the wall, two clips on it
    m.cyl((0.08, -0.018, H), (0.08, -0.018, 1.28), 0.011, 6, R_PIPE, caps=False)
    for z in (0.62, 1.05):
        m.box((0.08, -0.013, z), (0.044, 0.03, 0.016), R_STEEL)
    ob = m.to_object('SM_Apt_FuseBox', mat, coll)
    e = bpy.data.objects.new('SOCKET_Switch', None)
    e.empty_display_size = 0.02
    coll.objects.link(e)
    e.parent = ob
    e.location = Vector(SWITCH)
    cols = pk.ucx('SM_Apt_FuseBox', [((0, -D / 2, H / 2), (W, D, H))], coll)
    return ob, cols, [e]


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    img = paint(os.path.join(ROOT, 'art/textures/T_AptFuseBox_D.png'))
    mat = pk.make_material('M_AptFuseBox', img)
    coll = bpy.context.scene.collection
    ob, cols, socks = build(mat, coll)
    for c in cols:
        c.hide_render = True
    pk.bake_ao(ob, samples=40, distance=0.08, strength=0.8, lift=0.25)
    objs = [ob, *cols, *socks]
    print('SM_Apt_FuseBox:', sum(len(p.vertices) - 2 for p in ob.data.polygons), 'tris')
    path = os.path.join(ROOT, 'public/assets/models/props/SM_Apt_FuseBox.glb')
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
    pk.export_fbx(os.path.join(ROOT, 'art/export/unreal/props/SM_Apt_FuseBox.fbx'), objs, ob.name, empties=True)
    for c in cols:
        c.hide_render = False
    img.filepath = '//../textures/T_AptFuseBox_D.png'
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art/source/SM_AptFuseBox.blend'), relative_remap=True)


if __name__ == '__main__':
    main()
