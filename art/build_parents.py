"""
SK_Father / SK_Mother: Leah's parents on the night of the first attack, eighteen years
before the story (P.1; asset ids model.father, model.mother).

    <blender python> art/build_parents.py -- father|mother [no-previews]

Ordinary late-2000s home clothes, the family's face (the people kit's head, Leah's design:
the mother's is Leah's own feature set, older; the father's heavier in brow and jaw).

Father (1.80 m): a grey-green crew sweater over a t-shirt, jeans, worn canvas sneakers,
short dark-brown hair falling forward, a day's stubble. An old 12-inch portable tube
TV strapped to his chest with two leather trouser belts and duct tape (screen_front:
the runtime's static), its mains cord hanging cut, the plug taped up.
Takes: A_Father_Idle (6 s, a held, shallow breath: frightened stillness),
A_Father_Brace (4 s loop: knees bent, hunched over the set, both hands on its sides,
his head turned toward the door) and A_Father_Strap (4 s loop: braced over the set, head
down, cinching the right belt with two yanks, then pressing the tape down across its top).

Mother (1.65 m): a long plum knit cardigan over a cream t-shirt, grey lounge trousers,
felt slippers, Leah's dark-brown hair loose to the shoulders. The portable TV she
tunes is a separate prop (art/props/build_cast_props.py: SM_PortableTV), parented to
hand_r by the scene.
Takes: A_Mother_Idle (6 s), A_Mother_HoldTV (4 s loop: both hands in front at the
waist holding the small set, elbows in, shoulders up), A_Mother_Kneel (6 s loop: down
on her left knee, leaning in to close the closet door, the right hand forward at
door height), A_Mother_KneelOffer (6 s loop: the same kneel facing Leah, both hands
forward at chest height offering her the set; P.1's hand-over).

The jaw is left unkeyed (the game drives it).
"""

import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib'))

import bpy  # noqa: E402,F401
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import charkit as ck  # noqa: E402
import peoplekit as pk  # noqa: E402
from charkit import Ring, prof, frame_for, FRONT, UP  # noqa: E402,F401
from peoplekit import swatch, smooth, sided, wsum  # noqa: E402,F401

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FLAGS, KV = ck.parse_args(sys.argv)
FATHER = 'mother' not in FLAGS
NAME = 'Father' if FATHER else 'Mother'
H = 1.80 if FATHER else 1.65
K = H / 1.68

if FATHER:
    B = pk.BodySpec(k=K, sw=0.190, neck_r=0.056,
                    chest=(1.26 * K, 0.165, 0.104, 0.096), waist=(1.08 * K, 0.142, 0.088, 0.082),
                    hip=(0.93 * K, 0.150, 0.088, 0.098), seat=(0.84 * K, 0.152, 0.086, 0.104), crotch=0.78 * K,
                    hip_x=0.090, foot_x=0.100, arm_r=0.044, fore_r=0.039, wrist_r=0.030,
                    thigh_r=0.071, knee_r=0.054, calf_r=0.052, ankle_r=0.042, hand_s=1.07,
                    elbow_z=1.09 * K, wrist_z=0.882 * K)
    HEAD = pk.Head.scaled(s=1.06, eye=H - 0.108 - 0.006 - 0.012, y0=-0.006,
                       feat=dict(brow=1.45, glabella=1.4, sockets=1.15, cheekbones=1.0, chin=1.25, jawangle=1.6, upperlip=1.1, lowerlip=1.2,
                                 nostrils=1.2, temples=1.1),
                       nose=1.2, nose_w=1.1, jaw_w=1.12, ear=1.05, neck_w=1.25, lid_open=0.20, eye_w=11.0,
                       hairline=[1.644, 1.645, 1.641, 1.632, 1.611, 1.594, 1.552, 1.502, 1.490])
    HAIR = dict(style='short', thick=1.25, part=None, locks=1.4, card_w=0.009,
                # a few locks fallen forward, swept to his left, uneven
                cards=[[(-14, 1.650, 0.005), (-4, 1.636, 0.009), (6, 1.624, 0.010)],
                       [(2, 1.652, 0.006), (12, 1.638, 0.009), (20, 1.629, 0.009)],
                       [(-30, 1.646, 0.005), (-26, 1.630, 0.008)]])
else:
    B = pk.BodySpec(k=K, sw=0.160, neck_r=0.046,
                    chest=(1.26 * K, 0.140, 0.102, 0.086), waist=(1.08 * K, 0.120, 0.080, 0.076),
                    hip=(0.93 * K, 0.150, 0.088, 0.098), seat=(0.84 * K, 0.152, 0.088, 0.106), crotch=0.78 * K,
                    hip_x=0.085, foot_x=0.090, arm_r=0.038, fore_r=0.034, wrist_r=0.026,
                    thigh_r=0.066, knee_r=0.048, calf_r=0.047, ankle_r=0.036, hand_s=0.93,
                    elbow_z=1.09 * K, wrist_z=0.882 * K)
    HEAD = pk.Head.scaled(s=0.99, eye=H - 0.101 - 0.005 - 0.010, y0=-0.008,
                       feat=dict(hollows=1.2, undereye=1.4),
                       nose=1.0, ear=0.95, neck_w=1.06, lid_open=0.22)
    # ART r10 #2: the hair falls past the cheeks in front of the ears (span 90: the curtain's
    # own thick front edge frames the face); the two 12 mm lock cards that used to do it read
    # as black cracks down the cheek under the candle, and are gone
    HAIR = dict(style='long', thick=1.2, part=12, span=90, length=1.405)

