"""
SK_Dana: Peter's partner (asset id model.dana).

    <blender python> art/build_dana.py -- [no-previews]

Mid thirties, 1.65 m, tired and steady; trusts the system. Home clothes: a long
oatmeal knit cardigan left open (its sleeves pushed up to the forearms for kitchen
work, the button bands darker with handling) over a faded plum T-shirt, soft grey-blue
trousers, felt house shoes. Dark brown skin, near-black hair pulled up into a loose bun
held with a claw clip, two strands escaped at the temples. A steady, level look; tired
under the eyes.

Meshes: SK_Dana (M_Dana) and `apron` (M_Dana_Apron, same atlas): a ticking-stripe bib
apron, its neck strap and waist ties, a tea towel tucked at her right hip. Hide
`apron` (or its Unreal material slot) when she is out of the kitchen.

Writes: art/source/SK_Dana.blend, art/textures/T_Dana_D.png, art/export/unreal/SK_Dana.fbx,
public/assets/models/SK_Dana.glb, art/previews/SK_Dana_{front,threequarter,side,back,head_*}.png

Takes: A_Dana_Idle, A_Dana_Stir (1.4: stirring the pan, the left hand on the worktop), A_Dana_Talk (a talking beat, the
left hand: the right holds the spoon), A_Dana_StirTalk (the stir with the left hand lifting off the worktop on a line),
A_Dana_SitCouch (2.1: sat on the sofa, leaning in over clasped hands; hide `apron`).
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
from peoplekit import (R_TOP, R_SLEEVE, R_COLLAR, R_A, R_B, R_STRAP, R_METAL, R_LANYARD, R_HAIR,  # noqa: E402
                       R_HAIR_LOCK, R_SKIN, R_PANTS, R_BOOT, R_SOLE, R_CAP, R_SMALL, R2, hexa)

NAME = 'Dana'
FLAGS, KV = ck.parse_args(sys.argv)
smooth, sided, wsum = ck.smooth, ck.sided, ck.wsum

HEAD = pk.Head(
    chin=1.452, crown=1.637, cy=-0.010, sx=1.01,
    rx=[(-0.7, 1.18), (-0.25, 1.12), (0.0, 1.02), (0.2, 1.04), (0.45, 1.01), (1.0, 1.0)],
    rf=[(-0.7, 1.12), (-0.25, 1.06), (0.0, 0.98), (0.3, 1.01), (1.0, 1.0)],
    sq=[(0.0, 0.1), (0.14, 0.05), (0.3, 0.0)],
    feat={'brow': 0.8, 'cheekbones': 1.15, 'hollows': 0.6, 'chin': 0.85, 'jawangle': 0.9, 'upperlip': 1.25, 'lowerlip': 1.35, 'nostrils': 1.25},
    nose=0.95, nose_w=1.2, ear=0.95, lid_open=0.2,
)
J = dict(
    pelvis=0.88, s1=0.97, s2=1.075, s3=1.20, neck=1.355, head=1.452,
    clav=(0.02, -0.01, 1.335), shoulder=(0.163, 0.0, 1.328), elbow=(0.203, 0.006, 1.062),
    wrist=(0.215, -0.040, 0.858), hand_tip=(0.218, -0.057, 0.69),
    hip=(0.090, 0.0, 0.85), knee=(0.091, -0.004, 0.462), ankle=(0.094, 0.012, 0.082),
    ball=(0.098, -0.088, 0.022), toe=(0.10, -0.148, 0.022),
)
A_POSE = 30.0
# Phase 8 (late-PS2 look, rendered sharp): the lead cast keeps its authored hands, feet and limbs (no
# decimation to the old 3,000 budget) and ships its atlas at the painted 512 px
CAST_BUDGET = 4600
SHIP = 512


def ship_faces(paths):
    """The expression atlases at the neutral atlas's 512 px: save_expressions ships 256; its 512 source (hires/) goes out instead."""
    import shutil
    for dst in paths:
        base = os.path.basename(dst)
        src = os.path.join(pk.ROOT, 'art/textures/hires', base)
        shutil.copyfile(src, os.path.join(pk.ROOT, 'art/textures', base))
        shutil.copyfile(src, dst)
    return paths

SKIN = '#6e4e3c'


def hairline(a):
    zl = pk._interp(abs(a), [0, 12, 26, 42, 62, 88, 118, 150, 180], [1.643, 1.644, 1.639, 1.629, 1.604, 1.588, 1.548, 1.512, 1.500])
    return HEAD.Z(zl)


