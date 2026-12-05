"""
SK_Okoye / SK_OkoyeYoung: Mr. Okoye, the repair-shop owner and Leah's mentor, and the
same man eighteen years earlier (asset ids model.okoye, model.okoye_young).

    <blender python> art/build_okoye.py -- [young] [no-previews]

One script, one head and one build: `young` takes eighteen years off (fuller, darker
hair, a short black beard, no glasses, a straighter back, no belly) and swaps the
outfit.

Okoye (60s, 1.76 m): close-cropped grey hair receding at the temples, a trimmed grey
beard, reading glasses low on his nose on a cord round his neck, a moss knit cardigan
over a faded chambray work shirt, a waxed-canvas waist apron with a screwdriver and a
pair of pliers in its pocket, charcoal work trousers, old leather shoes. His Halcyon
citizen suit is worn loosely: the chest screen hangs low and tilted on slack straps,
the waist cinch left undone, the back screen between his shoulder blades
(screen_front / screen_back: the runtime puts the static on them).

OkoyeYoung (40s, P.2, the morning after the first attack): an olive canvas work jacket
open over a flannel shirt, jeans, work boots, and his HOMEMADE RIG: a small portable
tube TV strapped to his chest with nylon webbing and duct tape, its knob panel beside
the screen, a telescopic antenna, a coiled lead down to a battery brick on his belt
(screen_front shows the static).

Takes: A_Okoye_Idle (8 s); A_OkoyeYoung_Idle (8 s) and A_OkoyeYoung_Kneel (6 s loop:
down on his right knee in a doorway, leaning in, his left hand reaching out low).
The jaw is left unkeyed (the game drives it).

Writes art/source/SK_<Name>.blend, art/textures/T_<Name>_D.png (512: the face at 2x),
art/export/unreal/SK_<Name>.fbx, public/assets/models/okoye[_young].glb,
art/previews/SK_<Name>_*.png.
"""

import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib'))

import bpy  # noqa: E402,F401
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import charkit as ck  # noqa: E402
import castkit as cs  # noqa: E402
from charkit import Ring, prof, frame_for, FRONT, UP  # noqa: E402,F401
from castkit import swatch, smooth, sided, wsum  # noqa: E402,F401

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FLAGS, KV = ck.parse_args(sys.argv)
YOUNG = 'young' in FLAGS
NAME = 'OkoyeYoung' if YOUNG else 'Okoye'
H = 1.77 if YOUNG else 1.755
K = H / 1.68

B = cs.BodySpec(
    k=K, sw=0.196, neck_r=0.058,
    chest=(1.26 * K, 0.170, 0.108, 0.098), waist=(1.08 * K, 0.150 if YOUNG else 0.156, 0.094, 0.086),
    hip=(0.93 * K, 0.158, 0.092, 0.100), seat=(0.84 * K, 0.158, 0.090, 0.106), crotch=0.78 * K,
    hip_x=0.090, foot_x=0.100, arm_r=0.046, fore_r=0.041, wrist_r=0.031,
    thigh_r=0.074, knee_r=0.055, calf_r=0.053, ankle_r=0.043, hand_s=1.10,
    belly=0.0 if YOUNG else 0.016, stoop=0.0 if YOUNG else 0.012,
    elbow_z=1.09 * K, wrist_z=0.882 * K,
)

FEAT_OLD = dict(brow=1.7, glabella=1.6, sockets=1.2, undereye=1.7, cheekbones=1.1, hollows=1.35, chin=1.15, jawangle=1.5,
                lip_up=1.8, lip_lo=2.0, nostrils=1.6, bridge=0.75, temples=1.3, mouthline=1.3,
                beard=0.0024, moustache=0.0016)
FEAT_YOUNG = dict(FEAT_OLD, hollows=1.05, undereye=1.0, temples=1.0, beard=0.0028, moustache=0.0018)
HEAD = cs.HeadSpec(
    s=1.07, eye=H - 0.109 - 0.003 - 0.008, y0=-0.004 if YOUNG else -0.016,
    feat=FEAT_YOUNG if YOUNG else FEAT_OLD, nose=1.0, nose_w=1.4, jaw_w=1.10, cheek_w=1.03, ear=1.0, neck_w=1.25,
    lid_open=0.24 if YOUNG else 0.30, eye_w=11.0,
    hairline=[1.643, 1.645, 1.643, 1.636, 1.612, 1.592, 1.55, 1.50, 1.488] if YOUNG else [1.650, 1.652, 1.653, 1.648, 1.626, 1.596, 1.552, 1.50, 1.486],
)
HAIR = dict(style='crop', thick=1.15 if YOUNG else 0.9)

A_POSE = 30.0
ARM_IN = 3.0


# ---------------------------------------------------------------------------
# geometry
# ---------------------------------------------------------------------------

