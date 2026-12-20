"""
SK_LeahYoung: Leah at nine, the night of the first attack and the morning after (P.1,
P.2; asset id model.leah_young).

    <blender python> art/build_leah_young.py -- [no-previews]

A child, 1.32 m, with a child's proportions (not a scaled adult): a big head on a short
neck (about seven of Leah's heads tall against her nine), narrow shoulders, a high
waist, short limbs, small hands and feet. The same face as adult Leah (the people kit's head
is her design: the same eye, brow, nose and mouth placement) made young: a short lower
face under a fuller cranium, round cheeks, a small nose and chin, bigger eyes. Her
dark-brown hair loose to the shoulders with two locks framing her face. Faded blue
flannel pyjamas, an oversized oatmeal cardigan over them (her mother's, the sleeves
past her wrists), grey wool socks with a felt sole.

She is the player body in P.1: in first person only her forearms and hands show,
holding the small TV (SM_PortableTV, parented by the scene to spine_03 or hand_r)
against her chest: A_LeahYoung_HoldTV.

Takes: A_LeahYoung_Idle (6 s, scared and small: shoulders up, quick shallow breath),
A_LeahYoung_HoldTV (4 s loop: the TV hugged to her chest with both arms "like a teddy
bear"), A_LeahYoung_Huddle (6 s loop: sitting on the closet floor, knees up, the TV
hugged between chest and knees, her head down on it). The jaw is left unkeyed.
"""

import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib'))

import bpy  # noqa: E402,F401
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402
import charkit as ck  # noqa: E402
import peoplekit as pk  # noqa: E402
import nightkit as nk  # noqa: E402
from peoplekit import swatch  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FLAGS, KV = ck.parse_args(sys.argv)
NAME = 'LeahYoung'
H = 1.32
K = H / 1.68

B = pk.BodySpec(
    k=K, shoulder_z=1.040, sw=0.132, neck_r=0.040,
    chest=(0.945, 0.122, 0.088, 0.080), waist=(0.820, 0.118, 0.086, 0.076),
    hip=(0.705, 0.124, 0.080, 0.084), seat=(0.645, 0.126, 0.080, 0.088), crotch=0.590,
    knee_z=0.357, ankle_z=0.062, hip_x=0.064, foot_x=0.068,
    arm_r=0.035, fore_r=0.032, wrist_r=0.022, thigh_r=0.059, knee_r=0.043, calf_r=0.042, ankle_r=0.031,
    hand_s=0.70, elbow_z=0.818, wrist_z=0.640, elbow_dx=0.028, wrist_dx=0.036,
)
HEAD = pk.Head.scaled(
    s=1.07, cz=1.03, fz=0.74, crown_z=1.06, eye=H - 0.118 - 0.008, y0=-0.004,
    feat=dict(brow=0.35, glabella=0.4, sockets=0.75, undereye=0.5, cheekbones=0.45, hollows=0.0, chin=0.65, jawangle=0.35,
              temples=0.5, nostrils=0.7, bridge=0.5, upperlip=1.1, lowerlip=1.2, cheeks=0.0062),
    nose=0.55, nose_w=0.9, jaw_w=0.95, jaw_sq=0.45, cheek_w=1.07, ear=0.88, neck_w=0.90,
    lid_open=0.12, eye_w=12.8, eye_h=1.2,
)
HAIR = dict(style='long', thick=1.5, part=12, span=100, length=1.425, card_w=0.012,
            # the two locks framing her face lie along the temples and fall past the cheekbones
            # outside the face (they used to cross the cheek: a hard dark band over her face
            # whenever she looked up), close to the skin so they never float
            cards=[[(34, 1.640, 0.004), (52, 1.622, 0.006), (68, 1.594, 0.007), (80, 1.558, 0.008), (86, 1.522, 0.009)],
                   [(-30, 1.641, 0.004), (-50, 1.624, 0.006), (-66, 1.596, 0.007), (-78, 1.560, 0.008), (-84, 1.525, 0.009)]])
