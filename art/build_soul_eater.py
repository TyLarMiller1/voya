"""
SK_SoulEater: the eater out of its disguise (asset id model.soul_eater): 2.6's unfolding behind
Leah in Depot 9, 2.7's chase.

    <blender python> art/build_soul_eater.py -- [no-previews]

Its body is a generated creature (art/source/ai/README.md has the provenance: an open
text-to-image model drew the concept, an open image-to-3D model turned it into the raw scan
art/source/ai/soul_eater_body.ply). This script fits that scan to the eater's skeleton
(art/lib/meshfit.py: the scan's joints are landmarks in soul_eater_body.json, the scan is skinned
to a skeleton through them and posed onto the eater's rest bones, thinned along each bone by
`radial`), cuts its head and hands off for the authored ones, caps, symmetrises, decimates it
to the budget left by the fixed parts, unwraps it and bakes the concept picture onto it by
projection (T_SoulEater_D: 512 source in art/textures/hires/, 256 shipped). The result is a
gaunt, eyeless, ribbed grey thing with arms past its knees, no coat (owner, Phase 8: the old
eater read as a tall man in a coat).

The rest is the suited figure (art/build_suited_figure.py) drawn out, as before: the skeleton
(the UE5 Mannequin's names) at the eater's proportions, 2.21 m to the crown; the long-fingered
hands (painted as skin), the face's peel, the maw and its teeth rings. The head is sculpted here
(build_head: a gaunt, lopsided, eyeless skull with the skin shrunk onto it, a seam down its face
that is a fanged mouth with a cold light deep in it: "Its glowing seam splits", 2.7, the line the
head opens along); the Halcyon chest rig (`suit`, `screen_front`/`screen_back`) is kept as an optional
part, hidden wherever the eater shows itself.

Takes (30 fps):
  A_SoulEater_Idle    12 s loop: the figure's stillness, the head cocked further, a slow sway.
  A_SoulEater_Unfold  1.5 s one-shot: from folded on the floor (a deep crouch, knees out wide,
                      the body bent double with the chest unit facing the concrete, the hands
                      flat on the floor ahead of the feet, the head hanging) to standing at full
                      height in the idle's first pose: the legs push first, the spine unrolls
                      from the hips up, the hands leave the floor and drop to hang, the head
                      comes up last. Its end pose is A_SoulEater_Idle's first frame.
  A_SoulEater_Loom    6 s loop (2.7: Leah down on her back under it): bent over a person on the
                      ground from the hips, the spine and neck curled down, the face ~1.3 m up and
                      ~0.55 m in front of its feet (her chest's height on the pavement plus a
                      metre), the long arms hanging down either side of her, the hands open and
                      turned in; a slow breathing sway, the head drifting.
  A_SoulEater_PeelOpen 4 s one-shot from the Loom's first pose: the head opens along the seam.
                      The two halves of the hood (`peel`, bones head_peel_l / head_peel_r: vertical
                      hinges at the back of the head) swing back PEEL_OPEN degrees and curl, the
                      inner petals (`maw`, head_peel_inner_0..3) open behind them in a second
                      layer, the head swells HEAD_GROW; the throat and its rings of teeth show,
                      lit from inside. Its last frame is held.

  A_SoulEater_Lift    1.8 s one-shot from the Loom's first pose (2.7's ending): its hands go down
                      onto her where she lies, then it straightens to its full height and hauls
                      her up with it: the wrists end HOLD_WRIST (round her upper arms), her face
                      held a foot in front of its own. Its last frame is held.
  A_SoulEater_LiftPeel 2.6 s one-shot from the Lift's last pose: the head opens along the seam in
                      her face (the PeelOpen's petals, swell and quiver), the head pushed at her.
                      Its last frame is held (the side close-up).

The pursuit (2.7's chase; src/chase/gaitLogic.ts plays them by its ground speed, so the stride
matches the ground: the numbers there, EATER_GAIT, are this script's report_chase):
  A_SoulEater_Run     0.8 s loop, in place: long loping strides (3.35 m a cycle at 4.18 m/s),
                      the legs from CMU motion capture (art/mocap/cmu/09_05.bvh, a run: half a
                      cycle mirrored into a whole one, scaled to the eater's legs and stretched by
                      RUN_STRIDE_K, read by art/lib/mocapkit.py; the IK places the ankles on the
                      captured tracks, so the contacts are the capture's), the torso pitched
                      forward (RUN_LEAN), a hitch in the right stride and a twitch, the long arms
                      trailing wide and swinging, the head held level and locked forward while the
                      body jerks under it.
  A_SoulEater_Gallop  0.6 s loop, in place, on all fours (3.48 m a cycle at 5.8 m/s): hind legs
                      then hands, a rotary gallop (GALLOP_FALLS), the spine flexing, the head low
                      and level: fast and wrong. Hand-keyed (the CMU set holds no fast quadruped).
  A_SoulEater_Swipe   0.9 s one-shot: a lunge and a raking swipe of the right arm across, the left
                      reaching after it; the strike at SWIPE_STRIKE (0.32 s, ChaseMind's
                      chaseLungeStrike), the follow-through and the recovery.
  A_SoulEater_Shriek  1.2 s one-shot keying only the head's petals (PEEL_BONES): the seam splits
                      and closes mid-stride, laid over the run or the gallop.
  A_SoulEater_Pounce, A_SoulEater_Scrabble, A_SoulEater_Rise: 2.7's lunge as a body (the gather
                      and leap, down clawing on the road, back up onto all fours); see their block.
P.1's closet: A_SoulEater_DoorPeer, DoorTilt, DoorWithdraw (it leans in from standing) and
  A_SoulEater_BackAway 1.3 s loop, in place: a backward walk at 1.1 m/s, bowed, the face kept ahead.
Motion capture credit (art/mocap/cmu/README.md): The data used in this project was obtained from
mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.

The suit is a part of its own (`suit`: the two Halcyon units' cases, the straps, the cinch, the
battery; `screen_front` / `screen_back` its glass): P.1's eaters, eighteen years before the suits
were sold, are shown without it (src/scenes/p1.ts hides the three meshes).

The head's opening (2.7):
  peel       the face, split from the head along the seam (x = 0, between PEEL_Z): two
             halves, double-sided (M_SoulEater_Peel), the inside dark flesh.
  maw        the throat (a near-black funnel into the head), the gums, three rings of jagged
             bone-white teeth (16, 13, 10, filling the hole's width, tips swept round into a
             spiral, TOOTH_JAG / TOOTH_SWEEP) on bones teeth_ring_0..2 (parent head; local +Y out of the face: the runtime
             spins them about it, no take keys them), four inner petals; double-sided
             (M_SoulEater_Maw, T_SoulEaterMaw_D: teeth, gum, flesh, throat).
  maw_glow   a 10-triangle disc deep in the throat at GLOW_Y (GLOW_SCALE of the rim: a small hot core), its own light baked in
             (`_ps1baked`: setFigureGlow lights it with the screens); the maw's vertex colours
             carry the light falling from it (bright at the throat, dark at the lips).

Writes (paths from the repository root):
  art/source/SK_SoulEater.blend
  art/textures/T_SoulEater_D.png, art/textures/T_SoulEaterMaw_D.png
  art/export/unreal/SK_SoulEater.fbx
  public/assets/models/SK_SoulEater.glb
  art/previews/SK_SoulEater_{front,threequarter,side,back}.png, SK_SoulEater_Unfold_{t00,t05,t10}.png,
  SK_SoulEater_Loom_{side,threequarter}.png, SK_SoulEater_PeelOpen_{t10,t20,t40}.png
Mesh names the game relies on: suit, screen_front, screen_back (as on the figure), the body's
"_ps1baked" glow (setFigureGlow), peel, maw, maw_glow. Bones: the figure's, plus head_peel_l/r,
head_peel_inner_0..3, teeth_ring_0..2. Under 3,000 triangles in all.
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
import nightkit as nk  # noqa: E402
import meshfit as mf  # noqa: E402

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


# ---------------------------------------------------------------------------
# the body: generated (art/source/ai/, see its README and soul_eater_body.json)
# ---------------------------------------------------------------------------
# The eater's flesh is an image-to-3D reconstruction of a generated concept picture: a starved,
# too-long thing with skin pulled over its ribs. meshfit turns the raw scan into a body on the
# eater's skeleton (its landmark joints in the fit table, weights by bone distance, each bone's
# segment turned onto the eater's, stretched to its length and thinned `radial` across it),
# symmetric, decimated to the budget, unwrapped into the lower half of the atlas and painted by
# projecting the concept picture back through the scan. Not taken from it: the head (sculpted
# by build_head below, with its seam and the opening the ending peels: the peel, the maw, the
# teeth rings) and the hands (the long fingers P.1's door grip and the menace layer
# need); the generated body is cut at the neck and the wrists and closed there.

AI_DIR = os.path.join(ROOT, 'art/source/ai')
AI_FIT = os.path.join(AI_DIR, 'soul_eater_body.json')
AI_RECT = (0, 0, 256, 128)           # the generated body's UVs: the atlas's lower half (256 px atlas, y up)
SKIN_CONTRAST = 1.9                   # the projected picture's relief about its mean
SKIN_LIFT = 0.34                     # the skin's mean relief luminance (skin_tone's units: a dark, bruised grey that still reads)
AI_NECK_CUT = 1.872                  # the scan cut flat across the neck here (its ragged skull and jaw go): the head's neck runs down into it
SUIT_TRIS = 48                       # the hidden rig decimated to this (it is never shown: eaterBare, P.1)
BODY_BONES = ('pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head',
              'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'thigh_l', 'calf_l', 'foot_l', 'ball_l',
              'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r', 'thigh_r', 'calf_r', 'foot_r', 'ball_r')


def load_fit():
    import json
    with open(AI_FIT) as f:
        return json.load(f)


def ai_bones(fit):
    """The scan's landmark skeleton, in the eater's bone names: (name, parent, head, tail)."""
    sc, off = fit.get('scale', 1.0), Vector(fit.get('offset', (0, 0, 0)))
    J = {k: Vector(v) * sc + off for k, v in fit['joints'].items()}
    # the spine split between the pelvis and the neck at the eater's own proportions
    eb = {n: (Vector(h), Vector(t)) for n, _p, h, t, _r in BONES}
    z0, z1 = eb['pelvis'][0].z, eb['neck_01'][0].z
    frac = {n: (eb[n][0].z - z0) / (z1 - z0) for n in ('spine_01', 'spine_02', 'spine_03')}
    sp = {n: J['pelvis'].lerp(J['neck'], frac[n]) for n in frac}
    out = [('pelvis', None, J['pelvis'], sp['spine_01']),
           ('spine_01', 'pelvis', sp['spine_01'], sp['spine_02']),
           ('spine_02', 'spine_01', sp['spine_02'], sp['spine_03']),
           ('spine_03', 'spine_02', sp['spine_03'], J['neck']),
           ('neck_01', 'spine_03', J['neck'], J['skull']),
           ('head', 'neck_01', J['skull'], J['crown'])]
    for s in ('l', 'r'):
        out += [(f'clavicle_{s}', 'spine_03', J['neck'].lerp(J[f'shoulder_{s}'], 0.12), J[f'shoulder_{s}']),
                (f'upperarm_{s}', f'clavicle_{s}', J[f'shoulder_{s}'], J[f'elbow_{s}']),
                (f'lowerarm_{s}', f'upperarm_{s}', J[f'elbow_{s}'], J[f'wrist_{s}']),
                (f'hand_{s}', f'lowerarm_{s}', J[f'wrist_{s}'], J[f'fingertip_{s}']),
                (f'thigh_{s}', 'pelvis', J[f'hip_{s}'], J[f'knee_{s}']),
                (f'calf_{s}', f'thigh_{s}', J[f'knee_{s}'], J[f'ankle_{s}']),
                (f'foot_{s}', f'calf_{s}', J[f'ankle_{s}'], J[f'ball_{s}']),
                (f'ball_{s}', f'foot_{s}', J[f'ball_{s}'], J[f'toe_{s}'])]
    return out


def eater_rest():
    """The eater's own bones (pre-rebind, arms hanging): {name: (head, tail)}; the hand's tail at the
    fingertips' reach (the scan's hand bone runs wrist to fingertip)."""
    eb = {n: (Vector(h), Vector(t)) for n, _p, h, t, _r in BONES}
    return {n: eb[n] for n in BODY_BONES}


def build_ai_body(fit):
    """The generated body, fitted, weighted, cut, closed and decimated: (low, high) objects."""
    raw = mf.import_ply(os.path.join(AI_DIR, fit['mesh']), 'ai_body_high')
    me = raw.data
    for a in list(me.color_attributes):
        me.color_attributes.remove(a)
    mf.orient(raw, [tuple(a) for a in fit['axes']], fit.get('scale', 1.0), fit.get('offset', (0, 0, 0)))
    xs = [v.co.x for v in me.vertices]
    zs = [v.co.z for v in me.vertices]
    front = (min(xs), max(xs), min(zs), max(zs))   # the scan's front view, floor disc and all, as the picture frames it
    floor = fit['floor_z'] * fit.get('scale', 1.0) + fit.get('offset', (0, 0, 0))[2]
    crumbs = mf.keep_largest(raw, reject=lambda c: c.z < floor)
    src = ai_bones(fit)
    mf.skin_weights(raw, [(n, p, h, t) for n, p, h, t in src], falloff=fit.get('falloff', 0.6), smooth=fit.get('smooth', 4))
    dst = eater_rest()
    radial = {n: fit['radial'].get(n.rsplit('_', 1)[0] if n[-2:] in ('_l', '_r') else n, 1.0) for n in dst}
    mf.fit_to_skeleton(raw, {n: (h, t) for n, _p, h, t in src}, dst, radial)
    # the head and the hands are the authored ones: cut the scan at the skull and the wrists
    mf.delete_where(raw, lambda v, w: w.get('head', 0) > 0.5 or v.co.z > AI_NECK_CUT or w.get('hand_l', 0) > 0.5 or w.get('hand_r', 0) > 0.5)
    mf.cap_holes(raw)
    mf.symmetrize(raw)
    # the mirrored half carries the other side's groups: flipped to its own
    mf.mirror_groups(raw)
    high = raw
    low = high.copy()
    low.data = high.data.copy()
    low.name = low.data.name = 'ai_body'
    bpy.context.scene.collection.objects.link(low)
    print(f'[{NAME}] generated body: {len(me.vertices)} vertices fitted ({crumbs} islands in the scan)')
    return low, high, front


def finish_ai_body(low, high, target):
    tris = mf.decimate(low, target)
    for nm in ('raw_co', 'raw_no'):
        attr = low.data.attributes.get(nm)
        if attr:
            low.data.attributes.remove(attr)
    for p in low.data.polygons:
        p.use_smooth = True
    mf.unwrap(low, AI_RECT)
    print(f'[{NAME}] generated body decimated to {tris} triangles')
    return tris


def bake_creature_light(ob):
    """
    `_ps1baked` for the bare body (setFigureGlow / the chase's eaterGlow scale it): its own cold
    seam light falling from the head down over the collarbones, the ribs' fronts and the tops of
    the long arms, and a thin cold rim on the shoulders' tops and the outline from behind and
    above. The flanks and the back stay dark: lit from its head, never from a chest screen.
    """
    me = ob.data
    at = me.attributes.get('_ps1baked') or me.attributes.new('_ps1baked', 'FLOAT_VECTOR', 'POINT')
    E = Vector((0.0, -0.16, 1.96))
    for i, v in enumerate(me.vertices):
        p, n = v.co, v.normal
        dv = E - p
        d2 = dv.length_squared
        facing = max(0.0, dv.normalized().dot(n))
        glow = min(2.2, 0.09 * facing * facing / (d2 + 0.06))
        glow *= min(1.0, max(0.0, (p.z - 0.9) / 0.6))
        up = max(0.0, n.z)
        side = max(0.0, abs(n.x) - 0.55) / 0.45
        backn = max(0.0, n.y)
        high = min(1.0, max(0.0, (p.z - 1.1) / 0.3))
        rim = high * (0.5 * up * up + 0.3 * side * side * (0.35 + 0.65 * backn) + 0.06 * backn)
        at.data[i].vector = (glow * 0.55 + rim * 0.42, glow * 0.78 + rim * 0.62, glow * 0.9 + rim * 0.58)


def keep_hands(body):
    """Strip the figure's body to the hands (the long fingers): the head is sculpted (build_head)."""
    gname = {g.index: g.name for g in body.vertex_groups}
    hands = ('hand_', 'index_', 'middle_', 'ring_', 'pinky_', 'thumb_')

    def keep_v(v):
        w = {gname[g.group]: g.weight for g in v.groups}
        tot = sum(w.values()) or 1.0
        return sum(x for k, x in w.items() if k.startswith(hands)) / tot >= 0.99
    keep = [keep_v(v) for v in body.data.vertices]
    mf.delete_where(body, lambda v, _w: not keep[v.index])


def remap_suit_uvs(suit):
    """Every UV of the hidden rig into SUIT_RECT (the lower half of the atlas is the generated
    body's, the housing's old square the head's): the housing's square (x, y >= 128) into its top
    half, the straps, metal and battery (x >= 192, y < 128) into its bottom half; paint_eater lays
    the figure's paint there shrunk to match. The rig is never shown (eaterBare, P.1)."""
    uv = suit.data.uv_layers.active.data
    sx0, sy0, sx1, sy1 = SUIT_RECT
    ym = (sy0 + sy1) / 2
    seen = {'housing': 0, 'straps': 0, 'other': 0}
    for lp in uv:
        x, y = lp.uv[0] * 256, lp.uv[1] * 256
        if y >= 128 and x >= 128:
            lp.uv = ((sx0 + (x - 128) / 128 * (sx1 - sx0) * 0.999) / 256, (ym + (y - 128) / 128 * (sy1 - ym) * 0.999) / 256)
            seen['housing'] += 1
        elif y < 128 and x >= 192:
            lp.uv = ((sx0 + (x - 192) / 64 * (sx1 - sx0) * 0.999) / 256, (sy0 + y / 128 * (ym - sy0) * 0.999) / 256)
            seen['straps'] += 1
        else:
            lp.uv = ((sx0 + 1) / 256, (sy0 + 1) / 256)
            seen['other'] += 1
    print(f'[{NAME}] the hidden rig\'s UVs into {SUIT_RECT}: {seen}')


def decimate_suit(suit):
    mf.decimate(suit, SUIT_TRIS, symmetric=True)


#: where the body's skin folds (elbows, knees, armpits, groin, wrists, ankles, the neck's root):
#: (bone whose head is the joint, the dark's radius m, its depth)
JOINT_DARK = [('lowerarm_l', 0.05, 0.4), ('lowerarm_r', 0.05, 0.4), ('calf_l', 0.06, 0.4), ('calf_r', 0.06, 0.4),
              ('upperarm_l', 0.07, 0.45), ('upperarm_r', 0.07, 0.45), ('thigh_l', 0.07, 0.4), ('thigh_r', 0.07, 0.4),
              ('hand_l', 0.035, 0.3), ('hand_r', 0.035, 0.3), ('foot_l', 0.04, 0.3), ('foot_r', 0.04, 0.3),
              ('neck_01', 0.06, 0.3)]


def paint_eater(tex_path, hires_path, body_rgb, body_mask, body_pos):
    """
    T_SoulEater_D (512 source, 256 shipped): the lower half the generated body's skin, the upper
    right quadrant the sculpted head's (paint_head), the hands' strip, the hidden rig's paint shrunk
    into SUIT_RECT. The skin: the concept's projected relief (ribs, sinew, the knots of the joints)
    as the luminance of skin_tone (bruise-grey mottled with nicotine-yellow and violet in one 3D
    pattern over body and head), its recesses and the folds of the joints sunk toward black, the
    crests catching a painted wet glint.
    """
    import numpy as np
    base = sf.paint(tex_path, 'T_SoulEater_D', seam=False)
    px = np.empty(256 * 256 * 4, np.float32)
    base.pixels.foreach_get(px)
    img = px.reshape(256, 256, 4)[:, :, :3].copy()
    bpy.data.images.remove(base)
    hi = np.zeros((512, 512, 3), np.float32)
    hi[:, :] = np.repeat(np.repeat(img, 2, axis=0), 2, axis=1)
    # the hidden rig's paint, shrunk into SUIT_RECT (remap_suit_uvs)
    sx0, sy0, sx1, sy1 = (c * 2 for c in SUIT_RECT)
    ym = (sy0 + sy1) // 2
    housing = hi[256:512, 256:512]
    hi[ym:sy1, sx0:sx1] = housing.reshape(sy1 - ym, 256 // (sy1 - ym), sx1 - sx0, 256 // (sx1 - sx0), 3).mean(axis=(1, 3))
    straps = hi[0:256, 384:512]
    hi[sy0:ym, sx0:sx1] = straps.reshape(ym - sy0, 256 // (ym - sy0), sx1 - sx0, 128 // (sx1 - sx0), 3).mean(axis=(1, 3))
    body = mf.fill_gutters(body_rgb, body_mask)
    pos = mf.fill_gutters(body_pos, body_mask)
    # the projected picture's relief about its mean, as skin_tone's luminance
    lum = body @ np.array([0.3, 0.55, 0.15], np.float32)
    mean = float(lum[body_mask].mean())
    k = np.clip((lum - mean) * SKIN_CONTRAST + SKIN_LIFT, 0.0, 1.0)
    eb = eater_rest()
    for bone, rad, depth in JOINT_DARK:
        j = np.array(tuple(eb[bone][0]), np.float32)
        d2 = ((pos - j) ** 2).sum(axis=2)
        k = k * (1.0 - depth * np.exp(-0.5 * d2 / (rad * rad)))
    graded = skin_tone(pos, k)
    # the wet: a glint on the relief's crests (the material is diffuse only)
    rng = np.random.default_rng(31)
    sm = lum.copy()
    for ax in (0, 1):
        sm = (np.roll(sm, 1, ax) + 2 * sm + np.roll(sm, -1, ax)) / 4
        sm = (np.roll(sm, 2, ax) + 2 * sm + np.roll(sm, -2, ax)) / 4
    crest = np.clip(((lum - sm) * SKIN_CONTRAST - 0.035) / 0.06, 0, 1) * (0.5 + 0.5 * rng.random(lum.shape))
    graded = graded + np.array([0.16, 0.17, 0.16], np.float32) * (crest * 0.6)[..., None]
    grain = rng.normal(0.0, 1.0, graded.shape[:2]).astype(np.float32)[..., None]
    graded = np.clip(graded * (1.0 + 0.04 * grain), 0, 1)
    x0, y0, x1, y1 = (c * 2 for c in AI_RECT)
    hi[y0:y1, x0:x1] = graded[y0:y1, x0:x1]
    # the hands: the skin's tone over a plane of points (no 3D here), veined
    rx0, ry0, rx1, ry1 = (c * 2 for c in sf.R_GLOVE)
    h, w = ry1 - ry0, rx1 - rx0
    gy, gx = np.mgrid[0:h, 0:w].astype(np.float32)
    P = np.stack([gx * 0.003, np.zeros_like(gx), 1.0 + gy * 0.003], axis=2)
    n = rng.normal(0.0, 1.0, (h, w)).astype(np.float32)
    veins = np.zeros((h, w), np.float32)
    for _k in range(6):
        x = rng.uniform(0, w)
        for y in range(h):
            x += rng.normal(0, 0.7)
            veins[y, int(x) % w] = 1.0
    hk = np.clip(SKIN_LIFT * 0.85 + 0.05 * n - 0.12 * veins, 0, 1)
    hi[ry0:ry1, rx0:rx1] = skin_tone(P, hk)
    paint_head(hi)
    ck._write_png(hires_path, 'T_SoulEater_D_src', hi)
    lo = hi.reshape(256, 2, 256, 2, 3).mean(axis=(1, 3))
    return ck._write_png(tex_path, 'T_SoulEater_D', lo)


# ---------------------------------------------------------------------------
# the head: sculpted here (Phase 8, the owner: the hood's smooth egg read as a mannequin)
# ---------------------------------------------------------------------------
# A gaunt, eyeless skull with the skin shrunk onto it: the cranium long and swept back, the
# temples pinched, the orbits sunk under a brow ridge with skin grown over them (no eyes), the
# cheeks fallen in under the cheekbones, a narrow jaw to a pointed chin, cords in the neck, a few
# lumps on the skull, the left side a little larger and its orbit lower (nothing about it is
# even). Down the middle of the face, from the crown to under the chin, the seam, and it is a
# mouth: a groove that gapes mid-face (mouth_w), wet raw flesh inside it with a thread of the cold
# light at its floor (the 2.7 script's "glowing seam"), dark wet lips, and hooked fangs grown out
# of both lips across it, interlocking (the rings of teeth inside answer them). No horns (the script).
#
# A loft of HEAD_RINGS (an ellipse per height: half width, front and back depth about a centre
# line) by HEAD_COLS (angles round from the front; dense at the face, a vertex column at 0 so the
# peel splits on the seam's floor), pushed along each ring's normal by head_disp (the sculpt:
# gaussians in angle and height). The same function at texel scale, with the wrinkles, creases
# and pores the mesh cannot carry, paints its texture (paint_head): the relief, the cavities
# darkened, the crests catching a wet glint (the game's material is diffuse only: the sheen is
# painted), the bruise and nicotine mottling of the body's own 3D pattern, veins, the seam.
# Its UVs are a cylinder round the head in HEAD_RECT (HEAD_U_AT / HEAD_V_AT: the seam's strip gets
# ~5x the back's texels, the face ~2x).
# The face (|angle| < PEEL_ANG, PEEL_Z) is what split_peel cuts free for the ending.

HEAD_RECT = (128, 128, 256, 256)    # the head's own texture (the hidden rig moved out of it: SUIT_RECT)
SUIT_RECT = (96, 128, 128, 192)     # every UV of the hidden rig (housing above, straps and battery below)
#: (z, half width, front depth, back depth, centre y, head weight; the rest neck_01)
HEAD_RINGS = [
    (1.858, 0.043, 0.038, 0.044, 0.014, 0.0),
    (1.898, 0.036, 0.036, 0.040, 0.010, 0.5),
    (1.930, 0.040, 0.052, 0.044, 0.002, 1.0),
    (1.958, 0.047, 0.074, 0.052, -0.002, 1.0),
    (1.988, 0.052, 0.081, 0.060, -0.004, 1.0),
    (2.016, 0.060, 0.085, 0.066, -0.004, 1.0),
    (2.046, 0.071, 0.089, 0.074, -0.004, 1.0),
    (2.078, 0.074, 0.093, 0.080, -0.004, 1.0),
    (2.110, 0.075, 0.094, 0.086, -0.002, 1.0),
    (2.140, 0.070, 0.088, 0.090, 0.000, 1.0),
    (2.166, 0.071, 0.075, 0.090, 0.004, 1.0),
    (2.188, 0.064, 0.060, 0.080, 0.008, 1.0),
    (2.204, 0.046, 0.036, 0.058, 0.012, 1.0),
]
HEAD_CROWN = Vector((0.0, 0.014, 2.214))
HEAD_SIDE = (4, 11, 22, 36, 52, 70, 92, 118, 148)   # one side's columns (deg from the front)
HEAD_COLS = [-180.0] + [-float(a) for a in reversed(HEAD_SIDE)] + [0.0] + [float(a) for a in HEAD_SIDE]
HEAD_LEFT_K = 0.11                 # the left of the skull this much wider (its cranium)
PEEL_ANG = 64.0                     # face centres within this of the front (and in PEEL_Z) are the peel
#: lumps on the skull: (angle deg, z, height m, spread deg, spread m)
HEAD_LUMPS = [(70, 2.170, 0.017, 13, 0.014), (112, 2.146, 0.013, 15, 0.016), (-96, 2.178, 0.015, 12, 0.012),
              (-138, 2.118, 0.012, 17, 0.018), (160, 2.090, 0.009, 13, 0.02), (30, 2.190, 0.008, 10, 0.009),
              (-48, 2.166, 0.008, 9, 0.010), (-75, 2.120, 0.010, 11, 0.016), (135, 2.188, 0.010, 14, 0.010),
              (-165, 2.165, 0.011, 15, 0.014), (95, 2.100, 0.007, 10, 0.012)]


def _g(x, s):
    import numpy as np
    return np.exp(-0.5 * (np.asarray(x, np.float64) / s) ** 2)


def _wrap(a):
    import numpy as np
    return (np.asarray(a, np.float64) + 180.0) % 360.0 - 180.0


def mouth_w(z):
    """The mouth's half width down the face (deg from the seam): widest where it gapes, mid-face."""
    import numpy as np
    return 1.5 + 7.5 * _g(np.asarray(z, np.float64) - 2.062, 0.048)


def head_disp(th, z, fine=False, seed=7):
    """The sculpt: the head's skin pushed out (+) or in (-) along the ring's normal (m), at angle th
    (deg from the front, + the figure's left) and height z. `fine` adds what only the texture
    carries: the seam's lip creases, fanned wrinkles, neck creases, pores."""
    import numpy as np
    th = np.asarray(th, np.float64)
    z = np.asarray(z, np.float64)
    a = np.abs(th)
    front = np.clip((z - 1.925) / 0.015, 0, 1) * np.clip((2.207 - z) / 0.018, 0, 1)
    d = np.zeros(np.broadcast(th, z).shape)
    # the seam: a groove down the face's middle, its lips swollen and drawn up into it, parted
    # wider over the middle of the face (a slit of a mouth from the crown to the chin)
    gape = _g(z - 2.062, 0.05)
    d += front * (-0.016 * _g(a, 2.2 + 4.6 * gape) + 0.007 * _g(a - (6.5 + 7.5 * gape), 3.4))
    # the orbits, skin grown over them; the left lower and deeper
    for s, zc, dep in ((1, 2.073, 0.025), (-1, 2.083, 0.020)):
        d -= dep * _g(th - s * 27, 12) * _g(z - zc, 0.017)
    d += 0.007 * _g(a - 24, 17) * _g(z - 2.112, 0.008)             # the brow over them
    d += 0.006 * _g(a, 14) * _g(z - 2.118, 0.009)                  # and over the seam: it overhangs
    d -= 0.008 * _g(a, 12) * _g(z - 2.080, 0.012)                  # the bridge between the sockets sunk
    d += 0.005 * _g(a, 16) * _g(z - 1.950, 0.010)                  # the chin thrust out
    d += 0.005 * _g(_wrap(th - 180), 30) * _g(z - 2.075, 0.012)    # the occiput's ridge
    d -= 0.004 * _g(_wrap(th - 180), 40) * _g(z - 2.035, 0.014)    # and the hollow of the nape under it
    d += 0.008 * _g(a - 56, 13) * _g(z - 2.044, 0.010)             # cheekbones
    for s, dep in ((1, 0.014), (-1, 0.016)):                        # the cheeks fallen in under them, drawn down
        d -= dep * _g(th - s * 50, 13) * _g(z - 2.006, 0.026)
    d += 0.005 * _g(a - 44, 20) * _g(z - 1.960, 0.008)             # the jaw's line
    d += 0.006 * _g(a - 80, 14) * _g(z - 1.962, 0.012)             # and its angles
    d -= 0.012 * _g(a - 84, 13) * _g(z - 2.136, 0.014)             # temples pinched
    d += 0.004 * _g(a - 24, 8) * _g(z - 1.89, 0.02)                # the neck's cords
    d += 0.003 * _g(a - 155, 10) * _g(z - 1.89, 0.02)
    for t0, z0, amp, st, sz in HEAD_LUMPS:
        d += amp * _g(_wrap(th - t0), st) * _g(z - z0, sz)
    if fine:
        rng = np.random.default_rng(seed)
        # an uneven field (smoothed noise over the grid) that breaks every pattern below up
        field = rng.normal(0.0, 1.0, d.shape)
        for _k in range(6):
            field = (np.roll(field, 1, 0) + np.roll(field, -1, 0) + np.roll(field, 1, 1) + np.roll(field, -1, 1) + 2 * field) / 6
        field = np.clip(0.5 + field / (field.std() * 3 + 1e-9), 0, 1)
        near = _g(a, 12.0) * front
        # creases across the seam's lips, fanning out and down from it (skin pulled into the split)
        wob = 3.0 * (field - 0.5)
        ph = (z - 0.014 * (a / 10.0) ** 1.3) / 0.0068 * 2 * math.pi
        d += 0.0007 * near * np.sin(ph + 1.1 * np.sin(z * 70.0) + wob) * (0.3 + 1.0 * field)
        # folds dragged from the cheeks and the orbits toward the seam
        for s in (1, -1):
            d += 0.0009 * np.sin((z + 0.0004 * th) / 0.0042) * _g(th - s * 36, 16) * _g(z - 2.02, 0.03) * field
        # the neck's creases
        d += 0.0011 * np.sin(z / 0.0045 + 0.4 * np.sin(np.radians(th) * 3)) * np.clip((1.935 - z) / 0.03, 0, 1) * (0.5 + field)
        # pores and knots
        d += 0.0003 * rng.normal(0.0, 1.0, d.shape)
    return d


def head_point(th, z):
    """The undisplaced ring point at angle th (deg) and height z, its outward normal in the ring's
    plane, and its interpolated profile (the rings interpolated linearly in z)."""
    zs = [r[0] for r in HEAD_RINGS]
    if z <= zs[0]:
        prof = HEAD_RINGS[0]
    elif z >= zs[-1]:
        prof = HEAD_RINGS[-1]
    else:
        i = max(k for k in range(len(zs)) if zs[k] <= z)
        i = min(i, len(zs) - 2)
        t = (z - zs[i]) / (zs[i + 1] - zs[i])
        prof = tuple(a + (b - a) * t for a, b in zip(HEAD_RINGS[i], HEAD_RINGS[i + 1]))
    _z, W, F, B, y0, _hw = prof
    r = math.radians(th)
    W = W * (1.0 + HEAD_LEFT_K * math.sin(r) * min(1.0, max(0.0, (z - 2.0) / 0.1)))
    D = F if math.cos(r) > 0 else B
    p = Vector((W * math.sin(r), y0 - D * math.cos(r), z))
    n = Vector((math.sin(r) / W, -math.cos(r) / D, 0.0)).normalized()
    return p, n


#: the head's u (half of it, from the front out) at these angles: the seam's strip gets ~5x the
#: back's texels (its lips and teeth), the face ~2x
HEAD_U_AT = ((0.0, 0.0), (11.0, 0.20), (70.0, 0.62), (180.0, 1.0))
#: and its v at these heights: the neck under the jaw and the crown get less
HEAD_V_AT = ((1.858, 0.0), (1.930, 0.10), (2.166, 0.90), (2.214, 1.0))


def _pw(x, pts):
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        if x <= x1:
            return y0 + (y1 - y0) * (x - x0) / (x1 - x0)
    return pts[-1][1]


def head_u(th):
    """The head's u (0..1 round from the back, the front at 0.5), piecewise linear (HEAD_U_AT)."""
    h = _pw(abs(th), HEAD_U_AT)
    return 0.5 + 0.5 * math.copysign(h, th) if th != -180.0 else 0.0


def head_v(z):
    return _pw(z, HEAD_V_AT)


def build_head():
    """The head mesh (eater rest frame, weighted to head / neck_01, open at the neck): its object and
    the per-vertex (angle, z) it was built from, for the light bake."""
    b = ck.Builder()
    cols = HEAD_COLS
    nc = len(cols)
    ids, thz = [], []
    for z, _W, _F, _B, _y0, hw in HEAD_RINGS:
        row = []
        dz = head_disp([c for c in cols], [z] * nc)
        for j, th in enumerate(cols):
            p, n = head_point(th, z)
            row.append(b.vert(p + n * float(dz[j]), {'head': hw, 'neck_01': 1.0 - hw}))
            thz.append((th, z))
        ids.append(row)
    crown = b.vert(HEAD_CROWN, {'head': 1.0})
    thz.append((0.0, HEAD_CROWN.z))
    us = [head_u(c) for c in cols] + [1.0]
    for i in range(len(HEAD_RINGS) - 1):
        v0, v1 = head_v(HEAD_RINGS[i][0]), head_v(HEAD_RINGS[i + 1][0])
        for j in range(nc):
            j1 = (j + 1) % nc
            u0, u1 = us[j], us[j + 1]
            b.face([ids[i][j], ids[i][j1], ids[i + 1][j1], ids[i + 1][j]],
                   [b.uv(HEAD_RECT, u0, v0), b.uv(HEAD_RECT, u1, v0), b.uv(HEAD_RECT, u1, v1), b.uv(HEAD_RECT, u0, v1)])
    top = ids[-1]
    vt = head_v(HEAD_RINGS[-1][0])
    for j in range(nc):
        j1 = (j + 1) % nc
        b.face([top[j], top[j1], crown], [b.uv(HEAD_RECT, us[j], vt), b.uv(HEAD_RECT, us[j + 1], vt), b.uv(HEAD_RECT, (us[j] + us[j + 1]) / 2, 1.0)])
    ob = b.to_object('eater_head')
    print(f'[{NAME}] head: {len(b.co)} vertices, {ck.tri_count(ob)} triangles')
    return ob, thz


def bake_head_light(ob, thz):
    """`_ps1baked` for the head: the seam's own cold light on its floor and lips (brightest down the
    face, gone at the chin and the crown), and the body's thin cold rim on the skull's top and outline."""
    me = ob.data
    at = me.attributes.get('_ps1baked') or me.attributes.new('_ps1baked', 'FLOAT_VECTOR', 'POINT')
    for i, v in enumerate(me.vertices):
        th, z = thz[i]
        n = v.normal
        a = abs(th)
        along = min(1.0, max(0.0, (z - 1.93) / 0.03)) * min(1.0, max(0.0, (2.205 - z) / 0.03))
        # strongest where the slit gapes (mid-face), a broken thread toward the ends
        gape = math.exp(-0.5 * ((z - 2.062) / 0.05) ** 2)
        seam = along * (0.35 + 0.65 * gape) * (0.75 if a < 0.5 else 0.22 if a < 5 else 0.04 if a < 12 else 0.0)
        up = max(0.0, n.z)
        side = max(0.0, abs(n.x) - 0.55) / 0.45
        backn = max(0.0, n.y)
        rim = 0.5 * up * up + 0.3 * side * side * (0.35 + 0.65 * backn) + 0.06 * backn
        at.data[i].vector = (seam * 1.05 + rim * 0.42, seam * 1.35 + rim * 0.62, seam * 1.45 + rim * 0.58)


def noise3(P, freq, seed):
    """Smooth value noise (0..1) at points P (..., 3) in metres, `freq` cells a metre: the body's and
    the head's mottling from one pattern in space, so it runs on over the UV islands' seams."""
    import numpy as np
    q = np.asarray(P, np.float64) * freq
    i = np.floor(q).astype(np.int64)
    f = q - i
    f = f * f * (3.0 - 2.0 * f)

    def h(ix, iy, iz):
        n = (ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791) ^ (seed * 2654435761)
        n = (n ^ (n >> 13)) * 1274126177
        return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0
    out = 0.0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[..., 0] if dx else 1 - f[..., 0]) * (f[..., 1] if dy else 1 - f[..., 1]) * (f[..., 2] if dz else 1 - f[..., 2])
                out = out + w * h(i[..., 0] + dx, i[..., 1] + dy, i[..., 2] + dz)
    return out


def skin_tone(P, lum):
    """The eater's skin colour at points P (..., 3) for a relief luminance `lum` (0..1, ~0.33 mean):
    bruise-grey, mottled with nicotine-yellow and a bruised violet (noise3 at two scales), its
    recesses (low lum) sinking to a cold near-black, its crests paling."""
    import numpy as np
    m1 = noise3(P, 14.0, 11)
    m2 = noise3(P, 37.0, 12)
    m3 = noise3(P, 95.0, 13)
    mot = np.clip(0.55 * m1 + 0.30 * m2 + 0.15 * m3, 0, 1)[..., None]
    grey = np.array([0.37, 0.36, 0.355], np.float32)
    bruise = np.array([0.33, 0.29, 0.35], np.float32)
    nicotine = np.array([0.47, 0.42, 0.29], np.float32)
    k1 = np.clip((mot - 0.55) / 0.2, 0, 1) * 0.7       # nicotine where the pattern is high
    k2 = np.clip((0.45 - mot) / 0.2, 0, 1) * 0.7       # bruise where it is low
    base = grey * (1 - k1 - k2 * (1 - k1)) + nicotine * k1 + bruise * k2 * (1 - k1)
    lum = np.asarray(lum, np.float32)[..., None]
    deep = np.array([0.035, 0.035, 0.045], np.float32)
    dk = np.clip((0.26 - lum) / 0.22, 0, 1) ** 1.1  # the recesses to a cold near-black
    col = base * (0.25 + 1.6 * lum)
    col = col * (1 - dk) + deep * dk
    return col.astype(np.float32)


def field_noise(h, w, rng, passes=6):
    """A smooth random field (0..1) over an h x w grid, wrapped round (the head's u closes on itself)."""
    import numpy as np
    f = rng.normal(0.0, 1.0, (h, w))
    for _k in range(passes):
        f = (np.roll(f, 1, 0) + np.roll(f, -1, 0) + np.roll(f, 1, 1) + np.roll(f, -1, 1) + 2 * f) / 6
    return np.clip(0.5 + f / (f.std() * 3 + 1e-9), 0, 1)


def paint_head(hi, seed=5):
    """Paint the head's region of the 512 source `hi` (y up) from the sculpt (head_disp, fine)."""
    import numpy as np
    x0, y0, x1, y1 = (c * 2 for c in HEAD_RECT)
    w, h = x1 - x0, y1 - y0
    # texel -> (angle, z): the inverse of build_head's UVs (Builder.uv's half-texel inset, 256 atlas)
    ax0, ay0, ax1, ay1 = HEAD_RECT
    px = (np.arange(w) + 0.5) / 2.0 + ax0
    py = (np.arange(h) + 0.5) / 2.0 + ay0
    uu = np.clip((px - ax0 - 0.5) / (ax1 - ax0 - 1.0), 0, 1)
    vv = np.clip((py - ay0 - 0.5) / (ay1 - ay0 - 1.0), 0, 1)
    cu = [head_u(c) for c in HEAD_COLS] + [1.0]
    ct = list(HEAD_COLS) + [180.0]
    th = np.interp(uu, cu, ct)
    rz = [head_v(r[0]) for r in HEAD_RINGS] + [1.0]
    zz = [r[0] for r in HEAD_RINGS] + [HEAD_CROWN.z]
    z = np.interp(vv, rz, zz)
    TH, Z = np.meshgrid(th, z)
    D = head_disp(TH, Z, fine=True, seed=seed)
    # the 3D point of each texel (for the shared mottling)
    P = np.zeros((h, w, 3))
    for iy in range(h):
        for ix in range(0, w, 4):
            p, n = head_point(float(TH[iy, ix]), float(Z[iy, ix]))
            P[iy, ix:ix + 4] = (p + n * float(D[iy, ix]))[:]

    def blur(a, s):
        k = int(3 * s) + 1
        x = np.arange(-k, k + 1)
        g = np.exp(-0.5 * (x / s) ** 2)
        g /= g.sum()
        out = np.apply_along_axis(lambda r: np.convolve(np.concatenate([r[-k:], r, r[:k]]), g, 'valid'), 1, a)
        pad = np.concatenate([out[:1].repeat(k, 0), out, out[-1:].repeat(k, 0)], 0)
        return np.apply_along_axis(lambda c: np.convolve(c, g, 'valid'), 0, pad)
    cav = D - blur(D, 2.5)                      # fine: creases dark, crests pale
    big = D - blur(D, 12.0)                     # broad: the orbits, cheeks and seam in shadow
    dz = np.gradient(D, axis=0)                 # a little light from above on the relief
    lum = SKIN_LIFT + cav * 110.0 + big * 12.0 + dz * 160.0
    a = np.abs(TH)
    # the throat under the jaw and the neck sink into shadow; the skull's top a little paler
    lum = lum * (0.78 + 0.22 * np.clip((Z - 1.90) / 0.08, 0, 1)) + 0.03 * np.clip((Z - 2.15) / 0.05, 0, 1)
    # the sockets under the skin: bruised dark, deepest in their middle
    sock = sum(_g(TH - sgn * 27, 10) * _g(Z - zc, 0.014) for sgn, zc in ((1, 2.073), (-1, 2.083)))
    lum = lum * (1.0 - 0.8 * np.clip(sock, 0, 1) ** 0.8)
    col = skin_tone(P, np.clip(lum, 0, 1))
    rng = np.random.default_rng(seed)
    # veins: dark violet threads wandering over the temples, the skull and down the neck
    veins = np.zeros((h, w), np.float32)
    for k in range(14):
        x = rng.uniform(0, w)
        y = rng.uniform(h * 0.05, h * 0.95)
        ang = rng.uniform(0, 2 * math.pi)
        for _s in range(int(rng.uniform(40, 120))):
            ang += rng.normal(0, 0.35)
            x = (x + math.cos(ang)) % w
            y = y + math.sin(ang)
            if not (0 <= y < h):
                break
            veins[int(y), int(x)] = max(veins[int(y), int(x)], 0.8)
            if rng.random() < 0.03:
                ang += rng.choice((-1, 1)) * 0.9
    veins = np.clip(blur(veins, 0.7) * 2.2, 0, 1)
    face = (a < 70) & (Z > 1.95) & (Z < 2.12)
    veins = veins * np.where(face, 0.35, 1.0)
    col = col * (1.0 - 0.45 * veins[..., None]) + np.array([0.12, 0.08, 0.16], np.float32) * 0.45 * veins[..., None]
    # the seam is a mouth: a wet raw throat down the face (MOUTH_W wide at its gape), a thread of
    # the cold light deep in it, its lips dark and wet
    along = np.clip((Z - 1.93) / 0.02, 0, 1) * np.clip((2.205 - Z) / 0.02, 0, 1)
    gape = _g(Z - 2.062, 0.05)
    mw = mouth_w(Z)
    mouth = (np.clip((mw - a) / 1.2, 0, 1) * along)[..., None]
    lip = (np.clip((mw + 2.8 - a) / 1.6, 0, 1) * (1 - mouth[..., 0]) * along)[..., None]
    col = col * (1 - lip * 0.8) + np.array([0.10, 0.045, 0.05], np.float32) * lip * 0.8
    fl = field_noise(h, w, rng, 3)
    raw = np.array([0.20, 0.06, 0.06], np.float32) * (0.45 + 0.9 * fl[..., None]) * (0.4 + 0.6 * np.clip(a / np.maximum(mw, 0.5), 0, 1))[..., None]
    col = col * (1 - mouth) + raw * mouth
    floor = (np.clip((0.35 + 0.45 * gape - a) / 0.5, 0, 1) * along)[..., None]
    beads = np.clip(0.55 + 0.45 * np.sin(Z / 0.0045 + 3.0 * field_noise(h, w, rng)) + 0.6 * gape, 0.15, 1.0)[..., None]
    lightc = np.array([0.62, 0.76, 0.80], np.float32) * beads + np.array([0.06, 0.07, 0.08], np.float32) * (1 - beads)
    col = col * (1 - floor) + lightc * floor
    # fangs out of both lips across the mouth, uneven, hooked down, interlocking: the light between them
    trng = np.random.default_rng(seed + 31)
    zt = 1.962
    side = 1.0
    while zt < 2.150:
        zt += float(trng.uniform(0.010, 0.016))
        g = float(math.exp(-0.5 * ((zt - 2.062) / 0.05) ** 2))
        root = float(mouth_w(zt)) + 0.6                                  # the lip's edge (deg from the seam)
        tip = root - float(trng.uniform(1.0, 1.55)) * root               # across, most past the middle
        half = float(trng.uniform(0.0022, 0.0032)) * (0.55 + 0.45 * g)  # half its width at the root (m)
        hook = float(trng.uniform(0.003, 0.007))                         # its tip this far down
        sa = side * TH
        u = np.clip((root - sa) / max(root - tip, 1e-3), 0, 1)           # 0 root .. 1 tip
        inside = (sa <= root + 0.3) & (sa >= tip) & (Z > zt - hook - 0.004) & (Z < zt + 0.004)
        wz = half * (1.0 - u) ** 0.7 + 0.0002
        tooth = (inside & (np.abs(Z - zt + hook * u ** 1.6) < wz)).astype(np.float32)[..., None]
        shade = (0.45 + 0.55 * u)[..., None]                             # its root in the gum's dark
        tc = np.array([0.66, 0.60, 0.44], np.float32) * shade
        col = col * (1 - tooth) + tc * tooth
        side = -side if trng.random() < 0.8 else side
    # the wet: a glint on the crests of the creases and the knots (the material has no specular)
    glint = np.clip((cav * 80.0 - 0.09) / 0.10, 0, 1) * (rng.random((h, w)) < 0.55)
    glint = glint * (1.0 - 0.6 * lip[..., 0]) + 0.5 * mouth[..., 0] * (rng.random((h, w)) < 0.18)
    col = col + np.array([0.17, 0.18, 0.17], np.float32) * glint[..., None] * 0.5
    # the crown's fan meets at one point: its last rows evened out round the ring
    top = np.clip((Z - HEAD_RINGS[-1][0]) / (HEAD_CROWN.z - HEAD_RINGS[-1][0]), 0, 1)[..., None] ** 0.7
    col = col * (1 - top) + col.mean(axis=1, keepdims=True) * top
    grain = rng.normal(0.0, 1.0, (h, w)).astype(np.float32)[..., None]
    col = np.clip(col * (1.0 + 0.035 * grain), 0, 1)
    hi[y0:y1, x0:x1] = col
    return hi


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
# the ending (2.7): the head that peels open, the rings of teeth, the light inside
# ---------------------------------------------------------------------------
#
# The face (the seam down its middle) is cut out of the body into its
# own mesh `peel`, split down the seam into two halves on hinge bones head_peel_l / head_peel_r
# (vertical hinges at the cheeks: the halves open outward like doors, then curl back).
# Under it, the mesh `maw` (built here, in the eater's frame): four inner petals of wet pale
# membrane (head_peel_inner_0..3: top, the figure's left, bottom, right; hinged on the rim of
# the opening, they fold out and back over it), the throat behind them running back into the
# head, and three rings of teeth in it (teeth_ring_0..2, outermost first; each bone's local Y
# runs out of the face along the throat's axis: the game spins them about it, alternate rings
# the other way, and no take keys them), and `maw_glow` at the bottom of the throat: the disc
# the scene gives pale static (BaseScene.liveScreen) so the teeth are lit from deep inside.
# The maw and the peel carry `_ps1baked` like the body: the inner light baked as a cold pale
# glow brightest down the throat and on the teeth's tips, scaled at runtime by setFigureGlow.

MAW_TEX = 128
M_TEETH = (0, 0, 64, 32)       # ivory, darker at the root
M_GUM = (64, 0, 128, 32)       # wet dark gum
M_FLESH = (0, 32, 128, 96)     # the inner petals: pale grey membrane, veins, wet
M_THROAT = (0, 96, 128, 128)   # the throat: dark at the rim to pale down its depth (v runs back)

PEEL_Z = (1.968, 2.168)
PEEL_HINGE_X = 0.056           # the outer halves' hinges, at the cheeks
PEEL_HINGE_Y = -0.05
MAW_C = Vector((0.0, -0.06, 2.066))   # the opening's centre (the throat's axis runs back +Y from it)
THROAT = [(-0.034, 0.92), (0.0, 0.74), (0.03, 0.5)]   # (y, scale of the rim) rings behind the rim
RINGS = [(-0.046, 0.052, 16, 0.03), (-0.02, 0.04, 13, 0.026), (0.008, 0.028, 10, 0.02)]   # (y, radius, teeth, length): they fill the hole's width
TOOTH_JAG = (1.0, 0.68, 1.22, 0.84, 1.1, 0.74)   # each tooth's length, round a ring (a jagged, uneven bite)
TOOTH_SWEEP = 0.85   # the tips swept round the ring (alternate rings the other way): a spiral into the throat
GLOW_SCALE = 0.3     # the light's disc, of the hole's rim: a small hot core down the throat, not a lid
GLOW_Y = 0.036
MAW_TRIS = 349     # the maw and its glow disc (build_maw), counted before they are built


def peel_bones():
    """The extra bones (eater rest frame): the two outer hinges, the four inner hinges, the three rings."""
    out = []
    for side, sx in (('l', 1.0), ('r', -1.0)):
        x = sx * PEEL_HINGE_X
        out.append((f'head_peel_{side}', 'head', (x, PEEL_HINGE_Y, PEEL_Z[0]), (x, PEEL_HINGE_Y, PEEL_Z[1]), 0.0))
    return out


def inner_bones(rim):
    """Inner petal k's hinge: on the rim at its middle (angle k*90 from the top), along the rim's tangent."""
    out = []
    for k in range(4):
        a = k * math.pi / 2
        p = rim_at(rim, a)
        t = (rim_at(rim, a + 0.05) - rim_at(rim, a - 0.05)).normalized()
        out.append((f'head_peel_inner_{k}', 'head', tuple(p), tuple(p + t * 0.04), 0.0))
    return out


def ring_bones():
    return [(f'teeth_ring_{k}', 'head', (0.0, y, MAW_C.z), (0.0, y - 0.04, MAW_C.z), 0.0) for k, (y, _r, _n, _l) in enumerate(RINGS)]


def split_peel(body):
    """
    Cut the face (head faces within PEEL_ANG of the front, in PEEL_Z) out of the body into the
    object `peel`, split down x = 0 (the seam's floor) into the two
    halves (weighted wholly to head_peel_l / head_peel_r). Returns (peel, hole): the hole's rim
    in the body as a list of points round MAW_C.
    """
    import bmesh
    me = body.data
    head_g = body.vertex_groups['head'].index
    bm = bmesh.new()
    bm.from_mesh(me)
    dl = bm.verts.layers.deform.active

    def in_peel(f):
        c = f.calc_center_median()
        if not (PEEL_Z[0] < c.z < PEEL_Z[1]) or c.y >= 0.0:
            return False
        return all(v[dl].get(head_g, 0.0) >= 0.9 for v in f.verts) and abs(math.degrees(math.atan2(c.x, -c.y))) < PEEL_ANG
    sel = [f for f in bm.faces if in_peel(f)]
    geom = list({e for f in sel for e in f.edges}) + list({v for f in sel for v in f.verts}) + sel
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, 0), plane_no=(1, 0, 0), dist=1e-6)
    sel = [f for f in bm.faces if in_peel(f)]
    bmesh.ops.split(bm, geom=sel, use_only_faces=False)
    sel = [f for f in bm.faces if in_peel(f)]
    mid = list({e for f in sel for e in f.edges if all(abs(v.co.x) < 1e-5 for v in e.verts)})
    bmesh.ops.split_edges(bm, edges=mid)
    for f in bm.faces:
        f.select = in_peel(f)
    bm.to_mesh(me)
    bm.free()
    me.update()
    for o in bpy.context.view_layer.objects:
        o.select_set(o is body)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.separate(type='SELECTED')
    bpy.ops.object.mode_set(mode='OBJECT')
    peel = [o for o in bpy.context.selected_objects if o is not body][0]
    peel.name = 'peel'
    peel.data.name = 'peel'
    # the halves to their hinges
    gl = peel.vertex_groups.new(name='head_peel_l')
    gr = peel.vertex_groups.new(name='head_peel_r')
    side = {}
    for p in peel.data.polygons:
        s = 1 if p.center.x > 0 else -1
        for i in p.vertices:
            side[i] = s
    for v in peel.data.vertices:
        for g in list(v.groups):
            peel.vertex_groups[g.group].remove([v.index])
        (gl if side.get(v.index, 1) > 0 else gr).add([v.index], 1.0, 'REPLACE')
    for g in list(peel.vertex_groups):
        if g.name not in ('head_peel_l', 'head_peel_r'):
            peel.vertex_groups.remove(g)
    # the hole's rim left in the body
    bm = bmesh.new()
    bm.from_mesh(body.data)
    rim = []
    for e in bm.edges:
        if len(e.link_faces) == 1:
            for v in e.verts:
                if v.co.y < 0.0 and PEEL_Z[0] - 0.03 < v.co.z < PEEL_Z[1] + 0.03 and abs(v.co.x) < 0.09:
                    rim.append(v.co.copy())
    bm.free()
    uniq = []
    for p in rim:
        if all((p - q).length > 1e-5 for q in uniq):
            uniq.append(p)
    uniq.sort(key=lambda p: math.atan2(p.x, p.z - MAW_C.z))
    return peel, uniq


