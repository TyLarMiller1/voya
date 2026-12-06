"""
SK_June: Peter's daughter, five (asset id model.june).

    <blender python> art/build_june.py -- [no-previews]

1.08 m, a five-year-old's build, not a scaled adult: the head a fifth of her height, round
and full-cheeked with the face low on it, big eyes, a button nose, almost no neck, a round
tummy, short chubby limbs, small hands, small feet. Dark hair in two bunches high at the
sides with bobbles, a straight fringe. A dusty-rose cord pinafore over a cream long-sleeve
top with tiny dots, green wool tights darned at one knee, red T-bar shoes. Her suit is the
small model, sunflower-yellow plastic, screens dimmed indoors (`screenGain` 0.45), covered
in stickers: stars (the new one, gold, on the corner of her chest screen), hearts, a sun.

Meshes: SK_June (M_June; the suit is part of the body), screen_front, screen_back.

Writes: art/source/SK_June.blend, art/textures/T_June_D.png, art/export/unreal/SK_June.fbx,
public/assets/models/SK_June.glb, art/previews/SK_June_{front,threequarter,side,back,head_*}.png

Takes: A_June_Idle, A_June_Wave (1.4: a small wave at the window, to no one), A_June_Talk (a talking beat).
"""

import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib'))

import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import charkit as ck  # noqa: E402
import peoplekit as pk  # noqa: E402
import actingtakes as at  # noqa: E402
from charkit import Ring, prof, frame_for, FRONT, UP  # noqa: E402
from peoplekit import (R_TOP, R_SLEEVE, R_A, R_B, R_STRAP, R_HAIR, R_SKIN, R_PANTS, R_BOOT, R_SOLE, R_CAP, R_SMALL, R_COLLAR, R2, hexa)  # noqa: E402

NAME = 'June'
FLAGS, KV = ck.parse_args(sys.argv)
smooth, sided, wsum = ck.smooth, ck.sided, ck.wsum

HEAD = pk.Head(
    chin=0.888, crown=1.072, cy=-0.002, sx=0.99, neck_len=0.45,
    marks=[0.0, 0.12, 0.225, 0.40, 0.455, 1.0],
    rx=[(-0.7, 0.95), (-0.2, 0.95), (0.0, 1.0), (0.12, 1.12), (0.28, 1.09), (0.55, 1.07), (0.8, 1.09), (1.0, 1.08)],
    rf=[(-0.7, 0.88), (0.0, 0.94), (0.3, 0.99), (1.0, 1.0)],
    rb=[(-0.7, 0.88), (0.0, 0.96), (0.4, 1.08), (0.75, 1.12), (1.0, 1.1)],
    sq=[(-0.1, 0.0), (0.0, -0.18), (0.2, 0.0)],
    feat={'brow': 0.1, 'glabella': 0.2, 'cheekbones': 0.3, 'hollows': -1.4, 'chin': 0.4, 'jawangle': 0.25, 'temples': 0.2,
          'sockets': 0.6, 'nostrils': 0.6, 'bridge': 0.2, 'inner': 0.5, 'upperlip': 1.1, 'lowerlip': 1.25},
    nose=0.5, nose_w=0.95, eye=1.25, ear=0.95, lid_open=0.08,
)
J = dict(
    pelvis=0.545, s1=0.595, s2=0.665, s3=0.735, neck=0.838, head=0.888,
    clav=(0.014, -0.007, 0.822), shoulder=(0.106, 0.0, 0.817), elbow=(0.122, 0.005, 0.652),
    wrist=(0.128, -0.025, 0.515), hand_tip=(0.130, -0.035, 0.415),
    hip=(0.057, 0.0, 0.525), knee=(0.059, -0.004, 0.30), ankle=(0.061, 0.006, 0.056),
    ball=(0.063, -0.060, 0.016), toe=(0.064, -0.098, 0.016),
)
A_POSE = 30.0
SKIN = '#946c54'


def hairline(a):
    zl = pk._interp(abs(a), [0, 12, 26, 42, 62, 88, 118, 150, 180], [1.643, 1.643, 1.638, 1.628, 1.603, 1.590, 1.548, 1.507, 1.497])
    return HEAD.Z(zl)