J = B.joints(HEAD)
#: P.1's extra painted faces (as art/build_parents.py's NIGHT_FACES: terror, cry)
NIGHT_FACES = {
    'terror': dict(brow_in=0.0052, brow_out=0.0026, knit=0.7, worry=1.0, open=1.34, low=-0.0016, curve=-0.8, wide=1.14, part=1.5),
    'cry': dict(brow_in=0.0052, brow_out=-0.0018, knit=1.0, worry=1.0, open=0.74, droop=0.0016, curve=-2.1, wide=1.06, part=0.6, rims=1.0, chin=1.0),
}
A_POSE = 30.0
ARM_IN = 2.0


def body(b):
    pk.body_torso(b, B, J, hem=(B.seat[0] - 0.005, 0.06), flare=0.05)
    pk.collar_band(b, B, h=0.016, out=0.007, open_front=True, uv=swatch(4))
    pk.tally(b, 'torso')
    m0 = b.mark()
    pk.body_arm(b, B, J, puff=1.12, cuff=0.006)
    pk.body_hand(b, B, J, turn=34, curl=1.1)
    pk.body_leg(b, B, J, flare=1.12, hem=0.075, hem_bunch=1.15)
    pk.body_shoe(b, B, J, scale=0.66, shaft_top=0.10, heel=0.010, sole=0.010, width=1.12, light=True)
    b.mirror_from(*m0)
    pk.tally(b, 'limbs')
    # the cardigan's open fronts, hanging a little off her
    sz = B.shoulder_z
    for s in (1, -1):
        path = [(s * 0.030, -0.050, sz + 0.035), (s * 0.048, -0.082, sz - 0.04), (s * 0.058, -0.090, B.chest[0] - 0.03),
                (s * 0.060, -0.088, B.waist[0]), (s * 0.066, -0.094, B.seat[0] + 0.0)]
        nrm = [(s * 0.3, -1, 0.1)] * len(path)
        w = lambda p: {'spine_03': 1.0} if p.z > B.chest[0] - 0.04 else ({'spine_02': 0.6, 'spine_03': 0.4} if p.z > B.waist[0] - 0.03 else {'spine_01': 0.5, 'pelvis': 0.5})  # noqa: E731
        b.ribbon(path, nrm, 0.028, 0.007, w, swatch(5))
    pk.tally(b, 'fronts')
    v0 = len(b.co)
    pk.build_head(b, HEAD)
    pk.hair_style(b, HEAD, HAIR)
    pk.tally(b, 'head')
    return (v0, len(b.co))


def zrow(z, rows=128):
    z0, z1 = B.crotch - 0.005, B.shoulder_z + 0.050
    return int(np.clip((z - z0) / (z1 - z0), 0, 1) * (rows - 1))