J = B.joints(HEAD)
A_POSE = 30.0
ARM_IN = 3.0
RIG = {}


# ---------------------------------------------------------------------------
# geometry
# ---------------------------------------------------------------------------

def body(b):
    if FATHER:
        pk.body_torso(b, B, J, hem=(B.hip[0] - 0.035, 0.05), flare=0.02)
        pk.collar_band(b, B, h=0.018, out=0.003, uv=swatch(4))
    else:
        pk.body_torso(b, B, J, hem=(B.seat[0] - 0.02, 0.05), flare=0.03)
        pk.collar_band(b, B, h=0.02, out=0.008, open_front=True, uv=swatch(4))
    pk.tally(b, 'torso')
    m0 = b.mark()
    pk.body_arm(b, B, J, puff=1.04 if FATHER else 1.08)
    pk.body_hand(b, B, J, turn=40)
    if FATHER:
        pk.body_leg(b, B, J, flare=1.08, hem=0.105)
        pk.body_shoe(b, B, J, scale=1.07, shaft_top=0.085, heel=0.022, sole=0.020, width=1.05)
    else:
        pk.body_leg(b, B, J, flare=1.12, hem=0.085, hem_bunch=1.1)
        pk.body_shoe(b, B, J, scale=0.94, shaft_top=0.065, heel=0.012, sole=0.013, width=1.08)
    b.mirror_from(*m0)
    pk.tally(b, 'limbs')
    if FATHER:
        tv_rig(b)
    else:
        cardigan_fronts(b)
    pk.tally(b, 'rig')
    v0 = len(b.co)
    pk.build_head(b, HEAD)
    pk.hair_style(b, HEAD, HAIR)
    pk.tally(b, 'head')
    return (v0, len(b.co))


def cardigan_fronts(b):
    """The long cardigan's open front edges: two knit bands hanging from the collar past the hem."""
    sz = B.shoulder_z
    for s in (1, -1):
        path = [(s * 0.040, -0.060, sz + 0.040), (s * 0.058, -0.098, sz - 0.04), (s * 0.066, -0.108, B.chest[0] - 0.04),
                (s * 0.064, -0.094, B.waist[0]), (s * 0.068, -0.104, B.hip[0]), (s * 0.074, -0.112, B.seat[0] - 0.035)]
        nrm = [(s * 0.3, -1, 0.1)] * len(path)
        w = lambda p: {'spine_03': 1.0} if p.z > B.chest[0] - 0.05 else ({'spine_02': 0.6, 'spine_03': 0.4} if p.z > B.waist[0] - 0.03 else {'spine_01': 0.5, 'pelvis': 0.5})  # noqa: E731
        b.ribbon(path, nrm, 0.034, 0.008, w, swatch(5))


def belt_ring(z, org, hw, depth, grow=0.012):
    pts = []
    front_y = org.y - depth
    pts.append(Vector((-hw, front_y, z)))
    pts.append(Vector((-hw - 0.004, org.y + 0.01, z)))
    rx, rf, rb = B.chest[1] + grow, B.chest[2] + grow, B.chest[3] + grow
    for kk in range(11):
        th = math.radians(-60 - 240 * kk / 10)
        x = rx * math.sin(th)
        y = (rb if math.cos(th) < 0 else rf) * -math.cos(th)
        pts.append(Vector((x, y, z)))
    pts.append(Vector((hw + 0.004, org.y + 0.01, z)))
    pts.append(Vector((hw, front_y, z)))
    return pts


