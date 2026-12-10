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

Okoye's optional part `opt_rig` (2.7: the signal rig he wears out to Leah): an aluminium
pack frame round the back unit (two rails), a transmitter box bolted across their feet at
the small of his back, and a tall whip antenna over his right
shoulder (~44 triangles: SK_Okoye is at the budget without it). Its own mesh on the body's material; every `opt_*` mesh is hidden
when the GLB loads (prepareLoadedModel), so 1.2/2.3/2.5b never see it: a scene shows it with
`getObjectByName('opt_rig').visible = true`. Unreal: the same mesh is a material section
of SK_Okoye (slot M_Okoye, section opt_rig), hidden by default; the scene shows it.

Takes: A_Okoye_Idle (8 s), A_Okoye_Shout (2 s once: from the idle, the right arm thrown up
over his head waving wide, the left hand out beckoning, leaning in, the head up to call; back
to the idle by its end); A_OkoyeYoung_Idle (8 s) and A_OkoyeYoung_Kneel (6 s loop:
down on his right knee in a doorway, leaning in, his left hand reaching out low).
The jaw is left unkeyed (the game drives it).

Writes art/source/SK_<Name>.blend, art/textures/T_<Name>_D.png (512: the face at 2x),
art/export/unreal/SK_<Name>.fbx, public/assets/models/SK_<Name>.glb,
art/previews/SK_<Name>_*.png (Okoye also SK_Okoye_Shout_mid_{front,threequarter}.png: the shout at 0.9 s).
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
YOUNG = 'young' in FLAGS
NAME = 'OkoyeYoung' if YOUNG else 'Okoye'
H = 1.77 if YOUNG else 1.755
K = H / 1.68

B = pk.BodySpec(
    k=K, sw=0.196, neck_r=0.058 if YOUNG else 0.064,  # ART r6 #2: an old man's neck is thick, not a stalk
    chest=(1.26 * K, 0.172, 0.118, 0.110), waist=(1.08 * K, 0.152 if YOUNG else 0.158, 0.102, 0.094),
    hip=(0.93 * K, 0.160, 0.096, 0.104), seat=(0.84 * K, 0.160, 0.094, 0.110), crotch=0.78 * K,
    hip_x=0.090, foot_x=0.100, arm_r=0.046, fore_r=0.041, wrist_r=0.031,
    thigh_r=0.074, knee_r=0.055, calf_r=0.053, ankle_r=0.043, hand_s=1.10,
    belly=0.0 if YOUNG else 0.016, stoop=0.0 if YOUNG else 0.012,
    elbow_z=1.09 * K, wrist_z=0.882 * K,
)

FEAT_OLD = dict(brow=1.7, glabella=1.6, sockets=1.2, undereye=1.7, cheekbones=1.1, hollows=1.35, chin=1.15, jawangle=1.15,
                upperlip=1.8, lowerlip=2.0, nostrils=1.25, bridge=1.0, temples=1.3, mouthline=1.3,
                beard=0.0024, moustache=0.0016)
FEAT_YOUNG = dict(FEAT_OLD, hollows=1.05, undereye=1.0, temples=1.0, beard=0.0028, moustache=0.0018)
HEAD = pk.Head.scaled(
    s=1.07, eye=H - 0.109 - 0.003 - 0.008, y0=-0.004 if YOUNG else -0.016,
    feat=FEAT_YOUNG if YOUNG else FEAT_OLD, nose=0.8, nose_w=1.45, jaw_w=1.10, cheek_w=1.03, ear=1.0, neck_w=1.25 if YOUNG else 1.5,
    # ART r6 #2 (the radio cut shows him in profile): three more loops from under the chin round the
    # jaw's turn, so the jaw line is a curve and not one faceted step from the neck to the chin
    extra_rows=() if YOUNG else (1.478, 1.493, 1.506, 1.518),
    lid_open=0.24 if YOUNG else 0.30, eye_w=11.0,
    hairline=[1.643, 1.645, 1.643, 1.636, 1.612, 1.592, 1.55, 1.50, 1.488] if YOUNG else [1.650, 1.652, 1.653, 1.648, 1.626, 1.596, 1.552, 1.50, 1.486],
)
HAIR = dict(style='crop', thick=1.15 if YOUNG else 0.62)  # close-cropped: a few millimetres of coils, never a cap

