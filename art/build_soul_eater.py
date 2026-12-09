"""
SK_SoulEater: the eater out of its disguise (asset id model.soul_eater): 2.6's unfolding behind
Leah in Depot 9, 2.7's chase.

    <blender python> art/build_soul_eater.py -- [no-previews]

It is the suited figure (art/build_suited_figure.py: the same coat, stocking hood, Halcyon units,
straps and battery, one atlas layout) drawn out: 2.19 m to the crown instead of 1.90, the legs a
fifth longer, the body a tenth longer and narrower, the arms stretched along their length by
more than a quarter (the hands hang past the knees, the fingers long), and a cold seam of light
down the front of the hood ("Its glowing seam splits", 2.7: the seam is the line the head opens
along). The mesh and the skeleton are the figure's warped by one function, so the rig keeps the
figure's bones (the UE5 Mannequin's names) at the eater's proportions.

Takes (30 fps):
  A_SoulEater_Idle    12 s loop: the figure's stillness, the head cocked further, a slow sway.
  A_SoulEater_Unfold  1.5 s one-shot: from folded on the floor (a deep crouch, knees out wide,
                      the body bent double with the chest unit facing the concrete, the hands
                      flat on the floor ahead of the feet, the head hanging) to standing at full
                      height in the idle's first pose: the legs push first, the spine unrolls
                      from the hips up, the hands leave the floor and drop to hang, the head
                      comes up last. Its end pose is A_SoulEater_Idle's first frame.

Writes (paths from the repository root):
  art/source/SK_SoulEater.blend
  art/textures/T_SoulEater_D.png
  art/export/unreal/SK_SoulEater.fbx
  public/assets/models/SK_SoulEater.glb
  art/previews/SK_SoulEater_{front,threequarter,side,back}.png, SK_SoulEater_Unfold_{t00,t05,t10}.png
Mesh names the game relies on: screen_front, screen_back (as on the figure), the body's
"_ps1baked" glow (setFigureGlow).
"""

import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib'))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
import charkit as ck  # noqa: E402
import peoplekit as pk  # noqa: E402
import build_suited_figure as sf  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAME = 'SoulEater'
FLAGS, KV = ck.parse_args(sys.argv)

LEG_K = 1.2        # the legs (and boots) taller by this
TORSO_K = 1.1      # everything above the hips
WIDTH_K = 0.86     # across (x)
DEPTH_K = 0.9      # front to back (y)
ARM_K = 0.28       # the arms (and hands) stretched along their length by this
HIP_Z = 0.98
ARM_GROUPS = ('upperarm', 'lowerarm', 'hand', 'index', 'middle', 'ring', 'pinky', 'thumb')
SHOULDER = Vector((0.19, 0.0, 1.50))
HAND_TIP = Vector((0.278, -0.038, 0.70))


def arm_dir(sx):
    s = Vector((SHOULDER.x * sx, SHOULDER.y, SHOULDER.z))
    return s, (Vector((HAND_TIP.x * sx, HAND_TIP.y, HAND_TIP.z)) - s).normalized()


def warp(p, arm_w=0.0):
    """The figure's point p (its rest frame) to the eater's."""
    p = Vector(p)
    if arm_w > 0.0:
        s, d = arm_dir(1 if p.x >= 0 else -1)
        p = p + d * max(0.0, (p - s).dot(d)) * ARM_K * arm_w
    z = p.z * LEG_K if p.z <= HIP_Z else HIP_Z * LEG_K + (p.z - HIP_Z) * TORSO_K
    return Vector((p.x * WIDTH_K, p.y * DEPTH_K, z))


def is_arm(name):
    return name.split('_')[0] in ARM_GROUPS


def warp_mesh(ob):
    arm_groups = {g.index for g in ob.vertex_groups if is_arm(g.name)}
    for v in ob.data.vertices:
        w = sum(g.weight for g in v.groups if g.group in arm_groups)
        v.co = warp(v.co, min(1.0, w))
    ob.data.update()


BONES = [(n, par, tuple(warp(h, 1.0 if is_arm(n) else 0.0)), tuple(warp(t, 1.0 if is_arm(n) else 0.0)), roll)
         for n, par, h, t, roll in sf.BONES]


def seam(b):
    """A thin raised seam down the hood's front centre line, from the crown knot to under the chin."""
    head = [(i, c) for i, (c, w) in enumerate(zip(b.co, b.w)) if w.get('head', 0) >= 0.9 * (sum(w.values()) or 1)]
    pts = []
    for k in range(9):
        z = 1.715 + k * 0.021
        near = [c for _i, c in head if abs(c.z - z) < 0.012 and abs(c.x) < 0.03]
        if not near:
            continue
        front = min(near, key=lambda c: c.y)
        pts.append((0.0, front.y - 0.003, z))
    nrm = [(0, -1, 0.15)] * len(pts)
    b.ribbon(pts, nrm, 0.012, 0.003, lambda p: {'head': 1.0}, sf.R_SEAM)
    return len(pts)