HAIR_TOP = HEAD.crown + 0.002


def hair_off(a, s):
    off = pk._interp(s, [0.0, 0.12, 0.3, 0.55, 0.8, 1.0], [0.0008, 0.004, 0.0065, 0.0075, 0.0075, 0.007])
    if abs(a) > 110:
        off *= 1.0 - 0.35 * (1.0 - smooth(0.3, 0.6, s))  # pulled up the back to the bun
    if 70 < abs(a) < 130:
        off *= 1.0 - 0.3 * (1.0 - smooth(0.2, 0.5, s))   # swept back over the ears
    if a == -12 and 0.1 < s < 0.6:
        off -= 0.0018
    if abs(a) >= 42 and s >= 0.12 and a in pk.COLS:
        off += 0.0013 if (pk.COLS.index(a) % 2) else -0.0006
    return off


SHIRT = [
    (1.370, 0.066, 0.056, 0.058, 2.0),
    (1.356, 0.115, 0.070, 0.075, 2.0),
    (1.334, 0.150, 0.085, 0.088, 2.0),
    (1.302, 0.163, 0.095, 0.092, 2.1),
    (1.250, 0.158, 0.104, 0.090, 2.2),
    (1.170, 0.145, 0.094, 0.085, 2.2),
    (1.085, 0.138, 0.086, 0.083, 2.2),
    (0.990, 0.150, 0.090, 0.092, 2.2),
    (0.960, 0.153, 0.091, 0.094, 2.2),
]
CARDI = [
    (1.364, 0.084, 0.070, 0.074, 2.0),
    (1.346, 0.138, 0.083, 0.088, 2.0),
    (1.320, 0.168, 0.098, 0.097, 2.1),
    (1.288, 0.176, 0.108, 0.099, 2.2),
    (1.228, 0.170, 0.114, 0.098, 2.2),
    (1.150, 0.160, 0.107, 0.095, 2.2),
    (1.060, 0.160, 0.102, 0.097, 2.2),
    (0.960, 0.174, 0.108, 0.111, 2.2),
    (0.860, 0.183, 0.113, 0.119, 2.2),
    (0.775, 0.188, 0.115, 0.122, 2.2),
]
OPEN = list(range(9, 16)) + list(range(0, 8))  # everything but the front centre


def cardi_mod(z):
    def m(j, t, x, y):
        k = smooth(1.12, 1.36, z)
        if j in (7, 9):
            x *= 1.0 + 1.6 * k            # the V of the open front, wide at the neck
            y *= 1.0 - 0.15 * k
        if j in (6, 10):
            x *= 1.0 + 0.35 * k
        if z < 1.0 and j in (7, 9):
            x *= 1.0 + 0.6 * (1.0 - z / 1.0) * 4  # hanging open below the waist
        return x, y
    return m


