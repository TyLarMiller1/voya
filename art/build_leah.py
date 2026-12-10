"""
SK_Leah: the player character's body for third-person cutscene shots (asset id model.leah).

    <blender python> art/build_leah.py -- [no-previews]

A grieving young woman, 1.68 m: a dark wool coat to the knee, a thick rust scarf wound
twice round her neck with one end hanging down the front and one down the back, dark
jeans, worn ankle boots, hair tied back in a low ponytail, bare hands, a pale tired face.
Seen from behind and three-quarter at 1-4 m, so the back of the head, the ponytail, the
scarf and the coat's shoulders carry the read.

Her suit (from 1.1 on, when she takes it off its hook): a plain municipal-grey chest box
and a smaller back box on worn black webbing over the coat, the scarf's ends tucked under
the boxes, a cinch strap round the coat; separate meshes so a scene can hide them (`suit`,
`screen_front`, `screen_back`; Unreal: material slots M_Leah_Suit, M_Screen_Front/Back).
Her screens run low (`screenGain` 0.3): "You still keeping your screen down low?" (1.4).

Takes: A_Leah_Idle, A_Leah_SitStep (1.4's back step: forearms on her thighs, hands
together; art/lib/actingtakes.py), A_Leah_SoulPull (2.7: on her back, arching up toward the
eater, head thrown back, held; one-shot, PULL_SECONDS, see soul_pull_pose), A_Leah_Lifted
(2.7's ending: hanging from its grip by her upper arms, the legs dangling; a 3 s loop, lifted_pose).

Face expressions (peoplekit.save_expressions): T_Leah_{Sad,Smile,Fear,Rolled}_D; `rolled`
(the eyes rolled back, the whites showing under a heavy lid) is painted for Leah only, for
the soul pull.

Writes (paths from the repository root):
  art/source/SK_Leah.blend
  art/textures/T_Leah_D.png, art/textures/T_LeahSuit_D.png (the suit's housings and webbing)
  art/textures/T_Leah_{Sad,Smile,Fear,Rolled}_D.png (+ public/assets/textures/faces/)
  art/export/unreal/SK_Leah.fbx
  public/assets/models/SK_Leah.glb
  art/previews/SK_Leah_{front,threequarter,side,back}.png, SK_Leah_SitStep_{front,threequarter,side}.png,
  SK_Leah_SoulPull_{front,threequarter,side}.png, SK_Leah_Lifted_{front,threequarter,side}.png
"""

import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib'))

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
import charkit as ck  # noqa: E402
import peoplekit as pk  # noqa: E402
import actingtakes as at  # noqa: E402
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
R_HEAD = (128, 128, 256, 256)   # painted at 2x: the atlas is 512 px (see paint())
R_HAIRSHELL = (0, 128, 64, 186)  # 2x
R_HAIR_LOCK = (48, 186, 64, 192)
R_EAR = (32, 192, 64, 224)       # 2x
R_LID = (32, 224, 48, 232)       # 2x
R_TIE = (48, 232, 56, 240)
R_SOLE = (64, 192, 96, 200)

BONES = ck.mirror_bones([
    ('root', None, (0, 0, 0), (0, -0.15, 0), 0),
    ('pelvis', 'root', (0, 0, 0.90), (0, 0, 0.99), 0),
    ('spine_01', 'pelvis', (0, 0, 0.99), (0, 0, 1.10), 0),
    ('spine_02', 'spine_01', (0, 0, 1.10), (0, 0, 1.23), 0),
    ('spine_03', 'spine_02', (0, 0, 1.23), (0, 0, 1.38), 0),
    ('neck_01', 'spine_03', (0, 0, 1.40), (0, -0.01, 1.50), 0),
    ('head', 'neck_01', (0, -0.01, 1.50), (0, -0.01, 1.68), 0),
    ('clavicle_l', 'spine_03', (0.02, -0.01, 1.37), (0.14, 0.0, 1.385), 0),
    ('upperarm_l', 'clavicle_l', (0.165, 0.0, 1.365), (0.207, 0.003, 1.09), 0),
    ('lowerarm_l', 'upperarm_l', (0.207, 0.003, 1.09), (0.219, -0.045, 0.878), 0),
    ('hand_l', 'lowerarm_l', (0.219, -0.045, 0.878), (0.222, -0.062, 0.71), 0),
    # the upper lid (pointing down its length from the crease; the idle scales it along
    # that axis to open and blink it). Not on the Mannequin: retargeting ignores it.
    ('eyelid_upper_l', 'head', (0.031, -0.084, 1.5868), (0.031, -0.084, 1.5748), 0),
    ('thigh_l', 'pelvis', (0.085, 0, 0.87), (0.088, -0.004, 0.47), 0),
    ('calf_l', 'thigh_l', (0.088, -0.004, 0.47), (0.094, 0.012, 0.085), 0),
    ('foot_l', 'calf_l', (0.094, 0.012, 0.085), (0.098, -0.09, 0.022), 0),
    ('ball_l', 'foot_l', (0.098, -0.09, 0.022), (0.10, -0.15, 0.022), 0),
])


WRIST = (0.219, -0.045, 0.882)
HAND_DOWN = (0.02, -0.10, -1.0)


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

# head: a sculpted loft. 16 columns, dense across the face (nose, inner eye, eye,
# outer orbit, cheekbone) and sparse round the back; 17 rings placed on the
# features (chin, lips, nose base and tip, eyes, brow). Brow ridge, eye sockets,
# cheekbones, nose, lips, chin and the jaw's angle are modelled, not painted.
# A hair shell over the skull (hairline, a side parting, swept locks), loose
# strand cards at the temples, ears with a rim and lobe, a low ponytail of three
# tapered locks under an elastic, and an upper eyelid on its own bone (the idle
# blinks it).
# ---------------------------------------------------------------------------