J = B.joints(HEAD)
A_POSE = 30.0
# Phase 8 (late-PS2 look, rendered sharp): the lead cast ships its atlas at the painted 512 px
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

ARM_IN = 3.0


# ---------------------------------------------------------------------------
# geometry
# ---------------------------------------------------------------------------

def body(b):
    hem = B.hip[0] - (0.02 if YOUNG else 0.03)
    pk.body_torso(b, B, J, hem=(hem, 0.05), flare=0.025)
    pk.tally(b, 'torso')
    # the old man's shirt collar stands up round his neck under the cardigan (ART r6 #2: the head
    # used to float on a bare stalk of neck over a low band)
    pk.collar_band(b, B, h=0.034 if YOUNG else 0.05, out=0.008 if YOUNG else 0.012, open_front=True, uv=swatch(4))
    m0 = b.mark()
    pk.tally(b, 'collar')
    pk.body_arm(b, B, J, puff=1.04)
    pk.tally(b, 'arm')
    pk.body_hand(b, B, J, turn=40)
    pk.tally(b, 'hand')
    pk.body_leg(b, B, J, flare=1.08 if YOUNG else 1.04, hem_bunch=1.0, hem=None if YOUNG else 0.092)
    pk.body_shoe(b, B, J, scale=1.07, shaft_top=0.15 if YOUNG else 0.075, heel=0.028 if YOUNG else 0.022, sole=0.017 if YOUNG else 0.013)
    pk.tally(b, 'leg+shoe')
    b.mirror_from(*m0)
    pk.tally(b, 'mirror')
    if YOUNG:
        lapels(b)
        tv_rig(b)
    else:
        apron(b)
        pk.tally(b, 'apron')
        suit(b)
    pk.tally(b, 'rig')
    v0 = len(b.co)
    pk.build_head(b, HEAD)
    pk.hair_style(b, HEAD, HAIR)
    pk.tally(b, 'head')
    if not YOUNG:
        pk.glasses(b, HEAD, drop=0.0065)
        pk.tally(b, 'glasses')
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
    b.loft(rings, pk.R_RIG_A, v_list=vl, u_list=[kk / (2 * n) for kk in range(2 * n + 1)])
    pk.orient(b, f0, len(b.faces), f0 + 2, lambda c: Vector((c.x, c.y, 0)))
    # the waist string's tied ends hanging at the back (the string itself runs under the cardigan's hem)
    b.ribbon([(-0.02, 0.095, zt), (-0.03, 0.102, zt - 0.06), (-0.025, 0.100, zt - 0.13)], [(0, 1, 0)] * 3, 0.012, 0.003, lambda p: {'pelvis': 1.0}, swatch(6))
    b.ribbon([(0.02, 0.095, zt), (0.04, 0.100, zt - 0.05), (0.045, 0.098, zt - 0.11)], [(0, 1, 0)] * 3, 0.012, 0.003, lambda p: {'pelvis': 1.0}, swatch(6))
    # the pocket on his right, and the tools in it
    pz = B.crotch - 0.01
    px = -0.075
    py = -(B.seat[2] + 0.022) * 0.92 - 0.004
    pw = lambda p: wsum({'pelvis': 0.5}, sided('thigh', 0.5, p, 0.06))  # noqa: E731
    b.box((px, py, pz), (0.15, 0.010, 0.13), pw, pk.R_EXTRA)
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
    """
    The Halcyon citizen suit as he wears it: the same harness as everyone's (peoplekit.suit:
    shoulder straps over the cardigan with their buckles, the cinch round his ribs buckled
    on his right), a size small for him so the chest unit rides a little high and tips out
    on its straps; the back unit between his shoulder blades. Both are full tube housings
    (peoplekit.CRT_DEPTH deep), never boards. Plus the battery on his hip and its lead.
    """
    S = pk.suit_spec(B, front=(0.34, 0.262, 0.18), back=(0.29, 0.225, 0.15), zc_f=1.222 * K, gap=0.010,
                     strap_x=0.60, strap_w=0.036, tilt=7.0)
    S.update(uv_housing=pk.R_RIG_B, uv_housing_back=pk.R_RIG_BACK, uv_strap=pk.R_BELT, uv_metal=swatch(10), knob_uv=swatch(12))
    front, back = pk.suit(b, S)
    SUIT['front'], SUIT['back'] = front, back
    # the battery on his left hip, clipped to the apron string; its lead up to the chest unit's flank
    hip = lambda p: {'pelvis': 0.6, 'spine_01': 0.4}  # noqa: E731
    bx = Vector((0.175, -0.035, B.hip[0] + 0.035))
    b.box(bx, (0.046, 0.080, 0.115), hip, swatch(13), rot=Matrix.Rotation(math.radians(16), 3, 'Z'))
    f = front.front - front.d * (S['df'] * 0.55) + front.a * (S['wf'] * 0.5) - front.up * (S['hf'] * 0.3)
    lead = [(bx.x + 0.01, bx.y - 0.02, bx.z + 0.06), (bx.x + 0.02, bx.y - 0.05, bx.z + 0.10), (bx.x + 0.005, bx.y - 0.10, bx.z + 0.15),
            (f.x + 0.004, f.y, f.z - 0.05), tuple(f)]
    b.ribbon(lead, [(1, -0.4, 0)] * 5, 0.009, 0.008, lambda p: {'spine_01': 0.4, 'spine_02': 0.3, 'spine_03': 0.3}, swatch(14))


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
    org, d, a, up = pk.tv_frame(zc, y0, tilt_deg=4)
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
    front = pk.crt(b, org, d, a, up, spec, w, pk.R_RIG_A, pk.R_RIG_BACK).front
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
                 lambda p: {'spine_03': 1.0} if p.z > B.chest[0] - 0.03 else {'spine_03': 0.6, 'spine_02': 0.4}, pk.R_BELT, caps=False)
    m0 = b.mark()
    strap_w = lambda p: wsum({'spine_03': 0.6}, sided('clavicle', 0.4, p)) if p.z > sz - 0.02 and abs(p.x) > 0.06 else {'spine_03': 1.0}  # noqa: E731
    path = [(0.095, -0.17, zc + 0.10), (0.11, -0.12, sz - 0.02), (0.118, -0.07, sz + 0.02), (0.124, -0.01, sz + 0.045), (0.12, 0.05, sz + 0.03),
            (0.112, B.chest[3] + 0.005, sz - 0.03), (0.105, B.chest[3] + 0.012, zc + 0.05)]
    nrm = [(Vector(p) - Vector((0, 0, sz - 0.1))).normalized() for p in path]
    b.ribbon(path, nrm, 0.032, 0.004, strap_w, pk.R_BELT)
    b.mirror_from(*m0)
    # duct tape: over the top corners onto the webbing, and a wrap round the right strap
    for s in (1, -1):
        c0 = org + d * 0.150 + a * (s * 0.118) + up * 0.097
        path = [c0 + up * 0.0 + d * 0.03, c0 + a * (s * 0.006) + d * 0.0, c0 + a * (s * 0.008) - up * 0.06 - d * 0.01]
        b.ribbon([tuple(p) for p in path], [tuple((up + a * s).normalized()), tuple((up + a * s).normalized()), tuple(a * s)], 0.045, 0.0018, lambda p: w, pk.R_TAPE, caps=False)
    tb = org + d * 0.04 + up * 0.11
    b.ribbon([tuple(tb - a * 0.07), tuple(tb + up * 0.004), tuple(tb + a * 0.07)], [tuple(up)] * 3, 0.05, 0.0018, lambda p: w, pk.R_TAPE, caps=False)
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


