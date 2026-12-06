"""
T_AptPhoto_D: the photograph of Leah's parents in its frame by her front door (1.1,
SM_Apt_PhotoFrame's print; the 1_1_photo cutscene and the leave cutscene hold on it).

    <blender python> art/sets/build_apartment_photo.py [--preview]

Rendered from the real cast, so the faces on her wall are the faces of P.1: SK_Father,
SK_Mother and SK_LeahYoung (art/source/*.blend) on a shingle beach on a bright summer
afternoon, the summer before the first attack. A snapshot, not a line-up: the cast's idle
takes give the breathing stance, then each body is posed for the picture (charkit
pose_rotate for the lean, the heads and a squint into the sun; two-bone IK constraints for
the arms, a damped track laying a hand over a shoulder): each parent's near arm round the
other's waist (behind them: only the sleeves show), each free hand resting on one of the
girl's shoulders, the girl in front between them with her hands together round a shell, her
face clear. The father's chest set (the night-of-the-attack rig built into his mesh) is cut
away, since the picture was taken before anyone strapped a screen on.

Cycles, CPU, a small render: the source is 256 x 512 with a 1.38 pixel aspect (power of
two, the print's 0.69 aspect; art/textures/hires/T_AptPhoto_D.png, the convention for
sources), then aged like a twenty-year-old drugstore print: faded blacks, warm highlights
going magenta, cyan shadows, a sun-bleached corner, a crease, the lab's orange date stamp,
the print's cream border; quantised to 15-bit colour with an ordered dither and squeezed to
64 x 128 (power of two; the texels are drawn 1.38 wide on the print, as PS1 textures often
were). --preview renders fast (few samples) for framing.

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
SRC = os.path.join(TEX, 'hires', 'T_AptPhoto_D.png')
W, H = 256, 512  # the render: power of two, pixels 1.38 wide (the print's aspect, 0.69)
PIXEL_ASPECT = 1.38
TW, TH = 64, 128  # the texture
BORDER = (3, 4)  # the print's white border in texels (x, y)
DATE_STAMP = '7 21'  # month, day: the camera's own stamp (the year is not printed)
DIGITS = {  # 3 x 5, top row first
    '1': ('010', '110', '010', '010', '111'), '2': ('111', '001', '111', '100', '111'),
    '7': ('111', '001', '010', '010', '010'),
}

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


def static_pose(arm, take, frame):
    """Hold the take's pose at `frame` as the armature's own pose (the action removed), so
    the picture's pose can be built on top of the idle's breathing stance."""
    sc = bpy.context.scene
    sc.frame_set(frame)
    bpy.context.view_layer.update()
    basis = {pb.name: (pb.location.copy(), pb.rotation_quaternion.copy(), pb.scale.copy()) for pb in arm.pose.bones}
    arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        pb.location, pb.rotation_quaternion, pb.scale = basis[pb.name]
    bpy.context.view_layer.update()


def empty(name, at):
    e = bpy.data.objects.new(name, None)
    e.location = Vector(at)
    bpy.context.scene.collection.objects.link(e)
    return e


def reach(arm, side, target, pole, roll=0.0):
    """A two-bone IK on the arm: the wrist at `target`, the elbow toward `pole` (world)."""
    pb = arm.pose.bones[f'lowerarm_{side}']
    c = pb.constraints.new('IK')
    c.target = empty(f'{arm.name}_{side}_ik', target)
    c.pole_target = empty(f'{arm.name}_{side}_pole', pole)
    c.pole_angle = math.radians(roll)
    c.chain_count = 2
    c.use_stretch = False


def lids(arm, k):
    """Upper lids: 1 shut .. 0.16 the idle's open; a squint is about half."""
    for s in ('l', 'r'):
        arm.pose.bones[f'eyelid_upper_{s}'].scale = (1, k, 1)