def body(b):
    hem = B.hip[0] - (0.02 if YOUNG else 0.03)
    cs.torso(b, B, hem=(hem, 0.05), flare=0.025)
    cs.tally(b, 'torso')
    cs.collar_band(b, B, h=0.034 if YOUNG else 0.028, out=0.008 if YOUNG else 0.004, open_front=True, uv=swatch(4))
    m0 = b.mark()
    cs.tally(b, 'collar')
    cs.arm(b, B, puff=1.04)
    cs.tally(b, 'arm')
    cs.hand(b, B, turn=40)
    cs.tally(b, 'hand')
    cs.leg(b, B, flare=1.08 if YOUNG else 1.04, hem_bunch=1.0, hem=None if YOUNG else 0.092)
    cs.shoe(b, B, scale=1.07, shaft_top=0.15 if YOUNG else 0.075, heel=0.028 if YOUNG else 0.022, sole=0.017 if YOUNG else 0.013)
    cs.tally(b, 'leg+shoe')
    b.mirror_from(*m0)
    cs.tally(b, 'mirror')
    if YOUNG:
        lapels(b)
        tv_rig(b)
    else:
        apron(b)
        cs.tally(b, 'apron')
        suit(b)
    cs.tally(b, 'rig')
    v0 = len(b.co)
    cs.build_head(b, HEAD, HAIR)
    cs.tally(b, 'head')
    if not YOUNG:
        cs.glasses(b, HEAD, drop=0.0065)
        cs.tally(b, 'glasses')
    return (v0, len(b.co))


def lapels(b):
    """The work jacket's open front: two lapel flaps turned back from the collar to the chest."""
    sz = B.shoulder_z
    for s in (1, -1):
        path = [(s * 0.050, -0.068, sz + 0.040), (s * 0.075, -0.098, sz - 0.020), (s * 0.085, -0.112, sz - 0.090), (s * 0.075, -0.113, sz - 0.150)]
        nrm = [(s * 0.35, -1, 0.3)] * 4
        b.ribbon(path, nrm, 0.05, 0.004, lambda p: {'spine_03': 1.0}, swatch(5), smooth=False)


def apron(b):
    """A waxed-canvas waist apron: a thick crescent round the front from the waist string to the knee."""
    zt = (B.waist[0] + B.hip[0]) / 2 + 0.01
    levels = [
        (zt, B.waist[1] * 0.5 + B.hip[1] * 0.5 + 0.010, B.waist[2] + B.belly + 0.010, 2.2),
        (B.hip[0] - 0.02, B.hip[1] + 0.012, B.hip[2] + 0.014, 2.4),
        (B.knee_z + 0.17, 0.168, 0.112, 3.4),
        (B.knee_z + 0.06, 0.170, 0.118, 3.6),
    ]
    span = 92
    n = 8
    rings = []
    vl = []
    for i, (z, rx, rf, sq) in enumerate(levels):
        outer, inner = [], []
        for kk in range(n):
            ph = math.radians(span - 2 * span * kk / (n - 1))
            s_, c_ = math.sin(ph), math.cos(ph)
            e = 2.0 / sq
            x = rx * math.copysign(abs(s_) ** e, s_)
            y = -rf * abs(c_) ** e
            sag = 0.004 * math.sin(kk * 1.3 + i) if i >= 2 else 0.0
            outer.append(Vector((x, y - sag, z)))
            inner.append(Vector((x * 0.975, y + 0.004 - sag, z)))
        ring = outer + list(reversed(inner))
        t = i / (len(levels) - 1)
        wfn = (lambda t_: (lambda p: wsum({'pelvis': 1 - 0.6 * t_}, sided('thigh', 0.6 * t_, p, 0.06))))(t)
        rings.append(Ring((0, 0, 0), [(q.x, -q.y, q.z) for q in ring], wfn))
        vl.append(1 - t)
    f0 = len(b.faces)
    b.loft(rings, cs.R_RIG_A, v_list=vl, u_list=[kk / (2 * n) for kk in range(2 * n + 1)])
    cs.orient(b, f0, len(b.faces), f0 + 2, lambda c: Vector((c.x, c.y, 0)))
    # the waist string's tied ends hanging at the back (the string itself runs under the cardigan's hem)
    b.ribbon([(-0.02, 0.095, zt), (-0.03, 0.102, zt - 0.06), (-0.025, 0.100, zt - 0.13)], [(0, 1, 0)] * 3, 0.012, 0.003, lambda p: {'pelvis': 1.0}, swatch(6))
    b.ribbon([(0.02, 0.095, zt), (0.04, 0.100, zt - 0.05), (0.045, 0.098, zt - 0.11)], [(0, 1, 0)] * 3, 0.012, 0.003, lambda p: {'pelvis': 1.0}, swatch(6))
    # the pocket on his right, and the tools in it
    pz = B.crotch - 0.01
    px = -0.075
    py = -(B.seat[2] + 0.022) * 0.92 - 0.004
    pw = lambda p: wsum({'pelvis': 0.5}, sided('thigh', 0.5, p, 0.06))  # noqa: E731
    b.box((px, py, pz), (0.15, 0.010, 0.13), pw, cs.R_EXTRA)
    top = pz + 0.065
    # screwdriver: a dulled yellow handle out of the pocket, leaning out
    sd = [Vector((px - 0.035, py - 0.002, top - 0.03)), Vector((px - 0.040, py - 0.006, top + 0.025)), Vector((px - 0.043, py - 0.009, top + 0.055))]
    rs = []
    for i, c in enumerate(sd):
        a, bb = frame_for(sd[min(i + 1, 2)] - sd[max(i - 1, 0)], FRONT)
        r = 0.011 if i < 2 else 0.009
        rs.append(Ring(c, prof(6, r, r, r, 2.0), pw, a, bb))
    b.loft(rs, swatch(8), cap_end=True)
    # pliers: two red-dipped grips in a V
    for ang, dx in ((-9, 0.018), (7, 0.030)):
        R = Matrix.Rotation(math.radians(ang), 3, 'Y')
        b.box((px + dx, py - 0.004, top + 0.035), (0.011, 0.008, 0.085), pw, swatch(9), rot=R)
    b.box((px + 0.024, py - 0.004, top - 0.008), (0.022, 0.009, 0.02), pw, swatch(10))
    # a pencil stub
    b.box((px + 0.055, py - 0.003, top + 0.012), (0.007, 0.007, 0.06), pw, swatch(11), rot=Matrix.Rotation(math.radians(12), 3, 'Y'))


