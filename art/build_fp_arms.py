"""
SK_LeahArms / SK_LeahYoungArms: Leah's first-person arms (asset ids model.arms.leah,
model.arms.leah_young), the hands the player sees in her own view.

    <blender python> art/build_fp_arms.py -- [rig=adult|home|young] [no-previews]

Two rigs, one script, built only from the shoulders down (a first-person arms mesh, as
UE5's SK_Mannequin_Arms): sleeves, cuffs and hands, low poly (under 1,800 triangles a rig: the
hands are about 580 each, eight-sided segmented fingers with knuckles and rounded pads, the thumb
rooted in the palm with a jointed, tapering pad, nails),
on the people's Mannequin skeleton (root, pelvis, spine_01-03, neck_01, head, clavicle /
upperarm / lowerarm / hand, and the Mannequin's fingers: thumb_01-03, index_01-03,
middle_01-03, ring_01-03, pinky_01-03, each side), so the takes retarget to the UE5
Mannequin's arms.

- SK_LeahArms (adult, 1.688 m): her dark wool coat's sleeves (SK_Leah's coat: the same
  charcoal-brown wool, the worn cuff), an oatmeal jumper's ribbed cuff showing under it,
  bare hands (cold knuckles, short nails). Optional parts, hidden unless a take shows
  them: `phone` + `phone_screen` (her 2017 smartphone, a slim glass slab, held in the right hand to read a
  text; the runtime lights the screen).
- SK_LeahArms_Home (rig=home): the same arms, takes and phone at home in 1.5-1.8, in SK_LeahHome's
  oatmeal rib-knit jumper (no coat): a closer sleeve, the snug rib cuff at the wrist. A variant
  of SK_LeahArms: its takes keep SK_LeahArms' names (A_LeahArms_*, one montage set in Unreal).
- SK_LeahYoungArms (nine, 1.32 m): her mother's oversized oatmeal cardigan, its sleeves
  down over her wrists (SK_LeahYoung's cardigan), the faded blue flannel pyjama cuff
  showing inside it, a child's hands.

The rest pose is the A-pose (arms 40 degrees down from level, palms in), like every
character. The takes are authored for the camera: every hand target is written in the
eye's frame (x to Leah's right, forward, up; metres from her eye, EYE below) and solved
onto the arm with an analytic two-bone IK (the elbow toward a pole, the forearm carrying
60 % of the hand's twist), the fingers curled bone by bone.

Takes (30 fps, `A_<Name>_<Take>`; the idle first):
  adult: A_LeahArms_Idle (arms down at her sides: out of view, the hidden default),
         A_LeahArms_TurnLock (thumb-turn: pinch, a twist that holds, a tremor, let go),
         A_LeahArms_PullChain (the chain's knob: pinch, a tug along the track, held, again),
         A_LeahArms_TouchFrame (two fingers lift the photo frame's corner and tilt it straight),
         A_LeahArms_TakeSuit (both hands lift the suit off its charger hook, down to her chest),
         A_LeahArms_PhoneRead (the phone up to read a text, held, lowered),
         A_LeahArms_TakeScreen (both hands take Mrs. Adeyemi's suit off the counter, a look, lowered),
         A_LeahArms_GripPhone, A_LeahArms_GripSuit, A_LeahArms_GripCarry (the three grips held: 2 s
         loops, the hand poses for a layered blend in Unreal),
         A_LeahArms_Yanked (2.7: both hands fly up splayed, claw at air, thrown wide, fall away; 1.2 s once).
  young: A_LeahYoungArms_Idle (arms down), A_LeahYoungArms_HoldTV (4 s loop: the small TV hugged
         to her chest like a teddy bear, both forearms wrapped round it, hands on its sides, its
         top tipped away so she sees its screen (HUG_AT, HUG_TILT); never held out; quick,
         shallow breaths, a clutch that tightens; the walk sway is the runtime's, on the
         footstep phase).

Sockets (glTF only: empties parented to hand_r, the held prop's pivot frame in the grip;
Unreal: a socket of the same name on hand_r of the skeleton, transform printed by the build):
  SOCKET_Hold (young: SM_PortableTV's base centre, its screen toward her eye),
  SOCKET_Suit (adult: SM_Apt_HungSuit's hook, at TakeSuit's grab), SOCKET_Screen (adult:
  SM_SuitChestUnit's base centre, at TakeScreen's grab).
The runtime (src/player/ViewArms.ts) places the rig so EYE sits on the camera and plays the
takes as one-shot montages; the marks it waits on (Reach / Grab / Release, seconds) are
TAKE_MARKS below and in ViewArms (Unreal: Anim Notifies of those names).

Writes (paths from the repository root):
  art/source/SK_LeahArms.blend, art/source/SK_LeahYoungArms.blend
  art/textures/T_LeahArms_D.png, art/textures/T_LeahYoungArms_D.png
  art/export/unreal/SK_LeahArms.fbx, art/export/unreal/SK_LeahYoungArms.fbx (every take one AnimStack)
  public/assets/models/SK_LeahArms.glb, public/assets/models/SK_LeahYoungArms.glb
  art/previews/SK_<Name>_<Take>.png (the take's key frames from her eye, as the game frames them)
"""

import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib'))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Quaternion, Vector  # noqa: E402
import charkit as ck  # noqa: E402
import peoplekit as pk  # noqa: E402
from charkit import Ring, prof, frame_for, FRONT  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FLAGS, KV = ck.parse_args(sys.argv)
FPS = 30
A_POSE = 40.0
TRI_BUDGET = 1800   # FEEL p4r6 #2: rounder eight-sided digits with a rounded tip, a jointed thumb (was 1,400; ART r9 #1: 1,000)

# atlas regions (256 px, y up)
R_SLEEVE = (0, 0, 128, 128)
R_KNIT = (128, 0, 192, 32)
R_PALM = (128, 32, 192, 96)
R_FINGERS = (192, 0, 256, 64)   # five 12 px strips: index, middle, ring, pinky, thumb
R_CAP = (192, 64, 224, 96)
R_PHONE = (128, 96, 192, 160)
R_PHONE_FACE = (192, 96, 224, 160)
R_PHONE_SCREEN = (224, 128, 256, 160)


def R_FINGER(k):
    return (192 + 12 * k, 0, 192 + 12 * k + 12, 64)


def R_FINGER_TIP(k):
    """The finger's tip cap: the top rows of its strip (the nail's free edge and the pad)."""
    return (192 + 12 * k, 58, 192 + 12 * k + 12, 64)


# ---------------------------------------------------------------------------
# the two rigs
# ---------------------------------------------------------------------------

class RigSpec:
    def __init__(self, **kw):
        self.__dict__.update(kw)


ADULT = RigSpec(
    name='LeahArms', glb='SK_LeahArms.glb', H=1.688,
    # SK_Leah's joints (build_leah.py BONES), her eye between the lids
    eye=Vector((0.0, -0.080, 1.580)), clav=Vector((0.020, -0.010, 1.370)), shoulder=Vector((0.165, 0.0, 1.365)),
    L1=0.278, L2=0.218, hs=1.0, ht=1.0,
    # sleeve rings: (along from the shoulder, half width, front, back, weights)
    sleeve='coat', cuff_end=-0.022, cuff_r=(0.046, 0.048, 0.047),
    r_sh=(0.050, 0.053, 0.054), r_up=(0.048, 0.050, 0.051), r_el=(0.043, 0.046, 0.046), r_fa=(0.041, 0.043, 0.042),
    knit=(-0.055, 0.004, 0.030), skin='#a07962', parts=True, cam_back=0.04, adult=True, anim='LeahArms',
)
# Leah at home (1.5-1.8: SK_LeahHome): the same arms and takes in her long oatmeal rib-knit
# jumper, no coat. A variant on SK_LeahArms' skeleton: its takes are SK_LeahArms' (A_LeahArms_*,
# one set of montages in Unreal), only the sleeve differs: closer than the coat's (SK_LeahHome's
# sleeve rings), the knit's 2x2 rib, the snug rib cuff at the wrist (the same oatmeal as her jumper)
HOME = RigSpec(**{**ADULT.__dict__, **dict(
    name='LeahArms_Home', glb='SK_LeahArms_Home.glb',
    sleeve='jumper', cuff_end=-0.006, cuff_r=(0.036, 0.038, 0.037),
    r_sh=(0.044, 0.047, 0.048), r_up=(0.043, 0.045, 0.046), r_el=(0.039, 0.041, 0.042), r_fa=(0.035, 0.037, 0.036),
    knit=(-0.050, -0.002, 0.029),
)})
YOUNG = RigSpec(
    name='LeahYoungArms', glb='SK_LeahYoungArms.glb', H=1.32,
    # SK_LeahYoung's joints (peoplekit BodySpec in build_leah_young.py), her eye height in P.1 (eyeStand 1.18)
    eye=Vector((0.0, -0.065, 1.170)), clav=Vector((0.020, -0.010, 1.040)), shoulder=Vector((0.130, 0.0, 1.035)),
    L1=0.219, L2=0.182, hs=0.68, ht=0.76,
    # her mother's cardigan: wide, the cuff down over the base of her hand
    sleeve='cardigan', cuff_end=0.016, cuff_r=(0.040, 0.042, 0.042),
    r_sh=(0.043, 0.046, 0.047), r_up=(0.043, 0.045, 0.046), r_el=(0.040, 0.042, 0.043), r_fa=(0.038, 0.040, 0.040),
    knit=(-0.040, 0.026, 0.024), skin='#a8846e', parts=False, cam_back=0.06, adult=False, anim='LeahYoungArms',
)

RIG = {'young': YOUNG, 'home': HOME}.get(KV.get('rig'), ADULT)
SP = RIG
NAME = SP.name
A = math.radians(A_POSE)
HS = SP.hs          # hand length scale
HT = SP.ht          # hand thickness scale (a child's fingers are short, not thin)


def side_frame(s):
    """Rest-pose axes for side s (+1 left, -1 right): d down the arm, ha out of the back of the hand, hb across the knuckles (index side forward)."""
    d = Vector((s * math.sin(A), 0, -math.cos(A)))
    ha = Vector((s * math.cos(A), 0, math.sin(A)))
    hb = Vector(FRONT)
    return d, ha, hb


def joints(s):
    """Rest joints of side s: shoulder, elbow, wrist, palm length, finger knuckles/lengths, thumb chain."""
    d, ha, hb = side_frame(s)
    S = SP.shoulder.copy()
    S.x *= s
    E = S + d * SP.L1
    W = E + d * SP.L2
    palm = 0.088 * HS
    fingers = []
    offs = [0.025, 0.0085, -0.0075, -0.0225]
    lens = [0.074, 0.081, 0.076, 0.061]
    back = [0.0, 0.002, 0.006, 0.014]
    for i in range(4):
        K = W + d * (palm - back[i] * HS) + hb * offs[i] * HS
        fingers.append((K, lens[i] * HS))
    td = (d * 0.62 + hb * 0.62 - ha * 0.42).normalized()
    T0 = W + d * 0.020 * HS + hb * 0.017 * HS - ha * 0.010 * HS
    tl = [0.040 * HS, 0.034 * HS, 0.029 * HS]
    return dict(S=S, E=E, W=W, palm=palm, fingers=fingers, td=td, T0=T0, tl=tl, d=d, ha=ha, hb=hb)


FINGER_NAMES = ['index', 'middle', 'ring', 'pinky']
SEG = [0.45, 0.30, 0.25]