def build_body(b):
    pk.torso(b, SHIRT, R_A, J, v_range=(1.0, 0.1))
    pk.torso(b, [(1.0, 0.150, 0.090, 0.092, 2.2), (0.92, 0.170, 0.098, 0.106, 2.2), (0.84, 0.172, 0.098, 0.110, 2.1), (0.79, 0.132, 0.080, 0.092, 2.0)],
             pk.sub(R_PANTS, 0, 0.75, 1, 1), J, cap_end=True, cap_point=Vector((0, 0, 0.772)))
    # the open cardigan: one-sided knit, a band along each front edge
    pk.panel(b, CARDI, OPEN, R_TOP, J, mod=cardi_mod)
    tw = pk.torso_w(J)
    for j in (7, 9):
        path = []
        nrm = []
        for z, rx, rf, rb, sq in CARDI:
            x, y = prof(16, rx, rf, rb, sq, cardi_mod(z))[j]
            path.append((x, -y, z))
            nrm.append((x * 0.3, -1, 0))
        # the band, 26 mm, lying on the cardigan's edge; it laps round the back of the neck
        b.ribbon(path, nrm, 0.026, 0.006, lambda p: tw(p.z)(p), R_B, smooth=True)
    nb = []
    for ang in range(-60, 61, 20):
        t = math.radians(ang)
        nb.append((math.sin(t) * 0.086, math.cos(t) * 0.078, 1.37 + 0.006 * math.cos(t)))
    b.ribbon(nb, [(math.sin(math.radians(a)) * 0.3, 0.5, 1) for a in range(-60, 61, 20)], 0.024, 0.008, lambda p: {'spine_03': 0.7, 'neck_01': 0.3}, R_B, smooth=True)

    pk.build_head(b, HEAD)
    pk.hair_shell(b, HEAD, hairline, HAIR_TOP, hair_off)
    # the bun: up at the back of the crown, a little off-centre, lumpy; a claw clip in it
    hw = lambda p: {'head': 1.0}
    c0 = HEAD.shell_pt(165, HEAD.Z(1.655), 0.004)
    d = Vector((0.08, 0.75, 0.45)).normalized()
    a, bb = frame_for(d, UP)
    bun = []
    for k, (t, r) in enumerate(((-0.006, 0.020), (0.008, 0.034), (0.024, 0.040), (0.040, 0.036), (0.054, 0.022), (0.060, 0.008))):
        pts = [(x * (1 + 0.08 * math.sin(j * 2.1 + k)), y * (1 + 0.08 * math.cos(j * 1.7 + k))) for j, (x, y) in enumerate(prof(8, r, r * 0.9, r * 0.9, 2.0))]
        bun.append(Ring(c0 + d * t, pts, hw, a, bb))
    b.loft(bun, R_HAIR, cap_end=True, v_range=(0.0, 1.0))
    clip_c = c0 + d * 0.03 + UP * 0.03
    b.box(clip_c, (0.04, 0.012, 0.014), hw, R_SMALL, rot=Matrix.Rotation(math.radians(8), 3, 'Y'))
    for sx in (-1, 1):
        b.box(clip_c + Vector((0.016 * sx, -0.012, -0.006)), (0.008, 0.02, 0.016), hw, R_SMALL)
    # two strands escaped at the temples, down past the cheekbones
    for pts in ([(-34, HEAD.Z(1.637), 0.003), (-44, HEAD.Z(1.612), 0.004), (-50, HEAD.Z(1.583), 0.004), (-52, HEAD.Z(1.552), 0.004), (-52, HEAD.Z(1.528), 0.003)],
                [(38, HEAD.Z(1.633), 0.003), (48, HEAD.Z(1.606), 0.004), (54, HEAD.Z(1.578), 0.004), (56, HEAD.Z(1.556), 0.003)]):
        pk.strand(b, HEAD, pts, 0.010, 0.0014)

    m0 = b.mark()
    # sleeves pushed up to mid-forearm, scrunched; bare forearm, hand
    pk.arm(b, J, dict(cap=(0.046, 0.050, 0.050), sh=(0.056, 0.059, 0.059), up=(0.052, 0.054, 0.055), up2=(0.049, 0.051, 0.051),
                      el=(0.050, 0.052, 0.051), fa=(0.050, 0.052, 0.050), wr=(0.051, 0.053, 0.051)), R_SLEEVE, cuff_in=0.7, end=0.42)
    pk.forearm(b, J, 0.36, [(0.035, 0.034), (0.031, 0.030), (0.027, 0.025), (0.024, 0.022)])
    pk.hand(b, J, s=0.98, fat=1.0)
    pk.leg(b, J, [(0.80, 0.078, 0.076, 0.082), (0.70, 0.070, 0.069, 0.075), (0.58, 0.062, 0.061, 0.066), (0.48, 0.056, 0.057, 0.058),
                  (0.42, 0.055, 0.053, 0.064), (0.33, 0.053, 0.051, 0.063), (0.23, 0.049, 0.048, 0.053), (0.15, 0.047, 0.048, 0.048),
                  (0.118, 0.052, 0.054, 0.052)], R_PANTS, hem=(0.045, 0.046, 0.045))
    pk.boot(b, J, s=0.96, w=1.05, shaft_h=0.4, sole=0.012, heel=0.016, toe=1.02)
    b.mirror_from(*m0)


APRON_COLS = list(range(3, 14))  # her left side round the front to her right side