HAIR_TOP = HEAD.crown + 0.004


def hair_off(a, s):
    off = pk._interp(s, [0.0, 0.12, 0.3, 0.55, 0.8, 1.0], [0.0008, 0.0045, 0.007, 0.0085, 0.0085, 0.008])
    if 70 < abs(a) < 130:
        off *= 0.8 + 0.2 * smooth(0.2, 0.6, s)
    if a == 0 and 0.1 < s < 0.7:
        off -= 0.0016  # a centre parting
    return off


TOP = [
    (0.866, 0.044, 0.039, 0.041, 2.0),
    (0.853, 0.073, 0.047, 0.050, 2.0),
    (0.836, 0.098, 0.057, 0.059, 2.0),
    (0.813, 0.108, 0.064, 0.063, 2.2),
    (0.775, 0.106, 0.069, 0.063, 2.2),
    (0.730, 0.104, 0.073, 0.064, 2.2),
    (0.700, 0.104, 0.074, 0.065, 2.2),
]
PINNY = [
    (0.778, 0.110, 0.074, 0.068, 2.2),
    (0.722, 0.110, 0.079, 0.070, 2.2),
    (0.660, 0.113, 0.083, 0.073, 2.2),
    (0.600, 0.120, 0.083, 0.080, 2.2),
    (0.520, 0.137, 0.092, 0.092, 2.2),
    (0.445, 0.153, 0.102, 0.102, 2.2),
    (0.418, 0.157, 0.104, 0.104, 2.2),
]
S = dict(zc_f=0.742, f0_f=0.092, wf=0.20, hf=0.158, df=0.075, zc_b=0.755, f0_b=0.068, wb=0.18, hb=0.14, db=0.06,
         strap=[(0.064, -0.112, 0.823), (0.066, -0.080, 0.832), (0.068, -0.055, 0.842), (0.069, -0.026, 0.851), (0.069, 0.000, 0.855),
                (0.069, 0.026, 0.851), (0.068, 0.050, 0.842), (0.066, 0.068, 0.832), (0.064, 0.088, 0.826)],
         strap_w=0.026, strap_t=0.005, side=None, cinch=(0.628, 0.650, 0.113, 0.083, 0.073), knob=False,
         tilt=-14.0)  # tipped up on her tummy: the screen faces a grown-up looking down