def pyjama(P, r):
    """Faded blue flannel with a small pale print (stars worn to dots), soft fold streaks."""
    pk.cloth(P, r, '#4f6378', amp=0.08, streaks=0.08, cell=6)
    reg = P.region(r)
    h, w = reg.shape[:2]
    for y in range(2, h, 6):
        for x in range((y // 6) % 2 * 3 + 1, w, 6):
            reg[y, x] = reg[y, x] * 0.4 + pk.hexa('#b8b4a0') * 0.6
    for y in range(0, h, 12):
        P.hline(r, y, 0.94)


def paint(path):
    P = ck.Painter(256, seed=61)
    R = pk.R_TORSO
    hem = zrow(B.seat[0] - 0.005)
    pk.knit(P, R, '#7a6e58', rib=2, amp=0.1)
    reg = P.region(R)
    pj = ck.Painter(256, seed=7)
    pyjama(pj, R)
    yy, xx = np.mgrid[0:128, 0:128]
    u = (xx + 0.5) / 128
    half = 0.05 + 0.02 * np.clip((yy - hem) / 80, 0, 1)
    m = (np.abs(u - 0.5) < half) & (yy > hem - 2)
    pr = pj.region(R)
    reg[m] = pr[m]
    for y in range(zrow(0.78), 124, 9):
        P.rect_set(R, 63, y, 65, y + 2, '#d8d0b8')   # pyjama top buttons
    reg[:hem] = pr[:hem]
    for y in range(hem, hem + 5):
        P.hline(R, y, 0.86 if y % 2 else 1.06)
    for cx in (int(0.39 * 128), int(0.61 * 128)):
        P.rect_mul(R, cx - 6, hem + 6, cx + 6, hem + 17, 0.88)
        P.hline(R, hem + 17, 1.18, 1, cx - 6, cx + 6)
    P.speckle(R, 0.14, 0.22)
    P.blob(R, 30, 90, 4, 3, 0.85)
    pk.knit(P, pk.R_SLEEVE, '#7a6e58', rib=2, amp=0.1)
    for y in range(0, 12):
        P.hline(pk.R_SLEEVE, y, 0.86 if y % 2 else 1.06)   # long ribbed cuffs past her wrists
    pyjama(P, pk.R_LEG)
    for y in range(0, 6):
        P.hline(pk.R_LEG, y, 0.8 + 0.03 * y)
    P.blob(pk.R_LEG, 16, 40, 7, 8, 1.15, soft=0.9)
    pk.knit(P, swatch(5), '#7a6e58', rib=2)
    # the pyjama collar: the flannel in shadow (navy, printed), so the TV's light on it from
    # below reads as cloth, never a pale glowing ring round her neck
    pk.cloth(P, swatch(4), '#34404e', amp=0.1, streaks=0.0, cell=3)
    P.speckle(swatch(4), 0.18, 0.3)
    # grey wool socks, a felt sole
    pk.knit(P, pk.R_BOOT, '#6e6c68', rib=2, amp=0.08)
    P.rect_mul(pk.R_BOOT, 0, 16, 32, 24, 0.9)
    pk.knit(P, pk.R_SHAFT, '#6e6c68', rib=2, amp=0.08)
    P.fill(pk.R_SOLE, '#3c3834')
    P.noise(pk.R_SOLE, 3, 0.1)
    P.fill(pk.R_CAP, '#141210')
    skin = '#a8846e'
    P.fill(pk.R_SKIN, skin)
    P.noise(pk.R_SKIN, 4, 0.05)
    P.hline(pk.R_SKIN, 14, 0.88)
    hair = '#3a2819'
    P.fill(pk.R_HAIR, hair)
    for x in range(16):
        P.vline(pk.R_HAIR, x, 0.72 + 0.56 * ((x * 7) % 5) / 4)
    P.noise(pk.R_HAIR, 3, 0.15)
    P.rect_mul(pk.R_HAIR, 0, 0, 16, 4, 0.8)
    P.posterize(64)
    Q = pk.to_512(P)
    r = tuple(2 * v for v in pk.R_HAIR_LOCK)
    Q.fill(r, '#46301f')
    lr = Q.region(r)
    for x in range(lr.shape[1]):
        lr[:, x] *= 0.75 + 0.5 * ((x * 5) % 7) / 6
    Q.noise(r, 3, 0.12)
    pal = pk.soft_shading(shade=0.85, hollow=0.0, fold=0.0)
    pal.update(skin=skin, lip_up='#985a50', lip_lo='#a4665c', lip_hi='#b07a70', lip_w=0.9, iris='#3d2b20', iris_r=5.0,
               white='#bcb0a2', brow='#4a3424', brow_w=0.8, brow_k=0.75, brow_lift=1.6, hair=hair, under_eye=('#7a5a60', 0.15),
               blush=('#b46a5c', 0.12), nose=('#b0705c', 0.2), crease=0.85, rim=('#8e5a54', 0.22), mouth_down=2.4)
    # warm shadows on the cast's one paint (ART r8 #5): the form's shade falls to red-brown, not grey
    pal.update(planes=0.8, bands=0.4, catch='#ece6dc', catch_k=0.9, catch_size=1.5, hairline_fuzz=0.004, warm_shadow=0.8, mottle=0.5)
    pk.paint_face(Q, HEAD, pal)
    pk.paint_hair_shell(Q, '#3a2819', skin=skin, part=12, clumps=9, edge=0.08)
    pk.paint_ears_lids(Q, '#a07a68', '#94705e', '#21140e')
    Q.posterize(64)
    img = Q.save(path, f'T_{NAME}_D')
    # the night's acting (P.1, src/scenes/flat/acting.ts): her faces at the crack and in the
    # closet, T_LeahYoung_{Sad,Fear,Terror,Cry}_D (faceExpressions.ts FACE_PAINTED)
    pk.FACE_EXPRESSIONS.update(NIGHT_FACES)
    pk.save_expressions(Q, NAME, path, exprs=('sad', 'fear', 'terror', 'cry'))
    return img


BLINK = pk.blink_fn((0.9, 3.4, 4.1), HEAD.lid_open, 6.0)


def idle(t):
    rots, locs = pk.standing_idle(t, A_POSE, ARM_IN, breath=2.6, loop=6.0, sway=0.6, breath_amp=1.5,
                                  neck_fwd=3.0, head_fwd=4.0, head_turn=-3.0, hunch=4.0, elbow=10.0)
    return rots, locs, pk.lids(BLINK, t)


def hug_arms(br, k=1.0):
    """Both arms round a small TV held flat against her chest."""
    return [
        ('clavicle_l', (0, 0, 1), -7.0), ('clavicle_r', (0, 0, 1), 7.0),
        ('clavicle_l', (0, 1, 0), -4.0 - 1.5 * br), ('clavicle_r', (0, 1, 0), 4.0 + 1.5 * br),
        ('upperarm_l', (0, 1, 0), A_POSE + ARM_IN - 4.0), ('upperarm_r', (0, 1, 0), -A_POSE - ARM_IN + 4.0),
        ('upperarm_l', (1, 0, 0), -12.0 * k), ('upperarm_r', (1, 0, 0), -12.0 * k),
        ('lowerarm_l', (1, 0, 0), -76.0), ('lowerarm_r', (1, 0, 0), -72.0),
        ('lowerarm_l', (0, 0, 1), -52.0), ('lowerarm_r', (0, 0, 1), 48.0),
        ('hand_l', (0, 0, 1), -25.0), ('hand_r', (0, 0, 1), 25.0),
    ]


def hold_tv(t):
    br = 0.5 - 0.5 * math.cos(2 * math.pi * t / 2.0)
    sw = math.sin(2 * math.pi * t / 4.0)
    rots = [
        ('pelvis', (0, 1, 0), -0.8 * sw),
        ('spine_02', (1, 0, 0), -1.5 - 1.0 * br),   # leaning back a little under the weight
        ('spine_03', (1, 0, 0), -1.0 - 0.8 * br),
    ] + hug_arms(br) + [
        ('neck_01', (1, 0, 0), 6.0),
        ('head', (1, 0, 0), 6.0 + 1.0 * sw),
    ]
    return rots, {'pelvis': (0.004 * sw, 0, 0.002 * br)}, pk.lids(BLINK, t * 1.5)


def huddle(t):
    br = 0.5 - 0.5 * math.cos(2 * math.pi * t / 2.4)
    rk = math.sin(2 * math.pi * t / 6.0)
    rots = [
        ('pelvis', (1, 0, 0), -12.0),
        ('thigh_l', (1, 0, 0), -116.0), ('thigh_r', (1, 0, 0), -112.0),
        ('thigh_l', (0, 1, 0), 4.0), ('thigh_r', (0, 1, 0), -4.0),
        ('calf_l', (1, 0, 0), 140.0), ('calf_r', (1, 0, 0), 134.0),
        ('foot_l', (1, 0, 0), -18.0), ('foot_r', (1, 0, 0), -12.0),
        ('spine_01', (1, 0, 0), 14.0 + 1.0 * rk),
        ('spine_02', (1, 0, 0), 12.0 - 1.2 * br),
        ('spine_03', (1, 0, 0), 10.0 - 1.0 * br),
    ] + hug_arms(br, 1.4) + [
        ('neck_01', (1, 0, 0), 14.0),
        ('head', (1, 0, 0), 10.0),
        ('head', (0, 0, 1), -8.0),
    ]
    return rots, {'pelvis': (0.0, 0.03, -0.47)}, pk.lids(BLINK, t)


def huddle_look(t):
    """
    P.2, "I kept it on": the same huddle on the closet floor, the set hugged to her, but
    her head lifted to the man kneeling in the doorway (up and a little to her right),
    the shoulders still curled round the TV. A shaky breath.
    """
    br = 0.5 - 0.5 * math.cos(2 * math.pi * t / 2.0)
    rk = math.sin(2 * math.pi * t / 6.0)
    rots = [
        ('pelvis', (1, 0, 0), -12.0),
        ('thigh_l', (1, 0, 0), -116.0), ('thigh_r', (1, 0, 0), -112.0),
        ('thigh_l', (0, 1, 0), 4.0), ('thigh_r', (0, 1, 0), -4.0),
        ('calf_l', (1, 0, 0), 140.0), ('calf_r', (1, 0, 0), 134.0),
        ('foot_l', (1, 0, 0), -18.0), ('foot_r', (1, 0, 0), -12.0),
        ('spine_01', (1, 0, 0), 12.0 + 0.8 * rk),
        ('spine_02', (1, 0, 0), 6.0 - 1.4 * br),
        ('spine_03', (1, 0, 0), 2.0 - 1.2 * br),
    ] + hug_arms(br, 1.4) + [
        # lifted only so far: the set in her arms is her face's key from just below, and a
        # head thrown back (-22 deg) turned the eyes and brow away from it, a dark band
        # across the face between the lit chin and the window-lit hair (P.2 review)
        ('neck_01', (1, 0, 0), -1.0),
        ('head', (1, 0, 0), -8.0 + 1.0 * br),
        ('head', (0, 0, 1), 12.0),
        ('head', (0, 1, 0), -5.0),
    ]
    return rots, {'pelvis': (0.0, 0.03, -0.47)}, pk.lids(BLINK, t * 1.3)


MOUTH = HEAD.pt(0, HEAD.Z(pk.L_LIPS))
HUSH_S = 6.0


def hush(t):
    """
    A_LeahYoung_Hush (6 s loop; P.1's last shot, in the closet after they are gone): the
    huddle on the closet floor, the set held to her by her left arm, her right hand clamped
    over her own mouth; her head up to the crack in the door, her eyes wide. She has been
    told to stay and to keep it on. The breath comes in short pulls through her nose that
    shake her shoulders (0.9 s), and twice in the loop a sob gets as far as her chest and is
    held down (1.6-2.2 s, 4.2-4.8 s): the shoulders jump, the head dips, the hand presses.
    """
    br = 0.5 - 0.5 * math.cos(2 * math.pi * t / 0.9)
    sob = nk.bump(1.6, 1.75, 1.85, 2.3, t) + nk.bump(4.2, 4.35, 4.45, 4.9, t)
    rk = math.sin(2 * math.pi * t / 6.0)
    rots = [
        ('pelvis', (1, 0, 0), -12.0),
        ('thigh_l', (1, 0, 0), -116.0), ('thigh_r', (1, 0, 0), -112.0),
        ('thigh_l', (0, 1, 0), 4.0), ('thigh_r', (0, 1, 0), -4.0),
        ('calf_l', (1, 0, 0), 140.0), ('calf_r', (1, 0, 0), 134.0),
        ('foot_l', (1, 0, 0), -18.0), ('foot_r', (1, 0, 0), -12.0),
        ('spine_01', (1, 0, 0), 12.0 + 0.8 * rk),
        ('spine_02', (1, 0, 0), 7.0 - 1.8 * br + 3.0 * sob),
        ('spine_03', (1, 0, 0), 3.0 - 1.4 * br + 3.0 * sob),
    ] + hug_arms(br, 1.4) + [
        ('clavicle_l', (0, 1, 0), -3.0 * sob), ('clavicle_r', (0, 1, 0), 5.0 + 3.0 * sob),
        ('neck_01', (1, 0, 0), -2.0 + 2.0 * sob),
        ('head', (1, 0, 0), -9.0 + 0.8 * br + 5.0 * sob),
        ('head', (0, 1, 0), -3.0),
    ]
    return rots, {'pelvis': (0.0, 0.03, -0.47)}, pk.lids(lambda _t: HEAD.lid_open * (0.8 + 0.6 * sob), t)


def hush_post(ao, t):
    sob = nk.bump(1.6, 1.75, 1.85, 2.3, t) + nk.bump(4.2, 4.35, 4.45, 4.9, t)
    m = nk.carried(ao, 'head', MOUTH)
    out = nk.carried_dir(ao, 'head', (0, -1, 0))
    up = nk.carried_dir(ao, 'head', (0.32, 0, 1))
    # the heel of her right hand under her chin's corner, the palm over the mouth, the fingers up her left cheek
    w = m + out * (0.014 - 0.004 * sob) - up * 0.078
    nk.place_arm(ao, 'r', w, (-0.7, -0.2, -0.8))
    nk.hand(ao, 'r', up, -out)


def main():
    pk.new_scene()
    b = ck.Builder()
    body(b)
    body_ob = b.to_object(f'SK_{NAME}', sharp_angle=60)
    img = paint(os.path.join(ROOT, f'art/textures/T_{NAME}_D.png'))
    meshes = [(body_ob, ck.make_material(f'M_{NAME}', img))]
    # expressions by take (peoplekit.EXPRESSIONS on the brow / mouth-corner bones): frightened
    # through the night, numb the morning after ("I kept it on": wrecked, never a smile)
    ex = lambda fn, name, k=1.0: pk.with_expression(fn, HEAD, name, k)  # noqa: E731
    takes = [pk.Take('HoldTV', 4.0, ex(hold_tv, 'frightened'), plant=False), pk.Take('Huddle', 6.0, ex(huddle, 'frightened'), step=2, plant=False),
             pk.Take('HuddleLook', 6.0, ex(huddle_look, 'numb', 1.15), step=2, plant=False),
             lambda ao: nk.loop(ao, 'A_LeahYoung_Hush', HUSH_S, ex(hush, 'frightened', 1.5), hush_post)]
    ao, _, actions = pk.finish(NAME, 'SK_LeahYoung.glb', meshes, HEAD, J, A_POSE, ex(idle, 'frightened', 0.7), 6.0, height=H, takes=takes)
    # the .blend before the previews: it never carries the preview studio, so a no-previews rebuild writes the same file
    pk.save_blend(NAME, img)
    pk.previews(NAME, H, FLAGS, HEAD, ao, actions)
    if 'no-previews' not in FLAGS or 'night-previews' in FLAGS:
        nk.preview(ao, actions[-1], (0.0, 1.8), os.path.join(KV.get('previews', os.path.join(ROOT, 'art/previews')), 'SK_LeahYoung_Hush'),
                   (0, -0.1, 0.42), 1.9, views=(('front', 0), ('threequarter', 35), ('side', 90)))


main()
