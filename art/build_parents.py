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
down, cinching the right belt with two yanks, then pressing the tape down across its top),
A_Father_Order (2.6 s one shot: "Closet. Now.", two jabs of the right arm at her on the words,
then the knees bend and the head snaps back to the door).

Mother (1.65 m): a long plum knit cardigan over a cream t-shirt, grey lounge trousers,
felt slippers, Leah's dark-brown hair loose to the shoulders. The portable TV she
tunes is a separate prop (art/props/build_cast_props.py: SM_PortableTV), parented to
hand_r by the scene.
Takes: A_Mother_Idle (6 s), A_Mother_HoldTV (4 s loop: both hands in front at the
waist holding the small set, elbows in, shoulders up), A_Mother_Kneel (6 s loop: down
on her left knee, leaning in to close the closet door, the right hand forward at
door height), A_Mother_KneelOffer (6 s loop: the same kneel facing Leah, both hands
forward at chest height offering her the set; P.1's hand-over), A_Mother_Fret (6 s loop:
empty-handed, the left forearm across her stomach, the right knuckles at her lips, rocking).
Faces: T_<Name>_{Sad,Fear,Terror,...}_D (NIGHT_FACES below; faceExpressions.ts FACE_PAINTED).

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
import nightkit as nk  # noqa: E402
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
#: P.1's extra painted faces (peoplekit.FACE_EXPRESSIONS keys; faceExpressions.ts FACE_PAINTED):
#: terror (the eyes wide open, the whites showing, brows high and drawn, the lips parted and
#: stretched), cry (brows knit up in the middle, lids heavy, red rims, the mouth pulled down,
#: the chin bunched) and shout (brows down and knit hard, the mouth open and wide)
NIGHT_FACES = {
    'terror': dict(brow_in=0.0052, brow_out=0.0026, knit=0.7, worry=1.0, open=1.34, low=-0.0016, curve=-0.8, wide=1.14, part=1.5),
    'cry': dict(brow_in=0.0052, brow_out=-0.0018, knit=1.0, worry=1.0, open=0.74, droop=0.0016, curve=-2.1, wide=1.06, part=0.6, rims=1.0, chin=1.0),
    'shout': dict(brow_in=-0.0014, brow_out=0.0006, knit=1.4, worry=0.0, open=1.12, low=0.0004, curve=-0.7, wide=1.18, part=1.7),
}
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
    # the night's acting (P.1: the faces act every line, src/scenes/flat/acting.ts): the people
    # kit's sad/smile/fear plus three painted here (NIGHT_FACES), registered for this build only
    pk.FACE_EXPRESSIONS.update(NIGHT_FACES)
    if NAME == 'Mother':
        pk.save_expressions(Q, NAME, path, exprs=('sad', 'smile', 'fear', 'terror', 'cry'))   # T_Mother_{Sad,Smile,Fear,Terror,Cry}_D
    else:
        pk.save_expressions(Q, NAME, path, exprs=('sad', 'fear', 'terror', 'shout'))   # T_Father_{Sad,Fear,Terror,Shout}_D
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



ORDER_S = 2.6