def tv_rig(b):
    """
    An old 12-inch portable: a beige cabinet, the tube's bell against his chest, a dark
    bezel with the knob column on his left of the screen, a carry handle. Two leather
    trouser belts round his chest and the set (buckled at his side), duct tape in an X
    over the top corners and down the belts, the mains cord cut and hanging.
    """
    w = {'spine_03': 1.0}
    wf = lambda p: w  # noqa: E731
    zc = 1.235 * K
    y0 = -(B.chest[2]) + 0.010
    org, d, a, up = pk.tv_frame(zc, y0, tilt_deg=6)
    spec = [
        (0.000, 0.170, 0.150, 0.025, 0.0, 0.00),
        (0.070, 0.250, 0.215, 0.025, 0.0, 0.20),
        (0.180, 0.330, 0.270, 0.016, 0.0, 0.52),
        (0.240, 0.336, 0.276, 0.014, 0.0, 0.66),
        (0.247, 0.328, 0.268, 0.012, 0.0, 0.70),
        (0.247, 0.232, 0.190, 0.016, -0.034, 0.84),
        (0.235, 0.232, 0.190, 0.016, -0.034, 0.92),
    ]
    front = pk.crt(b, org, d, a, up, spec, w, pk.R_RIG_A, pk.R_RIG_BACK).front
    RIG['front'] = (front, d, a, up, 0.222, 0.180)
    face = org + d * 0.247
    for zz in (0.075, 0.035):
        b.box(face + d * 0.010 + a * 0.128 + up * zz, (0.026, 0.020, 0.026), w, swatch(12))
    b.box(face + d * 0.003 + a * 0.128 - up * 0.065, (0.05, 0.004, 0.07), w, swatch(15))
    tp = org + d * 0.15 + up * 0.138
    b.ribbon([tuple(tp + a * 0.12), tuple(tp + a * 0.10 + up * 0.03), tuple(tp - a * 0.10 + up * 0.03), tuple(tp - a * 0.12)],
             [tuple(up)] * 4, 0.022, 0.008, wf, swatch(13))
    # two belts: round the set behind its front face and round his back, buckled at his left side
    hw = 0.168 + 0.004
    for zz in (zc + 0.075, zc - 0.085):
        ring = belt_ring(zz, org, hw, 0.20)
        nrm = [((p - Vector((0, -0.03, zz))) * Vector((1, 1, 0))).normalized() for p in ring]
        bw = (lambda z_: (lambda p: {'spine_03': 1.0} if z_ > B.chest[0] - 0.03 else {'spine_03': 0.6, 'spine_02': 0.4}))(zz)
        b.ribbon([tuple(p) for p in ring], [tuple(n) for n in nrm], 0.034, 0.005, bw, pk.R_BELT, caps=False)
        bk = ring[len(ring) - 4]
        b.box(bk + Vector((0.008, -0.004, 0)), (0.012, 0.05, 0.046), bw, swatch(16))
    # duct tape: an X over each top corner onto his chest, a band down over the belts on his right
    for s in (1, -1):
        c0 = org + d * 0.215 + a * (s * 0.168) + up * 0.138
        path = [c0 - d * 0.20 + up * 0.03, c0 - d * 0.10 + up * 0.004, c0 + d * 0.02 + a * (s * 0.004), c0 + d * 0.03 + a * (s * 0.008) - up * 0.06]
        b.ribbon([tuple(p) for p in path], [tuple((up * 1.0 + d * 0.2).normalized())] * 2 + [tuple((up + a * s).normalized()), tuple(a * s)], 0.048, 0.002, wf, pk.R_TAPE, caps=False)
    side = org + d * 0.12 - a * 0.172
    b.ribbon([tuple(side + up * 0.12), tuple(side - a * 0.004), tuple(side - up * 0.12)], [tuple(-a)] * 3, 0.05, 0.002, wf, pk.R_TAPE, caps=False)
    # the mains cord, cut and taped, hanging from the back corner down past his hip
    c0 = org + d * 0.05 - a * 0.10 - up * 0.10
    cord = [c0, c0 + Vector((-0.03, -0.02, -0.08)), c0 + Vector((-0.05, -0.03, -0.20)), c0 + Vector((-0.045, -0.025, -0.34)), c0 + Vector((-0.03, -0.035, -0.44))]
    cw = lambda p: {'spine_03': 0.5, 'spine_02': 0.3, 'spine_01': 0.2}  # noqa: E731
    b.ribbon([tuple(p) for p in cord], [(-1, -0.3, 0)] * len(cord), 0.007, 0.007, cw, swatch(14))
    b.box(cord[-1] + Vector((0, 0, -0.02)), (0.022, 0.018, 0.035), cw, swatch(1))


def screens():
    f, d, a, up, W, Hh = RIG.get('front', (None,) * 6)
    if f is None:
        return []
    return [pk.screen_mesh('screen_front', f - d * 0.009, d, a, up, W, Hh, 0.008)]


# ---------------------------------------------------------------------------
# texture
# ---------------------------------------------------------------------------

def zrow(z, rows=128):
    z0, z1 = B.crotch - 0.005, B.shoulder_z + 0.050
    return int(np.clip((z - z0) / (z1 - z0), 0, 1) * (rows - 1))