def signal_rig():
    """
    opt_rig (Okoye only): the homemade signal rig on a pack frame round his suit's back unit,
    clear of its screen (the back static still shows between the rails). Built in its own
    Builder on the body's atlas swatches; weighted to the spine like the back unit.
    """
    b = ck.Builder()
    bk = SUIT['back']
    c, d, a, up = bk.front, bk.d, bk.a, bk.up
    # a right-handed box frame (the back unit's `a` runs along its glass's u, mirrored from behind)
    ax = a if a.cross(d).dot(up) > 0 else -a
    R = Matrix((tuple(ax), tuple(d), tuple(up))).transposed()
    hi = {'spine_03': 1.0}
    lo = lambda p: {'spine_02': 0.5, 'spine_03': 0.5}  # noqa: E731
    base = c - d * 0.07
    # the two rails either side of the back unit, from the small of his back to over his shoulders
    for sx in (1, -1):
        r0 = base + a * (sx * 0.185) - up * 0.27   # foot inside the transmitter
        r1 = base + a * (sx * 0.185) + up * 0.20
        fa, fb = frame_for(r1 - r0, FRONT)
        b.loft([Ring(r0, prof(4, 0.009, 0.009, 0.009, 2.0), hi, fa, fb), Ring(r1, prof(4, 0.009, 0.009, 0.009, 2.0), hi, fa, fb)], swatch(16))   # open tubes: no caps (the budget)
    # the transmitter: a dented box bolted across the rails' feet under the unit
    tx = base + d * 0.02 - up * 0.245
    b.box(tx, (0.37, 0.10, 0.11), lo, swatch(13), rot=R)
    # the whip antenna off the right rail's top (his right: -x), raked back, tapering
    ant0 = base + a * (-0.185 if a.x > 0 else 0.185) + up * 0.20
    ant1 = ant0 + Vector((-0.06, 0.12, 0.62))
    for p0, p1, r in ((ant0, ant1, 0.005),):
        aa, bb = frame_for(p1 - p0, FRONT)
        b.loft([Ring(p0, prof(3, r, r, r, 2.0), hi, aa, bb), Ring(p1, prof(3, r * 0.5, r * 0.5, r * 0.5, 2.0), hi, aa, bb)], swatch(16))
    return b.to_object('opt_rig', sharp_angle=55)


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
    if not YOUNG:
        # the glass sits nearly flush and domed, so the static still reads glancing past him at the bench
        return [pk.suit_screen('screen_front', SUIT['front'], inset=0.004, bulge=0.012),
                pk.suit_screen('screen_back', SUIT['back'], inset=0.004, bulge=0.012)]
    f, d, a, up, W, Hh = SUIT['front']
    return [pk.screen_mesh('screen_front', f - d * 0.008, d, a, up, W * 0.96, Hh * 0.96, 0.006)]


