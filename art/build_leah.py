"""
SK_Leah: the player character's body for third-person cutscene shots (asset id model.leah).

    <blender python> art/build_leah.py -- [no-previews]

A grieving young woman, 1.68 m: a dark wool coat to the knee, a thick rust scarf wound
twice round her neck with one end hanging down the front and one down the back, dark
jeans, worn ankle boots, hair tied back in a low ponytail, bare hands, a pale tired face.
No suit. Seen from behind and three-quarter at 1-4 m, so the back of the head, the
ponytail, the scarf and the coat's shoulders carry the read.

Writes (paths from the repository root):
  art/source/SK_Leah.blend
  art/textures/T_Leah_D.png
  art/export/unreal/SK_Leah.fbx
  public/assets/models/leah.glb
  art/previews/SK_Leah_{front,threequarter,side,back}.png
"""

import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib'))

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
import charkit as ck  # noqa: E402
from charkit import Ring, prof, frame_for, FRONT, UP  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAME = 'Leah'
FLAGS, KV = ck.parse_args(sys.argv)
smooth, sided, wsum = ck.smooth, ck.sided, ck.wsum

# atlas regions, pixels (x0, y0, x1, y1), y up
R_COAT = (0, 0, 128, 128)
R_SLEEVE = (128, 0, 192, 96)
R_SCARF = (192, 0, 256, 64)
R_SCARF_TAIL = (192, 64, 256, 128)
R_COLLAR = (128, 96, 192, 128)
R_HAIR = (64, 128, 80, 160)
R_SKIN = (80, 128, 96, 160)
R_JEANS = (96, 128, 128, 192)
R_BOOT = (64, 160, 96, 192)
R_CAP = (0, 192, 32, 224)
R_HEAD = (128, 128, 256, 256)

BONES = ck.mirror_bones([
    ('root', None, (0, 0, 0), (0, -0.15, 0), 0),
    ('pelvis', 'root', (0, 0, 0.90), (0, 0, 0.99), 0),
    ('spine_01', 'pelvis', (0, 0, 0.99), (0, 0, 1.10), 0),
    ('spine_02', 'spine_01', (0, 0, 1.10), (0, 0, 1.23), 0),
    ('spine_03', 'spine_02', (0, 0, 1.23), (0, 0, 1.38), 0),
    ('neck_01', 'spine_03', (0, 0, 1.40), (0, -0.01, 1.50), 0),
    ('head', 'neck_01', (0, -0.01, 1.50), (0, -0.01, 1.68), 0),
    ('clavicle_l', 'spine_03', (0.02, -0.01, 1.37), (0.14, 0.0, 1.385), 0),
    ('upperarm_l', 'clavicle_l', (0.165, 0.0, 1.365), (0.212, -0.015, 1.09), 0),
    ('lowerarm_l', 'upperarm_l', (0.212, -0.015, 1.09), (0.236, -0.035, 0.85), 0),
    ('hand_l', 'lowerarm_l', (0.236, -0.035, 0.85), (0.236, -0.045, 0.68), 0),
    ('thigh_l', 'pelvis', (0.085, 0, 0.87), (0.088, -0.004, 0.47), 0),
    ('calf_l', 'thigh_l', (0.088, -0.004, 0.47), (0.094, 0.012, 0.085), 0),
    ('foot_l', 'calf_l', (0.094, 0.012, 0.085), (0.098, -0.09, 0.022), 0),
    ('ball_l', 'foot_l', (0.098, -0.09, 0.022), (0.10, -0.15, 0.022), 0),
])


def torso_w(z):
    def f(p):
        ax = abs(p.x)
        if z >= 1.35:
            s = smooth(0.06, 0.17, ax)
            arm = smooth(0.13, 0.18, ax) * 0.3
            base = {'spine_03': 1 - s * 0.6}
            if z > 1.40:
                base = {'spine_03': 0.75 * (1 - s * 0.6), 'neck_01': 0.25 * (1 - s * 0.6)}
            return wsum(base, sided('clavicle', s * 0.6 - arm, p), sided('upperarm', arm, p))
        if z >= 1.27:
            return {'spine_03': 1.0}
        if z >= 1.16:
            return {'spine_03': 0.5, 'spine_02': 0.5}
        if z >= 1.05:
            return {'spine_02': 0.6, 'spine_01': 0.4}
        if z >= 0.93:
            return {'spine_01': 0.5, 'pelvis': 0.5}
        if z >= 0.78:
            return wsum({'pelvis': 0.7}, sided('thigh', 0.3, p, 0.08))
        return wsum({'pelvis': 0.45}, sided('thigh', 0.55, p, 0.08))
    return f


