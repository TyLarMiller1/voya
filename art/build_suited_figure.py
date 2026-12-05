"""
SK_SuitedFigure: the faceless suited figure (asset id model.figure).

    <blender python> art/build_suited_figure.py -- [no-previews]

A tall, thin adult (1.90 m) in a long dark coat, standing too still, wearing a
distortion suit: a boxy CRT housing strapped high on the chest (bezel top just under
the collar) and a smaller one between the shoulder blades, both screens of TV static.
Shoulder straps with buckles, a cinch strap round the torso, side straps holding the
box in, a battery pack on the right hip with its lead running up to the box. The head
is a dark nylon stocking pulled tight over the face (brow, nose and cheekbones press
through, no eyes), gathered in a small knot at the crown; a soft standing collar
reaches the jaw. Arms a hand too long, held off the coat.

Writes (paths from the repository root):
  art/source/SK_SuitedFigure.blend
  art/textures/T_SuitedFigure_D.png
  art/export/unreal/SK_SuitedFigure.fbx
  public/assets/models/suited_figure.glb
  art/previews/SK_SuitedFigure_{front,threequarter,side,back}.png
Mesh names the game relies on: screen_front, screen_back (the runtime puts the
animated static on them); the body carries a "_ps1baked" vertex attribute (the chest
screen's cold under-glow and the tube's rim, prelit per vertex; setFigureGlow scales it).
"""

import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib'))

import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import charkit as ck  # noqa: E402
from charkit import Ring, prof, rect, frame_for, FRONT, UP, X  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAME = 'SuitedFigure'
FLAGS, KV = ck.parse_args(sys.argv)

# atlas regions, pixels (x0, y0, x1, y1), y up
R_COAT = (0, 0, 128, 128)
R_SLEEVE = (128, 0, 192, 96)
R_COLLAR = (128, 96, 192, 128)
R_HEAD = (0, 128, 64, 192)
R_GLOVE = (64, 128, 96, 160)
R_SHOE = (64, 160, 96, 192)
R_TROUSER = (96, 128, 128, 192)
R_HOUSING = (128, 128, 256, 256)
R_STRAP = (192, 0, 256, 64)
R_METAL = (192, 64, 256, 96)
R_BATTERY = (192, 96, 256, 128)
R_CAP = (0, 192, 32, 224)  # plain dark: caps, hem inside
R_SCREEN = (0, 0, 256, 256)

# ---------------------------------------------------------------------------
# skeleton (UE Mannequin names), authored pose
# ---------------------------------------------------------------------------

BONES = ck.mirror_bones([
    ('root', None, (0, 0, 0), (0, -0.15, 0), 0),
    ('pelvis', 'root', (0, 0, 0.98), (0, 0, 1.08), 0),
    ('spine_01', 'pelvis', (0, 0, 1.08), (0, 0, 1.20), 0),
    ('spine_02', 'spine_01', (0, 0, 1.20), (0, 0, 1.34), 0),
    ('spine_03', 'spine_02', (0, 0, 1.34), (0, 0, 1.52), 0),
    ('neck_01', 'spine_03', (0, 0, 1.54), (0, -0.012, 1.685), 0),
    ('head', 'neck_01', (0, -0.012, 1.685), (0, -0.012, 1.885), 0),
    ('clavicle_l', 'spine_03', (0.025, -0.01, 1.50), (0.165, 0.0, 1.525), 0),
    ('upperarm_l', 'clavicle_l', (0.19, 0.0, 1.50), (0.252, -0.015, 1.18), 0),
    ('lowerarm_l', 'upperarm_l', (0.252, -0.015, 1.18), (0.276, -0.03, 0.885), 0),
    ('hand_l', 'lowerarm_l', (0.276, -0.03, 0.885), (0.278, -0.038, 0.70), 0),
    ('thigh_l', 'pelvis', (0.09, 0, 0.95), (0.095, -0.005, 0.52), 0),
    ('calf_l', 'thigh_l', (0.095, -0.005, 0.52), (0.10, 0.012, 0.095), 0),
    ('foot_l', 'calf_l', (0.10, 0.012, 0.095), (0.105, -0.10, 0.025), 0),
    ('ball_l', 'foot_l', (0.105, -0.10, 0.025), (0.108, -0.17, 0.025), 0),
])


smooth, sided, wsum = ck.smooth, ck.sided, ck.wsum


def torso_w(z):
    """Skin weights for a coat ring at height z (a function of the vertex)."""
    def f(p):
        ax = abs(p.x)
        if z >= 1.48:
            s = smooth(0.07, 0.19, ax)
            arm = smooth(0.15, 0.21, ax) * 0.3
            base = {'spine_03': 1 - s * 0.6}
            if z > 1.575:
                base = {'spine_03': 0.75 * (1 - s * 0.6), 'neck_01': 0.25 * (1 - s * 0.6)}
            return wsum(base, sided('clavicle', s * 0.6 - arm, p), sided('upperarm', arm, p))
        if z >= 1.38:
            return {'spine_03': 1.0}
        if z >= 1.26:
            return {'spine_03': 0.5, 'spine_02': 0.5}
        if z >= 1.15:
            return {'spine_02': 0.6, 'spine_01': 0.4}
        if z >= 1.0:
            return {'spine_01': 0.5, 'pelvis': 0.5}
        if z >= 0.8:
            return wsum({'pelvis': 0.7}, sided('thigh', 0.3, p, 0.08))
        return wsum({'pelvis': 0.45}, sided('thigh', 0.55, p, 0.08))
    return f


# ---------------------------------------------------------------------------
# body
# ---------------------------------------------------------------------------