def bones():
    """(name, parent, head, tail, z_hint) for both sides."""
    H = SP.H
    cz = SP.clav.z
    out = [
        ('root', None, Vector((0, 0, 0)), Vector((0, -0.15, 0)), Vector((0, 0, 1))),
        ('pelvis', 'root', Vector((0, 0, 0.535 * H)), Vector((0, 0, 0.59 * H)), Vector((0, -1, 0))),
        ('spine_01', 'pelvis', Vector((0, 0, 0.59 * H)), Vector((0, 0, 0.66 * H)), Vector((0, -1, 0))),
        ('spine_02', 'spine_01', Vector((0, 0, 0.66 * H)), Vector((0, 0, 0.735 * H)), Vector((0, -1, 0))),
        ('spine_03', 'spine_02', Vector((0, 0, 0.735 * H)), Vector((0, 0, cz + 0.01)), Vector((0, -1, 0))),
        ('neck_01', 'spine_03', Vector((0, 0, cz + 0.03)), Vector((0, -0.01, SP.eye.z - 0.08)), Vector((0, -1, 0))),
        ('head', 'neck_01', Vector((0, -0.01, SP.eye.z - 0.08)), Vector((0, -0.01, H)), Vector((0, -1, 0))),
    ]
    for s, sd in ((1, 'l'), (-1, 'r')):
        J = joints(s)
        d, ha, hb = J['d'], J['ha'], J['hb']
        ch = SP.clav.copy()
        ch.x *= s
        ct = J['S'] + Vector((-s * 0.025, 0, 0.02))
        out.append((f'clavicle_{sd}', 'spine_03', ch, ct, Vector((0, 0, 1))))
        out.append((f'upperarm_{sd}', f'clavicle_{sd}', J['S'], J['E'], ha))
        out.append((f'lowerarm_{sd}', f'upperarm_{sd}', J['E'], J['W'], ha))
        out.append((f'hand_{sd}', f'lowerarm_{sd}', J['W'], J['W'] + d * J['palm'], ha))
        for i, (K, ln) in enumerate(J['fingers']):
            p = K
            parent = f'hand_{sd}'
            for k in range(3):
                q = p + d * ln * SEG[k]
                nm = f'{FINGER_NAMES[i]}_0{k + 1}_{sd}'
                out.append((nm, parent, p, q, ha))
                parent, p = nm, q
        tz = (hb * 0.55 + ha * 0.65).normalized()
        p = J['T0']
        parent = f'hand_{sd}'
        for k in range(3):
            q = p + J['td'] * J['tl'][k]
            nm = f'thumb_0{k + 1}_{sd}'
            out.append((nm, parent, p, q, tz))
            parent, p = nm, q
    return out


def make_rig():
    arm = bpy.data.armatures.new('Armature')
    ao = bpy.data.objects.new('Armature', arm)
    bpy.context.scene.collection.objects.link(ao)
    bpy.context.view_layer.objects.active = ao
    bpy.ops.object.mode_set(mode='EDIT')
    for nm, parent, h, t, z in bones():
        eb = arm.edit_bones.new(nm)
        eb.head, eb.tail = h, t
        eb.align_roll(z)
        if parent:
            eb.parent = arm.edit_bones[parent]
            eb.use_connect = False
    bpy.ops.object.mode_set(mode='OBJECT')
    return ao


# ---------------------------------------------------------------------------
# mesh (the left arm, mirrored)
# ---------------------------------------------------------------------------

# the forearm's folds: (fraction of the forearm from the elbow, ring scale, fold amplitude, the
# fuller side's angle round the arm in radians); the painter shades the same folds into the sleeve
FOLDS_ADULT = [(0.17, 1.09, 0.12, 2.6), (0.33, 0.95, 0.07, 0.4), (0.52, 1.06, 0.10, 4.2), (0.70, 0.94, 0.07, 1.5)]
FOLDS_YOUNG = [(0.17, 1.09, 0.11, 2.6), (0.42, 0.96, 0.08, 4.2), (0.70, 0.96, 0.07, 1.5)]
SLEEVE_SIDES = 12


def sleeve_v(t):
    """The sleeve's v at distance t along the arm from the shoulder (the loft's v_list, shared with the painter)."""
    ce = SP.L1 + SP.L2 + SP.cuff_end
    return 1.0 - (t + 0.012) / (ce + 0.012) * 0.94


def build_arm(b):
    s = 1
    J = joints(s)
    d, ha, hb = J['d'], J['ha'], J['hb']
    S, W = J['S'], J['W']
    L1, L2 = SP.L1, SP.L2
    a_, b_ = frame_for(d, FRONT)  # a_ = ha (out), b_ = front
    ce = L1 + L2 + SP.cuff_end
    cr = SP.cuff_r
    # the sleeve's rows: shoulder, upper arm, the elbow, then the forearm in folds (ART r5 #3: the
    # forearm read as a stick): the cloth bunches over the elbow's crease and again where the cuff
    # sits on the wrist, each fold a ring a little fuller on one side, the troughs pulled in
    def fa(k, f):
        return (SP.r_fa[0] * f, SP.r_fa[1] * f, SP.r_fa[2] * f)
    # ART r8 #9: the sleeve read as a few hard boxes with a flat cuff in close shots. Twelve sides
    # round a true ellipse (was ten round a squared one); the upper arm, out of view in every take
    # but a glimpse in TakeSuit, gives up its middle ring to pay for them; the coat's cuff rolls
    # over its edge (a fuller band, a rounded lip, then the turn inside) instead of a cut-off tube
    FOLDS = FOLDS_YOUNG if SP.sleeve == 'cardigan' else FOLDS_ADULT
    rows = [
        (-0.012, (SP.r_sh[0] * 0.88, SP.r_sh[1] * 0.92, SP.r_sh[2] * 0.92), {'clavicle_l': 0.45, 'upperarm_l': 0.55}),
        (0.045, SP.r_sh, {'upperarm_l': 0.9, 'clavicle_l': 0.1}),
        (L1 * 0.86, (SP.r_el[0] * 1.03, SP.r_el[1] * 1.04, SP.r_el[2] * 1.02), {'upperarm_l': 0.85, 'lowerarm_l': 0.15}),
        (L1, SP.r_el, {'upperarm_l': 0.5, 'lowerarm_l': 0.5}),
    ]
    for k, (f, scale, _amp, _ph) in enumerate(FOLDS):
        w = {'lowerarm_l': 0.85, 'upperarm_l': 0.15} if k == 0 else {'lowerarm_l': 1.0}
        rows.append((L1 + L2 * f, fa(k, scale), w))
    # the folds' fuller side turns round the arm from fold to fold (radians), troughs stay round
    FOLD = {L1 + L2 * f: (amp, ph) for f, _s, amp, ph in FOLDS}
    FOLD[L1 * 0.86] = (0.06, 3.1)
    SIDES = SLEEVE_SIDES
    if SP.sleeve == 'jumper':
        # her jumper's rib cuff: a snug band at the wrist, its lip turned in (no roll: knit, not wool cloth)
        rows += [
            (ce - 0.046, (cr[0] * 0.95, cr[1] * 0.95, cr[2] * 0.95), {'lowerarm_l': 1.0}),
            (ce, (cr[0] * 0.98, cr[1] * 0.98, cr[2] * 0.98), {'lowerarm_l': 0.8, 'hand_l': 0.2}),
            (ce - 0.006, (cr[0] * 0.80, cr[1] * 0.80, cr[2] * 0.80), {'lowerarm_l': 0.8, 'hand_l': 0.2}),
        ]
    elif SP.sleeve == 'cardigan':
        # her mother's cardigan: the rib cuff (a band, wider) down over her wrist and the base of her hand
        rows += [
            (ce - 0.050, (cr[0] * 0.97, cr[1] * 0.97, cr[2] * 0.97), {'lowerarm_l': 1.0}),
            (ce, cr, {'lowerarm_l': 0.65, 'hand_l': 0.35}),
            (ce - 0.006, (cr[0] * 0.80, cr[1] * 0.80, cr[2] * 0.80), {'lowerarm_l': 0.65, 'hand_l': 0.35}),
        ]
    else:
        rows += [
            (ce - 0.012, (cr[0] * 1.03, cr[1] * 1.03, cr[2] * 1.03), {'lowerarm_l': 1.0}),
            (ce, (cr[0] * 0.95, cr[1] * 0.96, cr[2] * 0.95), {'lowerarm_l': 1.0}),
            (ce - 0.008, (cr[0] * 0.80, cr[1] * 0.82, cr[2] * 0.81), {'lowerarm_l': 1.0}),
        ]
    def ring_pts(t, r):
        pts = prof(SIDES, r[0], r[1], r[2], 2.0)
        if t not in FOLD:
            return pts
        amp, ph = FOLD[t]
        out = []
        for j, (x, y) in enumerate(pts):
            k = 1.0 + amp * max(0.0, math.cos(2 * math.pi * j / SIDES - ph)) ** 2 - amp * 0.35
            out.append((x * k, y * k))
        return out
    rs = [Ring(S + d * t, ring_pts(t, r), w, a_, b_) for t, r, w in rows]
    vl = [sleeve_v(t) for t, _, _ in rows]
    vl[-1] = vl[-2] + 0.03
    b.loft(rs, R_SLEEVE, v_list=vl)

    # the cuff underneath: the jumper's rib (adult), the pyjama flannel (young)
    k0, k1, kr = SP.knit
    krs = [
        Ring(W + d * k0, prof(8, kr, kr * 1.05, kr * 1.05, 2.2), {'lowerarm_l': 1.0}, a_, b_),
        Ring(W + d * (k1 - 0.006), prof(8, kr, kr * 1.05, kr * 1.05, 2.2), {'lowerarm_l': 0.7, 'hand_l': 0.3}, a_, b_),
        Ring(W + d * k1, prof(8, kr * 0.9, kr * 0.94, kr * 0.94, 2.2), {'lowerarm_l': 0.6, 'hand_l': 0.4}, a_, b_),
    ]
    b.loft(krs, R_KNIT, v_range=(0.0, 1.0))

    build_hand(b, J)


# ART r9 #1: the hands read as programmer art (sausage fingers of four-sided tubes, a thumb
# floating off the wrist, blunt ends). Each hand now: a palm loft with a thenar pad the thumb
# grows out of, a padded heel and a knuckle ridge; fingers of six sides with a ring at every
# joint (wider there, the back raised into a knuckle) and a narrower ring between them, a
# rounded tip pulled toward the pad; the thumb rooted inside the palm (its metacarpal is the
# thenar's mass, as in a hand). About 390 triangles a hand. The bones are unchanged (names and
# rest positions), so the takes, contacts and sockets keep their meaning.
#
# The rings' lengthwise v (shared with the painter: the creases and the nail sit on the joints)
FINGER_V = [0.0, 0.10, 0.30, 0.50, 0.74, 0.95]     # base, knuckle, mid, PIP, DIP, tip ring
THUMB_V = [0.0, 0.26, 0.52, 0.76, 0.95]            # root, thenar, MCP, IP, tip ring
# FEEL p4r6 #2 (the phone grip read as four beads and a sausage): eight sides (round, not hexagonal
# beads) and one more ring past the tip ring on every digit, the pad rounded off into the cap
# instead of a six-sided cone. The mesh's v (the painter's lists plus the rounding ring, under the
# tip's cap rows): the painter's joints, creases and nails stay where they were.
FINGER_V_MESH = FINGER_V + [0.985]
THUMB_V_MESH = [0.0, 0.26, 0.52, 0.64, 0.76, 0.95, 0.985]   # root, thenar, MCP, the proximal's waist, IP, the pad's widest, rounding
FINGER_SIDES = 8


def _bump(k_back, k_side=1.0):
    """A ring profile mod: the back's vertex (j = n/2) raised by k_back, the sides scaled by k_side."""
    n = FINGER_SIDES

    def m(j, t, x, y):
        if j == n // 2:
            return x, y * k_back
        return x * k_side, y
    return m