def paint(path):
    P = ck.Painter(256, seed=51 if FATHER else 53)
    R = pk.R_TORSO
    if FATHER:
        hem = zrow(B.hip[0] - 0.035)
        pk.knit(P, R, '#4b5148', rib=2, amp=0.08, cell=6)
        for y in range(hem, hem + 6):
            P.hline(R, y, 0.88 if y % 2 else 1.04)
        P.blob(R, 40, 70, 6, 5, 0.82)  # a wet mark where he wiped his hands
        P.speckle(R, 0.15, 0.25)
        pk.denim(P, (0, 0, 128, hem), '#2f3a4a')
        P.rect_mul(R, 0, hem - 5, 128, hem - 2, 0.55)
        pk.knit(P, pk.R_SLEEVE, '#4b5148', rib=2, amp=0.08, cell=6)
        for y in range(0, 8):
            P.hline(pk.R_SLEEVE, y, 0.86 if y % 2 else 1.04)
        P.rect_mul(pk.R_SLEEVE, 0, 8, 64, 20, 0.88)   # sleeves shoved up, bunched
        pk.denim(P, pk.R_LEG, '#2f3a4a')
        P.blob(pk.R_LEG, 16, 50, 9, 10, 1.3, soft=0.9)
        P.vline(pk.R_LEG, 0, 0.7)
        P.vline(pk.R_LEG, 32, 1.12)
        for y in range(0, 8):
            P.hline(pk.R_LEG, y, 0.8 + 0.025 * y)
        P.fill(swatch(4), '#8a8478')  # the t-shirt's neck under the sweater
        # the set: a beige cabinet yellowed and grubby, a black bezel, the recess dark
        A = pk.R_RIG_A
        P.fill(A, '#8a7e66')
        P.noise(A, 6, 0.07)
        P.speckle(A, 0.15, 0.2)
        hv = lambda v: int(v * 32)  # noqa: E731
        for y in range(hv(0.0), hv(0.2)):
            P.hline(A, y, 0.62)
        for x in range(4, 64, 3):
            P.rect_mul(A, x, hv(0.05), x + 1, hv(0.18), 0.45)
        P.rect_set(A, 0, hv(0.66), 64, hv(0.84), '#1d1c1a')
        P.rect_mul(A, 0, hv(0.84), 64, 32, 0.3)
        for _ in range(10):
            P.blob(A, P.rng.integers(0, 64), P.rng.integers(hv(0.2), hv(0.66)), P.rng.uniform(1, 3), P.rng.uniform(1, 2), 0.8)
        P.rect_set(A, 20, hv(0.30), 30, hv(0.40), '#b8ae90')  # a rating plate
        P.fill((128, 96, 144, 104), '#3a3428')
        pk.leather(P, pk.R_BELT, '#3e2a1c', holes=True)
        pk.duct_tape(P, pk.R_TAPE)
        # canvas sneakers: dark grey uppers, off-white rubber
        P.fill(pk.R_BOOT, '#3a3c3e')
        P.noise(pk.R_BOOT, 3, 0.12)
        P.rect_set(pk.R_BOOT, 0, 0, 32, 3, '#a8a496')
        P.rect_set(pk.R_BOOT, 0, 18, 32, 24, '#9c988a')   # toe cap
        for x in range(8, 24, 3):
            P.rect_set(pk.R_BOOT, x, 8, x + 2, 9, '#c8c4b4')   # laces
        P.fill(pk.R_SHAFT, '#3a3c3e')
        P.noise(pk.R_SHAFT, 3, 0.12)
        P.fill(pk.R_SOLE, '#a8a496')
        P.noise(pk.R_SOLE, 3, 0.1)
        P.rect_mul(pk.R_SOLE, 0, 0, 32, 3, 0.5)
        skin = '#94705c'
    else:
        hem = zrow(B.seat[0] - 0.02)
        pk.knit(P, R, '#4f3f4a', rib=3, amp=0.1)
        reg = P.region(R)
        yy, xx = np.mgrid[0:128, 0:128]
        u = (xx + 0.5) / 128
        half = 0.045 + 0.02 * np.clip((yy - hem) / 80, 0, 1)
        m = (np.abs(u - 0.5) < half) & (yy > hem - 2)
        reg[m] = pk.hexa('#8c8474') * (0.92 + 0.1 * P.rng.random((int(m.sum()), 1)))
        for y in range(hem, hem + 5):
            P.hline(R, y, 0.88 if y % 2 else 1.05)
        for cx in (int(0.39 * 128), int(0.61 * 128)):
            P.rect_mul(R, cx - 7, hem + 7, cx + 7, hem + 20, 0.88)
            P.hline(R, hem + 20, 1.18, 1, cx - 7, cx + 7)
        P.speckle(R, 0.14, 0.25)
        pk.cloth(P, (0, 0, 128, hem), '#4a4a4c', amp=0.08, streaks=0.1)
        pk.knit(P, pk.R_SLEEVE, '#4f3f4a', rib=3, amp=0.1)
        for y in range(0, 10):
            P.hline(pk.R_SLEEVE, y, 0.86 if y % 2 else 1.05)
        pk.cloth(P, pk.R_LEG, '#4a4a4c', amp=0.08, streaks=0.12)
        for y in range(0, 6):
            P.hline(pk.R_LEG, y, 0.78 + 0.03 * y)
        knitc = '#4f3f4a'
        pk.knit(P, swatch(5), knitc, rib=2)
        P.fill(swatch(4), '#8c8474')
        # felt slippers
        pk.cloth(P, pk.R_BOOT, '#5a6068', amp=0.1, streaks=0.0)
        pk.cloth(P, pk.R_SHAFT, '#4e545c', amp=0.1, streaks=0.0)
        P.fill(pk.R_SOLE, '#2a2624')
        P.noise(pk.R_SOLE, 3, 0.1)
        # ART r7 #4: her face read flat and cool in P.1's candle key: a warmer, ruddier base
        # (less blue), so the candle has warmth to find and her cheek falls off into brown, not grey
        skin = '#a6785f'
    P.fill(pk.R_CAP, '#141210')
    P.fill(pk.R_SKIN, skin)
    P.noise(pk.R_SKIN, 4, 0.06)
    P.hline(pk.R_SKIN, 14, 0.85)
    P.hline(pk.R_SKIN, 4, 1.08)
    for k, col in {1: '#2a2a28', 12: '#1e1c1a', 13: '#5e5646', 14: '#151515', 15: '#2c2b29', 16: '#8c867a'}.items():
        P.fill(swatch(k), col)
        P.noise(swatch(k), 2, 0.08)
    hair = '#2c2118' if FATHER else '#3a2819'
    P.fill(pk.R_HAIR, hair)
    for x in range(16):
        P.vline(pk.R_HAIR, x, 0.72 + 0.56 * ((x * 7) % 5) / 4)
    P.noise(pk.R_HAIR, 3, 0.15)
    P.rect_mul(pk.R_HAIR, 0, 0, 16, 4, 0.8)
    P.posterize(64)
    Q = pk.to_512(P)
    r = tuple(2 * v for v in pk.R_HAIR_LOCK)
    Q.fill(r, '#3a2a1c' if FATHER else '#46301f')
    lr = Q.region(r)
    for x in range(lr.shape[1]):
        lr[:, x] *= 0.75 + 0.5 * ((x * 5) % 7) / 6
    Q.noise(r, 3, 0.12)
    pal = pk.soft_shading()
    if FATHER:
        pal.update(skin=skin, lip_up='#7e4c44', lip_lo='#8a5a50', lip_k=0.55, iris='#3a2a1e', brow='#2a1e16', brow_w=1.35, brow_lift=1.6,
                   hair=hair, under_eye=('#6a5054', 0.3), age=0.25, stubble=('#3a2c24', 0.45), nose=('#a06454', 0.2), hairline_soft=0.003)
    else:
        pal.update(skin=skin, lip_up='#8a524c', lip_lo='#965e56', iris='#3d2b20', brow='#33221a', brow_lift=1.8,
                   hair=hair, under_eye=('#6e5258', 0.42), age=0.3, nose=('#ac5f4c', 0.26), blush=('#a85c4c', 0.16), mouth_down=1.8,
                   rim=('#8e5a54', 0.5), cheek=('#a65e4a', 0.16))
    # her planes a little deeper (0.6 read flat): the form holds under a single low candle
    # warm shadows on the cast's one paint (ART r8 #5): the form's shade falls to red-brown, not grey
    pal.update(planes=0.9 if FATHER else 0.8, bands=0.4, catch='#ece6dc', catch_k=0.9, catch_size=1.5, hairline_fuzz=0.004,
               warm_shadow=0.7, mottle=0.7 if FATHER else 0.5)
    pk.paint_face(Q, HEAD, pal)
    pk.paint_hair_shell(Q, '#30241a' if FATHER else '#3a2819', skin=skin, part=None if FATHER else 12, clumps=8, edge=0.08)
    pk.paint_ears_lids(Q, '#94664f' if not FATHER else '#86644f', '#806052', '#21140e')
    Q.posterize(64)
    img = Q.save(path, f'T_{NAME}_D')
    if NAME == 'Mother':
        pk.save_expressions(Q, NAME, path)   # T_Mother_{Sad,Smile,Fear}_D (faceExpressions.ts)
    return img