def loft_path(b, pts, uv, cap_end=True, n=6, sq=2.0, weights=None, cap_point=None, v_range=(1.0, 0.0), hint=FRONT, rot=0.0):
    rings = []
    for i, (c, ra, rf, rb) in enumerate(pts):
        d = Vector(pts[min(i + 1, len(pts) - 1)][0]) - Vector(pts[max(i - 1, 0)][0])
        a, bb = frame_for(d, hint)
        w = weights(i) if callable(weights) else weights
        rings.append(Ring(c, prof(n, ra, rf, rb, sq, rot=rot), w, a, bb))
    return b.loft(rings, uv, cap_end=cap_end, cap_point=cap_point, v_range=v_range)


# ---------------------------------------------------------------------------

HEAD_Z0, HEAD_Z1 = 1.38, 1.678
HY = -0.012


def head_v(z):
    """v in the head region for a height z (the loft's v is linear in z, 0..0.9)."""
    return 0.9 * (z - HEAD_Z0) / (HEAD_Z1 - HEAD_Z0)


def build_body(b):
    # --- coat to the knee, 16 sides ---
    coat = [
        (1.418, 0.066, 0.055, 0.060, 1.9),
        (1.404, 0.106, 0.068, 0.074, 1.9),
        (1.384, 0.140, 0.082, 0.086, 1.9),
        (1.356, 0.162, 0.092, 0.093, 2.0),
        (1.322, 0.171, 0.097, 0.095, 2.1),
        (1.262, 0.166, 0.104, 0.092, 2.2),
        (1.170, 0.149, 0.094, 0.087, 2.2),
        (1.080, 0.138, 0.085, 0.083, 2.2),
        (0.980, 0.158, 0.093, 0.098, 2.2),
        (0.850, 0.173, 0.102, 0.106, 2.2),
        (0.700, 0.184, 0.110, 0.114, 2.2),
        (0.540, 0.196, 0.118, 0.122, 2.2),
        (0.505, 0.199, 0.120, 0.124, 2.2),
    ]

    def coat_mod(z):
        def m(j, t, x, y):
            if z < 1.36 and j == 8:
                y += 0.004  # the front edge laps over
            if 1.30 <= z <= 1.40 and y < 0:
                y -= 0.005  # shoulders rounded forward a little: she carries herself in
            return x, y
        return m
    rings = [Ring((0, 0, z), prof(16, rx, rf, rb, sq, coat_mod(z)), torso_w(z)) for z, rx, rf, rb, sq in coat]
    z, rx, rf, rb, sq = coat[-1]
    rings.append(Ring((0, 0, z + 0.012), prof(16, rx * 0.93, rf * 0.93, rb * 0.93, sq), torso_w(0.5)))
    b.loft(rings, R_COAT, cap_end=True, cap_point=Vector((0, 0, 0.72)), cap_rect=R_CAP, v_range=(1.0, 0.0))

    # --- coat collar, turned up at the back behind the scarf ---
    cw = lambda p: {'spine_03': 0.7, 'neck_01': 0.3}
    def collar(rx, rf, rb, dz_front):
        out = []
        for j, (x, y) in enumerate(prof(16, rx, rf, rb, 2.0)):
            d = min(abs(j - 8), 16 - abs(j - 8))
            out.append((x, y, dz_front * max(0.0, 1 - d / 4.0)))
        return out
    b.loft([
        Ring((0, 0.004, 1.400), collar(0.082, 0.070, 0.076, 0.0), cw),
        Ring((0, 0.010, 1.470), collar(0.090, 0.075, 0.086, -0.06), cw),
        Ring((0, 0.010, 1.466), collar(0.078, 0.064, 0.076, -0.06), cw),
        Ring((0, 0.004, 1.405), collar(0.070, 0.058, 0.066, 0.0), cw),
    ], R_COLLAR, v_list=[0.0, 0.62, 0.78, 1.0])

    # --- scarf: wound twice round the neck, knitted, lumpy; inside dark ---
    def scarf_mod(k):
        def m(j, t, x, y):
            f = 1.0 + 0.06 * math.sin(j * 1.7 + k * 2.3)
            return x * f, y * f
        return m
    sw = lambda z: (lambda p: {'spine_03': 1 - smooth(1.36, 1.47, z) * 0.6, 'neck_01': smooth(1.36, 1.47, z) * 0.6})
    scarf = [
        (1.352, 0.104, 0.104, 0.106),
        (1.375, 0.112, 0.110, 0.112),
        (1.402, 0.098, 0.097, 0.100),
        (1.428, 0.090, 0.090, 0.094),
        (1.452, 0.084, 0.086, 0.088),
        (1.474, 0.070, 0.076, 0.072),
        (1.476, 0.056, 0.062, 0.058),
        (1.420, 0.050, 0.054, 0.052),
    ]
    b.loft([Ring((0, 0.002, z), prof(12, rx, rf, rb, 2.0, scarf_mod(k)), sw(z)) for k, (z, rx, rf, rb) in enumerate(scarf)],
           R_SCARF, v_list=[0.0, 0.16, 0.34, 0.5, 0.66, 0.84, 0.9, 1.0])
    # the ends: one down her front (over the coat's left breast), one down her back
    tw = lambda p: {'spine_03': smooth(1.16, 1.30, p.z), 'spine_02': 1 - smooth(1.16, 1.30, p.z)}
    front_end = [(0.040, -0.098, 1.372), (0.055, -0.118, 1.310), (0.064, -0.124, 1.230), (0.070, -0.112, 1.150), (0.072, -0.106, 1.085)]
    b.ribbon(front_end, [(0.1, -1, 0.15)] * 5, 0.095, 0.022, tw, R_SCARF_TAIL, smooth=True)
    # the knot at her throat where the front end comes through the loop: a fat,
    # lumpy bunch of knit under the chin, the brightest warm thing on her
    kw = lambda p: {'spine_03': 0.6, 'neck_01': 0.4}
    knot = [((0.022, -0.090, 1.418), 0.020, 0.012, 0.012), ((0.026, -0.112, 1.402), 0.044, 0.030, 0.026),
            ((0.030, -0.120, 1.378), 0.050, 0.034, 0.030), ((0.034, -0.118, 1.352), 0.042, 0.030, 0.028),
            ((0.038, -0.108, 1.330), 0.022, 0.016, 0.016)]
    kr = []
    for i, (c, ra, rf, rb) in enumerate(knot):
        kr.append(Ring(c, prof(8, ra, rf, rb, 2.0, scarf_mod(i + 3)), kw, ck.X, FRONT))
    b.loft(kr, (192, 8, 256, 40), cap_start=True, cap_end=True)
    back_end = [(-0.035, 0.100, 1.372), (-0.045, 0.112, 1.300), (-0.050, 0.106, 1.215), (-0.052, 0.100, 1.160)]
    b.ribbon(back_end, [(-0.1, 1, 0.1)] * 4, 0.088, 0.02, tw, (192, 64, 224, 128), smooth=True)

    # --- neck and head: 12 sides, the face's centre column at j = 6 ---
    def face_mod(z):
        def m(j, t, x, y):
            if 1.54 < z < 1.56:
                if j == 6:
                    y += 0.013  # nose
                elif j in (5, 7):
                    y += 0.002
                if j in (4, 8):
                    y += 0.003  # cheekbones
            if 1.565 < z < 1.585:
                if j in (5, 7):
                    y -= 0.007  # eye sockets
                elif j == 6:
                    y += 0.004
            if 1.515 < z < 1.53 and j == 6:
                y += 0.003  # lips
            if 1.495 < z < 1.505 and j == 6:
                y += 0.004  # chin
            return x, y
        return m
    neck_w = lambda p: {'neck_01': 1.0}
    jaw_w = lambda p: {'neck_01': 0.4, 'head': 0.6}
    head_w = lambda p: {'head': 1.0}
    head = [
        (1.380, 0.000, 0.046, 0.046, 0.046, neck_w),
        (1.450, -0.006, 0.043, 0.046, 0.044, neck_w),
        (1.484, -0.010, 0.049, 0.060, 0.046, jaw_w),
        (1.500, HY, 0.055, 0.076, 0.052, head_w),
        (1.524, HY, 0.061, 0.083, 0.074, head_w),
        (1.550, HY, 0.066, 0.086, 0.088, head_w),
        (1.575, HY, 0.071, 0.081, 0.100, head_w),
        (1.595, HY, 0.073, 0.084, 0.104, head_w),
        (1.625, HY, 0.071, 0.080, 0.103, head_w),
        (1.655, HY, 0.060, 0.062, 0.090, head_w),
        (1.678, HY + 0.006, 0.032, 0.030, 0.052, head_w),
    ]
    b.loft([Ring((0, y, z), prof(12, rx, rf, rb, 2.0, face_mod(z)), w) for z, y, rx, rf, rb, w in head],
           R_HEAD, cap_end=True, cap_point=Vector((0, HY + 0.02, 1.688)), v_list=[head_v(h[0]) for h in head], cap_rect=(128, 244, 256, 256))
    # ears, mostly under the hair
    m0 = b.mark()
    b.box((0.061, HY + 0.012, 1.560), (0.009, 0.018, 0.032), head_w, (82, 150, 94, 158), smooth=True)
    b.mirror_from(*m0)
    # the ponytail: gathered low at the back of the head, a band, hanging onto the scarf
    tail = [
        ((0, HY + 0.080, 1.600), 0.030, 0.020, 0.024),
        ((0, HY + 0.097, 1.575), 0.030, 0.022, 0.026),
        ((0, HY + 0.104, 1.556), 0.017, 0.015, 0.016),
        ((0, HY + 0.106, 1.546), 0.018, 0.016, 0.017),
        ((-0.002, HY + 0.114, 1.515), 0.032, 0.020, 0.022),
        ((-0.006, HY + 0.120, 1.475), 0.031, 0.018, 0.020),
        ((-0.012, HY + 0.124, 1.432), 0.024, 0.014, 0.016),
        ((-0.018, HY + 0.124, 1.392), 0.013, 0.009, 0.010),
    ]
    loft_path(b, tail, R_HAIR, n=6, weights=lambda i: {'head': 1.0} if i < 4 else {'head': 0.5, 'neck_01': 0.5},
              cap_point=Vector((-0.021, HY + 0.121, 1.372)), hint=(0, 1, 0), v_range=(1.0, 0.0), rot=0.5)

    # --- left arm, hand (mirrored) ---
    m0 = b.mark()
    arm = [
        ((0.128, 0.000, 1.352), 0.036, 0.040, 0.040, {'clavicle_l': 0.5, 'upperarm_l': 0.5}),
        ((0.166, -0.004, 1.336), 0.048, 0.052, 0.053, {'upperarm_l': 0.85, 'clavicle_l': 0.15}),
        ((0.186, -0.008, 1.262), 0.047, 0.049, 0.050, {'upperarm_l': 1.0}),
        ((0.203, -0.012, 1.150), 0.043, 0.045, 0.045, {'upperarm_l': 1.0}),
        ((0.211, -0.015, 1.090), 0.041, 0.044, 0.043, {'upperarm_l': 0.5, 'lowerarm_l': 0.5}),
        ((0.224, -0.025, 0.960), 0.039, 0.042, 0.040, {'lowerarm_l': 1.0}),
        ((0.235, -0.035, 0.848), 0.042, 0.045, 0.043, {'lowerarm_l': 0.8, 'hand_l': 0.2}),
        ((0.235, -0.035, 0.856), 0.031, 0.033, 0.031, {'lowerarm_l': 0.8, 'hand_l': 0.2}),
    ]
    rs = []
    for i, (c, ra, rf, rb, w) in enumerate(arm):
        d = Vector(arm[min(i + 1, len(arm) - 2)][0]) - Vector(arm[max(i - 1, 0)][0]) if i < len(arm) - 1 else Vector(arm[-2][0]) - Vector(arm[-3][0])
        a, bb = frame_for(d, FRONT)
        rs.append(Ring(c, prof(8, ra, rf, rb, 2.2), w, a, bb))
    b.loft(rs, R_SLEEVE, v_range=(1.0, 0.04))
    hand = [
        ((0.236, -0.036, 0.862), 0.016, 0.022, 0.020),
        ((0.239, -0.038, 0.802), 0.018, 0.032, 0.029),
        ((0.240, -0.042, 0.756), 0.016, 0.032, 0.027),
        ((0.237, -0.046, 0.703), 0.013, 0.026, 0.021),
        ((0.232, -0.049, 0.668), 0.009, 0.016, 0.013),
    ]
    loft_path(b, hand, R_SKIN, n=6, sq=2.4, weights={'hand_l': 1.0}, cap_point=Vector((0.229, -0.050, 0.652)), v_range=(1.0, 0.1))
    thumb = [((0.228, -0.062, 0.812), 0.010, 0.010, 0.010), ((0.224, -0.072, 0.775), 0.009, 0.009, 0.009), ((0.224, -0.070, 0.750), 0.007, 0.007, 0.007)]
    loft_path(b, thumb, (80, 128, 88, 136), n=4, weights={'hand_l': 1.0}, cap_point=Vector((0.224, -0.068, 0.738)), rot=math.pi / 4)

    # --- left leg (jeans) and ankle boot (mirrored) ---
    leg = [
        ((0.083, 0.000, 0.640), 0.068, 0.068, 0.074, {'thigh_l': 1.0}),
        ((0.087, -0.004, 0.470), 0.052, 0.054, 0.056, {'thigh_l': 0.5, 'calf_l': 0.5}),
        ((0.090, 0.002, 0.340), 0.050, 0.048, 0.058, {'calf_l': 1.0}),
        ((0.093, 0.008, 0.200), 0.041, 0.041, 0.044, {'calf_l': 1.0}),
        ((0.094, 0.010, 0.135), 0.049, 0.053, 0.050, {'calf_l': 0.6, 'foot_l': 0.4}),
        ((0.094, 0.010, 0.140), 0.040, 0.043, 0.041, {'calf_l': 0.6, 'foot_l': 0.4}),
    ]
    b.loft([Ring(c, prof(8, ra, rf, rb, 2.0), w) for c, ra, rf, rb, w in leg], R_JEANS, v_range=(1.0, 0.0))
    # boot shaft under the jeans' hem
    b.loft([Ring((0.094, 0.012, 0.07), prof(8, 0.046, 0.05, 0.052), {'foot_l': 0.7, 'calf_l': 0.3}),
            Ring((0.094, 0.010, 0.150), prof(8, 0.043, 0.046, 0.046), {'calf_l': 0.6, 'foot_l': 0.4})], (64, 184, 96, 192), v_range=(0.0, 1.0))
    splay = math.radians(8)

    def shoe_ring(yf, w, h, weights, heel=0.0):
        pts = [(-w, 0.0), (w, 0.0), (w * 1.02, h * 0.25), (w * 0.9, h * 0.7), (w * 0.45, h), (-w * 0.45, h), (-w * 0.9, h * 0.7), (-w * 1.02, h * 0.25)]
        c = Vector((0.094 + yf * math.sin(splay), 0.012 - yf * math.cos(splay), 0.0))
        d = Vector((math.sin(splay), -math.cos(splay), 0))
        a = UP.cross(d).normalized()
        return Ring(c, pts, weights, a, UP)
    fw = {'foot_l': 1.0}
    shoe = [
        shoe_ring(-0.064, 0.032, 0.070, fw),
        shoe_ring(-0.044, 0.040, 0.092, fw),
        shoe_ring(0.016, 0.043, 0.082, fw),
        shoe_ring(0.075, 0.044, 0.056, {'foot_l': 0.6, 'ball_l': 0.4}),
        shoe_ring(0.128, 0.041, 0.043, {'ball_l': 1.0}),
        shoe_ring(0.160, 0.030, 0.030, {'ball_l': 1.0}),
    ]
    b.loft(shoe, R_BOOT, cap_start=True, cap_end=True, cap_rect=(64, 160, 72, 168), v_list=[0.0, 0.15, 0.4, 0.65, 0.88, 1.0])
    b.mirror_from(*m0)