def rim_at(rim, a):
    """The hole's rim at angle a round MAW_C (0 = the top, +pi/2 = the figure's left, +X), interpolated."""
    def ang(p):
        return math.atan2(p.x, p.z - MAW_C.z)
    a = math.atan2(math.sin(a), math.cos(a))
    pts = sorted(rim, key=ang)
    for i in range(len(pts)):
        p, q = pts[i], pts[(i + 1) % len(pts)]
        a0, a1 = ang(p), ang(q)
        if i == len(pts) - 1:
            a1 += 2 * math.pi
            aa = a if a >= a0 else a + 2 * math.pi
        else:
            aa = a
        if a0 <= aa <= a1:
            t = (aa - a0) / max(1e-6, a1 - a0)
            return p.lerp(q, t)
    return pts[0].copy()


def paint_maw(path):
    P = ck.Painter(MAW_TEX, seed=27)
    # teeth: bone white going grey-brown at the root (v 0 is the root), hairline cracks
    P.gradient_v(M_TEETH, '#ece6d2', '#4a4034')
    P.noise(M_TEETH, 3, 0.12)
    for x in range(2, 64, 5):
        P.vline(M_TEETH, x, 0.75, 1, 4, 26)
    # gum: dark, wet, a few pale glints
    P.fill(M_GUM, '#2a1a1c')
    P.noise(M_GUM, 4, 0.25)
    P.speckle(M_GUM, 0.08, 0.9)
    # the membrane of the inner petals: pale cold grey, veined, darker toward the rim (v 0)
    P.gradient_v(M_FLESH, '#a8aca6', '#3c3a3a')
    P.noise(M_FLESH, 6, 0.16)
    P.noise(M_FLESH, 2, 0.08)
    reg = P.region(M_FLESH)
    h, w = reg.shape[:2]
    for k in range(9):
        x = int(4 + k * 14 + P.rng.integers(0, 5))
        for y in range(h):
            xx = int(x + 3 * math.sin(y * 0.17 + k))
            if 0 <= xx < w and P.rng.random() < 0.85:
                reg[y, xx] *= 0.62
    P.speckle(M_FLESH, 0.06, 0.5)
    # the throat: near black, a little cold near the light (the teeth and the core carry the picture)
    P.gradient_v(M_THROAT, '#1e2626', '#040405')
    P.noise(M_THROAT, 4, 0.1)
    P.posterize(48)
    return P.save(path, 'T_SoulEaterMaw_D')