HCY = -0.012  # the skull's centre line (y)
# column angles from the front (degrees, + = her left, +X), in ring order: back
# centre first, then round her left side, the face, her right side
# (the people kit's columns and UV layout: peoplekit.COLS / U_COLS / head_v; the face is
# painted by peoplekit.paint_face on LEAH_HEAD, the kit's reference head, which is this one)
COLS = pk.COLS
NCOL = len(COLS)
# z, centre y, half-width, front depth, back depth, front squareness (< 2: the jaw's V)
# ART r9 #2: the neck read as a straight tube into the jaw (the "Don't." close-up): it now
# flares into the shoulders at its base (under the scarf), narrows under the jaw, and the jaw's
# corner stands a little wider, so the jaw line turns under into a neck
ROWS = [
    (1.380, 0.006, 0.050, 0.046, 0.052, 2.0),
    (1.440, 0.001, 0.043, 0.043, 0.046, 2.0),
    (1.470, -0.004, 0.0405, 0.048, 0.045, 2.0),
    (1.487, -0.010, 0.0472, 0.062, 0.050, 1.7),
    (1.499, -0.012, 0.051, 0.076, 0.058, 1.7),
    (1.512, -0.012, 0.056, 0.081, 0.066, 1.65),
    (1.524, -0.012, 0.060, 0.083, 0.075, 1.8),
    (1.536, -0.012, 0.0635, 0.084, 0.084, 1.95),
    (1.546, -0.012, 0.067, 0.084, 0.089, 2.05),
    (1.556, -0.012, 0.0695, 0.083, 0.094, 2.15),
    (1.568, -0.012, 0.073, 0.081, 0.098, 2.2),
    (1.580, -0.012, 0.074, 0.080, 0.101, 2.2),
    (1.592, -0.012, 0.0745, 0.082, 0.103, 2.2),
    (1.610, -0.012, 0.074, 0.081, 0.104, 2.1),
    (1.632, -0.011, 0.071, 0.076, 0.101, 2.0),
    (1.655, -0.009, 0.063, 0.065, 0.092, 2.0),
    (1.674, -0.005, 0.047, 0.045, 0.070, 2.0),
]
CROWN = Vector((0, 0.004, 1.6825))
SKULL_C = Vector((0, HCY, 1.58))
EYE_A, EYE_Z = 26.0, 1.5805  # eye centre (column angle, height)
Z_LIPS = 1.524  # the lips' line: the head loft splits here, the jaw carries the row below
JAW_HINGE = (0.0, HCY + 0.008, 1.556)  # in front of the ears, on the midline
LEAH_HEAD = pk.Head(chin=pk.L_CHIN, crown=pk.L_CROWN, cy=HCY)  # the kit's reference head is hers (same rows, features, hairline)
# her face: the kit's default palette (pale, tired, red-rimmed eyes, a nose raw from crying)
# with the face's planes painted in (peoplekit.face_planes) and a clear catchlight
# ART r6 #3: warmth in the skin as Peter's has (her close-up on "Don't." read flat grey-white
# beside his warm single): a warmer base, flush over the cheeks and the nose, the planes' shade
# deeper under the cheekbones and the jaw, so the face keeps its form and colour under the
# scenes' cool fills
# ART r8 #5: the jaw and the cheek's side went grey under a cool fill (the "Don't." close-up):
# the form's shadows fall warm (warm_shadow), the skin lives (mottle), the jaw's shade a touch lighter
FACE = dict(skin='#a07962', planes=1.15, bands=0.5, catch='#ece6dc', catch_k=0.9, catch_size=1.5, hairline_fuzz=0.004,
            warm_shadow=0.8, mottle=0.7,
            cheek=('#a8604c', 0.2), nose=('#ac624e', 0.28), side_dark=0.5, jaw_shade=0.22,
            under_jaw=0.12, neck_shade=0.94)  # ART r7 #5: a softer throat (the black ring above the scarf)
MOUTH_INNER = []  # the mouth slot's inner fold (tucked into the skull for the AO bake, like the lids)

# features: (angle, z, angle sigma, z sigma, radial metres); mirrored left/right
FEATURES = [
    (12, 1.546, 5, 0.006, 0.006),     # nostril wings
    (12, 1.568, 5, 0.006, 0.003),     # sides of the bridge
    (26, 1.580, 9, 0.007, -0.008),    # eye sockets
    (12, 1.580, 5, 0.006, -0.003),    # inner corners
    (26, 1.568, 9, 0.005, -0.002),    # under the eyes
    (22, 1.593, 14, 0.005, 0.004),    # brow ridge
    (0, 1.592, 6, 0.005, 0.002),      # glabella
    (52, 1.560, 12, 0.008, 0.008),    # cheekbones
    (40, 1.530, 10, 0.007, -0.004),   # hollow under the cheekbone
    (0, 1.536, 9, 0.004, 0.002),      # upper lip
    (0, 1.512, 9, 0.005, 0.002),      # lower lip
    (0, 1.524, 14, 0.003, -0.0015),   # the mouth's line
    (14, 1.524, 5, 0.004, -0.003),    # mouth corners
    (0, 1.499, 20, 0.007, 0.009),     # chin: a broad point (ART r7 #5: sigma 11 made a 3 mm wedge, a ridge down the chin in close-ups)
    (100, 1.506, 12, 0.008, 0.006),   # the jaw's angle, behind the cheek
    (62, 1.608, 10, 0.012, -0.003),   # temples
]
NOSE_Z = [1.530, 1.536, 1.546, 1.556, 1.568, 1.580, 1.592, 1.604]
NOSE_D = [0.0, 0.002, 0.012, 0.022, 0.014, 0.007, 0.002, 0.0]


def _interp(x, xs, ys):
    if x <= xs[0]:
        return ys[0]
    for i in range(1, len(xs)):
        if x <= xs[i]:
            t = (x - xs[i - 1]) / (xs[i] - xs[i - 1])
            return ys[i - 1] + (ys[i] - ys[i - 1]) * t
    return ys[-1]


def head_disp(a, z):
    """Radial displacement of the face at (angle, z), metres."""
    d = 0.0
    aa = abs(a)
    for a0, z0, sa, sz, amp in FEATURES:
        d += amp * math.exp(-((aa - a0) / sa) ** 2 - ((z - z0) / sz) ** 2)
    d += _interp(z, NOSE_Z, NOSE_D) * math.exp(-(a / 6.0) ** 2)
    return d


def row_params(z):
    zs = [r[0] for r in ROWS]
    return [_interp(z, zs, [r[k] for r in ROWS]) for k in range(1, 6)]


def head_xf(a, z, params=None):
    """(x, front depth) of the head surface at column angle a (degrees) and height z, relative to the ring centre."""
    cy, rx, rf, rb, sq = params or row_params(z)
    t = math.radians(a)
    sn, c = math.sin(t), math.cos(t)
    e = 2.0 / sq if c > 0 else 1.0
    x = rx * math.copysign(abs(sn) ** e, sn)
    f = (rf if c > 0 else rb) * math.copysign(abs(c) ** e, c)
    d = head_disp(a, z)
    L = math.hypot(x, f) or 1.0
    return x + x / L * d, f + f / L * d


def head_pt(a, z, out=0.0):
    """World point on the head surface (plus `out` metres radially, in plan)."""
    cy = row_params(z)[0]
    x, f = head_xf(a, z)
    L = math.hypot(x, f) or 1.0
    return Vector((x + x / L * out, cy - (f + f / L * out), z))


def hairline(a):
    return _interp(abs(a), [0, 12, 26, 42, 62, 88, 118, 150, 180], [1.641, 1.642, 1.637, 1.627, 1.603, 1.588, 1.548, 1.505, 1.493])


HAIR_S = [0.0, 0.12, 0.35, 0.68, 0.94]  # (the kit's hair_style rings)
HAIR_TOP = 1.681


def hair_z(a, s):
    h = hairline(a)
    return h + (HAIR_TOP - h) * s


def hair_off(a, s):
    if s == 0.0:
        return -pk.HAIR_SKIRT  # the lowest ring skirted into the scalp (peoplekit.hair_shell, ART r10 #2)
    off = _interp(s, [0.0, 0.12, 0.3, 0.55, 0.8, 1.0], [0.0006, 0.0035, 0.0065, 0.0075, 0.007, 0.006])
    if abs(a) > 110:
        off *= 1.0 - 0.4 * (1.0 - smooth(0.3, 0.6, s))  # pulled tight down the back into the tie
    if 70 < abs(a) < 130:
        off *= 1.0 - 0.45 * (1.0 - smooth(0.2, 0.5, s))  # combed flat over the ears
    if a == 12 and 0.1 < s < 0.6:
        off -= 0.002  # the parting
    if abs(a) >= 42 and s >= 0.12 and a in COLS:
        off += 0.0012 if (COLS.index(a) % 2) else -0.0008  # locks
    return off