# ---------------------------------------------------------------------------
# takes
# ---------------------------------------------------------------------------

def idle_pose(t):
    rots, locs = sf.idle_pose(t)
    sway = math.sin(2 * math.pi * t / 12.0)
    rots = list(rots) + [
        ('spine_01', (0, 1, 0), 1.2 * sway),
        ('neck_01', (0, 1, 0), -5.0),
        ('head', (1, 0, 0), 6.0 + 1.5 * sway),
    ]
    return rots, locs


UNFOLD_SECONDS = 1.5
FOLD_DROP = 0.64          # the hips' drop when folded (m)
FOLD_SPREAD = 26.0        # knees out (deg)
FOLD_SPINE = (42.0, 32.0, 24.0)
FOLD_NECK = (28.0, 18.0)  # neck_01, head: hanging toward the floor
FLOOR_WRIST = (0.36, -0.86, 0.11)
ARM_POLE = (1.0, 0.1, 0.6)


def _ease(u):
    u = min(1.0, max(0.0, u))
    return u * u * (3 - 2 * u)


def _bone_len(name):
    for n, _p, h, t, _r in BONES:
        if n == name:
            return (Vector(t) - Vector(h)).length
    raise KeyError(name)


def _leg(drop):
    """Thigh, calf and foot angles (deg) that keep the ankle under the hip with the hips `drop` lower."""
    L1, L2 = _bone_len('thigh_l'), _bone_len('calf_l')
    hip = Vector(next(h for n, _p, h, _t, _r in BONES if n == 'thigh_l'))
    ank = Vector(next(t for n, _p, _h, t, _r in BONES if n == 'calf_l'))
    D = max(0.2, (hip.z - ank.z) - drop)
    ca = max(-1.0, min(1.0, (L1 * L1 + D * D - L2 * L2) / (2 * L1 * D)))
    a = math.acos(ca)
    g = math.asin(max(-1.0, min(1.0, L1 * math.sin(a) / L2)))
    return math.degrees(a), math.degrees(g)


def unfold_k(t):
    u = t / UNFOLD_SECONDS
    shiver = 0.0 if u > 0.1 else math.sin(u / 0.1 * math.pi) * 0.04
    return {
        'legs': _ease((u - 0.08) / 0.62),
        'spine_01': _ease((u - 0.2) / 0.5) - shiver,
        'spine_02': _ease((u - 0.28) / 0.5) - shiver,
        'spine_03': _ease((u - 0.36) / 0.48) - shiver,
        'arms': _ease((u - 0.3) / 0.55),
        'neck_01': _ease((u - 0.55) / 0.4),
        'head': _ease((u - 0.66) / 0.34),
    }


def unfold_pose(t):
    k = unfold_k(t)
    rots, locs = idle_pose(0.0)
    f = {n: 1.0 - v for n, v in k.items()}
    drop = FOLD_DROP * f['legs']
    a, g = _leg(drop)
    spread = FOLD_SPREAD * f['legs']
    pre = []
    for side, sx in (('l', 1.0), ('r', -1.0)):
        pre += [
            ('thigh_' + side, (0, 1, 0), sx * spread),
            ('thigh_' + side, (1, 0, 0), -a),
            ('calf_' + side, (1, 0, 0), a + g),
            ('foot_' + side, (1, 0, 0), -g),
            ('foot_' + side, (0, 1, 0), -sx * spread),
        ]
    fold = [
        ('spine_01', (1, 0, 0), FOLD_SPINE[0] * f['spine_01']),
        ('spine_02', (1, 0, 0), FOLD_SPINE[1] * f['spine_02']),
        ('spine_03', (1, 0, 0), FOLD_SPINE[2] * f['spine_03']),
        ('neck_01', (1, 0, 0), FOLD_NECK[0] * f['neck_01']),
        ('head', (1, 0, 0), FOLD_NECK[1] * f['head']),
    ]
    locs = dict(locs)
    locs['pelvis'] = (0.0, 0.04 * f['legs'], -drop)
    return pre + list(rots) + fold, locs