def build_maw(rim):
    """The inner petals, the throat and the rings of teeth (one mesh, `maw`); the glow disc (`maw_glow`)."""
    b = ck.Builder(atlas=MAW_TEX)
    C = MAW_C
    N = 16

    def ring_pts(scale, y):
        out = []
        for j in range(N):
            a = j / N * 2 * math.pi
            p = rim_at(rim, a)
            q = C + (p - C) * scale
            q.y = max(y, p.y + 0.008) if y is not None else p.y + 0.004   # never ahead of the rim (the face's sides are sunk)
            out.append(q)
        return out
    # the throat: from just inside the hole's rim back into the head
    rings = [ring_pts(1.0, None)] + [ring_pts(s, y) for y, s in THROAT]
    ids = [[b.vert(p, {'head': 1.0}) for p in r] for r in rings]
    for i in range(len(rings) - 1):
        for j in range(N):
            j1 = (j + 1) % N
            q = [ids[i][j], ids[i][j1], ids[i + 1][j1], ids[i + 1][j]]
            v0, v1 = i / (len(rings) - 1), (i + 1) / (len(rings) - 1)
            b.face(q, [b.uv(M_THROAT, j / N, v0), b.uv(M_THROAT, (j + 1) / N, v0), b.uv(M_THROAT, (j + 1) / N, v1), b.uv(M_THROAT, j / N, v1)])
    # the teeth: a band of gum on each ring, the teeth raked inward and swept round (lamprey)
    for k, (y, rad, n, ln) in enumerate(RINGS):
        bone = f'teeth_ring_{k}'
        W = {bone: 1.0}
        sweep = TOOTH_SWEEP if k % 2 == 0 else -TOOTH_SWEEP
        g_in, g_out = [], []
        for j in range(n):
            a = j / n * 2 * math.pi
            d = Vector((math.sin(a), 0, math.cos(a)))
            g_in.append(b.vert(C + Vector((0, y - C.y, 0)) + d * (rad - 0.004), W))
            g_out.append(b.vert(C + Vector((0, y - C.y + 0.006, 0)) + d * (rad + 0.008), W))
        for j in range(n):
            j1 = (j + 1) % n
            b.face([g_out[j], g_out[j1], g_in[j1], g_in[j]], [b.uv(M_GUM, j / n, 0), b.uv(M_GUM, (j + 1) / n, 0), b.uv(M_GUM, (j + 1) / n, 1), b.uv(M_GUM, j / n, 1)])
        for j in range(n):
            a = (j + 0.5) / n * 2 * math.pi
            d = Vector((math.sin(a), 0, math.cos(a)))
            t = Vector((math.cos(a), 0, -math.sin(a)))
            base = C + Vector((0, y - C.y, 0)) + d * rad
            wd = 2 * math.pi * rad / n * 0.42
            b1 = b.vert(base - t * wd, W)
            b2 = b.vert(base + t * wd, W)
            b3 = b.vert(base + Vector((0, 0.007, 0)), W)
            jl = ln * TOOTH_JAG[(j + 2 * k) % len(TOOTH_JAG)]
            tip = b.vert(base - d * jl + t * (jl * sweep) + Vector((0, 0.006, 0)), W)
            u0 = (j % 4) / 4
            for q in ((b1, b2, tip), (b2, b3, tip), (b3, b1, tip)):
                b.face(q, [b.uv(M_TEETH, u0, 0), b.uv(M_TEETH, u0 + 0.25, 0), b.uv(M_TEETH, u0 + 0.125, 1)])
    # the inner petals: each a quarter of the opening, from the rim to a tip at the middle,
    # bowed out a little (a closed bud under the hood)
    for k in range(4):
        W = {f'head_peel_inner_{k}': 1.0}
        a0 = k * math.pi / 2 - math.pi / 4
        arc = [rim_at(rim, a0 + s / 4 * math.pi / 2) for s in range(5)]
        arc = [C + (p - C) * 0.97 + Vector((0, 0.006, 0)) for p in arc]
        tip = C + Vector((0, -0.034, 0))
        midp = [p.lerp(tip, 0.55) + Vector((0, -0.006, 0)) for p in arc]
        ra = [b.vert(p, W) for p in arc]
        rm = [b.vert(p, W) for p in midp]
        rt = b.vert(tip + Vector((0.0, 0.0, 0.0)), W)
        for s in range(4):
            u0, u1 = s / 4, (s + 1) / 4
            b.face([ra[s], ra[s + 1], rm[s + 1], rm[s]], [b.uv(M_FLESH, u0, 0), b.uv(M_FLESH, u1, 0), b.uv(M_FLESH, u1, 0.55), b.uv(M_FLESH, u0, 0.55)])
            b.face([rm[s], rm[s + 1], rt], [b.uv(M_FLESH, u0, 0.55), b.uv(M_FLESH, u1, 0.55), b.uv(M_FLESH, (u0 + u1) / 2, 1)])
    maw = b.to_object('maw')
    # the glow disc at the bottom of the throat, facing out (UVs 0..1: the scene's static)
    g = ck.Builder(atlas=MAW_TEX)
    cen = g.vert(C + Vector((0, GLOW_Y - C.y, 0)), {'head': 1.0})
    sc = GLOW_SCALE
    ring = []
    for j in range(10):
        a = j / 10 * 2 * math.pi
        p = rim_at(rim, a)
        q = C + (p - C) * sc
        q.y = GLOW_Y
        ring.append((g.vert(q, {'head': 1.0}), (0.5 + 0.5 * math.sin(a), 0.5 + 0.5 * math.cos(a))))
    for j in range(10):
        (i0, uv0), (i1, uv1) = ring[j], ring[(j + 1) % 10]
        g.face([cen, i1, i0], [(0.5, 0.5), uv1, uv0])
    glow = g.to_object('maw_glow')
    return maw, glow