def build_hand(b, J):
    d, ha, hb = J['d'], J['ha'], J['hb']
    W = J['W']
    # the palm: (t from the wrist, thickness, half width, thenar fullness, weights). The thenar
    # (index side, palm side: +a, -b) swells from the heel to mid-palm, where the thumb leaves it
    palm = [
        (-0.020, 0.0172, 0.0215, 0.0, {'lowerarm_l': 0.5, 'hand_l': 0.5}),
        (0.006, 0.0158, 0.0232, 0.35, {'hand_l': 0.75, 'lowerarm_l': 0.25}),
        (0.030, 0.0142, 0.0330, 0.45, {'hand_l': 1.0}),
        (0.060, 0.0124, 0.0365, 0.12, {'hand_l': 1.0}),
        (0.086, 0.0104, 0.0350, 0.0, {'hand_l': 1.0}),
    ]

    def palm_mod(th_k, last):
        def m(j, t, x, y):
            # j = 0 is the palm's centre, 4 the back; the index side is +x
            if y < 0 and x > 0:
                y *= 1.0 + th_k
                x *= 1.0 + 0.25 * th_k
            if last and y > 0:
                y *= 1.12          # the knuckle ridge across the back
            return x, y
        return m
    prs = []
    for k, (t, th, wd, th_k, w) in enumerate(palm):
        c = W + d * t * HS - ha * 0.0015
        prs.append(Ring(c, prof(8, wd * HS, th * HT * 0.86, th * HT, 2.5, mod=palm_mod(th_k, k == len(palm) - 1)), w, hb, ha))
    b.loft(prs, R_PALM, cap_end=True, cap_rect=R_CAP, v_range=(0.0, 1.0))

    # fingers: base (inside the palm), knuckle, mid, PIP, DIP, tip ring, a rounded tip
    radii = [0.0084, 0.0087, 0.0082, 0.0071]
    for i, (K, ln) in enumerate(J['fingers']):
        r = radii[i] * HT
        nm = FINGER_NAMES[i]
        f1, f2 = SEG[0], SEG[0] + SEG[1]
        cs = [K - d * 0.009, K + d * 0.002, K + d * ln * f1 * 0.55, K + d * ln * f1, K + d * ln * f2, K + d * ln * 0.90]
        ws = [{'hand_l': 1.0}, {'hand_l': 0.5, f'{nm}_01_l': 0.5}, {f'{nm}_01_l': 1.0}, {f'{nm}_01_l': 0.5, f'{nm}_02_l': 0.5},
              {f'{nm}_02_l': 0.5, f'{nm}_03_l': 0.5}, {f'{nm}_03_l': 1.0}]
        # the rounding ring: short of the tip, narrower, its centre pulled toward the pad
        cs.append(K + d * ln * 0.965 - ha * r * 0.12)
        ws.append({f'{nm}_03_l': 1.0})
        rr = [r * 1.10, r * 1.06, r * 0.90, r * 0.93, r * 0.83, r * 0.80, r * 0.58]
        mods = [None, _bump(1.22, 1.04), None, _bump(1.16), _bump(1.10), None, None]
        # the last two rings flatter (the pad under, the nail over): wider than deep
        flat = [1.0, 1.0, 1.0, 1.0, 1.0, 0.86, 0.8]
        frs = [Ring(cs[k], prof(FINGER_SIDES, rr[k] * 1.08 / flat[k] ** 0.5, rr[k] * 0.92 * flat[k], rr[k] * 0.98 * flat[k], 2.2, mod=mods[k]), ws[k], hb, ha)
               for k in range(7)]
        tip = K + d * ln * 0.995 - ha * r * 0.22    # the pad's fullness: the tip curls a little toward the palm
        b.loft(frs, R_FINGER(i), cap_end=True, cap_point=tip, cap_rect=R_FINGER_TIP(i), v_list=FINGER_V_MESH)

    # the thumb: rooted inside the thenar (its first ring well inside the palm), the metacarpal's
    # mass, the MCP and IP joints, a broad flat tip
    td = J['td']
    tz = (hb * 0.55 + ha * 0.65).normalized()
    tx = td.cross(tz).normalized()
    tz = tx.cross(td).normalized()
    T0, tl = J['T0'], J['tl']
    h2 = T0 + td * tl[0]
    h3 = h2 + td * tl[1]
    # FEEL p4r6 #2: it read as a sausage (one width root to tip, round). Now it tapers from the
    # thenar's mass to a waisted proximal phalanx, swells at the IP knuckle and again into a broad,
    # flat pad, and rounds off: flatter than it is wide all along, as a thumb is
    cs = [T0 - td * 0.016 * HS + ha * 0.004, T0 + td * 0.014 * HS, h2, h2 + td * tl[1] * 0.5, h3,
          h3 + td * tl[2] * 0.62, h3 + td * tl[2] * 0.92 - tz * 0.0012]
    ws = [{'hand_l': 1.0}, {'hand_l': 0.45, 'thumb_01_l': 0.55}, {'thumb_01_l': 0.5, 'thumb_02_l': 0.5}, {'thumb_02_l': 1.0},
          {'thumb_02_l': 0.5, 'thumb_03_l': 0.5}, {'thumb_03_l': 1.0}, {'thumb_03_l': 1.0}]
    rr = [(0.0170, 0.0120), (0.0146, 0.0112), (0.0106, 0.0086), (0.0090, 0.0074), (0.0097, 0.0078), (0.0101, 0.0066), (0.0074, 0.0046)]
    mods = [None, None, _bump(1.18), None, _bump(1.14), None, None]
    trs = [Ring(cs[k], prof(FINGER_SIDES, rr[k][0] * HT, rr[k][1] * HT, rr[k][1] * HT * 1.05, 2.2, mod=mods[k]), ws[k], tx, tz) for k in range(7)]
    tip = h3 + td * tl[2] * 1.0 - tz * 0.0025
    b.loft(trs, R_FINGER(4), cap_end=True, cap_point=tip, cap_rect=R_FINGER_TIP(4), v_list=THUMB_V_MESH)


def quad(b, pts, uv_rect, w, flip=False):
    ids = [b.vert(p, w) for p in pts]
    uvs = [b.uv(uv_rect, 0, 0), b.uv(uv_rect, 1, 0), b.uv(uv_rect, 1, 1), b.uv(uv_rect, 0, 1)]
    if flip:
        ids.reverse()
        uvs.reverse()
    b.face(ids, uvs, smooth=False)


# her phone in the right hand's rest frame (build_phone and the PhoneRead take share it): the case
# sits across the palm on a diagonal, so the fingers (along d) wrap round its left edge and the thumb
# lies up its right edge, its tip at the glass's lower corner; nothing crosses the words (ART r4 #5).
# Phase 8 (the owner's setting year: 2017 from 1.1 on): a smartphone, a slim slab of glass 70 x 146 x 8.5 mm,
# its touchscreen nearly the whole face (62 x 126 mm), the same phone as SM_Apt_Phone (art/props/build_night_props.py)
PHONE_W, PHONE_L, PHONE_T = 0.070, 0.146, 0.0085
PHONE_AT = (0.043, 0.098, 0.0172)     # case centre from the wrist: along the phone's left, its up, out of the palm
PHONE_SCREEN = (0.0, 0.0, 0.031, 0.063)   # screen centre (right, up) from the case centre, half width, half height


def phone_axes(d, hb):
    """The phone's up (its screen end) and left axes in a hand frame: 45 degrees between the fingers and the thumb side."""
    up = (d + hb).normalized()
    left = (d - hb).normalized()
    return up, left


def build_phone():
    """Her phone, a 2017 smartphone (the slab and the touchscreen's glass), held across the right palm (weights: hand_r).

    The case's long axis runs halfway between the fingers and the thumb side, so a hand with the
    fingers up-left holds it upright: the fingers hook its left edge, the thumb runs up its right
    edge, the palm is behind it. The touchscreen is nearly the whole face (62 x 126 mm); the
    runtime draws its pages (src/scenes/shared/smartScreen.ts: a CanvasTexture on `phone_screen`,
    whose quad is mapped across the whole of R_PHONE_SCREEN)."""
    J = joints(-1)
    d, ha, hb = J['d'], J['ha'], J['hb']
    W = J['W']
    out = -ha                      # out of the palm: the screen's side
    up, left = phone_axes(d, hb)
    right = -left
    c = W + left * PHONE_AT[0] + up * PHONE_AT[1] + out * PHONE_AT[2]
    R = Matrix((right, up, out)).transposed()
    w = {'hand_r': 1.0}
    bp = ck.Builder()
    bp.box(c, (PHONE_W, PHONE_L, PHONE_T), w, R_PHONE, rot=R)
    # the face: one sheet of black glass (a quad just proud of the case), the touchscreen in it
    f = c + out * (PHONE_T / 2 + 0.0002)
    hx, hy = PHONE_W / 2 - 0.0008, PHONE_L / 2 - 0.0008
    quad(bp, [f + right * -hx + up * -hy, f + right * hx + up * -hy, f + right * hx + up * hy, f + right * -hx + up * hy], R_PHONE_FACE, w)
    ob = bp.to_object('phone', sharp_angle=30)
    bs = ck.Builder()
    g = c + out * (PHONE_T / 2 + 0.0008) + right * PHONE_SCREEN[0] + up * PHONE_SCREEN[1]
    sx, sy = PHONE_SCREEN[2], PHONE_SCREEN[3]
    quad(bs, [g + right * -sx + up * -sy, g + right * sx + up * -sy, g + right * sx + up * sy, g + right * -sx + up * sy], R_PHONE_SCREEN, w)
    sc = bs.to_object('phone_screen', sharp_angle=30)
    # the quads face out of the palm (fix their winding to `out`)
    for o in (ob, sc):
        me = o.data
        for p in me.polygons:
            if p.normal.length > 0 and p.normal.dot(out) < -0.5 and o is sc:
                p.flip()
    return ob, sc


# ---------------------------------------------------------------------------
# texture
# ---------------------------------------------------------------------------

def paint_folds(P):
    """
    The sleeve's cloth folds painted on the same rings the mesh bulges at (FOLDS, sleeve_v): each
    fold's crest catches the light on its fuller side, a soft shadow sits in the trough under it,
    its edge wavering round the arm; the cloth bunches in a fan of creases inside the elbow and
    compresses over the cuff. u runs round the arm (0 the back, 0.5 the front), v down it.
    """
    reg = P.region(R_SLEEVE)
    h, w = reg.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = (xx + 0.5) / w
    v = (yy + 0.5) / h
    L1, L2 = SP.L1, SP.L2
    folds = FOLDS_YOUNG if SP.sleeve == 'cardigan' else FOLDS_ADULT
    shade = np.ones((h, w), np.float32)
    wob = P.value_noise(w, h, 9)
    for k, (f, _scale, amp, ph) in enumerate(folds):
        vc = sleeve_v(L1 + L2 * f)
        uc = ph / (2 * math.pi)
        side = (0.5 + 0.5 * np.cos(2 * math.pi * (u - uc))) ** 2
        crest = np.exp(-((v - vc - 0.006 * np.sin(2 * math.pi * (u - uc))) / 0.016) ** 2)
        shade *= 1 + (0.16 + 0.8 * amp) * crest * side
        # the trough under it (toward the cuff), a wavering line, deeper on the fuller side
        f1 = folds[k + 1][0] if k + 1 < len(folds) else f + 0.16
        vt = sleeve_v(L1 + L2 * (f + f1) / 2) + 0.012 * np.sin(2 * math.pi * (u - uc) + 1.3) + 0.008 * (wob - 0.5)
        shade *= 1 - (0.16 + 0.6 * amp) * np.exp(-((v - vt) / 0.012) ** 2) * (0.55 + 0.45 * side)
    # the crook of the elbow (the front of the arm, u ~0.5): a fan of short creases
    ve = sleeve_v(L1)
    for k, (du, dv, ang) in enumerate(((-0.10, 0.010, 0.5), (-0.03, -0.004, 0.15), (0.05, 0.006, -0.2), (0.12, -0.008, -0.55))):
        uu = u - (0.5 + du)
        line = np.abs((v - ve - dv) - ang * 0.25 * uu) < 0.0055
        shade *= 1 - 0.16 * line * np.exp(-(uu / 0.06) ** 2)
    # the back of the elbow worn a shade lighter where it rubs
    shade *= 1 + 0.06 * np.exp(-((u - 0.0) / 0.12) ** 2 - ((v - ve) / 0.05) ** 2) + 0.06 * np.exp(-((u - 1.0) / 0.12) ** 2 - ((v - ve) / 0.05) ** 2)
    reg *= shade[..., None]