def suit(b):
    """The Halcyon citizen suit, worn loosely: the chest box low and tilted out on slack straps, the cinch undone."""
    w = {'spine_03': 1.0}
    s = 0.80
    spec = [(0.000, 0.30, 0.23, 0.030), (0.055, 0.37, 0.285, 0.030), (0.133, 0.40, 0.310, 0.022), (0.141, 0.40, 0.310, 0.022),
            (0.141, 0.335, 0.245, 0.012), (0.131, 0.335, 0.245, 0.012)]
    vls = [0.0, 0.28, 0.6, 0.65, 0.86, 0.95]
    zc = 1.215 * K
    org, d, a, up = cs.tv_frame(zc, -(B.chest[2] + B.belly) + 0.005, tilt_deg=11)
    org = org + Vector((0, -0.012, 0))
    front = cs.crt_box(b, org, d, a, up, [(df * s, ww * s, hh * s, c * s, 0.0, v) for (df, ww, hh, c), v in zip(spec, vls)], w, cs.R_RIG_B, cs.R_RIG_B, (128, 96, 144, 104))
    SUIT['front'] = (front, d, a, up, 0.335 * s, 0.245 * s)
    # knob and switch on the bezel's bottom rail
    b.box(front + d * 0.006 + a * 0.11 - up * 0.108, (0.022, 0.012, 0.018), w, swatch(12))
    # the back box between the shoulder blades
    sb = 0.66
    zb = 1.30 * K
    orgb, db, ab, upb = cs.tv_frame(zb, B.chest[3] - 0.004, tilt_deg=-3)
    db = Vector((0, 1, 0))
    ab = UP.cross(db).normalized()
    backf = cs.crt_box(b, orgb, db, ab, UP, [(df * sb, ww * sb, hh * sb, c * sb, 0.0, v) for (df, ww, hh, c), v in zip(spec, vls)], w, cs.R_RIG_B, cs.R_RIG_B, (128, 96, 144, 104))
    SUIT['back'] = (backf, db, ab, UP, 0.335 * sb, 0.245 * sb)
    # slack shoulder straps: from the chest box's top corners over the shoulders to the back box
    top_f = front - d * 0.07 + up * (0.155 * s)
    m0 = b.mark()
    sz = B.shoulder_z
    strap_w = lambda p: wsum({'spine_03': 0.6}, sided('clavicle', 0.4, p)) if p.z > sz - 0.02 and abs(p.x) > 0.06 else {'spine_03': 1.0}  # noqa: E731
    path = [(0.11, top_f.y + 0.01, top_f.z), (0.120, -0.095, sz - 0.005), (0.126, -0.02, sz + 0.040),
            (0.120, 0.080, sz + 0.010), (0.11, 0.108, zb + 0.08)]
    nrm = [(Vector(p) - Vector((0, 0, sz - 0.1))).normalized() for p in path]
    b.ribbon(path, nrm, 0.036, 0.006, strap_w, cs.R_STRAP)
    b.mirror_from(*m0)
    # the cinch strap left undone: one end hanging from the box's left flank
    fl = front - d * 0.09 + a * (0.2 * s) - up * 0.05
    hang = [tuple(fl), (fl.x + 0.012, fl.y + 0.02, fl.z - 0.06), (fl.x + 0.018, fl.y + 0.03, fl.z - 0.14), (fl.x + 0.016, fl.y + 0.028, fl.z - 0.22)]
    b.ribbon(hang, [(1, -0.4, 0)] * 4, 0.03, 0.005, lambda p: {'spine_03': 0.7, 'spine_02': 0.3}, cs.R_STRAP)
    b.box((fl.x + 0.016, fl.y + 0.027, fl.z - 0.215), (0.01, 0.04, 0.035), lambda p: {'spine_03': 0.7, 'spine_02': 0.3}, swatch(12))
    # the battery on his left hip, clipped to the apron string; its lead up to the box
    hip = lambda p: {'pelvis': 0.6, 'spine_01': 0.4}  # noqa: E731
    bx = Vector((0.175, -0.035, B.hip[0] + 0.035))
    b.box(bx, (0.046, 0.080, 0.115), hip, swatch(13), rot=Matrix.Rotation(math.radians(16), 3, 'Z'))
    lead = [(bx.x + 0.01, bx.y - 0.02, bx.z + 0.06), (bx.x + 0.02, bx.y - 0.05, bx.z + 0.10), (bx.x - 0.01, bx.y - 0.10, bx.z + 0.14), (0.12, front.y + 0.06, front.z - 0.11)]
    b.ribbon(lead, [(1, -0.4, 0)] * 4, 0.009, 0.008, lambda p: {'spine_01': 0.4, 'spine_02': 0.3, 'spine_03': 0.3}, swatch(14))