MAW_CLEAR = 0.016   # the closed bud this far under the face's skin at least (its faces span the hollows)


def fit_maw_under(maw, glow, peel, body, rim):
    """
    The sculpted face is sunk (orbits, cheeks, the seam): press the closed bud of inner petals and
    the throat (but its lip on the rim) in under it, every vertex at least MAW_CLEAR inside the
    peel along its line from the throat's
    axis, and check that nothing else of the maw (the throat, the gums and teeth swept round their
    full turn as the game spins the rings, the glow disc) breaks the closed head's skin (the
    throat's lip, which is the hole's own rim, excepted).
    """
    from mathutils.bvhtree import BVHTree
    import bmesh
    bm = bmesh.new()
    for ob in (peel, body):
        tmp = bmesh.new()
        tmp.from_mesh(ob.data)
        hg = ob.vertex_groups.get('head')
        dl = tmp.verts.layers.deform.active
        keep = [f for f in tmp.faces if ob is peel or (hg is not None and dl is not None and all(v[dl].get(hg.index, 0.0) >= 0.5 for v in f.verts))]
        drop = [f for f in tmp.faces if f not in set(keep)]
        bmesh.ops.delete(tmp, geom=drop, context='FACES')
        me = bpy.data.meshes.new('_skin')
        tmp.to_mesh(me)
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
        tmp.free()
    bvh = BVHTree.FromBMesh(bm)
    bm.free()

    def skin_at(q):
        c = Vector((0.0, -0.004, q.z))
        d = q - c
        if d.length < 1e-6:
            return None, c, d
        hit, _n, _i, dist = bvh.ray_cast(c, d.normalized(), 1.0)
        return (dist if hit is not None else None), c, d
    inner = {maw.vertex_groups[f'head_peel_inner_{k}'].index for k in range(4)}
    hg = maw.vertex_groups['head'].index
    moved = 0
    for v in maw.data.vertices:
        bud = any(g.group in inner and g.weight > 0.5 for g in v.groups)
        throat = any(g.group == hg and g.weight > 0.5 for g in v.groups)
        off = min((v.co - r).length for r in rim)
        if not (bud or throat) or off < 0.001:
            continue
        clear = min(MAW_CLEAR, 0.9 * off)     # the lip next to the rim only as far in as it is from it
        dist, c, d = skin_at(v.co)
        if dist is not None and d.length > dist - clear:
            v.co = c + d.normalized() * (dist - clear)
            moved += 1
    maw.data.update()
    # every face (its corners, edge middles and centre; the rings at every turn)
    worst, bad = 0.0, 0
    rings = {maw.vertex_groups[f'teeth_ring_{k}'].index: k for k in range(len(RINGS))}
    for ob in (maw, glow):
        vs = ob.data.vertices
        for poly in ob.data.polygons:
            v0 = vs[poly.vertices[0]]
            k = next((rings[g.group] for g in v0.groups if g.group in rings and g.weight > 0.5), None)
            cs = [vs[i].co for i in poly.vertices]
            pts = [cs[0] * (1 - u - w) + cs[i] * u + cs[i + 1] * w
                   for i in range(1, len(cs) - 1) for u in (0.0, 0.2, 0.4, 0.6, 0.8, 1.0)
                   for w in (0.0, 0.2, 0.4, 0.6, 0.8, 1.0) if u + w <= 1.0001]
            turns = range(24) if k is not None else (0,)
            for t, p0 in ((t, p0) for t in turns for p0 in pts):
                q = p0.copy()
                if k is not None:
                    a = t / 24 * 2 * math.pi
                    r = q - Vector((0.0, q.y, MAW_C.z))
                    q = Vector((r.x * math.cos(a) - (r.z) * math.sin(a), q.y, MAW_C.z + r.x * math.sin(a) + r.z * math.cos(a)))
                if k is None and min((q - r).length for r in rim) < 0.002:
                    continue
                dist, c, d = skin_at(q)
                if dist is not None and d.length > dist:
                    bad += 1
                    worst = max(worst, d.length - dist)
                    if bad <= 12:
                        grp = max(v0.groups, key=lambda g: g.weight).group if v0.groups else -1
                        print(f'[{NAME}]   through: {ob.name} group {ob.vertex_groups[grp].name if grp >= 0 else None} at {tuple(round(x, 3) for x in q)} by {(d.length - dist) * 1000:.1f} mm')
    print(f'[{NAME}] the maw under the face: {moved} bud and throat vertices pressed in; {bad} maw points through the skin (worst {worst * 1000:.1f} mm)')
    assert bad == 0, (bad, worst)


def orient_faces(ob, toward):
    """Wind every face of ob so its normal points toward `toward(face centre)` (a direction)."""
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    flip = [f for f in bm.faces if f.normal.dot(toward(f.calc_center_median())) < 0]
    bmesh.ops.reverse_faces(bm, faces=flip)
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()


def bake_maw_light(maw, glow):
    """
    The light inside, as the body's `_ps1baked`: a cold pale glow from the disc at the bottom of
    the throat, strongest down the throat and on the teeth (their tips most), the inner petals'
    insides faint; the vertex colours dark (the maw takes little of the street's light).
    """
    src = MAW_C + Vector((0, GLOW_Y - MAW_C.y - 0.01, 0))
    for ob, base in ((maw, 0.35), (glow, 1.0)):
        me = ob.data
        at = me.attributes.get('_ps1baked') or me.attributes.new('_ps1baked', 'FLOAT_VECTOR', 'POINT')
        for i, v in enumerate(me.vertices):
            d = (v.co - src).length
            k = min(2.5, 0.012 / (d * d + 0.004)) if ob is maw else 2.0
            at.data[i].vector = (0.62 * k, 0.74 * k, 0.78 * k)
        ca = me.color_attributes.get('Col') or me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
        me.color_attributes.active_color = ca
        me.attributes.active_color = ca
        for d in ca.data:
            d.color = (base, base, base, 1.0)


def peel_material(src):
    """M_SoulEater_Peel: the body's material, double-sided (the halves show their insides as they open)."""
    m = src.copy()
    m.name = 'M_SoulEater_Peel'
    m.use_backface_culling = False
    return m


def maw_material(img):
    m = ck.make_material('M_SoulEater_Maw', img)
    m.use_backface_culling = False
    return m


# ---- the takes ----

LOOM_SECONDS = 6.0
LOOM_DROP = 0.14           # the hips' drop (knees bent astride her)
LOOM_SPINE = (40.0, 30.0, 16.0)
LOOM_NECK = (-14.0, 4.0)   # neck_01 lifts the head to her face, the head tips down onto it
LOOM_WRIST = (0.3, -0.74, 0.4)   # the wrists low either side of her, reaching down
LOOM_POLE = (1.0, 0.25, 0.8)
PEEL_SECONDS = 4.0
PEEL_OPEN = 128.0          # the outer halves' swing (deg)
PEEL_CURL = 24.0           # and their curl back over the cheeks
INNER_OPEN = 112.0         # the inner petals' fold out over the rim
HEAD_GROW = 1.4           # the head swells as it opens


def loom_pose(t, extra=None):
    """Astride her, bent at the waist over her; head about a metre over her face; breathing slow."""
    rots, locs = idle_pose(0.0)
    br = math.sin(2 * math.pi * t / LOOM_SECONDS)
    br2 = math.sin(2 * math.pi * t * 2 / LOOM_SECONDS + 0.7)
    a, g = _leg(LOOM_DROP)
    spread = 9.0
    pre = []
    for side, sx in (('l', 1.0), ('r', -1.0)):
        pre += [
            ('thigh_' + side, (0, 1, 0), sx * spread),
            ('thigh_' + side, (1, 0, 0), -a),
            ('calf_' + side, (1, 0, 0), a + g),
            ('foot_' + side, (1, 0, 0), -g),
            ('foot_' + side, (0, 1, 0), -sx * spread),
        ]
    e = extra or {}
    bend = [
        ('spine_01', (1, 0, 0), LOOM_SPINE[0] + 1.2 * br),
        ('spine_02', (1, 0, 0), LOOM_SPINE[1] + 1.6 * br),
        ('spine_03', (1, 0, 0), LOOM_SPINE[2] - 1.0 * br),
        ('neck_01', (1, 0, 0), LOOM_NECK[0] + e.get('neck', 0.0)),
        ('head', (1, 0, 0), LOOM_NECK[1] + 2.0 * br2 + e.get('head', 0.0)),
        ('head', (0, 1, 0), 7.0 + 2.5 * br + e.get('cock', 0.0)),
    ]
    locs = dict(locs)
    locs['pelvis'] = (0.0, 0.16, -LOOM_DROP)
    return pre + list(rots) + bend, locs


def loom_arms(ao, t, spread=0.0):
    bpy.context.view_layer.update()
    for side, sx in (('l', 1.0), ('r', -1.0)):
        w = Vector((LOOM_WRIST[0] * sx * (1 + spread), LOOM_WRIST[1], LOOM_WRIST[2]))
        sf._place_arm(ao, side, tuple(w), (LOOM_POLE[0] * sx, LOOM_POLE[1], LOOM_POLE[2]))
        bpy.context.view_layer.update()
        sf._turn_to(ao, f'hand_{side}', Vector((0.2 * sx, -0.55, -1.0)), 1.0)
        bpy.context.view_layer.update()


def set_local(ao, bone, axis, deg):
    """A bone's local rotation (its own frame: Y along the bone), absolute."""
    from mathutils import Quaternion
    pb = ao.pose.bones[bone]
    pb.rotation_mode = 'QUATERNION'
    pb.rotation_quaternion = Quaternion(Vector(axis), math.radians(deg)) @ pb.rotation_quaternion
    bpy.context.view_layer.update()


INNER_SIGN = {}


def open_petals(ao, outer, inner, quiver=0.0):
    """outer, inner: 0 shut .. 1 open. The halves swing out on their hinges and curl back; the inner petals fold out over the rim."""
    for side, sx in (('l', 1.0), ('r', -1.0)):
        set_local(ao, f'head_peel_{side}', (0, 1, 0), sx * (PEEL_OPEN * outer + quiver))
        set_local(ao, f'head_peel_{side}', (0, 0, 1), -sx * PEEL_CURL * outer * outer)
    for k in range(4):
        s = INNER_SIGN.get(k, 1.0)
        set_local(ao, f'head_peel_inner_{k}', (0, 1, 0), s * (INNER_OPEN * inner + quiver * 0.7 * (1 if k % 2 else -1)))