# ---------------------------------------------------------------------------
# texture
# ---------------------------------------------------------------------------

def zrow(z, rows=128):
    z0, z1 = B.crotch - 0.005, B.shoulder_z + 0.050
    return int(np.clip((z - z0) / (z1 - z0), 0, 1) * (rows - 1))


def paint(path):
    P = ck.Painter(256, seed=41 if YOUNG else 37)
    R = pk.R_TORSO
    hem = zrow(B.hip[0] - (0.02 if YOUNG else 0.03))
    if YOUNG:
        # olive canvas work jacket open over a flannel shirt
        pk.cloth(P, R, '#4a4836', amp=0.1, streaks=0.12)
        shirt = ck.Painter(256, seed=3)
        pk.plaid(shirt, R, '#4b2e2a', '#6e5a3e', '#1e1a1a', period=7, amp=0.45)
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
        pk.denim(P, (0, 0, 128, hem), '#2c3644')
        P.rect_mul(R, 0, hem - 6, 128, hem - 3, 0.6)  # belt
        P.rect_set(R, 60, hem - 6, 68, hem - 3, '#6a604a')
        for _ in range(24):
            P.blob(R, P.rng.integers(0, 128), P.rng.integers(hem, 128), P.rng.uniform(1, 3), P.rng.uniform(1, 4), P.rng.uniform(0.75, 0.95))
        pk.cloth(P, pk.R_SLEEVE, '#4a4836', amp=0.1, streaks=0.1)
        for y in range(0, 7):
            P.hline(pk.R_SLEEVE, y, 0.8 + 0.02 * y)
        P.rect_mul(pk.R_SLEEVE, 20, 40, 44, 54, 0.85)  # the elbows worn dark
        pk.denim(P, pk.R_LEG, '#2c3644')
        P.blob(pk.R_LEG, 16, 50, 9, 10, 1.3, soft=0.9)
        P.vline(pk.R_LEG, 0, 0.7)
        P.vline(pk.R_LEG, 32, 1.12)
        for y in range(0, 8):
            P.hline(pk.R_LEG, y, 0.8 + 0.025 * y)
        P.fill(swatch(5), '#3e3c2e')  # lapel underside
        P.fill(swatch(4), '#44422f')  # collar
    else:
        # moss knit cardigan over a faded chambray shirt
        pk.knit(P, R, '#55502f', rib=3, amp=0.1)
        reg = P.region(R)
        yy, xx = np.mgrid[0:128, 0:128]
        u = (xx + 0.5) / 128
        top = zrow(B.shoulder_z + 0.05)
        vb = zrow(1.12 * K)
        vv = (yy - vb) / max(1, top - vb)
        half = 0.012 + 0.07 * np.clip(vv, 0, 1) ** 1.3
        m = (np.abs(u - 0.5) < half) & (yy > vb)
        # faded chambray gone grey-blue with age and in the cardigan's shadow: a woven grain and
        # a darker fall under the collar, so the V never reads as a flat pale-blue bib
        sh = ck.Painter(256, seed=9)
        pk.cloth(sh, R, '#465058', amp=0.12, streaks=0.1, cell=3)
        sreg = sh.region(R)
        fall = np.clip((yy - (top - 18)) / 18.0, 0, 1)[..., None]
        reg[m] = (sreg * (1.0 - 0.3 * fall))[m]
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
        pk.cloth(P, (0, 0, 128, hem), '#35332e', amp=0.08, streaks=0.08)
        for _ in range(20):
            P.blob(R, P.rng.integers(0, 128), P.rng.integers(hem + 4, 128), P.rng.uniform(1, 3), P.rng.uniform(1, 3), P.rng.uniform(0.8, 0.95))
        pk.knit(P, pk.R_SLEEVE, '#55502f', rib=3, amp=0.1)
        for y in range(0, 8):
            P.hline(pk.R_SLEEVE, y, 0.86 if y % 2 else 1.05)   # ribbed cuffs
        P.blob(pk.R_SLEEVE, 32, 46, 9, 7, 0.0, col='#4a3a28', soft=0.4)  # leather elbow patches
        P.blob(pk.R_SLEEVE, 32, 46, 9, 7, 0.8, soft=0.2)
        P.blob(pk.R_SLEEVE, 12, 30, 3, 2, 0.7)  # a darn
        pk.cloth(P, pk.R_LEG, '#35332e', amp=0.08, streaks=0.1)
        P.vline(pk.R_LEG, 32, 0.7)  # pressed crease
        P.vline(pk.R_LEG, 0, 0.75)
        for y in range(0, 10):
            P.hline(pk.R_LEG, y, 0.82 + 0.018 * y)
        pk.cloth(P, swatch(4), '#4a545c', amp=0.12, streaks=0.0, cell=3)  # the shirt collar
        # the apron: waxed canvas, oil and solder burns, a frayed hem, stitched edge
        A = pk.R_RIG_A
        pk.cloth(P, A, '#4b3d2c', amp=0.12, streaks=0.0)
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
        E = pk.R_EXTRA
        pk.cloth(P, E, '#433526', amp=0.12, streaks=0.0)
        P.rect_mul(E, 0, 0, 32, 2, 0.6)
        P.rect_mul(E, 0, 62, 32, 64, 0.6)
        P.vline(E, 1, 0.7)
        P.vline(E, 30, 0.7)
        P.blob(E, 16, 40, 8, 10, 0.75)
        # suit housing (ART r6 #2: it read as a cardboard box under the bench lamp: a warm brown
        # fill with big vertical slats on its flanks): moulded charcoal plastic, cool against the
        # warm shop, the bell behind graded dark, the flanks with a moulded seam, a grid of small
        # speaker holes and a pale rating label, the bezel a lighter grey with a catch-light on its
        # outer chamfer and a dark lip into the recess, a red standby pip: a tube set, not a crate
        S = pk.R_RIG_B
        P.fill(S, '#3b3d3e')
        P.noise(S, 6, 0.06)
        P.noise(S, 2, 0.04)
        P.speckle(S, 0.1, 0.2)
        hv = lambda v: int(v * 32)  # noqa: E731
        reg = P.region(S)
        for y in range(hv(0.0), hv(0.28)):
            reg[y] *= 0.45 + 0.35 * (y / hv(0.28))          # the bell, shading down to the back plate
        P.hline(S, hv(0.28), 1.25)                          # the bell's shoulder catches the light
        P.hline(S, hv(0.46), 0.7)                           # the mould's parting line round the cabinet
        P.hline(S, hv(0.46) + 1, 1.15)
        for u0 in (0.25, 0.75):
            x0 = int(u0 * 64)
            P.rect_mul(S, x0, hv(0.28), x0 + 8, hv(0.65), 0.8)   # the flank turned from the lamp
            for gy in range(hv(0.31), hv(0.44), 2):          # speaker holes, a 3 x 3 grid
                for gx in range(x0 + 2, x0 + 7, 2):
                    P.rect_mul(S, gx, gy, gx + 1, gy + 1, 0.45)
        P.rect_set(S, 22, hv(0.50), 29, hv(0.60), '#9a968a')    # the rating label (front flank)
        P.hline(S, hv(0.53), 0.7, 1, 23, 28)
        P.hline(S, hv(0.56), 0.7, 1, 23, 27)
        P.rect_mul(S, 0, hv(0.65), 64, hv(0.86), 1.45)       # the bezel, lighter plastic
        P.hline(S, hv(0.65), 1.7)                            # catch-light on the outer chamfer
        P.hline(S, hv(0.66), 1.3)
        P.hline(S, hv(0.85), 0.45)                           # the lip into the recess
        P.rect_mul(S, 0, hv(0.86), 64, 32, 0.22)             # the recess
        P.rect_set(S, 40, hv(0.70), 46, hv(0.74), '#26282a')  # the maker's badge
        P.rect_set(S, 41, hv(0.715), 45, hv(0.725), '#8a8c88')
        P.rect_set(S, 8, hv(0.72), 9, hv(0.72) + 1, '#b0281a')  # standby pip
        for _ in range(8):
            P.blob(S, P.rng.integers(0, 64), P.rng.integers(hv(0.3), hv(0.86)), P.rng.uniform(1, 2), P.rng.uniform(1, 2), 0.8)
        P.fill((128, 96, 144, 104), '#262728')  # the back plate (R_RIG_BACK)
        pk.leather(P, pk.R_BELT, '#4a4836')
    # shared: shoes, soles, skin of the hands, swatches
    pk.leather(P, pk.R_BOOT, '#2e2219' if not YOUNG else '#3a2a1c')
    P.rect_mul(pk.R_BOOT, 0, 16, 32, 24, 1.2)
    P.blob(pk.R_BOOT, 16, 21, 7, 3, 1.25)
    for y in (6, 9):
        P.hline(pk.R_BOOT, y, 0.72, 1, 4, 28)
    pk.leather(P, pk.R_SHAFT, '#2a1e16' if not YOUNG else '#35261a')
    if YOUNG:
        for x in range(2, 32, 5):
            P.rect_set(pk.R_SHAFT, x, 3, x + 1, 5, '#8a7a5a')  # boot hooks / laces
    P.fill(pk.R_SOLE, '#15120f')
    P.noise(pk.R_SOLE, 3, 0.2)
    P.rect_set(pk.R_SOLE, 0, 6, 32, 8, '#3b2f25')
    P.fill(pk.R_CAP, '#141210')
    skin = '#5a3a2a' if not YOUNG else '#5c3b2a'
    P.fill(pk.R_SKIN, skin)
    P.noise(pk.R_SKIN, 4, 0.06)
    P.rect_mul(pk.R_SKIN, 0, 0, 16, 6, 1.35)   # paler palms toward the fingertips
    P.hline(pk.R_SKIN, 14, 0.85)
    for k, col in {0: '#2a1f18', 1: '#6a5a44', 6: '#3a2e22', 8: '#8a6a2a', 9: '#6e2a22', 10: '#7a7a74', 11: '#8a6a3a', 12: '#26231e',
                   13: '#1e1d1b', 14: '#121212', 15: '#2c2b29', 16: '#8a8a86'}.items():
        P.fill(swatch(k), col)
        P.noise(swatch(k), 2, 0.08)
    if YOUNG:
        # the set: an orange-brown plastic cabinet gone dull, a black bezel, the recess dark
        A = pk.R_RIG_A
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
        pk.leather(P, pk.R_BELT, '#2e3236')   # black nylon webbing
        for x in range(0, 32, 3):
            P.vline(pk.R_BELT, x, 0.88)
        pk.duct_tape(P, pk.R_TAPE)
    P.posterize(64)
    Q = pk.to_512(P)
    pal = pk.soft_shading(shade=1.0, hollow=1.2, fold=1.4)
    pal.update(
        skin=skin, lip_up='#4a2a24', lip_lo='#5c352e', lip_hi='#77503f', lip_k=0.7, lip_w=1.12, lip_lo_h=0.0012,
        white='#a79d88', iris='#24170f', brow='#5f5a53' if not YOUNG else '#1c1612', brow_w=1.3, brow_k=0.75, brow_lift=0.4,
        hair='#2b2622' if not YOUNG else '#151210', nose_w=1.35, nostril='#1e110c', lip_line='#1a0e0b', lash='#100907',
        rim=('#5a3a30', 0.15), under_eye=('#3a241b', 0.3), age=0.0 if YOUNG else 0.9, crease=0.68,
        beard=('#6f6a63' if not YOUNG else '#18130f', 0.8), hairline_soft=0.002,
    )
    # warm shadows on the cast's one paint (ART r8 #5): the form's shade falls to red-brown, not grey
    pal.update(planes=1.1, bands=0.5, catch='#ece6dc', catch_k=0.9, catch_size=1.5, hairline_fuzz=0.006, warm_shadow=0.6, mottle=0.5)
    pk.paint_face(Q, HEAD, pal)
    pk.paint_hair_shell(Q, '#3c3833' if not YOUNG else '#17130f', skin=skin, style='crop', grey=0.3 if not YOUNG else 0.0, edge=0.14)
    pk.paint_ears_lids(Q, '#56362a', '#4e3226', '#120a07')
    Q.posterize(64)
    img = Q.save(path, f'T_{NAME}_D', ship=ck.SHIP_TEXTURE if YOUNG else SHIP)
    faces = pk.save_expressions(Q, NAME, path)
    if not YOUNG:
        ship_faces(faces)   # T_<Name>_{Sad,Smile,Fear}_D (faceExpressions.ts)
    return img