# ---------------------------------------------------------------------------
# takes
# ---------------------------------------------------------------------------

BLINK = pk.blink_fn((1.1, 3.9), HEAD.lid_open, 6.0)


def idle(t):
    # frightened stillness: a held, shallow breath, little sway, the head lifted, listening
    rots, locs = pk.standing_idle(t, A_POSE, ARM_IN, breath=3.0, loop=6.0, sway=0.5, breath_amp=1.4,
                                  neck_fwd=2.0, head_fwd=-1.0, head_turn=4.0 if FATHER else -3.0, nod=0.4,
                                  hunch=2.0, elbow=6.0)
    return rots, locs, pk.lids(BLINK, t)


def brace(t):
    br = 0.5 - 0.5 * math.cos(2 * math.pi * t / 2.0)
    tr = math.sin(2 * math.pi * t / 4.0)
    rots = [
        ('thigh_l', (1, 0, 0), -14.0), ('thigh_r', (1, 0, 0), -10.0),
        ('calf_l', (1, 0, 0), 26.0), ('calf_r', (1, 0, 0), 20.0),
        ('foot_l', (1, 0, 0), -12.0), ('foot_r', (1, 0, 0), -10.0),
        ('spine_01', (1, 0, 0), 6.0),
        ('spine_02', (1, 0, 0), 5.0 - 1.2 * br),
        ('spine_03', (1, 0, 0), 4.0 - 1.0 * br),
        ('clavicle_l', (0, 0, 1), -8.0), ('clavicle_r', (0, 0, 1), 8.0),
        ('clavicle_l', (0, 1, 0), -3.0 - 1.5 * br), ('clavicle_r', (0, 1, 0), 3.0 + 1.5 * br),
        # both hands on the set's sides
        ('upperarm_l', (0, 1, 0), A_POSE - 4.0), ('upperarm_r', (0, 1, 0), -A_POSE + 4.0),
        ('upperarm_l', (1, 0, 0), -30.0), ('upperarm_r', (1, 0, 0), -30.0),
        ('lowerarm_l', (1, 0, 0), -62.0), ('lowerarm_r', (1, 0, 0), -62.0),
        ('lowerarm_l', (0, 0, 1), -16.0), ('lowerarm_r', (0, 0, 1), 16.0),
        ('hand_l', (0, 0, 1), -30.0), ('hand_r', (0, 0, 1), 30.0),
        ('neck_01', (1, 0, 0), 4.0),
        ('head', (0, 0, 1), -24.0 + 2.0 * tr),     # toward the door, on his right
        ('head', (1, 0, 0), -4.0),
    ]
    return rots, {'pelvis': (0.0, 0.01, -0.022)}, pk.lids(BLINK, t * 1.5)