def peel_k(t):
    u = t
    seam = _ease(u / 0.6) * 0.06               # the seam parts: a crack of light
    outer = seam + _ease((u - 0.6) / 1.4) * 0.94
    inner = _ease((u - 1.6) / 1.4)
    push = _ease((u - 0.4) / 2.6)              # the head pushes down toward her
    grow = _ease((u - 1.0) / 2.4)
    quiver = (2.5 * math.sin(u * 37.0) * min(1.0, max(0.0, (u - 0.6) / 0.4))) if u < 3.6 else 0.0
    return outer, inner, push, grow, quiver


def peel_pose(t):
    outer, inner, push, grow, quiver = peel_k(t)
    rots, locs = loom_pose(0.0, {'neck': 10.0 * push, 'head': 8.0 * push, 'cock': -5.0 * push})
    g = 1.0 + (HEAD_GROW - 1.0) * grow
    return rots, locs, {'head': (g, g, g)}


def peel_post(ao, t):
    loom_arms(ao, 0.0, spread=0.08 * peel_k(t)[3])
    outer, inner, _push, _grow, quiver = peel_k(t)
    open_petals(ao, outer, inner, quiver)


# ---- 2.7's ending: the lift ----

LIFT_SECONDS = 1.8
HOLD_DROP = 0.03
HOLD_SPINE = (9.0, 7.0, 4.0)       # leaning in over what it holds up
HOLD_NECK = (6.0, 9.0)             # the hood tipped down onto her face
GRAB_WRIST = (0.2, -0.62, 0.34)    # her upper arms where she lies under it
HOLD_WRIST = (0.25, -0.52, 1.72)   # her upper arms (its long fingers round them), held up in front of its face
HOLD_POLE = (0.75, 0.5, -0.8)      # the elbows out, back and down under the hands: a mantis
LIFTPEEL_SECONDS = 2.6
LIFTPEEL_RUN = 3.2                 # how much of peel_k's clock the LiftPeel plays


def lift_k(t):
    u = t / LIFT_SECONDS
    return _ease(u / 0.24), _ease((u - 0.2) / 0.72)   # the reach down, the rise


def stand_pose(k, extra=None):
    """Between the Loom's bend (k = 1) and the hold at its full height (k = 0)."""
    rots, locs = idle_pose(0.0)
    mix = lambda hold, loom: hold + (loom - hold) * k  # noqa: E731
    drop = mix(HOLD_DROP, LOOM_DROP)
    a, g = _leg(drop)
    spread = mix(4.0, 9.0)
    pre = []
    for side, sx in (('l', 1.0), ('r', -1.0)):
        pre += [
            ('thigh_' + side, (0, 1, 0), sx * spread),
            ('thigh_' + side, (1, 0, 0), -a),
            ('calf_' + side, (1, 0, 0), a + g),
            ('foot_' + side, (1, 0, 0), -g),
            ('foot_' + side, (0, 1, 0), -sx * spread),
        ]
    e = extra or {}
    bend = [
        ('spine_01', (1, 0, 0), mix(HOLD_SPINE[0], LOOM_SPINE[0])),
        ('spine_02', (1, 0, 0), mix(HOLD_SPINE[1], LOOM_SPINE[1])),
        ('spine_03', (1, 0, 0), mix(HOLD_SPINE[2], LOOM_SPINE[2])),
        ('neck_01', (1, 0, 0), mix(HOLD_NECK[0], LOOM_NECK[0]) + e.get('neck', 0.0)),
        ('head', (1, 0, 0), mix(HOLD_NECK[1], LOOM_NECK[1]) + e.get('head', 0.0)),
        ('head', (0, 1, 0), 7.0 + e.get('cock', 0.0)),
    ]
    locs = dict(locs)
    locs['pelvis'] = (0.0, mix(0.03, 0.16), -drop)
    return pre + list(rots) + bend, locs


def lift_pose(t):
    _reach, rise = lift_k(t)
    return stand_pose(1.0 - rise)


def hold_arms(ao, reach, rise, shake=0.0):
    """The wrists from the Loom's hang down onto her (reach), then up with her to HOLD_WRIST (rise)."""
    bpy.context.view_layer.update()
    for side, sx in (('l', 1.0), ('r', -1.0)):
        w = Vector(LOOM_WRIST).lerp(Vector(GRAB_WRIST), reach).lerp(Vector(HOLD_WRIST), rise)
        w.x *= sx
        w.z += shake * (1.0 if side == 'l' else -0.6)
        pole = Vector(LOOM_POLE).lerp(Vector(HOLD_POLE), rise)
        sf._place_arm(ao, side, tuple(w), (pole.x * sx, pole.y, pole.z))
        bpy.context.view_layer.update()
        d = Vector((0.2 * sx, -0.55, -1.0)).lerp(Vector((-0.45 * sx, -1.0, 0.12)), max(reach * 0.5, rise))
        sf._turn_to(ao, f'hand_{side}', d, 1.0)
        bpy.context.view_layer.update()


def lift_arms(ao, t):
    reach, rise = lift_k(t)
    hold_arms(ao, reach, rise)


def liftpeel_pose(t):
    _outer, _inner, push, grow, _quiver = peel_k(t * LIFTPEEL_RUN / LIFTPEEL_SECONDS)
    rots, locs = stand_pose(0.0, {'neck': 5.0 * push, 'head': 6.0 * push, 'cock': -5.0 * push})
    g = 1.0 + (HEAD_GROW - 1.0) * grow
    return rots, locs, {'head': (g, g, g)}


def liftpeel_post(ao, t):
    outer, inner, _push, _grow, quiver = peel_k(t * LIFTPEEL_RUN / LIFTPEEL_SECONDS)
    hold_arms(ao, 1.0, 1.0, shake=0.0016 * quiver)
    open_petals(ao, outer, inner, quiver)


def report_lift(ao, lift, liftpeel):
    """Build log: where the face and the wrists are at the Lift's end and the LiftPeel's end (the scene's marks)."""
    sc = bpy.context.scene
    for act, f in ((lift, int(round(LIFT_SECONDS * 30))), (liftpeel, int(round(LIFTPEEL_SECONDS * 30)))):
        ao.animation_data.action = act
        sc.frame_set(f)
        p = face_world(ao)
        hl = ao.pose.bones['hand_l'].head
        el = ao.pose.bones['lowerarm_l'].head
        print(f'[{NAME}] {act.name} frame {f}: face at ({p.x:.3f}, {p.y:.3f}, {p.z:.3f}), left wrist ({hl.x:.3f}, {hl.y:.3f}, {hl.z:.3f}), left elbow ({el.x:.3f}, {el.y:.3f}, {el.z:.3f})')


def calibrate_inner(ao, maw):
    """Pick each inner hinge's sign so the petal's tip first moves out of the face (-Y)."""
    for k in range(4):
        pb = ao.pose.bones[f'head_peel_inner_{k}']
        bone_axis = (pb.tail - pb.head).normalized()
        tip = MAW_C + Vector((0, -0.034, 0))
        h = Vector(pb.head)
        from mathutils import Matrix
        R = Matrix.Rotation(math.radians(20), 3, bone_axis)
        moved = h + R @ (tip - h)
        INNER_SIGN[k] = 1.0 if moved.y < tip.y else -1.0


# ---------------------------------------------------------------------------
# The taking (P.1: the night the eaters take Leah's parents; art/lib/nightkit.py). Two holds,
# authored in the eater's own frame; the scene glides its root backward up the hall (the eater
# does not walk: it is moved, like the figure, and that is worse) and keeps the gripping hand
# on the parent's bone at runtime (src/scenes/flat/taking.ts).
# ---------------------------------------------------------------------------

SEIZE_SECONDS = 3.0
#: its right forearm across a man's collar (he stands SEIZE_GAP m in front of its axis, his back on its chest unit)
SEIZE_WRIST_R = (0.12, -0.50, 1.53)
SEIZE_POLE_R = (-0.55, -0.35, -1.0)   # the elbow down by its ribs (level, it read as a horn either side of its chest through the door crack)
#: its left round his waist under his set
SEIZE_WRIST_L = (-0.05, -0.58, 1.04)
SEIZE_POLE_L = (0.55, -0.3, -1.0)
SEIZE_GAP = 0.44

DRAG_SECONDS = 4.0
DRAG_DROP = 0.36
DRAG_SPINE = (38.0, 30.0, 18.0)
#: its right hand round an ankle a hand off the boards, well out in front of its feet
DRAG_WRIST_R = (-0.12, -0.84, 0.30)
DRAG_POLE_R = (-1.0, 0.5, 0.5)
#: the other hand's fingertips trailing by its knee
DRAG_WRIST_L = (0.40, -0.36, 0.34)
DRAG_POLE_L = (1.0, 0.4, 0.3)
#: where its face points while it holds her: the crack in the closet door (the same point her take looks at)
DRAG_LOOK = (0.0, -3.5, 0.72)


def seize_pose(t):
    """
    A_SoulEater_Seize (3 s loop): upright behind a man, leaning back against his weight, the
    right forearm locked across his collar and the left arm round his waist, the hood bent
    down over his shoulder and cocked; a slow sway, and a haul every second and a half.
    """
    rots, locs = idle_pose(0.0)
    sw = math.sin(2 * math.pi * t / SEIZE_SECONDS)
    haul = max(0.0, math.sin(2 * math.pi * t / 1.5)) ** 3
    rots = list(rots) + [
        ('spine_03', (1, 0, 0), 7.0 - 3.0 * haul), ('spine_02', (1, 0, 0), 3.0 - 2.0 * haul),
        ('neck_01', (1, 0, 0), 15.0 + 1.5 * sw), ('head', (1, 0, 0), 15.0 + 2.0 * sw), ('head', (0, 1, 0), 9.0 + 2.0 * sw),
        ('spine_01', (0, 1, 0), 1.5 * sw),
        ('pelvis', (1, 0, 0), -4.0 - 2.5 * haul),
    ]
    locs = dict(locs)
    locs['pelvis'] = (0.0, 0.02 * haul, -0.02)
    return rots, locs


def seize_arms(ao, t):
    t = t % SEIZE_SECONDS
    haul = max(0.0, math.sin(2 * math.pi * t / 1.5)) ** 3
    pull = Vector((0.0, 0.025 * haul, 0.0))
    nk.place_arm(ao, 'r', Vector(SEIZE_WRIST_R) + pull, SEIZE_POLE_R)
    nk.hand(ao, 'r', (1.0, 0.25, -0.1), (0, 1, 0))
    nk.place_arm(ao, 'l', Vector(SEIZE_WRIST_L) + pull, SEIZE_POLE_L)
    nk.hand(ao, 'l', (-1.0, 0.2, -0.15), (0, 1, 0))
    _plant(ao)


def _plant(ao, drop=0.0):
    """The ankles back under it where the rest pose has them (a lean or a stoop must not swing the boots)."""
    for side, sx in (('l', 1.0), ('r', -1.0)):
        ank = Vector(next(tl for n, _p, _h, tl, _r in BONES if n == 'calf_l'))
        ball = Vector(next(tl for n, _p, _h, tl, _r in BONES if n == 'foot_l'))
        d = ball - ank
        nk.place_leg(ao, side, Vector((ank.x * sx * (1.0 + 0.6 * drop), ank.y, ank.z)), (sx * (0.15 + 1.2 * drop), -1, 0.1))
        nk.foot(ao, side, Vector((d.x * sx, d.y, d.z)))


def drag_pose(t):
    """
    A_SoulEater_DragLow (4 s loop): stooped almost double over a body on the floor, the knees
    out, the right arm down and out ahead of it with an ankle in its hand a hand's height off
    the boards, the other hand's fingers trailing by its knee; the hood is lifted, the seam of
    its face turned to the closet door, and it does not move: a slow breath, the head tipping.
    """
    rots, locs = idle_pose(0.0)
    br = math.sin(2 * math.pi * t / DRAG_SECONDS)
    br2 = math.sin(2 * math.pi * t * 2 / DRAG_SECONDS + 0.7)
    rots = list(rots) + [
        ('spine_01', (1, 0, 0), DRAG_SPINE[0] + 1.0 * br), ('spine_02', (1, 0, 0), DRAG_SPINE[1] + 1.4 * br),
        ('spine_03', (1, 0, 0), DRAG_SPINE[2] - 0.8 * br),
        ('spine_03', (0, 0, 1), -7.0),                    # the right shoulder goes down with the arm
        ('pelvis', (1, 0, 0), 12.0),
    ]
    locs = dict(locs)
    locs['pelvis'] = (0.0, 0.22, -DRAG_DROP + 0.006 * br2)
    return rots, locs


def drag_arms(ao, t):
    t = t % DRAG_SECONDS
    br = math.sin(2 * math.pi * t / DRAG_SECONDS)
    nk.place_arm(ao, 'r', DRAG_WRIST_R, DRAG_POLE_R)
    nk.hand(ao, 'r', (0.05, -0.8, -0.6), (0, 0.3, -1))
    nk.place_arm(ao, 'l', DRAG_WRIST_L, DRAG_POLE_L)
    nk.hand(ao, 'l', (0.0, -0.25, -1.0))
    _plant(ao, DRAG_DROP)
    nk.look_at(ao, Vector(DRAG_LOOK), 1.0, neck=0.5)
    ck.pose_rotate(ao, 'head', tuple(nk.carried_dir(ao, 'head', (0, -1, 0))), 10.0 + 4.0 * br)   # cocked, listening


def key_take(ao, name, seconds, pose_fn, post=None, loop=False):
    """One-shot (loop False: the last key is the pose at `seconds`) or loop; the teeth rings never keyed."""
    skip = tuple(f'teeth_ring_{k}' for k in range(len(RINGS)))
    if loop:
        return ck.key_idle(ao, name, seconds, 30, pose_fn, step=2, post=post, skip=skip)
    times = [f / 30 for f in range(0, int(round(seconds * 30)) + 1)]
    it = iter(times)
    cur = [0.0]

    def pose(_t):
        cur[0] = next(it)
        return pose_fn(cur[0])
    return ck.key_idle(ao, name, seconds, 30, pose, step=1, skip=skip, post=(lambda a, _t: post(a, cur[0])) if post else None)


#: the maw's triangles come out of the legs and feet (the hands, the head, the shoulders are the read)
EATER_LADDER = [
    (('foot_', 'ball_'), 0.5),
    (('calf_',), 0.6),
    (('thigh_',), 0.75),
]


# ---------------------------------------------------------------------------
# P.1's closet (the climax): the thing comes to the closet Leah hides in. It stands at the
# doors, its left hand comes up and its long fingers curl round the edge of the left leaf (the
# fingertips over the leaf's inner face, the face she sees), and it stoops, slowly, in two
# movements, until its blank head is down at the crack, the seam of its face toward her eye.
# Then it holds, tilts its head, and goes. Authored in the eater's own frame with the closet
# where src/scenes/p1.ts stands it (mark peer_stand); the scene keeps the knuckles on the
# leaf's edge at runtime (flat/taking.ts holdOn), so the door can move under the hand.
#
#   A_SoulEater_DoorPeer      7 s one-shot: standing, head bowed at the crack, listening; the
#                             left hand rises to the leaf's edge (1.0-2.5 s), the fingers curl
#                             round it (2.0-2.9 s); the stoop (3.4-6.8 s, a stop half way): the
#                             legs all but straight, the back folded over from the hips, the
#                             head down to the crack's height, the
#                             face turned up into the girl's eye. Its last frame is held.
#   A_SoulEater_DoorTilt      4 s one-shot from the DoorPeer's last pose: the head tips over
#                             slowly on its side (PEER_TILT), pressing a few cm nearer the gap.
#   A_SoulEater_DoorWithdraw  3.2 s one-shot from the DoorTilt's last pose: the head rights,
#                             the fingers uncurl and the hand slides off the edge, the body
#                             rises out of the stoop to its full height, head still bowed.
# The long fingers: the gripping hand's finger bones scaled PEER_FINGER in all three takes.
# ---------------------------------------------------------------------------

PEER_SECONDS = 7.0
TILT_SECONDS = 4.0
WITHDRAW_SECONDS = 3.2
PEER_DROP = 0.25                    # the hips' drop at the bottom of the lean (m): the legs stay all but straight
PEER_BACK = 0.18                    # ...and how far they go back as the body folds down over them (m)
PEER_SPREAD = 0.0                   # the knees out (deg): never a squat
PEER_SPINE = (68.0, 36.0, 22.0)     # the back folded over from the hips to bring the head down to the crack
PEER_GRIP = (0.02, -0.78, 0.96)     # the left hand's middle knuckle on the leaf's edge
PEER_HAND = (-0.18, -1.0, 0.04)     # the hand's line, wrist to knuckles: in through the gap
PEER_PALM = (1.0, 0.25, 0.0)        # the palm toward the leaf (its left); the fingers curl to it
PEER_POLE_L = (1.0, 0.1, 0.7)       # the elbow out and up: a long arm folded like a leg
PEER_HANG_R = (-0.20, -0.30, 0.20)  # the other arm hanging straight down from the folded shoulder
PEER_POLE_R = (-0.35, 1.0, 0.1)
PEER_EYE = (-0.03, -1.13, 0.69)     # the girl's eye behind the crack
PEER_TILT = 30.0                    # the head on its side at the gap (deg)
PEER_FINGER = 1.5                   # the gripping hand's fingers, this long
PEER_CURL = (18.0, 100.0)           # each finger's two joints curled toward the palm (deg)
PEER_FINGERS = ('index', 'middle', 'ring', 'pinky')


def peer_k(t):
    """DoorPeer's clocks at t: reach (the hand up to the edge), curl, stoop (in two movements, a stop between), look."""
    reach = _ease((t - 1.0) / 1.5)
    curl = _ease((t - 2.0) / 0.9)
    stoop = 0.5 * _ease((t - 3.4) / 1.3) + 0.5 * _ease((t - 5.1) / 1.7)
    return reach, curl, stoop