def build_apron(b):
    tw = pk.torso_w(J)
    bib = [(z, rx + 0.012, rf + 0.012, rb + 0.012, sq) for z, rx, rf, rb, sq in SHIRT[2:7]]

    def bib_mod(z):
        def m(j, t, x, y):
            k = 1.0 - 0.45 * smooth(1.10, 1.30, z)  # the bib narrows to the top
            return x * k, y
        return m
    pk.panel(b, bib, list(range(5, 12)), pk.sub(R_COLLAR, 0.0, 0.55, 0.5, 1.0), J, mod=bib_mod)
    skirt = [(1.09, 0.150, 0.098, 0.096, 2.2), (0.99, 0.166, 0.104, 0.104, 2.2), (0.88, 0.186, 0.116, 0.118, 2.2),
             (0.74, 0.198, 0.124, 0.126, 2.2), (0.60, 0.205, 0.130, 0.130, 2.2)]

    def skirt_w(z):
        def f(p):
            k = smooth(0.95, 0.70, z)
            return wsum({'pelvis': 1 - k * 0.6, 'spine_01': 0.0}, sided('thigh', k * 0.6, p, 0.12))
        return f
    pk.panel(b, skirt, APRON_COLS, pk.sub(R_COLLAR, 0.0, 0.0, 1.0, 0.55), J, weights=skirt_w)
    # neck strap round the back of the neck, waist ties round the back to a bow
    for sx in (1, -1):
        path = [(0.058 * sx, -0.090, 1.302), (0.068 * sx, -0.070, 1.352), (0.072 * sx, -0.020, 1.384), (0.050 * sx, 0.050, 1.388), (0.0, 0.074, 1.384)]
        b.ribbon(path, [(0.3 * sx, -1, 0.6), (0.6 * sx, -0.6, 1), (1 * sx, 0, 1), (0.5 * sx, 1, 1), (0, 1, 0.6)], 0.016, 0.002,
                 lambda p: {'spine_03': 0.8, 'neck_01': 0.2}, R_STRAP)
    ring = []
    for ang in range(-100, 101, 20):
        t = math.radians(ang)
        ring.append((math.sin(t) * 0.152, math.cos(t) * 0.098 + 0.002, 1.075))
    b.ribbon(ring, [(math.sin(math.radians(a)), math.cos(math.radians(a)), 0) for a in range(-100, 101, 20)], 0.02, 0.003,
             lambda p: {'spine_01': 1.0}, R_STRAP)
    bw = lambda p: {'spine_01': 0.6, 'pelvis': 0.4}
    bc = Vector((0, 0.104, 1.075))
    for sx in (1, -1):
        b.ribbon([tuple(bc), tuple(bc + Vector((0.028 * sx, 0.006, 0.012))), tuple(bc + Vector((0.040 * sx, 0.004, -0.002)))],
                 [(0, 1, 0)] * 3, 0.02, 0.003, bw, R_STRAP)
        b.ribbon([tuple(bc + Vector((0.004 * sx, 0.004, -0.004))), tuple(bc + Vector((0.016 * sx, 0.008, -0.06))), tuple(bc + Vector((0.020 * sx, 0.004, -0.12)))],
                 [(0, 1, 0)] * 3, 0.018, 0.003, bw, R_STRAP)
    # tea towel tucked into the ties at her right hip, hanging to mid thigh
    hp = Vector((-0.150, -0.052, 1.08))
    tow = [tuple(hp), tuple(hp + Vector((-0.012, -0.004, -0.09))), tuple(hp + Vector((-0.016, -0.002, -0.19))), tuple(hp + Vector((-0.015, 0.0, -0.26)))]
    b.ribbon(tow, [(-1, -0.35, 0)] * 4, 0.10, 0.004, lambda p: wsum({'pelvis': 0.6}, {'thigh_r': 0.4}) if p.z < 1.0 else {'pelvis': 0.5, 'spine_01': 0.5}, R_LANYARD, smooth=True)