def _pull(t, at, rise=0.22, hold=0.18, fall=0.7):
    """A yank: up fast (rise), held (hold), let back slowly (fall); 0..1, smooth."""
    u = t - at
    if u <= 0 or u >= rise + hold + fall:
        return 0.0
    if u < rise:
        x = u / rise
        return x * x * (3 - 2 * x)
    if u < rise + hold:
        return 1.0
    x = (u - rise - hold) / fall
    return 1.0 - x * x * (3 - 2 * x)


def strap(t):
    """
    P.1, "Leah's FATHER is strapping an old tube TV to his chest with belts and duct tape":
    braced over the set, head down to it, the left hand holding the set's side flat to his
    chest, the right hand on the belt end at his right side, cinching it: two hard yanks out and
    back (elbow out, the shoulder and the head going with it, a grunt of effort in the spine),
    then a pass of the right palm across the top of the set, pressing the tape down. 4 s loop,
    starts and ends on the same pose.
    """
    br = 0.5 - 0.5 * math.cos(2 * math.pi * t / 2.0)
    p = max(_pull(t, 0.35), _pull(t, 1.55))
    # the press: the right palm across the set's top, left to right, 2.6 .. 3.7 s
    q = 0.0
    if 2.5 < t < 3.8:
        q = math.sin(math.pi * (t - 2.5) / 1.3)
    sw = (t - 2.5) / 1.3 if 2.5 < t < 3.8 else 0.0
    rots = [
        ('thigh_l', (1, 0, 0), -14.0), ('thigh_r', (1, 0, 0), -10.0),
        ('calf_l', (1, 0, 0), 26.0), ('calf_r', (1, 0, 0), 20.0),
        ('foot_l', (1, 0, 0), -12.0), ('foot_r', (1, 0, 0), -10.0),
        ('spine_01', (1, 0, 0), 7.0),
        ('spine_02', (1, 0, 0), 6.0 - 1.0 * br + 2.0 * p),
        ('spine_03', (1, 0, 0), 6.0 - 0.8 * br + 2.0 * p),
        ('spine_03', (0, 0, 1), 4.0 * p),                 # the yank pulls him over to his right
        ('clavicle_l', (0, 0, 1), -8.0), ('clavicle_r', (0, 0, 1), 8.0 + 6.0 * p),
        ('clavicle_l', (0, 1, 0), -3.0 - 1.2 * br), ('clavicle_r', (0, 1, 0), 3.0 + 1.2 * br + 4.0 * p),
        # the left hand flat on the set's side, holding it to him
        ('upperarm_l', (0, 1, 0), A_POSE - 4.0), ('upperarm_l', (1, 0, 0), -30.0 - 3.0 * p),
        ('lowerarm_l', (1, 0, 0), -62.0), ('lowerarm_l', (0, 0, 1), -16.0),
        ('hand_l', (0, 0, 1), -30.0),
        # the right hand on the belt end: yanked out (elbow out, forearm opening), or the press
        ('upperarm_r', (0, 1, 0), -A_POSE + 4.0 + 26.0 * p - 6.0 * q),
        ('upperarm_r', (1, 0, 0), -30.0 + 18.0 * p - 26.0 * q),
        ('lowerarm_r', (1, 0, 0), -62.0 + 26.0 * p - 30.0 * q),
        ('lowerarm_r', (0, 0, 1), 16.0 - 14.0 * p + 30.0 * q * (1.0 - sw)),
        ('hand_r', (0, 0, 1), 30.0 - 20.0 * p - 20.0 * q),
        ('hand_r', (1, 0, 0), 20.0 * q),
        ('neck_01', (1, 0, 0), 10.0),
        ('head', (1, 0, 0), 12.0 + 4.0 * p),             # watching his hands
        ('head', (0, 0, 1), -8.0 * p - 6.0 * q * (sw - 0.5)),
    ]
    return rots, {'pelvis': (0.0, 0.01, -0.022 - 0.006 * p)}, pk.lids(BLINK, t * 1.5)