SUIT = {}


def tv_rig(b):
    """
    The homemade rig: a small portable tube TV against the chest (the tube's narrow back
    on his sternum), two loops of nylon webbing round his body and the set, straps over
    the shoulders, duct tape over the corners, a telescopic antenna, a coiled lead to a
    battery brick on his belt.
    """
    w = {'spine_03': 1.0}
    zc = 1.255 * K
    y0 = -(B.chest[2]) + 0.012
    org, d, a, up = cs.tv_frame(zc, y0, tilt_deg=4)
    # back -> front: the tube's bell, the cabinet, the bezel face, the screen recess (off to
    # his right: the knob panel is on his left of the screen)
    spec = [
        (0.000, 0.120, 0.105, 0.020, 0.0, 0.00),
        (0.050, 0.180, 0.150, 0.020, 0.0, 0.18),
        (0.120, 0.232, 0.190, 0.014, 0.0, 0.50),
        (0.170, 0.236, 0.194, 0.012, 0.0, 0.66),
        (0.176, 0.230, 0.188, 0.010, 0.0, 0.70),
        (0.176, 0.150, 0.120, 0.012, -0.030, 0.84),
        (0.166, 0.150, 0.120, 0.012, -0.030, 0.92),
    ]
    front = cs.crt_box(b, org, d, a, up, spec, w, cs.R_RIG_A, cs.R_RIG_A, (128, 96, 144, 104))
    SUIT['front'] = (front, d, a, up, 0.142, 0.112)
    face = org + d * 0.176
    # the knob panel: two knobs and a slide, a speaker grille under them
    for zz, sz_ in ((0.045, 0.020), (0.005, 0.020)):
        b.box(face + d * 0.008 + a * 0.083 + up * zz, (sz_, 0.016, sz_), w, swatch(12))
    b.box(face + d * 0.002 + a * 0.083 - up * 0.05, (0.040, 0.004, 0.050), w, swatch(15))
    # carry handle on top, folded back
    tp = org + d * 0.11 + up * 0.097
    b.ribbon([tuple(tp + a * 0.09), tuple(tp + a * 0.07 + up * 0.012 + d * 0.01), tuple(tp - a * 0.07 + up * 0.012 + d * 0.01), tuple(tp - a * 0.09)],
             [tuple(up)] * 4, 0.018, 0.006, lambda p: w, swatch(13))
    # telescopic antenna from the back corner, raked back over his left shoulder
    ant0 = org + d * 0.06 + up * 0.08 + a * 0.08
    ant1 = ant0 + Vector((0.05, 0.14, 0.30))
    for i, (p0, p1, r) in enumerate(((ant0, ant0.lerp(ant1, 0.5), 0.004), (ant0.lerp(ant1, 0.5), ant1, 0.0028))):
        aa, bb = frame_for(p1 - p0, FRONT)
        b.loft([Ring(p0, prof(4, r, r, r, 2.0), w, aa, bb), Ring(p1, prof(4, r, r, r, 2.0), w, aa, bb)], swatch(16), cap_end=True)
    b.box(ant1, (0.009, 0.009, 0.009), w, swatch(16))
    # webbing: a loop round the set's top and his chest, one round its bottom; shoulder straps
    sz = B.shoulder_z
    hw = 0.118 + 0.006
    for zz, ww in ((zc + 0.055, 0.032), (zc - 0.06, 0.032)):
        ring = belt_ring(zz, org, d, hw, 0.14)
        nrm = [((p - Vector((0, -0.02, zz))) * Vector((1, 1, 0))).normalized() for p in ring]
        b.ribbon([tuple(p) for p in ring], [tuple(n) for n in nrm], ww, 0.004,
                 lambda p: {'spine_03': 1.0} if p.z > B.chest[0] - 0.03 else {'spine_03': 0.6, 'spine_02': 0.4}, cs.R_STRAP, caps=False)
    m0 = b.mark()
    strap_w = lambda p: wsum({'spine_03': 0.6}, sided('clavicle', 0.4, p)) if p.z > sz - 0.02 and abs(p.x) > 0.06 else {'spine_03': 1.0}  # noqa: E731
    path = [(0.095, -0.17, zc + 0.10), (0.11, -0.12, sz - 0.02), (0.118, -0.07, sz + 0.02), (0.124, -0.01, sz + 0.045), (0.12, 0.05, sz + 0.03),
            (0.112, B.chest[3] + 0.005, sz - 0.03), (0.105, B.chest[3] + 0.012, zc + 0.05)]
    nrm = [(Vector(p) - Vector((0, 0, sz - 0.1))).normalized() for p in path]
    b.ribbon(path, nrm, 0.032, 0.004, strap_w, cs.R_STRAP)
    b.mirror_from(*m0)
    # duct tape: over the top corners onto the webbing, and a wrap round the right strap
    for s in (1, -1):
        c0 = org + d * 0.150 + a * (s * 0.118) + up * 0.097
        path = [c0 + up * 0.0 + d * 0.03, c0 + a * (s * 0.006) + d * 0.0, c0 + a * (s * 0.008) - up * 0.06 - d * 0.01]
        b.ribbon([tuple(p) for p in path], [tuple((up + a * s).normalized()), tuple((up + a * s).normalized()), tuple(a * s)], 0.045, 0.0018, lambda p: w, cs.R_TAPE, caps=False)
    tb = org + d * 0.04 + up * 0.11
    b.ribbon([tuple(tb - a * 0.07), tuple(tb + up * 0.004), tuple(tb + a * 0.07)], [tuple(up)] * 3, 0.05, 0.0018, lambda p: w, cs.R_TAPE, caps=False)
    # the battery brick on his belt (right hip) and the coiled lead up to the set
    hip = lambda p: {'pelvis': 0.6, 'spine_01': 0.4}  # noqa: E731
    bx = Vector((-0.178, -0.040, B.hip[0] + 0.03))
    b.box(bx, (0.055, 0.095, 0.130), hip, swatch(13), rot=Matrix.Rotation(math.radians(-14), 3, 'Z'))
    b.box(bx + Vector((-0.006, 0, 0.072)), (0.03, 0.04, 0.015), hip, swatch(16))
    lead = []
    p0 = bx + Vector((0.0, -0.03, 0.07))
    p1 = org + d * 0.02 - a * 0.10 - up * 0.08
    for i in range(10):
        t = i / 9
        c = p0.lerp(p1, t)
        coil = 0.012 * math.sin(t * math.pi * 7) if 0.2 < t < 0.8 else 0.0
        lead.append(c + Vector((coil, -0.03 * math.sin(t * math.pi), 0)))
    b.ribbon([tuple(p) for p in lead], [(-1, -0.3, 0)] * len(lead), 0.008, 0.008, lambda p: {'spine_01': 0.3, 'spine_02': 0.4, 'spine_03': 0.3}, swatch(14))