def pose_family(fa, mo, le):
    """The snapshot's pose, world positions in metres (camera at -Y looking +Y)."""
    import charkit as ck
    R = ck.pose_rotate
    # him: leaning in to her, head tipped toward hers, a smile into the sun
    R(fa, 'spine_02', (0, 1, 0), 3)
    R(fa, 'spine_03', (0, 1, 0), 3)
    R(fa, 'neck_01', (0, 1, 0), 5)
    R(fa, 'head', (0, 1, 0), 6)
    R(fa, 'head', (1, 0, 0), -4)
    R(fa, 'head', (0, 0, 1), 6)
    lids(fa, 0.5)
    # her: turned in to him, her head on his shoulder's side, chin down a little
    R(mo, 'spine_02', (0, 1, 0), -4)
    R(mo, 'spine_03', (0, 1, 0), -4)
    R(mo, 'neck_01', (0, 1, 0), -8)
    R(mo, 'head', (0, 1, 0), -7)
    R(mo, 'head', (1, 0, 0), 3)
    lids(mo, 0.55)
    # the girl: weight on one hip, chin up into the sun, grinning, squinting hard
    R(le, 'pelvis', (0, 1, 0), 3)
    R(le, 'spine_02', (0, 1, 0), -4)
    R(le, 'neck_01', (0, 1, 0), 5)
    R(le, 'head', (1, 0, 0), -9)
    R(le, 'head', (0, 0, 1), -8)
    lids(le, 0.62)
    R(le, 'jaw', (1, 0, 0), -7)  # mid-laugh
    bpy.context.view_layer.update()
    # Every wrist target is inside the arm's reach (upper + lower arm; the round-6 pose asked
    # for more and the solver left arms stuck out straight: ART/FEEL r6, "a stiff rest pose"),
    # and every arm that goes round someone goes BEHIND them (the elbow's pole behind the pair),
    # so no forearm crosses a body or a face. Shoulders, for reference (world, after the idle):
    # father l (-0.08, 0.03, 1.47), r (-0.44, 0.1, 1.47), reach 0.53; mother l (0.36, 0.0, 1.35),
    # r (0.06, -0.08, 1.35), reach 0.48; the girl's shoulders at z 1.04, reach 0.40.
    # his left arm round her waist, the hand lost behind her (only the sleeve shows)
    reach(fa, 'l', (0.2, 0.14, 1.04), (-0.05, 0.6, 1.2))
    # her right arm round his waist, the same
    reach(mo, 'r', (-0.24, 0.22, 1.0), (0.0, 0.6, 1.1))
    # her left hand resting on the girl's shoulder, the elbow out at her side
    reach(mo, 'l', (0.16, -0.3, 1.14), (0.75, 0.05, 1.0))
    # his right hand on the girl's other shoulder, his arm angled down past her
    reach(fa, 'r', (-0.21, -0.31, 1.15), (-0.8, 0.1, 1.05))
    # the girl's hands together in front of her, a shell held in both (her elbows at her sides)
    reach(le, 'r', (-0.06, -0.5, 0.8), (-0.45, -0.25, 0.85))
    reach(le, 'l', (-0.01, -0.5, 0.79), (0.4, -0.25, 0.85))
    bpy.context.view_layer.update()
    # the hands on her shoulders lie over them, fingers toward her neck (not hanging past them)
    point(fa, 'hand_r', (-0.09, -0.37, 1.03))
    point(mo, 'hand_l', (0.03, -0.37, 1.03))
    bpy.context.view_layer.update()


def point(arm, bone, at):
    """Turn a hand so its fingers point at `at` (world): a damped track after the arm's IK."""
    c = arm.pose.bones[bone].constraints.new('DAMPED_TRACK')
    c.target = empty(f'{arm.name}_{bone}_aim', at)
    c.track_axis = 'TRACK_Y'