def build_body(b):
    # --- coat: one loft from the collar base to the hem, 16 sides ---
    coat = [
        # z, rx, rf, rb, squareness
        (1.585, 0.078, 0.062, 0.070, 2.0),
        (1.567, 0.150, 0.082, 0.090, 2.2),
        (1.540, 0.198, 0.098, 0.102, 2.4),
        (1.490, 0.204, 0.106, 0.108, 2.4),
        (1.420, 0.194, 0.110, 0.106, 2.3),
        (1.320, 0.178, 0.106, 0.100, 2.2),
        (1.200, 0.163, 0.098, 0.096, 2.2),
        (1.080, 0.172, 0.102, 0.104, 2.2),
        (0.900, 0.188, 0.114, 0.116, 2.2),
        (0.700, 0.204, 0.124, 0.127, 2.2),
        (0.530, 0.219, 0.133, 0.137, 2.2),
        (0.475, 0.224, 0.137, 0.140, 2.2),
    ]

    def coat_mod(z):
        def m(j, t, x, y):
            # the front edge: the right panel laps over the left, a step at the opening
            if z < 1.5 and j == 8:
                y += 0.004
            # a slight stoop: the upper back rounds out
            if 1.42 <= z <= 1.55 and y < 0:
                y -= 0.006
            return x, y
        return m

    rings = [Ring((0, 0, z), prof(16, rx, rf, rb, sq, coat_mod(z)), torso_w(z)) for z, rx, rf, rb, sq in coat]
    # the hem turns in: a short inner wall, then a cone up into the dark
    z, rx, rf, rb, sq = coat[-1]
    rings.append(Ring((0, 0, z + 0.012), prof(16, rx * 0.93, rf * 0.93, rb * 0.93, sq), torso_w(0.5)))
    b.loft(rings, R_COAT, cap_end=True, cap_point=Vector((0, 0, 0.70)), cap_rect=R_CAP, v_range=(1.0, 0.0))

    # --- standing collar: outer wall, rim, inner wall; open in a shallow V at the throat ---
    def collar_pts(rx, rf, rb, dz_front):
        def m(j, t, x, y):
            return x, y
        pts = prof(16, rx, rf, rb, 2.0)
        out = []
        for j, (x, y) in enumerate(pts):
            d = min(abs(j - 8), 16 - abs(j - 8))
            dz = dz_front * max(0.0, 1 - d / 2.5)
            if d == 0:
                x, y = x, y + 0.004
            out.append((x, y, dz))
        return out
    cw = lambda p: {'spine_03': 0.55, 'neck_01': 0.45}
    b.loft([
        Ring((0, 0.004, 1.572), collar_pts(0.093, 0.080, 0.086, 0.0), cw),
        Ring((0, 0.006, 1.676), collar_pts(0.102, 0.086, 0.097, -0.05), cw),
        Ring((0, 0.006, 1.672), collar_pts(0.087, 0.073, 0.085, -0.05), cw),
        Ring((0, 0.004, 1.585), collar_pts(0.079, 0.066, 0.073, 0.0), cw),
    ], R_COLLAR, v_list=[0.0, 0.62, 0.78, 1.0])

    # --- neck and stocking head: 12 sides, one column dead centre on the face ---
    HY = -0.018  # the skull sits a little forward of the neck

    def face_mod(z):
        def m(j, t, x, y):
            if 1.735 < z < 1.76:  # nose: the tip presses the nylon out, the nostrils flatten it
                if j == 6:
                    y += 0.012
                elif j in (5, 7):
                    y += 0.002
            if 1.76 < z < 1.785:  # eyes: sockets under the cloth, the bridge between
                if j in (5, 7):
                    y -= 0.011
                    x *= 0.98
                elif j == 6:
                    y += 0.003
            if 1.785 < z < 1.80:  # brow ridge
                if j in (5, 7):
                    y += 0.002
            if 1.70 < z < 1.72 and j == 6:  # lips flattened under the nylon
                y -= 0.003
            if 1.74 < z < 1.76 and j in (4, 8):  # cheekbones
                y += 0.004
                x *= 1.03
            return x, y
        return m

    neck_w = lambda p: {'neck_01': 1.0}
    jaw_w = lambda p: {'neck_01': 0.4, 'head': 0.6}
    head_w = lambda p: {'head': 1.0}
    head = [
        # z, y, rx, rf, rb, w
        (1.550, 0.000, 0.051, 0.052, 0.050, neck_w),
        (1.630, -0.008, 0.049, 0.051, 0.047, neck_w),
        (1.668, -0.012, 0.054, 0.060, 0.050, jaw_w),
        (1.688, HY, 0.062, 0.078, 0.052, head_w),
        (1.712, HY, 0.068, 0.088, 0.070, head_w),
        (1.745, HY, 0.074, 0.094, 0.086, head_w),
        (1.772, HY, 0.077, 0.088, 0.094, head_w),
        (1.795, HY, 0.078, 0.091, 0.098, head_w),
        (1.828, HY, 0.074, 0.084, 0.097, head_w),
        (1.860, HY, 0.062, 0.064, 0.086, head_w),
        (1.884, HY + 0.008, 0.038, 0.034, 0.058, head_w),
    ]
    b.loft([Ring((0, y, z), prof(12, rx, rf, rb, 2.0, face_mod(z)), w) for z, y, rx, rf, rb, w in head],
           R_HEAD, cap_end=True, cap_point=Vector((0, HY + 0.022, 1.897)), v_range=(0.0, 0.86), cap_rect=(0, 182, 64, 192))
    # the knot: the stocking's slack gathered and tied off at the crown, a squat
    # puckered bunch (ten irregular folds, wider than tall) with the cut end
    # flopped over toward the back: cloth, not a horn
    def pucker(r, k, rot=0.0):
        pts = prof(10, r, r, r, 2.0, rot=rot)
        return [(x * (1.0 + (0.22 if (j + k) % 2 else -0.12)), y * (1.0 + (0.22 if (j + k) % 2 else -0.12))) for j, (x, y) in enumerate(pts)]
    kc = (0, HY + 0.026, 1.889)
    b.loft([
        Ring((kc[0], kc[1], kc[2] - 0.004), pucker(0.022, 0), head_w),
        Ring((kc[0], kc[1] + 0.002, kc[2] + 0.010), pucker(0.019, 1, 0.2), head_w),
        Ring((kc[0], kc[1] + 0.004, kc[2] + 0.019), pucker(0.013, 0, 0.4), head_w),
    ], (40, 186, 64, 192), cap_end=True, cap_point=Vector((0, kc[1] + 0.006, kc[2] + 0.024)))
    # the tied-off end: a short flat flap lying back over the crown
    b.ribbon([(0.003, kc[1] + 0.008, kc[2] + 0.020), (0.006, kc[1] + 0.026, kc[2] + 0.017), (0.008, kc[1] + 0.040, kc[2] + 0.006)],
             [(0, 0.2, 1), (0, 0.5, 1), (0, 0.9, 0.6)], 0.016, 0.003, head_w, (40, 186, 64, 192))

    # --- left arm (mirrored): sleeve, cuff turned in, gloved hand, thumb ---
    m0 = b.mark()
    arm = [
        # centre, lateral radius, front, back, weights
        ((0.150, 0.000, 1.505), 0.050, 0.052, 0.052, {'clavicle_l': 0.5, 'upperarm_l': 0.5}),
        ((0.204, -0.004, 1.497), 0.058, 0.062, 0.064, {'upperarm_l': 0.85, 'clavicle_l': 0.15}),
        ((0.226, -0.009, 1.400), 0.053, 0.056, 0.057, {'upperarm_l': 1.0}),
        ((0.244, -0.013, 1.270), 0.049, 0.052, 0.052, {'upperarm_l': 1.0}),
        ((0.253, -0.016, 1.180), 0.046, 0.050, 0.049, {'upperarm_l': 0.5, 'lowerarm_l': 0.5}),
        ((0.264, -0.022, 1.030), 0.044, 0.047, 0.045, {'lowerarm_l': 1.0}),
        ((0.275, -0.029, 0.888), 0.048, 0.051, 0.049, {'lowerarm_l': 0.8, 'hand_l': 0.2}),
        ((0.275, -0.029, 0.896), 0.036, 0.038, 0.036, {'lowerarm_l': 0.8, 'hand_l': 0.2}),
    ]
    rs = []
    for i, (c, ra, rf, rb, w) in enumerate(arm):
        d = Vector(arm[min(i + 1, len(arm) - 2)][0]) - Vector(arm[max(i - 1, 0)][0]) if i < len(arm) - 1 else Vector(arm[-2][0]) - Vector(arm[-3][0])
        a, bb = frame_for(d, FRONT)
        rs.append(Ring(c, prof(8, ra, rf, rb, 2.2), w, a, bb))
    b.loft(rs, R_SLEEVE, v_range=(1.0, 0.04))
    # gloved hand, hanging relaxed: the palm faces the thigh but is turned ~55 degrees
    # toward the back, so from the front it shows the back of the hand and the knuckle
    # line, not an edge. A palm block, four fingers slightly apart and curled in, the
    # index a little forward, and a thumb lying along the front. Leather: the joints
    # catch light, the gaps between fingers stay dark.
    hw = {'hand_l': 1.0}
    turn = math.radians(55)
    HA = Vector((math.cos(turn), -math.sin(turn), 0))    # out of the back of the hand: outward and a little forward
    HB = Vector((math.sin(turn), math.cos(turn), 0))     # across the knuckles: -HB is the index side (in and forward)
    wc = Vector((0.276, -0.030, 0.900))
    palm = [
        (0.000, 0.016, 0.026),
        (0.040, 0.020, 0.040),
        (0.090, 0.019, 0.043),
        (0.112, 0.016, 0.041),
    ]
    pr = []
    for dz, ta, tb in palm:
        pr.append(Ring(wc - UP * dz, [(x * ta / 0.02, y * tb / 0.04) for x, y in prof(8, 0.02, 0.04, 0.04, 2.6)], hw, HA, HB))
    b.loft(pr, R_GLOVE, cap_end=True, v_range=(1.0, 0.45))
    # fingers from the knuckle line: (offset across the knuckles, length, radius, curl)
    for k, (off, ln, r, curl) in enumerate(((-0.027, 0.062, 0.0112, 0.42), (-0.009, 0.068, 0.0115, 0.46), (0.009, 0.064, 0.0112, 0.50), (0.026, 0.052, 0.0102, 0.55))):
        base = wc - UP * 0.104 + HB * off
        pts = []
        n = 3
        for i in range(n + 1):
            t = i / n
            a = curl * t * t
            # the finger hangs down and curls in toward the palm side (-HA)
            pts.append(base - UP * ln * t * math.cos(a) - HA * ln * t * math.sin(a) * 0.9 - HB * (0.003 * t if off < 0 else -0.002 * t))
        fr = []
        for i, c in enumerate(pts):
            d = pts[min(i + 1, n)] - pts[max(i - 1, 0)]
            aa, bb = frame_for(d, HB)
            rr = r * (1.0 - 0.18 * i / n)
            fr.append(Ring(c, prof(4, rr, rr * 1.05, rr, 2.0, rot=math.pi / 4), hw, aa, bb))
        b.loft(fr, (64 + k * 6, 128, 68 + k * 6, 146), cap_end=True)
    # the thumb: from the heel of the palm on the front side, lying forward and down
    tb0 = wc - UP * 0.032 - HB * 0.036 - HA * 0.006
    thumb = [tb0, tb0 + Vector((-0.004, -0.014, -0.030)), tb0 + Vector((-0.008, -0.018, -0.060)), tb0 + Vector((-0.012, -0.016, -0.080))]
    tr = []
    for i, c in enumerate(thumb):
        d = thumb[min(i + 1, 3)] - thumb[max(i - 1, 0)]
        a, bb = frame_for(d, FRONT)
        r = (0.0135, 0.012, 0.0105, 0.009)[i]
        tr.append(Ring(c, prof(5, r, r, r, 2.0), hw, a, bb))
    b.loft(tr, (64, 128, 72, 140), cap_end=True)

    # --- left leg and shoe (mirrored) ---
    leg = [
        ((0.092, 0.000, 0.640), 0.066, 0.066, 0.070, {'thigh_l': 1.0}),
        ((0.095, -0.004, 0.520), 0.058, 0.060, 0.062, {'thigh_l': 0.5, 'calf_l': 0.5}),
        ((0.097, 0.002, 0.380), 0.054, 0.052, 0.063, {'calf_l': 1.0}),
        ((0.099, 0.008, 0.210), 0.043, 0.043, 0.046, {'calf_l': 1.0}),
        ((0.100, 0.010, 0.120), 0.044, 0.049, 0.047, {'calf_l': 0.5, 'foot_l': 0.5}),
        ((0.100, 0.010, 0.100), 0.040, 0.046, 0.044, {'calf_l': 0.5, 'foot_l': 0.5}),
    ]
    b.loft([Ring(c, prof(8, ra, rf, rb, 2.0), w) for c, ra, rf, rb, w in leg], R_TROUSER, v_range=(1.0, 0.0))
    splay = math.radians(7)

    def shoe_ring(yf, w, h, weights):
        # around the shoe: sole edge, welt, up the side, over the top
        pts = [(-w, 0.0), (w, 0.0), (w * 1.02, h * 0.22), (w * 0.9, h * 0.7), (w * 0.45, h), (-w * 0.45, h), (-w * 0.9, h * 0.7), (-w * 1.02, h * 0.22)]
        c = Vector((0.100 + yf * math.sin(splay), 0.010 - yf * math.cos(splay), 0.0))
        d = Vector((math.sin(splay), -math.cos(splay), 0))
        a = UP.cross(d).normalized()
        return Ring(c, [(p[0], p[1]) for p in pts], weights, a, UP)
    fw = {'foot_l': 1.0}
    shoe = [
        shoe_ring(-0.072, 0.036, 0.070, fw),
        shoe_ring(-0.050, 0.043, 0.094, fw),
        shoe_ring(0.020, 0.048, 0.090, fw),
        shoe_ring(0.085, 0.050, 0.062, {'foot_l': 0.6, 'ball_l': 0.4}),
        shoe_ring(0.150, 0.048, 0.048, {'ball_l': 1.0}),
        shoe_ring(0.188, 0.036, 0.034, {'ball_l': 1.0}),
    ]
    b.loft(shoe, R_SHOE, cap_start=True, cap_end=True, smooth=True, cap_rect=(64, 160, 72, 168))
    b.mirror_from(*m0)


