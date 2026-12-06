"""
T_AptPhoto_D: the photograph of Leah's parents in its frame by her front door (1.1,
SM_Apt_PhotoFrame's print; the 1_1_photo cutscene holds on it).

    <blender python> art/sets/build_apartment_photo.py

Rendered from the real cast, so the faces on her wall are the faces of P.1: SK_Father,
SK_Mother and SK_LeahYoung (art/source/*.blend, their idle takes) stand on a grey shingle
beach on an overcast summer day, the summer before the first attack; the father's
chest set (the night-of-the-attack rig built into his mesh) is cut away for the picture,
since it was taken before anyone strapped a screen on. Cycles, CPU, a small render
(T_AptPhoto_D_src.png, 176 x 256, kept next to the texture as its source), then aged
like a twenty-year-old drugstore print: faded blacks, warm highlights going magenta,
cyan shadows, a sun-bleached corner, a crease, the print's cream border; quantised to
15-bit colour with an ordered dither and squeezed to 64 x 128 (power of two; the texels
are drawn 1.38 wide on the print, as PS1 textures often were).

Re-run, then art/props/build_apartment.py (it maps this image onto the print as the
frame's second material, M_AptPhoto).
"""

import math
import os

import bpy
import numpy as np
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
TEX = os.path.join(ROOT, 'art', 'textures')
OUT = os.path.join(TEX, 'T_AptPhoto_D.png')
SRC = os.path.join(TEX, 'T_AptPhoto_D_src.png')
W, H = 176, 256  # the render (aspect of the print, 0.69)
TW, TH = 64, 128  # the texture
BORDER = (3, 4)  # the print's white border in texels (x, y)

# castkit atlas regions (256 px space) the father's chest rig is painted from: its faces are cut
RIG_RECTS = [(128, 96, 192, 128), (192, 96, 256, 128), (64, 200, 96, 224), (64, 224, 96, 240)]
R_MISC = None  # read from castkit below


def swatch_rect(k, misc):
    x0, y0 = misc[0] + 8 * (k % 4), misc[1] + 8 * (k // 4)
    return (x0, y0, x0 + 8, y0 + 8)


def load_character(name, take, at, rot_z_deg):
    path = os.path.join(ROOT, 'art', 'source', f'{name}.blend')
    with bpy.data.libraries.load(path, link=False) as (src, dst):
        dst.objects = list(src.objects)
        dst.actions = [a for a in src.actions if a == take]
    for o in dst.objects:
        bpy.context.scene.collection.objects.link(o)
    arm = next(o for o in dst.objects if o.type == 'ARMATURE')
    arm.location = Vector(at)
    arm.rotation_euler = (0, 0, math.radians(rot_z_deg))
    act = bpy.data.actions[take]
    ad = arm.animation_data or arm.animation_data_create()
    ad.action = act
    if hasattr(ad, 'action_slot') and getattr(act, 'slots', None) and len(act.slots):
        ad.action_slot = act.slots[0]
    return arm, [o for o in dst.objects if o.type == 'MESH']


def cut_rig(ob, misc):
    """Delete the father's chest set: every face whose UVs sit in the rig's atlas regions."""
    import bmesh
    rects = RIG_RECTS + [swatch_rect(k, misc) for k in (12, 13, 14, 15, 16)]
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    uv = bm.loops.layers.uv.active
    kill = []
    for f in bm.faces:
        u = sum(l[uv].uv.x for l in f.loops) / len(f.loops) * 256
        v = sum(l[uv].uv.y for l in f.loops) / len(f.loops) * 256
        if any(r[0] <= u < r[2] and r[1] <= v < r[3] for r in rects):
            kill.append(f)
    bmesh.ops.delete(bm, geom=kill, context='FACES')
    # the cut cord's taped plug hangs loose by his right hip: a small island of its own
    seen, plug = set(), []
    for f in bm.faces:
        if f in seen:
            continue
        isl, stack = [], [f]
        seen.add(f)
        while stack:
            g = stack.pop()
            isl.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h not in seen:
                        seen.add(h)
                        stack.append(h)
        cen = sum((g.calc_center_median() for g in isl), Vector()) / len(isl)
        if len(isl) <= 12 and cen.x < -0.12 and 0.4 < cen.z < 1.1:
            plug += isl
    bmesh.ops.delete(bm, geom=plug, context='FACES')
    kill += plug
    bm.to_mesh(ob.data)
    bm.free()
    print(f'cut {len(kill)} rig faces from {ob.name}')
    assert kill, 'no rig faces found'


def flat_material(name, rgb, rough=0.95):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Roughness'].default_value = rough
    return m


def plane(name, size, at, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_plane_add(size=1, location=at, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = (size[0], size[1], 1)
    o.data.materials.append(mat)
    return o


def build_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    import sys
    sys.path.insert(0, os.path.join(ROOT, 'art', 'lib'))
    import castkit as cs  # noqa: E402
    misc = cs.R_MISC
    sc = bpy.context.scene
    # the family: him on the left, her on the right a little turned in to him, Leah in front between them
    _, fm = load_character('SK_Father', 'A_Father_Idle', (-0.33, 0.05, 0), -9)
    _, mm = load_character('SK_Mother', 'A_Mother_Idle', (0.3, 0.0, 0), 11)
    _, lm = load_character('SK_LeahYoung', 'A_LeahYoung_Idle', (0.0, -0.42, 0), 3)
    for o in fm:
        if o.name.startswith('screen'):
            bpy.data.objects.remove(o, do_unlink=True)
        else:
            cut_rig(o, misc)
    # the libraries' texture paths are relative to their own files: point them at art/textures
    for img in bpy.data.images:
        if img.filepath:
            img.filepath = os.path.join(TEX, os.path.basename(img.filepath))
            img.reload()
    # the beach: grey shingle, a grey-green sea, an overcast sky
    plane('Shingle', (40, 40), (0, 8, 0), flat_material('M_Shingle', (0.34, 0.31, 0.26)))
    plane('Sand', (40, 6), (0, 6.5, 0.003), flat_material('M_Sand', (0.46, 0.41, 0.31)))
    plane('Sea', (200, 120), (0, 69, 0.01), flat_material('M_Sea', (0.16, 0.22, 0.22), 0.4))
    plane('Surf', (60, 0.6), (0, 9.2, 0.012), flat_material('M_Surf', (0.62, 0.64, 0.6)))
    world = bpy.data.worlds.new('Sky')
    sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get('Background')
    bg.inputs['Color'].default_value = (0.62, 0.66, 0.68, 1)
    bg.inputs['Strength'].default_value = 1.1
    sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN'))
    sun.data.energy = 2.2
    sun.data.angle = math.radians(25)  # hazy: soft shadows
    sun.data.color = (1.0, 0.94, 0.84)
    sun.rotation_euler = (math.radians(52), 0, math.radians(-38))
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam'))
    cam.location = (0.0, -3.3, 1.02)
    cam.rotation_euler = (math.radians(90.9), 0, math.radians(0.5))
    cam.data.sensor_fit = 'VERTICAL'
    cam.data.angle = math.radians(29)
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.frame_set(40)
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 48
    sc.cycles.use_denoising = False
    sc.render.resolution_x, sc.render.resolution_y = W, H
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'Standard'
    sc.render.image_settings.file_format = 'PNG'
    sc.render.filepath = SRC
    bpy.ops.render.render(write_still=True)


def bayer4():
    b = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]], np.float32)
    return (b + 0.5) / 16 - 0.5