# ---------------------------------------------------------------------------
# texture
# ---------------------------------------------------------------------------

def paint(path):
    P = ck.Painter(256, seed=11)
    # coat: dark charcoal-brown wool, a little warmer than the night; buttons, pockets,
    # a tie belt, worn cuffs, wet hem
    P.fill(R_COAT, '#37322f')
    P.noise(R_COAT, 9, 0.09)
    P.noise(R_COAT, 3, 0.08)
    P.speckle(R_COAT, 0.2, 0.18)
    P.vstreaks(R_COAT, 0.18, width=2, density=0.5)
    W = 128
    for x in (W // 4, 3 * W // 4):
        P.vline(R_COAT, x, 0.6)
    P.vline(R_COAT, W // 2, 0.4, 1, 0, 118)
    P.vline(R_COAT, W // 2 + 1, 1.2, 1, 0, 118)
    for y in (64, 80, 96, 110):
        P.rect_set(R_COAT, W // 2 + 3, y, W // 2 + 5, y + 2, '#1e1a17')
    # tie belt at the waist (z 1.08 -> v ~ 0.6), knotted loosely on the front
    P.rect_mul(R_COAT, 0, 75, W, 80, 0.72)
    P.hline(R_COAT, 80, 1.2)
    P.rect_mul(R_COAT, W // 2 - 10, 68, W // 2 - 6, 75, 0.7)
    for cx in (int(W * 0.37), int(W * 0.63)):
        P.rect_mul(R_COAT, cx - 8, 52, cx + 8, 54, 0.6)
        P.rect_mul(R_COAT, cx - 8, 54, cx + 8, 56, 1.15)
    for y in range(0, 10):
        P.hline(R_COAT, y, 0.75 + 0.025 * y)
    for _ in range(30):
        P.blob(R_COAT, P.rng.integers(0, W), P.rng.integers(0, 16), P.rng.uniform(0.6, 2), P.rng.uniform(0.6, 2.5), P.rng.uniform(0.7, 1.2))
    P.blob(R_COAT, 20, 100, 10, 6, 0.86, soft=0.8)  # rain darkening across the shoulders
    P.blob(R_COAT, 108, 100, 10, 6, 0.86, soft=0.8)
    P.vline(R_COAT, 0, 0.5, 1, 0, 40)  # back vent

    P.fill(R_SLEEVE, '#37322f')
    P.noise(R_SLEEVE, 7, 0.09)
    P.speckle(R_SLEEVE, 0.2, 0.18)
    P.vstreaks(R_SLEEVE, 0.15, width=2, taper=False)
    for y in range(0, 6):
        P.hline(R_SLEEVE, y, 1.18 - 0.03 * y)
    P.hline(R_SLEEVE, 6, 0.6)
    for y in (46, 49, 53):
        P.hline(R_SLEEVE, y, 0.78, 1, 20, 44)
    P.vline(R_SLEEVE, 0, 0.6)
    P.fill(R_COLLAR, '#332e2b')
    P.noise(R_COLLAR, 5, 0.1)
    P.rect_mul(R_COLLAR, 0, 18, 64, 21, 1.25)
    P.rect_mul(R_COLLAR, 0, 21, 64, 32, 0.65)

    # scarf: rust wool knit, ribs, fuzz; the folds of the wrap darker; the inside dark
    for r in (R_SCARF, R_SCARF_TAIL):
        P.fill(r, '#a4441e')
        reg = P.region(r)
        h, w = reg.shape[:2]
        for x in range(w):
            if x % 3 == 0:
                P.vline(r, x, 0.88)
            elif x % 3 == 1:
                P.vline(r, x, 1.12)
        P.noise(r, 6, 0.12)
        P.speckle(r, 0.3, 0.22)
    for v in (0.16, 0.34, 0.5, 0.66):
        y = int(v * 64)
        P.hline(R_SCARF, y - 1, 0.72, 2)
    P.rect_mul(R_SCARF, 0, int(0.84 * 64), 64, 64, 0.35)
    # tail ends: fringe (v 0 is the free end) and a faded band
    for x in range(0, 64, 2):
        P.rect_mul(R_SCARF_TAIL, x, 0, x + 1, 4, 0.35)


    # head: pale, tired skin; dark brown hair pulled back from the face into the ponytail
    skin = '#a98a79'
    P.fill(R_HEAD, skin)
    P.noise(R_HEAD, 8, 0.05)
    reg = P.region(R_HEAD)
    Hh, Wh = reg.shape[:2]
    import numpy as np
    yy, xx = np.mgrid[0:Hh, 0:Wh].astype(np.float32)
    u = (xx + 0.5) / Wh
    v = (yy + 0.5) / Hh
    du = np.minimum(np.abs(u - 0.5), 1 - np.abs(u - 0.5))  # 0 at the face's centre, 0.5 at the back
    def zv(z):
        return head_v(z)
    # hairline: over the forehead (pulled back, a centre part), down the temples, behind the ears, the nape
    # (behind the ears the hair comes down to the nape: from behind she must read as a
    # head of hair drawn into the ponytail, not a cap over a bald skull)
    # (the front edge arcs down toward the temples: a hairline, not the rim of a cap)
    hairline = np.where(du < 0.17, zv(1.638) - (zv(1.638) - zv(1.612)) * (du / 0.17) ** 2,
               np.where(du < 0.23, zv(1.612) - (du - 0.17) / 0.06 * (zv(1.612) - zv(1.530)),
                        zv(1.530) - np.minimum(1.0, (du - 0.23) / 0.12) * (zv(1.530) - zv(1.478))))
    hair = v > hairline
    # painted form, the way PS1 faces carried their shading: the face's sides turn away
    # into shadow (temples, cheeks toward the ears), the eye sockets and the hollow under
    # the cheekbones sink, the jaw line darkens toward the neck; the brow, the bridge of
    # the nose and the cheekbones keep the light. Under a flat key it still reads as a face.
    side = np.clip((du - 0.05) / 0.17, 0.0, 1.0)
    form = 1.0 - 0.34 * side * side * (3 - 2 * side)
    hollow = np.exp(-(((du - 0.11) / 0.04) ** 2 + ((v - zv(1.535)) / (zv(1.56) - zv(1.535))) ** 2))
    form *= 1.0 - 0.16 * hollow
    jaw = np.clip((zv(1.53) - v) / (zv(1.53) - zv(1.49)), 0.0, 1.0)
    form *= 1.0 - 0.22 * jaw * (0.4 + 0.6 * side)
    reg[:] = reg * form[:, :, None]
    hcol = P.hex('#402c1c')
    reg[hair] = hcol
    # strands: streaks running back toward the ponytail
    nz = P.value_noise(Wh, Hh, 2)
    streak = (np.sin(xx * 1.9 + nz * 6) * 0.5 + 0.5)
    reg[hair] *= (0.72 + 0.5 * streak[hair])[:, None]
    # the centre part and a sheen band across the crown
    part = hair & (du < 0.012) & (v > zv(1.63))
    reg[part] *= 1.5
    sheen = hair & (np.abs(v - zv(1.645)) < 0.03)
    reg[sheen] *= 1.45
    # a few loose strands across the temples
    for sx in (-1, 1):
        for k in range(2):
            x = int(Wh * (0.5 + sx * (0.15 + 0.012 * k)))
            P.rect_set(R_HEAD, x, int(zv(1.575) * Hh) - k * 2, x + 1, int(zv(1.62) * Hh), '#3a2a20')
    # face: features at the front (j 5/7 at u 0.5 -/+ 0.083 are the eyes)
    def px(uu):
        return int(uu * Wh)
    def py(z):
        return int(zv(z) * Hh)
    # brows
    for sx in (-1, 1):
        x0 = px(0.5 + sx * 0.05)
        x1 = px(0.5 + sx * 0.125)
        a, b2 = sorted((x0, x1))
        # thin, brown, a little drawn together at the inner ends (worry), tapering out
        mid = (a + b2) // 2
        inner = (a, mid) if sx > 0 else (mid, b2)
        outer = (mid, b2) if sx > 0 else (a, mid)
        P.rect_set(R_HEAD, inner[0], py(1.590) + 1, inner[1], py(1.590) + 3, '#3b2a20')
        P.rect_set(R_HEAD, outer[0], py(1.590), outer[1], py(1.590) + 2, '#4a3628')
        P.blob(R_HEAD, (a + b2) // 2, py(1.586), 6, 2, 0.9, soft=0.8)  # brow ridge shadow
    # eyes: dark, lids heavy, the whites barely there; shadow under them (she has not slept)
    for sx in (-1, 1):
        cx = px(0.5 + sx * 0.083)
        P.rect_set(R_HEAD, cx - 4, py(1.578), cx + 4, py(1.578) + 3, '#5d4a40')
        P.rect_set(R_HEAD, cx - 3, py(1.578), cx + 3, py(1.578) + 2, '#cbb9ab')
        P.rect_set(R_HEAD, cx - 1, py(1.578), cx + 1, py(1.578) + 2, '#2a201b')
        P.rect_set(R_HEAD, cx - 4, py(1.578) + 3, cx + 4, py(1.578) + 4, '#2e221c')  # upper lid line
        P.blob(R_HEAD, cx, py(1.578) + 1, 7, 4.0, 0.62, soft=0.7)  # the socket in shadow round the eye
        P.rect_set(R_HEAD, cx - 1, py(1.578), cx + 1, py(1.578) + 2, '#1c1512')
        P.blob(R_HEAD, cx, py(1.568), 5, 2.0, 0.8, soft=0.8)  # under-eye shadow
    # nose: a lit ridge, shadow on one side, nostrils
    P.rect_mul(R_HEAD, px(0.5), py(1.555), px(0.5) + 2, py(1.578), 1.1)
    P.rect_mul(R_HEAD, px(0.5) - 3, py(1.548), px(0.5) - 1, py(1.572), 0.88)
    P.rect_set(R_HEAD, px(0.5) - 3, py(1.546), px(0.5) - 1, py(1.546) + 1, '#6e5246')
    P.rect_set(R_HEAD, px(0.5) + 2, py(1.546), px(0.5) + 4, py(1.546) + 1, '#6e5246')
    # mouth: muted, set, no smile
    P.rect_set(R_HEAD, px(0.5) - 4, py(1.519), px(0.5) + 4, py(1.524), '#7e5550')
    P.rect_set(R_HEAD, px(0.5) - 5, py(1.524), px(0.5) + 5, py(1.524) + 2, '#4a2e2a')
    # the corners pulled down a pixel: set, tired, never a smile
    for cx0 in (px(0.5) - 7, px(0.5) + 5):
        P.rect_set(R_HEAD, cx0, py(1.524) - 1, cx0 + 2, py(1.524) + 1, '#523430')
    P.blob(R_HEAD, px(0.5), py(1.512), 5, 2, 0.85, soft=0.8)  # shadow under the lip
    # cheeks a little colder, jaw shadow, the neck under the chin darker
    for sx in (-1, 1):
        P.blob(R_HEAD, px(0.5 + sx * 0.12), py(1.545), 6, 5, 0.94, soft=0.9)
    P.rect_mul(R_HEAD, 0, py(1.38), Wh, py(1.488), 0.88)
    P.posterize(64)

    # ponytail hair, the band
    P.fill(R_HAIR, '#402c1c')
    for x in range(16):
        P.vline(R_HAIR, x, 0.72 + 0.56 * ((x * 7) % 5) / 4)
    P.noise(R_HAIR, 3, 0.15)
    hy = int(0.78 * 32)
    P.rect_set(R_HAIR, 0, hy, 16, hy + 2, '#141414')
    # hands: skin, knuckles, nails a touch pinker
    P.fill(R_SKIN, skin)
    P.noise(R_SKIN, 4, 0.06)
    P.hline(R_SKIN, 14, 0.85)
    P.hline(R_SKIN, 4, 1.08)
    # jeans: dark indigo, faded at the knees and thighs, side seams
    P.fill(R_JEANS, '#2d3747')
    for y in range(64):
        if y % 2:
            P.hline(R_JEANS, y, 0.93)
    P.noise(R_JEANS, 6, 0.12)
    P.blob(R_JEANS, 24, 44, 7, 8, 1.35, soft=0.9)
    P.blob(R_JEANS, 8, 44, 6, 8, 1.2, soft=0.9)
    P.vline(R_JEANS, 8, 0.75)
    P.vline(R_JEANS, 24, 1.15)
    P.vline(R_JEANS, 0, 0.75)
    for y in range(0, 10):
        P.hline(R_JEANS, y, 0.78 + 0.02 * y)
    # boots: dark brown leather, creased, scuffed toes, black sole, a lighter welt
    P.fill(R_BOOT, '#2c2019')
    P.noise(R_BOOT, 4, 0.15)
    P.rect_set(R_BOOT, 0, 0, 32, 3, '#121010')
    P.rect_mul(R_BOOT, 4, 3, 28, 4, 1.6)
    P.blob(R_BOOT, 16, 26, 6, 3, 1.35)
    for y in (12, 15):
        P.hline(R_BOOT, y, 0.75, 1, 4, 28)
    P.rect_set(R_BOOT, 0, 24, 32, 32, '#2a1f18')
    P.noise((64, 184, 96, 192), 3, 0.15)
    P.fill(R_CAP, '#141210')
    P.posterize(64)
    return P.save(path, 'T_Leah_D')


# ---------------------------------------------------------------------------
# idle: frightened, grieving stillness. A breath every four seconds lifts her chest
# and shoulders; her weight drifts from foot to foot over eight; her head is bowed a
# little and settles and lifts. Feet stay planted.
# ---------------------------------------------------------------------------

A_POSE = 30.0
ARM_IN = 3.5  # degrees further in than the authored arms: the sleeves touch the coat


def idle_pose(t):
    br = 0.5 - 0.5 * math.cos(2 * math.pi * t / 4.0)
    sw = math.sin(2 * math.pi * t / 8.0)
    nod = math.sin(2 * math.pi * t / (8.0 / 3.0))
    rots = [
        ('pelvis', (0, 1, 0), -1.4 * sw),
        ('spine_01', (0, 1, 0), 0.8 * sw),
        ('spine_02', (1, 0, 0), -0.7 * br),
        ('spine_03', (0, 1, 0), 0.5 * sw),
        ('spine_03', (1, 0, 0), -0.6 * br),
        ('clavicle_l', (0, 1, 0), -1.2 * br),
        ('clavicle_r', (0, 1, 0), 1.2 * br),
        ('clavicle_l', (0, 0, 1), -4.0),
        ('clavicle_r', (0, 0, 1), 4.0),
        # back from the A-pose rest to the arms hanging against the coat (a little
        # past the authored pose, so the sleeves rest on her sides), the elbows soft
        ('upperarm_l', (0, 1, 0), A_POSE + ARM_IN + 0.6 * sw),
        ('upperarm_r', (0, 1, 0), -A_POSE - ARM_IN + 0.6 * sw),
        ('upperarm_l', (1, 0, 0), 2.0),
        ('upperarm_r', (1, 0, 0), 2.0),
        ('lowerarm_l', (1, 0, 0), -11.0 - 0.8 * br),
        ('lowerarm_r', (1, 0, 0), -11.0 - 0.8 * br),
        ('lowerarm_l', (0, 0, 1), 8.0),
        ('lowerarm_r', (0, 0, 1), -8.0),
        ('neck_01', (1, 0, 0), 5.0 + 0.4 * br),
        ('neck_01', (0, 1, 0), -0.4 * sw),
        ('head', (1, 0, 0), 2.5 + 1.2 * nod),
        ('head', (0, 0, 1), -2.0 + 1.0 * sw),
    ]
    return rots, {'pelvis': (0.014 * sw, 0, 0.003 * br)}


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    b = ck.Builder()
    build_body(b)
    body = b.to_object('SK_Leah', sharp_angle=60)
    tex_path = os.path.join(ROOT, 'art/textures/T_Leah_D.png')
    img = paint(tex_path)
    body.data.materials.append(ck.make_material('M_Leah', img))
    ck.bake_ao_vertex_colors(body, samples=48, distance=0.25, strength=0.8, lift=0.15)
    ck.multiply_vertex_colors(body, lambda co, n: 0.7 + 0.3 * min(1.0, max(0.0, co.z / 0.9)) ** 0.5)

    ao = ck.make_armature(BONES)
    ck.bind([body], ao)
    ck.rebind_rest(ao, [body], [('upperarm_l', (0, 1, 0), -A_POSE), ('upperarm_r', (0, 1, 0), A_POSE)])
    rest_ankles = {sd: ao.data.bones['calf_' + sd].tail_local.copy() for sd in ('l', 'r')}
    ck.key_idle(ao, 'A_Leah_Idle', 8.0, 30, idle_pose, step=2, post=lambda a, t: ck.plant_feet(a, rest_ankles))
    print(f'[{NAME}] triangles: {ck.tri_count(body)}')
    objs = [ao, body]
    os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
    ck.export_glb(os.path.join(ROOT, 'public/assets/models/leah.glb'), objs)
    ck.export_fbx_unreal(os.path.join(ROOT, 'art/export/unreal/SK_Leah.fbx'), objs)
    if 'no-previews' not in FLAGS:
        bpy.context.scene.frame_set(0)
        ck.render_turnaround(1.0, 1.68, os.path.join(ROOT, 'art/previews/SK_Leah'), dist=3.3)
    img.filepath = '//../textures/T_Leah_D.png'
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art/source/SK_Leah.blend'), relative_remap=True)
    print(f'[{NAME}] done')


main()