def belt_ring(z, org, d, hw, depth):
    """A strap's path at height z: across the back of the set, round its sides, round his back."""
    pts = []
    front_y = org.y - depth
    pts.append(Vector((-hw, front_y + 0.03, z)))
    pts.append(Vector((-hw - 0.004, org.y + 0.01, z)))
    # round his body: right side, back, left side (prof: left half positive x)
    rx, rf, rb = B.chest[1] + 0.012, B.chest[2] + 0.012, B.chest[3] + 0.012
    for kk in range(13):
        th = math.radians(-60 - 240 * kk / 12)  # from his right front round the back to his left front
        x = rx * math.sin(th)
        y = (rb if math.cos(th) < 0 else rf) * -math.cos(th)
        pts.append(Vector((x, y, z)))
    pts.append(Vector((hw + 0.004, org.y + 0.01, z)))
    pts.append(Vector((hw, front_y + 0.03, z)))
    return pts


def screens():
    out = []
    f, d, a, up, W, Hh = SUIT['front']
    out.append(lambda: cs.screen_mesh('screen_front', f - d * (0.008 if YOUNG else 0.006), d, a, up, W * 0.96, Hh * 0.96, 0.006 if YOUNG else 0.0065))
    if 'back' in SUIT:
        f2, d2, a2, up2, W2, H2 = SUIT['back']
        out.append(lambda: cs.screen_mesh('screen_back', f2 - d2 * 0.006, d2, a2, up2, W2 * 0.96, H2 * 0.96, 0.005, nx=4, ny=3))
    return out


# ---------------------------------------------------------------------------
# texture
# ---------------------------------------------------------------------------

def zrow(z, rows=128):
    z0, z1 = B.crotch - 0.005, B.shoulder_z + 0.050
    return int(np.clip((z - z0) / (z1 - z0), 0, 1) * (rows - 1))