def hold_tv(t):
    br = 0.5 - 0.5 * math.cos(2 * math.pi * t / 2.0)
    sw = math.sin(2 * math.pi * t / 4.0)
    rots = [
        ('pelvis', (0, 1, 0), -0.8 * sw),
        ('spine_02', (1, 0, 0), 2.0 - 1.0 * br),
        ('spine_03', (1, 0, 0), 3.0 - 0.8 * br),
        ('clavicle_l', (0, 0, 1), -6.0), ('clavicle_r', (0, 0, 1), 6.0),
        ('clavicle_l', (0, 1, 0), -3.0 - 1.4 * br), ('clavicle_r', (0, 1, 0), 3.0 + 1.4 * br),
        ('upperarm_l', (0, 1, 0), A_POSE + ARM_IN - 2.0), ('upperarm_r', (0, 1, 0), -A_POSE - ARM_IN + 2.0),
        ('upperarm_l', (1, 0, 0), -14.0), ('upperarm_r', (1, 0, 0), -14.0),
        ('lowerarm_l', (1, 0, 0), -68.0), ('lowerarm_r', (1, 0, 0), -68.0),
        ('lowerarm_l', (0, 0, 1), -24.0), ('lowerarm_r', (0, 0, 1), 24.0),
        ('hand_l', (0, 0, 1), -20.0), ('hand_r', (0, 0, 1), 20.0),
        ('neck_01', (1, 0, 0), 8.0),
        ('head', (1, 0, 0), 10.0 + 1.0 * sw),      # looking down at the set
    ]
    return rots, {'pelvis': (0.004 * sw, 0, 0.002 * br)}, pk.lids(BLINK, t * 1.5)


def dread(t):
    """
    P.1's stairwell beat (ART r10 #3): a held breath. The right hand comes up to her mouth,
    the weight leans onto the leading (left) foot toward the door, the head is turned to the
    barricade and stays there; the breath is caught (short, shallow, held for the middle of
    the loop, then let out in a tremble) and she does not blink while she listens.
    Loops on 6 s: the hold is 1.4-4.2 s, the release 4.2-5.0 s.
    """
    hold = pk.smooth(0.6, 1.4, t) * (1.0 - pk.smooth(4.2, 5.0, t))
    br = (0.5 - 0.5 * math.cos(2 * math.pi * t / 1.5)) * (1.0 - 0.85 * hold)
    trem = math.sin(2 * math.pi * t * 7.0) * 0.35 * pk.smooth(3.8, 4.4, t) * (1.0 - pk.smooth(4.8, 5.6, t))
    lean = 0.75 + 0.25 * hold
    rots = [
        ('pelvis', (0, 1, 0), 2.2 * lean),
        ('pelvis', (0, 0, 1), 6.0 * lean),                 # hips turned toward the door
        ('spine_01', (0, 1, 0), -1.2 * lean),
        ('spine_02', (1, 0, 0), -1.2 * br + 1.5 * hold),   # the breath caught high in the chest
        ('spine_03', (1, 0, 0), -0.9 * br + 2.5),
        ('spine_03', (0, 0, 1), 5.0 * lean),
        ('clavicle_l', (0, 1, 0), -2.0 * br - 2.0 * hold), ('clavicle_r', (0, 1, 0), 2.0 * br + 3.0 * hold),
        # left arm hangs close, the fingers curled
        ('upperarm_l', (0, 1, 0), A_POSE + ARM_IN - 1.0), ('upperarm_l', (1, 0, 0), -6.0),
        ('lowerarm_l', (1, 0, 0), -22.0 - 4.0 * hold), ('hand_l', (0, 0, 1), -10.0),
        # right hand to the mouth, the knuckles at the lips
        ('upperarm_r', (0, 1, 0), -A_POSE - ARM_IN - 4.0), ('upperarm_r', (1, 0, 0), -55.0 - 3.0 * hold),
        ('upperarm_r', (0, 0, 1), 32.0),
        ('lowerarm_r', (1, 0, 0), -112.0 - 3.0 * hold + trem), ('lowerarm_r', (0, 0, 1), 42.0),
        ('hand_r', (1, 0, 0), 18.0), ('hand_r', (0, 0, 1), 12.0),
        ('neck_01', (1, 0, 0), 3.0), ('neck_01', (0, 0, 1), 10.0 * lean),
        ('head', (0, 0, 1), 22.0 * lean + 0.6 * trem),     # turned to the barricade
        ('head', (1, 0, 0), -2.0 - 1.5 * hold),             # lifted, listening
    ]
    return rots, {'pelvis': (0.018 * lean, -0.006 * lean, 0.002 * br - 0.004 * hold)}, pk.lids(lambda _t: HEAD.lid_open * 0.8, t)  # eyes wide, no blink


def kneel(t):
    br = 0.5 - 0.5 * math.cos(2 * math.pi * t / 3.0)
    drift = math.sin(2 * math.pi * t / 6.0)
    rots = [
        ('pelvis', (1, 0, 0), 4.0),
        ('thigh_r', (1, 0, 0), -82.0), ('calf_r', (1, 0, 0), 84.0), ('foot_r', (1, 0, 0), -2.0),
        ('thigh_l', (1, 0, 0), 8.0), ('calf_l', (1, 0, 0), 88.0), ('foot_l', (1, 0, 0), 40.0), ('ball_l', (1, 0, 0), -45.0),
        ('spine_01', (1, 0, 0), 8.0), ('spine_02', (1, 0, 0), 6.0 - 0.8 * br), ('spine_03', (1, 0, 0), 5.0 - 0.6 * br),
        ('clavicle_l', (0, 0, 1), -4.0), ('clavicle_r', (0, 0, 1), 4.0),
        ('upperarm_l', (0, 1, 0), A_POSE + ARM_IN), ('upperarm_l', (1, 0, 0), -10.0),
        ('lowerarm_l', (1, 0, 0), -40.0), ('lowerarm_l', (0, 0, 1), 18.0),
        # the right hand forward and up, on the closet door
        ('upperarm_r', (0, 1, 0), -A_POSE - ARM_IN + 8.0), ('upperarm_r', (1, 0, 0), -70.0 - 2.0 * drift),
        ('lowerarm_r', (1, 0, 0), -15.0), ('hand_r', (1, 0, 0), 30.0),
        ('neck_01', (1, 0, 0), -2.0), ('head', (1, 0, 0), -4.0 + 1.0 * drift), ('head', (0, 0, 1), 4.0),
    ]
    return rots, {'pelvis': (0.0, -0.02, -(B.knee_z + 0.03))}, pk.lids(BLINK, t)