def paint(path):
    P = ck.Painter(256, seed=51)
    # cardigan: oatmeal wool, cable-free rib knit, bobbled, pockets, a tea stain, the hem stretched
    knit = '#7c705f'
    P.fill(R_TOP, knit)
    for x in range(128):
        if x % 3 == 0:
            P.vline(R_TOP, x, 0.86)
        elif x % 3 == 1:
            P.vline(R_TOP, x, 1.08)
    P.noise(R_TOP, 6, 0.08)
    P.speckle(R_TOP, 0.35, 0.16)
    P.vstreaks(R_TOP, 0.1, width=2, density=0.4)
    for y in range(0, 7):
        P.hline(R_TOP, y, 0.84 if y % 2 else 1.04)  # ribbed hem
    for cx in (22, 106):  # patch pockets at the hips (v ~ 0.2)
        P.rect_mul(R_TOP, cx - 10, 14, cx + 10, 30, 0.9)
        P.rect_mul(R_TOP, cx - 10, 29, cx + 10, 31, 0.7)
    P.blob(R_TOP, 30, 52, 3, 4, 0.8, soft=0.8)  # a tea splash
    P.blob(R_TOP, 64, 110, 30, 8, 0.9, soft=0.9)  # the back of the neck dulled with wear
    for y in range(0, 10):
        P.hline(R_TOP, y, 0.82 + 0.018 * y)
    P.fill(R_SLEEVE, knit)
    for x in range(64):
        if x % 3 == 0:
            P.vline(R_SLEEVE, x, 0.86)
    P.noise(R_SLEEVE, 5, 0.08)
    P.speckle(R_SLEEVE, 0.35, 0.16)
    for y in range(0, 22, 4):  # the scrunched, pushed-up end: folds
        P.hline(R_SLEEVE, y, 0.72, 2)
    P.blob(R_SLEEVE, 32, 44, 10, 5, 1.1, soft=0.9)
    P.fill(R_B, '#6a5e50')
    P.noise(R_B, 2, 0.12)
    for x in range(4, 48, 9):
        P.rect_set(R_B, x, 2, x + 2, 4, '#3a2e24')  # buttons
    # T-shirt: faded plum jersey, washed thin at the neck
    P.fill(R_A, '#4a3540')
    P.noise(R_A, 5, 0.1)
    P.speckle(R_A, 0.2, 0.1)
    P.rect_mul(R_A, 0, 58, 64, 64, 1.15)
    P.vstreaks(R_A, 0.08, width=2, density=0.4)
    # skin (hands, forearms)
    P.fill(R_SKIN, SKIN)
    P.noise(R_SKIN, 4, 0.06)
    P.hline(R_SKIN, 14, 0.85)
    P.hline(R_SKIN, 4, 1.1)
    # trousers: soft grey-blue, bagged at the knees
    P.fill(R_PANTS, '#363a44')
    P.noise(R_PANTS, 6, 0.1)
    P.speckle(R_PANTS, 0.2, 0.12)
    P.vstreaks(R_PANTS, 0.12, width=2, density=0.5)
    P.blob(R_PANTS, 8, 34, 6, 6, 1.15, soft=0.9)
    P.blob(R_PANTS, 24, 34, 6, 6, 1.12, soft=0.9)
    for y in range(0, 8):
        P.hline(R_PANTS, y, 0.8 + 0.025 * y)
    # felt house shoes, a rubber sole
    P.fill(R_BOOT, '#4a4442')
    P.noise(R_BOOT, 3, 0.14)
    P.speckle(R_BOOT, 0.3, 0.15)
    P.rect_mul(R_BOOT, 0, 16, 32, 24, 0.85)
    P.fill(pk.R_SHAFT, '#433d3b')
    P.rect_mul(pk.R_SHAFT, 0, 5, 32, 8, 1.2)
    P.fill(R_SOLE, '#1e1c1a')
    P.fill(R_CAP, '#141210')
    # the bun: near-black hair wound round on itself
    P.fill(R_HAIR, '#1f1a18')
    for y in range(32):
        P.hline(R_HAIR, y, 0.78 + 0.4 * ((y * 5) % 7) / 6)
    P.noise(R_HAIR, 3, 0.15)
    P.fill(R_SMALL, '#3a2820')  # tortoiseshell claw clip
    P.speckle(R_SMALL, 0.4, 0.4)
    # apron: blue-grey ticking stripe, a gravy stain, worn soft
    P.fill(R_COLLAR, '#8c9094')
    for x in range(64):
        if x % 4 == 0:
            P.vline(R_COLLAR, x, 0.62)
    P.noise(R_COLLAR, 5, 0.08)
    P.blob(R_COLLAR, 30, 10, 4, 3, 0.75, soft=0.8)
    P.blob(R_COLLAR, 40, 6, 2, 2, 0.8, soft=0.8)
    for y in range(0, 3):
        P.hline(R_COLLAR, y, 0.85)
    P.fill(R_STRAP, '#7a7e82')
    P.noise(R_STRAP, 3, 0.1)
    # tea towel: faded red check
    P.fill(R_LANYARD, '#b0a690')
    for k in range(0, 32, 6):
        P.rect_set(R_LANYARD, k, 0, k + 2, 16, '#8a4a3e')
    for k in range(0, 16, 6):
        P.rect_mul(R_LANYARD, 0, k, 32, k + 2, 0.8)
    P.noise(R_LANYARD, 3, 0.1)
    P.posterize(64)

    Q = pk.to_512(P)
    pk.paint_face(Q, HEAD, dict(
        planes=0.6, bands=0.3, catch='#ece6dc', catch_k=0.9, catch_size=1.5, hairline_fuzz=0.004, warm_shadow=0.6, mottle=0.5,
        skin=SKIN, side_dark=0.40, under_eye=('#3e2a2a', 0.32), nose=('#6a3e32', 0.10), cheek=('#7a4436', 0.10),
        lip_up='#5a362e', lip_lo='#6a4036', lip_line='#2a1814', lip_k=0.7, iris='#2e2016', iris_ring='#1a120c', white='#a49484',
        brow='#1a1412', brow_w=1.1, brow_lift=0.4, rim=('#5e3a32', 0.3), hair='#1c1716', smile_lines=0.07, lash='#140e0c',
    ), hairline=hairline)
    pk.paint_hair_shell(Q, '#221c1a', sheen=0.3, part=-12, skin=SKIN, tone='#1e1918', clumps=8, edge=0.08)
    pk.paint_strands(Q, R_HAIR_LOCK, '#2a2220', period=7)
    pk.paint_ears_lids(Q, ear='#5a3c2e', lid='#5a3e30', lash='#140e0c')
    Q.posterize(64)
    img = Q.save(path, f'T_{NAME}_D', ship=SHIP)
    ship_faces(pk.save_expressions(Q, NAME, path))   # T_<Name>_{Sad,Smile,Fear}_D (faceExpressions.ts)
    return img