def order(t):
    """
    A_Father_Order (2.6 s, one shot, the last frame held; P.1 "Closet. Now."): turned from the
    door to her, he drives the words at her. Timed to the line from its first frame: a breath
    drawn in (0-0.1 s), the first jab on "Closet." (peak 0.2 s: the chest and head thrown
    forward, the right arm flung out straight at her, past the set on his chest, the fingers to
    the hall behind her), the arm checked back a little, the second, harder jab on "Now." (peak
    0.8 s), held, pointing, while it lands; then (1.5-2.4 s) the arm comes down, the knees bend
    and his head snaps back round to the door: braced again, ready. Over A_Father_Idle's pose.
    """
    rots, locs, lid = idle(t)
    locs = dict(locs)
    jab = max(nk.bump(0.04, 0.18, 0.24, 0.5, t), 1.25 * nk.bump(0.66, 0.8, 0.88, 1.2, t))
    arm = nk.ramp(0.02, 0.16, t) * (1.0 - 0.22 * nk.bump(0.36, 0.55, 0.6, 0.72, t)) * (1.0 - nk.ramp(1.5, 2.25, t))
    draw = nk.bump(0.0, 0.08, 0.1, 0.2, t)
    ready = nk.ramp(1.45, 2.4, t)
    rots = list(rots) + [
        # the knees give into the ready brace at the end
        ('thigh_l', (1, 0, 0), -12.0 * ready), ('thigh_r', (1, 0, 0), -9.0 * ready),
        ('calf_l', (1, 0, 0), 22.0 * ready), ('calf_r', (1, 0, 0), 17.0 * ready),
        ('foot_l', (1, 0, 0), -10.0 * ready), ('foot_r', (1, 0, 0), -8.0 * ready),
        # the breath drawn up, then the chest thrown at her on each word
        ('spine_02', (1, 0, 0), 7.0 * jab - 3.0 * draw + 3.0 * ready),
        ('spine_03', (1, 0, 0), 5.0 * jab - 2.0 * draw + 2.0 * ready),
        ('spine_03', (0, 0, 1), 7.0 * arm),                 # the right shoulder comes forward with the arm
        ('clavicle_r', (0, 1, 0), 5.0 * arm + 3.0 * draw), ('clavicle_l', (0, 1, 0), -3.0 * draw - 2.0 * ready),
        # (the right arm: order_post's reach, straight at her)
        # the left fist clenched at his side, the elbow a little out
        ('upperarm_l', (0, 1, 0), -6.0 * arm), ('lowerarm_l', (1, 0, 0), -18.0 * arm),
        # the head jutted at her on the words, then snapped back round to the door
        ('neck_01', (1, 0, 0), 7.0 * jab), ('head', (1, 0, 0), -6.0 * jab + 4.0 * draw),
        ('head', (0, 0, 1), -24.0 * nk.ramp(1.6, 2.0, t)),
    ]
    px, py, pz = locs.get('pelvis', (0.0, 0.0, 0.0))
    locs['pelvis'] = (px, py - 0.02 * jab, pz - 0.022 * ready)
    return rots, locs, lid


def order_post(ao, t):
    """A_Father_Order's right arm: the wrist carried from where the idle has it out to a point at
    arm's length in front of him, a little to his right and at shoulder height (at her, past her
    to the hall), the elbow out and down; a jab pushes it further on each word."""
    arm = nk.ramp(0.02, 0.16, t) * (1.0 - 0.22 * nk.bump(0.36, 0.55, 0.6, 0.72, t)) * (1.0 - nk.ramp(1.5, 2.25, t))
    if arm < 1e-3:
        return
    jab = max(nk.bump(0.04, 0.18, 0.24, 0.5, t), 1.25 * nk.bump(0.66, 0.8, 0.88, 1.2, t))
    bpy.context.view_layer.update()
    rest = ao.pose.bones['hand_r'].head.copy()
    point = Vector((-SH.x - 0.12, -0.50 - 0.06 * jab, SH.z - 0.04))
    nk.place_arm(ao, 'r', rest.lerp(point, arm), (-0.7, 0.2, -0.7))
    nk.hand(ao, 'r', nk.vmix((0, 0, -1), (-0.15, -1, 0.05), arm), palm=(0, 0, -1), k=arm)


FRET_S = 6.0


def fret(t):
    """
    A_Mother_Fret (6 s loop; P.1 after the hand-over, at the arch and wherever she waits with
    empty hands): holding herself together. The left forearm clamped across her stomach, the
    right hand up at her mouth, the knuckles at her lips; the shoulders up round her neck; a
    small rock on her feet (forward on the breath in); a quick, shallow, shaking breath; the
    head down and turning: at the door, a glance to Leah, back to the door. The runtime turns
    her head further to whoever speaks (acting.ts).
    """
    br = 0.5 - 0.5 * math.cos(2 * math.pi * t / 1.5)
    rock = math.sin(2 * math.pi * t / 3.0)
    trem = 0.6 * math.sin(2 * math.pi * t * 6.0) + 0.4 * math.sin(2 * math.pi * t * 9.0 + 1.1)
    door = nk.bump(0.2, 0.9, 2.6, 3.0, t)
    her = nk.bump(3.1, 3.45, 4.6, 5.2, t)
    rots = [
        ('pelvis', (1, 0, 0), 1.6 * rock),
        ('spine_01', (1, 0, 0), 2.0 + 0.8 * rock),
        ('spine_02', (1, 0, 0), 5.0 - 1.4 * br),
        ('spine_03', (1, 0, 0), 5.0 - 1.0 * br),
        ('clavicle_l', (0, 1, 0), -6.0 - 1.6 * br), ('clavicle_r', (0, 1, 0), 6.0 + 1.6 * br),
        ('clavicle_l', (0, 0, 1), -5.0), ('clavicle_r', (0, 0, 1), 5.0),
        # the left forearm across her stomach, the hand at her right side
        ('upperarm_l', (0, 1, 0), A_POSE + ARM_IN + 5.0), ('upperarm_l', (1, 0, 0), -18.0),
        ('lowerarm_l', (1, 0, 0), -92.0), ('lowerarm_l', (0, 0, 1), -58.0),
        ('hand_l', (0, 0, 1), -18.0), ('hand_l', (1, 0, 0), 0.6 * trem),
        # the right hand up at her mouth (A_Mother_Dread's), shaking
        ('upperarm_r', (0, 1, 0), -A_POSE - ARM_IN - 4.0), ('upperarm_r', (1, 0, 0), -54.0),
        ('upperarm_r', (0, 0, 1), 30.0),
        ('lowerarm_r', (1, 0, 0), -110.0 + 0.8 * trem), ('lowerarm_r', (0, 0, 1), 40.0),
        ('hand_r', (1, 0, 0), 18.0 + 0.6 * trem), ('hand_r', (0, 0, 1), 12.0),
        ('neck_01', (1, 0, 0), 6.0 - 2.0 * door), ('neck_01', (0, 0, 1), 6.0 * door - 5.0 * her),
        ('head', (0, 0, 1), 16.0 * door - 14.0 * her + 0.3 * trem),
        ('head', (1, 0, 0), 4.0 - 3.0 * door + 6.0 * her),
    ]
    return rots, {'pelvis': (0.0, 0.006 * rock, 0.002 * br)}, pk.lids(BLINK, t * 1.3)