def kneel_offer(t):
    """
    P.1, "Leah, baby. Hold this against you": down on her left knee in front of her
    daughter, eye to eye with a nine-year-old, both hands forward at chest height
    offering the small set (the scene parents SM_PortableTV to hand_r), elbows in, her
    head tipped a little to one side. A slow held breath; the hands tremble a little.
    """
    br = 0.5 - 0.5 * math.cos(2 * math.pi * t / 3.0)
    tr = math.sin(2 * math.pi * t * 1.5) * 0.4
    rots = [
        ('pelvis', (1, 0, 0), 4.0),
        ('thigh_r', (1, 0, 0), -82.0), ('calf_r', (1, 0, 0), 84.0), ('foot_r', (1, 0, 0), -2.0),
        ('thigh_l', (1, 0, 0), 8.0), ('calf_l', (1, 0, 0), 88.0), ('foot_l', (1, 0, 0), 40.0), ('ball_l', (1, 0, 0), -45.0),
        ('spine_01', (1, 0, 0), 6.0), ('spine_02', (1, 0, 0), 5.0 - 0.8 * br), ('spine_03', (1, 0, 0), 4.0 - 0.6 * br),
        ('clavicle_l', (0, 0, 1), -6.0), ('clavicle_r', (0, 0, 1), 6.0),
        ('clavicle_l', (0, 1, 0), -2.0 - 1.0 * br), ('clavicle_r', (0, 1, 0), 2.0 + 1.0 * br),
        ('upperarm_l', (0, 1, 0), A_POSE + ARM_IN - 6.0), ('upperarm_r', (0, 1, 0), -A_POSE - ARM_IN + 6.0),
        ('upperarm_l', (1, 0, 0), -30.0 + tr), ('upperarm_r', (1, 0, 0), -30.0 + tr),
        ('lowerarm_l', (1, 0, 0), -78.0), ('lowerarm_r', (1, 0, 0), -78.0),
        ('lowerarm_l', (0, 0, 1), -40.0), ('lowerarm_r', (0, 0, 1), 40.0),
        ('hand_l', (0, 0, 1), -18.0), ('hand_r', (0, 0, 1), 18.0),
        ('neck_01', (1, 0, 0), -2.0),
        ('head', (1, 0, 0), -6.0 + 0.8 * br), ('head', (0, 1, 0), 6.0),
    ]
    return rots, {'pelvis': (0.0, -0.03, -(B.knee_z + 0.03))}, pk.lids(BLINK, t * 0.8)


def main():
    pk.new_scene()
    b = ck.Builder()
    body(b)
    body_ob = b.to_object(f'SK_{NAME}', sharp_angle=60)
    img = paint(os.path.join(ROOT, f'art/textures/T_{NAME}_D.png'))
    scr = screens()
    meshes = [(body_ob, ck.make_material(f'M_{NAME}', img))] + pk.screen_pair_materials(scr)
    # expressions by take (peoplekit.EXPRESSIONS on the brow / mouth-corner bones): the night's
    # fear; the mother's grief at the closet (saying goodbye to her daughter)
    ex = lambda fn, name, k=1.0: pk.with_expression(fn, HEAD, name, k)  # noqa: E731
    if FATHER:
        takes = [pk.Take('Brace', 4.0, ex(brace, 'frightened'), plant=False), pk.Take('Strap', 4.0, ex(strap, 'frightened', 0.8), plant=False)]
    else:
        takes = [pk.Take('HoldTV', 4.0, ex(hold_tv, 'frightened'), plant=False), pk.Take('Kneel', 6.0, ex(kneel, 'grief'), step=2, plant=False),
                 pk.Take('KneelOffer', 6.0, ex(kneel_offer, 'grief'), step=2, plant=False),
                 pk.Take('Dread', 6.0, ex(dread, 'frightened'), plant=False)]
    ao, _, actions = pk.finish(NAME, f'SK_{NAME}.glb', meshes, HEAD, J, A_POSE, ex(idle, 'frightened', 0.8), 6.0, height=H, takes=takes)
    # the .blend before the previews: it never carries the preview studio, so a no-previews rebuild writes the same file
    pk.save_blend(NAME, img)
    pk.previews(NAME, H, FLAGS, HEAD, ao, actions)


main()
