"""
nightkit: the taking (P.1, "The TV Night"): the tools the parents', the soul eater's and young
Leah's build scripts use to author the set piece's takes (the father seized and holding on to
the door frame, the mother brought down full length toward the closet, her last look, the drag;
the eater's two holds; Leah's hand over her mouth).

The people kit's takes are lists of (bone, armature-space axis, degrees). That is fine for a
stand or a sit and hopeless for a body on the floor reaching for a point in the room, so these
takes are authored the other way round: a pose function gives the trunk (pelvis, spine, neck)
as rotations, and a `post` step places the limbs on targets in the character's own frame
(metres; the character faces -Y, +X is their left, +Z up; the origin is the model's pivot
between the feet): two-bone reaches for the arms and legs (place_arm / place_leg), `aim` for a
face or a hand turned to a point, `roll` for a palm laid flat. The scene moves the model's root
(a body dragged over the boards is a root sliding: no foot plant is wanted), and keeps an
eater's hand on what it holds by reading both skeletons at runtime (src/scenes/flat/taking.ts),
so a take here only has to be right in its own frame.

    one_shot(ao, name, seconds, pose_fn, post)   keyed every frame, the last key the pose at
                                                 `seconds` (held by the game: Takes.play once)
    loop(ao, name, seconds, pose_fn, post)       keyed every `step` frames, the last key the
                                                 pose at 0

Unreal: each take is its own AnimStack in SK_<Name>.fbx like every other (peoplekit.finish);
the pairs (eater + parent) are two animation tracks on two actors in one Level Sequence, the
eater attached by a socket constraint to the bone it holds (docs/UNREAL_HANDOFF.md, P.1).
"""

import math

import bpy
from mathutils import Vector

import charkit as ck


def ease(u):
    u = min(1.0, max(0.0, u))
    return u * u * (3 - 2 * u)


def ramp(a, b, t):
    """0 before a, 1 after b, eased between."""
    if b <= a:
        return 1.0 if t >= b else 0.0
    return ease((t - a) / (b - a))


def bump(a, b, c, d, t):
    """0 -> 1 over a..b, held, 1 -> 0 over c..d."""
    return ramp(a, b, t) * (1.0 - ramp(c, d, t))


def lerp(a, b, k):
    return a + (b - a) * k


def vmix(a, b, k):
    return tuple(a[i] + (b[i] - a[i]) * k for i in range(3))


def turn_to(ao, bone, direction, k=1.0):
    """Turn a posed bone about its head so head-to-tail runs along `direction` (armature space), k of the way."""
    bpy.context.view_layer.update()
    pb = ao.pose.bones[bone]
    d = (pb.tail - pb.head).normalized()
    t = Vector(direction).normalized()
    axis = d.cross(t)
    if axis.length < 1e-6:
        return
    ang = math.degrees(math.acos(max(-1.0, min(1.0, d.dot(t))))) * k
    ck.pose_rotate(ao, bone, tuple(axis.normalized()), ang)


def place_limb(ao, upper, lower, target, pole):
    """Two-bone reach: the end of `lower` lands on `target`, the middle joint toward `pole` (a direction)."""
    bpy.context.view_layer.update()
    up = ao.pose.bones[upper]
    lo = ao.pose.bones[lower]
    S = up.head.copy()
    L1 = (up.tail - up.head).length
    L2 = (lo.tail - lo.head).length
    W = Vector(target)
    d_vec = W - S
    d = max(1e-4, min(d_vec.length, (L1 + L2) * 0.999))
    u = d_vec.normalized()
    a = (L1 * L1 - L2 * L2 + d * d) / (2 * d)
    h = math.sqrt(max(0.0, L1 * L1 - a * a))
    p = Vector(pole)
    p = p - u * p.dot(u)
    p = p.normalized() if p.length > 1e-6 else Vector((0, 0, -1))
    E = S + u * a + p * h
    turn_to(ao, upper, E - S)
    bpy.context.view_layer.update()
    turn_to(ao, lower, W - lo.head)
    bpy.context.view_layer.update()


def place_arm(ao, side, wrist, pole):
    place_limb(ao, f'upperarm_{side}', f'lowerarm_{side}', wrist, pole)


def place_leg(ao, side, ankle, pole=(0, -1, 0.2)):
    place_limb(ao, f'thigh_{side}', f'calf_{side}', ankle, pole)


def carried(ao, bone, rest_point):
    """A point given in the rest frame (armature space), where the posed bone carries it now."""
    bpy.context.view_layer.update()
    pb = ao.pose.bones[bone]
    return (pb.matrix @ pb.bone.matrix_local.inverted()) @ Vector(rest_point)


def carried_dir(ao, bone, rest_dir):
    bpy.context.view_layer.update()
    pb = ao.pose.bones[bone]
    return ((pb.matrix @ pb.bone.matrix_local.inverted()).to_3x3() @ Vector(rest_dir)).normalized()


def aim(ao, bone, rest_dir, direction, k=1.0):
    """Turn a bone about its head so the direction it carries (`rest_dir` at rest: a face's -Y) runs along `direction`."""
    d = carried_dir(ao, bone, rest_dir)
    t = Vector(direction).normalized()
    axis = d.cross(t)
    if axis.length < 1e-6:
        return
    ang = math.degrees(math.acos(max(-1.0, min(1.0, d.dot(t))))) * k
    ck.pose_rotate(ao, bone, tuple(axis.normalized()), ang)


