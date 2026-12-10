"""
SK_Peter: Leah's best friend (asset id model.peter).

    <blender python> art/build_peter.py -- [no-previews]

Early thirties, 1.80 m, warm and tired: he works nights at Halcyon Depot 9 charging suits.
A boxy Halcyon depot work jacket (olive-grey canvas, a turned-down cord collar, a faded
reflective band, HALCYON printed across the back) over a grey marl hoodie whose hood
bunches over the collar and whose cuffs and hem show; dark work trousers with a cargo
pocket, brown work boots. Short dark hair, a day of stubble, heavy tired eyes, smile
lines. He wears his suit like every citizen: a CRT housing on the chest and a smaller
one on the back, olive webbing over the shoulders, a cinch strap; a red lanyard round
his neck over the box's top with his Depot 9 badge hanging on its clip over the
screen's corner, and the kids' photo tucked under the left strap.

Meshes (one skeleton): SK_Peter (body, M_Peter), suit (housings, webbing, photo:
M_Peter_Suit), badge (lanyard, clip, card: M_Peter_Badge), screen_front, screen_back
(the runtime's static). Same atlas T_Peter_D for the three cloth materials; each
optional part has its own slot so Unreal can hide it (at home in 1.4 he wears no suit
and the badge is on the fridge: hide suit, badge and both screens).

Writes: art/source/SK_Peter.blend, art/textures/T_Peter_D.png,
art/export/unreal/SK_Peter.fbx, public/assets/models/SK_Peter.glb,
art/previews/SK_Peter_{front,threequarter,side,back}.png, SK_Peter_head_{front,threequarter}.png

Takes: A_Peter_Idle, A_Peter_SitStep (1.4's back step, leaning in on his left elbow),
A_Peter_Talk (a talking beat that starts and ends on the idle).
"""

import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib'))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import charkit as ck  # noqa: E402
import peoplekit as pk  # noqa: E402
import actingtakes as at  # noqa: E402
from charkit import Ring, prof, frame_for, FRONT, UP  # noqa: E402
from peoplekit import (R_TOP, R_SLEEVE, R_COLLAR, R_A, R_B, R_STRAP, R_METAL, R_LANYARD, R_BADGE,  # noqa: E402
                       R_HAIR_LOCK, R_SKIN, R_PANTS, R_BOOT, R_SOLE, R_CAP, R_HOUSING, R2, hexa, mix)

NAME = 'Peter'
FLAGS, KV = ck.parse_args(sys.argv)
smooth, sided, wsum = ck.smooth, ck.sided, ck.wsum

# ---------------------------------------------------------------------------
# proportions
# ---------------------------------------------------------------------------

HEAD = pk.Head(
    chin=1.578, crown=1.778, cy=-0.010, sx=1.06,
    # ART r9 #2: the neck tapers (it was one width from the collar to the jaw: a tube): broad
    # where it meets the shoulders, narrow under the jaw, the jaw's corner standing out over it
    rx=[(-0.7, 1.24), (-0.32, 1.08), (-0.16, 1.01), (-0.06, 1.07), (0.0, 1.10), (0.15, 1.04), (0.45, 1.0), (1.0, 0.99)],
    rf=[(-0.7, 1.04), (0.0, 1.0), (1.0, 1.0)],
    rb=[(-0.7, 1.08), (0.0, 1.02), (1.0, 1.0)],
    sq=[(-0.15, 0.0), (0.0, 0.45), (0.14, 0.32), (0.3, 0.1), (0.5, 0.0)],
    feat={'brow': 1.7, 'glabella': 1.5, 'chin': 1.25, 'jawangle': 1.7, 'cheekbones': 0.8, 'hollows': 1.15,
          'sockets': 1.2, 'upperlip': 0.8, 'lowerlip': 0.9, 'temples': 1.2},
    nose=1.18, nose_w=1.15, ear=1.08, lid_open=0.22,
)