# ---------------------------------------------------------------------------
# takes
# ---------------------------------------------------------------------------

BLINK = pk.blink_fn((1.9, 5.6), HEAD.lid_open, 8.0)


def idle(t):
    rots, locs = pk.standing_idle(t, A_POSE, ARM_IN, breath=4.4 if not YOUNG else 4.0, sway=0.7 if not YOUNG else 1.0,
                                  neck_fwd=6.5 if not YOUNG else 4.0, head_fwd=-3.0 if not YOUNG else 1.5, head_turn=-1.5,
                                  hunch=3.0 if not YOUNG else 0.0, elbow=5.0)
    if not YOUNG:
        rots = rots + shop_arms(t)
    return rots, locs, pk.lids(BLINK, t)


def shop_arms(t):
    """
    Behind his counter (1.2, the shop and the bench cues all play this take): the forearms
    come forward and the hands meet loosely in front of the apron under the chest unit,
    the right thumb working over the left knuckles (an old man's patience), the elbows
    a little out. Seen in profile at the bench the arm reads against the cardigan, never
    hidden behind the housing; the hands stay clear of the box (charkit.assert_hands_clear).
    """
    fid = math.sin(2 * math.pi * t / 2.2)
    br = 0.5 - 0.5 * math.cos(2 * math.pi * t / 4.4)
    return [
        ('upperarm_l', (1, 0, 0), -7.0 - 0.6 * br), ('upperarm_r', (1, 0, 0), -7.0 - 0.6 * br),
        ('upperarm_l', (0, 1, 0), -3.0), ('upperarm_r', (0, 1, 0), 3.0),
        ('lowerarm_l', (1, 0, 0), -30.0), ('lowerarm_r', (1, 0, 0), -32.0 - 1.5 * fid),
        ('lowerarm_l', (0, 0, 1), -38.0), ('lowerarm_r', (0, 0, 1), 40.0),
        ('hand_l', (0, 1, 0), 24.0), ('hand_r', (0, 1, 0), -30.0 - 4.0 * fid),
        ('hand_l', (1, 0, 0), -8.0), ('hand_r', (1, 0, 0), -12.0),
    ]