def look_at(ao, point, k=1.0, neck=0.4):
    """The face (rest -Y) turned to a point in the character's frame: `neck` of the turn on the neck, the rest on the head."""
    bpy.context.view_layer.update()
    for bone, share in (('neck_01', neck), ('head', 1.0)):
        h = ao.pose.bones['head'].head
        aim(ao, bone, (0, -1, 0), Vector(point) - h, k * share)
        bpy.context.view_layer.update()


def roll(ao, bone, rest_normal, normal, k=1.0):
    """Roll a bone about its own line so the normal it carries (a palm's) lies as near `normal` as the line allows."""
    bpy.context.view_layer.update()
    pb = ao.pose.bones[bone]
    a = (pb.tail - pb.head).normalized()
    n = carried_dir(ao, bone, rest_normal)
    n = n - a * n.dot(a)
    t = Vector(normal)
    t = t - a * t.dot(a)
    if n.length < 1e-6 or t.length < 1e-6:
        return
    n.normalize()
    t.normalize()
    ang = math.degrees(math.atan2(a.dot(n.cross(t)), n.dot(t))) * k
    ck.pose_rotate(ao, bone, tuple(a), ang)


def hand(ao, side, direction, palm=None, k=1.0):
    """The hand's line (wrist to knuckles) along `direction`; `palm`: the way its palm faces."""
    turn_to(ao, f'hand_{side}', direction, k)
    if palm is not None:
        sx = 1.0 if side == 'l' else -1.0
        roll(ao, f'hand_{side}', (-sx, 0, 0), palm, k)


def foot(ao, side, direction, k=1.0):
    turn_to(ao, f'foot_{side}', direction, k)
    bpy.context.view_layer.update()
    turn_to(ao, f'ball_{side}', direction, k)


def one_shot(ao, name, seconds, pose_fn, post=None, skip=('jaw',), fps=30):
    """
    A one-shot take: keyed every frame from 0 to `seconds`, the last key the pose at `seconds`
    (charkit.key_idle wraps its last key to the first pose; this feeds it the real time).
    pose_fn(t) -> (rots, locs[, scales]); post(ao, t) places the limbs.
    """
    times = [f / fps for f in range(0, int(round(seconds * fps)) + 1)]
    it = iter(times)
    cur = [0.0]

    def pose(_t):
        cur[0] = next(it)
        return pose_fn(cur[0])
    return ck.key_idle(ao, name, seconds, fps, pose, step=1, skip=skip, post=(lambda a, _t: post(a, cur[0])) if post else None)


def loop(ao, name, seconds, pose_fn, post=None, step=2, skip=('jaw',), fps=30):
    """A looping take: the last key is the pose at 0."""
    return ck.key_idle(ao, name, seconds, fps, pose_fn, step=step, skip=skip,
                       post=(lambda a, t: post(a, t % seconds if t < seconds - 1e-6 else 0.0)) if post else None)


def preview(ao, action, times, prefix, center, dist=3.0, views=(('side', 90), ('threequarter', 35)), res=(480, 360), lens=50):
    """
    Preview stills of a take (art/previews/<prefix>_t<tenths>_<view>.png): frame `t` of `action`
    from each view, the camera on `center` (a floor take is not centred on the origin).
    """
    ck.assert_textures_resolve()
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 16
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = 'PNG'
    sc.world = sc.world or bpy.data.worlds.new('World')
    sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes.get('Background')
    bg.inputs[0].default_value = (0.05, 0.055, 0.06, 1)
    bg.inputs[1].default_value = 1.0
    cam_data = bpy.data.cameras.new('NightCam')
    cam_data.lens = lens
    cam = bpy.data.objects.new('NightCam', cam_data)
    sc.collection.objects.link(cam)
    sc.camera = cam
    key = bpy.data.lights.new('NightKey', 'AREA')
    key.energy = 160
    key.size = 2
    ko = bpy.data.objects.new('NightKey', key)
    sc.collection.objects.link(ko)
    rim = bpy.data.lights.new('NightRim', 'AREA')
    rim.energy = 90
    rim.color = (0.7, 0.9, 0.85)
    ro = bpy.data.objects.new('NightRim', rim)
    sc.collection.objects.link(ro)
    # a floor to read the contact against
    bpy.ops.mesh.primitive_plane_add(size=8, location=(center[0], center[1], -0.001))
    floor = bpy.context.active_object
    fm = bpy.data.materials.new('NightFloor')
    fm.diffuse_color = (0.12, 0.11, 0.1, 1)
    floor.data.materials.append(fm)
    C = Vector(center)
    old = ao.animation_data.action
    ao.animation_data.action = action
    out = []
    for t in times:
        sc.frame_set(int(round(t * sc.render.fps)))
        for name, deg in views:
            a = math.radians(deg)
            d = Vector((math.sin(a), -math.cos(a), 0))
            cam.location = C + d * dist + Vector((0, 0, 0.25))
            cam.rotation_euler = (C - cam.location).to_track_quat('-Z', 'Y').to_euler()
            ko.location = cam.location + Vector((0, 0, 1.6)) + d.cross(Vector((0, 0, 1))) * 1.2
            ko.rotation_euler = (C - ko.location).to_track_quat('-Z', 'Y').to_euler()
            ro.location = C + Vector((0, 0, 1.6)) - d * 2.0
            ro.rotation_euler = (C - ro.location).to_track_quat('-Z', 'Y').to_euler()
            sc.render.filepath = f'{prefix}_t{int(round(t * 10)):02d}_{name}.png'
            bpy.ops.render.render(write_still=True)
            out.append(sc.render.filepath)
    ao.animation_data.action = old
    sc.frame_set(0)
    for o in (cam, ko, ro, floor):
        bpy.data.objects.remove(o, do_unlink=True)
    return out