def shell_pt(a, z, off):
    p = head_pt(a, z)
    return p + (p - SKULL_C).normalized() * off


def build_head(b):
    neck_w = lambda p: {'neck_01': 1.0}
    jaw_w = lambda p: {'neck_01': 0.4, 'head': 0.6}
    head_w = lambda p: {'head': 1.0}
    hv = pk.head_v
    u_list = pk.U_COLS

    def with_jaw(base, z, lower):
        # the jaw bone carries the lower lip, chin and jaw (charkit.jaw_weight); the
        # lips' row is split in two coincident rings, the lower one on the jaw
        def f(p):
            a = math.degrees(math.atan2(p.x, -(p.y - HCY)))
            k = ck.jaw_weight(a, z if lower else z + 1.0, Z_LIPS, 1.499, 1.462)
            return ck.lerp_w(base(p), {ck.JAW_BONE: 1.0}, k)
        return f

    rings = []
    for z, cy, rx, rf, rb, sq in ROWS:
        w = neck_w if z <= 1.44 else (jaw_w if z < 1.48 else head_w)
        pts = [head_xf(a, z, (cy, rx, rf, rb, sq)) for a in COLS]
        rings.append(Ring((0, cy, z), pts, with_jaw(w, z, True)))
    k = next(i for i, r in enumerate(ROWS) if abs(r[0] - Z_LIPS) < 1e-6)
    upper = Ring(rings[k].center, rings[k].pts, head_w)
    vl = [hv(r[0]) for r in ROWS]
    f_skin = b.mark()[1]
    low_ids = b.loft(rings[:k + 1], R_HEAD, v_list=vl[:k + 1], u_list=u_list)
    up_ids = b.loft([upper] + rings[k + 1:], R_HEAD, cap_end=True, cap_point=CROWN, v_list=vl[k:], u_list=u_list, cap_rect=(128, 250, 256, 256))
    b.keep_smooth(f_skin)  # one smooth skin: no hard edge down the nose and chin (ART r7 #5: the "Don't." chin seam)
    # the mouth: a slot between the split rings across the lips (columns +-26 degrees)
    mcols = [COLS.index(a) for a in (26, 12, 6, 0, -6, -12, -26)]
    MOUTH_INNER[:] = ck.mouth_slot(b, up_ids[0], low_ids[-1], mcols, Vector((0, HCY + 0.01, Z_LIPS)), R_TIE, depth=0.011).values()

    # --- hair shell: from the hairline up over the crown ---
    hr = []
    for s in HAIR_S:
        pts = []
        for a in COLS:
            p = shell_pt(a, hair_z(a, s), hair_off(a, s))
            pts.append((p.x, -p.y, p.z))
        hr.append(Ring((0, 0, 0), pts, head_w))
    b.loft(hr, R_HAIRSHELL, cap_end=True, cap_point=CROWN + Vector((0, 0.0, 0.0055)), v_list=[s * 0.88 for s in HAIR_S],
           u_list=u_list, cap_rect=(0, 180, 64, 186))
    # loose strands at the temples (two on her right, one on her left), falling clear of the face
    for pts in ([(-30, 1.637, 0.003), (-40, 1.612, 0.006), (-47, 1.586, 0.008), (-52, 1.560, 0.007)],
                [(-44, 1.628, 0.003), (-55, 1.603, 0.006), (-62, 1.575, 0.007), (-66, 1.552, 0.006)],
                [(36, 1.634, 0.003), (46, 1.611, 0.006), (52, 1.590, 0.007)]):
        # flat cards facing out from the skull (peoplekit.strand): two triangles a segment
        pk.strand(b, LEAH_HEAD, pts, 0.0060, uv=R_HAIR_LOCK)

    # --- ears (left; mirrored): a rim flaring back from the cheek, a lobe; top tucked under the hair ---
    m0 = b.mark()
    ear = []
    prof_ear = [(0.0, 0.009), (0.007, 0.006), (0.014, -0.004), (0.011, -0.011), (0.004, -0.007), (-0.003, 0.002)]
    for z, k in ((1.547, 0.45), (1.562, 0.92), (1.584, 0.95), (1.597, 0.45)):  # (the kit's four rings)
        hx = head_xf(90, z)[0]
        tilt = (z - 1.571) * 0.25
        ear.append(Ring((hx - 0.004, HCY + 0.002 + tilt, z), [(x * (0.6 + 0.4 * k), y * k) for x, y in prof_ear], head_w, ck.X, FRONT))
    b.loft(ear, R_EAR, cap_start=True, cap_end=True, cap_rect=(34, 194, 40, 200))
    b.mirror_from(*m0)

    # --- upper eyelids (left; mirrored): skinned to eyelid_upper_*; the idle scales the
    # bone along its length (down) to open, blink and close them ---
    m0 = b.mark()
    lw = {'eyelid_upper_l': 1.0}
    cols_l = [14, 20, 26, 32, 38]
    zl = [1.5868, 1.5818, 1.5766]
    ids = [[b.vert(head_pt(a, z, 0.0013), lw) for a in cols_l] for z in zl]
    for i in range(len(zl) - 1):
        for j in range(len(cols_l) - 1):
            q = [ids[i][j], ids[i + 1][j], ids[i + 1][j + 1], ids[i][j + 1]]
            uv = [b.uv(R_LID, j / 4, 1 - i / 2), b.uv(R_LID, j / 4, 1 - (i + 1) / 2), b.uv(R_LID, (j + 1) / 4, 1 - (i + 1) / 2), b.uv(R_LID, (j + 1) / 4, 1 - i / 2)]
            p0, p1, p2 = (b.co[k] for k in q[:3])
            if (p1 - p0).cross(p2 - p0).dot(p0 - SKULL_C) < 0:
                q.reverse()
                uv.reverse()
            b.face(q, uv, True)
    b.mirror_from(*m0)

    # --- the ponytail: an elastic low at the back of the head, three tapered locks ---
    root = shell_pt(180, 1.568, 0.004)
    dirn = Vector((0, 0.55, -0.83)).normalized()
    ta, tb = frame_for(dirn, (0, 0, 1))
    tie = [Ring(root + dirn * k, prof(8, r, r * 0.85, r * 0.85, 2.0), {'head': 1.0}, ta, tb) for k, r in ((-0.004, 0.0125), (0.004, 0.0135), (0.011, 0.012))]
    b.loft(tie, R_TIE, cap_end=True)
    T = root + dirn * 0.010
    locks = [
        ([(0, 0, 0), (0, 0.012, -0.030), (-0.002, 0.018, -0.068), (-0.005, 0.019, -0.108), (-0.008, 0.016, -0.146)], [0.011, 0.0125, 0.0105, 0.0075, 0.0035], 0.0),
        ([(0.003, 0, 0), (0.007, 0.010, -0.028), (0.011, 0.014, -0.062), (0.012, 0.014, -0.095), (0.010, 0.011, -0.122)], [0.008, 0.0095, 0.008, 0.0055, 0.0025], 0.5),
        ([(-0.004, 0, 0), (-0.009, 0.008, -0.026), (-0.013, 0.011, -0.055), (-0.014, 0.010, -0.083), (-0.013, 0.007, -0.104)], [0.0075, 0.0085, 0.007, 0.005, 0.002], 1.0),
    ]
    for path, radii, rot in locks:
        P = [T + Vector(o) for o in path]
        rs = []
        for i, c in enumerate(P):
            d = P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]
            a, bb = frame_for(d, (0, 1, 0))
            w = {'head': 1.0} if c.z > 1.5 else {'head': 0.5, 'neck_01': 0.5}
            r = radii[i]
            rs.append(Ring(c, prof(5, r, r * 0.62, r * 0.62, 2.0, rot=rot), w, a, bb))
        tip = P[-1] + (P[-1] - P[-2]).normalized() * 0.012
        b.loft(rs, R_HAIR, cap_end=True, cap_point=tip, v_range=(1.0, 0.0))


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
        (0.462, 0.201, 0.121, 0.126, 2.2),  # the hem covers the knee: only calf and boot show below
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
    sw = lambda z, k=0.6: (lambda p: {'spine_03': 1 - smooth(1.36, 1.47, z) * k, 'neck_01': smooth(1.36, 1.47, z) * k})
    # (z, centre y, half-width, front, back, neck share at the top); the last two rings are the
    # wrap's inner lip, rolled over and tucked in against the neck (ART r7 #5: the lip stood
    # 6-18 mm off the neck and the gap read as a black ring round her throat in close-ups):
    # 3-4 mm off the skin all round (the neck at 1.471: centre y -0.004, 0.041 / 0.048 / 0.045),
    # carried mostly by the neck so a bow or a turn never opens it, and no scarf_mod lumps on it
    scarf = [
        (1.352, 0.002, 0.104, 0.104, 0.106, 0.6),
        (1.375, 0.002, 0.112, 0.110, 0.112, 0.6),
        (1.402, 0.002, 0.098, 0.097, 0.100, 0.6),
        (1.428, 0.002, 0.090, 0.090, 0.094, 0.6),
        (1.452, 0.002, 0.084, 0.086, 0.088, 0.6),
        (1.476, -0.001, 0.068, 0.072, 0.068, 0.7),
        (1.471, -0.004, 0.0445, 0.052, 0.049, 0.9),
        (1.440, -0.001, 0.0465, 0.047, 0.050, 0.9),
    ]
    b.loft([Ring((0, cy, z), prof(12, rx, rf, rb, 2.0, scarf_mod(k) if k < 6 else None), sw(z, nk)) for k, (z, cy, rx, rf, rb, nk) in enumerate(scarf)],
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
    # (its top starts inside the wrap, so its end cap never shows above the loop)
    back_end = [(-0.033, 0.080, 1.400), (-0.037, 0.098, 1.360), (-0.045, 0.112, 1.300), (-0.050, 0.106, 1.215), (-0.052, 0.100, 1.160)]
    b.ribbon(back_end, [(-0.1, 1, 0.1)] * 5, 0.088, 0.02, tw, (192, 64, 224, 128), smooth=True)

    build_head(b)

    # --- left arm (mirrored): the elbow soft, the forearm carried a little forward
    # and in, so the hand hangs in front of the thigh, not at a soldier's seam ---
    m0 = b.mark()
    arm = [
        ((0.128, 0.000, 1.352), 0.036, 0.040, 0.040, {'clavicle_l': 0.5, 'upperarm_l': 0.5}),
        ((0.166, -0.002, 1.336), 0.048, 0.052, 0.053, {'upperarm_l': 0.85, 'clavicle_l': 0.15}),
        ((0.186, 0.002, 1.262), 0.047, 0.049, 0.050, {'upperarm_l': 1.0}),
        ((0.200, 0.004, 1.150), 0.043, 0.045, 0.046, {'upperarm_l': 1.0}),
        ((0.207, 0.003, 1.090), 0.041, 0.044, 0.045, {'upperarm_l': 0.5, 'lowerarm_l': 0.5}),
        ((0.213, -0.020, 0.978), 0.039, 0.042, 0.040, {'lowerarm_l': 1.0}),
        ((0.219, -0.046, 0.874), 0.042, 0.045, 0.043, {'lowerarm_l': 0.8, 'hand_l': 0.2}),
        ((0.219, -0.045, 0.882), 0.031, 0.033, 0.031, {'lowerarm_l': 0.8, 'hand_l': 0.2}),
    ]
    rs = []
    for i, (c, ra, rf, rb, w) in enumerate(arm):
        d = Vector(arm[min(i + 1, len(arm) - 2)][0]) - Vector(arm[max(i - 1, 0)][0]) if i < len(arm) - 1 else Vector(arm[-2][0]) - Vector(arm[-3][0])
        a, bb = frame_for(d, FRONT)
        rs.append(Ring(c, prof(8, ra, rf, rb, 2.2), w, a, bb))
    b.loft(rs, R_SLEEVE, v_range=(1.0, 0.04))
    # a bare hand: palm, four fingers a little apart and curled, the thumb split off
    # forward of them (no mitten)
    ck.hand(b, WRIST, HAND_DOWN, 40,
            palm=[(0.000, 0.0095, 0.019), (0.030, 0.0110, 0.033), (0.064, 0.0105, 0.036), (0.084, 0.0090, 0.033)],
            fingers=[(-0.023, 0.056, 0.0082, 0.55), (-0.008, 0.062, 0.0086, 0.6), (0.007, 0.058, 0.0083, 0.66), (0.021, 0.046, 0.0072, 0.72)],
            thumb=[(0.020, 0.026, 0.006, 0.0105), (0.040, 0.037, 0.013, 0.0088), (0.060, 0.040, 0.018, 0.0072), (0.075, 0.038, 0.020, 0.0055)],
            w={'hand_l': 1.0}, uv_palm=R_SKIN, uv_finger=lambda k: (80 + 4 * k, 128, 83 + 4 * k, 142), uv_thumb=(80, 144, 88, 152))

    # --- left leg (mirrored): jeans with a knee, the calf's mass behind, tapering to
    # the ankle; the hem bunched on an ankle boot with a real sole and heel ---
    leg = [
        ((0.083, 0.000, 0.640), 0.068, 0.068, 0.074, {'thigh_l': 1.0}),
        ((0.086, -0.004, 0.540), 0.058, 0.058, 0.062, {'thigh_l': 1.0}),
        ((0.087, -0.006, 0.470), 0.052, 0.055, 0.053, {'thigh_l': 0.5, 'calf_l': 0.5}),
        ((0.089, -0.001, 0.405), 0.053, 0.050, 0.063, {'calf_l': 1.0}),
        ((0.090, 0.004, 0.335), 0.052, 0.047, 0.066, {'calf_l': 1.0}),
        ((0.092, 0.008, 0.255), 0.046, 0.044, 0.053, {'calf_l': 1.0}),
        ((0.093, 0.010, 0.195), 0.042, 0.043, 0.045, {'calf_l': 1.0}),
        ((0.094, 0.011, 0.150), 0.049, 0.054, 0.052, {'calf_l': 0.6, 'foot_l': 0.4}),
        ((0.094, 0.011, 0.157), 0.041, 0.044, 0.043, {'calf_l': 0.6, 'foot_l': 0.4}),
    ]
    b.loft([Ring(c, prof(10, ra, rf, rb, 2.0), w) for c, ra, rf, rb, w in leg], R_JEANS, v_range=(1.0, 0.0))
    ck.boot(b, (0.094, 0.012), 8,
            upper=[(-0.068, 0.029, 0.074), (-0.050, 0.036, 0.090), (0.000, 0.039, 0.084), (0.050, 0.041, 0.060), (0.092, 0.040, 0.046), (0.128, 0.033, 0.037), (0.150, 0.021, 0.027)],
            shaft=[(0.035, 0.040, 0.048, 0.046), (0.072, 0.035, 0.039, 0.039), (0.110, 0.038, 0.041, 0.042), (0.160, 0.042, 0.045, 0.045)],
            uv_upper=(64, 160, 96, 184), uv_shaft=(64, 184, 96, 192), uv_sole=R_SOLE, uv_cap=(64, 160, 72, 168),
            w_foot={'foot_l': 1.0}, w_ball={'ball_l': 1.0},
            w_shaft=lambda z: {'foot_l': 0.7, 'calf_l': 0.3} if z < 0.09 else {'calf_l': 0.6, 'foot_l': 0.4})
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
    # the wrap's top rolls into shade, the tucked-in lip a deep rust (never black: it is seen
    # against the neck in every close-up)
    for y in range(int(0.84 * 64), 64):
        P.rect_mul(R_SCARF, 0, y, 64, y + 1, 0.85 - 0.4 * (y - int(0.84 * 64)) / (64 - int(0.84 * 64)))
    # tail ends: the fringe at the free end (a ribbon runs v 0 at its top, 1 at its end)
    for x in range(0, 64, 2):
        P.rect_mul(R_SCARF_TAIL, x, 60, x + 1, 64, 0.35)


    # skin (the hands; the head is painted at 2x in paint_hi)
    skin = FACE['skin']
    # ponytail hair, the band
    P.fill(R_HAIR, '#362e2b')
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
    # boots: dark brown leather, creased, scuffed toes; the shaft's elastic side panels
    P.fill(R_BOOT, '#2c2019')
    P.noise(R_BOOT, 4, 0.15)
    P.speckle(R_BOOT, 0.2, 0.15)
    for y in (6, 9):
        P.hline(R_BOOT, y, 0.72, 1, 4, 28)  # creases over the instep (v ~ 0.3)
    P.rect_mul(R_BOOT, 0, 16, 32, 24, 1.18)  # toe cap worn lighter
    P.blob(R_BOOT, 16, 21, 7, 3, 1.25)
    P.rect_mul(R_BOOT, 0, 0, 32, 2, 0.7)
    P.fill((64, 184, 96, 192), '#271c16')
    P.noise((64, 184, 96, 192), 3, 0.15)
    for u in (0.25, 0.75):
        P.rect_mul((64, 184, 96, 192), int(u * 32) - 2, 1, int(u * 32) + 2, 7, 0.62)  # elastic gussets
    P.rect_mul((64, 184, 96, 192), 0, 6, 32, 8, 1.25)  # the shaft's top edge
    # sole: dark rubber, a lighter stitched welt along its top
    P.fill(R_SOLE, '#15120f')
    P.noise(R_SOLE, 3, 0.2)
    P.rect_set(R_SOLE, 0, 6, 32, 8, '#3b2f25')
    for x in range(0, 32, 3):
        P.rect_mul(R_SOLE, x, 6, x + 1, 7, 0.6)
    P.fill(R_CAP, '#141210')
    P.posterize(64)
    return paint_hi(P, path)


def _hexa(h):
    h = h.lstrip('#')
    import numpy as np
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], np.float32)