def paint_hands(P, skin):
    """
    ART r9 #1: the hands' skin, matched to SK_Leah's face (the same base, FACE['skin'], the
    shadows falling warm as paint_face's warm_shadow does) and painted to the mesh's rings
    (FINGER_V / THUMB_V): the palm a touch paler and yellower, the sides of every finger in
    shade, the joints' creases on the palm side, wrinkles over the knuckles on the back, a
    nail on each tip (cuticle, lunula, a pale free edge that carries onto the tip cap), the
    gaps between the fingers in occlusion, and the cold in the knuckles. u runs round each ring
    from the palm side (0, 1) through the index side (0.25) to the back (0.5); v from the wrist
    (or the finger's base) to the tip.
    """
    adult = SP.adult
    base = pk.hexa(skin) * 0.95
    palm_c = pk.hexa('#b48d74' if adult else '#b8937a')
    cold = pk.hexa('#a86a60')
    nail = pk.hexa('#b89a8e' if adult else '#c0a092')
    edge = pk.hexa('#d4c6b6')
    wk = 1.0 if adult else 0.45   # a child's hands: few lines

    def warm_form(reg, form):
        fc = np.clip(form, 1e-3, None)[..., None]
        reg *= np.concatenate([fc ** 0.78, fc ** 1.04, fc ** 1.22], axis=-1)

    def ring_form(u):
        """Shade round a ring: the back lit, the sides in shade, the palm side a little lighter."""
        back = np.cos(2 * np.pi * (u - 0.5))           # 1 at the back, -1 at the palm
        side = np.abs(np.sin(2 * np.pi * u))           # 1 at the sides
        return 1.0 + 0.05 * np.clip(back, 0, 1) - 0.16 * side ** 2, np.clip(-back, 0, 1)

    # --- the palm and the back of the hand (R_PALM, 64 x 64) ---
    reg = P.region(R_PALM)
    h, w = reg.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u, v = (xx + 0.5) / w, (yy + 0.5) / h
    reg[:] = base
    form, palm_side = ring_form(u)
    reg[:] = reg * (1 - 0.45 * palm_side[..., None]) + palm_c * (0.45 * palm_side[..., None])
    nz = P.value_noise(w, h, 6)
    form = form * (1 + 0.05 * (nz - 0.5))
    form *= 1 - 0.10 * np.clip((0.12 - v) / 0.12, 0, 1)                      # into the cuff
    # knuckles across the back (v ~0.95): four bumps lit, the valleys between them in shade
    for kx in (0.34, 0.45, 0.56, 0.66):
        form *= 1 + 0.07 * np.exp(-((u - kx) / 0.035) ** 2 - ((v - 0.93) / 0.05) ** 2)
    for kx in (0.395, 0.505, 0.61):
        form *= 1 - 0.08 * np.exp(-((u - kx) / 0.02) ** 2 - ((v - 0.97) / 0.06) ** 2)
    # tendons fanning from the wrist to the knuckles, faint
    for kx in (0.34, 0.45, 0.56, 0.66):
        x_at = 0.5 + (kx - 0.5) * np.clip(v / 0.9, 0.3, 1)
        form *= 1 + 0.035 * np.exp(-((u - x_at) / 0.012) ** 2) * (v > 0.25) * (v < 0.85)
    # the thenar's crease round the thumb's root and the palm's two lines (palm side: u ~0, 1)
    pu = np.where(u > 0.5, u - 1.0, u)                                        # -0.5..0.5, 0 = the palm's centre
    form *= 1 - 0.16 * wk * np.exp(-((pu - (0.13 - 0.35 * (v - 0.1) ** 2)) / 0.012) ** 2) * (v > 0.1) * (v < 0.7)
    form *= 1 - 0.12 * wk * np.exp(-((v - 0.66 - 0.15 * pu) / 0.012) ** 2) * (np.abs(pu) < 0.2)
    form *= 1 - 0.10 * wk * np.exp(-((v - 0.80 + 0.10 * pu) / 0.012) ** 2) * (np.abs(pu) < 0.2)
    # wrist creases (palm side)
    for vc in (0.10, 0.14):
        form *= 1 - 0.14 * wk * np.exp(-((v - vc) / 0.008) ** 2) * (np.abs(pu) < 0.22)
    warm_form(reg, form)
    # a vein over the back, the cold in the knuckles
    vein = np.exp(-((u - (0.47 + 0.05 * np.sin(v * 7))) / 0.012) ** 2) * (v > 0.2) * (v < 0.75)
    reg[:] = reg * (1 - 0.10 * wk * vein[..., None]) + pk.hexa('#6e6a78') * (0.10 * wk * vein[..., None])
    ck_ = np.exp(-((v - 0.95) / 0.06) ** 2) * np.clip(np.cos(2 * np.pi * (u - 0.5)), 0, 1)
    reg[:] = reg * (1 - 0.18 * ck_[..., None]) + cold * (0.18 * ck_[..., None])
    P.speckle(R_PALM, 0.12, 0.03)
    P.fill(R_CAP, skin)
    P.region(R_CAP)[:] *= 0.86          # the palm's end under the fingers' roots (never seen)

    # --- fingers and the thumb (12 x 64 strips) ---
    for k in range(5):
        r = R_FINGER(k)
        reg = P.region(r)
        h, w = reg.shape[:2]
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        u, v = (xx + 0.5) / w, (yy + 0.5) / h
        thumb = k == 4
        V = THUMB_V if thumb else FINGER_V
        reg[:] = base
        form, palm_side = ring_form(u)
        reg[:] = reg * (1 - 0.4 * palm_side[..., None]) + palm_c * (0.4 * palm_side[..., None])
        form *= 1 + 0.04 * (P.value_noise(w, h, 3) - 0.5)
        if not thumb:
            form *= 1 - 0.28 * np.clip((V[1] + 0.02 - v) / (V[1] + 0.02), 0, 1)   # the gap between the fingers
        else:
            form *= 1 - 0.12 * np.clip((V[1] - v) / V[1], 0, 1)
        back = np.clip(np.cos(2 * np.pi * (u - 0.5)), 0, 1)
        palm = np.clip(-np.cos(2 * np.pi * (u - 0.5)), 0, 1)
        joints = V[1:5] if not thumb else V[2:4]
        for jv in joints:
            # the palm side's crease, a dark line exactly on the joint
            form *= 1 - 0.30 * wk * palm * np.exp(-((v - jv) / 0.012) ** 2)
            # the back: short wrinkles over the joint, the joint a little proud and colder
            for dv in (-0.025, 0.0, 0.025):
                form *= 1 - 0.13 * wk * (back > 0.55) * np.exp(-((v - jv - dv) / 0.006) ** 2)
            c = np.exp(-((v - jv) / 0.05) ** 2) * back
            reg[:] = reg * (1 - 0.14 * c[..., None]) + cold * (0.14 * c[..., None])
        warm_form(reg, form)
        # the nail: on the back of the last segment, from past the last joint to the tip ring
        n0 = V[-2] + (0.05 if not thumb else 0.04)
        nm = (np.abs(u - 0.5) < 0.17) & (v > n0) & (v < 0.97)
        reg[nm] = reg[nm] * 0.25 + nail * 0.75
        cut = (np.abs(u - 0.5) < 0.19) & (np.abs(v - n0) < 0.012)
        reg[cut] *= 0.72                                                        # the cuticle
        lun = (np.abs(u - 0.5) < 0.09) & (v > n0) & (v < n0 + 0.035)
        reg[lun] = reg[lun] * 0.6 + edge * 0.4                                   # the lunula
        sides = (np.abs(np.abs(u - 0.5) - 0.18) < 0.03) & (v > n0) & (v < 0.97)
        reg[sides] *= 0.82                                                      # the nail's side walls
    # the tip caps (top rows: the nail's free edge on the back half, the pad below)
    for k in range(5):
        reg = P.region(R_FINGER_TIP(k))
        h, w = reg.shape[:2]
        reg[:] = base * 0.98
        reg[h // 2:, 3:w - 3] = reg[h // 2:, 3:w - 3] * 0.4 + edge * 0.6
        reg[h // 2:h // 2 + 1, 3:w - 3] *= 0.85


def paint(path):
    P = ck.Painter(256, seed=23 if SP.adult else 29)
    skin = SP.skin
    if SP.sleeve == 'coat':
        # SK_Leah's coat sleeve: charcoal-brown wool, pilled, the cuff worn pale at its edge. A shade
        # lighter than the coat's own (#37322f): seen this close, against a lit door, the wool must
        # keep its folds (ART r6 #3: the sleeve read as a black silhouette)
        P.fill(R_SLEEVE, '#453e39')
        P.noise(R_SLEEVE, 9, 0.08)
        P.noise(R_SLEEVE, 3, 0.07)
        P.speckle(R_SLEEVE, 0.22, 0.2)
        P.vstreaks(R_SLEEVE, 0.12, width=2, taper=False)
        # v runs from the shoulder (top, 1) to the cuff (0.06): the cuff's turn-back band and its edge
        P.rect_mul(R_SLEEVE, 0, 0, 128, 16, 0.86)
        P.hline(R_SLEEVE, 16, 0.78)   # the turn-back's edge: a soft line, not a cut (it read as a box on a tube)
        P.hline(R_SLEEVE, 17, 1.08)
        for y in range(0, 6):
            P.hline(R_SLEEVE, y, 1.22 - 0.035 * y)
        P.rect_mul(R_SLEEVE, 52, 0, 76, 16, 1.1)   # worn at the front of the cuff
        P.hline(R_SLEEVE, 66, 0.82, 1, 0, 128)      # the elbow's crease
        P.hline(R_SLEEVE, 70, 0.86, 1, 10, 118)
        for x in (60, 61):
            P.vline(R_SLEEVE, x, 0.8, 1, 18, 128)  # the inner seam
        for _ in range(26):
            P.blob(R_SLEEVE, P.rng.integers(0, 128), P.rng.integers(0, 128), P.rng.uniform(0.8, 2.5), P.rng.uniform(0.8, 3.0), P.rng.uniform(0.82, 1.12))
        P.blob(R_SLEEVE, 64, 30, 30, 10, 0.88, soft=0.9)  # damp across the forearm
        # the jumper's ribbed cuff: oatmeal wool, ribs along the arm
        P.fill(R_KNIT, '#8a7f6a')
        for x in range(64):
            P.vline(R_KNIT, x, 0.84 if x % 3 == 0 else 1.08)
        P.noise(R_KNIT, 4, 0.1)
        P.hline(R_KNIT, 31, 0.7)
        P.hline(R_KNIT, 30, 0.85)
    elif SP.sleeve == 'jumper':
        # SK_LeahHome's jumper sleeve (build_leah_home.py: OATMEAL, a 2x2 rib along the arm): the
        # knit pale where it bunches at the elbow, pilled, the rib cuff at the wrist (v 0.06-0.2)
        # tighter and darker with handling, a pulled thread over the forearm
        pk.cloth(P, R_SLEEVE, '#8a7f6a', amp=0.07, streaks=0.0, cell=6)
        for x in range(128):
            k = x % 4
            P.vline(R_SLEEVE, x, 0.88 if k == 0 else (1.07 if k == 1 else 1.0), 1, 22, 128)
        for x in range(128):
            P.vline(R_SLEEVE, x, 0.72 if x % 2 == 0 else 1.18, 1, 0, 22)
        P.rect_mul(R_SLEEVE, 0, 0, 128, 22, 0.9)
        P.hline(R_SLEEVE, 22, 0.72)
        P.hline(R_SLEEVE, 23, 1.06)
        for y in (64, 67, 70):
            P.hline(R_SLEEVE, y, 0.84, 1, 12, 116)   # the elbow's bunched knit
        P.blob(R_SLEEVE, 64, 68, 30, 6, 1.08, soft=0.9)
        P.blob(R_SLEEVE, 60, 10, 24, 7, 0.86, soft=0.9)  # the cuff grubby where she pulls it over her hands
        P.vline(R_SLEEVE, 41, 1.25, 1, 30, 46)            # a pulled thread
        P.speckle(R_SLEEVE, 0.25, 0.12)
        for _ in range(18):
            P.blob(R_SLEEVE, P.rng.integers(0, 128), P.rng.integers(24, 128), P.rng.uniform(0.8, 2.0), P.rng.uniform(0.8, 2.0), P.rng.uniform(0.88, 1.1))
        # the cuff's inside turn: the same rib in its own shade
        P.fill(R_KNIT, '#7a705c')
        for x in range(64):
            P.vline(R_KNIT, x, 0.76 if x % 2 == 0 else 1.1)
        P.noise(R_KNIT, 4, 0.08)
        P.hline(R_KNIT, 31, 0.7)
    else:
        # SK_LeahYoung's cardigan: oatmeal knit, too big for her, the rib cuff
        P.fill(R_SLEEVE, '#7a6e58')
        reg = P.region(R_SLEEVE)
        for x in range(128):
            for y in range(128):
                if (x + (y // 2)) % 4 == 0:
                    reg[y, x] *= 0.9
        P.noise(R_SLEEVE, 5, 0.1)
        P.speckle(R_SLEEVE, 0.25, 0.14)
        # the rib cuff at the end (v 0.06-0.2): vertical ribs, a little darker with handling
        for x in range(128):
            P.vline(R_SLEEVE, x, 0.82 if x % 3 == 0 else 1.06, 1, 0, 22)
        P.rect_mul(R_SLEEVE, 0, 0, 128, 22, 0.92)
        P.hline(R_SLEEVE, 22, 0.75)
        P.hline(R_SLEEVE, 66, 0.85)
        P.blob(R_SLEEVE, 64, 12, 26, 8, 0.82, soft=0.9)  # grubby where she grips with it
        for _ in range(14):
            P.blob(R_SLEEVE, P.rng.integers(0, 128), P.rng.integers(20, 128), P.rng.uniform(1, 2.5), P.rng.uniform(1, 2.5), P.rng.uniform(0.85, 1.1))
        # the pyjama cuff inside it: faded blue flannel with the worn star print
        pk.cloth(P, R_KNIT, '#4f6378', amp=0.08, streaks=0.08, cell=6)
        reg = P.region(R_KNIT)
        h, w_ = reg.shape[:2]
        for y in range(2, h, 6):
            for x in range((y // 6) % 2 * 3 + 1, w_, 6):
                reg[y, x] = reg[y, x] * 0.4 + pk.hexa('#b8b4a0') * 0.6
        P.hline(R_KNIT, 31, 0.7)

    paint_folds(P)

    paint_hands(P, skin)
    if SP.parts:
        # the phone (2017): a scuffed dark graphite shell; the face: black glass, the earpiece slit
        P.fill(R_PHONE, '#26282b')
        P.noise(R_PHONE, 3, 0.08)
        P.speckle(R_PHONE, 0.12, 0.2)
        P.fill(R_PHONE_FACE, '#0b0c0e')
        P.rect_set(R_PHONE_FACE, 12, 61, 20, 62, '#2c2f33')   # the earpiece slit in the top bezel
        P.noise(R_PHONE_FACE, 1, 0.04)
        # the touchscreen as the rig ships it (a scene's own canvas replaces it): the lock screen's dark
        # wallpaper, a pale bar for the time, a notification's plate
        P.fill(R_PHONE_SCREEN, '#0f141c')
        reg = P.region(R_PHONE_SCREEN)
        reg[20:24, 9:23] = pk.hexa('#c8ccd2')
        reg[12:17, 3:29] = pk.hexa('#2b3340')
        P.noise(R_PHONE_SCREEN, 1, 0.03)
    return P.save(path, f'T_{NAME}_D')


# ---------------------------------------------------------------------------
# posing: an eye-frame target per hand, solved onto the arm
# ---------------------------------------------------------------------------

def vpos(v):
    """Eye frame (x right, forward, up), metres from the eye -> armature space (Leah's right is -X, forward -Y)."""
    return SP.eye + Vector((-v[0], -v[1], v[2]))


def vdir(v):
    return Vector((-v[0], -v[1], v[2])).normalized()


CURL_SPLIT = (0.42, 0.36, 0.22)


class Hand:
    """One hand's key: wrist position, finger direction, back-of-hand direction, elbow pole (eye frame), finger curls."""

    def __init__(self, pos, f, n, pole=(0.6, -0.4, -1.0), curl=(0.3, 0.35, 0.4, 0.45), thumb=(0.2, 0.1, 0.2), spread=0.0, split=CURL_SPLIT):
        self.split = tuple(split)      # how a curl is shared over the finger's three joints
        self.pos, self.f, self.n, self.pole = Vector(pos), Vector(f).normalized(), Vector(n).normalized(), Vector(pole).normalized()
        self.curl, self.thumb, self.spread = tuple(curl), tuple(thumb), spread

    def mirrored(self):
        m = lambda v: Vector((-v[0], v[1], v[2]))  # noqa: E731
        return Hand(m(self.pos), m(self.f), m(self.n), m(self.pole), self.curl, self.thumb, self.spread, self.split)

    def moved(self, dp=(0, 0, 0), f=None, n=None, curl=None, thumb=None, pole=None, spread=None):
        h = Hand(self.pos + Vector(dp), f or self.f, n or self.n, pole or self.pole, curl or self.curl, thumb or self.thumb,
                 self.spread if spread is None else spread, self.split)
        return h


def lerp_hand(a, b, u):
    return Hand(a.pos.lerp(b.pos, u), a.f.lerp(b.f, u), a.n.lerp(b.n, u), a.pole.lerp(b.pole, u),
                tuple(x + (y - x) * u for x, y in zip(a.curl, b.curl)), tuple(x + (y - x) * u for x, y in zip(a.thumb, b.thumb)),
                a.spread + (b.spread - a.spread) * u, tuple(x + (y - x) * u for x, y in zip(a.split, b.split)))


class Frame:
    """A held object's frame in the eye's frame: pos, forward (its front, e.g. a screen), up."""

    def __init__(self, pos, front, up):
        self.pos = Vector(pos)
        fr = Vector(front).normalized()
        up = Vector(up)
        up = (up - fr * up.dot(fr)).normalized()
        self.front, self.up = fr, up
        self.side = up.cross(fr).normalized()

    def to_view(self, v):
        return self.pos + self.side * v[0] + self.up * v[1] + self.front * v[2]

    def dir_to_view(self, v):
        return (self.side * v[0] + self.up * v[1] + self.front * v[2]).normalized()

    def hand(self, h):
        """A hand written in this object's frame (x its side, y up, z its front) -> the eye frame."""
        return Hand(self.to_view(h.pos), self.dir_to_view(h.f), self.dir_to_view(h.n), self.dir_to_view(h.pole), h.curl, h.thumb, h.spread)


def lerp_frame(a, b, u):
    return Frame(a.pos.lerp(b.pos, u), a.front.lerp(b.front, u), a.up.lerp(b.up, u))


def ease(u):
    return u * u * (3 - 2 * u)


def sample(track, t):
    """track: [(t, value)] sorted; eased between keys. Values: Hand, Frame, or (Hand, 'obj')."""
    if t <= track[0][0]:
        return track[0][1], track[0][1], 0.0
    for i in range(len(track) - 1):
        t0, v0 = track[i]
        t1, v1 = track[i + 1]
        if t <= t1:
            u = (t - t0) / max(1e-6, t1 - t0)
            return v0, v1, ease(u)
    return track[-1][1], track[-1][1], 0.0


def resolve(v, frame):
    """A track value as an eye-frame Hand: plain, or ('obj', Hand) written in the held object's frame."""
    if isinstance(v, tuple):
        return frame.hand(v[1])
    return v


class Take:
    def __init__(self, name, seconds, r=None, l=None, obj=None, clav=None, breath=0.0, breath_hz=0.25, loop=False, marks=None, socket=None,
                 contact_at=None):
        self.name, self.seconds = name, seconds
        self.r, self.l, self.obj, self.clav = r, l, obj, clav
        self.breath, self.breath_hz, self.loop = breath, breath_hz, loop
        self.marks = marks or {}
        self.socket = socket   # (socket name, grab time): the prop's frame relative to hand_r at that time
        self.contact_at = contact_at   # the contact in the held object's frame (x side, y up, z front), else its pivot

    def pose_at(self, t):
        frame = None
        if self.obj:
            f0, f1, u = sample(self.obj, t)
            frame = lerp_frame(f0, f1, u)
        hands = {}
        for sd, tr in (('r', self.r), ('l', self.l)):
            if not tr:
                tr = [(0, DOWN.mirrored() if sd == 'l' else DOWN)]
            a, b, u = sample(tr, t)
            hands[sd] = lerp_hand(resolve(a, frame), resolve(b, frame), u)
        clav = (0.0, 0.0)
        if self.clav:
            c0, c1, u = sample(self.clav, t)
            clav = (c0[0] + (c1[0] - c0[0]) * u, c0[1] + (c1[1] - c0[1]) * u)
        # breathing: the chest (and both hands with it) rises and falls
        br = self.breath * math.sin(2 * math.pi * self.breath_hz * t)
        if br:
            for h in hands.values():
                h.pos = h.pos + Vector((0, 0.15 * br, br))
            clav = (clav[0], clav[1] + br * 120)
        return hands, clav, frame


CURL_SIGN = [1.0]


def solve_arm(ao, sd, hand):
    s = 1 if sd == 'l' else -1
    pu, pl, ph = (ao.pose.bones[f'{n}_{sd}'] for n in ('upperarm', 'lowerarm', 'hand'))
    bpy.context.view_layer.update()
    S = pu.head.copy()
    L1 = ao.data.bones[f'upperarm_{sd}'].length
    L2 = ao.data.bones[f'lowerarm_{sd}'].length
    Wt = vpos(hand.pos)
    D = Wt - S
    dist = D.length
    lim = (L1 + L2) * 0.998
    if dist > lim:
        CLAMPED.append((CUR[0], sd, round(dist - lim, 3)))
        dist = lim
    dist = max(dist, abs(L1 - L2) + 0.01)
    n = D.normalized()
    W = S + n * dist
    pole = vdir(hand.pole)
    pv = pole - n * pole.dot(n)
    if pv.length < 1e-4:
        pv = Vector((0, 1, -0.3)) - n * Vector((0, 1, -0.3)).dot(n)
    pv.normalize()
    a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist)
    h = math.sqrt(max(0.0, L1 * L1 - a * a))
    E = S + n * a + pv * h
    z = (n.cross(pv) * s).normalized()

    def mat(head, y, zz):
        y = y.normalized()
        zz = (zz - y * zz.dot(y)).normalized()
        x = y.cross(zz).normalized()
        M = Matrix((x, y, zz)).transposed().to_4x4()
        M.translation = head
        return M

    pu.matrix = mat(S, E - S, z)
    bpy.context.view_layer.update()
    yl = (W - E).normalized()
    zl = (z - yl * z.dot(yl)).normalized()
    fh = vdir(hand.f)
    nh = vdir(hand.n)
    zh = nh - fh * nh.dot(fh)
    zp = zh - yl * zh.dot(yl)
    if zp.length > 1e-4:
        zp.normalize()
        ang = math.atan2(zl.cross(zp).dot(yl), zl.dot(zp))
        zl = Quaternion(yl, ang * 0.6) @ zl
    pl.matrix = mat(E, yl, zl)
    bpy.context.view_layer.update()
    ph.matrix = mat(W, fh, nh)
    bpy.context.view_layer.update()
    # fingers: a curl split over the three joints (local X: toward the palm), the spread about Z
    split = hand.split
    sg = CURL_SIGN[0]
    # local frames mirror with X flipped (align_roll on mirrored axes): turns about X match side to
    # side, turns about Z change sign on the right
    for i, nm in enumerate(FINGER_NAMES):
        c = hand.curl[i]
        sp = hand.spread * (1.5 - i) * 0.12 * s
        for k in range(3):
            pb = ao.pose.bones[f'{nm}_0{k + 1}_{sd}']
            pb.rotation_mode = 'QUATERNION'
            q = Quaternion((1, 0, 0), sg * c * split[k] * 2.2)
            if k == 0 and sp:
                q = Quaternion((0, 0, 1), sp) @ q
            pb.rotation_quaternion = q
    # the thumb: flex toward the palm (about X) and opposition across it (about Z) at its base
    tf, to, t2 = hand.thumb
    for k in range(3):
        pb = ao.pose.bones[f'thumb_0{k + 1}_{sd}']
        pb.rotation_mode = 'QUATERNION'
        if k == 0:
            pb.rotation_quaternion = Quaternion((0, 0, 1), to * s) @ Quaternion((1, 0, 0), sg * tf)
        else:
            pb.rotation_quaternion = Quaternion((1, 0, 0), sg * t2 * (0.7 if k == 1 else 0.6))


CLAMPED = []
CUR = [""]


def reset_pose(ao):
    for pb in ao.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
        pb.scale = (1, 1, 1)
    bpy.context.view_layer.update()


def apply_pose(ao, take, t):
    reset_pose(ao)
    hands, clav, _ = take.pose_at(t)
    reach, shrug = clav
    for sd, s in (('l', 1), ('r', -1)):
        if reach:
            ck.pose_rotate(ao, f'clavicle_{sd}', (0, 0, 1), -s * reach)
        if shrug:
            ck.pose_rotate(ao, f'clavicle_{sd}', (0, 1, 0), -s * shrug)
    for sd in ('r', 'l'):
        solve_arm(ao, sd, hands[sd])


def key_take(ao, take):
    sc = bpy.context.scene
    sc.render.fps = FPS
    frames = int(round(take.seconds * FPS))
    CUR[0] = take.name
    act = bpy.data.actions.new(f'A_{SP.anim}_{take.name}')
    act.use_fake_user = True
    ao.animation_data_create()
    ao.animation_data.action = act
    for f in range(0, frames + 1):
        t = f / FPS
        if take.loop and f == frames:
            t = 0.0
        apply_pose(ao, take, t)
        for pb in ao.pose.bones:
            pb.keyframe_insert('rotation_quaternion', frame=f)
            if pb.name in ('root', 'pelvis'):
                pb.keyframe_insert('location', frame=f)
    reset_pose(ao)
    return act


def calibrate_curl(ao):
    """Which sign of a local-X turn curls a finger toward the palm (the -Z side of the hand bone)."""
    reset_pose(ao)
    pb = ao.pose.bones['index_01_l']
    pb.rotation_mode = 'QUATERNION'
    t0 = ao.pose.bones['index_03_l'].tail.copy()
    pb.rotation_quaternion = Quaternion((1, 0, 0), 0.6)
    bpy.context.view_layer.update()
    t1 = ao.pose.bones['index_03_l'].tail.copy()
    hz = ao.pose.bones['hand_l'].matrix.to_3x3().col[2]
    CURL_SIGN[0] = 1.0 if (t1 - t0).dot(hz) < 0 else -1.0
    reset_pose(ao)
    print(f'[{NAME}] finger curl sign {CURL_SIGN[0]:+.0f}')


# ---------------------------------------------------------------------------
# the takes (eye frame: x right, forward, up; metres from the eye)
# ---------------------------------------------------------------------------

def H(pos, f, n, pole=(0.7, -0.3, -1.0), curl=(0.3, 0.35, 0.4, 0.45), thumb=(0.2, 0.1, 0.2), spread=0.0, split=CURL_SPLIT):
    return Hand(pos, f, n, pole, curl, thumb, spread, split)


if SP.adult:
    # the right arm hanging at her side, the hand relaxed (out of view)
    DOWN = H((0.21, 0.03, -0.685), (0.05, 0.12, -1), (1, 0.1, 0.05), pole=(0.3, -1, 0.1), curl=(0.25, 0.32, 0.4, 0.45), thumb=(0.25, 0.15, 0.2))
else:
    DOWN = H((0.17, 0.02, -0.50), (0.05, 0.12, -1), (1, 0.1, 0.05), pole=(0.3, -1, 0.1), curl=(0.25, 0.32, 0.4, 0.45), thumb=(0.25, 0.15, 0.2))
DOWN_L = DOWN.mirrored()


# where PhoneRead holds the phone's screen centre (eye frame: x right, forward, up; metres)
# FEEL p4r6 #2: lower and to her right of centre (it sat dead centre, a sixth of the frame), so
# the room carries 1.7's calls and 1.8's shot and the phone reads as held, not presented
PHONE_READ_AT = (0.060, 0.300, -0.085)   # Phase 8: the slab is bigger than the candybar was, held a forearm's length off
# the fingers hook round the case's left edge, the thumb lies up its right edge (flex, opposition, tip)
# (the owner, again: "fix the hand holding the phone": the fingers came through the glass, the thumb lay across
# it) the index lies flat behind the case, the other three run behind it and fold over its left edge at the
# middle joint, the pads on the bezel; the thumb runs up the right edge
PHONE_CURL = (0.22, 0.9, 0.95, 0.9)
PHONE_THUMB = (0.04, 0.08, 0.2)
PHONE_SPREAD = -0.08
PHONE_SPLIT = (-0.04, 0.46, 0.54)   # the knuckle straight, the bend at the edge


def phone_hand(screen_at, tilt=0.0):
    """The right hand's key that puts the phone's screen centre at `screen_at`, upright, facing the eye.

    The hand frame follows build_phone: the case's up is halfway between the fingers (f) and the
    thumb side, its left halfway between the fingers and the little-finger side; the screen faces
    out of the palm (the back of the hand, n, faces away from her)."""
    sp = Vector(screen_at)
    face = (-sp).normalized()                       # the screen's normal: back toward the eye
    z = Vector((0, 0, 1))
    up = (z - face * z.dot(face)).normalized()
    if tilt:
        up = Quaternion(face, tilt) @ up
    left = face.cross(up).normalized()
    f = (up + left).normalized()
    n = -face
    sx, sy = PHONE_SCREEN[0], PHONE_SCREEN[1]
    c = sp - (-left) * sx - up * sy - face * (PHONE_T / 2 + 0.0008)
    w = c - left * PHONE_AT[0] - up * PHONE_AT[1] - face * PHONE_AT[2]
    return H(tuple(w), tuple(f), tuple(n), pole=(1, -0.2, -1), curl=PHONE_CURL, thumb=PHONE_THUMB, spread=PHONE_SPREAD, split=PHONE_SPLIT)


# SM_Apt_HungSuit (art/props/build_hung_suit.py: keep in step), in its hook's frame (x its side, y up,
# z its front): the chest unit's centre, its turn on the hook (degrees about the vertical), and
# the hook seen from the chest unit's centre
HUNG_SUIT_CHEST_FRAME = (0.0, -0.40, 0.026)   # Phase 8: the 2017 flat panel (f0 0.012 + half its 28 mm slab)
HUNG_SUIT_TURN = -5.0
HUNG_SUIT_HOOK = (0.0, 0.40, -0.026)


def _suit_turn(v):
    """A vector in the chest unit's own frame -> the hook's frame (the unit hangs turned HUNG_SUIT_TURN)."""
    a = math.radians(HUNG_SUIT_TURN)
    x, y, z = v
    return (x * math.cos(a) + z * math.sin(a), y, -x * math.sin(a) + z * math.cos(a))


def suit_grip(x, y, z):
    """A point (x side, y up, z front) from the chest unit's centre -> the hook's frame."""
    dx, dy, dz = _suit_turn((x, y, z))
    c = HUNG_SUIT_CHEST_FRAME
    return (c[0] + dx, c[1] + dy, c[2] + dz)


def suit_dir(v):
    return _suit_turn(v)


def adult_takes():
    D, DL = DOWN, DOWN_L
    takes = [Take('Idle', 4.0, r=[(0, D), (2, D.moved((0, 0.004, 0.006))), (4, D)], l=[(0, DL), (2, DL.moved((0, 0.004, 0.006))), (4, DL)], loop=True)]

    # TurnLock: the thumb-turn straight ahead (the runtime aims the take at it): reach, pinch,
    # a twist that holds (it is locked), a tremor against it, let go, down
    up_f = (-0.12, 0.95, 0.28)
    # ART r6 #3: a key pinch, the thumb's pad pressed onto the side of the curled index (the turn
    # is gripped between them, as anyone turns a thumb-turn), the other three tucked into the palm
    pre = H((0.06, 0.26, -0.11), up_f, (1, 0.02, 0.05), pole=(0.9, -0.2, -0.8), curl=(0.45, 0.6, 0.75, 0.9), thumb=(0.15, 0.45, 0.15))
    grip = H((0.025, 0.315, -0.065), up_f, (1, 0.0, 0.08), pole=(0.9, -0.2, -0.8), curl=(0.95, 1.3, 1.45, 1.55), thumb=(0.4, 0.75, 0.3))
    tw = grip.moved((0.004, 0, 0), n=Vector((0.93, 0, -0.36)))
    takes.append(Take('TurnLock', 2.1, r=[
        (0.0, D), (0.40, pre), (0.62, grip), (0.88, tw), (0.98, tw.moved(n=Vector((0.96, 0, -0.26)))), (1.08, tw.moved(n=Vector((0.92, 0, -0.39)))),
        (1.18, tw.moved(n=Vector((0.95, 0, -0.3)))), (1.34, grip), (1.46, pre.moved((0, 0.02, 0.02))), (2.1, D)],
        clav=[(0, (0, 0)), (0.55, (7, 2)), (1.4, (7, 2)), (2.0, (0, 0))], marks={'Reach': 0.62, 'Release': 1.4}))

    # PullChain: the chain's knob in its track (straight ahead): pinch it, tug it along the track (it
    # holds: the jingle), tug again, let go
    # ART r6 #3: the hand side-on (thumb up, palm to the left), as for the thumb-turn: the knob
    # pinched between the thumb on top and the curled index under it, the rest tucked (it used to
    # be the back of a fist turned to her eye, the fingers hidden behind it)
    cf = (-0.22, 0.88, 0.42)
    cn = (1, 0.05, 0.1)
    cpre = H((0.075, 0.26, -0.085), cf, cn, pole=(1, -0.3, -0.6), curl=(0.45, 0.6, 0.75, 0.9), thumb=(0.15, 0.45, 0.15))
    cg = H((0.04, 0.305, -0.04), cf, cn, pole=(1, -0.3, -0.6), curl=(0.9, 1.25, 1.4, 1.5), thumb=(0.45, 0.8, 0.35))
    takes.append(Take('PullChain', 2.2, r=[
        (0.0, D), (0.42, cpre), (0.62, cg), (0.84, cg.moved((-0.04, 0, 0))), (0.92, cg.moved((-0.03, 0, 0.002))), (1.10, cg.moved((-0.045, 0, 0))),
        (1.20, cg.moved((-0.034, 0, 0.002))), (1.44, cg.moved((-0.01, 0, 0))), (1.56, cpre.moved((-0.01, 0.01, 0))), (2.2, D)],
        clav=[(0, (0, 0)), (0.55, (8, 3)), (1.45, (8, 3)), (2.1, (0, 0))], marks={'Reach': 0.62, 'Release': 1.5}))

    # TouchFrame: two fingers find the frame's lower edge (straight ahead), lift and tilt it level,
    # linger on it, then the hand comes away slowly
    ff = (-0.1, 0.95, 0.25)
    # Phase 8 (the owner: "the hands are upside down"): the back of the hand out and up (it reached palm-up)
    fn = (0.82, -0.2, 0.54)
    # ART r6 #3: the frame's lower edge pinched, the thumb in front on its face, the fingers
    # curled up behind it (it used to be two straight fingers spread: a two-prong fork)
    fpre = H((0.07, 0.25, -0.14), ff, fn, pole=(1, -0.3, -0.7), curl=(0.35, 0.45, 0.6, 0.75), thumb=(0.2, 0.6, 0.2), spread=0.1)
    ftouch = H((0.035, 0.305, -0.095), ff, fn, pole=(1, -0.3, -0.7), curl=(0.6, 0.7, 0.85, 1.0), thumb=(0.4, 0.95, 0.3))
    flift = ftouch.moved((-0.012, 0.004, 0.016), f=Vector((-0.2, 0.9, 0.38)))
    takes.append(Take('TouchFrame', 2.6, r=[
        (0.0, D), (0.45, fpre), (0.72, ftouch), (1.05, flift), (1.35, flift.moved((0.002, 0, -0.002))), (1.65, flift.moved((0.004, -0.004, -0.004), curl=(0.45, 0.55, 0.75, 0.9), thumb=(0.25, 0.7, 0.2))),
        (1.95, fpre.moved((0, 0.01, 0.0))), (2.6, D)],
        clav=[(0, (0, 0)), (0.6, (6, 2)), (1.7, (6, 2)), (2.5, (0, 0))], marks={'Reach': 0.72, 'Release': 1.7}))

    # TakeSuit (ART r5 #3): both hands round the chest unit's flanks (the interactable marks the
    # chest unit: the take's contact is its centre, so the aim never tips the view up to the hook),
    # lift it off the hook, draw it in to her, a held look at its standby static (the screen square
    # to her eye, low in the frame), then down out of view: she puts it on. The aim on the world
    # target eases out while she draws it in (AimOut), so the held look is in the eye's frame.
    def suit_at(chest, front, up):
        """The hook's frame (the prop's pivot) for the chest unit's centre at `chest`, its screen toward `front`."""
        f = Frame(chest, front, up)
        return Frame(f.to_view(HUNG_SUIT_HOOK), front, up)
    s_grab = suit_at((0, 0.40, -0.06), (0, -1, 0), (0, 0, 1))
    s_lift = suit_at((0, 0.39, 0.0), (0, -1, 0.04), (0, 0.04, 1))
    s_draw = suit_at((0, 0.43, -0.02), (0, -0.99, 0.1), (0, 0.1, 1))
    s_look = suit_at((0, 0.42, -0.04), (0, -0.99, 0.13), (0, 0.13, 0.99))
    s_look2 = suit_at((0.004, 0.415, -0.048), (0.03, -0.99, 0.15), (0, 0.15, 0.99))
    s_down = suit_at((0, 0.22, -0.46), (0, -0.6, 0.8), (0, 0.8, 0.6))
    # grips in the hook's frame (x its side, y up, z its front): the palms on the flanks' front half,
    # fingers forward along them, the thumbs hooked over the bezel's top rail
    # ART r9 #1: the hands hold the unit's lower flanks with the thumbs over the front bezel (they
    # were round the flanks behind it: from her eye the forearms ended in stumps at its edges)
    def suit_hand(sx):
        # Phase 8 (the owner: "the hands are upside down when you can see them"): the backs of the hands out
        # and up, the palms in on the flanks (they came in under it palm-up, cupped)
        return H(suit_grip(sx * 0.19, -0.06, 0.075), suit_dir((sx * -0.25, 0.1, -1)), suit_dir((sx * 0.8, 0.55, 0.25)), pole=(sx, -0.5, -0.6),
                 curl=(0.6, 0.7, 0.8, 0.9), thumb=(0.7, 1.0, 0.45))
    g_r, g_l = suit_hand(1), suit_hand(-1)
    open_r = H((0.25, 0.30, -0.06), (-0.1, 1, -0.15), (0.6, -0.3, 0.75), pole=(1, -0.6, -0.4), curl=(0.2, 0.25, 0.3, 0.35), thumb=(0.1, 0.35, 0.1))
    tk = Take('TakeSuit', 3.3, obj=[(0, s_grab), (0.78, s_grab), (1.05, s_lift), (1.55, s_draw), (1.85, s_look), (2.5, s_look2), (3.05, s_down), (3.3, s_down)],
        r=[(0.0, D), (0.5, open_r), (0.78, ('obj', g_r)), (2.95, ('obj', g_r)), (3.3, D)],
        l=[(0.0, DL), (0.55, open_r.mirrored()), (0.81, ('obj', g_l)), (2.95, ('obj', g_l)), (3.3, DL)],
        clav=[(0, (0, 0)), (0.7, (9, 4)), (1.1, (9, 7)), (1.8, (5, 3)), (2.6, (5, 3)), (3.2, (0, 0))],
        breath=0.003, breath_hz=0.3,
        marks={'Reach': 0.78, 'Grab': 0.8, 'AimOut': 1.0, 'AimOutEnd': 1.7, 'Release': 2.75}, socket=('SOCKET_Suit', 1.0), contact_at=HUNG_SUIT_CHEST_FRAME)
    takes.append(tk)

    # PhoneRead: the right hand brings the phone up into view, upright, its screen square to her eye;
    # held while she reads (the hand settles, a breath), lowered. The pose is solved from where the
    # phone's screen must be (phone_hand): the fingers up-left behind it hooking its left edge, the
    # thumb along its right edge under the screen, so no finger crosses the screen (ART r4 #5).
    lowp = H((0.17, 0.14, -0.45), (0, 0.4, 1), (0.6, 0.6, -0.2), pole=(1, -0.3, -1), curl=(0.7, 0.75, 0.8, 0.85), thumb=(0.15, 0.1, 0.1))
    pup = phone_hand(PHONE_READ_AT)
    takes.append(Take('PhoneRead', 4.4, r=[
        (0.0, D), (0.30, lowp),
        (0.68, pup), (1.6, pup.moved((0.003, 0.004, 0.006))), (2.6, pup.moved((-0.002, 0.003, 0.003))), (3.55, pup.moved((0.002, 0.0, 0.0))),
        (4.0, lowp), (4.4, D)],
        clav=[(0, (0, 0)), (0.7, (4, 3)), (3.6, (4, 3)), (4.3, (0, 0))], breath=0.003, breath_hz=0.3, marks={'Reach': 0.68, 'Release': 3.6}))

    # TakeScreen: both hands take the suit unit lying on the counter (straight ahead, down where she
    # looks), lift it, turn its cracked screen to her, then down out of view (she carries it)
    c_grab = Frame((0, 0.36, -0.13), (0, -0.05, 1), (0, 1, 0.05))     # lying screen-up on the counter
    c_lift = Frame((0, 0.34, -0.05), (0, -0.4, 0.92), (0, 1, 0.4))
    c_look = Frame((0, 0.31, -0.11), (0, -0.85, 0.53), (0, 0.53, 0.85))
    c_low = Frame((0, 0.24, -0.45), (0, -0.7, 0.7), (0, 0.7, 0.7))
    # the cracked unit's lower corners in each hand, the thumbs over its bezel (ART r9 #1: the hands
    # were under it, out of sight)
    t_r = H((0.175, 0.0, 0.06), (-0.25, 0.1, -1), (0.8, 0.55, 0.25), pole=(1, -0.5, -0.6), curl=(0.7, 0.8, 0.9, 1.0), thumb=(0.7, 1.0, 0.45))
    t_l = t_r.mirrored()
    open_t = H((0.19, 0.26, -0.22), (-0.15, 0.8, -0.55), (0.55, 0.35, 0.76), pole=(1, -0.3, -0.5), curl=(0.2, 0.25, 0.3, 0.35), thumb=(0.1, 0.35, 0.1))
    takes.append(Take('TakeScreen', 2.8, obj=[(0, c_grab), (0.72, c_grab), (1.05, c_lift), (1.45, c_look), (1.95, c_look), (2.45, c_low), (2.8, c_low)],
        r=[(0.0, D), (0.45, open_t), (0.72, ('obj', t_r)), (2.45, ('obj', t_r)), (2.8, D)],
        l=[(0.0, DL), (0.5, open_t.mirrored()), (0.74, ('obj', t_l)), (2.45, ('obj', t_l)), (2.8, DL)],
        clav=[(0, (0, 0)), (0.65, (9, 2)), (1.5, (5, 4)), (2.4, (3, 1)), (2.8, (0, 0))],
        marks={'Reach': 0.72, 'Grab': 0.74, 'Release': 2.45}, socket=('SOCKET_Screen', 1.0)))

    # ART r9 #1: the three grips held still, each a 2 s loop with a breath (Unreal: hand pose
    # assets for a layered "hands" blend, or a held montage section): GripPhone (the phone read:
    # fingers round its left edge, the thumb on the keys), GripSuit (the chest unit by its lower
    # flanks, thumbs over the bezel, held at the look), GripCarry (the cracked unit by its corners)
    takes.append(Take('GripPhone', 2.0, r=[(0.0, pup), (1.0, pup.moved((0.002, 0.003, 0.004))), (2.0, pup)],
                      clav=[(0, (4, 3)), (2.0, (4, 3))], loop=True))
    takes.append(Take('GripSuit', 2.0, obj=[(0.0, s_look), (1.0, s_look2), (2.0, s_look)],
                      r=[(0.0, ('obj', g_r)), (2.0, ('obj', g_r))], l=[(0.0, ('obj', g_l)), (2.0, ('obj', g_l))],
                      clav=[(0, (5, 3)), (2.0, (5, 3))], loop=True))
    takes.append(Take('GripCarry', 2.0, obj=[(0.0, c_look), (1.0, c_look), (2.0, c_look)],
                      r=[(0.0, ('obj', t_r)), (2.0, ('obj', t_r))], l=[(0.0, ('obj', t_l)), (2.0, ('obj', t_l))],
                      clav=[(0, (5, 4)), (2.0, (5, 4))], breath=0.003, breath_hz=0.5, loop=True))

    # ART r10 #5 (1.4's table chores): GripPlates, the stack of five plates carried in both hands
    # low in front of her (SOCKET_Plates: the stack's base centre, tipped toward her so the top
    # plate shows), the fingers under the rims and the thumbs over the top plate; GripJug, the
    # squash jug in her right hand by its handle (SOCKET_Jug: the jug's base centre, its handle
    # (+Y) to her right), carried low right, the left arm down. Both 2 s loops with a breath.
    p_hold = Frame((0, 0.48, -0.26), (0, -1, 0), (0, -0.35, 1))
    p_hold2 = Frame((0, 0.483, -0.257), (0, -1, 0), (0, -0.35, 1))
    p_r = H((0.15, 0.035, 0.03), (-0.45, -0.15, -0.9), (0.85, -0.45, 0.2), pole=(1, -0.5, -0.6), curl=(0.65, 0.75, 0.85, 0.9), thumb=(0.9, 1.1, 0.4))
    p_l = p_r.mirrored()
    takes.append(Take('GripPlates', 2.0, obj=[(0.0, p_hold), (1.0, p_hold2), (2.0, p_hold)],
                      r=[(0.0, ('obj', p_r)), (2.0, ('obj', p_r))], l=[(0.0, ('obj', p_l)), (2.0, ('obj', p_l))],
                      clav=[(0, (5, 3)), (2.0, (5, 3))], breath=0.003, breath_hz=0.5, loop=True, socket=('SOCKET_Plates', 0.0)))
    j_hold = Frame((0.17, 0.48, -0.32), (-1, 0, 0), (0, 0, 1))
    j_hold2 = Frame((0.17, 0.483, -0.317), (-1, 0, 0), (0, 0, 1))
    # the obj frame is (side, up, front): side here points back at her eye, -front to her right (the handle)
    j_r = H((0.06, 0.17, -0.075), (-1, -0.1, 0.05), (0, 0.1, -1), pole=(1, -0.6, -0.4), curl=(1.0, 1.05, 1.1, 1.1), thumb=(0.6, 0.8, 0.4))
    takes.append(Take('GripJug', 2.0, obj=[(0.0, j_hold), (1.0, j_hold2), (2.0, j_hold)],
                      r=[(0.0, ('obj', j_r)), (2.0, ('obj', j_r))], l=[(0.0, DOWN_L), (2.0, DOWN_L)],
                      clav=[(0, (4, 2)), (2.0, (4, 2))], breath=0.003, breath_hz=0.5, loop=True, socket=('SOCKET_Jug', 0.0)))

    # Yanked (2.7: the eater has her): both hands fly up into view, splayed, as she is jerked
    # off her feet; a clawing grab at nothing (the fingers close on air), the arms thrown out
    # wide by the pull, then they fall away out of the bottom of the frame. One-shot, 1.2 s.
    y_fling = H((0.10, 0.31, -0.13), (0.05, 0.35, 1), (0.1, -1, 0.25), pole=(1, -0.6, -0.4), curl=(0.08, 0.1, 0.12, 0.15), thumb=(0.05, 0.35, 0.1), spread=0.35)
    y_up = H((0.12, 0.36, 0.02), (0.15, 0.3, 1), (0.15, -1, 0.1), pole=(1, -0.6, -0.3), curl=(0.1, 0.12, 0.15, 0.2), thumb=(0.05, 0.4, 0.1), spread=0.4)
    y_claw = H((0.15, 0.34, 0.05), (0.35, 0.25, 1), (0.3, -1, 0.05), pole=(1, -0.5, -0.3), curl=(0.6, 0.75, 0.85, 0.95), thumb=(0.4, 0.6, 0.3), spread=0.2)
    y_wide = H((0.22, 0.30, -0.03), (0.8, 0.2, 0.5), (0.4, -0.8, -0.3), pole=(1, -0.4, -0.5), curl=(0.4, 0.5, 0.6, 0.7), thumb=(0.2, 0.4, 0.2), spread=0.25)
    y_fall = H((0.30, 0.12, -0.40), (0.4, 0.2, -1), (0.8, -0.4, 0.2), pole=(0.6, -1, 0.1), curl=(0.3, 0.4, 0.5, 0.55), thumb=(0.2, 0.2, 0.2))
    takes.append(Take('Yanked', 1.2, r=[
        (0.0, D), (0.12, y_fling), (0.30, y_up), (0.48, y_claw), (0.70, y_wide), (0.95, y_fall), (1.2, D)],
        l=[(0.0, DL), (0.14, y_fling.mirrored().moved((0.01, 0, -0.01))), (0.32, y_up.mirrored().moved((0, 0.01, 0.015))),
           (0.50, y_claw.mirrored()), (0.74, y_wide.mirrored().moved((0, 0.02, 0.03))), (0.98, y_fall.mirrored()), (1.2, DL)],
        clav=[(0, (0, 0)), (0.15, (12, 6)), (0.48, (18, 10)), (0.80, (10, 6)), (1.2, (0, 0))]))
    return takes


# the hug's set (A_LeahYoungArms_HoldTV): base centre in the eye frame and how far its top tips away
HUG_AT = (0.0, 0.169, -0.292)
HUG_TILT = 0.6


def young_takes():
    D, DL = DOWN, DOWN_L
    takes = [Take('Idle', 4.0, r=[(0, D), (2, D.moved((0, 0.004, 0.006))), (4, D)], l=[(0, DL), (2, DL.moved((0, 0.004, 0.006))), (4, DL)], loop=True)]
    # The set hugged to her chest "like a teddy bear" (the script; Phase 8, the owner: she held it
    # out in front of her): its face against her, the bottom of the face a hand's width off her
    # breastbone, its top tipped away from her (TILT) so she looks down into the glass from above,
    # the top edge level with her chin. Her forearms come up its sides from elbows tucked in at her
    # ribs and her hands wrap over its back corners, fingers hooked round the back plate.
    # Eye frame (x right, forward, up), metres; the set's base centre (SOCKET_Hold) at HUG_AT.
    tilt = HUG_TILT
    up = (0, math.sin(tilt), math.cos(tilt))
    front = (0, -math.cos(tilt), math.sin(tilt))
    tv = lambda dz, dp=0.0: Frame((0, HUG_AT[1] + dp * 0.3, HUG_AT[2] + dz), front, (up[0], up[1] + dp, up[2]))  # noqa: E731
    # in the set's frame (x its side = her right, y up, z its front = toward her): the wrist at its
    # side behind the middle, the fingers round the back corner toward the middle of the back plate,
    # the back of the hand out; the elbow down, out and back at her ribs
    g_r = H((0.128, 0.105, -0.040), (-0.55, 0.12, -0.83), (0.83, 0.05, -0.55), pole=(0.75, -0.75, 0.9), curl=(0.75, 0.8, 0.86, 0.92), thumb=(0.35, 0.25, 0.25))
    g_l = g_r.mirrored().moved((0.03, 0, 0))   # the case is off-centre: its left side is nearer the base's centre
    squeeze = lambda h, k: h.moved((-0.004 * k * (1 if h.pos.x > 0 else -1), 0, 0), curl=tuple(c + 0.08 * k for c in h.curl))  # noqa: E731
    # 4 s: two quick, shallow breaths; on the second her arms tighten and the set comes in to her
    obj = [(0.0, tv(0.0)), (1.0, tv(0.004, 0.004)), (2.0, tv(0.0)), (2.9, tv(0.006, -0.008)), (4.0, tv(0.0))]
    r = [(0.0, ('obj', g_r)), (2.0, ('obj', g_r)), (2.9, ('obj', squeeze(g_r, 1))), (4.0, ('obj', g_r))]
    l = [(0.0, ('obj', g_l)), (2.0, ('obj', g_l)), (2.9, ('obj', squeeze(g_l, 1))), (4.0, ('obj', g_l))]
    takes.append(Take('HoldTV', 4.0, obj=obj, r=r, l=l, clav=[(0, (6, 2)), (1.0, (6, 4)), (2.0, (6, 2)), (2.9, (8, 4)), (4.0, (6, 2))],
                      loop=True, socket=('SOCKET_Hold', 0.0)))
    return takes


# ---------------------------------------------------------------------------
# sockets, previews, export
# ---------------------------------------------------------------------------

def make_socket(ao, take, name, t):
    """An empty on hand_r at the held object's frame in the grip at time t (Blender: local Z its up, -Y its front)."""
    ao.animation_data.action = None
    apply_pose(ao, take, t)
    _, _, frame = take.pose_at(t)
    up = vdir(frame.up)
    fr = vdir(frame.front)
    y = -fr
    z = (up - y * up.dot(y)).normalized()
    x = y.cross(z).normalized()
    M = Matrix((x, y, z)).transposed().to_4x4()
    M.translation = vpos(frame.pos)
    em = bpy.data.objects.new(name, None)
    em.empty_display_size = 0.05
    bpy.context.scene.collection.objects.link(em)
    em.parent = ao
    em.parent_type = 'BONE'
    em.parent_bone = 'hand_r'
    bpy.context.view_layer.update()
    em.matrix_world = M
    bpy.context.view_layer.update()
    # Unreal: the socket's transform relative to hand_r (cm, the bone's frame)
    hm = ao.matrix_world @ ao.pose.bones['hand_r'].matrix
    rel = hm.inverted() @ M
    loc = rel.translation * 100
    rot = rel.to_euler('XYZ')
    print(f'[{NAME}] {name} on hand_r: location ({loc.x:.2f}, {loc.y:.2f}, {loc.z:.2f}) cm, rotation ({math.degrees(rot.x):.1f}, {math.degrees(rot.y):.1f}, {math.degrees(rot.z):.1f}) deg')
    reset_pose(ao)
    return em


def contact(ao, take):
    """Where the take touches its target at Reach, in the eye frame (x right, forward, up): the held
    object's pivot for a two-handed take (or its `contact_at` point: the part the interactable marks,
    e.g. the hung suit's chest unit), else the right index fingertip. The runtime aims the take so
    this point lands on the world target."""
    t = take.marks['Reach']
    apply_pose(ao, take, t)
    _, _, frame = take.pose_at(t)
    if frame is not None:
        p = frame.to_view(take.contact_at) if take.contact_at else frame.pos
    else:
        w = ao.pose.bones['index_03_r'].tail - SP.eye
        p = Vector((-w.x, -w.y, w.z))
    reset_pose(ao)
    return [round(p.x, 3), round(p.y, 3), round(p.z, 3)]


def preview_frames(take):
    ts = sorted(set([0.0] + [round(v, 2) for v in take.marks.values()] + [round(take.seconds * 0.5, 2)]))
    if take.name == 'Yanked':
        return [0.0, 0.3, 0.48, 0.7]
    if take.name in ('Idle',):
        return [0.0]
    return ts


def render_previews(ao, actions, takes, out_dir, sockets=()):
    """Each take's key frames from her eye (fov 65 vertical, 4:3), workbench with the texture: what the camera frames."""
    sc = bpy.context.scene
    cam_d = bpy.data.cameras.new('EyeCam')
    cam_d.sensor_fit = 'VERTICAL'
    cam_d.angle = math.radians(65)
    cam_d.clip_start = 0.02
    cam = bpy.data.objects.new('EyeCam', cam_d)
    sc.collection.objects.link(cam)
    cam.location = SP.eye + Vector((0, SP.cam_back, 0))   # the game's camera: VIEW in ViewArms
    cam.rotation_euler = (math.radians(90), 0, math.radians(180))   # looking -Y, her forward
    sc.camera = cam
    zoom = float(KV.get('zoom', 0))
    if zoom:
        cam_d.angle = math.radians(zoom)
    # Cycles at a few samples (headless: no GPU context for Workbench), a soft key from above
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 12
    k = int(KV.get('scale', 1))
    sc.render.resolution_x, sc.render.resolution_y = 320 * k, 240 * k
    sc.render.film_transparent = False
    sc.world = sc.world or bpy.data.worlds.new('World')
    sc.world.use_nodes = True
    sc.world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.12, 0.12, 0.14, 1)
    sun_d = bpy.data.lights.new('Key', 'SUN')
    sun_d.energy = 3.0
    sun = bpy.data.objects.new('Key', sun_d)
    sun.rotation_euler = (math.radians(40), math.radians(15), math.radians(-20))
    sc.collection.objects.link(sun)
    os.makedirs(out_dir, exist_ok=True)
    # the held props on their sockets (preview only)
    props = []
    imported = []
    for em in sockets:
        src = os.path.join(ROOT, 'public/assets/models/props', PREVIEW_PROPS.get(em.name, ''))
        if not os.path.isfile(src):
            continue
        before = set(bpy.data.objects)
        try:
            # the web GLBs are meshopt-packed (art/lib/glbkit.py pack): Blender's importer reads
            # them, the bpy module from PyPI has no meshopt library and cannot
            bpy.ops.import_scene.gltf(filepath=src)
        except RuntimeError as e:
            print(f'[fp_arms] preview without {os.path.basename(src)}: {str(e).strip().splitlines()[-1]}')
            continue
        new = [o for o in bpy.data.objects if o not in before]
        for o in new:
            if o.parent is None:
                # the importer has already turned glTF's Y-up into Z-up: the prop's front is -Y, as the socket's
                o.parent = em
                o.matrix_parent_inverse = Matrix.Identity(4)
                o.location = (0, 0, 0)
                o.rotation_euler = (0, 0, 0)
        props += [(em.name, o) for o in new if o.type == 'MESH' and not o.name.startswith('UCX_')]
        imported += new
        for o in new:
            o.hide_render = True
    parts = [o for o in bpy.data.objects if o.name in ('phone', 'phone_screen')]
    only = os.environ.get('ARMS_PREVIEW_TAKES')   # scratch: preview only these takes (comma list)
    for act, take in zip(actions, takes):
        if only and take.name not in only.split(','):
            continue
        ao.animation_data.action = act
        for o in parts:
            o.hide_render = take.name not in ('PhoneRead', 'GripPhone')
        for t in preview_frames(take):
            f = int(round(t * FPS))
            sc.frame_set(f)
            if zoom:
                # `zoom=<deg>`: a close look at the right hand from her eye (the grip's fingers and thumb)
                hb = ao.pose.bones['hand_r']
                aim = ao.matrix_world @ (hb.head + (hb.tail - hb.head) * 0.9)
                d = (aim - cam.location).normalized()
                cam.rotation_euler = d.to_track_quat('-Z', 'Z').to_euler()
            # a held prop shows from the take's grab (before it, it is the scene's, where it stands)
            for sock, o in props:
                o.hide_render = not (take.socket and take.socket[0] == sock and t >= take.socket[1])
            sc.render.filepath = os.path.join(out_dir, f'SK_{NAME}_{take.name}_{int(t * 100):03d}.png')
            bpy.ops.render.render(write_still=True)
    ao.animation_data.action = actions[0]
    sc.frame_set(0)
    bpy.data.objects.remove(cam, do_unlink=True)
    bpy.data.objects.remove(sun, do_unlink=True)
    for o in imported:
        bpy.data.objects.remove(o, do_unlink=True)
    for o in parts:
        o.hide_render = False


PREVIEW_PROPS = {'SOCKET_Hold': 'SM_PortableTV.glb', 'SOCKET_Screen': 'SM_SuitChestUnit.glb', 'SOCKET_Suit': 'SM_Apt_HungSuit.glb'}


def export_takes(path, objs, ao, actions):
    """peoplekit.export_fbx_takes for a part rig: the arms' mesh spans only the arms (height 0.3-1 m)."""
    ad = ao.animation_data
    active = ad.action
    ad.action = None
    tracks = []
    for act in actions:
        tr = ad.nla_tracks.new()
        tr.name = act.name
        st = tr.strips.new(act.name, int(act.frame_range[0]), act)
        st.name = act.name
        tracks.append(tr)
    try:
        ck.export_fbx_unreal(path, objs, height_range=(0.3, 1.2))
    finally:
        for tr in tracks:
            ad.nla_tracks.remove(tr)
        ad.action = active


def main():
    pk.new_scene()
    sc = bpy.context.scene
    sc.render.fps = FPS
    b = ck.Builder()
    m0 = b.mark()
    build_arm(b)
    b.mirror_from(*m0)
    body = b.to_object(f'SK_{NAME}', sharp_angle=None)
    meshes = [body]
    if SP.parts:
        meshes += list(build_phone())
    img = paint(os.path.join(ROOT, f'art/textures/T_{NAME}_D.png'))
    mat = ck.make_material(f'M_{NAME}', img)
    for ob in meshes:
        ob.data.materials.append(mat)
    for ob in meshes:
        ck.bake_ao_vertex_colors(ob, floor=False, samples=24, distance=0.04, strength=0.75, lift=0.2)
    ao = make_rig()
    ck.bind(meshes, ao)
    calibrate_curl(ao)
    takes = adult_takes() if SP.adult else young_takes()
    if os.environ.get('ARMS_EXPERIMENT'):
        # scratch takes for grip tuning (never committed builds): each a one-frame hold of a grip
        g = takes[1].r[2][1]
        for i, spec in enumerate(os.environ['ARMS_EXPERIMENT'].split(';')):
            c, th = spec.split('/')
            takes.append(Take(f'X{i}', 0.2, r=[(0, g.moved(curl=tuple(float(v) for v in c.split(',')), thumb=tuple(float(v) for v in th.split(','))))]))
    actions = [key_take(ao, tk) for tk in takes]
    if CLAMPED:
        worst = {}
        for tk, sd, over in CLAMPED:
            worst[(tk, sd)] = max(worst.get((tk, sd), 0), over)
        print(f'[{NAME}] WARNING: targets past reach (take, side: metres over): {worst}')
    print(f'[{NAME}] contacts (eye frame, for ViewArms TAKE_MARKS): ' + '; '.join(f'{tk.name} {contact(ao, tk)}' for tk in takes if 'Reach' in tk.marks))
    sockets = [make_socket(ao, tk, tk.socket[0], tk.socket[1]) for tk in takes if tk.socket]
    ao.animation_data.action = actions[0]
    tris = {o.name: ck.tri_count(o) for o in meshes}
    total = sum(tris.values())
    print(f'[{NAME}] triangles: {tris} total {total}')
    if total > TRI_BUDGET:
        raise RuntimeError(f'[{NAME}] {total} triangles: over the first-person budget of {TRI_BUDGET}')
    print(f'[{NAME}] marks: ' + '; '.join(f'{tk.name} {tk.marks}' for tk in takes if tk.marks))
    ck.export_glb(os.path.join(ROOT, 'public/assets/models', SP.glb), [ao] + meshes + sockets)
    fbx = os.path.join(ROOT, f'art/export/unreal/SK_{NAME}.fbx')
    export_takes(fbx, [ao] + meshes, ao, actions)
    pk.assert_takes(fbx, [a.name for a in actions])
    ao.animation_data.action = actions[0]
    if 'no-previews' not in FLAGS:
        render_previews(ao, actions, takes, KV.get('previews') or os.path.join(ROOT, 'art/previews'), sockets)
    pk.save_blend(NAME, img)


main()
