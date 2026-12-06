"""
SK_Milo: Peter's son, eight (asset id model.milo).

    <blender python> art/build_milo.py -- [no-previews]

1.28 m and built like a child, not a scaled adult: a big round cranium with the face low
on it, full cheeks, a small nose, big eyes, a short neck, a short torso with a little
belly, short limbs, small chubby hands, big sneakers. A mop of dark hair with a fringe in
his eyes and a cowlick. A faded mustard-and-navy striped long-sleeve tee, jeans with a
patched knee, scuffed grey sneakers. He wears his suit indoors like every kid: a small
teal CRT on his chest and back, the screens run dim (`screenGain` 0.45 on the screen
meshes: the runtime shows the static at that fraction and drops the halo), the housing
and straps covered in stickers (dinosaurs, stars, a sun) - decals on the sticker sheet
in the atlas and stickers painted into the housing's texture.

Meshes: SK_Milo (M_Milo; the suit's housings, webbing and stickers are part of the body:
kids never take theirs off), screen_front, screen_back.

Writes: art/source/SK_Milo.blend, art/textures/T_Milo_D.png, art/export/unreal/SK_Milo.fbx,
public/assets/models/SK_Milo.glb, art/previews/SK_Milo_{front,threequarter,side,back,head_*}.png

Takes: A_Milo_Idle, A_Milo_Talk (a talking beat that starts and ends on the idle).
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
from peoplekit import (R_TOP, R_SLEEVE, R_A, R_B, R_STRAP, R_HAIR_LOCK, R_SKIN, R_PANTS, R_BOOT, R_SOLE, R_CAP, R2, hexa)  # noqa: E402

NAME = 'Milo'
FLAGS, KV = ck.parse_args(sys.argv)
smooth, sided, wsum = ck.smooth, ck.sided, ck.wsum

HEAD = pk.Head(
    chin=1.075, crown=1.268, cy=-0.004, sx=1.0, neck_len=0.55,
    marks=[0.0, 0.125, 0.235, 0.415, 0.47, 1.0],
    rx=[(-0.7, 0.95), (-0.2, 0.95), (0.0, 0.98), (0.12, 1.07), (0.28, 1.05), (0.55, 1.05), (0.8, 1.07), (1.0, 1.06)],
    rf=[(-0.7, 0.86), (0.0, 0.93), (0.3, 0.98), (1.0, 1.0)],
    rb=[(-0.7, 0.86), (0.0, 0.95), (0.4, 1.06), (0.75, 1.1), (1.0, 1.08)],
    sq=[(-0.1, 0.0), (0.0, -0.1), (0.2, 0.0)],
    feat={'brow': 0.2, 'glabella': 0.3, 'cheekbones': 0.5, 'hollows': -1.0, 'chin': 0.55, 'jawangle': 0.35, 'temples': 0.3,
          'sockets': 0.7, 'nostrils': 0.7, 'bridge': 0.35, 'inner': 0.6, 'upperlip': 1.0, 'lowerlip': 1.15},
    nose=0.62, nose_w=1.0, eye=1.18, ear=1.0, lid_open=0.1,
)
J = dict(
    pelvis=0.68, s1=0.74, s2=0.82, s3=0.90, neck=1.015, head=1.075,
    clav=(0.016, -0.008, 0.995), shoulder=(0.126, 0.0, 0.99), elbow=(0.148, 0.006, 0.79),
    wrist=(0.156, -0.030, 0.622), hand_tip=(0.158, -0.042, 0.50),
    hip=(0.066, 0.0, 0.655), knee=(0.069, -0.004, 0.37), ankle=(0.071, 0.008, 0.066),
    ball=(0.073, -0.072, 0.018), toe=(0.074, -0.118, 0.018),
)
A_POSE = 30.0
SKIN = '#8c6650'


def hairline(a):
    zl = pk._interp(abs(a), [0, 12, 26, 42, 62, 88, 118, 150, 180], [1.640, 1.641, 1.637, 1.628, 1.602, 1.594, 1.545, 1.505, 1.495])
    return HEAD.Z(zl)


HAIR_TOP = HEAD.crown + 0.008


def hair_off(a, s):
    off = pk._interp(s, [0.0, 0.12, 0.3, 0.55, 0.8, 1.0], [0.001, 0.007, 0.011, 0.013, 0.013, 0.012])
    if 70 < abs(a) < 130:
        off *= 0.7 + 0.3 * smooth(0.2, 0.6, s)
    if a in pk.COLS and s >= 0.12:
        off += (0.0022, -0.0008, 0.0012, -0.0016)[pk.COLS.index(a) % 4]  # a mop: uneven
    return off


SHIRT = [
    (1.042, 0.050, 0.045, 0.047, 2.0),
    (1.022, 0.086, 0.055, 0.058, 2.0),
    (1.000, 0.115, 0.066, 0.068, 2.0),
    (0.975, 0.128, 0.074, 0.072, 2.2),
    (0.930, 0.126, 0.080, 0.073, 2.2),
    (0.860, 0.121, 0.083, 0.072, 2.2),
    (0.780, 0.119, 0.086, 0.074, 2.2),
    (0.712, 0.122, 0.083, 0.078, 2.2),
    (0.672, 0.124, 0.081, 0.080, 2.2),
]
S = dict(zc_f=0.888, f0_f=0.094, wf=0.24, hf=0.19, df=0.088, zc_b=0.905, f0_b=0.070, wb=0.21, hb=0.165, db=0.072,
         strap=[(0.072, -0.110, 0.986), (0.074, -0.082, 0.995), (0.076, -0.058, 1.004), (0.077, -0.030, 1.016), (0.078, 0.000, 1.021),
                (0.078, 0.030, 1.016), (0.077, 0.055, 1.004), (0.075, 0.072, 0.994), (0.073, 0.094, 0.988)],
         strap_w=0.032, strap_t=0.006, side=[(0.121, -0.110, 0.80), (0.128, -0.070, 0.790), (0.124, -0.030, 0.786)],
         cinch=(0.770, 0.796, 0.119, 0.086, 0.074), knob=True,
         tilt=-14.0)  # the chest set tipped up on his belly: from a grown-up's eye height the screen faces you


def build_body(b):
    pk.torso(b, SHIRT + [(0.684, 0.116, 0.076, 0.074, 2.2)], R_TOP, J, n=12)
    pk.torso(b, [(0.73, 0.112, 0.072, 0.075, 2.2), (0.66, 0.122, 0.077, 0.080, 2.2), (0.60, 0.118, 0.073, 0.078, 2.1), (0.565, 0.090, 0.058, 0.064, 2.0)],
             pk.sub(R_PANTS, 0, 0.75, 1, 1), J, cap_end=True, cap_point=Vector((0, 0, 0.555)), n=12)
    pk.build_head(b, HEAD)
    pk.hair_shell(b, HEAD, hairline, HAIR_TOP, hair_off)
    # the fringe: uneven cards down over the forehead to his brows, two flicking out
    for a0, dz, out, tilt in ((-26, 0.0, 0.009, -4), (-13, -0.003, 0.010, 2), (0, 0.001, 0.010, -3), (13, -0.004, 0.010, 4), (26, 0.0, 0.009, 6), (38, 0.004, 0.008, 8)):
        top = hairline(a0) + 0.018
        pts = [(a0, top, out + 0.001), (a0 + tilt * 0.5, hairline(a0) - 0.004, out - 0.003), (a0 + tilt, HEAD.Z(1.606) + dz, 0.004)]
        pk.strand(b, HEAD, pts, 0.022)
    # a cowlick at the crown, back of centre
    c = HEAD.shell_pt(160, HAIR_TOP - 0.01, 0.012)
    pk.lock(b, [c, c + Vector((0.006, 0.010, 0.012)), c + Vector((0.004, 0.022, 0.016))], [0.010, 0.007, 0.003], uv=R_HAIR_LOCK, sides=4)

    m0 = b.mark()
    pk.arm(b, J, dict(cap=(0.034, 0.036, 0.036), sh=(0.040, 0.042, 0.042), up=(0.036, 0.037, 0.037), up2=(0.034, 0.035, 0.035),
                      el=(0.033, 0.034, 0.034), fa=(0.031, 0.032, 0.031), wr=(0.029, 0.030, 0.029)), R_SLEEVE, cuff_in=0.78)
    pk.hand(b, J, s=0.70, fat=1.18)
    pk.leg(b, J, [(0.62, 0.059, 0.057, 0.061), (0.52, 0.053, 0.051, 0.056), (0.43, 0.046, 0.046, 0.049), (0.37, 0.044, 0.045, 0.046),
                  (0.30, 0.043, 0.041, 0.048), (0.20, 0.039, 0.037, 0.043), (0.125, 0.036, 0.036, 0.038), (0.098, 0.041, 0.043, 0.042)],
           R_PANTS, hem=(0.035, 0.036, 0.036))
    # a patch sewn over the left knee
    kn = Vector(J['knee'])
    b.box(kn + Vector((0.004, -0.044, 0.004)), (0.05, 0.006, 0.05), {'thigh_l': 0.3, 'calf_l': 0.7}, pk.sub(R_PANTS, 0.5, 0.45, 0.75, 0.6),
          rot=Matrix.Rotation(math.radians(-6), 3, 'Y'))
    pk.boot(b, J, s=0.74, w=0.95, shaft_h=0.55, sole=0.020, heel=0.022, toe=1.05)
    b.mirror_from(*m0)

    front, back = pk.suit(b, S)
    spots = pk.housing_sticker_spots(S, front, back)
    # big, bright stickers on the bezel corners, the top and the flank: they must read across a room
    for spot, kind, size, rot in (('f_tl', 'dino', 0.060, -12), ('f_br', 'star', 0.050, 18), ('top', 'sun', 0.058, 30),
                                  ('flank_l', 'dino', 0.060, 8), ('b_tl', 'star', 0.052, -20), ('b_br', 'sun', 0.048, 10)):
        c, n = spots[spot]
        pk.sticker(b, c, n, size, kind, rot)
    # one on the left strap's front run, one on his sleeve
    p = Vector(S['strap'][2])
    pk.sticker(b, p, pk.strap_normals([p], (0, 0, 0.92))[0], 0.034, 'star', 25, w={'spine_03': 0.6, 'clavicle_l': 0.4}, lift=0.0075)
    return front, back


def paint(path):
    P = ck.Painter(256, seed=71)
    # striped tee: faded mustard and navy hoops, a ribbed neckband; ketchup on the belly
    P.fill(R_TOP, '#8a7440')
    for y in range(128):
        if (y // 6) % 2:
            P.rect_set(R_TOP, 0, y, 128, y + 1, '#33384a')
    P.noise(R_TOP, 6, 0.08)
    P.speckle(R_TOP, 0.3, 0.12)
    P.vstreaks(R_TOP, 0.08, width=2, density=0.4)
    P.rect_set(R_TOP, 0, 120, 128, 128, '#2e3242')
    P.blob(R_TOP, 70, 40, 3, 2, 0.7, col='#7a2a1e')
    for y in range(0, 6):
        P.hline(R_TOP, y, 0.85 + 0.025 * y)
    P.fill(R_SLEEVE, '#8a7440')
    for y in range(96):
        if (y // 5) % 2:
            P.rect_set(R_SLEEVE, 0, y, 64, y + 1, '#33384a')
    P.noise(R_SLEEVE, 5, 0.08)
    P.rect_mul(R_SLEEVE, 0, 0, 64, 6, 0.8)   # cuffs grubby
    P.blob(R_SLEEVE, 32, 44, 8, 5, 0.85, soft=0.9)
    # skin
    P.fill(R_SKIN, SKIN)
    P.noise(R_SKIN, 4, 0.06)
    P.hline(R_SKIN, 14, 0.88)
    P.blob(R_SKIN, 8, 20, 3, 2, 0.8, col='#3a4a6a')  # felt-tip on the back of his hand
    # jeans: mid-blue, faded, a patch of red check on the knee, grass stains
    P.fill(R_PANTS, '#3c4a62')
    for y in range(64):
        if y % 2:
            P.hline(R_PANTS, y, 0.92)
    P.noise(R_PANTS, 5, 0.12)
    P.blob(R_PANTS, 8, 36, 6, 7, 1.3, soft=0.9)
    P.blob(R_PANTS, 24, 36, 6, 7, 1.25, soft=0.9)
    P.blob(R_PANTS, 24, 30, 3, 3, 0.85, col='#4a5a30')
    for y in range(0, 6):
        P.hline(R_PANTS, y, 0.82 + 0.03 * y)
    pr = tuple(int(v) for v in pk.sub(R_PANTS, 0.5, 0.45, 0.75, 0.6))
    P.fill(pr, '#7a3a30')
    for k in range(0, 8, 3):
        P.vline(pr, k, 0.7)
        P.hline(pr, k, 0.7)
    # sneakers: grey canvas gone brown, a faded red stripe, white rubber soles chewed
    P.fill(R_BOOT, '#6a6660')
    P.noise(R_BOOT, 3, 0.14)
    P.speckle(R_BOOT, 0.25, 0.2)
    P.rect_set(R_BOOT, 0, 8, 32, 10, '#7a3a30')
    P.rect_mul(R_BOOT, 0, 16, 32, 24, 1.15)
    for y in range(12, 20, 3):
        P.rect_set(R_BOOT, 13, y, 19, y + 1, '#c8c2b4')
    P.fill(pk.R_SHAFT, '#625e58')
    P.rect_mul(pk.R_SHAFT, 0, 5, 32, 8, 1.2)
    P.fill(R_SOLE, '#aaa496')
    P.noise(R_SOLE, 2, 0.2)
    P.rect_mul(R_SOLE, 0, 0, 32, 3, 0.6)
    P.fill(R_CAP, '#141210')
    pk.paint_webbing(P, '#3e5058')
    P.posterize(64)

    Q = pk.to_512(P)
    pk.paint_stickers(Q)
    # ART r8 #5: his face read flat and doll-like at talk distance. Painted like his mother's last
    # round: deeper planes whose shadows fall warm (warm_shadow), living skin (mottle), rosy cheeks
    # and nose; and the features carry at 64-128 px: bigger irises with a clear catch-light, brighter
    # whites, dark lashes and a defined lid crease, fuller darker brows, a firm mouth line
    pk.paint_face(Q, HEAD, dict(
        planes=1.3, bands=0.4, catch='#f2ece2', catch_k=0.95, catch_size=1.9, hairline_fuzz=0.004, warm_shadow=1.0, mottle=0.8,
        skin=SKIN, side_dark=0.40, under_eye=('#6e4e4c', 0.16), nose=('#b05e4a', 0.18), cheek=('#b85a46', 0.32),
        lip_up='#8a4e44', lip_lo='#985448', lip_k=0.62, lip_line_k=0.92, iris='#3a2818', iris_ring='#1a120a', iris_r=5.3,
        white='#cec4b6', lash='#120a06', crease=0.62,
        brow='#1e1612', brow_w=1.05, brow_k=0.95, brow_lift=0.4, rim=('#a07068', 0.18), hair='#2a2220', freckles=0.35,
        eye_w=HEAD.eye, eye_h=HEAD.eye, sockets=0.22, hollows=0.0, mouth_down=0.0,
    ), hairline=hairline)
    pk.paint_hair_shell(Q, '#2e2622', sheen=0.3, part=None, skin=SKIN, style='tufts', tone='#2a2220', clumps=7, edge=0.1)
    pk.paint_strands(Q, R_HAIR_LOCK, '#332a26', period=5, amp=0.4)
    pk.paint_ears_lids(Q, ear='#74523f', lid='#7a5a48')
    # his suit: teal moulded plastic (the one bright thing on him), stickers everywhere
    pk.paint_housing(Q, '#3f8a8c', bezel=1.18, grime=0.5, label=False)
    for kind, u, v, px, rot in (('dino', 0.31, 0.45, 18, 0), ('star', 0.82, 0.38, 14, 1), ('sun', 0.56, 0.42, 16, 0),
                                ('heart', 0.06, 0.5, 12, 0), ('star', 0.70, 0.76, 12, 2), ('dino', 0.93, 0.74, 14, 0), ('star', 0.2, 0.76, 10, 1)):
        pk.paste_sticker(Q, kind, u, v, px, rot)
    Q.posterize(64)
    return Q.save(path, f'T_{NAME}_D')


def idle_extra(t):
    # eight and bored of standing still: he twists from the hips, rocks on his heels,
    # glances off to the side and back
    tw = math.sin(2 * math.pi * t / 3.5)
    look = smooth(2.0, 2.6, t) - smooth(4.4, 5.0, t)
    return [('spine_01', (0, 0, 1), 3.5 * tw), ('spine_03', (0, 0, 1), -1.5 * tw), ('neck_01', (0, 0, 1), 14.0 * look),
            ('head', (1, 0, 0), -3.0 * look)]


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
    pose = pk.idle(7.0, A_POSE, arm_in=3.0, breath=3.0, sway=1.4, sway_period=3.5, head_bow=-1.5, nod=1.5, neck=-1.0, head_turn=0.0,
                   elbow=6.0, clav_drop=2.0, blinks=(0.9, 3.8, 6.0), lid_open=HEAD.lid_open, extra=idle_extra, pelvis_shift=0.010)
    ao, _, actions = pk.finish(NAME, 'SK_Milo.glb', meshes, HEAD, J, A_POSE, pose, 7.0, height=1.28,
                               takes=[lambda a: at.gesture(a, NAME, pose, seconds=2.2, side='r', size=1.1),  # the acting takes: two talking beats
                                      lambda a: at.gesture(a, NAME, pose, seconds=2.8, side='l', size=1.0, take='Talk2', beats=2, lean=3.0)])
    # the .blend before the previews: it never carries the preview studio, so a no-previews rebuild writes the same file
    pk.save_blend(NAME, img)
    pk.previews(NAME, 1.28, FLAGS, HEAD, ao, actions)


main()