def sit_couch(ao):
    """A_Dana_SitCouch: actingtakes.sit_step at the sofa's height (2.1: Peter's sofa, its far cushion; the
    hips 4 cm over it, the boards 0.49 m below), leaning in over her clasped hands (renamed: the step's
    keyer is the same acting, as build_leah_home.py's SitCouch)."""
    act = at.sit_step(ao, NAME, a_pose=A_POSE, arm_in=2.5, seat=0.04, drop=0.49, shin=5.0, splay=8.0, lean=18.0,
                      hands='clasp', lid_open=HEAD.lid_open, blinks=(1.9, 6.3), head_up=2.0)
    act.name = f'A_{NAME}_SitCouch'
    return act


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = 'METRIC'
    sc.unit_settings.scale_length = 1.0
    b = ck.Builder()
    build_body(b)
    body = b.to_object(f'SK_{NAME}', sharp_angle=60)
    ba = ck.Builder()
    build_apron(ba)
    apron = ba.to_object('apron', sharp_angle=60)
    img = paint(os.path.join(pk.ROOT, f'art/textures/T_{NAME}_D.png'))
    meshes = [(body, ck.make_material(f'M_{NAME}', img)), (apron, ck.make_material(f'M_{NAME}_Apron', img))]
    pose = pk.idle(10.0, A_POSE, arm_in=2.5, breath=5.0, sway=0.6, head_bow=1.5, nod=0.8, neck=3.5, head_turn=1.0, elbow=7.0,
                   clav_drop=3.0, blinks=(1.2, 4.4, 8.1), lid_open=HEAD.lid_open, pelvis_shift=0.012)
    ao, _, actions = pk.finish(NAME, 'SK_Dana.glb', meshes, HEAD, J, A_POSE, pose, 10.0, height=1.65, budget=CAST_BUDGET,
                               takes=[lambda a: at.stir(a, NAME, a_pose=A_POSE, arm_in=2.5),        # the acting takes
                                      lambda a: at.gesture(a, NAME, pose, seconds=2.6, side='l', size=0.8),
                                      # 1.4: she talks without leaving the pan: the free left hand over the stir (one loop, 4 s)
                                      lambda a: at.gesture(a, NAME, at.stir_pose(A_POSE, 2.5), seconds=4.0, side='l', size=0.85, take='StirTalk', lean=2.0),
                                      sit_couch])                                  # 2.1: on the sofa
    # the .blend before the previews: it never carries the preview studio, so a no-previews rebuild writes the same file
    pk.save_blend(NAME, img)
    pk.previews(NAME, 1.65, FLAGS, HEAD, ao, actions)


main()