# ---------------------------------------------------------------------------
# the rig: CRT housings, straps, buckles, battery
# ---------------------------------------------------------------------------

def crt(b, sign, scale, zc, f0):
    """A CRT housing on the chest (sign 1, facing -Y) or the back (sign -1, facing +Y)."""
    d = Vector((0, -sign, 0))
    a = UP.cross(d).normalized()
    w = {'spine_03': 1.0}
    s = scale
    spec = [
        (0.000, 0.30, 0.23, 0.030),
        (0.055, 0.37, 0.285, 0.030),
        (0.133, 0.40, 0.310, 0.022),
        (0.141, 0.40, 0.310, 0.022),
        (0.141, 0.335, 0.245, 0.012),
        (0.131, 0.335, 0.245, 0.012),
    ]
    rings = []
    for df, ww, hh, c in spec:
        cen = Vector((0, 0, zc)) + d * (f0 + df * s)
        rings.append(Ring(cen, rect(ww * s, hh * s, c * s), w, a, UP))
    b.loft(rings, R_HOUSING, cap_start=True, smooth=False, v_list=[0.0, 0.28, 0.6, 0.65, 0.86, 0.95], cap_rect=(128, 128, 160, 152))
    # knob and a power switch on the bottom rail of the bezel
    front = f0 + 0.141 * s
    kx = 0.135 * s
    b.box(Vector((kx * (1 if sign > 0 else -1), 0, zc - 0.135 * s)) + d * (front + 0.008), (0.026 * s, 0.016, 0.022 * s), w, (200, 72, 208, 80))
    b.box(Vector((-0.1 * s * (1 if sign > 0 else -1), 0, zc - 0.137 * s)) + d * (front + 0.004), (0.04 * s, 0.008, 0.012 * s), w, (200, 72, 208, 80))
    return front