SHOUT_SECONDS = 2.0


def shout(t):
    """
    A_Okoye_Shout (2.7: he sees her from his door): from the idle, the right arm thrown up
    over his head, waving wide (the forearm sweeping), the left hand out to the side and
    forward, beckoning; leaning in from the hips, the head up to call. Back to the idle by
    the end (it plays once, then the idle).
    """
    rots, locs = pk.standing_idle(t, A_POSE, ARM_IN, breath=4.4, sway=0.7, neck_fwd=6.5, head_fwd=-3.0, head_turn=-1.5, hunch=3.0, elbow=5.0)
    k = smooth(0.0, 0.32, t) * (1.0 - smooth(1.55, SHOUT_SECONDS, t))
    wave = math.sin(2 * math.pi * (t - 0.25) / 0.55) * smooth(0.25, 0.45, t)
    beck = math.sin(2 * math.pi * t / 0.7)
    rots = rots + [
        ('spine_01', (1, 0, 0), 5.0 * k),
        ('spine_02', (1, 0, 0), 4.0 * k),
        ('spine_03', (0, 0, 1), -5.0 * k),
        ('clavicle_r', (0, 1, 0), 14.0 * k),
        ('upperarm_r', (0, 1, 0), 138.0 * k),
        ('upperarm_r', (1, 0, 0), -10.0 * k),
        ('lowerarm_r', (1, 0, 0), -26.0 * k),
        ('lowerarm_r', (0, 1, 0), 24.0 * k * wave),
        ('hand_r', (0, 1, 0), 10.0 * k * wave),
        ('upperarm_l', (0, 1, 0), -34.0 * k),
        ('upperarm_l', (1, 0, 0), -28.0 * k),
        ('lowerarm_l', (1, 0, 0), (-30.0 - 14.0 * beck) * k),
        ('hand_l', (1, 0, 0), (-10.0 - 12.0 * beck) * k),
        ('neck_01', (1, 0, 0), -9.0 * k),
        ('head', (1, 0, 0), -7.0 * k),
        ('head', (0, 0, 1), 4.0 * k),
    ]
    return rots, locs, pk.lids(BLINK, t)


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
    return rots, {'pelvis': (0.0, -0.02, -drop)}, pk.lids(BLINK, t * 8.0 / 6.0)