def door_pose(stoop, push=0.0):
    """Standing at the doors (stoop 0) .. stooped with its head at the crack (stoop 1); `push` leans the head in."""
    rots, locs = idle_pose(0.0)
    drop = PEER_DROP * stoop
    a, g = _leg(drop)
    spread = PEER_SPREAD * stoop
    pre = []
    for side, sx in (('l', 1.0), ('r', -1.0)):
        pre += [
            ('thigh_' + side, (0, 1, 0), sx * spread),
            ('thigh_' + side, (1, 0, 0), -a),
            ('calf_' + side, (1, 0, 0), a + g),
            ('foot_' + side, (1, 0, 0), -g),
            ('foot_' + side, (0, 1, 0), -sx * spread),
        ]
    bend = [
        ('spine_01', (1, 0, 0), 4.0 + PEER_SPINE[0] * stoop + 3.0 * push),
        ('spine_02', (1, 0, 0), 3.0 + PEER_SPINE[1] * stoop + 3.0 * push),
        ('spine_03', (1, 0, 0), 2.0 + PEER_SPINE[2] * stoop),
        ('spine_02', (0, 1, 0), -6.0 * stoop),           # the left shoulder up toward the gripping hand
    ]
    locs = dict(locs)
    locs["pelvis"] = (0.0, PEER_BACK * stoop, -drop)
    scales = {f'{n}_01_l': (PEER_FINGER, PEER_FINGER, PEER_FINGER) for n in PEER_FINGERS}
    return pre + list(rots) + bend, locs, scales


def door_hands(ao, reach, curl, stoop):
    """The left hand from its hang to the leaf's edge (reach), the fingers round it (curl); the right one down by the boards."""
    bpy.context.view_layer.update()
    # the left: two passes, so the middle knuckle (not the wrist) lands on PEER_GRIP
    hang = ao.pose.bones['lowerarm_l'].tail.copy()
    line = Vector(PEER_HAND).normalized()
    target = Vector(PEER_GRIP)
    # on its way it swings out round the chest (never through it)
    out = Vector((0.22 * math.sin(math.pi * reach), 0.0, 0.0))
    w = hang.lerp(target - line * 0.15, reach) + out
    for _ in range(2):
        nk.place_arm(ao, 'l', w, PEER_POLE_L)
        nk.hand(ao, 'l', tuple(line), PEER_PALM, reach)
        bpy.context.view_layer.update()
        knuckle = ao.pose.bones['middle_01_l'].head
        wrist = ao.pose.bones['hand_l'].head
        w = hang.lerp(target - (knuckle - wrist), reach) + out
    bpy.context.view_layer.update()
    hl = ao.pose.bones['hand_l']
    along = (hl.tail - hl.head).normalized()
    palm = Vector(PEER_PALM)
    palm = (palm - along * palm.dot(along)).normalized()
    a1, a2 = (math.radians(c * curl) for c in PEER_CURL)
    for n in PEER_FINGERS:
        nk.turn_to(ao, f'{n}_01_l', along * math.cos(a1) + palm * math.sin(a1))
        nk.turn_to(ao, f'{n}_02_l', along * math.cos(a2) + palm * math.sin(a2))
    nk.turn_to(ao, 'thumb_01_l', along * 0.7 - palm * 0.5, curl)
    # the right: from its hang down to the boards beside it as it stoops
    hang = ao.pose.bones['lowerarm_r'].tail.copy()
    nk.place_arm(ao, 'r', hang.lerp(Vector(PEER_HANG_R), stoop), PEER_POLE_R)
    nk.hand(ao, 'r', (0.0, -0.45, -1.0), None, stoop)


def door_head(ao, stoop, tilt):
    """The face bowed to the crack standing, turned into her eye stooped; `tilt` deg on its side."""
    nk.look_at(ao, Vector(PEER_EYE), 0.55 + 0.45 * stoop, neck=0.5)
    if tilt:
        ck.pose_rotate(ao, 'head', tuple(nk.carried_dir(ao, 'head', (0, -1, 0))), -tilt)


def peer_pose(t):
    return door_pose(peer_k(t)[2])


def peer_post(ao, t):
    reach, curl, stoop = peer_k(t)
    _plant(ao)
    door_hands(ao, reach, curl, stoop)
    door_head(ao, stoop, 0.0)


def tilt_k(t):
    return PEER_TILT * _ease(t / 2.6), _ease(t / 3.4)


def tilt_pose(t):
    _tilt, push = tilt_k(t)
    return door_pose(1.0, push)


def tilt_post(ao, t):
    tilt, push = tilt_k(t)
    _plant(ao)
    door_hands(ao, 1.0, 1.0 + 0.08 * push, 1.0)
    door_head(ao, 1.0, tilt)


def withdraw_k(t):
    """The head rights, the fingers let go, the hand slides off, the body rises."""
    tilt = PEER_TILT * (1.0 - _ease(t / 0.9))
    curl = 1.0 - _ease((t - 0.3) / 0.7)
    reach = 1.0 - _ease((t - 0.7) / 1.5)
    stoop = 1.0 - _ease((t - 0.5) / 2.4)
    return tilt, curl, reach, stoop


def withdraw_pose(t):
    _tilt, _curl, _reach, stoop = withdraw_k(t)
    return door_pose(stoop, 1.0 - _ease(t / 0.8))


def withdraw_post(ao, t):
    tilt, curl, reach, stoop = withdraw_k(t)
    _plant(ao)
    door_hands(ao, reach, curl, stoop)
    door_head(ao, stoop, tilt)


# It leaves as it came, but backward: A_SoulEater_BackAway, a slow backward walk in place, the body
# bowed (under the door's head: 2.05 m at the scene's peerScale) and the face kept on the closet.
BACK_SECONDS = 1.3
BACK_SPEED = 1.1                    # m/s over the ground, away along its own back (+Y): the scene moves the root (paths.peer_leave)
BACK_DUTY = 0.62                    # the share of a stride a foot is down
BACK_DROP = 0.13
BACK_LIFT = 0.13


def back_foot(u):
    """One foot over the stride (u 0..1): its ankle's (y from under the hip, lift, toe pitch 0..1). Down, it stays where it stands as the body goes back over it."""
    half = BACK_SPEED * BACK_SECONDS * BACK_DUTY / 2
    u %= 1.0
    if u < BACK_DUTY:
        return half - 2 * half * (u / BACK_DUTY), 0.0, 0.0
    v = (u - BACK_DUTY) / (1.0 - BACK_DUTY)
    return -half + 2 * half * _ease(v), BACK_LIFT * math.sin(math.pi * v), math.sin(math.pi * v)


def back_pose(t):
    u = t / BACK_SECONDS
    rots, locs = idle_pose(0.0)
    s = math.sin(2 * math.pi * u)
    rots = list(rots) + [
        ('spine_01', (1, 0, 0), 20.0), ('spine_02', (1, 0, 0), 16.0), ('spine_03', (1, 0, 0), 14.0),
        ('spine_01', (0, 0, 1), 5.0 * s), ('spine_03', (0, 0, 1), -7.0 * s),
        ('upperarm_l', (1, 0, 0), -58.0 + 6.0 * s), ('upperarm_r', (1, 0, 0), -44.0 - 6.0 * s),   # the arms hang (the left still half out toward the door)
    ]
    locs = dict(locs)
    locs['pelvis'] = (0.035 * math.sin(2 * math.pi * (u - 0.06)), 0.05, -BACK_DROP + 0.022 * math.cos(4 * math.pi * (u - BACK_DUTY / 2)))
    return rots, locs


def back_post(ao, t):
    u = t / BACK_SECONDS
    ank = Vector(next(tl for n, _p, _h, tl, _r in BONES if n == 'calf_l'))
    ball = Vector(next(tl for n, _p, _h, tl, _r in BONES if n == 'foot_l'))
    d = ball - ank
    for side, sx, ph in (('l', 1.0, 0.0), ('r', -1.0, 0.5)):
        y, lift, toe = back_foot(u + ph)
        nk.place_leg(ao, side, Vector((ank.x * sx * 0.8, ank.y + y, ank.z + lift)), (sx * 0.15, -1, 0.1))
        nk.foot(ao, side, Vector((d.x * sx, d.y, d.z - 0.10 * toe)))
    # the face never leaves the closet
    nk.look_at(ao, Vector((0.0, -3.0, 0.72)), 0.9, neck=0.5)


def report_peer(ao, peer, tilt):
    """Build log: where the face and the gripping knuckle are at the DoorPeer's end (src/scenes/p1.ts stands it so)."""
    sc = bpy.context.scene
    for act, f in ((peer, int(round(PEER_SECONDS * 30))), (tilt, int(round(TILT_SECONDS * 30)))):
        ao.animation_data.action = act
        sc.frame_set(f)
        p = face_world(ao)
        k = ao.pose.bones['middle_01_l'].head
        tip = ao.pose.bones['middle_02_l'].tail
        print(f'[{NAME}] {act.name} bones (x, y):', {b: (round(ao.pose.bones[b].head.x, 3), round(ao.pose.bones[b].head.y, 3)) for b in ('pelvis', 'spine_03', 'head', 'upperarm_l', 'upperarm_r', 'hand_r', 'calf_l')})
        print(f'[{NAME}] {act.name} frame {f}: face at ({p.x:.3f}, {p.y:.3f}, {p.z:.3f}), knuckle ({k.x:.3f}, {k.y:.3f}, {k.z:.3f}), fingertip ({tip.x:.3f}, {tip.y:.3f}, {tip.z:.3f})')


def face_world(ao, at=None):
    """MAW_C (or `at`, rest frame) as the posed head carries it (armature space)."""
    bpy.context.view_layer.update()
    pb = ao.pose.bones['head']
    M = pb.matrix @ pb.bone.matrix_local.inverted()
    return M @ (at if at is not None else MAW_C)


def report_loom(ao, loom, peel_take):
    """Build log: where the face is (the opening's centre, armature space) in the Loom and at the PeelOpen's end, and how high the wrists are."""
    sc = bpy.context.scene
    for act, f in ((loom, 0), (peel_take, int(round(PEEL_SECONDS * 30)))):
        ao.animation_data.action = act
        sc.frame_set(f)
        p = face_world(ao)
        hl = ao.pose.bones['hand_l'].head
        print(f'[{NAME}] {act.name} frame {f}: face at ({p.x:.3f}, {p.y:.3f}, {p.z:.3f}), left wrist at ({hl.x:.3f}, {hl.y:.3f}, {hl.z:.3f})')


def preview_face(ao, path):
    """Leah's eye view: from on her back under it, looking up into the face (320 x 240), the maw lit from inside."""
    sc = bpy.context.scene
    p = face_world(ao)
    up = face_world(ao, MAW_C + Vector((0, 0, 0.1))) - p
    cam_d = bpy.data.cameras.new('FaceCam')
    cam_d.lens = 55
    cam = bpy.data.objects.new('FaceCam', cam_d)
    sc.collection.objects.link(cam)
    eye = Vector((0.0, p.y + 0.12, 0.18))
    cam.location = eye
    cam.rotation_euler = (p - eye).to_track_quat('-Z', 'Y').to_euler()
    ld = bpy.data.lights.new('MawLight', 'POINT')
    ld.energy = 0.8
    ld.color = (0.75, 0.9, 0.95)
    ld.shadow_soft_size = 0.02
    lo = bpy.data.objects.new('MawLight', ld)
    sc.collection.objects.link(lo)
    lo.location = face_world(ao, MAW_C + Vector((0, GLOW_Y - MAW_C.y - 0.01, 0)))
    kd = bpy.data.lights.new('Street', 'AREA')
    kd.energy = 40
    kd.size = 3
    ko = bpy.data.objects.new('Street', kd)
    sc.collection.objects.link(ko)
    ko.location = Vector((1.5, -3.0, 4.0))
    ko.rotation_euler = (p - ko.location).to_track_quat('-Z', 'Y').to_euler()
    old = sc.camera
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = 320, 240
    sc.render.filepath = path
    _ = up
    bpy.ops.render.render(write_still=True)
    sc.camera = old
    for o in (cam, lo, ko):
        bpy.data.objects.remove(o, do_unlink=True)


# ---------------------------------------------------------------------------
# 2.7's chase: the run (motion capture), the gallop, the swipe, the shriek
# ---------------------------------------------------------------------------
#
# The run is CMU subject 9's run (art/mocap/cmu/09_05.bvh; credit in its README): one stride cut
# from a left strike to a right strike, mirrored into a whole cycle, the travel taken off at its
# own mean speed (art/lib/mocapkit.py), scaled to the eater's legs (RUN_K) and pushed: the
# stride a little longer, the hips lower, the torso pitched well forward, the arms not swung
# like a man's but trailing wide behind it, a hitch on the right foot, and the head held level
# and dead ahead whatever the body does (the game then turns it onto Leah). The rig's own IK puts
# its ankles, knees and wrists on the clip's positions, so the CMU skeleton's rest pose never
# matters. Being in place at the clip's own speed, a planted foot slides back at exactly
# RUN_SPEED: the game plays the take at ground speed / RUN_SPEED and the feet never skate.
#
# The gallop is keyed by hand (CMU's all-fours trials hold no fast locomotion): a rotary gallop on
# its long arms and legs, the hind feet then the hands (GALLOP_FALLS), each planted limb sliding
# back at GALLOP_SPEED, the spine gathering and stretching, the head craned up level on her.
# The swipe rides the run's legs (its own clock from the run's phase 0: the game carries the
# run's phase on from its end); the shriek keys only the head's petals, so it plays over either
# gait at full weight.

import mocapkit as mc  # noqa: E402

RUN_CLIP = os.path.join(ROOT, 'art/mocap/cmu/09_05.bvh')
RUN_JOINTS = ('Hips', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot', 'LeftToeBase', 'RightToeBase',
              'Neck', 'LeftArm', 'RightArm', 'LeftHand', 'RightHand', 'Head')
RUN_SECONDS = 24 / 30          # one cycle (two strides; the clip's 0.75 s let out to a lope)
RUN_STRIDE_K = 1.06            # the stride pushed past the clip's (scaled) length
RUN_DROP = 0.17                # the hips lower than the clip's: a crouched lope
RUN_LEAN = (26.0, 20.0, 12.0)   # spine_01..03 pitched further forward than the clip (deg)
RUN_TWIST_K = 1.7              # the clip's shoulder twist, exaggerated
RUN_WIDE = 0.035               # the feet set wider than a man's
ARM_OUT, ARM_BACK, ARM_SWING, ARM_DOWN = 0.40, 0.36, 0.30, 0.60   # the wrist from the shoulder: out, behind, swing, down
GALLOP_SECONDS = 18 / 30
GALLOP_SPEED = 5.8             # authored ground speed (m/s): every planted limb slides back at it
GALLOP_DUTY = 0.27             # share of the cycle each limb is down
#: touchdown phase of each limb: hind left, hind right, fore left, fore right (rotary, a little uneven)
GALLOP_FALLS = {'hl': 0.0, 'hr': 0.09, 'fl': 0.43, 'fr': 0.55}
GALLOP_DROP = 0.50
GALLOP_PELVIS = 30.0
GALLOP_SPINE = (24.0, 20.0, 12.0)
GALLOP_FLEX = 9.0
SWIPE_SECONDS = 27 / 30
SWIPE_STRIKE = 0.32            # the claws at full reach (the game's chaseLungeStrike lands on it)
SHRIEK_SECONDS = 36 / 30
PEEL_BONES = ('head_peel_l', 'head_peel_r') + tuple(f'head_peel_inner_{k}' for k in range(4))
LOOK_FAR = 40.0

_RUN = {}


def run_data():
    """The cut cycle and its derived numbers (once)."""
    if not _RUN:
        import numpy as np
        c = mc.cut_half(RUN_CLIP, RUN_JOINTS, lead='LeftFoot')
        k = (_bone_len('thigh_l') + _bone_len('calf_l')) / mc.leg_length(RUN_CLIP)
        hm = c.joints['Hips'].mean(axis=0)
        ank = min(float(c.joints['LeftFoot'][:, 2].min()), float(c.joints['RightFoot'][:, 2].min()))
        rest_ank = Vector(next(t for n, _p, _h, t, _r in BONES if n == 'calf_l')).z
        trunk = c.joints['Neck'] - c.joints['Hips']
        pitch = np.degrees(np.arctan2(-trunk[:, 1], trunk[:, 2]))
        sw = c.joints['LeftHand'][:, 1] - c.joints['LeftArm'][:, 1]
        _RUN.update(c=c, k=k, hm=hm, lift=rest_ank - k * ank, pitch=float(pitch.mean()), swing=float(np.abs(sw - sw.mean()).max()), swm=float(sw.mean()))
        # the clip's travel per second (stretched to RUN_SECONDS), scaled and pushed
        _RUN['speed'] = c.stride * k * RUN_STRIDE_K / RUN_SECONDS
    return _RUN


def _v(a):
    return Vector((float(a[0]), float(a[1]), float(a[2])))


def _pulse(u, at, width, period=1.0):
    """A kick at phase `at` dying over `width` (phase units), wrapping."""
    w = (u - at) % period
    return math.exp(-w / width) * math.sin(min(math.pi, w / width * 1.6))


def run_trunk(t, extra=None):
    """The run's pelvis and spine at t (s): the clip's bob, sway, surge and twist, pitched forward, with the hitch."""
    R = run_data()
    c, k, hm = R['c'], R['k'], R['hm']
    u = (t / RUN_SECONDS) % 1.0
    H = c.at('Hips', u)
    nk_ = c.at('Neck', u) - H
    sh = c.at('LeftArm', u) - c.at('RightArm', u)
    dp = math.degrees(math.atan2(-nk_[1], nk_[2])) - R['pitch']
    twist = math.degrees(math.atan2(sh[1], sh[0])) * RUN_TWIST_K
    roll = -math.degrees(math.atan2(sh[2], sh[0])) * 1.5
    # wrong: the right foot lands hard (a hitch through the body), a twitch in the shoulders mid-stride
    hitch = 9.0 * _pulse(u, 0.5, 0.06) + 3.0 * _pulse(u, 0.0, 0.05)
    twitch = 6.0 * _pulse(u, 0.31, 0.025)
    e = extra or {}
    rots, locs = idle_pose(0.0)
    rots = list(rots) + [
        ('pelvis', (0, 0, 1), 0.35 * twist),
        ('spine_01', (1, 0, 0), RUN_LEAN[0] + 0.4 * dp + 0.4 * e.get('pitch', 0.0)),
        ('spine_02', (1, 0, 0), RUN_LEAN[1] + 0.35 * dp + 0.35 * e.get('pitch', 0.0)),
        ('spine_03', (1, 0, 0), RUN_LEAN[2] + 0.25 * dp + 0.25 * e.get('pitch', 0.0) - 0.4 * hitch),
        ('spine_02', (0, 0, 1), -0.35 * twist + 0.5 * e.get('twist', 0.0)),
        ('spine_03', (0, 0, 1), -0.45 * twist + twitch + 0.5 * e.get('twist', 0.0)),
        ('spine_02', (0, 1, 0), 0.5 * roll - hitch),
        ('spine_03', (0, 1, 0), 0.5 * roll + e.get('roll', 0.0)),
    ]
    locs = dict(locs)
    locs['pelvis'] = (k * (H[0] - hm[0]), k * RUN_STRIDE_K * (H[1] - hm[1]), k * (H[2] - hm[2]) - RUN_DROP - 0.03 * hitch / 9.0)
    return rots, locs