def paint(path):
    P = ck.Painter(256, seed=41 if YOUNG else 37)
    R = cs.R_TORSO
    hem = zrow(B.hip[0] - (0.02 if YOUNG else 0.03))
    if YOUNG:
        # olive canvas work jacket open over a flannel shirt
        cs.cloth(P, R, '#4a4836', amp=0.1, streaks=0.12)
        shirt = ck.Painter(256, seed=3)
        cs.plaid(shirt, R, '#4b2e2a', '#6e5a3e', '#1e1a1a', period=7, amp=0.45)
        reg, sreg = P.region(R), shirt.region(R)
        yy, xx = np.mgrid[0:128, 0:128]
        u = (xx + 0.5) / 128
        top = zrow(B.shoulder_z + 0.05)
        vv = (yy - hem) / max(1, top - hem)
        half = 0.030 + 0.05 * np.clip(vv, 0, 1) ** 1.5
        m = (np.abs(u - 0.5) < half) & (yy > hem - 3)
        reg[m] = sreg[m]
        # the shirt's button placket and buttons
        P.vline(R, 64, 0.75, 1, hem - 3, 128)
        for y in range(hem + 4, top, 9):
            P.rect_set(R, 65, y, 67, y + 2, '#c8c0a8')
        # jacket: stitched front edges, chest pockets with flaps, worn at the edges
        for x in (int((0.5 - 0.085) * 128), int((0.5 + 0.085) * 128)):
            P.vline(R, x, 0.65, 1, 0, 128)
        for cx in (int(0.375 * 128), int(0.625 * 128)):
            P.rect_mul(R, cx - 7, zrow(1.30 * K), cx + 7, zrow(1.30 * K) + 2, 0.6)
            P.rect_mul(R, cx - 7, zrow(1.30 * K) + 2, cx + 7, zrow(1.30 * K) + 5, 1.15)
            P.rect_mul(R, cx - 7, zrow(1.20 * K), cx + 7, zrow(1.30 * K), 0.92)
        # hem band and the jeans below
        P.rect_mul(R, 0, hem, 128, hem + 4, 0.82)
        cs.denim(P, (0, 0, 128, hem), '#2c3644')
        P.rect_mul(R, 0, hem - 6, 128, hem - 3, 0.6)  # belt
        P.rect_set(R, 60, hem - 6, 68, hem - 3, '#6a604a')
        for _ in range(24):
            P.blob(R, P.rng.integers(0, 128), P.rng.integers(hem, 128), P.rng.uniform(1, 3), P.rng.uniform(1, 4), P.rng.uniform(0.75, 0.95))
        cs.cloth(P, cs.R_SLEEVE, '#4a4836', amp=0.1, streaks=0.1)
        for y in range(0, 7):
            P.hline(cs.R_SLEEVE, y, 0.8 + 0.02 * y)
        P.rect_mul(cs.R_SLEEVE, 20, 40, 44, 54, 0.85)  # the elbows worn dark
        cs.denim(P, cs.R_LEG, '#2c3644')
        P.blob(cs.R_LEG, 16, 50, 9, 10, 1.3, soft=0.9)
        P.vline(cs.R_LEG, 0, 0.7)
        P.vline(cs.R_LEG, 32, 1.12)
        for y in range(0, 8):
            P.hline(cs.R_LEG, y, 0.8 + 0.025 * y)
        P.fill(swatch(5), '#3e3c2e')  # lapel underside
        P.fill(swatch(4), '#44422f')  # collar
    else:
        # moss knit cardigan over a faded chambray shirt
        cs.knit(P, R, '#55502f', rib=3, amp=0.1)
        reg = P.region(R)
        yy, xx = np.mgrid[0:128, 0:128]
        u = (xx + 0.5) / 128
        top = zrow(B.shoulder_z + 0.05)
        vb = zrow(1.12 * K)
        vv = (yy - vb) / max(1, top - vb)
        half = 0.012 + 0.07 * np.clip(vv, 0, 1) ** 1.3
        m = (np.abs(u - 0.5) < half) & (yy > vb)
        shirt = cs.hexa('#5d6870')
        reg[m] = shirt * (0.9 + 0.12 * P.rng.random((int(m.sum()), 1)))
        # the shirt's placket, its buttons, the cardigan's button band and buttons
        P.vline(R, 64, 0.8, 1, vb, 128)
        for y in range(vb + 5, top - 2, 8):
            P.rect_set(R, 65, y, 66, y + 1, '#b8b4a8')
        for x in (61, 66):
            P.vline(R, x, 1.12, 2, 0, vb + 2)
        for y in range(hem + 6, vb + 2, 8):
            P.rect_set(R, 63, y, 66, y + 3, '#2a2418')
            P.rect_set(R, 64, y + 1, 65, y + 2, '#5a4a30')
        # ribbed hem band, patch pockets (stretched, one sagging with things in it), pilling
        for y in range(hem, hem + 6):
            P.hline(R, y, 0.9)
        for cx, sag in ((int(0.40 * 128), 0), (int(0.60 * 128), 3)):
            y0 = hem + 7
            P.rect_mul(R, cx - 8, y0 - sag, cx + 8, y0 + 14, 0.9)
            P.hline(R, y0 + 14, 1.2, 1, cx - 8, cx + 8)
        P.speckle(R, 0.12, 0.3)
        # trousers below the hem
        cs.cloth(P, (0, 0, 128, hem), '#35332e', amp=0.08, streaks=0.08)
        for _ in range(20):
            P.blob(R, P.rng.integers(0, 128), P.rng.integers(hem + 4, 128), P.rng.uniform(1, 3), P.rng.uniform(1, 3), P.rng.uniform(0.8, 0.95))
        cs.knit(P, cs.R_SLEEVE, '#55502f', rib=3, amp=0.1)
        for y in range(0, 8):
            P.hline(cs.R_SLEEVE, y, 0.86 if y % 2 else 1.05)   # ribbed cuffs
        P.blob(cs.R_SLEEVE, 32, 46, 9, 7, 0.0, col='#4a3a28', soft=0.4)  # leather elbow patches
        P.blob(cs.R_SLEEVE, 32, 46, 9, 7, 0.8, soft=0.2)
        P.blob(cs.R_SLEEVE, 12, 30, 3, 2, 0.7)  # a darn
        cs.cloth(P, cs.R_LEG, '#35332e', amp=0.08, streaks=0.1)
        P.vline(cs.R_LEG, 32, 0.7)  # pressed crease
        P.vline(cs.R_LEG, 0, 0.75)
        for y in range(0, 10):
            P.hline(cs.R_LEG, y, 0.82 + 0.018 * y)
        P.fill(swatch(4), '#5d6870')  # the shirt collar
        P.noise(swatch(4), 2, 0.1)
        # the apron: waxed canvas, oil and solder burns, a frayed hem, stitched edge
        A = cs.R_RIG_A
        cs.cloth(P, A, '#4b3d2c', amp=0.12, streaks=0.0)
        P.noise(A, 2, 0.08)
        for _ in range(14):
            P.blob(A, P.rng.integers(4, 60), P.rng.integers(4, 30), P.rng.uniform(1.5, 4), P.rng.uniform(1, 3), P.rng.uniform(0.6, 0.8))
        for _ in range(10):
            x, y = int(P.rng.integers(6, 58)), int(P.rng.integers(8, 28))
            P.rect_set(A, x, y, x + 1, y + 1, '#1e140c')
        P.hline(A, 1, 0.6)
        for x in range(0, 64, 2):
            P.rect_mul(A, x, 0, x + 1, 1, 0.5)
        for x in (2, 61):
            P.vline(A, x, 0.75)
        P.rect_mul(A, 0, 29, 64, 32, 0.8)  # the waist hem
        E = cs.R_EXTRA
        cs.cloth(P, E, '#433526', amp=0.12, streaks=0.0)
        P.rect_mul(E, 0, 0, 32, 2, 0.6)
        P.rect_mul(E, 0, 62, 32, 64, 0.6)
        P.vline(E, 1, 0.7)
        P.vline(E, 30, 0.7)
        P.blob(E, 16, 40, 8, 10, 0.75)
        # suit housing (as the figure's Halcyon box: warm grey plastic, the bezel lighter)
        S = cs.R_RIG_B
        P.fill(S, '#5a5244')
        P.noise(S, 6, 0.07)
        P.speckle(S, 0.12, 0.25)
        hv = lambda v: int(v * 32)  # noqa: E731
        P.rect_mul(S, 0, hv(0.0), 64, hv(0.28), 0.6)
        P.rect_mul(S, 0, hv(0.65), 64, hv(0.86), 1.2)
        P.hline(S, hv(0.65), 1.3)
        P.rect_mul(S, 0, hv(0.86), 64, 32, 0.25)
        P.rect_set(S, 40, hv(0.70), 46, hv(0.74), '#2a2620')
        P.rect_set(S, 8, hv(0.72), 9, hv(0.72) + 1, '#7a1a12')
        for _ in range(8):
            P.blob(S, P.rng.integers(0, 64), P.rng.integers(hv(0.3), hv(0.86)), P.rng.uniform(1, 2), P.rng.uniform(1, 2), 0.75)
        P.fill((128, 96, 144, 104), '#3a352c')
        cs.leather(P, cs.R_STRAP, '#4a4836')
    # shared: shoes, soles, skin of the hands, swatches
    cs.leather(P, cs.R_SHOE, '#2e2219' if not YOUNG else '#3a2a1c')
    P.rect_mul(cs.R_SHOE, 0, 16, 32, 24, 1.2)
    P.blob(cs.R_SHOE, 16, 21, 7, 3, 1.25)
    for y in (6, 9):
        P.hline(cs.R_SHOE, y, 0.72, 1, 4, 28)
    cs.leather(P, cs.R_SHAFT, '#2a1e16' if not YOUNG else '#35261a')
    if YOUNG:
        for x in range(2, 32, 5):
            P.rect_set(cs.R_SHAFT, x, 3, x + 1, 5, '#8a7a5a')  # boot hooks / laces
    P.fill(cs.R_SOLE, '#15120f')
    P.noise(cs.R_SOLE, 3, 0.2)
    P.rect_set(cs.R_SOLE, 0, 6, 32, 8, '#3b2f25')
    P.fill(cs.R_CAP, '#141210')
    skin = '#5a3a2a' if not YOUNG else '#5c3b2a'
    P.fill(cs.R_SKIN, skin)
    P.noise(cs.R_SKIN, 4, 0.06)
    P.rect_mul(cs.R_SKIN, 0, 0, 16, 6, 1.35)   # paler palms toward the fingertips
    P.hline(cs.R_SKIN, 14, 0.85)
    for k, col in {0: '#2a1f18', 1: '#6a5a44', 6: '#3a2e22', 8: '#8a6a2a', 9: '#6e2a22', 10: '#7a7a74', 11: '#8a6a3a', 12: '#26231e',
                   13: '#1e1d1b', 14: '#121212', 15: '#2c2b29', 16: '#8a8a86'}.items():
        P.fill(swatch(k), col)
        P.noise(swatch(k), 2, 0.08)
    if YOUNG:
        # the set: an orange-brown plastic cabinet gone dull, a black bezel, the recess dark
        A = cs.R_RIG_A
        P.fill(A, '#6a4a2e')
        P.noise(A, 6, 0.08)
        P.speckle(A, 0.15, 0.2)
        hv = lambda v: int(v * 32)  # noqa: E731
        for y in range(hv(0.0), hv(0.18)):
            P.hline(A, y, 0.7)
        for x in range(4, 64, 4):
            P.rect_mul(A, x, hv(0.05), x + 1, hv(0.16), 0.5)  # vents on the bell
        P.rect_set(A, 0, hv(0.66), 64, hv(0.84), '#1c1b1a')
        P.rect_mul(A, 0, hv(0.84), 64, 32, 0.3)
        P.rect_set(A, 49, hv(0.38), 55, hv(0.44), '#c8c0a8')  # a sticker on the side
        P.fill((128, 96, 144, 104), '#2a2018')
        cs.leather(P, cs.R_STRAP, '#2e3236')   # black nylon webbing
        for x in range(0, 32, 3):
            P.vline(cs.R_STRAP, x, 0.88)
        cs.duct_tape(P, cs.R_TAPE)
    P.posterize(64)
    Q = cs.to_512(P)
    look = dict(
        skin=skin, lip_up='#4a2a24', lip_lo='#5c352e', lip_hi='#77503f', lip_k=0.7, lip_w=1.12, lip_lo_h=0.0012,
        white='#a79d88', iris='#24170f', brow='#5f5a53' if not YOUNG else '#1c1612', brow_w=1.3, brow_k=0.75, brow_lift=0.4,
        hair='#2b2622' if not YOUNG else '#151210', nose_w=1.35, nostril='#1e110c', mouth='#1a0e0b', lash='#100907',
        rim='#5a3a30', rim_k=0.15, under_eye='#3a241b', tired=0.3, age=0.0 if YOUNG else 0.9, crease=0.68,
        beard=0.8, beard_col='#6f6a63' if not YOUNG else '#18130f', stubble=0.0, shade=1.0, hollow=1.2, fold=1.4,
        hairline_soft=0.002,
    )
    cs.paint_head_hi(Q, HEAD, look)
    cs.paint_hair_shell(Q, HEAD, '#3c3833' if not YOUNG else '#17130f', skin, style='crop', grey=0.42 if not YOUNG else 0.0)
    cs.paint_ears_lids(Q, '#56362a', '#4e3226', '#120a07')
    Q.posterize(64)
    return Q.save(path, f'T_{NAME}_D')