def screen(name, sign, scale, zc, front, gain_note):
    """The glass: a 6x4 grid domed outward, UV 0..1 (the runtime maps it onto its share of the static)."""
    b = ck.Builder()
    d = Vector((0, -sign, 0))
    a = UP.cross(d).normalized()
    W, H = 0.335 * scale, 0.245 * scale
    NX, NY = 6, 4
    ids = []
    w = {'spine_03': 1.0}
    for iy in range(NY + 1):
        row = []
        for ix in range(NX + 1):
            u, v = ix / NX, iy / NY
            x, y = (u - 0.5) * W, (v - 0.5) * H
            bul = 0.008 * scale * (1 - (2 * u - 1) ** 2 * 0.7) * (1 - (2 * v - 1) ** 2 * 0.7)
            p = Vector((0, 0, zc)) + a * x + UP * y + d * (front - 0.010 * scale + bul)
            row.append((b.vert(p, w), (u, v)))
        ids.append(row)
    for iy in range(NY):
        for ix in range(NX):
            q = [ids[iy][ix], ids[iy][ix + 1], ids[iy + 1][ix + 1], ids[iy + 1][ix]]
            b.face([k for k, _ in q], [uv for _, uv in q], True)
    ob = b.to_object(name)
    # face the right way: the normal of the first face must point along d
    me = ob.data
    if me.polygons[0].normal.dot(d) < 0:
        for p in me.polygons:
            p.flip()
    return ob


def build_rig(b):
    zc_f, zc_b = 1.355, 1.372
    front = crt(b, 1, 1.0, zc_f, 0.092)
    back = crt(b, -1, 0.86, zc_b, 0.098)
    sw = lambda p: {'spine_03': 1.0}

    def strap_w(p):
        if p.z > 1.53 and abs(p.x) > 0.08:
            return wsum({'spine_03': 0.6}, sided('clavicle', 0.4, p))
        return {'spine_03': 1.0}

    m0 = b.mark()
    # shoulder strap (left; mirrored): from the top of the chest box, over the shoulder,
    # down to the top of the back box
    path = [(0.112, -0.170, 1.500), (0.115, -0.112, 1.534), (0.118, -0.062, 1.572), (0.120, -0.005, 1.592), (0.120, 0.055, 1.583), (0.118, 0.103, 1.548), (0.114, 0.128, 1.505), (0.112, 0.140, 1.488)]
    nrm = [(Vector(p) - Vector((0, 0, 1.40))).normalized() for p in path]
    b.ribbon(path, nrm, 0.042, 0.007, strap_w, R_STRAP)
    # a slide buckle on the front run
    p0, p1 = Vector(path[1]), Vector(path[2])
    t = (p1 - p0).normalized()
    n = (Vector(nrm[1]) + Vector(nrm[2])).normalized()
    sdv = t.cross(n).normalized()
    R = Matrix((sdv, t, n)).transposed()
    b.box((p0 + p1) / 2 + n * 0.008, (0.054, 0.034, 0.008), strap_w, R_METAL, rot=R)
    # side strap: from the box's flank back to the cinch strap
    side = [(0.196, -0.170, 1.300), (0.180, -0.110, 1.262), (0.160, -0.060, 1.232)]
    snrm = [(1, -0.3, 0.2), (1, -0.5, 0.1), (1, -0.4, 0.0)]
    b.ribbon(side, snrm, 0.03, 0.006, sw, R_STRAP)
    b.mirror_from(*m0)

    # cinch strap round the torso, just under the chest box, buckled on the right side
    def band(rx, rf, rb, z0, z1):
        cw = lambda p: {'spine_02': 0.5, 'spine_03': 0.5}
        o = prof(16, rx + 0.008, rf + 0.008, rb + 0.008, 2.2)
        i = prof(16, rx, rf, rb, 2.2)
        rs = [Ring((0, 0, z0), o, cw), Ring((0, 0, z1), o, cw), Ring((0, 0, z1), i, cw), Ring((0, 0, z0), i, cw), Ring((0, 0, z0), o, cw)]
        b.loft(rs, R_STRAP, v_list=[0.1, 0.9, 1.0, 1.0, 0.0], smooth=False)
    band(0.163, 0.099, 0.097, 1.210, 1.248)
    b.box((-0.150, -0.070, 1.229), (0.012, 0.05, 0.05), sw, R_METAL, rot=Matrix.Rotation(math.radians(-38), 3, 'Z'))

    # battery pack on the right hip, hooked on a belt clip, its lead running up to the box
    hip = lambda p: {'pelvis': 0.6, 'spine_01': 0.4}
    b.box((-0.183, -0.040, 1.085), (0.048, 0.085, 0.120), hip, R_BATTERY, rot=Matrix.Rotation(math.radians(-14), 3, 'Z'))
    b.box((-0.170, -0.040, 1.155), (0.020, 0.030, 0.030), hip, R_METAL)
    lead = [(-0.188, -0.060, 1.146), (-0.196, -0.090, 1.170), (-0.190, -0.130, 1.188), (-0.160, -0.170, 1.205), (-0.130, -0.185, 1.215)]
    lnrm = [(-1, -0.4, 0)] * len(lead)
    b.ribbon(lead, lnrm, 0.009, 0.008, lambda p: {'spine_01': 0.5, 'spine_02': 0.3, 'spine_03': 0.2}, (200, 64, 204, 72))
    return front, back, zc_f, zc_b