def unfold_arms(ao, t):
    """After unfold_pose: the wrists on the floor ahead of the feet, let go into the hang as `arms` runs to 1."""
    k = unfold_k(t)['arms']
    if k >= 0.999:
        return
    bpy.context.view_layer.update()
    for side, sx in (('l', 1.0), ('r', -1.0)):
        hang = ao.pose.bones[f'lowerarm_{side}'].tail.copy()
        floor = Vector((FLOOR_WRIST[0] * sx, FLOOR_WRIST[1], FLOOR_WRIST[2]))
        w = floor.lerp(hang, k)
        sf._place_arm(ao, side, tuple(w), (ARM_POLE[0] * sx, ARM_POLE[1], ARM_POLE[2]))
        bpy.context.view_layer.update()
        # the hand lies flat on the floor, pointing ahead, until it lifts
        sf._turn_to(ao, f'hand_{side}', Vector((0.15 * sx, -1.0, -0.25)), 1.0 - k)


# ---------------------------------------------------------------------------

def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = 'METRIC'
    sc.unit_settings.scale_length = 1.0

    b = ck.Builder()
    sf.build_body(b)
    front, back, zc_f, zc_b = sf.build_rig(b)
    n_seam = seam(b)
    body = b.to_object('SK_SoulEater', sharp_angle=55)
    scr_f = pk.suit_screen('screen_front', sf.UNITS['front'])
    scr_b = pk.suit_screen('screen_back', sf.UNITS['back'])

    tex_path = os.path.join(ROOT, 'art/textures/T_SoulEater_D.png')
    img = sf.paint(tex_path, 'T_SoulEater_D', seam=True)
    mat = ck.make_material('M_SoulEater', img)
    body.data.materials.append(mat)
    for o, nm in ((scr_f, 'M_Screen_Front'), (scr_b, 'M_Screen_Back')):
        o.data.materials.append(pk.screen_material(nm))

    # light baked in the figure's frame (its constants), then the warp to the eater's proportions
    ck.bake_ao_vertex_colors(body, samples=48, distance=0.3, strength=0.85, lift=0.1)
    ck.multiply_vertex_colors(body, lambda co, n: 0.6 + 0.4 * min(1.0, max(0.0, co.z / 1.0)) ** 0.5)
    sf.bake_screen_light(body, zc_f, front)
    for o in (body, scr_f, scr_b):
        warp_mesh(o)

    ao = ck.make_armature(BONES)
    ck.bind([body, scr_f, scr_b], ao)
    ck.rebind_rest(ao, [body, scr_f, scr_b], [('upperarm_l', (0, 1, 0), -sf.A_POSE), ('upperarm_r', (0, 1, 0), sf.A_POSE)])
    idle = ck.key_idle(ao, 'A_SoulEater_Idle', 12.0, 30, idle_pose, step=3, skip=('head',))
    unfold = sf.key_once(ao, 'A_SoulEater_Unfold', UNFOLD_SECONDS, 30, unfold_pose, post=unfold_arms)
    clear = ck.assert_hands_clear(ao, body, [scr_f, scr_b], [idle, unfold])
    print(f'[{NAME}] hands clear of the screens: {clear}')
    ao.animation_data.action = idle
    sc.frame_start, sc.frame_end = 0, int(round(12.0 * 30))

    hb = max((body.matrix_world @ v.co).z for v in body.data.vertices)
    tris = ck.tri_count(body) + ck.tri_count(scr_f) + ck.tri_count(scr_b)
    print(f'[{NAME}] height {hb:.3f} m, seam {n_seam} points; triangles: body {ck.tri_count(body)}, total {tris}')
    assert tris < 3000, tris

    objs = [ao, body, scr_f, scr_b]
    os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
    ck.export_glb(os.path.join(ROOT, 'public/assets/models/SK_SoulEater.glb'), objs)
    takes = pk.export_fbx_takes(os.path.join(ROOT, 'art/export/unreal/SK_SoulEater.fbx'), objs, ao, [idle, unfold])
    pk.assert_takes(os.path.join(ROOT, 'art/export/unreal/SK_SoulEater.fbx'), ['A_SoulEater_Idle', 'A_SoulEater_Unfold'])
    print(f'[{NAME}] FBX takes: {takes}')
    img.filepath = '//../textures/T_SoulEater_D.png'
    ck.save_blend(os.path.join(ROOT, 'art/source/SK_SoulEater.blend'))
    img.filepath = tex_path
    if 'no-previews' not in FLAGS:
        sc.frame_set(0)
        ck.render_turnaround(1.25, 2.2, os.path.join(ROOT, 'art/previews/SK_SoulEater'), dist=4.0)
        ao.animation_data.action = unfold
        for tt in (0.0, 0.5, 1.0):
            sc.frame_set(int(round(tt * 30)))
            ck.render_turnaround(0.9, 2.2, os.path.join(ROOT, f'art/previews/SK_SoulEater_Unfold_t{int(tt * 10):02d}'), dist=4.0,
                                 views=[('threequarter', 50)])
        ao.animation_data.action = idle
        sc.frame_set(0)
    print(f'[{NAME}] done')


if __name__ == '__main__':
    main()