def main():
    pk.new_scene()
    b = ck.Builder()
    body(b)
    body_ob = b.to_object(f'SK_{NAME}', sharp_angle=60)
    img = paint(os.path.join(ROOT, f'art/textures/T_{NAME}_D.png'))
    scr = screens()
    meshes = [(body_ob, ck.make_material(f'M_{NAME}', img))] + pk.screen_pair_materials(scr)
    if not YOUNG:
        meshes.append((signal_rig(), meshes[0][1]))   # opt_rig: hidden at load, 2.7 shows it
    takes = [pk.Take('Kneel', 6.0, kneel, step=2, plant=False)] if YOUNG else [pk.Take('Shout', SHOUT_SECONDS, shout)]
    ao, _, actions = pk.finish(NAME, f'SK_{NAME}.glb', meshes, HEAD, J, A_POSE, idle, 8.0, height=H, takes=takes)   # the kit's 2,990: he stands in 2.7's street, whose scene graph is at its cap
    # the .blend before the previews: it never carries the preview studio, so a no-previews rebuild writes the same file
    pk.save_blend(NAME, img)
    pk.previews(NAME, H, FLAGS, HEAD, ao, actions)
    if not YOUNG and 'no-previews' not in FLAGS:
        # the shout at its height (the take's previews are its first frame: the idle)
        ao.animation_data.action = actions[1]
        pk.render_previews(os.path.join(ROOT, 'art/previews/SK_Okoye_Shout_mid'), H, views=(('front', 0), ('threequarter', 35)), frame=27,
                           zrange=pk.posed_z_range(27))
        ao.animation_data.action = actions[0]
        bpy.context.scene.frame_set(0)


main()