def build_body(b):
    pk.torso(b, TOP, R_A, J, n=12)
    z, rx, rf, rb, sq = PINNY[-1]
    pk.torso(b, PINNY + [(z + 0.008, rx * 0.94, rf * 0.94, rb * 0.94, sq)], R_TOP, J, n=12, v_range=(1.0, 0.0))
    # the pinafore's straps over the shoulders, buttoned at the front
    m0 = b.mark()
    path = [(0.046, -0.073, 0.776), (0.048, -0.062, 0.810), (0.050, -0.040, 0.836), (0.051, 0.000, 0.846), (0.050, 0.040, 0.836), (0.048, 0.060, 0.805), (0.046, 0.068, 0.776)]
    b.ribbon(path, pk.strap_normals(path, (0, 0, 0.72)), 0.022, 0.004, lambda p: {'spine_03': 1.0}, pk.sub(R_TOP, 0, 0.9, 0.2, 1.0))
    b.box((0.046, -0.078, 0.770), (0.012, 0.004, 0.012), {'spine_03': 1.0}, R_SMALL)
    b.mirror_from(*m0)
    # tights round the hips, under the skirt
    pk.torso(b, [(0.60, 0.098, 0.064, 0.066, 2.2), (0.53, 0.104, 0.066, 0.070, 2.2), (0.48, 0.098, 0.060, 0.066, 2.1), (0.455, 0.075, 0.050, 0.055, 2.0)],
             R_PANTS, J, cap_end=True, cap_point=Vector((0, 0, 0.445)), n=12)
    pk.build_head(b, HEAD)
    pk.hair_shell(b, HEAD, hairline, HAIR_TOP, hair_off)
    # a straight fringe cut across her forehead
    for a0 in (-30, -18, -6, 6, 18, 30):
        pts = [(a0, hairline(a0) + 0.016, 0.009), (a0, hairline(a0) - 0.006, 0.005), (a0, HEAD.Z(1.609), 0.003)]
        pk.strand(b, HEAD, pts, 0.024)
    # two bunches high at the sides, each with a bobble
    if True:
        m = b.mark()
        root = HEAD.shell_pt(104, HEAD.Z(1.636), 0.006)
        d = Vector((0.85, 0.30, 0.10)).normalized()
        # a bunch: gathered tight in the bobble, puffing out, then falling and curling in
        P = [root - d * 0.004, root + d * 0.012, root + d * 0.024 + Vector((0, 0.006, -0.012)), root + d * 0.028 + Vector((0, 0.010, -0.034)),
             root + d * 0.024 + Vector((0, 0.010, -0.056)), root + d * 0.016 + Vector((0, 0.006, -0.070))]
        pk.lock(b, P, [0.011, 0.017, 0.021, 0.019, 0.013, 0.006], uv=R_HAIR, sides=6, flat=0.78, hint=(0, 1, 0), tip=0.006)
        bc = root + d * 0.006
        a, bb = frame_for(d, UP)
        bob = [Ring(bc + d * t, prof(6, r, r, r, 2.0), {'head': 1.0}, a, bb) for t, r in ((-0.008, 0.004), (-0.004, 0.011), (0.004, 0.012), (0.009, 0.006))]
        b.loft(bob, pk.sub(R_SMALL, 0, 0.5, 1, 1), cap_start=True, cap_end=True)
        b.mirror_from(*m)
    m0 = b.mark()
    pk.arm(b, J, dict(cap=(0.029, 0.031, 0.031), sh=(0.034, 0.035, 0.035), up=(0.031, 0.032, 0.032), up2=(0.029, 0.030, 0.030),
                      el=(0.028, 0.029, 0.029), fa=(0.027, 0.028, 0.027), wr=(0.025, 0.026, 0.025)), R_SLEEVE, cuff_in=0.8, sides=7)
    pk.hand(b, J, s=0.60, fat=1.22)
    pk.leg(b, J, [(0.50, 0.048, 0.047, 0.051), (0.42, 0.043, 0.042, 0.046), (0.34, 0.038, 0.037, 0.040), (0.30, 0.037, 0.037, 0.038),
                  (0.24, 0.036, 0.034, 0.041), (0.16, 0.032, 0.031, 0.036), (0.095, 0.029, 0.029, 0.031), (0.07, 0.030, 0.031, 0.031)], R_PANTS, sides=8)
    pk.boot(b, J, s=0.58, w=0.92, shaft_h=0.45, sole=0.012, heel=0.014, toe=1.0)
    # the T-bar strap over the instep
    an = Vector(J['ankle'])
    b.box(an + Vector((0, -0.030, -0.012)), (0.05, 0.012, 0.006), {'foot_l': 1.0}, pk.sub(R_BOOT, 0, 0.8, 1, 1), rot=Matrix.Rotation(math.radians(-25), 3, 'X'))
    b.mirror_from(*m0)

    front, back = pk.suit(b, S)
    spots = pk.housing_sticker_spots(S, front, back)
    for spot, kind, size, rot in (('f_tl', 'star', 0.056, -8), ('f_tr', 'heart', 0.046, 14), ('f_bl', 'sun', 0.044, -20),
                                  ('top', 'star', 0.044, 40), ('flank_r', 'heart', 0.048, -6), ('b_tl', 'star', 0.044, 12), ('b_br', 'heart', 0.042, -15)):
        c, n = spots[spot]
        pk.sticker(b, c, n, size, kind, rot)
    p = Vector(S['strap'][2])
    pk.sticker(b, p, pk.strap_normals([p], (0, 0, 0.76))[0], 0.030, 'heart', -15, w={'spine_03': 0.6, 'clavicle_l': 0.4}, lift=0.006)
    return front, back