J = dict(
    pelvis=0.97, s1=1.06, s2=1.19, s3=1.33, neck=1.475, head=1.578,
    clav=(0.022, -0.01, 1.455), shoulder=(0.186, 0.0, 1.448), elbow=(0.226, 0.012, 1.148),
    wrist=(0.240, -0.040, 0.905), hand_tip=(0.243, -0.060, 0.72),
    hip=(0.095, 0.0, 0.935), knee=(0.099, -0.006, 0.512), ankle=(0.104, 0.012, 0.095),
    ball=(0.108, -0.10, 0.026), toe=(0.111, -0.170, 0.026),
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



def hairline(a):
    zl = pk._interp(abs(a), [0, 12, 26, 42, 62, 88, 118, 150, 180], [1.646, 1.648, 1.642, 1.632, 1.586, 1.599, 1.540, 1.506, 1.497])
    return HEAD.Z(zl)


HAIR_TOP = HEAD.crown + 0.004


def hair_off(a, s):
    off = pk._interp(s, [0.0, 0.12, 0.3, 0.55, 0.8, 1.0], [0.0006, 0.0045, 0.0075, 0.0095, 0.0095, 0.009])
    if 70 < abs(a) < 130:
        off *= 0.55 + 0.45 * smooth(0.2, 0.6, s)  # short over the ears
    if abs(a) > 130:
        off *= 0.7 + 0.3 * smooth(0.25, 0.6, s)    # tapered at the nape
    if a in pk.COLS and s >= 0.12:
        off += (0.0014, -0.0006, 0.0009, -0.0011)[pk.COLS.index(a) % 4]  # tufts
    return off


# ---------------------------------------------------------------------------
# geometry
# ---------------------------------------------------------------------------

JACKET = [
    (1.528, 0.078, 0.064, 0.066, 1.9),
    (1.512, 0.142, 0.079, 0.083, 1.9),
    (1.488, 0.184, 0.094, 0.096, 2.0),
    (1.456, 0.204, 0.105, 0.103, 2.3),
    (1.410, 0.210, 0.113, 0.105, 2.4),
    (1.330, 0.203, 0.119, 0.106, 2.4),
    (1.230, 0.193, 0.121, 0.104, 2.4),
    (1.120, 0.188, 0.119, 0.105, 2.3),
    (1.000, 0.190, 0.115, 0.109, 2.3),
    (0.905, 0.194, 0.115, 0.113, 2.3),
    (0.872, 0.195, 0.116, 0.114, 2.3),
]


def jacket_mod(z):
    def m(j, t, x, y):
        if z < 1.50 and j == 8:
            y += 0.003  # the zip's placket stands proud
        if 1.40 <= z <= 1.50 and y < 0:
            y -= 0.006  # shoulders rounded forward: a tired man's carriage
        if z < 1.0 and z > 0.88 and j in (5, 11):
            x *= 1.02  # the side pockets' bulk
        return x, y
    return m


def build_body(b):
    tw = pk.torso_w(J)
    # --- jacket: collar seam to the hip, 16 sides; the hem turned in ---
    z, rx, rf, rb, sq = JACKET[-1]
    pk.torso(b, JACKET + [(z + 0.012, rx * 0.94, rf * 0.94, rb * 0.94, sq)], R_TOP, J, mod=jacket_mod)
    # --- hoodie hem below the jacket's, ribbed grey marl ---
    pk.torso(b, [(0.905, 0.186, 0.110, 0.108, 2.3), (0.842, 0.183, 0.108, 0.108, 2.3), (0.852, 0.170, 0.100, 0.100, 2.3)],
             pk.sub(R_A, 0, 0, 1, 0.25), J, v_list=[1.0, 0.1, 0.0])
    # --- hips in the work trousers, from inside the jacket to the crotch ---
    pk.torso(b, [(0.98, 0.168, 0.102, 0.102, 2.2), (0.90, 0.174, 0.104, 0.110, 2.2), (0.83, 0.170, 0.100, 0.108, 2.1), (0.79, 0.132, 0.082, 0.090, 2.0)],
             pk.sub(R_PANTS, 0, 0.75, 1, 1), J, cap_end=True, cap_point=Vector((0, 0, 0.772)))

    # --- the jacket's collar, cord, turned down; the V of the zip open at the throat ---
    cw = lambda p: {'spine_03': 0.6, 'neck_01': 0.4}

    def collar(rx, rf, rb, dz_front, dy=0.0):
        out = []
        for j, (x, y) in enumerate(prof(16, rx, rf, rb, 2.0)):
            d = min(abs(j - 8), 16 - abs(j - 8))
            out.append((x, y, dz_front * max(0.0, 1 - d / 3.0)))
        return out
    # the collar stands off the neck and turns down; its front dips into the open zip so the
    # throat shows between its points (a neck, not a head sat on a tube)
    b.loft([
        Ring((0, 0.004, 1.520), collar(0.076, 0.064, 0.066, 0.0), cw),
        Ring((0, 0.008, 1.552), collar(0.084, 0.070, 0.074, -0.052), cw),
        Ring((0, 0.010, 1.546), collar(0.102, 0.086, 0.088, -0.052), cw),
        Ring((0, 0.008, 1.500), collar(0.134, 0.098, 0.102, -0.026), cw),
    ], R_COLLAR, v_list=[0.0, 0.5, 0.56, 1.0], smooth=False)

    # --- the hoodie: its neckline inside the collar, the hood bunched over the collar
    # at the back, two drawstrings down the front ---
    hw = lambda p: {'spine_03': 0.55, 'neck_01': 0.45}
    b.loft([Ring((0, 0.0, 1.515), prof(12, 0.066, 0.056, 0.060, 2.0), hw), Ring((0, 0.0, 1.545), prof(12, 0.060, 0.052, 0.056, 2.0), hw)],
           pk.sub(R_A, 0, 0.25, 1, 0.4))
    hood = []
    for k, ang in enumerate((62, 85, 110, 140, 180, 220, 250, 275, 298)):
        t = math.radians(ang)
        back = smooth(70, 180, ang if ang <= 180 else 360 - ang)
        r = 0.104 + 0.014 * back
        c = Vector((math.sin(t) * r, -math.cos(t) * r * 0.95 + 0.010, 1.538 - 0.004 * back - 0.014 * back * back))
        hood.append((c, 0.017 + 0.019 * back, 0.012 + 0.013 * back))
    rs = []
    for i, (c, ra, rr) in enumerate(hood):
        d = hood[min(i + 1, len(hood) - 1)][0] - hood[max(i - 1, 0)][0]
        a, bb = frame_for(d, UP)
        rs.append(Ring(c, prof(5, rr, ra, ra * 0.7, 2.0, rot=0.3), hw, a, bb))
    b.loft(rs, pk.sub(R_A, 0, 0.4, 1, 1), cap_start=True, cap_end=True, cap_rect=pk.sub(R_A, 0, 0.4, 0.3, 0.6))
    for sx in (1, -1):
        cord = [(0.022 * sx, -0.066, 1.512), (0.029 * sx, -0.090, 1.42)]
        b.ribbon(cord, [(0.1 * sx, -1, 0.1)] * 3, 0.006, 0.004, lambda p: {'spine_03': 1.0}, pk.sub(R_A, 0.9, 0.0, 1.0, 0.25))

    pk.build_head(b, HEAD)
    # --- hair: a short shell (receding a touch at the temples, a sideburn) ---
    pk.hair_shell(b, HEAD, hairline, HAIR_TOP, hair_off)
    # (no separate tufts: two locks standing off the crop read as dark notches cut into his hair in
    # close-up; the shell's own tufted offsets break the silhouette)

    # --- left arm (mirrored): jacket sleeve, the hoodie's cuff out past it, a bare hand ---
    m0 = b.mark()
    pk.arm(b, J, dict(cap=(0.052, 0.056, 0.056), sh=(0.064, 0.067, 0.067), up=(0.060, 0.061, 0.062), up2=(0.055, 0.057, 0.057),
                      el=(0.054, 0.057, 0.056), fa=(0.051, 0.053, 0.051), wr=(0.047, 0.049, 0.047)), R_SLEEVE, cuff_in=0.8)
    E, W = Vector(J['elbow']), Vector(J['wrist'])
    dv = (W - E).normalized()
    a, bb = frame_for(dv, FRONT)
    cuff = [(W - dv * 0.012, 0.040), (W + dv * 0.012, 0.037), (W + dv * 0.008, 0.031)]
    b.loft([Ring(c, prof(8, r, r * 1.03, r, 2.0), {'lowerarm_l': 0.6, 'hand_l': 0.4}, a, bb) for c, r in cuff], R_B, v_list=[0.0, 0.85, 1.0])
    pk.hand(b, dict(J, wrist=tuple(W + dv * 0.008)), s=1.12, fat=1.1)
    # --- leg: work trousers with a cargo pocket; a work boot with a heavy sole ---
    pk.leg(b, J, [(0.86, 0.084, 0.082, 0.087), (0.74, 0.076, 0.074, 0.080), (0.62, 0.067, 0.066, 0.072), (0.53, 0.061, 0.063, 0.062),
                  (0.46, 0.060, 0.058, 0.070), (0.37, 0.058, 0.055, 0.069), (0.27, 0.054, 0.052, 0.059), (0.20, 0.053, 0.055, 0.055),
                  (0.172, 0.060, 0.064, 0.062)], R_PANTS, hem=(0.050, 0.053, 0.052))
    tl = lambda p: {'thigh_l': 1.0}
    b.box((0.160, -0.008, 0.660), (0.018, 0.11, 0.13), tl, pk.sub(R_PANTS, 0.5, 0.45, 0.75, 0.6), rot=Matrix.Rotation(math.radians(3), 3, 'Y'))
    pk.boot(b, J, s=1.12, w=1.13, shaft_h=1.12, sole=0.019, heel=0.031, toe=1.03)
    b.mirror_from(*m0)


# --- the suit: housings, webbing, cinch strap, the kids' photo under the strap ---
ZC_F, F0_F, WF, HF, DF = 1.315, 0.116, 0.38, 0.29, 0.19
ZC_B, F0_B, WB, HB, DB = 1.345, 0.104, 0.33, 0.25, 0.165
DF, DB = pk.crt_depth(WF, DF), pk.crt_depth(WB, DB)  # Phase 8 (2017): Halcyon flat panels, their built depth


def build_suit(b):
    sw = lambda p: {'spine_03': 1.0}
    front = pk.suit_crt(b, 1, WF, HF, DF, ZC_F, F0_F)
    back = pk.suit_crt(b, -1, WB, HB, DB, ZC_B, F0_B)

    def strap_w(p):
        if p.z > 1.44 and abs(p.x) > 0.07:
            return wsum({'spine_03': 0.6}, sided('clavicle', 0.4, p))
        return {'spine_03': 1.0}
    m0 = b.mark()
    top_f, top_b = ZC_F + HF / 2, ZC_B + HB / 2
    # over the shoulder outside the collar's turned-down edge and the hood's bunch (ART r8 #5: run
    # at x 0.12 the strap passed through both and the shoulder crumpled into facets in the step's
    # two-shot); it lies on the jacket's shoulder slope, its inner edge clear of the collar by ~2 cm
    path = [(0.112, -(F0_F + 0.045), top_f + 0.004), (0.116, -0.118, top_f + 0.018), (0.124, -0.090, 1.487), (0.133, -0.050, 1.511),
            (0.138, 0.000, 1.521), (0.135, 0.050, 1.511), (0.126, 0.090, 1.492), (0.117, 0.112, top_b + 0.012), (0.113, F0_B + 0.04, top_b + 0.004)]
    path = pk.fit_strap(path, front, back)  # onto the 2017 panels (Phase 8)
    nrm = pk.strap_normals(path, (0, 0, 1.38))
    b.ribbon(path, nrm, 0.042, 0.007, strap_w, R_STRAP)
    # the slide buckle, flat on the strap and barely wider than it (a tall box on the shoulder's
    # turn caught the light as a white chip at 320 px)
    pk.buckle(b, path[1], path[2], (Vector(nrm[1]) + Vector(nrm[2])), (0.046, 0.026, 0.005), strap_w)
    side = pk.fit_strap([(0.188, -(F0_F + 0.05), 1.205), (0.198, -0.090, 1.192), (0.188, -0.040, 1.185)], front, back)
    b.ribbon(side, [(1, -0.3, 0.1), (1, -0.5, 0.05), (1, -0.4, 0.0)], 0.03, 0.006, sw, R_STRAP)
    b.mirror_from(*m0)
    # cinch strap round the jacket under the chest box, buckled on his right
    cw = lambda p: {'spine_02': 0.5, 'spine_03': 0.5}
    z0, z1 = 1.165, 1.203
    o = prof(12, 0.198, 0.128, 0.113, 2.3)
    i = prof(12, 0.188, 0.120, 0.105, 2.3)
    b.loft([Ring((0, 0, z0), o, cw), Ring((0, 0, z1), o, cw), Ring((0, 0, z1), i, cw), Ring((0, 0, z0), i, cw), Ring((0, 0, z0), o, cw)],
           R_STRAP, v_list=[0.1, 0.9, 1.0, 1.0, 0.0], smooth=False)
    b.box((-0.180, -0.080, 1.184), (0.012, 0.05, 0.05), cw, R_METAL, rot=Matrix.Rotation(math.radians(-38), 3, 'Z'))
    # the kids' photo, tucked under the left strap's front run (Milo and June, a summer)
    p = Vector((0.112, -0.122, 1.468))
    n = Vector(nrm[1]) if False else Vector((0.05, -0.75, 0.66)).normalized()
    a, bb = frame_for(n, (0.2, 0, 1))
    R = Matrix.Rotation(math.radians(-12), 3, n)
    a, bb = R @ a, R @ bb
    c = p + n * 0.006
    corners = [c - a * 0.024 - bb * 0.018, c + a * 0.024 - bb * 0.018, c + a * 0.024 + bb * 0.018, c - a * 0.024 + bb * 0.018]
    ids = [b.vert(q, {'spine_03': 1.0}) for q in corners]
    r = pk.sub(R_BADGE, 0.0, 0.0, 1.0, 0.3)
    uv = [b.uv(r, 0, 0), b.uv(r, 1, 0), b.uv(r, 1, 1), b.uv(r, 0, 1)]
    if (corners[1] - corners[0]).cross(corners[2] - corners[0]).dot(n) < 0:
        ids.reverse()
        uv.reverse()
    b.face(ids, uv, False)
    return front, back


def build_badge(b):
    """The red lanyard round his neck over the jacket's collar and across the box's top,
    the clip, the Depot 9 card hanging over the screen's top-left corner."""
    top_f = ZC_F + HF / 2
    front = F0_F + DF
    lw = lambda p: {'spine_03': 0.7, 'neck_01': 0.3} if p.z > 1.5 else {'spine_03': 1.0}
    clip = Vector((0.095, -(front + 0.006), top_f - 0.012))
    for sx in (1, -1):
        path = [(0.0, 0.080, 1.548), (0.055 * sx, 0.066, 1.548), (0.090 * sx, 0.010, 1.540), (0.088 * sx, -0.060, 1.515),
                (0.072 * sx, -0.100, top_f + 0.022), (0.070 * sx + (0.095 - 0.070 * sx) * 0.4, -(F0_F + DF * 0.5), top_f + 0.006),
                (0.070 * sx + (0.095 - 0.070 * sx) * 0.8, -(front - 0.004), top_f + 0.005), tuple(clip + Vector((0, 0, 0.014)))]
        nrm = [(0, 1, 0.6), (0.6 * sx, 0.6, 1), (1 * sx, 0, 0.6), (0.6 * sx, -0.6, 0.8), (0.2 * sx, -0.3, 1), (0, 0, 1), (0, -0.2, 1), (0, -1, 0)]
        b.ribbon(path, nrm, 0.014, 0.0025, lw, R_LANYARD)
    cw = {'spine_03': 1.0}
    b.box(clip + Vector((0, -0.002, 0.004)), (0.012, 0.006, 0.022), cw, R_METAL)
    # the card: 54 x 86 mm, a hair turned on its clip; front face painted, back plain
    c = clip + Vector((0.004, -0.004, -0.050))
    R = Matrix.Rotation(math.radians(6), 3, 'Y')
    hw, hh, t = 0.027, 0.043, 0.0016
    ids = []
    for sy in (-1, 1):
        for zz in (-1, 1):
            for xx in (-1, 1):
                ids.append(b.vert(c + R @ Vector((xx * hw, sy * t, zz * hh)), cw))
    # index: sy*4 + zz*2 + xx (0/1)
    fr = pk.sub(R_BADGE, 0.0, 0.3, 1.0, 1.0)
    plain = pk.sub(R_BADGE, 0.9, 0.95, 1.0, 1.0)
    full = [(0, 0), (1, 0), (1, 1), (0, 1)]
    for qq, rr in (([0, 1, 3, 2], fr), ([4, 6, 7, 5], plain), ([0, 4, 5, 1], plain), ([2, 3, 7, 6], plain), ([0, 2, 6, 4], plain), ([1, 5, 7, 3], plain)):
        q = [ids[k] for k in qq]
        uv = [b.uv(rr, u, v) for u, v in full]
        p0, p1, p2 = (b.co[k] for k in q[:3])
        if (p1 - p0).cross(p2 - p0).dot(sum((b.co[k] for k in q), Vector()) / 4 - c) < 0:
            q.reverse()
            uv.reverse()
        b.face(q, uv, False)


# ---------------------------------------------------------------------------
# texture
# ---------------------------------------------------------------------------

# warm, a little ruddy (ART r8 #5: '#9a7663' went grey and waxy under the back step's cool fill)
SKIN = '#a2735c'


def paint(path):
    P = ck.Painter(256, seed=31)
    # jacket: olive-grey work canvas, a darker zip placket, a faded reflective band at the
    # waist, HALCYON across the back, oil and wear at the hem and pockets
    canvas = '#45473f'
    P.fill(R_TOP, canvas)
    P.noise(R_TOP, 8, 0.08)
    P.noise(R_TOP, 2, 0.07)
    P.speckle(R_TOP, 0.25, 0.14)
    P.vstreaks(R_TOP, 0.12, width=2, density=0.45)
    W = 128
    P.vline(R_TOP, W // 2 - 1, 0.62, 1, 0, 120)
    P.vline(R_TOP, W // 2, 1.25, 1, 0, 120)   # zip teeth catching light
    for y in range(0, 120, 2):
        P.rect_mul(R_TOP, W // 2, y, W // 2 + 1, y + 1, 0.8)
    P.vline(R_TOP, W // 2 + 1, 0.7, 1, 0, 120)
    for x in (W // 4, 3 * W // 4):
        P.vline(R_TOP, x, 0.65)  # side seams
    # reflective band (z ~ 1.0): dull, cracked, grey-green; years of grime have taken the
    # shine off it (kept well under the canvas's highlights: under the back step's doorway
    # light a brighter tape clipped to a white streak)
    for y in (22, 23, 24, 25):
        P.hline(R_TOP, y, 1.0)
        P.rect_set(R_TOP, 0, y, W, y + 1, '#585a50')
    P.noise((0, 22, 128, 26), 2, 0.25)
    for x in range(0, W, 5):
        P.rect_mul(R_TOP, x, 22, x + 1, 26, 0.75)
    P.hline(R_TOP, 21, 0.7)
    P.hline(R_TOP, 26, 0.7)
    # side pockets (flaps) at the hips
    for cx in (int(W * 0.34), int(W * 0.66)):
        P.rect_mul(R_TOP, cx - 9, 13, cx + 9, 15, 0.6)
        P.rect_mul(R_TOP, cx - 9, 15, cx + 9, 17, 1.15)
        P.rect_mul(R_TOP, cx - 9, 4, cx - 8, 15, 0.8)
    # HALCYON on the back, across the seam (u 0/1), shoulder-blade height (v ~ 0.82)
    letters = [3, 4, 4, 3, 4, 4, 4]
    x = W - 21
    for k, wl in enumerate(letters):
        xx = (x + sum(letters[:k]) + k) % W
        P.rect_set(R_TOP, xx, 100, min(xx + wl, W), 105, '#8e8c7c')
        P.rect_mul(R_TOP, xx + 1, 101, min(xx + wl - 1, W), 104, 0.75)
    P.noise((0, 100, 128, 105), 2, 0.2)
    # wear: grime round the hem and the zip pull, oil smears, chalky dust on the shoulders
    for y in range(0, 9):
        P.hline(R_TOP, y, 0.76 + 0.026 * y)
    for _ in range(26):
        P.blob(R_TOP, P.rng.integers(0, W), P.rng.integers(0, 30), P.rng.uniform(0.6, 2.4), P.rng.uniform(0.6, 2.8), P.rng.uniform(0.62, 0.9))
    P.blob(R_TOP, 40, 40, 5, 3, 0.7, soft=0.9)
    P.blob(R_TOP, 22, 118, 12, 6, 1.12, soft=0.8)
    P.blob(R_TOP, 106, 118, 12, 6, 1.12, soft=0.8)
    # sleeve: canvas, the reflective band round the upper arm, frayed dark cuffs, worn elbows
    P.fill(R_SLEEVE, canvas)
    P.noise(R_SLEEVE, 7, 0.08)
    P.speckle(R_SLEEVE, 0.25, 0.14)
    P.vstreaks(R_SLEEVE, 0.12, width=2, taper=False)
    for y in range(0, 5):
        P.hline(R_SLEEVE, y, 0.7 + 0.03 * y)
    P.hline(R_SLEEVE, 5, 1.15)
    P.rect_set(R_SLEEVE, 0, 72, 64, 75, '#55574c')
    P.noise((128, 72, 192, 75), 2, 0.25)
    P.blob(R_SLEEVE, 32, 46, 9, 5, 1.12, soft=0.9)   # elbows rubbed pale
    for y in (93, 94):   # the shoulder seam where the sleeve is set in, and its stitching
        P.hline(R_SLEEVE, y, 0.55)
    P.hline(R_SLEEVE, 91, 0.8)
    P.vline(R_SLEEVE, 0, 0.6)
    # collar: brown cord
    P.fill(R_COLLAR, '#3c3128')
    for x in range(64):
        if x % 2:
            P.vline(R_COLLAR, x, 0.82)
    P.noise(R_COLLAR, 4, 0.1)
    P.rect_mul(R_COLLAR, 0, 14, 64, 18, 1.18)  # the fold
    P.blob(R_COLLAR, 32, 4, 30, 4, 0.75, soft=0.8)   # grime where it meets the neck
    # hoodie: grey marl knit (hem rib, neckline, hood), cords, cuff
    P.fill(R_A, '#5a5855')
    P.speckle(R_A, 0.5, 0.18)
    P.noise(R_A, 4, 0.1)
    for x in range(64):
        if x % 2 == 0:
            P.rect_mul(R_A, x, 0, x + 1, 16, 0.84)
    P.rect_mul(R_A, 0, 16, 64, 26, 0.85)
    P.blob(R_A, 20, 44, 18, 10, 0.82, soft=0.9)  # the hood's inside folds
    P.rect_set(R_A, 58, 0, 64, 16, '#2c2a27')  # cords
    P.fill(R_B, '#57554f')
    for x in range(48):
        if x % 2:
            P.vline(R_B, x, 0.84)
    # skin (hands)
    P.fill(R_SKIN, SKIN)
    P.noise(R_SKIN, 4, 0.06)
    P.hline(R_SKIN, 14, 0.85)
    P.hline(R_SKIN, 4, 1.06)
    P.rect_mul(R_SKIN, 0, 0, 16, 3, 0.85)
    # work trousers: dark charcoal-brown twill, knees worn, a cargo pocket, mud at the hems
    P.fill(R_PANTS, '#302d2a')
    for y in range(64):
        if y % 2:
            P.hline(R_PANTS, y, 0.93)
    P.noise(R_PANTS, 6, 0.12)
    P.speckle(R_PANTS, 0.2, 0.15)
    P.blob(R_PANTS, 8, 36, 6, 6, 1.25, soft=0.9)
    P.blob(R_PANTS, 24, 36, 6, 6, 1.18, soft=0.9)
    P.vline(R_PANTS, 8, 0.72)
    P.vline(R_PANTS, 24, 0.75)
    for y in range(0, 12):
        P.hline(R_PANTS, y, 0.72 + 0.023 * y)
    pr = pk.sub(R_PANTS, 0.5, 0.45, 0.75, 0.6)
    P.rect_mul(tuple(int(v) for v in pr), 0, 0, 8, 10, 0.92)
    P.hline(tuple(int(v) for v in pr), 7, 0.6)
    # boots: brown work leather, oiled dark, toe caps scuffed pale, laces
    P.fill(R_BOOT, '#33261c')
    P.noise(R_BOOT, 4, 0.15)
    P.speckle(R_BOOT, 0.2, 0.15)
    for y in (6, 9, 12):
        P.hline(R_BOOT, y, 0.7, 1, 6, 26)
    P.rect_mul(R_BOOT, 0, 16, 32, 24, 1.25)
    P.blob(R_BOOT, 16, 21, 7, 3, 1.3)
    for y in range(12, 22, 3):
        P.rect_set(R_BOOT, 13, y, 19, y + 1, '#1a1612')
    P.fill(pk.R_SHAFT, '#2e2219')
    P.noise(pk.R_SHAFT, 3, 0.15)
    P.rect_mul(pk.R_SHAFT, 0, 6, 32, 8, 1.3)
    P.fill(R_SOLE, '#16130f')
    P.noise(R_SOLE, 3, 0.2)
    P.rect_set(R_SOLE, 0, 6, 32, 8, '#4a3a2a')
    P.fill(R_CAP, '#141210')
    pk.paint_webbing(P)
    # his buckles are dull, dark steel: bright metal read as a white chip on the shoulder at 320 px
    P.rect_mul(R_METAL, 0, 0, 32, 16, 0.72)
    # the lanyard: faded red, a pale repeat print
    P.fill(R_LANYARD, '#7e2a22')
    P.noise(R_LANYARD, 3, 0.12)
    for y in range(0, 16, 4):
        P.rect_mul(R_LANYARD, 12, y, 20, y + 2, 1.5)
    P.posterize(64)

    Q = pk.to_512(P)
    pk.paint_face(Q, HEAD, dict(
        planes=1.35, bands=0.4, catch='#ece6dc', catch_k=0.9, catch_size=1.5, hairline_fuzz=0.004, warm_shadow=0.9, mottle=1.4,
        skin=SKIN, under_eye=('#6a4a4e', 0.38), nose=('#ac5e4a', 0.22), cheek=('#a85e4a', 0.20),
        lip_up='#875a50', lip_lo='#8e5e54', lip_k=0.5, iris='#4a3a26', iris_ring='#2a2014', brow='#26201c', brow_w=1.3, brow_lift=0.5,
        stubble=('#4e3e34', 0.42), smile_lines=0.16, forehead_lines=0.09, hair='#2a2320', rim=('#8a5a52', 0.4), sockets=0.38,
    ), hairline=hairline)
    pk.paint_hair_shell(Q, '#2c2421', sheen=0.22, part=None, skin=SKIN, style='tufts', tone='#262020', clumps=6, edge=0.12)
    pk.paint_strands(Q, R_HAIR_LOCK, '#3a302b', period=5, amp=0.35)
    pk.paint_ears_lids(Q, ear='#86644f', lid='#7c5c4e')
    pk.paint_housing(Q, '#5a5244')
    # the badge (2x): white card, a Halcyon teal band, his photo, DEPOT 9, a barcode; the
    # kids' photo (bottom strip): two small figures in summer colours, a bleached sky
    r = R2(R_BADGE)
    reg = Q.region(r)
    Hh, Ww = reg.shape[:2]
    hp = int(Hh * 0.3)
    card = reg[hp:]
    card[:] = hexa('#c9c4b4')
    ch = card.shape[0]
    card[int(ch * 0.78):] = hexa('#2f6466')
    card[int(ch * 0.82):int(ch * 0.9), 6:Ww - 6] = hexa('#c9c4b4')
    card[int(ch * 0.4):int(ch * 0.72), 6:22] = hexa('#9a7663')
    card[int(ch * 0.6):int(ch * 0.72), 6:22] = hexa('#2a2320')
    card[int(ch * 0.4):int(ch * 0.47), 6:22] = hexa('#45473f')
    for k, yy in enumerate((0.66, 0.58, 0.5)):
        card[int(ch * yy):int(ch * yy) + 2, 26:Ww - 6 - 6 * k] = hexa('#3a3a36')
    card[int(ch * 0.4):int(ch * 0.47), Ww - 16:Ww - 6] = hexa('#2a2a28')  # a big 9
    for x in range(6, Ww - 6):
        if (x * 7) % 5 < 3:
            card[int(ch * 0.08):int(ch * 0.28), x] = hexa('#1e1e1c')
    card *= (1 - 0.1 * Q.value_noise(Ww, ch, 4))[..., None]
    ph = reg[:hp]
    # a faded print handled for months: a bleached sky, yellowed borders (paper white read as a
    # bright speck on his strap in the step's two-shot)
    ph[:] = hexa('#9a9a8a')
    ph[: hp // 2] = hexa('#5e6a48')
    ph[hp // 5: hp * 4 // 5, Ww // 4: Ww // 4 + 6] = hexa('#c4782c')
    ph[hp // 5: hp * 3 // 5, Ww // 2 + 4: Ww // 2 + 9] = hexa('#c45a6e')
    ph[hp * 4 // 5 - 3: hp * 4 // 5, Ww // 4: Ww // 4 + 6] = hexa('#9c7a66')
    ph[hp * 3 // 5 - 3: hp * 3 // 5, Ww // 2 + 4: Ww // 2 + 9] = hexa('#9c7a66')
    ph[:2] = hexa('#b0a88e')
    ph[-2:] = hexa('#b0a88e')
    ph[:, :2] = hexa('#b0a88e')
    ph[:, -2:] = hexa('#b0a88e')
    ph *= (1 - 0.15 * Q.value_noise(Ww, hp, 3))[..., None]
    Q.posterize(64)
    img = Q.save(path, f'T_{NAME}_D', ship=SHIP)
    ship_faces(pk.save_expressions(Q, NAME, path))   # T_<Name>_{Sad,Smile,Fear}_D (faceExpressions.ts)
    return img


def idle_extra(t):
    # a tired man: the shoulders a little up and forward on the in-breath, the head
    # tipping to one side now and then as if he could fall asleep standing
    k = math.sin(2 * math.pi * t / 9.0) * 0.5 + 0.5
    return [('spine_03', (1, 0, 0), 1.6), ('neck_01', (0, 1, 0), -2.0 * k)]


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = 'METRIC'
    sc.unit_settings.scale_length = 1.0
    b = ck.Builder()
    build_body(b)
    body = b.to_object(f'SK_{NAME}', sharp_angle=60)
    bs = ck.Builder()
    unit_f, unit_b = build_suit(bs)
    suit = bs.to_object('suit', sharp_angle=55)
    bb = ck.Builder()
    build_badge(bb)
    badge = bb.to_object('badge', sharp_angle=40)
    scr_f = pk.suit_screen('screen_front', unit_f)
    scr_b = pk.suit_screen('screen_back', unit_b)
    img = paint(os.path.join(pk.ROOT, f'art/textures/T_{NAME}_D.png'))
    meshes = [(body, ck.make_material(f'M_{NAME}', img)), (suit, ck.make_material(f'M_{NAME}_Suit', img)),
              (badge, ck.make_material(f'M_{NAME}_Badge', img)),
              (scr_f, ck.make_material('M_Screen_Front', None, (0, 0, 0, 1), emission=(0.75, 0.8, 0.82, 1))),
              (scr_b, ck.make_material('M_Screen_Back', None, (0, 0, 0, 1), emission=(0.75, 0.8, 0.82, 1)))]
    pose = pk.idle(9.0, A_POSE, arm_in=3.0, breath=4.5, sway=0.8, head_bow=3.0, nod=1.0, neck=6.0, head_turn=-1.5, elbow=5.0,
                   clav_drop=5.0, blinks=(2.1, 5.9, 6.3), lid_open=HEAD.lid_open, extra=idle_extra)
    # the acting takes (art/lib/actingtakes.py): 1.4's back step, a talking beat
    ao, _, actions = pk.finish(NAME, 'SK_Peter.glb', meshes, HEAD, J, A_POSE, pose, 9.0, height=1.8, budget=CAST_BUDGET,
                               takes=[lambda a: at.sit_step(a, NAME, a_pose=A_POSE, arm_in=3.0, hands='lean', lid_open=HEAD.lid_open,
                                                            blinks=(2.1, 6.3)),
                                      lambda a: at.gesture(a, NAME, pose, seconds=2.4, side='r'),
                                      lambda a: at.gesture(a, NAME, pose, seconds=3.0, side='l', size=0.9, take='Talk2', beats=2, lean=3.0)])
    # the .blend before the previews: it never carries the preview studio, so a no-previews rebuild writes the same file
    pk.save_blend(NAME, img)
    pk.previews(NAME, 1.8, FLAGS, HEAD, ao, actions)


main()