def age_print():
    img = bpy.data.images.load(SRC)
    px = np.array(img.pixels[:], np.float32).reshape(H, W, 4)[:, :, :3]  # rows bottom-up
    rng = np.random.default_rng(1998)
    # squeeze to the texture's interior (box filter per texel)
    iw, ih = TW - 2 * BORDER[0], TH - 2 * BORDER[1]
    ys = np.linspace(0, H, ih + 1).astype(int)
    xs = np.linspace(0, W, iw + 1).astype(int)
    small = np.zeros((ih, iw, 3), np.float32)
    for j in range(ih):
        for i in range(iw):
            small[j, i] = px[ys[j]:ys[j + 1], xs[i]:xs[i + 1]].mean(axis=(0, 1))
    c = small
    # age: contrast down, blacks lifted, highlights warm-magenta, shadows to cyan
    lum = c.mean(axis=2, keepdims=True)
    c = 0.12 + c * 0.78
    c = c + (1 - lum) * np.array([-0.035, 0.01, 0.03]) + lum * np.array([0.05, -0.02, 0.0])
    c = lum + (c - lum) * 0.72  # the dyes going
    # a sun-bleached corner (top right) and a soft vignette from the frame's mount
    yy, xx = np.mgrid[0:ih, 0:iw].astype(np.float32)
    u, v = xx / (iw - 1), yy / (ih - 1)
    corner = np.clip(1 - np.hypot((1 - u) * 1.3, (1 - v) * 1.0) / 0.55, 0, 1)[..., None]
    c = c * (1 - 0.45 * corner) + np.array([0.78, 0.8, 0.74]) * 0.45 * corner
    vig = (1 - 0.18 * (np.hypot(u - 0.5, v - 0.5) / 0.7) ** 2)[..., None]
    c = c * vig
    # a crease across the lower third, catching light along one side
    for i in range(iw):
        j = int(ih * 0.3 + (i - iw / 2) * 0.18)
        if 0 <= j < ih - 1:
            c[j, i] *= 0.9
            c[j + 1, i] = c[j + 1, i] * 0.9 + 0.1 * 0.85
    c = c + rng.normal(0, 0.012, c.shape).astype(np.float32)  # emulsion grain
    out = np.zeros((TH, TW, 3), np.float32)
    out[:] = np.array([0.86, 0.83, 0.75])  # the print's cream border, gone a little yellow
    out[BORDER[1]:BORDER[1] + ih, BORDER[0]:BORDER[0] + iw] = c
    out[:2, :] *= 0.93  # handled edges
    # 15-bit colour, ordered dither (one 32nd step)
    d = np.tile(bayer4(), (TH // 4, TW // 4))[..., None]
    out = np.clip(np.floor(np.clip(out, 0, 1) * 31 + 0.5 + d * 0.9) / 31, 0, 1)
    tex = bpy.data.images.new('T_AptPhoto_D', TW, TH, alpha=False)
    rgba = np.ones((TH, TW, 4), np.float32)
    rgba[:, :, :3] = out
    tex.pixels[:] = rgba.ravel()
    tex.filepath_raw = OUT
    tex.file_format = 'PNG'
    tex.save()
    print('wrote', OUT)


if __name__ == '__main__':
    build_scene()
    age_print()