def paint(path):
    P = ck.Painter(256, seed=91)
    # pinafore: dusty rose needlecord, a pocket with a felt flower, felt-pen on the skirt
    P.fill(R_TOP, '#7a4c50')
    for x in range(128):
        if x % 2:
            P.vline(R_TOP, x, 0.84)
    P.noise(R_TOP, 6, 0.1)
    P.speckle(R_TOP, 0.2, 0.12)
    P.rect_mul(R_TOP, 0, 0, 128, 4, 0.75)  # hem
    P.rect_mul(R_TOP, 0, 122, 128, 128, 0.8)  # the bib's top edge
    P.rect_mul(R_TOP, 54, 40, 74, 56, 0.85)   # front pocket (u 0.5)
    P.rect_mul(R_TOP, 54, 55, 74, 56, 0.6)
    P.blob(R_TOP, 64, 48, 3, 3, 1.0, col='#c8a040')
    P.blob(R_TOP, 40, 20, 2, 4, 0.8, col='#3a4a7a')
    P.blob(R_TOP, 90, 10, 5, 3, 0.85, soft=0.8)
    # top: cream jersey with tiny red dots
    P.fill(R_A, '#b4ab98')
    P.noise(R_A, 5, 0.06)
    for y in range(2, 64, 5):
        for x in range((y // 5) % 2 * 2, 64, 5):
            P.rect_set(R_A, x, y, x + 1, y + 1, '#8a4a40')
    P.fill(R_SLEEVE, '#b4ab98')
    P.noise(R_SLEEVE, 5, 0.06)
    for y in range(2, 96, 5):
        for x in range((y // 5) % 2 * 2, 64, 5):
            P.rect_set(R_SLEEVE, x, y, x + 1, y + 1, '#8a4a40')
    P.rect_mul(R_SLEEVE, 0, 0, 64, 5, 0.85)
    P.blob(R_SLEEVE, 20, 8, 6, 3, 0.8, soft=0.8)  # jam on a cuff
    # skin
    P.fill(R_SKIN, SKIN)
    P.noise(R_SKIN, 4, 0.05)
    P.hline(R_SKIN, 14, 0.9)
    # tights: green-grey wool, a darned knee
    P.fill(R_PANTS, '#3e4a40')
    for x in range(32):
        if x % 2:
            P.vline(R_PANTS, x, 0.88)
    P.noise(R_PANTS, 4, 0.1)
    P.blob(R_PANTS, 8, 38, 4, 4, 1.0, col='#5a6248')
    for y in range(34, 42, 2):
        P.hline(R_PANTS, y, 1.15, 1, 5, 11)
    # red T-bar shoes, scuffed toes
    P.fill(R_BOOT, '#6e2a24')
    P.noise(R_BOOT, 3, 0.12)
    P.rect_mul(R_BOOT, 0, 16, 32, 24, 1.15)
    P.blob(R_BOOT, 16, 22, 6, 2, 1.3)
    P.fill(pk.R_SHAFT, '#62261f')
    P.fill(R_SOLE, '#1e1a18')
    P.fill(R_CAP, '#141210')
    # bunches: dark hair, the bobbles (bright: one yellow, a star on it)
    P.fill(R_HAIR, '#2a2220')
    for x in range(16):
        P.vline(R_HAIR, x, 0.75 + 0.5 * ((x * 7) % 5) / 4)
    P.noise(R_HAIR, 3, 0.15)
    P.fill(R_SMALL, '#c49a30')
    P.rect_set(R_SMALL, 0, 0, 8, 12, '#d8d0c0')  # buttons
    pk.paint_webbing(P, '#8a5a66')
    P.posterize(64)

    Q = pk.to_512(P)
    pk.paint_stickers(Q)
    # ART r8 #5 (with Milo): painted planes with warm shadows, rosy living skin, and eyes and brows
    # with the contrast to read at 64-128 px (bigger irises, a clear catch-light, dark lashes)
    pk.paint_face(Q, HEAD, dict(
        planes=1.1, bands=0.4, catch='#f2ece2', catch_k=0.95, catch_size=1.9, hairline_fuzz=0.004, warm_shadow=1.0, mottle=0.6,
        skin=SKIN, side_dark=0.38, under_eye=('#7a5a54', 0.08), nose=('#b26050', 0.18), cheek=('#bc5c4a', 0.36),
        lip_up='#9a5048', lip_lo='#a4584c', lip_k=0.66, lip_line_k=0.9, iris='#4a3420', iris_ring='#20160c', iris_r=5.3,
        white='#d0c6b8', lash='#120a06', crease=0.64,
        brow='#241a14', brow_w=0.85, brow_k=0.95, brow_lift=0.25, rim=('#a07068', 0.14), hair='#2a2220',
        eye_w=HEAD.eye, eye_h=HEAD.eye, sockets=0.16, hollows=0.0, mouth_down=-0.6,
    ), hairline=hairline)
    pk.paint_hair_shell(Q, '#2c2422', sheen=0.34, part=0, skin=SKIN, tone='#28201e', clumps=8, edge=0.08)
    pk.paint_ears_lids(Q, ear='#7a5642', lid='#7e5a46')
    pk.paint_housing(Q, '#b08a30', bezel=1.14, grime=0.45, label=False)
    for kind, u, v, px, rot in (('star', 0.30, 0.44, 16, 0), ('heart', 0.80, 0.40, 14, 0), ('star', 0.55, 0.42, 12, 1),
                                ('sun', 0.07, 0.48, 14, 0), ('star', 0.66, 0.76, 12, 3), ('heart', 0.22, 0.76, 11, 0), ('star', 0.92, 0.75, 10, 2)):
        pk.paste_sticker(Q, kind, u, v, px, rot)
    Q.posterize(64)
    return Q.save(path, f'T_{NAME}_D')


def idle_extra(t):
    # five: she sways from side to side twisting at the waist, looks up at whoever is
    # talking to her, scrunches her shoulders
    tw = math.sin(2 * math.pi * t / 3.0)
    up = 0.5 + 0.5 * math.sin(2 * math.pi * t / 6.0)
    return [('spine_01', (0, 0, 1), 6.0 * tw), ('spine_03', (0, 0, 1), -2.0 * tw), ('neck_01', (1, 0, 0), -4.0 * up),
            ('head', (0, 1, 0), 4.0 * math.sin(2 * math.pi * t / 6.0 + 1.0))]


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = 'METRIC'
    sc.unit_settings.scale_length = 1.0
    b = ck.Builder()
    front, back = build_body(b)
    body = b.to_object(f'SK_{NAME}', sharp_angle=55)
    scr_f = pk.suit_screen('screen_front', front, gain=0.6)  # dimmed indoors (glTF extras -> userData.screenGain)
    scr_b = pk.suit_screen('screen_back', back, gain=0.6)
    img = paint(os.path.join(pk.ROOT, f'art/textures/T_{NAME}_D.png'))
    meshes = [(body, ck.make_material(f'M_{NAME}', img)),
              (scr_f, ck.make_material('M_Screen_Front', None, (0, 0, 0, 1), emission=(0.34, 0.36, 0.37, 1))),
              (scr_b, ck.make_material('M_Screen_Back', None, (0, 0, 0, 1), emission=(0.34, 0.36, 0.37, 1)))]
    pose = pk.idle(6.0, A_POSE, arm_in=4.0, breath=2.6, sway=1.6, sway_period=3.0, head_bow=-3.0, nod=1.5, neck=-2.0, head_turn=0.0,
                   elbow=8.0, clav_drop=1.0, blinks=(1.1, 3.4, 5.2), lid_open=HEAD.lid_open, extra=idle_extra, pelvis_shift=0.008)
    ao, _, actions = pk.finish(NAME, 'SK_June.glb', meshes, HEAD, J, A_POSE, pose, 6.0, height=1.08,
                               takes=[lambda a: at.wave(a, NAME, a_pose=A_POSE, arm_in=4.0),        # the acting takes
                                      lambda a: at.gesture(a, NAME, pose, seconds=2.0, side='r', size=1.1),
                                      lambda a: at.gesture(a, NAME, pose, seconds=2.6, side='l', size=1.0, take='Talk2', beats=2, lean=3.0)])
    # the .blend before the previews: it never carries the preview studio, so a no-previews rebuild writes the same file
    pk.save_blend(NAME, img)
    pk.previews(NAME, 1.08, FLAGS, HEAD, ao, actions)


main()