def paint_hi(P, path, tex_name='T_Leah_D', expressions='Leah'):
    """
    The 512 px atlas: the body as painted above at 256 px, doubled (nearest: the same
    texels), and the head, hair, ears and eyelids painted at twice that density into
    their regions. One texture, one material. `tex_name` / `expressions` (None: none): the home
    outfit (build_leah_home.py) paints its own atlas over the same head and keeps her expressions.
    """
    import numpy as np
    Q = ck.Painter(512, seed=23)
    Q.img = np.repeat(np.repeat(P.img, 2, axis=0), 2, axis=1).copy()

    def R2(r):
        return tuple(2 * v for v in r)

    # ---- head and hair shell: the kit's painter on her head (peoplekit.FACE_DEFAULT is her
    # palette), with the painted planes of the face; the shell's strands parted at 12 degrees ----
    skin = FACE['skin']
    pk.paint_face(Q, LEAH_HEAD, FACE)
    pk.paint_hair_shell(Q, '#332c29', sheen=0.32, part=12, skin=skin, dark='#1c1817', tone='#2a2422', clumps=9, edge=0.1)
    # swept locks and loose strands: a touch lighter than the shell so they read on it
    r = R2(R_HAIR_LOCK)
    Q.fill(r, '#3d3532')
    lr = Q.region(r)
    for x in range(lr.shape[1]):
        lr[:, x] *= 0.75 + 0.5 * ((x * 5) % 7) / 6
    Q.noise(r, 3, 0.12)
    # ponytail: strands along its length, the ends lighter and thinner
    r = R2(R_HAIR)
    Q.fill(r, '#352e2b')
    pr = Q.region(r)
    for x in range(pr.shape[1]):
        pr[:, x] *= 0.7 + 0.55 * ((x * 7) % 5) / 4
    Q.noise(r, 3, 0.15)
    pr[: pr.shape[0] // 5] *= 1.15
    Q.fill(R2(R_TIE), '#181314')
    # ears: the face's own skin beside them, a little warmer, the bowl in shadow, the rim
    # catching light (peoplekit.ear_tone: ART r10 #2, a flat lighter fill read as a card)
    pk.paint_ear(Q, pk.ear_tone(Q, '#8e6c5c'), R2(R_EAR))
    # eyelids: the lid's skin, the lash line along its edge
    r = R2(R_LID)
    Q.fill(r, '#806052')
    lr = Q.region(r)
    lr[: max(2, lr.shape[0] // 4)] = _hexa('#21140e')
    lr[lr.shape[0] // 4: lr.shape[0] // 2] *= 0.85
    Q.posterize(64)
    img = Q.save(path, tex_name, ship=SHIP)
    if expressions:
        ship_faces(pk.save_expressions(Q, expressions, path, exprs=('sad', 'smile', 'fear', 'rolled')))   # T_Leah_{Sad,Smile,Fear,Rolled}_D (faceExpressions.ts)
    return img


# ---------------------------------------------------------------------------
# idle: frightened, grieving stillness. A breath every four seconds lifts her chest
# and shoulders; her weight drifts from foot to foot over eight; her head is bowed a
# little and settles and lifts. Feet stay planted.
# ---------------------------------------------------------------------------


# ---------------------------------------------------------------------------
# the suit: peoplekit's citizen suit (housings, webbing, buckles, cinch) sized to her coat
# ---------------------------------------------------------------------------

SUIT = dict(
    zc_f=1.195, f0_f=0.108, wf=0.33, hf=0.245, df=0.118,
    zc_b=1.255, f0_b=0.100, wb=0.29, hb=0.215, db=0.098,
    strap_w=0.038,
    cinch=(1.085, 1.12, 0.146, 0.092, 0.090),
)
SUIT_SCREEN_GAIN = 0.3  # her screen "down low"


def build_suit(b):
    S = SUIT
    top_f, top_b = S['zc_f'] + S['hf'] / 2, S['zc_b'] + S['hb'] / 2
    # front box top -> up over the coat's shoulder (outside the scarf's wrap) -> back box top
    S['strap'] = [(0.105, -(S['f0_f'] + 0.04), top_f + 0.004), (0.108, -0.112, top_f + 0.02), (0.114, -0.088, 1.372),
                  (0.118, -0.050, 1.405), (0.120, 0.000, 1.418), (0.120, 0.050, 1.408), (0.117, 0.088, 1.385),
                  (0.112, 0.104, top_b + 0.012), (0.108, S['f0_b'] + 0.036, top_b + 0.004)]
    S['knob'] = True
    return pk.suit(b, S)


def paint_suit(path):
    P = ck.Painter(256, seed=17)
    pk.paint_webbing(P, '#2c2b28')
    Q = pk.to_512(P)
    pk.paint_housing(Q, '#5e5d57', bezel=1.15, grime=0.5)
    Q.posterize(64)
    return Q.save(path, 'T_LeahSuit_D', ship=SHIP)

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

ARM_IN = 3.5  # degrees further in than the authored arms: the sleeves touch the coat


def idle_pose(t):
    br = 0.5 - 0.5 * math.cos(2 * math.pi * t / 4.0)
    sw = math.sin(2 * math.pi * t / 8.0)
    nod = math.sin(2 * math.pi * t / (8.0 / 3.0))
    rots = [
        ('pelvis', (0, 1, 0), -1.4 * sw),
        ('spine_01', (0, 1, 0), 0.8 * sw),
        ('spine_02', (1, 0, 0), -pk.BREATH_CHEST[0] * br),
        ('spine_03', (0, 1, 0), 0.5 * sw),
        ('spine_03', (1, 0, 0), -pk.BREATH_CHEST[1] * br),
        ('clavicle_l', (0, 1, 0), -pk.BREATH_SHOULDER * br),
        ('clavicle_r', (0, 1, 0), pk.BREATH_SHOULDER * br),
        ('clavicle_l', (0, 0, 1), -4.0),
        ('clavicle_r', (0, 0, 1), 4.0),
        # back from the A-pose rest to the arms hanging against the coat (a little
        # past the authored pose, so the sleeves rest on her sides), the elbows soft
        ('upperarm_l', (0, 1, 0), A_POSE + ARM_IN + 0.6 * sw),
        ('upperarm_r', (0, 1, 0), -A_POSE - ARM_IN + 0.6 * sw),
        ('upperarm_l', (1, 0, 0), 2.0),
        ('upperarm_r', (1, 0, 0), 2.0),
        # (the elbows are authored soft, ~14 degrees: the idle only breathes them)
        ('lowerarm_l', (1, 0, 0), -3.0 - 0.8 * br),
        ('lowerarm_r', (1, 0, 0), -3.0 - 0.8 * br),
        ('lowerarm_l', (0, 0, 1), 4.0),
        ('lowerarm_r', (0, 0, 1), -4.0),
        ('neck_01', (1, 0, 0), 5.0 + 0.4 * br),
        ('neck_01', (0, 1, 0), -0.4 * sw),
        ('head', (1, 0, 0), 2.5 + 1.2 * nod),
        ('head', (0, 0, 1), -2.0 + 1.0 * sw),
    ]
    lid = blink(t)
    return rots, {'pelvis': (0.014 * sw, 0, pk.BREATH_LIFT * br)}, {'eyelid_upper_l': (1, lid, 1), 'eyelid_upper_r': (1, lid, 1)}


LID_OPEN = 0.11  # tired lids: a sliver of the iris's top covered (ART r6 #3: at 0.16 her eyes read shut at 320 x 240)
BLINKS = (1.6, 5.3)  # seconds into the 8 s loop: 3.7 s and 4.3 s apart


def blink(t):
    """The upper lid's scale along its bone: LID_OPEN at rest, 1 (shut) at a blink's
    bottom. A blink closes in 0.1 s, holds 0.05 s and opens over 0.17 s."""
    k = 0.0
    for t0 in BLINKS:
        d = t - t0
        if 0.0 <= d < 0.10:
            k = max(k, smooth(0.0, 0.10, d))
        elif 0.10 <= d < 0.15:
            k = 1.0
        elif 0.15 <= d < 0.32:
            k = max(k, 1.0 - smooth(0.15, 0.32, d))
    return LID_OPEN + (1.0 - LID_OPEN) * k


# ---------------------------------------------------------------------------
# A_Leah_SoulPull (2.7: the eater has her down outside Okoye's shop and draws her out): on
# her back on the pavement, head toward +Y of her standing frame (her feet where she stood),
# the body arching up off the ground toward the eater looming over her: the chest the
# highest point, the head thrown back and hanging, the arms flung out and limp at the
# floor, the knees up. 0..PULL_RISE s the arch builds from flat; then it is held to
# PULL_SECONDS with a fine tremor (the take ends on the held pose: the scene holds it).
# Her eyes: the lids drop to PULL_LID while the face shows the `rolled` expression atlas
# (T_Leah_Rolled_D, faceExpressions.ts): the whites under a low lid. The jaw stays free
# (the scene opens it with talk()). Unreal: A_Leah_SoulPull, played once, last frame held.
PULL_SECONDS = 3.6
PULL_RISE = 1.0
PULL_LID = 0.42      # the upper lid's scale: a heavy lid over the rolled whites (0.11 rest, 1 shut)
PULL_FLOOR = 0.135   # her sacrum's height off the ground at the start (the coat's back under it)
PULL_TILT = 32.0     # the pelvis tipped up off flat (degrees): the chest lifts toward the eater
PULL_ARCH = (12.0, 12.0, 10.0)   # spine_01..03 bent back
PULL_NECK = (-20.0, -22.0)       # neck_01, head thrown back (hanging to the floor)


def soul_pull_pose(t):
    k = smooth(0.0, PULL_RISE, t)
    # the hold is never still: a fine tremor through the arch and the hands
    tr = smooth(PULL_RISE * 0.6, PULL_RISE, t)
    q1 = math.sin(2 * math.pi * t * 7.3) * tr
    q2 = math.sin(2 * math.pi * t * 4.1 + 1.3) * tr
    sway = math.sin(2 * math.pi * t / 1.8) * tr
    rots = [
        # in her standing frame first (front -Y), the pelvis lays the lot down last
        ('spine_01', (1, 0, 0), -PULL_ARCH[0] * k - 0.6 * q2),
        ('spine_02', (1, 0, 0), -PULL_ARCH[1] * k - 0.6 * q1),
        ('spine_03', (1, 0, 0), -PULL_ARCH[2] * k),
        ('spine_03', (0, 1, 0), 1.5 * sway),
        ('clavicle_l', (1, 0, 0), 6.0 * k),
        ('clavicle_r', (1, 0, 0), 6.0 * k),
        # the arms swung back (toward the floor once she lies) and out from the A-pose rest,
        # limp: the shoulders lift with the arch and the hands trail on the ground
        ('upperarm_l', (1, 0, 0), 20.0 + 44.0 * k + 0.8 * q1),
        ('upperarm_r', (1, 0, 0), 20.0 + 44.0 * k - 0.8 * q2),
        ('upperarm_l', (0, 1, 0), -(10.0 + 14.0 * k)),
        ('upperarm_r', (0, 1, 0), 10.0 + 14.0 * k),
        ('lowerarm_l', (1, 0, 0), -14.0 - 6.0 * k),
        ('lowerarm_r', (1, 0, 0), -10.0 - 8.0 * k),
        ('hand_l', (1, 0, 0), -8.0 * k + 2.0 * q2),
        ('hand_r', (1, 0, 0), -10.0 * k + 2.0 * q1),
        ('neck_01', (1, 0, 0), PULL_NECK[0] * k),
        ('head', (1, 0, 0), PULL_NECK[1] * k + 0.8 * q1),
        ('head', (0, 0, 1), 6.0 + 2.0 * sway),
        # the knees up, the heels on the ground (the left a little higher, splayed)
        ('thigh_l', (1, 0, 0), -(44.0 + 18.0 * k)),
        ('thigh_r', (1, 0, 0), -(34.0 + 16.0 * k)),
        ('thigh_l', (0, 1, 0), 7.0),
        ('thigh_r', (0, 1, 0), -10.0),
        ('calf_l', (1, 0, 0), 64.0 + 24.0 * (1.0 - k) + 6.0 * k),
        ('calf_r', (1, 0, 0), 46.0 + 24.0 * (1.0 - k) + 6.0 * k),
        ('foot_l', (1, 0, 0), -14.0),
        ('foot_r', (1, 0, 0), -6.0),
        # down onto her back: the whole body about the hips, then tipped up by the arch
        ('pelvis', (1, 0, 0), -90.0 + PULL_TILT * k + 0.5 * q2),
    ]
    locs = {'pelvis': (0.0, 0.0, PULL_FLOOR - BONES_PELVIS_Z + 0.10 * k)}
    lid = LID_OPEN + (PULL_LID - LID_OPEN) * smooth(0.2, PULL_RISE, t) + 0.05 * max(0.0, q1) * tr
    return rots, locs, {'eyelid_upper_l': (1, lid, 1), 'eyelid_upper_r': (1, lid, 1)}


BONES_PELVIS_Z = 0.90


def key_soul_pull(ao):
    """A_Leah_SoulPull, one-shot (its last key is the held pose at PULL_SECONDS); the jaw free."""
    fps = 30
    times = iter([f / fps for f in range(0, int(round(PULL_SECONDS * fps)) + 1)])
    return ck.key_idle(ao, 'A_Leah_SoulPull', PULL_SECONDS, fps, lambda _t: soul_pull_pose(next(times)), step=1, skip=(ck.JAW_BONE,))


# ---------------------------------------------------------------------------
# A_Leah_Lifted (2.7's ending: the eater has hauled her up off the road by her upper arms and
# holds her face a foot from its own): hanging from its grip in her standing frame (the scene
# puts her root LIFT_FEET m off the ground in front of it): the shoulders dragged up to her
# ears, the upper arms pinned out a little from her sides, the forearms and hands hanging, the
# spine bowed back away from it and the head thrown back, the legs dangling, the toes pointing at
# the ground. A 3 s loop: the legs swing and kick weakly, out of step, a tremor through the
# hands and the head. Her eyes as in the SoulPull (the lid low over the `rolled` whites); the jaw
# free (the scene opens it: her scream). Unreal: A_Leah_Lifted, looped.
LIFT_SECONDS = 3.0
LIFT_ARCH = (5.0, 7.0, 6.0)    # spine_01..03 bowed back
LIFT_NECK = (-16.0, -20.0)     # neck_01, head thrown back


def lifted_pose(t):
    w = 2 * math.pi * t / LIFT_SECONDS
    s1 = math.sin(w)
    s2 = math.sin(2 * w + 1.1)
    s3 = math.sin(3 * w + 0.4)
    q1 = math.sin(7 * w)
    q2 = math.sin(5 * w + 1.3)
    kick = max(0.0, math.sin(2 * w + 2.2)) ** 2
    rots = [
        ('spine_01', (1, 0, 0), -LIFT_ARCH[0] - 0.8 * s2),
        ('spine_02', (1, 0, 0), -LIFT_ARCH[1] - 0.8 * s1),
        ('spine_03', (1, 0, 0), -LIFT_ARCH[2]),
        ('spine_03', (0, 1, 0), 2.0 * s1),
        # held by the upper arms: the shoulders up at her ears
        ('clavicle_l', (0, 1, 0), 15.0 + 1.0 * q2),
        ('clavicle_r', (0, 1, 0), -15.0 - 1.0 * q1),
        ('upperarm_l', (0, 1, 0), -9.0),
        ('upperarm_r', (0, 1, 0), 9.0),
        ('upperarm_l', (1, 0, 0), 6.0),
        ('upperarm_r', (1, 0, 0), 4.0),
        ('lowerarm_l', (1, 0, 0), -20.0 - 3.0 * s2 - 1.2 * q1),
        ('lowerarm_r', (1, 0, 0), -14.0 - 3.0 * s1 - 1.2 * q2),
        ('hand_l', (1, 0, 0), -16.0 + 3.0 * q2),
        ('hand_r', (1, 0, 0), -12.0 + 3.0 * q1),
        ('neck_01', (1, 0, 0), LIFT_NECK[0] + 1.0 * s2),
        ('head', (1, 0, 0), LIFT_NECK[1] + 0.9 * q1),
        ('head', (0, 0, 1), 5.0 + 2.0 * s1),
        # the legs hang and swing out of step; a weak kick of the left
        ('thigh_l', (1, 0, 0), -7.0 - 6.0 * s1 - 12.0 * kick),
        ('thigh_r', (1, 0, 0), -2.0 + 6.0 * s2),
        ('thigh_l', (0, 1, 0), 3.0),
        ('thigh_r', (0, 1, 0), -4.0),
        ('calf_l', (1, 0, 0), 20.0 + 8.0 * s3 + 16.0 * kick),
        ('calf_r', (1, 0, 0), 12.0 + 7.0 * s1),
        ('foot_l', (1, 0, 0), 34.0 + 4.0 * s2),
        ('foot_r', (1, 0, 0), 40.0 - 4.0 * s1),
    ]
    lid = PULL_LID + 0.05 * max(0.0, q1)
    return rots, {}, {'eyelid_upper_l': (1, lid, 1), 'eyelid_upper_r': (1, lid, 1)}


def key_lifted(ao):
    """A_Leah_Lifted, a loop; the jaw free."""
    return ck.key_idle(ao, 'A_Leah_Lifted', LIFT_SECONDS, 30, lifted_pose, step=2, skip=(ck.JAW_BONE,))


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    b = ck.Builder()
    build_body(b)
    body = b.to_object('SK_Leah', sharp_angle=60)
    # ART r7 #5: her throat between the chin and the scarf slopes out under the jaw (45 degrees,
    # facing down): every scene's key is above her, so it shaded as a black band round her neck
    # in close-ups. Its shading normals turn out level (radial in plan) under the chin's row,
    # so it takes the light a soft throat does; the silhouette is unchanged (head skin only)
    def throat(co, n, uv):
        if not (co.z < 1.497 and co.z > 1.40 and uv[0] >= 0.5 and uv[1] >= 0.5):
            return None
        out = Vector((co.x, co.y - HCY, 0.0))
        if out.length < 1e-6:
            return None
        return out.normalized() + Vector((0, 0, 0.15)), 0.85 * smooth(1.40, 1.45, co.z) * (1 - smooth(1.488, 1.497, co.z))
    ck.bend_normals(body.data, throat)
    # her face takes light as one rounded form (peoplekit.soften_face_normals, ART r8 #5)
    pk.soften_face_normals(body, LEAH_HEAD)
    tex_path = os.path.join(ROOT, 'art/textures/T_Leah_D.png')
    img = paint(tex_path)
    body.data.materials.append(ck.make_material('M_Leah', img))
    # the eyelids hang shut in the authored pose: tuck them inside the skull for the AO
    # bake, or they would shadow the eyes they normally sit above
    lids = [v.index for v in body.data.vertices if any(body.vertex_groups[g.group].name.startswith('eyelid') for g in v.groups)] + MOUTH_INNER
    lid_co = {i: body.data.vertices[i].co.copy() for i in lids}
    for i in lids:
        body.data.vertices[i].co = SKULL_C
    ck.bake_ao_vertex_colors(body, samples=48, distance=0.25, strength=0.8, lift=0.15)
    for i in lids:
        body.data.vertices[i].co = lid_co[i]
    ck.multiply_vertex_colors(body, lambda co, n: 0.7 + 0.3 * min(1.0, max(0.0, co.z / 0.9)) ** 0.5)
    # her face's own skin keeps its light: the scarf under her chin baked the lower face down to
    # 0.4 and it read as a dark smear across the jaw in close-ups (peoplekit.FACE_AO_FLOOR, ART r8 #5)
    ck.floor_vertex_colors(body, pk.FACE_AO_FLOOR, ('head', 'jaw') + ck.FACE_BONES, uv_min=(0.5, 0.5))

    # the suit over the coat: its own mesh, material and texture
    bs = ck.Builder()
    front, back = build_suit(bs)
    suit = bs.to_object('suit', sharp_angle=55)
    suit.data.materials.append(ck.make_material('M_Leah_Suit', paint_suit(os.path.join(ROOT, 'art/textures/T_LeahSuit_D.png'))))
    ck.bake_ao_vertex_colors(suit, others=(body,), samples=32, distance=0.2, strength=0.7, lift=0.2)
    scr_f = pk.suit_screen('screen_front', front, gain=SUIT_SCREEN_GAIN)
    scr_b = pk.suit_screen('screen_back', back, gain=SUIT_SCREEN_GAIN)
    for o, nm in ((scr_f, 'M_Screen_Front'), (scr_b, 'M_Screen_Back')):
        o.data.materials.append(ck.make_material(nm, None, (0, 0, 0, 1), emission=(0.22, 0.24, 0.25, 1)))
    meshes = [body, suit, scr_f, scr_b]

    lid = head_pt(EYE_A, 1.5868, 0.004)
    bones = [(n, p, tuple(lid) if n == 'eyelid_upper_l' else h, tuple(lid - Vector((0, 0, 0.012))) if n == 'eyelid_upper_l' else t, r) for n, p, h, t, r in BONES]
    # the jaw: from the hinge to just inside the point of the chin (the game drives it: talk())
    jaw = ck.jaw_bone(JAW_HINGE, head_pt(0, 1.499) + Vector((0, 0.008, 0.004)))
    ao = ck.make_armature(ck.mirror_bones([bb for bb in bones if not bb[0].endswith('_r')] + [jaw]))
    ck.bind(meshes, ao)
    ck.rebind_rest(ao, meshes, [('upperarm_l', (0, 1, 0), -A_POSE), ('upperarm_r', (0, 1, 0), A_POSE)])
    rest_ankles = {sd: ao.data.bones['calf_' + sd].tail_local.copy() for sd in ('l', 'r')}
    idle = ck.key_idle(ao, 'A_Leah_Idle', 8.0, 30, idle_pose, step=1, post=lambda a, t: ck.plant_feet(a, rest_ankles), skip=(ck.JAW_BONE,))
    # every take is keyed before the cull, so the cull sees what each one shows
    takes = [idle, at.sit_step(ao, NAME, a_pose=A_POSE, arm_in=ARM_IN, hands='clasp', lid_open=LID_OPEN, blinks=BLINKS), key_soul_pull(ao), key_lifted(ao)]
    ao.animation_data.action = takes[0]
    # no take may put a hand through her suit's screens (fails the build)
    ck.assert_hands_clear(ao, body, [scr_f, scr_b], takes)
    # the faces no pose shows (the scalp under her hair, limb ends inside the coat; the suit
    # can come off, so it hides nothing), then the hands, feet and limbs down to the budget
    # (charkit; peoplekit.finish does the same)
    ck.cull_hidden_faces([body, suit], ao, takes, keep_groups=('eyelid_upper_l', 'eyelid_upper_r'), optional=[suit])
    # (the street Leah stays at the kit's 2,990: she stands in 1.1b and 1.3, whose scene graphs are at their cap;
    # the home Leah, seen close in the apartment, takes CAST_BUDGET: build_leah_home.py)
    ck.decimate_to_budget([body, suit], pk.TRI_BUDGET - ck.tri_count(scr_f) - ck.tri_count(scr_b))
    print(f'[{NAME}] triangles: body {ck.tri_count(body)}, suit {sum(ck.tri_count(o) for o in meshes[1:])}, '
          f'total {sum(ck.tri_count(o) for o in meshes)}')
    os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
    at.export_takes(NAME, os.path.join(ROOT, 'public/assets/models/SK_Leah.glb'), ao, meshes, takes)
    # the .blend before the previews: it never carries the preview studio, so a no-previews rebuild writes the same file
    img.filepath = '//../textures/T_Leah_D.png'
    simg = bpy.data.images.get('T_LeahSuit_D')
    if simg:
        simg.filepath = '//../textures/T_LeahSuit_D.png'
    ck.save_blend(os.path.join(ROOT, 'art/source/SK_Leah.blend'))
    # back to absolute paths for the previews (this session's file is never saved)
    img.filepath = tex_path
    if simg:
        simg.filepath = os.path.join(ROOT, 'art/textures/T_LeahSuit_D.png')
    if 'no-previews' not in FLAGS:
        bpy.context.scene.frame_set(0)
        ck.render_turnaround(1.0, 1.68, os.path.join(ROOT, 'art/previews/SK_Leah'), dist=3.3)
        ao.animation_data.action = takes[1]
        bpy.context.scene.frame_set(0)
        ck.render_turnaround(0.3, 1.1, os.path.join(ROOT, 'art/previews/SK_Leah_SitStep'), dist=2.6, views=[('front', 0), ('threequarter', 35), ('side', 90)])
        ao.animation_data.action = takes[2]
        bpy.context.scene.frame_set(int(round(PULL_SECONDS * 30)))
        ck.render_turnaround(0.25, 1.3, os.path.join(ROOT, 'art/previews/SK_Leah_SoulPull'), dist=2.6, views=[('front', 0), ('threequarter', 35), ('side', 90)])
        ao.animation_data.action = takes[3]
        bpy.context.scene.frame_set(0)
        ck.render_turnaround(1.0, 1.68, os.path.join(ROOT, 'art/previews/SK_Leah_Lifted'), dist=3.3, views=[('front', 0), ('threequarter', 35), ('side', 90)])
        ao.animation_data.action = takes[0]
        bpy.context.scene.frame_set(0)
    print(f'[{NAME}] done')


# build_leah_home.py imports this file for her head, hands, legs and rig: build only when run
if __name__ == '__main__':
    main()