def run_pose(t):
    return run_trunk(t)


def run_legs(ao, t):
    """The ankles, knees and feet on the clip's (scaled), the soles on the ground in stance."""
    R = run_data()
    c, k, hm = R['c'], R['k'], R['hm']
    u = (t / RUN_SECONDS) % 1.0
    for side, nm, sx in (('l', 'Left', 1.0), ('r', 'Right', -1.0)):
        A = c.at(f'{nm}Foot', u)
        Kn = c.at(f'{nm}Leg', u)
        U = c.at(f'{nm}UpLeg', u)
        T = c.at(f'{nm}ToeBase', u)
        tgt = Vector((k * A[0] + sx * RUN_WIDE, k * RUN_STRIDE_K * (A[1] - hm[1]), k * A[2] + R['lift']))
        pole = _v(Kn) - (_v(U) + _v(A)) * 0.5
        pole.x = 0.15 * sx
        nk.place_leg(ao, side, tgt, tuple(pole))
        d = _v(T) - _v(A)
        d.y *= RUN_STRIDE_K
        nk.foot(ao, side, tuple(d.normalized()))


def run_arm_target(u, side):
    """A trailing arm (from the shoulder): wide, behind it, swinging with the clip's arm on that side; (wrist, pole, hand)."""
    R = run_data()
    c = R['c']
    nm, sx = ('Left', 1.0) if side == 'l' else ('Right', -1.0)
    hs = c.at(f'{nm}Hand', u) - c.at(f'{nm}Arm', u)
    w = max(-1.0, min(1.0, (hs[1] - R['swm']) / max(1e-3, R['swing'])))
    wob = 0.04 * math.sin(2 * math.pi * (u * 2 + (0.2 if side == 'l' else 0.65)))
    wrist = Vector((sx * (ARM_OUT + 0.10 * abs(w) + wob), ARM_BACK + ARM_SWING * w, -ARM_DOWN + 0.14 * max(0.0, -w)))
    pole = Vector((sx * 1.0, 0.25, 0.45))
    hand = Vector((sx * 0.35, 0.8 + 0.2 * w, -0.5))
    return wrist, pole, hand


def _arm(ao, side, wrist_rel, pole, hand):
    bpy.context.view_layer.update()
    s = ao.pose.bones[f'upperarm_{side}'].head.copy()
    nk.place_arm(ao, side, s + wrist_rel, tuple(pole))
    nk.hand(ao, side, tuple(hand))


def lock_head(ao, cock=9.0):
    """The head level and dead ahead (the game turns it onto her), cocked."""
    bpy.context.view_layer.update()
    h = ao.pose.bones['head'].head
    nk.look_at(ao, Vector((0.0, -LOOK_FAR, h.z + 0.05)), 1.0, neck=0.45)
    ck.pose_rotate(ao, 'head', tuple(nk.carried_dir(ao, 'head', (0, -1, 0))), cock)


def run_post(ao, t):
    run_legs(ao, t)
    u = (t / RUN_SECONDS) % 1.0
    for side in ('l', 'r'):
        _arm(ao, side, *run_arm_target(u, side))
    lock_head(ao)


# ---- the swipe: wind up, the claws across at her chest, overbalanced, back into the run ----

def swipe_k(t):
    """Weights of the swipe's beats at t: wind-up, strike, follow-through (each 0..1, summing <= 1)."""
    wind = nk.bump(0.0, 0.12, 0.14, SWIPE_STRIKE - 0.04, t)
    strike = nk.bump(0.14, SWIPE_STRIKE - 0.02, SWIPE_STRIKE + 0.02, 0.46, t)
    follow = nk.bump(SWIPE_STRIKE + 0.02, 0.46, 0.5, SWIPE_SECONDS - 0.04, t)
    return wind, strike, follow


def swipe_pose(t):
    wind, strike, follow = swipe_k(t)
    pitch = -14.0 * wind + 22.0 * strike + 30.0 * follow
    twist = -26.0 * wind + 30.0 * strike + 38.0 * follow
    roll = 6.0 * strike + 10.0 * follow
    return run_trunk(t, {'pitch': pitch, 'twist': twist, 'roll': roll})


SWIPE_R = {   # the right (striking) arm: wrist from the shoulder, elbow pole, hand line
    'wind': ((-0.55, 0.28, 0.30), (-1.0, 0.4, 0.5), (-0.2, -0.2, 1.0)),
    'strike': ((0.12, -1.0, -0.30), (-0.5, 0.1, -1.0), (0.45, -1.0, 0.05)),
    'follow': ((0.45, -0.55, -0.72), (-0.4, 0.2, -1.0), (0.8, -0.3, -0.5)),
}
SWIPE_L = {   # the left reaches too, lower, a beat behind
    'wind': ((0.52, 0.10, -0.35), (1.0, 0.3, 0.3), (0.3, -0.4, -0.6)),
    'strike': ((0.30, -0.80, -0.55), (1.0, 0.2, -0.6), (-0.1, -1.0, -0.3)),
    'follow': ((0.55, -0.35, -0.70), (1.0, 0.3, -0.4), (0.2, -0.6, -0.8)),
}


def swipe_post(ao, t):
    run_legs(ao, t)
    u = (t / RUN_SECONDS) % 1.0
    wind, strike, follow = swipe_k(t)
    rest = max(0.0, 1.0 - wind - strike - follow)
    for side, table in (('r', SWIPE_R), ('l', SWIPE_L)):
        w0, p0, h0 = run_arm_target(u, side)
        w, p, h = w0 * rest, p0 * rest, h0 * rest
        for key, kk in (('wind', wind), ('strike', strike), ('follow', follow)):
            a, b, c = table[key]
            w = w + Vector(a) * kk
            p = p + Vector(b) * kk
            h = h + Vector(c) * kk
        _arm(ao, side, w, p, h)
    lock_head(ao, cock=9.0 * rest)


# ---- the gallop: on all fours ----

def gallop_limb(u, fall):
    """A limb's place in its stride at phase u: (along, lift): along 0 at touchdown (forward) .. 1 at lift-off (back), then the swing forward."""
    w = (u - fall) % 1.0
    if w < GALLOP_DUTY:
        return w / GALLOP_DUTY, 0.0, True
    s = (w - GALLOP_DUTY) / (1.0 - GALLOP_DUTY)
    along = 1.0 - (s * s * (3 - 2 * s)) * 1.08 + 0.08 * s ** 4   # a reach past the touchdown, back onto it
    lift = math.sin(math.pi * s) ** 0.7
    return along, lift, False


def gallop_flex(u):
    """Spine: + gathered (after the hands land), - stretched (after the hind feet push)."""
    return math.cos(2 * math.pi * (u - 0.72))


def gallop_pose(t):
    u = (t / GALLOP_SECONDS) % 1.0
    f = gallop_flex(u)
    bob = 0.05 * math.cos(2 * math.pi * (u - 0.3)) + 0.025 * math.cos(4 * math.pi * (u - 0.32))
    jolt = 5.0 * _pulse(u, GALLOP_FALLS['fr'], 0.05)   # the right hand lands hard: a lurch
    rots, locs = idle_pose(0.0)
    rots = list(rots) + [
        ('pelvis', (1, 0, 0), GALLOP_PELVIS + 4.0 * f),
        ('spine_01', (1, 0, 0), GALLOP_SPINE[0] + GALLOP_FLEX * 0.45 * f),
        ('spine_02', (1, 0, 0), GALLOP_SPINE[1] + GALLOP_FLEX * 0.35 * f),
        ('spine_03', (1, 0, 0), GALLOP_SPINE[2] + GALLOP_FLEX * 0.2 * f - jolt),
        ('spine_02', (0, 0, 1), 6.0 * math.sin(2 * math.pi * (u - 0.45))),
        ('spine_03', (0, 1, 0), -jolt + 4.0 * math.sin(2 * math.pi * (u - 0.5))),
    ]
    locs = dict(locs)
    locs['pelvis'] = (0.0, 0.06 * f, -GALLOP_DROP + bob)
    return rots, locs


#: limb frames: the stance sweep (m) and where it is centred, from the hips / shoulders at rest
GALLOP_SWEEP = GALLOP_SPEED * GALLOP_DUTY * GALLOP_SECONDS
HIND_Y = 0.26          # the hind feet's stance centred this far behind the hips
FORE_Y = -0.08         # the hands' centred this far behind the shoulders' neutral place
WRIST_DOWN = 0.30      # the wrist's height with the hand planted, fingers clawed into the road
_GALLOP_SHOULDER = {}


def gallop_post(ao, t):
    u = (t / GALLOP_SECONDS) % 1.0
    rest_ank = Vector(next(tl for n, _p, _h, tl, _r in BONES if n == 'calf_l')).z
    for side, sx in (('l', 1.0), ('r', -1.0)):
        along, lift, down = gallop_limb(u, GALLOP_FALLS['h' + side])
        y = HIND_Y + GALLOP_SWEEP * (along - 0.5)
        # the swing tucks the foot up under it, the heel kicked high behind
        z = rest_ank + 0.42 * lift + 0.12 * lift * max(0.0, along - 0.5)
        nk.place_leg(ao, side, Vector((sx * 0.13, y, z)), (0.2 * sx, -1.0, 0.25))
        nk.foot(ao, side, (0.0, -0.6 - 0.3 * lift, -0.6 + 0.9 * lift))
    sy = _GALLOP_SHOULDER['y']
    for side, sx in (('l', 1.0), ('r', -1.0)):
        along, lift, down = gallop_limb(u, GALLOP_FALLS['f' + side])
        y = sy + FORE_Y + GALLOP_SWEEP * (along - 0.5)
        # the swing throws the hand out and up ahead of it, claws first, then slams it down
        z = WRIST_DOWN + 0.24 * lift
        y -= 0.30 * lift * (1.0 - along)
        wrist = Vector((sx * 0.26, y, z))
        nk.place_arm(ao, side, wrist, (sx * 0.4, 1.0, 0.1))
        if down:
            nk.hand(ao, side, (sx * 0.1, -0.45, -0.9))
        else:
            nk.hand(ao, side, (sx * 0.15, -0.95, -0.1 - 0.5 * (1.0 - lift)))
    lock_head(ao, cock=6.0)


def gallop_shoulder(ao):
    """Where the shoulders sit (y) in the gallop's trunk, averaged over the cycle: the hands' stance is centred under it."""
    ys = []
    for f in range(0, 18, 3):
        t = f / 30
        for pb in ao.pose.bones:
            pb.rotation_mode = 'QUATERNION'
            pb.rotation_quaternion = (1, 0, 0, 0)
            pb.location = (0, 0, 0)
        bpy.context.view_layer.update()
        rots, locs = gallop_pose(t)
        for bone, off in locs.items():
            pb = ao.pose.bones[bone]
            M = pb.matrix.copy()
            M.translation = M.translation + Vector(off)
            pb.matrix = M
            bpy.context.view_layer.update()
        for bone, axis, deg in rots:
            ck.pose_rotate(ao, bone, axis, deg)
        ys.append(ao.pose.bones['upperarm_l'].head.y)
    for pb in ao.pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
    bpy.context.view_layer.update()
    _GALLOP_SHOULDER['y'] = sum(ys) / len(ys)
    return _GALLOP_SHOULDER['y']


# ---- the shriek: the seam splits mid-stride and shuts (the petals only) ----

def shriek_k(t):
    crack = nk.ramp(0.0, 0.08, t) * 0.08
    burst = nk.bump(0.08, 0.24, 0.82, 1.0, t)
    quiver = 4.0 * math.sin(t * 41.0) * nk.bump(0.2, 0.3, 0.8, 0.95, t)
    return crack * (1.0 - burst) + 0.62 * burst, 0.75 * nk.bump(0.14, 0.32, 0.78, 0.98, t), quiver


def key_petals(ao, name, seconds, fn):
    """A take of the head's petals only (PEEL_BONES), keyed every frame; the last key the shut pose."""
    sc = bpy.context.scene
    frames = int(round(seconds * 30))
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    ao.animation_data.action = act
    for f in range(frames + 1):
        for pb in ao.pose.bones:
            pb.rotation_mode = 'QUATERNION'
            pb.rotation_quaternion = (1, 0, 0, 0)
            pb.location = (0, 0, 0)
            pb.scale = (1, 1, 1)
        bpy.context.view_layer.update()
        outer, inner, quiver = fn(f / 30 if f < frames else seconds)
        open_petals(ao, outer, inner, quiver)
        for b in PEEL_BONES:
            ao.pose.bones[b].keyframe_insert('rotation_quaternion', frame=f)
    for pb in ao.pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0)
    sc.frame_set(0)
    return act


# ---- the lunge as a body (2.7's near misses, src/chase/lungeLogic.ts): the pounce, the sprawl, the rise ----
#
#   A_SoulEater_Pounce   0.86 s one-shot: the gather (0..POUNCE_GATHER: down into its haunches on
#                        all fours, the spine bunched) and the leap (the hind legs thrown out
#                        straight behind, the spine stretched, both arms flung forward at head
#                        height, claws open), the hands coming down to land at the end. The game
#                        maps the gather and the air onto its own clock (`chaseLungeGather`,
#                        `chaseLungeAir`); the arc and the height are the game's (root motion: none).
#   A_SoulEater_Scrabble 0.48 s loop, in place: down on the road, low and splayed, every limb
#                        clawing short fast strokes for grip (the slide, the slam's foot, `down`).
#   A_SoulEater_Rise     0.55 s one-shot: from the Scrabble's first pose back up onto the
#                        gallop's first pose (the game's `chaseLungeRise`).

POUNCE_GATHER = 0.16           # = LUNGE_DEFAULTS.chaseLungeGather
POUNCE_SECONDS = 0.86          # gather + air (chaseLungeAir 0.7)
SCRABBLE_SECONDS = 0.48
RISE_SECONDS = 0.55
SPRAWL_DROP = 0.28             # the hips lower still than the gallop's on the road


def _mix(a, b, k):
    return Vector(nk.vmix(a, b, k))


def pounce_k(t):
    """(gather, stretch, land) weights at t."""
    gather = nk.bump(0.0, 0.08, POUNCE_GATHER - 0.02, POUNCE_GATHER + 0.10, t)
    stretch = nk.bump(POUNCE_GATHER - 0.04, POUNCE_GATHER + 0.12, 0.56, 0.76, t)
    land = nk.ramp(0.56, POUNCE_SECONDS, t)
    return gather, stretch, land


def pounce_pose(t):
    gather, stretch, land = pounce_k(t)
    rots, locs = gallop_pose(0.0)
    rots = list(rots) + [
        # gathered: bunched over its hands; flying: laid out flat along the leap; landing: the chest dropping onto its hands
        ('pelvis', (1, 0, 0), 8.0 * gather + 34.0 * stretch + 30.0 * land),
        ('spine_01', (1, 0, 0), 12.0 * gather - 10.0 * stretch - 4.0 * land),
        ('spine_02', (1, 0, 0), 10.0 * gather - 8.0 * stretch + 4.0 * land),
        ('spine_03', (1, 0, 0), 6.0 * gather - 12.0 * stretch + 6.0 * land),
    ]
    locs = dict(locs)
    x, y, z = locs['pelvis']
    locs['pelvis'] = (x, y + 0.12 * gather - 0.10 * stretch, z - 0.16 * gather + 0.12 * stretch)
    return rots, locs


def pounce_post(ao, t):
    gather, stretch, land = pounce_k(t)
    rest_ank = Vector(next(tl for n, _p, _h, tl, _r in BONES if n == 'calf_l')).z
    sy = _GALLOP_SHOULDER['y']
    for side, sx in (('l', 1.0), ('r', -1.0)):
        # hind legs: under it in the gather, flung out straight behind in the leap, tucked to land
        a = Vector((sx * 0.16, HIND_Y - 0.12, rest_ank))
        b = Vector((sx * 0.20, HIND_Y + 0.95, rest_ank + 0.30))
        c = Vector((sx * 0.18, HIND_Y + 0.55, rest_ank + 0.22))
        k1 = nk.ramp(POUNCE_GATHER - 0.04, POUNCE_GATHER + 0.14, t)
        tgt = _mix(_mix(a, b, k1), c, land)
        nk.place_leg(ao, side, tgt, (0.2 * sx, -1.0, 0.25))
        nk.foot(ao, side, tuple(nk.vmix(Vector((0.0, -0.6, -0.6)), Vector((0.0, 0.3, -0.95)), k1 * (1.0 - land))))
    for side, sx in (('l', 1.0), ('r', -1.0)):
        # the arms: planted in the gather, flung forward at head height in the leap, claws first to land
        a = Vector((sx * 0.30, sy + FORE_Y, WRIST_DOWN))
        b = Vector((sx * 0.34, sy - 1.05, WRIST_DOWN + 0.30))
        c = Vector((sx * 0.36, sy - 0.85, WRIST_DOWN - 0.05))
        k1 = nk.ramp(POUNCE_GATHER - 0.02, POUNCE_GATHER + 0.16, t)
        wrist = _mix(_mix(a, b, k1), c, land)
        nk.place_arm(ao, side, wrist, (sx * 0.6, 0.6, 0.4))
        open_hand = Vector((sx * 0.25, -1.0, 0.25))
        down = Vector((sx * 0.1, -0.45, -0.9))
        nk.hand(ao, side, tuple(_mix(_mix(down, open_hand, k1), down, land)))
    lock_head(ao, cock=4.0)


def scrabble_targets(u, k=1.0):
    """The clawing limbs at phase u (k: the stroke's size): {(limb, side): (target, pole, dir)}."""
    rest_ank = Vector(next(tl for n, _p, _h, tl, _r in BONES if n == 'calf_l')).z
    sy = _GALLOP_SHOULDER['y']
    out = {}
    for side, sx, ph in (('l', 1.0, 0.0), ('r', -1.0, 0.5)):
        w = 2 * math.pi * (u + ph)
        out[('leg', side)] = (Vector((sx * (0.13 + 0.22 * k), HIND_Y + 0.10 * k + 0.22 * k * math.sin(w), rest_ank + 0.10 * k * max(0.0, math.cos(w)))),
                              (0.6 * sx, -1.0, 0.1), (sx * 0.3 * k, -0.6, -0.6))
        w2 = 2 * math.pi * (u + ph + 0.27)
        out[('arm', side)] = (Vector((sx * (0.26 + 0.20 * k), sy + FORE_Y - 0.10 * k + 0.20 * k * math.sin(w2),
                                      WRIST_DOWN - 0.08 * k + 0.12 * k * max(0.0, math.cos(w2)))),
                              (sx * 0.8, 0.8, 0.1), (sx * (0.1 + 0.3 * k), -0.5, -0.85))
    return out