# ---------------------------------------------------------------------------
# The taking (P.1's set piece; art/lib/nightkit.py): the limbs are placed on targets in the
# character's own frame (metres; they face -Y, +X is their left, the origin between the feet
# where they stood). The scene moves the root; the eaters' hands are kept on by the runtime.
# ---------------------------------------------------------------------------

PZ = J['pelvis']
SH = Vector(J['shoulder'])
ANK = Vector(J['ankle'])
FOOT_REST = (Vector(J['ball']) - ANK).normalized()
WIDE = lambda _t: HEAD.lid_open * 0.78  # noqa: E731  eyes wide, no blink


def mirror(v, sx):
    return Vector((v[0] * sx, v[1], v[2]))


def _stand_legs(ao, lift=(0.0, 0.0)):
    for (side, sx), up in zip((('l', 1.0), ('r', -1.0)), lift):
        nk.place_leg(ao, side, mirror(ANK, sx) + Vector((0, 0, up)), (sx * 0.1, -1, 0.1))
        nk.foot(ao, side, mirror(FOOT_REST, sx))


if not FATHER:
    PRONE_Z = 0.118                    # her hips' height lying on her front
    PRONE_Y = -(PZ - 0.08)             # and how far ahead of where she stood they come down
    #: the closet's crack from where she lies (scenes.json p1 marks mother_watch -> Leah's eye)
    LOOK_AT = Vector((0.0, -2.80, 0.72))
    TAKEN_S = 1.5
    REACH_S = 3.6
    DRAG_S = 1.2
    #: hugging the dead set: the wrists in the chest's rest frame (carried by spine_03)
    HUG = Vector((0.105, -0.185, J['s3'] + 0.02))
    #: lying: the propping (left) forearm's wrist, the reaching (right) hand on the boards, lifted, and drawn back in
    PROP_L = Vector((0.23, -1.50, 0.035))
    REACH_R0 = Vector((-0.17, -1.66, 0.045))
    REACH_R1 = Vector((-0.10, -1.80, 0.27))
    REACH_R2 = Vector((-0.14, -1.70, 0.04))
    #: the ankles lying: the left where it fell, the right held off the boards by the thing's hand
    LIE_L = Vector((0.095, -0.02, 0.065))
    HELD_R = Vector((-0.095, -0.05, 0.24))
    EXT = (-9.0, -11.0, -10.0)         # the back's arch propped on the forearm (spine_01..03)
    TWIST = (14.0, 12.0, 14.0, 16.0, 22.0, 36.0)   # pelvis, spine_01..03, neck, head: looking back over her left shoulder

    def _twist(k, extra=0.0):
        return [
            ('head', (0, 0, 1), TWIST[5] * k + extra), ('neck_01', (0, 0, 1), TWIST[4] * k),
            ('spine_03', (0, 0, 1), TWIST[3] * k), ('spine_02', (0, 0, 1), TWIST[2] * k), ('spine_01', (0, 0, 1), TWIST[1] * k),
            ('pelvis', (0, 0, 1), TWIST[0] * k),
        ]

    def _hug(ao):
        """Both wrists on the set held to her chest (carried by the chest, so a twist takes them with it)."""
        for side, sx in (('l', 1.0), ('r', -1.0)):
            w = nk.carried(ao, 'spine_03', mirror(HUG, sx))
            nk.place_arm(ao, side, w, (sx * 0.8, 0.35, -0.6))
            nk.hand(ao, side, nk.carried_dir(ao, 'spine_03', (-sx * 0.55, -0.8, 0.25)))

    def look_back(t):
        """
        A_Mother_LookBack (4 s loop): where she stood watching the closet, twisted round at the
        waist to the hall behind her over her left shoulder, the dead set clutched to her
        chest in both arms, her weight back on her heels; a fast shallow breath high in the
        chest, a tremor in the head, eyes wide.
        """
        br = 0.5 - 0.5 * math.cos(2 * math.pi * t / 1.0)
        tr = math.sin(2 * math.pi * t * 5.0) * 0.5
        sw = math.sin(2 * math.pi * t / 4.0)
        rots = [
            ('spine_02', (1, 0, 0), 4.0 - 1.8 * br), ('spine_03', (1, 0, 0), 5.0 - 1.4 * br),
            ('clavicle_l', (0, 1, 0), -5.0 - 2.5 * br), ('clavicle_r', (0, 1, 0), 5.0 + 2.5 * br),
            ('neck_01', (1, 0, 0), 2.0), ('head', (1, 0, 0), -4.0),
        ] + _twist(1.0, 1.5 * sw + tr)
        return rots, {'pelvis': (0.0, 0.02, -0.02 - 0.003 * br)}, pk.lids(WIDE, t)

    def look_back_post(ao, t):
        _hug(ao)
        _stand_legs(ao)

    def _fall(t):
        """The fall's angle (deg from standing), 0 until the ankle goes, 90 on the boards at 1.0 s."""
        u = min(1.0, max(0.0, (t - 0.30) / 0.70))
        return 90.0 * (u ** 1.7)

    def taken(t):
        """
        A_Mother_Taken (1.5 s, one shot, from A_Mother_LookBack's pose): she tears herself round
        toward the closet and gets a lean into it; her right ankle is snatched from under her
        (0.3 s) and she goes down full length on the boards toward the closet, the set gone
        from her arms, her hands out too late (0.95 s), her chest hitting (1.0 s); then up
        onto her left forearm, the head coming up to the crack. Ends on A_Mother_Reach's
        first pose.
        """
        tw = 1.0 - nk.ramp(0.0, 0.30, t)
        th = _fall(t)
        s, c = math.sin(math.radians(th)), math.cos(math.radians(th))
        hit = nk.bump(0.92, 1.03, 1.06, 1.3, t)       # the chest slams and comes back up
        up = nk.ramp(1.08, 1.5, t)                    # onto the forearm
        arch = 6.0 * nk.ramp(0.3, 0.8, t) * (1.0 - nk.ramp(0.9, 1.02, t))
        air = nk.ramp(0.3, 0.9, t) * (1.0 - up)
        rots = [
            ('spine_01', (1, 0, 0), -arch + EXT[0] * up + 3.0 * hit), ('spine_02', (1, 0, 0), -arch + EXT[1] * up + 4.0 * hit),
            ('spine_03', (1, 0, 0), -arch + EXT[2] * up + 4.0 * hit),
            ('neck_01', (1, 0, 0), -10.0 * air + 8.0 * hit), ('head', (1, 0, 0), -14.0 * air + 10.0 * hit),
        ] + _twist(tw) + [('pelvis', (1, 0, 0), th)]
        crouch = 0.05 * nk.bump(0.05, 0.25, 0.3, 0.5, t)
        return rots, {'pelvis': (0.0, PRONE_Y * s + 0.02 * tw, (PZ - PRONE_Z) * (c - 1.0) - 0.02 * tw - crouch - 0.012 * hit)}, pk.lids(WIDE, t)

    def taken_post(ao, t):
        th = _fall(t)
        down = nk.ramp(0.55, 0.97, t)                 # the hands find the boards
        up = nk.ramp(1.08, 1.5, t)
        fling = nk.ramp(0.12, 0.5, t)
        for side, sx in (('l', 1.0), ('r', -1.0)):
            hug = nk.carried(ao, 'spine_03', mirror(HUG, sx))
            out = nk.carried(ao, 'spine_03', Vector((sx * 0.24, -0.46, SH.z - 0.02)))
            land = Vector((0.25, -1.38, 0.035)) if side == 'l' else Vector((-0.22, -1.52, 0.04))
            end = PROP_L if side == 'l' else REACH_R0
            w = hug.lerp(out, fling).lerp(land, down).lerp(end, up)
            nk.place_arm(ao, side, w, (sx * 0.9, 0.5, -0.4 - 0.6 * down))
            nk.hand(ao, side, Vector((sx * -0.1, -1.0, -0.2 * (1 - down))), (0, 0, -1) if down > 0.5 else None, max(fling, down))
        # the legs: the left stays where she stood and ends lying; the right is snatched back and up
        k = nk.ramp(0.0, 90.0, th)
        yank = nk.ramp(0.24, 0.46, t)
        la = mirror(ANK, 1.0).lerp(LIE_L, k)
        ra = mirror(ANK, -1.0).lerp(Vector((-0.10, 0.26, 0.36)), yank).lerp(HELD_R, nk.ramp(0.6, 1.0, t))
        nk.place_leg(ao, 'l', la, (0.1, -1, 0.3 - 1.2 * k))
        nk.place_leg(ao, 'r', ra, (-0.1, -1, 0.3 - 1.2 * k))
        lie = Vector((0.0, 1.0, -0.12))
        nk.foot(ao, 'l', mirror(FOOT_REST, 1.0).lerp(lie, k))
        nk.foot(ao, 'r', mirror(FOOT_REST, -1.0).lerp(lie, max(k, yank)))
        nk.look_at(ao, LOOK_AT, nk.ramp(1.12, 1.5, t))

    def _lying(t, heave=1.0, ext=1.0):
        br = 0.5 - 0.5 * math.cos(2 * math.pi * t / 0.9)
        rots = [
            ('spine_01', (1, 0, 0), EXT[0] * ext), ('spine_02', (1, 0, 0), EXT[1] * ext - 1.6 * br * heave),
            ('spine_03', (1, 0, 0), EXT[2] * ext - 1.2 * br * heave),
            ('clavicle_l', (0, 1, 0), -3.0 * br * heave), ('clavicle_r', (0, 1, 0), 3.0 * br * heave),
            ('pelvis', (1, 0, 0), 90.0),
        ]
        return rots, {'pelvis': (0.0, PRONE_Y, PRONE_Z - PZ + 0.004 * br * heave)}

    def _lying_legs(ao, kick=0.0):
        nk.place_leg(ao, 'l', LIE_L + Vector((0.0, -0.10 * kick, 0.10 * kick)), (0.1, -1, -0.9))
        nk.place_leg(ao, 'r', HELD_R, (-0.1, -1, -0.9))
        lie = Vector((0.0, 1.0, -0.12))
        nk.foot(ao, 'l', lie)
        nk.foot(ao, 'r', lie)

    def reach(t):
        """
        A_Mother_Reach (3.6 s, one shot, its last frame held): her last look. On her front, up on
        her left forearm, her face lifted to the crack in the closet door a body's length away.
        Her right hand comes off the boards toward it, the arm straight (0.3-1.1 s), and shakes
        there; then she takes it back (1.9-2.6 s): the hand comes down flat on the floor and
        stays. A small shake of the head, twice (2.5-3.3 s): stay. Her eyes never leave the
        crack and she does not blink.
        """
        rots, locs = _lying(t, heave=1.0 - 0.5 * nk.ramp(0.5, 2.5, t))
        return rots, locs, pk.lids(WIDE, t)

    def reach_post(ao, t):
        lift = nk.bump(0.3, 1.1, 1.9, 2.6, t)
        back = nk.ramp(1.9, 2.6, t)
        tr = math.sin(2 * math.pi * t * 7.0) * 0.012 * nk.bump(0.9, 1.3, 1.8, 2.2, t)
        w = REACH_R0.lerp(REACH_R1, lift).lerp(REACH_R2, back) + Vector((tr, 0, tr * 0.6))
        nk.place_arm(ao, 'l', PROP_L, (0.5, 0.6, -1.0))
        nk.hand(ao, 'l', (-0.25, -1.0, 0.0), (0, 0, -1))
        nk.place_arm(ao, 'r', w, (-0.4, 0.2, -1.0))
        nk.hand(ao, 'r', Vector((0.05, -1.0, 0.25 * lift)), (0, 0, -1))
        _lying_legs(ao)
        nk.look_at(ao, LOOK_AT)
        shake = math.sin(2 * math.pi * (t - 2.5) / 0.4) * 6.0 * nk.bump(2.5, 2.6, 3.2, 3.3, t)
        if abs(shake) > 1e-3:
            ck.pose_rotate(ao, 'head', tuple(nk.carried_dir(ao, 'head', (0, 0, 1))), shake)

    def dragged(t):
        """
        A_Mother_Dragged (1.2 s loop): hauled back over the boards by the ankle, on her front,
        her arms out ahead of her clawing at the floor in turn: each hand slaps down close,
        is dragged out to the arm's full stretch as she goes, lets go and snatches again.
        Her head stays up, her face to the closet; the free leg kicks.
        """
        rots, locs = _lying(t, heave=0.6, ext=0.75)
        rk = math.sin(2 * math.pi * t / DRAG_S)
        rots = [('spine_03', (0, 1, 0), 5.0 * rk), ('spine_02', (0, 1, 0), 3.0 * rk)] + rots
        return rots, locs, pk.lids(WIDE, t)

    def _claw(t, phase):
        """A clawing hand's (reach 0 near .. 1 at full stretch, lift) at time t."""
        u = ((t / DRAG_S) + phase) % 1.0
        if u < 0.72:
            return nk.ease(u / 0.72), 0.0
        v = (u - 0.72) / 0.28
        return 1.0 - nk.ease(v), math.sin(math.pi * v)

    def dragged_post(ao, t):
        for side, sx, ph in (('l', 1.0, 0.0), ('r', -1.0, 0.5)):
            r, up = _claw(t, ph)
            w = Vector((sx * 0.20, -1.42 - 0.36 * r, 0.035 + 0.09 * up))
            nk.place_arm(ao, side, w, (sx * 0.5, 0.4, -1.0))
            nk.hand(ao, side, (sx * -0.1, -1.0, 0.0), (0, 0, -1))
        kick = 0.5 + 0.5 * math.sin(2 * math.pi * t / DRAG_S + 1.0)
        _lying_legs(ao, kick)
        nk.look_at(ao, LOOK_AT + Vector((0, 0, -0.1)), 0.9)

    def night_takes(ex):
        return [
            lambda ao: nk.loop(ao, 'A_Mother_LookBack', 4.0, ex(look_back, 'frightened', 1.3), look_back_post),
            lambda ao: nk.one_shot(ao, 'A_Mother_Taken', TAKEN_S, ex(taken, 'frightened', 1.5), taken_post),
            lambda ao: nk.one_shot(ao, 'A_Mother_Reach', REACH_S, ex(reach, 'grief', 1.3), reach_post),
            lambda ao: nk.loop(ao, 'A_Mother_Dragged', DRAG_S, ex(dragged, 'frightened', 1.5), dragged_post),
        ]

    NIGHT_PREVIEWS = [('LookBack', (0.0,), (0, 0, 0.9), 3.2), ('Taken', (0.3, 0.6, 0.9, 1.1), (0, -0.7, 0.6), 3.6),
                      ('Reach', (0.0, 1.2, 3.6), (0, -0.9, 0.25), 2.8), ('Dragged', (0.0, 0.6), (0, -0.9, 0.25), 2.8)]