# ---------------------------------------------------------------------------
# texture
# ---------------------------------------------------------------------------

def paint(path):
    P = ck.Painter(256, seed=7)
    # coat: near-black wool, cold; hem darker and dirtier; seams; the front opening
    P.fill(R_COAT, '#24252a')
    P.noise(R_COAT, 9, 0.10)
    P.noise(R_COAT, 3, 0.10)
    P.speckle(R_COAT, 0.18, 0.22)
    P.vstreaks(R_COAT, 0.22, width=2, density=0.55)
    reg = P.region(R_COAT)
    H, W = reg.shape[:2]
    for x in (W // 4, 3 * W // 4):
        P.vline(R_COAT, x, 0.55, 1)
    P.vline(R_COAT, W // 2, 0.35, 1, 0, 112)
    P.vline(R_COAT, W // 2 + 1, 1.25, 1, 0, 112)
    for y in (20, 44, 68, 92):  # buttons under the lap (only their bumps catch light)
        P.rect_mul(R_COAT, W // 2 + 2, y, W // 2 + 4, y + 2, 1.5)
    P.vline(R_COAT, 0, 0.45, 1, 0, 34)  # back vent
    P.vline(R_COAT, W - 1, 0.45, 1, 0, 34)
    # pocket flaps on both hips (left at u .375, right at .625)
    for cx in (int(W * 0.36), int(W * 0.64)):
        P.rect_mul(R_COAT, cx - 8, 56, cx + 8, 58, 0.55)
        P.rect_mul(R_COAT, cx - 8, 58, cx + 8, 60, 1.18)
    # hem: wet and dirty, a tide line, splashes
    for y in range(0, 14):
        P.hline(R_COAT, y, 0.72 + 0.02 * y)
    P.hline(R_COAT, 13, 1.25)
    for _ in range(40):
        P.blob(R_COAT, P.rng.integers(0, W), P.rng.integers(0, 20), P.rng.uniform(0.6, 2.2), P.rng.uniform(0.6, 3), P.rng.uniform(0.6, 1.3))
    # shoulders worn shiny where the straps rub
    for cx in (int(W * 0.18), int(W * 0.82)):
        P.blob(R_COAT, cx, H - 4, 6, 4, 1.25)
    # a pale salt-stain bloom on the back, a darker damp patch on the front
    P.blob(R_COAT, 10, 70, 8, 10, 1.15, soft=0.8)
    P.blob(R_COAT, 70, 40, 9, 12, 0.85, soft=0.8)

    # sleeves: same wool; cuffs frayed and shiny; elbow creases
    P.fill(R_SLEEVE, '#24252a')
    P.noise(R_SLEEVE, 7, 0.10)
    P.speckle(R_SLEEVE, 0.18, 0.22)
    P.vstreaks(R_SLEEVE, 0.18, width=2, density=0.5, taper=False)
    sr = P.region(R_SLEEVE)
    for y in range(0, 6):
        P.hline(R_SLEEVE, y, 1.2 - 0.03 * y)
    P.hline(R_SLEEVE, 6, 0.6)
    for y in (44, 47, 51):  # elbow creases
        P.hline(R_SLEEVE, y, 0.75, 1, 20, 44)
    P.vline(R_SLEEVE, 0, 0.6)  # inseam

    # collar: the same wool, a felt undercollar, the rim worn
    P.fill(R_COLLAR, '#222327')
    P.noise(R_COLLAR, 5, 0.1)
    P.speckle(R_COLLAR, 0.2, 0.2)
    P.rect_mul(R_COLLAR, 0, 18, 64, 21, 1.35)  # the rim catches the tube
    P.rect_mul(R_COLLAR, 0, 21, 64, 32, 0.7)   # inside, darker

    # head: the stocking. Darkest value on the figure. Knit wales, a seam down the front
    # and back, the nylon stretched (a touch lighter, thinner) over brow, nose bridge and
    # cheekbones; pulled lines gathering up to the knot. No eyes, no band.
    P.fill(R_HEAD, '#18191c')
    hr = P.region(R_HEAD)
    Hh, Wh = hr.shape[:2]
    for x in range(Wh):
        if x % 2:
            P.vline(R_HEAD, x, 1.1)
    P.speckle(R_HEAD, 0.25, 0.18)
    P.noise(R_HEAD, 6, 0.08)
    fx = Wh // 2  # u = 0.5: the face's centre column
    P.vline(R_HEAD, fx, 0.7, 1, 8, Hh)
    P.vline(R_HEAD, 0, 0.7, 1, 8, Hh)
    P.vline(R_HEAD, Wh - 1, 0.7, 1, 8, Hh)
    # v of the head rows (loft v 0..0.86 over z 1.55..1.884, by arc length): eye ~0.52, brow ~0.6, nose ~0.45
    def vy(v):
        return int(v * Hh)
    # nylon stretched thin over the high points goes grey (the face under it shows
    # through): a hard-edged brow bar, the bridge and tip of the nose, cheekbones,
    # the point of the chin. Under-lit by the chest screen these are what read.
    for sx in (-1, 1):
        P.blob(R_HEAD, fx + sx * 5, vy(0.60), 4.2, 1.4, 1.8, soft=0.5)
    P.blob(R_HEAD, fx, vy(0.47), 1.1, 4.5, 1.7, soft=0.5)
    P.blob(R_HEAD, fx, vy(0.40), 2.2, 1.6, 2.4, soft=0.3)
    P.blob(R_HEAD, fx, vy(0.205), 4.0, 2.0, 1.8, soft=0.4)
    for sx in (-1, 1):
        P.blob(R_HEAD, fx + sx * 8, vy(0.445), 3.5, 1.6, 2.0, soft=0.35)
        # eye sockets: the cloth sinks into them, dark hollows (shape only, no holes)
        P.blob(R_HEAD, fx + sx * 5, vy(0.53), 3.2, 1.8, 0.5, soft=0.5)
        # hollow of the cheek under the bone, the mouth a flat dark seam
        P.blob(R_HEAD, fx + sx * 7, vy(0.36), 2.5, 2.0, 0.7, soft=0.6)
        # pull lines: the nylon dragged from the cheekbones and temples up and back
        # to the knot, pale ridges with dark folds beside them
        for k in range(7):
            x = fx + sx * (9 + k)
            y = vy(0.50) + k * 3
            P.rect_mul(R_HEAD, x, y, x + 1, y + 3, 1.45)
            P.rect_mul(R_HEAD, x + sx, y, x + sx + 1, y + 3, 0.65)
    P.rect_mul(R_HEAD, fx - 3, vy(0.315), fx + 4, vy(0.315) + 1, 0.55)
    # under the jaw and down the neck: plain knit, a ladder run down one side
    P.vline(R_HEAD, fx + 11, 0.62, 1, vy(0.1), vy(0.5))
    P.vline(R_HEAD, fx + 12, 1.35, 1, vy(0.1), vy(0.5))
    # crown gathered: radial pucker folds converging on the knot, pale ridge / dark fold
    for x in range(0, Wh, 4):
        P.rect_mul(R_HEAD, x, vy(0.76), x + 1, Hh, 1.4)
        P.rect_mul(R_HEAD, x + 1, vy(0.8), x + 2, Hh, 0.6)

    # the knot's cloth (u 40..64, v 186..192 of the atlas): folds, pale ridges
    for x in range(40, 64, 3):
        P.rect_mul((0, 0, 256, 256), x, 186, x + 1, 192, 1.5)
    # gloves: black leather, knuckle creases, worn sheen; the finger strips (x 64..88,
    # y 0..18 of the region) carry joint creases and a shine on each knuckle
    P.fill(R_GLOVE, '#1d1c1b')
    P.noise(R_GLOVE, 4, 0.12)
    for y in (14, 18):
        P.hline(R_GLOVE, y, 0.7)
    P.blob(R_GLOVE, 16, 22, 6, 3, 1.35)
    for k in range(4):
        x0 = k * 6
        P.rect_mul(R_GLOVE, x0, 6, x0 + 4, 7, 0.55)
        P.rect_mul(R_GLOVE, x0, 12, x0 + 4, 13, 0.55)
        P.rect_mul(R_GLOVE, x0 + 1, 15, x0 + 3, 17, 1.6)
    # trousers: charcoal, wet and muddy toward the hem
    P.fill(R_TROUSER, '#26262a')
    P.noise(R_TROUSER, 5, 0.1)
    P.vstreaks(R_TROUSER, 0.15, density=0.4)
    for y in range(0, 16):
        P.hline(R_TROUSER, y, 0.75 + y * 0.015)
    for _ in range(25):
        P.blob(R_TROUSER, P.rng.integers(0, 32), P.rng.integers(0, 18), 1.2, 2, 0.7)
    # shoes: black leather, scuffed toes, a grey sole edge
    P.fill(R_SHOE, '#141313')
    P.noise(R_SHOE, 4, 0.15)
    sh = P.region(R_SHOE)
    P.rect_set(R_SHOE, 0, 0, 32, 32, '#151414')
    P.noise(R_SHOE, 3, 0.18)
    P.rect_mul(R_SHOE, 4, 0, 28, 3, 2.4)  # the welt, scuffed grey
    P.blob(R_SHOE, 16, 26, 6, 3, 1.5)
    P.fill(R_CAP, '#0c0c0d')

    # housing: nicotine-beige plastic, grimed; vents on the flanks; the bezel lighter,
    # a dead label and a dull red power lamp
    P.fill(R_HOUSING, '#5a5244')
    P.noise(R_HOUSING, 12, 0.07)
    P.noise(R_HOUSING, 4, 0.04)
    P.speckle(R_HOUSING, 0.12, 0.25)
    hreg = P.region(R_HOUSING)
    HH, HW = hreg.shape[:2]
    def hv(v):
        return int(v * HH)
    # back end: dark, greasy where it rides the coat
    for y in range(hv(0.0), hv(0.28)):
        P.hline(R_HOUSING, y, 0.55 + 0.3 * (y / hv(0.28)))
    # flank vents: the 8-point ring runs bottom, right side, top, left side;
    # columns u in [0.25, 0.375] and [0.75, 0.875] are the flanks
    for u0 in (0.25, 0.75):
        x0 = int(u0 * HW) + 3
        for k in range(5):
            y = hv(0.32) + k * 6
            P.rect_mul(R_HOUSING, x0, y, x0 + 10, y + 2, 0.35)
    # flanks and underside in shade: the plastic is moulded darker at the sides and the
    # grime collects there, so from the side the box reads as a deep object with a
    # lit top and a dark flank, not a pale cardboard slab
    for u0 in (0.25, 0.75):
        P.rect_mul(R_HOUSING, int(u0 * HW), hv(0.28), int((u0 + 0.125) * HW), hv(0.65), 0.66)
    P.rect_mul(R_HOUSING, 0, hv(0.28), int(0.125 * HW), hv(0.65), 0.58)
    for u0 in (0.125, 0.375, 0.625, 0.875):  # chamfers between: half way
        P.rect_mul(R_HOUSING, int(u0 * HW), hv(0.28), int((u0 + 0.125) * HW), hv(0.65), 0.85)
    # top face: dust settled, lighter; drips of grime down the front
    P.rect_mul(R_HOUSING, int(0.5 * HW), hv(0.28), int(0.625 * HW), hv(0.6), 1.18)
    # bezel ring (v 0.65..0.86): a lighter plastic with a moulded edge
    P.rect_mul(R_HOUSING, 0, hv(0.65), HW, hv(0.86), 1.22)
    P.hline(R_HOUSING, hv(0.65), 1.3, 2)
    P.hline(R_HOUSING, hv(0.85), 0.6, 2)
    # bottom rail of the bezel (u 0..0.125 of the ring = bottom edge): a label and a lamp
    lx0 = int(0.02 * HW)
    P.rect_set(R_HOUSING, lx0, hv(0.70), lx0 + 10, hv(0.74), '#2a2620')
    P.rect_set(R_HOUSING, lx0 + 2, hv(0.715), lx0 + 8, hv(0.725), '#8a8070')
    P.rect_set(R_HOUSING, int(0.1 * HW), hv(0.72), int(0.1 * HW) + 2, hv(0.72) + 2, '#7a1a12')
    # recess wall: black
    P.rect_mul(R_HOUSING, 0, hv(0.86), HW, HH, 0.25)
    # grime: fingerprints, a dark smear, chipped corners
    for _ in range(30):
        P.blob(R_HOUSING, P.rng.integers(0, HW), P.rng.integers(hv(0.3), hv(0.86)), P.rng.uniform(1, 3), P.rng.uniform(1, 3), P.rng.uniform(0.6, 0.9))
    for x in range(0, HW, 16):
        P.drip(R_HOUSING, x + int(P.rng.integers(0, 8)), hv(0.62), int(P.rng.integers(4, 14)), 0.7)
    for u in (0.125, 0.375, 0.625, 0.875):  # chamfer edges worn pale
        P.vline(R_HOUSING, int(u * HW), 1.15, 1, hv(0.28), hv(0.65))
    # back plate (cap)
    P.rect_mul(R_HOUSING, 0, 0, 32, 24, 0.6)

    # webbing: olive, woven ribs along the strap, frayed darker edges, stitching
    P.fill(R_STRAP, '#4a4836')
    sr = P.region(R_STRAP)
    SH, SW = sr.shape[:2]
    for y in range(SH):
        if y % 2:
            P.hline(R_STRAP, y, 0.86)
    P.noise(R_STRAP, 5, 0.12)
    # u across the strap's 4 sides: [0, .25] underside, [.25, .5] edge, [.5, .75] top, [.75, 1] edge
    P.rect_mul(R_STRAP, 0, 0, SW // 4, SH, 0.6)
    for x in (SW // 2 + 1, 3 * SW // 4 - 2):
        for y in range(0, SH, 3):
            P.rect_mul(R_STRAP, x, y, x + 1, y + 1, 1.4)
    P.rect_mul(R_STRAP, SW // 4, 0, SW // 2, SH, 0.75)
    P.rect_mul(R_STRAP, 3 * SW // 4, 0, SW, SH, 0.75)
    for _ in range(12):
        P.blob(R_STRAP, P.rng.integers(0, SW), P.rng.integers(0, SH), 2, 3, 0.7)

    # metal: dull steel with rust
    P.fill(R_METAL, '#6c6a62')
    P.noise(R_METAL, 3, 0.2)
    for _ in range(10):
        P.blob(R_METAL, P.rng.integers(0, 64), P.rng.integers(0, 32), 2, 2, 0.8, col='#5a3420')
    P.rect_set(R_METAL, 0, 0, 16, 32, '#141414')  # the lead and switch: black rubber
    P.noise((192, 64, 208, 96), 2, 0.2)
    # battery: dark plastic, a faded yellow warning label
    P.fill(R_BATTERY, '#2a2824')
    P.noise(R_BATTERY, 4, 0.12)
    P.rect_set(R_BATTERY, 18, 10, 46, 22, '#6e6232')
    P.rect_mul(R_BATTERY, 20, 14, 44, 16, 0.45)
    P.speckle(R_BATTERY, 0.2, 0.3)
    P.posterize(48)
    return P.save(path, 'T_SuitedFigure_D')


# ---------------------------------------------------------------------------
# prelit light for the web build (PS1-style baked vertex light)
# ---------------------------------------------------------------------------

def bake_screen_light(ob, zc, front):
    """
    `_ps1baked` (linear RGB, a fraction of albedo): the chest screen's cold under-glow
    on the coat front, jaw underside, neck and gloves, plus a faint cold rim from a light
    behind and above on shoulders and crown. The game scales it with the screen's
    flicker and the player's distance (setFigureGlow). Computed in the authored pose.
    """
    me = ob.data
    at = me.attributes.get('_ps1baked') or me.attributes.new('_ps1baked', 'FLOAT_VECTOR', 'POINT')
    E = Vector((0, -(front + 0.055), zc - 0.03))
    for i, v in enumerate(me.vertices):
        p = v.co
        n = v.normal
        dv = E - p
        d2 = dv.length_squared
        d = math.sqrt(d2)
        facing = max(0.0, (dv.dot(n) / d + 0.35) / 1.35)
        fwd = -p.y  # forward of the body's centre
        frontk = min(1.0, max(0.0, (fwd + 0.02) / 0.12))
        glow = min(3.5, (0.2 * facing * frontk) / (d2 + 0.05))
        head = p.z > 1.66
        if head:
            if p.z > 1.69:
                # under-lit from the glass, like a face over a torch: the planes that look
                # down at it (under the jaw, nose and brow, the cheekbones' undersides) take
                # the most; the face's front planes a low, cold key so brow, cheekbones and
                # nose read as form through the nylon; the sides and back of the skull none
                down = min(1.0, max(0.0, (-n.z - 0.1) / 0.45))
                fwdn = min(1.0, max(0.0, (-n.y - 0.25) / 0.6))
                onface = min(1.0, max(0.0, (-(p.y - HEAD_Y) - 0.035) / 0.04))
                glow *= 4.2 * down + 3.4 * fwdn * onface
            else:
                glow *= 1.6
        else:
            # the glass throws its light forward: faces turned sideways (the coat's
            # flanks beside the box) take a quarter, so from the side the figure stays dark
            glow *= 0.25 + 0.75 * min(1.0, max(0.0, -n.y))
        # the housing itself would otherwise glow: it sits behind its own glass
        if fwd > front - 0.02:
            glow *= 0.25
        up = max(0.0, n.z)
        side = max(0.0, abs(n.x) - 0.55) / 0.45
        backn = max(0.0, n.y)
        high = min(1.0, max(0.0, (p.z - 1.25) / 0.2))
        if head:
            # the tube hangs behind and above: the crown, the back of the skull and the
            # outline of the balaclava catch a faint cold edge, so up close the head
            # stays a readable shape against the red lamp at the far end (the folds of
            # the nylon pick it up on their upper faces). The face's front planes stay
            # the darkest thing on the figure.
            rim = high * (1.8 * up * up + 1.8 * side + 1.5 * backn)
            if n.y < -0.3 and p.z < 1.84:
                rim *= 0.25
        else:
            # side faces only as far as they turn toward the tube behind: a pure side
            # plane takes a third (seen from the side the coat read as lit flat card)
            rim = high * (0.9 * up * up + 0.6 * side * (0.35 + 0.65 * backn) + 0.35 * backn)
        # the CRT housings: their flanks take no side rim (they read as pale card from
        # the side); the dust on their tops still catches the tube
        in_box = abs(p.x) < 0.215 and ((-p.y > 0.106 and abs(p.z - zc) < 0.17) or (p.y > 0.108 and abs(p.z - (zc + 0.017)) < 0.15))
        if in_box:
            rim = high * 0.6 * up * up
        at.data[i].vector = (glow * 0.62 + rim * 0.42, glow * 0.8 + rim * 0.62, glow * 0.95 + rim * 0.58)


# ---------------------------------------------------------------------------
# idle: almost nothing. A very slow breath; the head stays cocked, listening,
# and once in the loop it tilts a few degrees further and settles back.
# The head bone itself is left to the scene (testRoom turns it now and then).
# ---------------------------------------------------------------------------

HEAD_Y = -0.018  # the skull's centre line (build_body's HY)
A_POSE = 34.0  # degrees the arms are raised for the rest (bind) pose


def idle_pose(t):
    br = 0.5 - 0.5 * math.cos(2 * math.pi * t / 6.0)  # 6 s breath, very shallow
    tilt = 0.0
    if 6.0 < t < 10.0:
        k = (t - 6.0) / 4.0
        tilt = math.sin(math.pi * k) ** 2
    rots = [
        ('spine_02', (1, 0, 0), -0.35 * br),
        ('spine_03', (1, 0, 0), -0.3 * br),
        ('clavicle_l', (0, 1, 0), -0.4 * br),
        ('clavicle_r', (0, 1, 0), 0.4 * br),
        # back from the A-pose rest to the arms hanging, held a hand off the coat
        ('upperarm_l', (0, 1, 0), A_POSE),
        ('upperarm_r', (0, 1, 0), -A_POSE),
        # the listening cock of the head
        ('neck_01', (1, 0, 0), 7.0 + 0.3 * br),
        ('neck_01', (0, 1, 0), -8.5 - 2.5 * tilt),
        ('neck_01', (0, 0, 1), -2.0 + 1.0 * tilt),
    ]
    return rots, {}


# ---------------------------------------------------------------------------

def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = 'METRIC'
    sc.unit_settings.scale_length = 1.0

    b = ck.Builder()
    build_body(b)
    zc_f = zc_b = 0
    front, back, zc_f, zc_b = build_rig(b)
    body = b.to_object('SK_SuitedFigure', sharp_angle=55)
    scr_f = screen('screen_front', 1, 1.0, zc_f, front, 1.0)
    scr_b = screen('screen_back', -1, 0.86, zc_b, back, 0.85)

    tex_path = os.path.join(ROOT, 'art/textures/T_SuitedFigure_D.png')
    img = paint(tex_path)
    mat = ck.make_material('M_SuitedFigure', img)
    body.data.materials.append(mat)
    for o, nm in ((scr_f, 'M_Screen_Front'), (scr_b, 'M_Screen_Back')):
        o.data.materials.append(ck.make_material(nm, None, (0, 0, 0, 1), emission=(0.75, 0.8, 0.82, 1)))
        o.data.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
        for dd in o.data.color_attributes['Col'].data:
            dd.color = (1, 1, 1, 1)

    # baked AO in vertex colour, then a little extra darkness low on the coat
    ck.bake_ao_vertex_colors(body, samples=48, distance=0.3, strength=0.85, lift=0.1)
    ck.multiply_vertex_colors(body, lambda co, n: 0.6 + 0.4 * min(1.0, max(0.0, co.z / 1.0)) ** 0.5)
    bake_screen_light(body, zc_f, front)

    ao = ck.make_armature(BONES)
    ck.bind([body, scr_f, scr_b], ao)
    # authored with the arms hanging: make the rest pose an A-pose like the Mannequin
    ck.rebind_rest(ao, [body, scr_f, scr_b], [('upperarm_l', (0, 1, 0), -A_POSE), ('upperarm_r', (0, 1, 0), A_POSE)])
    ck.key_idle(ao, 'A_SuitedFigure_Idle', 12.0, 30, idle_pose, step=3, skip=('head',))

    tris = ck.tri_count(body) + ck.tri_count(scr_f) + ck.tri_count(scr_b)
    print(f'[{NAME}] triangles: body {ck.tri_count(body)}, screens {ck.tri_count(scr_f) + ck.tri_count(scr_b)}, total {tris}')

    objs = [ao, body, scr_f, scr_b]
    os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
    ck.export_glb(os.path.join(ROOT, 'public/assets/models/suited_figure.glb'), objs)
    ck.export_fbx_unreal(os.path.join(ROOT, 'art/export/unreal/SK_SuitedFigure.fbx'), objs)
    if 'no-previews' not in FLAGS:
        sc.frame_set(0)
        ck.render_turnaround(1.15, 1.9, os.path.join(ROOT, 'art/previews/SK_SuitedFigure'), dist=3.6)
    img.filepath = '//../textures/T_SuitedFigure_D.png'
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art/source/SK_SuitedFigure.blend'), relative_remap=True)
    print(f'[{NAME}] done')


main()