def scrabble_trunk(u, k):
    rots, locs = gallop_pose(0.0)
    jerk = 5.0 * math.sin(2 * math.pi * u * 2) * k
    rots = list(rots) + [
        ('pelvis', (1, 0, 0), 22.0 * k),
        ('spine_01', (1, 0, 0), 8.0 * k),
        ('spine_02', (1, 0, 0), 6.0 * k),
        ('spine_03', (1, 0, 0), -6.0 * k + jerk),
        ('spine_02', (0, 1, 0), 7.0 * k * math.sin(2 * math.pi * u)),
        ('spine_03', (0, 0, 1), 9.0 * k * math.sin(2 * math.pi * (u + 0.2))),
    ]
    locs = dict(locs)
    x, y, z = locs['pelvis']
    locs['pelvis'] = (x, y, z - SPRAWL_DROP * k)
    return rots, locs


def scrabble_pose(t):
    return scrabble_trunk((t / SCRABBLE_SECONDS) % 1.0, 1.0)


def _scrabble_limbs(ao, u, k, gallop_k):
    T = scrabble_targets(u, k)
    for side in ('l', 'r'):
        tgt, pole, d = T[('leg', side)]
        nk.place_leg(ao, side, tgt, pole)
        nk.foot(ao, side, d)
    for side in ('l', 'r'):
        tgt, pole, d = T[('arm', side)]
        nk.place_arm(ao, side, tgt, pole)
        nk.hand(ao, side, d)
    lock_head(ao, cock=14.0 * k)


def scrabble_post(ao, t):
    _scrabble_limbs(ao, (t / SCRABBLE_SECONDS) % 1.0, 1.0, 0.0)


def rise_pose(t):
    k = 1.0 - nk.ease(min(1.0, t / RISE_SECONDS))
    return scrabble_trunk(0.0, k)


def rise_post(ao, t):
    k = 1.0 - nk.ease(min(1.0, t / RISE_SECONDS))
    if k < 1e-3:
        gallop_post(ao, 0.0)
        return
    _scrabble_limbs(ao, 0.0, k, 1.0 - k)



def report_chase(ao, run, gallop):
    """Build log: the authored ground speeds (scenes.json 2_7 tuning eaterRunSpeed / eaterGallopSpeed) and the feet's slide in stance."""
    R = run_data()
    print(f'[{NAME}] A_SoulEater_Run: {RUN_SECONDS:.3f} s a cycle, stride {R["speed"] * RUN_SECONDS:.3f} m, ground speed {R["speed"]:.3f} m/s (clip {R["c"].speed:.2f} m/s x {R["k"]:.3f})')
    print(f'[{NAME}] A_SoulEater_Gallop: {GALLOP_SECONDS:.3f} s a cycle, stride {GALLOP_SPEED * GALLOP_SECONDS:.3f} m, ground speed {GALLOP_SPEED:.3f} m/s')
    sc = bpy.context.scene
    for act, secs in ((run, RUN_SECONDS), (gallop, GALLOP_SECONDS)):
        ao.animation_data.action = act
        lows = []
        for f in range(int(round(secs * 30))):
            sc.frame_set(f)
            lows.append((round(ao.pose.bones['foot_l'].head.z, 3), round(ao.pose.bones['foot_l'].head.y, 3)))
        print(f'[{NAME}] {act.name} left ankle (z, y) by frame: {lows}')
        if act is gallop:
            hands = []
            for f in range(int(round(secs * 30))):
                sc.frame_set(f)
                hands.append((round(ao.pose.bones['hand_l'].head.z, 3), round(ao.pose.bones['hand_l'].head.y, 3)))
            print(f'[{NAME}] {act.name} left wrist (z, y) by frame: {hands}')


# ---------------------------------------------------------------------------

def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = 'METRIC'
    sc.unit_settings.scale_length = 1.0

    b = ck.Builder()
    sf.build_body(b)
    body = b.to_object('SK_SoulEater', sharp_angle=55)
    # the Halcyon rig: a part of its own, so a scene can show the thing without it (P.1)
    bs = ck.Builder()
    front, back, zc_f, zc_b = sf.build_rig(bs)
    suit = bs.to_object('suit', sharp_angle=55)
    scr_f = pk.suit_screen('screen_front', sf.UNITS['front'])
    scr_b = pk.suit_screen('screen_back', sf.UNITS['back'])

    # light baked in the figure's frame (its constants), then the warp to the eater's proportions
    ck.bake_ao_vertex_colors(body, samples=48, distance=0.3, strength=0.85, lift=0.1)
    ck.bake_ao_vertex_colors(suit, others=(body,), samples=48, distance=0.3, strength=0.85, lift=0.1)
    for o in (body, suit):
        ck.multiply_vertex_colors(o, lambda co, n: 0.6 + 0.4 * min(1.0, max(0.0, co.z / 1.0)) ** 0.5)
        sf.bake_screen_light(o, zc_f, front)
    for o in (body, suit, scr_f, scr_b):
        warp_mesh(o)
    # the figure's coat, sleeves, trousers, boots and hood go: the hands stay
    keep_hands(body)
    remap_suit_uvs(suit)
    decimate_suit(suit)
    # the head: sculpted (build_head)
    head, head_thz = build_head()

    # the generated body: fitted to the bones, cut at the neck and the wrists, lit and painted
    fit = load_fit()
    ai_low, ai_high, front_view = build_ai_body(fit)
    fixed = ck.tri_count(body) + ck.tri_count(head) + ck.tri_count(suit) + 4 + MAW_TRIS
    finish_ai_body(ai_low, ai_high, pk.TRI_BUDGET - fixed - 12)
    ck.bake_ao_vertex_colors(ai_low, others=(body, head), samples=48, distance=0.3, strength=0.9, lift=0.08)
    ck.multiply_vertex_colors(ai_low, lambda co, n: 0.62 + 0.38 * min(1.0, max(0.0, co.z / 1.2)) ** 0.5)
    bake_creature_light(ai_low)
    ck.bake_ao_vertex_colors(head, others=(ai_low,), samples=48, distance=0.12, strength=0.8, lift=0.12)
    bake_head_light(head, head_thz)
    sample = mf.concept_projection(os.path.join(AI_DIR, fit['concept']), front_view)
    body_rgb, body_mask, body_pos = mf.bake_projection(ai_low, ai_high, sample, tuple(c * 2 for c in AI_RECT), 512,
                                                       back_dark=fit.get('back_dark', 0.45), positions=True)
    print(f'[{NAME}] generated body painted: {body_mask[:256].mean():.2f} of its texels from the concept')
    bpy.data.objects.remove(ai_high, do_unlink=True)
    tex_path = os.path.join(ROOT, 'art/textures/T_SoulEater_D.png')
    img = paint_eater(tex_path, os.path.join(ROOT, 'art/textures/hires/T_SoulEater_D.png'), body_rgb, body_mask, body_pos)
    mat = ck.make_material('M_SoulEater', img)
    for o in (body, suit, ai_low, head):
        o.data.materials.clear()
        o.data.materials.append(mat)
    for o, nm in ((scr_f, 'M_Screen_Front'), (scr_b, 'M_Screen_Back')):
        o.data.materials.append(pk.screen_material(nm))
    for o in bpy.context.view_layer.objects:
        o.select_set(o in (body, ai_low, head))
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()

    # the ending's head: the face cut free (peel), the maw under it, the glow in it
    peel, rim = split_peel(body)
    peel.data.materials.clear()
    peel.data.materials.append(peel_material(mat))
    maw, glow = build_maw(rim)
    fit_maw_under(maw, glow, peel, body, rim)
    to_front = lambda c: (MAW_C + Vector((0, -0.15, 0))) - c  # noqa: E731
    orient_faces(maw, to_front)
    orient_faces(glow, to_front)
    maw_img = paint_maw(os.path.join(ROOT, 'art/textures/T_SoulEaterMaw_D.png'))
    maw.data.materials.append(maw_material(maw_img))
    glow.data.materials.append(maw.data.materials[0])
    bake_maw_light(maw, glow)
    meshes = [body, suit, peel, maw, glow, scr_f, scr_b]
    # the maw's triangles come out of the feet and legs (never the hands, the head or the shoulders)
    after = ck.decimate_to_budget(meshes, pk.TRI_BUDGET, ladder=EATER_LADDER)
    print(f'[{NAME}] decimated to {after} triangles')

    bones = BONES + peel_bones() + inner_bones(rim) + ring_bones()
    ao = ck.make_armature(bones)
    ck.bind(meshes, ao)
    ck.rebind_rest(ao, meshes, [('upperarm_l', (0, 1, 0), -sf.A_POSE), ('upperarm_r', (0, 1, 0), sf.A_POSE)])
    calibrate_inner(ao, maw)
    rings = tuple(f'teeth_ring_{k}' for k in range(len(RINGS)))
    idle = ck.key_idle(ao, 'A_SoulEater_Idle', 12.0, 30, idle_pose, step=3, skip=('head',) + rings)
    unfold = key_take(ao, 'A_SoulEater_Unfold', UNFOLD_SECONDS, unfold_pose, post=unfold_arms)
    loom = key_take(ao, 'A_SoulEater_Loom', LOOM_SECONDS, loom_pose, post=loom_arms, loop=True)
    peel_take = key_take(ao, 'A_SoulEater_PeelOpen', PEEL_SECONDS, peel_pose, post=peel_post)
    seize = key_take(ao, 'A_SoulEater_Seize', SEIZE_SECONDS, seize_pose, post=seize_arms, loop=True)
    drag = key_take(ao, 'A_SoulEater_DragLow', DRAG_SECONDS, drag_pose, post=drag_arms, loop=True)
    lift = key_take(ao, 'A_SoulEater_Lift', LIFT_SECONDS, lift_pose, post=lift_arms)
    liftpeel = key_take(ao, 'A_SoulEater_LiftPeel', LIFTPEEL_SECONDS, liftpeel_pose, post=liftpeel_post)
    chase_skip = tuple(f'teeth_ring_{k}' for k in range(len(RINGS))) + PEEL_BONES
    run = ck.key_idle(ao, 'A_SoulEater_Run', RUN_SECONDS, 30, run_pose, step=1, post=run_post, skip=chase_skip)
    gallop_shoulder(ao)
    gallop = ck.key_idle(ao, 'A_SoulEater_Gallop', GALLOP_SECONDS, 30, gallop_pose, step=1, post=gallop_post, skip=chase_skip)
    swipe = nk.one_shot(ao, 'A_SoulEater_Swipe', SWIPE_SECONDS, swipe_pose, post=swipe_post, skip=chase_skip)
    shriek = key_petals(ao, 'A_SoulEater_Shriek', SHRIEK_SECONDS, shriek_k)
    takes = [idle, unfold, loom, peel_take, seize, drag, lift, liftpeel, run, gallop, swipe, shriek]
    # P.1's closet: the thing at the doors (appended: the takes list and the names list end in step)
    peer = key_take(ao, 'A_SoulEater_DoorPeer', PEER_SECONDS, peer_pose, post=peer_post)
    peer_tilt = key_take(ao, 'A_SoulEater_DoorTilt', TILT_SECONDS, tilt_pose, post=tilt_post)
    peer_back = key_take(ao, 'A_SoulEater_DoorWithdraw', WITHDRAW_SECONDS, withdraw_pose, post=withdraw_post)
    takes += [peer, peer_tilt, peer_back]
    # 2.7's lunge as a body (appended: the takes list and the names list end in step)
    pounce = nk.one_shot(ao, 'A_SoulEater_Pounce', POUNCE_SECONDS, pounce_pose, post=pounce_post, skip=chase_skip)
    scrabble = ck.key_idle(ao, 'A_SoulEater_Scrabble', SCRABBLE_SECONDS, 30, scrabble_pose, step=1, post=scrabble_post, skip=chase_skip)
    rise = nk.one_shot(ao, 'A_SoulEater_Rise', RISE_SECONDS, rise_pose, post=rise_post, skip=chase_skip)
    takes += [pounce, scrabble, rise]
    # P.1's closet again: it backs away (appended)
    back = ck.key_idle(ao, 'A_SoulEater_BackAway', BACK_SECONDS, 30, back_pose, step=1, post=back_post, skip=chase_skip)
    takes += [back]
    clear = ck.assert_hands_clear(ao, body, [scr_f, scr_b], takes)
    print(f'[{NAME}] hands clear of the screens: {clear}')
    report_loom(ao, loom, peel_take)
    report_lift(ao, lift, liftpeel)
    report_peer(ao, peer, peer_tilt)
    report_chase(ao, run, gallop)
    ao.animation_data.action = idle
    sc.frame_start, sc.frame_end = 0, int(round(12.0 * 30))

    hb = max((body.matrix_world @ v.co).z for v in body.data.vertices)
    parts = {o.name: ck.tri_count(o) for o in meshes}
    tris = sum(parts.values())
    print(f'[{NAME}] height {hb:.3f} m; triangles: {parts}, total {tris}')
    assert tris < 3000, tris

    objs = [ao] + meshes
    os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
    ck.export_glb(os.path.join(ROOT, 'public/assets/models/SK_SoulEater.glb'), objs)
    names = ['A_SoulEater_Idle', 'A_SoulEater_Unfold', 'A_SoulEater_Loom', 'A_SoulEater_PeelOpen', 'A_SoulEater_Seize', 'A_SoulEater_DragLow',
             'A_SoulEater_Lift', 'A_SoulEater_LiftPeel', 'A_SoulEater_Run', 'A_SoulEater_Gallop', 'A_SoulEater_Swipe', 'A_SoulEater_Shriek',
             'A_SoulEater_DoorPeer', 'A_SoulEater_DoorTilt', 'A_SoulEater_DoorWithdraw',
             'A_SoulEater_Pounce', 'A_SoulEater_Scrabble', 'A_SoulEater_Rise', 'A_SoulEater_BackAway']
    fbx_takes = pk.export_fbx_takes(os.path.join(ROOT, 'art/export/unreal/SK_SoulEater.fbx'), objs, ao, takes)
    pk.assert_takes(os.path.join(ROOT, 'art/export/unreal/SK_SoulEater.fbx'), names)
    print(f'[{NAME}] FBX takes: {fbx_takes}')
    img.filepath = '//../textures/T_SoulEater_D.png'
    maw_img.filepath = '//../textures/T_SoulEaterMaw_D.png'
    ck.save_blend(os.path.join(ROOT, 'art/source/SK_SoulEater.blend'))
    img.filepath = tex_path
    maw_img.filepath = os.path.join(ROOT, 'art/textures/T_SoulEaterMaw_D.png')
    if 'no-previews' not in FLAGS:
        sc.frame_set(0)
        ck.render_turnaround(1.25, 2.2, os.path.join(ROOT, 'art/previews/SK_SoulEater'), dist=4.0)
        ao.animation_data.action = unfold
        for tt in (0.0, 0.5, 1.0):
            sc.frame_set(int(round(tt * 30)))
            ck.render_turnaround(0.9, 2.2, os.path.join(ROOT, f'art/previews/SK_SoulEater_Unfold_t{int(tt * 10):02d}'), dist=4.0,
                                 views=[('threequarter', 50)])
        ao.animation_data.action = loom
        sc.frame_set(0)
        ck.render_turnaround(0.9, 2.0, os.path.join(ROOT, 'art/previews/SK_SoulEater_Loom'), dist=3.6, views=[('side', 90), ('threequarter', 40)])
        ao.animation_data.action = peel_take
        for tt in (1.0, 2.0, 4.0):
            sc.frame_set(int(round(tt * 30)))
            preview_face(ao, os.path.join(ROOT, f'art/previews/SK_SoulEater_PeelOpen_t{int(tt * 10):02d}.png'))
        ao.animation_data.action = idle
        sc.frame_set(0)
    if 'no-previews' not in FLAGS or 'night-previews' in FLAGS:
        pdir = KV.get('previews', os.path.join(ROOT, 'art/previews'))
        nk.preview(ao, seize, (0.0, 0.4), os.path.join(pdir, 'SK_SoulEater_Seize'), (0, -0.2, 1.2), 4.2)
        nk.preview(ao, drag, (0.0,), os.path.join(pdir, 'SK_SoulEater_DragLow'), (0, -0.4, 0.8), 4.2)
        nk.preview(ao, lift, (0.4, 1.0, LIFT_SECONDS), os.path.join(pdir, 'SK_SoulEater_Lift'), (0, -0.3, 1.2), 4.6)
        nk.preview(ao, liftpeel, (LIFTPEEL_SECONDS,), os.path.join(pdir, 'SK_SoulEater_LiftPeel'), (0, -0.3, 1.6), 3.2)
        nk.preview(ao, peer, (3.4, 5.1, PEER_SECONDS), os.path.join(pdir, 'SK_SoulEater_DoorPeer'), (0, -0.2, 1.1), 4.2)
        nk.preview(ao, back, (0.0, 0.4, 0.8, 1.2), os.path.join(pdir, 'SK_SoulEater_BackAway'), (0, 0, 1.1), 4.2)
        bpy.context.view_layer.update()
        for act, bones in ((seize, ('hand_r', 'hand_l')), (drag, ('hand_r', 'hand_l', 'head'))):
            ao.animation_data.action = act
            sc.frame_set(0)
            print(f'[{NAME}] {act.name}:', {b: tuple(round(v, 3) for v in ao.pose.bones[b].head) for b in bones})
        ao.animation_data.action = idle
        sc.frame_set(0)
    if 'chase-previews' in FLAGS:
        pdir = KV.get('previews', os.path.join(ROOT, 'art/previews'))
        nk.preview(ao, run, (0.0, 0.2, 0.4, 0.6), os.path.join(pdir, 'SK_SoulEater_Run'), (0, -0.2, 1.1), 5.0)
        nk.preview(ao, gallop, (0.0, 0.15, 0.3, 0.45), os.path.join(pdir, 'SK_SoulEater_Gallop'), (0, -0.4, 0.7), 5.0)
        nk.preview(ao, swipe, (0.12, SWIPE_STRIKE, 0.5), os.path.join(pdir, 'SK_SoulEater_Swipe'), (0, -0.4, 1.1), 5.0)
        nk.preview(ao, pounce, (0.1, 0.4, 0.78), os.path.join(pdir, 'SK_SoulEater_Pounce'), (0, -0.4, 0.8), 5.0)
        nk.preview(ao, scrabble, (0.0, 0.24), os.path.join(pdir, 'SK_SoulEater_Scrabble'), (0, -0.4, 0.5), 5.0)
        nk.preview(ao, rise, (0.25,), os.path.join(pdir, 'SK_SoulEater_Rise'), (0, -0.4, 0.6), 5.0)
        nk.preview(ao, shriek, (0.5,), os.path.join(pdir, 'SK_SoulEater_Shriek'), (0, -0.1, 1.9), 1.6, views=(('front', 0), ('threequarter', 35)))
        ao.animation_data.action = idle
        sc.frame_set(0)
    print(f'[{NAME}] done')


if __name__ == '__main__':
    main()