def build_scene(preview=False):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    import sys
    sys.path.insert(0, os.path.join(ROOT, 'art', 'lib'))
    import castkit as cs  # noqa: E402
    misc = cs.R_MISC
    sc = bpy.context.scene
    # the family: him on the left, her on the right turned in to him, the girl in front between them
    fa, fm = load_character('SK_Father', 'A_Father_Idle', (-0.26, 0.08, 0), -12)
    mo, mm = load_character('SK_Mother', 'A_Mother_Idle', (0.2, -0.03, 0), 16)
    le, lm = load_character('SK_LeahYoung', 'A_LeahYoung_Idle', (-0.04, -0.36, 0), 6)
    for arm, take in ((fa, 'A_Father_Idle'), (mo, 'A_Mother_Idle'), (le, 'A_LeahYoung_Idle')):
        static_pose(arm, take, 40)
    pose_family(fa, mo, le)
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
    # the beach: grey shingle, warm sand, a blue-green sea under a hazy summer sky
    plane('Shingle', (40, 40), (0, 8, 0), flat_material('M_Shingle', (0.42, 0.37, 0.3)))
    plane('Sand', (40, 6), (0, 6.5, 0.003), flat_material('M_Sand', (0.62, 0.53, 0.38)))
    plane('Sea', (200, 120), (0, 69, 0.01), flat_material('M_Sea', (0.12, 0.25, 0.3), 0.35))
    plane('Surf', (60, 0.6), (0, 9.2, 0.012), flat_material('M_Surf', (0.75, 0.76, 0.72)))
    # a breakwater's posts running out on the right, a windbreak's stripes behind her
    post_m = flat_material('M_Post', (0.24, 0.18, 0.13))
    for i in range(7):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(2.2 + i * 0.9, 7.5 + i * 2.6, 0.35))
        o = bpy.context.active_object
        o.scale = (0.12, 0.12, 0.7 + 0.1 * (i % 2))
        o.data.materials.append(post_m)
    for i, col in enumerate(((0.46, 0.17, 0.13), (0.72, 0.68, 0.56)) * 3):
        plane(f'Windbreak{i}', (0.5, 0.9), (1.6 + i * 0.5, 5.2, 0.45), flat_material(f'M_Wb{i}', col), rot=(math.radians(90), 0, math.radians(-8)))
    world = bpy.data.worlds.new('Sky')
    sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get('Background')
    bg.inputs['Color'].default_value = (0.5, 0.64, 0.78, 1)
    bg.inputs['Strength'].default_value = 0.9
    # the sun low over the photographer's left shoulder: they squint into it
    sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN'))
    sun.data.energy = 4.2
    sun.data.angle = math.radians(6)
    sun.data.color = (1.0, 0.88, 0.7)
    sun.rotation_euler = (math.radians(62), 0, math.radians(-30))
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam'))
    # a snapshot from a little below their eyes, close: the adults cut at the hips
    cam.location = (0.02, -2.75, 1.34)
    cam.rotation_euler = (math.radians(87.5), 0, math.radians(0.6))
    cam.data.sensor_fit = 'VERTICAL'
    cam.data.angle = math.radians(27)
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 12 if preview else 64
    sc.cycles.use_denoising = False
    sc.render.resolution_x, sc.render.resolution_y = W, H
    sc.render.pixel_aspect_x = PIXEL_ASPECT
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'Standard'
    sc.render.image_settings.file_format = 'PNG'
    sc.render.filepath = SRC
    os.makedirs(os.path.dirname(SRC), exist_ok=True)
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
    c = 0.08 + c * 0.88
    c = c + (1 - lum) * np.array([-0.03, 0.01, 0.03]) + lum * np.array([0.06, -0.01, -0.03])
    c = lum + (c - lum) * 0.82  # the dyes going
    c = c * np.array([1.07, 0.99, 0.86])  # the yellow dye outlives the others: a warm summer cast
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
    # the lab's date stamp, bottom right, in the camera's orange seven-segment digits
    # (rows bottom-up here: row 0 is the print's bottom edge)
    x = iw - 2 - len(DATE_STAMP) * 4 + 1
    for ch in DATE_STAMP:
        rows = DIGITS.get(ch)
        if rows:
            for r, bits in enumerate(rows):
                for k, on in enumerate(bits):
                    if on == '1':
                        j, i = 2 + (4 - r), x + k
                        c[j, i] = c[j, i] * 0.35 + np.array([0.98, 0.5, 0.16]) * 0.75
        x += 4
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
    import sys
    build_scene(preview='--preview' in sys.argv)
    age_print()