else:
    SEIZED_S = 1.6
    GRIP_S = 3.4
    #: the thing's forearm lies across his collar, over the top of the set: his hands go to it (chest frame, carried by spine_03)
    COLLAR = Vector((0.115, -0.17, SH.z + 0.075))
    #: the door frame's edge where his left hand catches it (his own frame, from where he stood on guard:
    #: scenes.json p1 marks father_guard -> father_grip; p1.ts puts his root so this point is the jamb)
    JAMB = Vector((0.24, -0.37, 1.20))
    #: how far the thing hauls his hips back while he holds on, and at the snap when the hand goes
    HAUL, SNAP = 0.26, 0.34

    def _seized_trunk(t, k=1.0):
        th = math.sin(2 * math.pi * t / 0.8)
        th2 = math.sin(2 * math.pi * t / 0.8 + 1.9)
        hv = 0.5 - 0.5 * math.cos(2 * math.pi * t / 0.8)
        rots = [
            ('spine_01', (1, 0, 0), -5.0 * k), ('spine_02', (1, 0, 0), (-7.0 - 2.0 * hv) * k), ('spine_03', (1, 0, 0), (-6.0 - 2.0 * hv) * k),
            ('clavicle_l', (0, 1, 0), -6.0 * k), ('clavicle_r', (0, 1, 0), 6.0 * k),
            ('neck_01', (1, 0, 0), -8.0 * k), ('head', (1, 0, 0), (-12.0 + 6.0 * th2) * k),
            ('head', (0, 0, 1), 22.0 * th2 * k), ('neck_01', (0, 0, 1), 8.0 * th2 * k),
            ('spine_03', (0, 0, 1), 10.0 * th * k), ('spine_02', (0, 0, 1), 6.0 * th * k),
            ('pelvis', (0, 0, 1), -5.0 * th * k), ('pelvis', (1, 0, 0), -6.0 * k),
        ]
        return rots, {'pelvis': (0.012 * th * k, 0.06 * k, (0.05 + 0.012 * hv) * k)}

    def seized(t):
        """
        A_Father_Seized (1.6 s loop): taken from behind and lifted off his heels: a long forearm
        locked across his collar over the set, another round his waist. Arched back against it,
        both hands up clawing at the arm on his throat, his head thrown back and thrashing side
        to side, his legs kicking and scrabbling for the floor in turn. The scene drags his root.
        """
        rots, locs = _seized_trunk(t)
        return rots, locs, pk.lids(WIDE, t)

    def _seized_limbs(ao, t, k=1.0, hands=(1.0, 1.0)):
        for (side, sx, ph), hk in zip((('l', 1.0, 0.0), ('r', -1.0, 0.5)), hands):
            if hk > 0:
                j = math.sin(2 * math.pi * (t / 0.4 + ph))
                w = nk.carried(ao, 'spine_03', mirror(COLLAR, sx) + Vector((0.012 * j * sx, 0.0, 0.016 * j)))
                nk.place_arm(ao, side, w, (sx * 0.9, -0.1, -0.7))
                nk.hand(ao, side, nk.carried_dir(ao, 'spine_03', (-sx * 0.8, 0.1, 0.55)), None, hk)
            a = 0.5 + 0.5 * math.sin(2 * math.pi * (t / 0.8 + ph))
            ank = mirror(ANK, sx) + Vector((0.0, (0.05 - 0.24 * a) * k, (0.035 + 0.11 * a) * k))
            nk.place_leg(ao, side, ank, (sx * 0.15, -1, 0.2))
            nk.foot(ao, side, mirror(FOOT_REST, sx).lerp(Vector((0, -0.45, -1.0)), 0.8 * k))

    def seized_post(ao, t):
        _seized_limbs(ao, t)

    def _haul(t):
        """His hips' way back along the hall while he holds the frame: three yanks, then the snap as the hand goes."""
        y = HAUL * (0.45 * nk.ramp(0.3, 0.9, t) + 0.25 * nk.ramp(1.25, 1.5, t) + 0.3 * nk.ramp(1.95, 2.2, t))
        y -= 0.05 * (nk.bump(0.9, 1.0, 1.05, 1.3, t) + nk.bump(1.5, 1.6, 1.65, 1.95, t))   # he pulls himself back toward it between
        return y + (SNAP - HAUL) * nk.ramp(2.72, 3.0, t)

    def grip_frame(t):
        """
        A_Father_GripFrame (3.4 s, one shot, into A_Father_Seized): held round the chest and
        hauled back, he throws his left hand out and catches the frame of Leah's door (0.3 s).
        The thing pulls: three yanks (0.9, 1.5, 2.2 s) stretch him out between the frame and
        its arms, his hips going back down the hall, his chest pitched toward the door, his
        right hand out toward his wife and then tearing at the arm on his throat; he looks at
        his hand as it goes (2.4 s). The fingers slide off the wood (2.6-2.9 s) and he is
        snatched back upright into the thing's hold. Ends on A_Father_Seized's first pose,
        SNAP m further back (p1.ts moves his root that far as it cross-fades).
        """
        on = nk.ramp(0.0, 0.3, t) * (1.0 - nk.ramp(2.72, 3.1, t))      # holding on
        k = 1.0 - on
        rots, locs = _seized_trunk(t, k)
        pitch = 15.0 * on + 5.0 * nk.ramp(1.95, 2.2, t) * on
        yank = nk.bump(0.84, 0.92, 0.95, 1.2, t) + nk.bump(1.44, 1.52, 1.55, 1.8, t) + nk.bump(2.14, 2.22, 2.25, 2.5, t)
        rots = rots + [
            ('spine_02', (1, 0, 0), 7.0 * on - 3.0 * yank * on), ('spine_03', (1, 0, 0), 6.0 * on - 3.0 * yank * on),
            ('spine_03', (0, 0, 1), 14.0 * on), ('spine_02', (0, 0, 1), 8.0 * on),      # the left shoulder leads to the frame
            ('pelvis', (1, 0, 0), pitch),
        ]
        p = locs['pelvis']
        locs = {'pelvis': (p[0], p[1] + _haul(t) - 0.06 * on * 0.0, p[2] - 0.075 * on)}
        return rots, locs, pk.lids(WIDE, t)

    def grip_frame_post(ao, t):
        on = nk.ramp(0.0, 0.3, t) * (1.0 - nk.ramp(2.72, 3.1, t))
        catch = nk.ramp(0.05, 0.3, t)
        slip = nk.ramp(2.55, 2.85, t)
        # the right hand: at the arm on his throat, out toward her (0.5-1.9 s), back to the arm
        out = nk.bump(0.45, 0.9, 1.7, 2.1, t)
        _seized_limbs(ao, t, k=0.35 + 0.65 * (1.0 - on), hands=(0.0, 1.0))
        if out > 0:
            w = nk.carried(ao, 'spine_03', mirror(COLLAR, -1.0)).lerp(Vector((-0.20, -0.72, 1.22)), out)
            nk.place_arm(ao, 'r', w, (-0.9, -0.1, -0.7))
            nk.hand(ao, 'r', Vector((0.15, -1.0, 0.05)), (0, 0, -1), out)
        # the left: from his throat to the frame, held there while he is stretched, then sliding off its edge
        col = nk.carried(ao, 'spine_03', mirror(COLLAR, 1.0))
        gone = nk.ramp(2.85, 3.2, t)
        w = col.lerp(JAMB, catch).lerp(JAMB + Vector((-0.03, 0.10, 0.03)), slip).lerp(col, gone)
        nk.place_arm(ao, 'l', w, (0.5, 0.2, -1.0))
        nk.hand(ao, 'l', Vector((0.35, -1.0, 0.1)).lerp(nk.carried_dir(ao, 'spine_03', (-0.8, 0.1, 0.55)), gone), (1, 0, 0) if gone < 0.5 else None, max(catch, 0.2))
        # his eyes: on her and the closet, then on his own hand as it goes
        look = Vector((-0.25, -1.6, 1.25)).lerp(JAMB, nk.ramp(2.25, 2.5, t))
        nk.look_at(ao, look, on * 0.85)

    def night_takes(ex):
        return [
            lambda ao: nk.loop(ao, 'A_Father_Seized', SEIZED_S, ex(seized, 'frightened', 1.5), seized_post),
            lambda ao: nk.one_shot(ao, 'A_Father_GripFrame', GRIP_S, ex(grip_frame, 'frightened', 1.5), grip_frame_post),
        ]

    NIGHT_PREVIEWS = [('Seized', (0.0, 0.4), (0, 0, 1.0), 3.4), ('GripFrame', (0.4, 1.6, 2.4, 3.0, 3.4), (0, 0, 1.0), 3.6)]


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
        takes = [pk.Take('Brace', 4.0, ex(brace, 'frightened'), plant=False), pk.Take('Strap', 4.0, ex(strap, 'frightened', 0.8), plant=False),
                 lambda ao: nk.one_shot(ao, 'A_Father_Order', ORDER_S, ex(order, 'frightened', 1.2), order_post)]
    else:
        takes = [pk.Take('HoldTV', 4.0, ex(hold_tv, 'frightened'), plant=False), pk.Take('Kneel', 6.0, ex(kneel, 'grief'), step=2, plant=False),
                 pk.Take('KneelOffer', 6.0, ex(kneel_offer, 'grief'), step=2, plant=False),
                 pk.Take('Dread', 6.0, ex(dread, 'frightened'), plant=False),
                 pk.Take('Fret', FRET_S, ex(fret, 'grief', 0.9), plant=True)]
    takes += night_takes(ex)
    ao, _, actions = pk.finish(NAME, f'SK_{NAME}.glb', meshes, HEAD, J, A_POSE, ex(idle, 'frightened', 0.8), 6.0, height=H, takes=takes)
    # the .blend before the previews: it never carries the preview studio, so a no-previews rebuild writes the same file
    pk.save_blend(NAME, img)
    pk.previews(NAME, H, FLAGS, HEAD, ao, actions)
    if 'no-previews' not in FLAGS or 'night-previews' in FLAGS:
        by = {x.name: x for x in actions}
        acting = [('Order', (0.0, 0.2, 0.8, 1.4, 2.6), (0, 0, 1.2), 3.2)] if FATHER else [('Fret', (0.0, 1.5, 4.0), (0, 0, 1.1), 3.0)]
        for take, times, center, dist in NIGHT_PREVIEWS + acting:
            nk.preview(ao, by[f'A_{NAME}_{take}'], times, os.path.join(KV.get('previews', os.path.join(ROOT, 'art/previews')), f'SK_{NAME}_{take}'), center, dist)


main()