# ---------------------------------------------------------------------------
# takes
# ---------------------------------------------------------------------------

BLINK = cs.blink_fn((1.9, 5.6), HEAD.lid_open, 8.0)


def idle(t):
    rots, locs = cs.standing_idle(t, A_POSE, ARM_IN, breath=4.4 if not YOUNG else 4.0, sway=0.7 if not YOUNG else 1.0,
                                  neck_fwd=9.0 if not YOUNG else 4.0, head_fwd=-3.0 if not YOUNG else 1.5, head_turn=-1.5,
                                  hunch=3.0 if not YOUNG else 0.0, elbow=5.0)
    return rots, locs, cs.lids(BLINK, t)


def kneel(t):
    """Down on his right knee in a doorway, leaning in, the left hand out low toward a child."""
    br = 0.5 - 0.5 * math.cos(2 * math.pi * t / 3.0)
    drift = math.sin(2 * math.pi * t / 6.0)
    drop = B.knee_z + 0.03
    rots = [
        ('pelvis', (1, 0, 0), 4.0),
        ('thigh_l', (1, 0, 0), -82.0),       # left knee up, the foot planted ahead
        ('calf_l', (1, 0, 0), 84.0),
        ('foot_l', (1, 0, 0), -2.0),
        ('thigh_r', (1, 0, 0), 8.0),         # right knee on the floor
        ('calf_r', (1, 0, 0), 88.0),
        ('foot_r', (1, 0, 0), 40.0),
        ('ball_r', (1, 0, 0), -45.0),
        ('spine_01', (1, 0, 0), 8.0),
        ('spine_02', (1, 0, 0), 7.0 - 0.8 * br),
        ('spine_03', (1, 0, 0), 5.0 - 0.6 * br),
        ('spine_03', (0, 0, 1), 4.0 + 1.0 * drift),
        ('clavicle_l', (0, 1, 0), -1.0 * br),
        ('clavicle_r', (0, 1, 0), 1.0 * br),
        ('upperarm_r', (0, 1, 0), -A_POSE - ARM_IN),
        ('upperarm_r', (1, 0, 0), -14.0),
        ('lowerarm_r', (1, 0, 0), -55.0),     # the right forearm across the raised knee
        ('lowerarm_r', (0, 0, 1), -20.0),
        ('upperarm_l', (0, 1, 0), A_POSE + ARM_IN - 6.0),
        ('upperarm_l', (1, 0, 0), -38.0 - 2.0 * drift),   # the left hand reaching out, low
        ('lowerarm_l', (1, 0, 0), -22.0),
        ('lowerarm_l', (0, 0, 1), 14.0),
        ('hand_l', (0, 1, 0), 18.0),
        ('neck_01', (1, 0, 0), -4.0),
        ('head', (1, 0, 0), 2.0 + 1.5 * drift),
        ('head', (0, 0, 1), -6.0),
    ]
    return rots, {'pelvis': (0.0, -0.02, -drop)}, cs.lids(BLINK, t * 8.0 / 6.0)


def takes(ao, rest_ankles):
    out = []
    if YOUNG:
        out.append(cs.key_take(ao, f'A_{NAME}_Kneel', 6.0, 30, kneel, step=2))
    idle_act = cs.key_take(ao, f'A_{NAME}_Idle', 8.0, 30, idle, step=1, post=lambda a, t: ck.plant_feet(a, rest_ankles))
    return [idle_act] + out


def main():
    body_ob, scr, img = cs.build_mesh(NAME, body, paint, HEAD, root=ROOT)
    scr = [mk() for mk in screens()]
    for o in scr:
        cs.screen_material(o, 'M_Screen_Front' if o.name == 'screen_front' else 'M_Screen_Back')
    cs.rig_and_export(NAME, body_ob, scr, img, B, HEAD, takes, f'public/assets/models/{"okoye_young" if YOUNG else "okoye"}.glb',
                      H, (H - 0.11, 0.36), flags=FLAGS, root=ROOT, a_pose=A_POSE)


main()
