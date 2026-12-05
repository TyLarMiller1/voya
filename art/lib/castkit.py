"""
castkit: parametric people on top of charkit (the supporting cast: Okoye old and young,
Leah's parents, Leah at nine).

Leah's build (art/build_leah.py) is the house design of a face: a 16-column head loft
placed on the features, radial displacements for brow, sockets, cheekbones, nose, lips,
chin and jaw, a hair shell from a hairline, lofted ears, upper lids on their own bones,
a face painted at twice the body's texel density. castkit generalises it so every cast
member shares that design (one "face family") and differs by data:

  - the head is built in Leah's head space ("canonical": her eye at z 1.5805) with
    per-character multipliers on the features (`HeadSpec.feat`), the row widths
    (jaw, cheeks) and the nose, then mapped into the character's world by
    `HeadSpec.to_world` (uniform scale, a separate scale for the cranium above the
    eyes and the face below them: a child's face is short under a big cranium);
    the texture is painted in canonical space too, so the paint lines up whatever
    the head's size;
  - a `jaw` bone (parent `head`, hinge in front of the ears, pointing at the chin):
    the lower lip, chin and jaw are skinned to it, and the mouth line is a split
    ring pair (upper lip on `head`, lower on `jaw`) mapped onto the painted lip
    line, so opening the jaw shows a dark mouth, not stretched skin. The idles do
    not key it: the game drives it from the line timing. Same name and parent as
    the jaw W-CAST-A adds to Leah, so retargeting and the runtime treat all alike;
  - hair styles: `crop` (a tight shell, receding temples), `short` (a shell with
    combed locks and fringe cards), `long` (the shell plus a thick hanging curtain
    round the back and sides, and face-framing cards);
  - glasses on a cord, a trimmed beard (modelled volume + paint);
  - bodies from landmarks (`BodySpec`): a 16-sided torso, 8-sided sleeves with a
    soft elbow, charkit.hand (a split thumb), 10-sided legs, charkit.boot shoes;
  - TV housings and screens (`crt_box`, `screen_mesh`: the mesh names
    `screen_front` / `screen_back` get the runtime's static), straps and tape;
  - the Mannequin skeleton from the landmarks, extra takes beside the idle, and an
    FBX export that writes every take (`export_fbx_takes`).

Conventions are charkit's (art/README.md): metres, Z up, facing -Y, left is +X.
"""

import math
import os

import bpy
import numpy as np
from mathutils import Matrix, Vector

import charkit as ck
from charkit import Ring, prof, frame_for, FRONT, UP, X

smooth, sided, wsum, lerp_w = ck.smooth, ck.sided, ck.wsum, ck.lerp_w


def interp(x, xs, ys):
    if x <= xs[0]:
        return ys[0]
    for i in range(1, len(xs)):
        if x <= xs[i]:
            t = (x - xs[i - 1]) / (xs[i] - xs[i - 1])
            return ys[i - 1] + (ys[i] - ys[i - 1]) * t
    return ys[-1]


# ---------------------------------------------------------------------------
# atlas layout shared by the cast (256-px regions; the head family is painted at 2x
# into a 512 atlas like Leah's: T_<Name>_D is 512 px, the body texels doubled)
# ---------------------------------------------------------------------------

R_TORSO = (0, 0, 128, 128)
R_SLEEVE = (128, 0, 192, 96)
R_LEG = (192, 0, 256, 96)
R_RIG_A = (128, 96, 192, 128)     # a housing's sides / an apron
R_RIG_B = (192, 96, 256, 128)     # a housing's front bezel
R_HAIRSHELL = (0, 128, 64, 186)   # 2x
R_HAIRSHELL_CAP = (0, 180, 64, 186)
R_HAIR = (64, 128, 80, 160)       # curtain / locks along their length
R_SKIN = (80, 128, 96, 160)       # hands
R_FINGER = lambda k: (80 + 4 * k, 128, 83 + 4 * k, 142)  # noqa: E731
R_THUMB = (80, 144, 88, 152)
R_SHOE = (64, 160, 96, 184)
R_SHOE_CAP = (64, 160, 72, 168)
R_SHAFT = (64, 184, 96, 192)
R_SOLE = (64, 192, 96, 200)
R_MISC = (96, 128, 128, 192)      # swatches, 8x8 each (see swatch())
R_HEAD = (128, 128, 256, 256)     # 2x
R_HEAD_CAP = (128, 250, 256, 256)
R_CAP = (0, 192, 32, 224)
R_EAR = (32, 192, 64, 224)        # 2x
R_EAR_CAP = (34, 194, 40, 200)
R_LID = (32, 224, 48, 232)        # 2x
R_HAIR_LOCK = (48, 186, 64, 192)
R_STRAP = (64, 200, 96, 224)      # belts / webbing along their length
R_TAPE = (64, 224, 96, 240)
R_EXTRA = (96, 192, 128, 256)     # per-character (an apron's pocket, a label)
R_EXTRA2 = (0, 224, 32, 256)
R_EXTRA3 = (48, 232, 64, 256)
R_EXTRA4 = (32, 232, 48, 256)


def swatch(k):
    """One of the 32 8x8 solid swatches in R_MISC (k = 0..31, 4 across, 8 up)."""
    x0, y0 = R_MISC[0] + 8 * (k % 4), R_MISC[1] + 8 * (k // 4)
    return (x0 + 2, y0 + 2, x0 + 6, y0 + 6)


# ---------------------------------------------------------------------------
# the head (Leah's design, canonical space) and its mapping into a character
# ---------------------------------------------------------------------------

HCY = -0.012
COLS = [180, 150, 118, 88, 62, 42, 26, 12, 0, -12, -26, -42, -62, -88, -118, -150]
NCOL = len(COLS)
EYE_A, EYE_Z = 26.0, 1.5805
MOUTH_Z = 1.5245
# z, centre y, half-width, front depth, back depth, front squareness; the mouth row
# (1.524 on Leah) is the split pair at MOUTH_Z: upper lip on the head, lower on the jaw
ROWS = [
    (1.380, 0.004, 0.045, 0.044, 0.046, 2.0),
    (1.440, 0.000, 0.042, 0.042, 0.044, 2.0),
    (1.470, -0.004, 0.044, 0.050, 0.046, 2.0),
    (1.487, -0.010, 0.046, 0.062, 0.050, 1.5),
    (1.499, -0.012, 0.051, 0.076, 0.058, 1.5),
    (1.512, -0.012, 0.056, 0.081, 0.066, 1.65),
    (MOUTH_Z - 0.0001, -0.012, 0.0602, 0.0832, 0.0752, 1.8),
    (MOUTH_Z, -0.012, 0.0602, 0.0832, 0.0752, 1.8),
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
HEAD_V0, HEAD_V1 = 1.38, 1.69
SKULL_C = Vector((0, HCY, 1.58))

# (name, angle, z, angle sigma, z sigma, radial metres); mirrored left/right
FEATURES = [
    ('nostrils', 12, 1.546, 5, 0.006, 0.006),
    ('bridge', 12, 1.568, 5, 0.006, 0.003),
    ('sockets', 26, 1.580, 9, 0.007, -0.008),
    ('inner', 12, 1.580, 5, 0.006, -0.003),
    ('undereye', 26, 1.568, 9, 0.005, -0.002),
    ('brow', 22, 1.593, 14, 0.005, 0.004),
    ('glabella', 0, 1.592, 6, 0.005, 0.002),
    ('cheekbones', 52, 1.560, 12, 0.008, 0.008),
    ('hollows', 40, 1.530, 10, 0.007, -0.004),
    ('lip_up', 0, 1.536, 9, 0.004, 0.002),
    ('lip_lo', 0, 1.512, 9, 0.005, 0.002),
    ('mouthline', 0, 1.524, 14, 0.003, -0.0015),
    ('corners', 14, 1.524, 5, 0.004, -0.003),
    ('chin', 0, 1.499, 11, 0.007, 0.010),
    ('jawangle', 100, 1.506, 12, 0.008, 0.006),
    ('temples', 62, 1.608, 10, 0.012, -0.003),
    ('cheeks', 42, 1.545, 14, 0.010, 0.0),       # a child's round cheeks (0 on adults)
    ('beard', 0, 1.505, 70, 0.020, 0.0),        # a beard's volume over chin and jaw
    ('moustache', 0, 1.540, 16, 0.003, 0.0),
]
NOSE_Z = [1.530, 1.536, 1.546, 1.556, 1.568, 1.580, 1.592, 1.604]
NOSE_D = [0.0, 0.002, 0.012, 0.022, 0.014, 0.007, 0.002, 0.0]
HAIRLINE_A = [0, 12, 26, 42, 62, 88, 118, 150, 180]
HAIRLINE_LEAH = [1.641, 1.642, 1.637, 1.627, 1.603, 1.588, 1.548, 1.505, 1.493]


class HeadSpec:
    """
    One character's head: shape multipliers in canonical space and the mapping into
    the world. s: overall scale; cz / fz: extra vertical scale above / below the eyes;
    wx: width; eye: the world eye height; y0: world y of the canonical y = 0.
    """

    def __init__(self, s=1.0, cz=1.0, fz=1.0, wx=1.0, eye=1.5805, y0=0.0, feat=None, nose=1.0, nose_w=1.0,
                 jaw_w=1.0, cheek_w=1.0, jaw_sq=0.0, crown_z=1.0, hairline=None, lid_open=0.22, eye_w=11.5, eye_h=1.0,
                 ear=1.0, neck_w=1.0):
        self.neck_w = neck_w
        self.s, self.cz, self.fz, self.wx, self.eye, self.y0 = s, cz, fz, wx, eye, y0
        self.feat = feat or {}
        self.nose, self.nose_w, self.jaw_w, self.cheek_w, self.jaw_sq = nose, nose_w, jaw_w, cheek_w, jaw_sq
        self.crown_z = crown_z
        self.hairline_z = hairline or HAIRLINE_LEAH
        self.lid_open = lid_open
        self.eye_w, self.eye_h = eye_w, eye_h
        self.ear = ear
        self._rows = None

    # -- canonical shape -------------------------------------------------------

    def rows(self):
        if self._rows is None:
            out = []
            for z, cy, rx, rf, rb, sq in ROWS:
                jaw = 1.0 - smooth(1.50, 1.56, z)      # 1 under the mouth, 0 from the cheekbones up
                chk = math.exp(-((z - 1.545) / 0.02) ** 2)
                m = 1.0 + (self.jaw_w - 1.0) * jaw * (smooth(1.43, 1.47, z)) + (self.cheek_w - 1.0) * chk
                nk = 1.0 + (self.neck_w - 1.0) * (1.0 - smooth(1.455, 1.49, z))
                out.append((z, cy, rx * m * nk, rf * nk, rb * nk, sq + self.jaw_sq * jaw))
            self._rows = out
        return self._rows

    def row_params(self, z):
        rs = self.rows()
        zs = [r[0] for r in rs]
        return [interp(z, zs, [r[k] for r in rs]) for k in range(1, 6)]

    def disp(self, a, z):
        d = 0.0
        aa = abs(a)
        for name, a0, z0, sa, sz, amp in FEATURES:
            if name in ('cheeks', 'beard', 'moustache'):
                amp = self.feat.get(name, 0.0)  # metres, 0 unless the character has them
            else:
                amp *= self.feat.get(name, 1.0)
            if not amp:
                continue
            if name == 'nostrils':
                sa = sa * self.nose_w
            d += amp * math.exp(-((aa - a0) / sa) ** 2 - ((z - z0) / sz) ** 2)
        d += interp(z, NOSE_Z, NOSE_D) * self.nose * math.exp(-(a / (6.0 * self.nose_w)) ** 2)
        return d

    def xf(self, a, z, params=None):
        cy, rx, rf, rb, sq = params or self.row_params(z)
        t = math.radians(a)
        sn, c = math.sin(t), math.cos(t)
        e = 2.0 / sq if c > 0 else 1.0
        x = rx * math.copysign(abs(sn) ** e, sn)
        f = (rf if c > 0 else rb) * math.copysign(abs(c) ** e, c)
        d = self.disp(a, z)
        L = math.hypot(x, f) or 1.0
        return x + x / L * d, f + f / L * d

    def pt(self, a, z, out=0.0):
        """Canonical point on the head surface (plus `out` metres radially, in plan)."""
        cy = self.row_params(z)[0]
        x, f = self.xf(a, z)
        L = math.hypot(x, f) or 1.0
        return Vector((x + x / L * out, cy - (f + f / L * out), z))

    def hairline(self, a):
        return interp(abs(a), HAIRLINE_A, self.hairline_z)

    # -- world mapping ---------------------------------------------------------

    def to_world(self, p):
        p = Vector(p)
        dz = p.z - EYE_Z
        k = (self.cz if dz > 0 else self.fz) * self.s
        if dz > 0.06:  # the crown: a child's cranium is taller
            dz2 = 0.06 * self.cz * self.s + (dz - 0.06) * self.cz * self.crown_z * self.s
        else:
            dz2 = dz * k
        return Vector((p.x * self.s * self.wx, self.y0 + p.y * self.s, self.eye + dz2))


# ---------------------------------------------------------------------------

def head_weights(spec):
    """Canonical-space weight functions: neck, the jaw, the head."""
    def w_of(p):
        z = p.z
        a = math.degrees(math.atan2(p.x, -(p.y - HCY)))
        if z <= 1.441:
            return {'neck_01': 1.0}
        if z < MOUTH_Z - 0.00005:
            # the jaw: the chin and lower lip fully, fading out round the jaw's angle
            j = (1.0 - smooth(70, 112, abs(a))) * (0.6 if z < 1.475 else 1.0)
            neck = 0.35 * (1.0 - smooth(1.44, 1.49, z))
            return {'jaw': j * (1 - neck), 'head': (1 - j) * (1 - neck), 'neck_01': neck}
        return {'head': 1.0}
    return w_of


def build_head(b, spec, hair, beard=None, lids=True):
    """
    The head into Builder b, in canonical space (returns the vertex range so the caller
    maps it with spec.to_world). hair: dict(style=crop|short|long, ...).
    """
    v0 = len(b.co)
    w_of = head_weights(spec)
    hv = lambda z: 0.94 * (z - HEAD_V0) / (HEAD_V1 - HEAD_V0)  # noqa: E731
    u_list = [j / NCOL for j in range(NCOL + 1)]
    rings = []
    vl = []
    for z, cy, rx, rf, rb, sq in spec.rows():
        pts = [spec.xf(a, z, (cy, rx, rf, rb, sq)) for a in COLS]
        rings.append(Ring((0, cy, z), pts, w_of))
        vl.append(hv(MOUTH_Z) if abs(z - MOUTH_Z) < 0.0002 else hv(z))
    b.loft(rings, R_HEAD, cap_end=True, cap_point=CROWN, v_list=vl, u_list=u_list, cap_rect=R_HEAD_CAP)

    head_w = {'head': 1.0}
    build_hair(b, spec, hair, u_list)

    # ears (left; mirrored)
    m0 = b.mark()
    ear = []
    prof_ear = [(0.0, 0.009), (0.007, 0.006), (0.014, -0.004), (0.011, -0.011), (0.004, -0.007), (-0.003, 0.002)]
    es = spec.ear
    for z, k in ((1.547, 0.45), (1.562, 0.92), (1.584, 0.95), (1.597, 0.45)):
        z = 1.571 + (z - 1.571) * es
        hx = spec.xf(90, z)[0]
        tilt = (z - 1.571) * 0.25
        ear.append(Ring((hx - 0.004, HCY + 0.002 + tilt, z), [(x * (0.6 + 0.4 * k) * es, y * k * es) for x, y in prof_ear], head_w, X, FRONT))
    b.loft(ear, R_EAR, cap_start=True, cap_end=True, cap_rect=R_EAR_CAP)
    b.mirror_from(*m0)

    if lids:
        m0 = b.mark()
        lw = {'eyelid_upper_l': 1.0}
        cols_l = [EYE_A - 12, EYE_A - 6, EYE_A, EYE_A + 6, EYE_A + 12]
        cols_l = [EYE_A + (c - EYE_A) * spec.eye_w / 11.5 for c in cols_l]
        top = EYE_Z + 0.0063 * spec.eye_h
        zl = [top, top - 0.005 * spec.eye_h, top - 0.0102 * spec.eye_h]
        ids = [[b.vert(spec.pt(a, z, 0.0013), lw) for a in cols_l] for z in zl]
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
    return v0


# ---------------------------------------------------------------------------
# hair
# ---------------------------------------------------------------------------

def shell_pt(spec, a, z, off):
    p = spec.pt(a, z)
    return p + (p - SKULL_C).normalized() * off


def build_hair(b, spec, hair, u_list):
    style = hair.get('style', 'short')
    head_w = {'head': 1.0}
    top = hair.get('top', 1.681)
    S = [0.0, 0.12, 0.35, 0.68, 0.94]
    thick = hair.get('thick', 1.0)
    part = hair.get('part', None)

    def off(a, s):
        if style == 'crop':
            o = interp(s, [0.0, 0.15, 0.5, 1.0], [0.0012, 0.0032, 0.0042, 0.0040]) * thick
            if 70 < abs(a) < 130:
                o *= 0.8
            return o
        o = interp(s, [0.0, 0.12, 0.3, 0.55, 0.8, 1.0], [0.0006, 0.0035, 0.0065, 0.0075, 0.007, 0.006]) * thick
        if style == 'short' and 70 < abs(a) < 130:
            o *= 1.0 - 0.35 * (1.0 - smooth(0.2, 0.5, s))
        if style == 'long' and abs(a) > 60:
            o *= 1.0 - 0.3 * (1.0 - smooth(0.2, 0.6, s))  # the curtain takes over lower down
        if part is not None and a == part and 0.1 < s < 0.6:
            o -= 0.002
        if abs(a) >= 42 and s >= 0.12 and a in COLS:
            o += (0.0012 if (COLS.index(a) % 2) else -0.0008) * hair.get('locks', 1.0)
        return o

    hr = []
    for s in S:
        pts = []
        for a in COLS:
            h = spec.hairline(a)
            p = shell_pt(spec, a, h + (top - h) * s, off(a, s))
            pts.append((p.x, -p.y, p.z))
        hr.append(Ring((0, 0, 0), pts, head_w))
    b.loft(hr, R_HAIRSHELL, cap_end=True, cap_point=CROWN + Vector((0, 0.0, 0.0035 + 0.002 * thick)), v_list=[s * 0.88 for s in S],
           u_list=u_list, cap_rect=R_HAIRSHELL_CAP)

    for pts in hair.get('cards', []):
        path = [tuple(spec.pt(a, z, o)) for a, z, o in pts]
        nrm = [tuple((Vector(p) - SKULL_C).normalized()) for p in path]
        b.ribbon(path, nrm, hair.get('card_w', 0.0055), 0.0012, lambda p: head_w, R_HAIR_LOCK, smooth=True)

    if style == 'long':
        curtain(b, spec, hair)


def curtain(b, spec, hair):
    """
    Loose hair hanging to the shoulders: a thick crescent (outer and inner surface, so
    it never shows a hole from below) from round the back of the skull down past the
    jaw, the ears covered, the ends lifted off the shoulders a little and uneven.
    """
    span = hair.get('span', 104)   # degrees from the front where the hair falls past the cheek
    length = hair.get('length', 1.40)  # canonical z of the ends at the back
    n = 9
    angs = [span + (360 - 2 * span) * k / (n - 1) for k in range(n)]  # +span ... round the back ... -span
    angs = [((a + 180) % 360) - 180 for a in angs]
    levels = [(1.612, 0.0045), (1.575, 0.008), (1.535, 0.013), (1.49, 0.019), (1.445, 0.026), (length, 0.034)]
    rings = []
    vl = []
    for li, (z, out) in enumerate(levels):
        pts = []
        inner = []
        for k, a in enumerate(angs):
            zz = z
            if li == len(levels) - 1:
                # uneven ends, the side locks a little shorter than the back
                zz = z + 0.010 * math.sin(k * 2.1) + 0.018 * (1 - smooth(100, 150, abs(a)))
            zc = max(zz, 1.50)
            p = spec.pt(a, zc)
            r0 = (Vector((p.x, p.y - HCY, 0))).length
            dirn = Vector((p.x, p.y - HCY, 0)).normalized()
            widen = 0.0 if zz >= 1.50 else (1.50 - zz) * 0.18
            ro = r0 + out + widen + 0.002 * math.sin(k * 1.7 + li)
            ri = ro - 0.007 - 0.004 * li / len(levels)
            pts.append(Vector((dirn.x * ro, HCY + dirn.y * ro, zz)))
            inner.append(Vector((dirn.x * ri, HCY + dirn.y * ri, zz)))
        ring = pts + list(reversed(inner))
        wz = smooth(1.40, 1.52, z)
        w = {'head': 0.5 + 0.5 * wz, 'neck_01': 0.5 - 0.5 * wz}
        rings.append(Ring((0, 0, 0), [(q.x, -q.y, q.z) for q in ring], w))
        vl.append(li / (len(levels) - 1))
    m = len(rings[0].pts)
    ul = [k / m for k in range(m + 1)]
    f0 = len(b.faces)
    b.loft(rings, R_HAIR, v_list=vl, u_list=ul)
    # the first quad lies on the outer surface at the left front edge: its normal must
    # point away from the skull's axis (the loft's own winding test is ambiguous on a crescent)
    orient(b, f0, len(b.faces), f0, lambda c: Vector((c.x, c.y - HCY, 0)))


def orient(b, f0, f1, test, outward):
    """Flip faces f0..f1 of b if face `test`'s normal disagrees with outward(centre)."""
    idx = b.faces[test][0]
    p = [b.co[k] for k in idx]
    n = (p[1] - p[0]).cross(p[2] - p[0])
    c = sum(p, Vector()) / len(p)
    if n.dot(outward(c)) < 0:
        for i in range(f0, f1):
            ids, uvs, sm = b.faces[i]
            b.faces[i] = (tuple(reversed(ids)), list(reversed(uvs)), sm)


# ---------------------------------------------------------------------------
# glasses on a cord (canonical space)
# ---------------------------------------------------------------------------

def glasses(b, spec, drop=0.006, cord=True):
    """Reading glasses low on the nose: two rims, a bridge, the arms to the ears; a cord round the back of the neck."""
    hw = lambda p: {'head': 1.0}  # noqa: E731
    rims = []
    for s in (1, -1):
        c = spec.pt(s * (EYE_A - 1), EYE_Z - drop, 0.0)
        c = Vector((c.x, c.y - 0.013, c.z))
        hwid, hh = 0.0175, 0.0105
        # a flat rim facing forward: an outer and an inner ring of 8 (read from the front
        # and three-quarter, where the face is seen)
        o, i_ = [], []
        for k in range(8):
            t = 2 * math.pi * k / 8
            e = Vector((math.cos(t) * hwid, 0.0, math.sin(t) * hh * (1.0 if math.sin(t) > 0 else 0.92)))
            o.append(b.vert(c + e * 1.0, {'head': 1.0}))
            i_.append(b.vert(c + e * 0.80 + Vector((0, -0.0005, 0)), {'head': 1.0}))
        for k in range(8):
            k1 = (k + 1) % 8
            q = [o[k], o[k1], i_[k1], i_[k]]
            if s < 0:
                q.reverse()
            p0, p1, p2 = (b.co[j] for j in q[:3])
            if (p1 - p0).cross(p2 - p0).y > 0:
                q.reverse()
            b.face(q, [b.uv(swatch(0), 0, 0), b.uv(swatch(0), 1, 0), b.uv(swatch(0), 1, 1), b.uv(swatch(0), 0, 1)], False)
        rims.append(c)
    l, r = rims
    b.ribbon([tuple(Vector((l.x - 0.0175, l.y, l.z + 0.003))), tuple(Vector((0, l.y - 0.003, l.z + 0.005))), tuple(Vector((r.x + 0.0175, r.y, r.z + 0.003)))],
             [(0, 0, 1)] * 3, 0.003, 0.002, hw, swatch(0))
    ends = []
    for s, c in ((1, l), (-1, r)):
        hx = spec.xf(90 * s, 1.585)[0]
        p0 = Vector((c.x + s * 0.0175, c.y, c.z + 0.004))
        p1 = Vector((hx + s * 0.004, HCY - 0.035, 1.5835))
        p2 = Vector((hx + s * 0.003, HCY - 0.002, 1.582))
        p3 = Vector((hx - s * 0.002, HCY + 0.012, 1.570))
        b.ribbon([tuple(p0), tuple(p1), tuple(p2), tuple(p3)], [(s, 0, 0)] * 4, 0.003, 0.0018, hw, swatch(0))
        ends.append(p3)
    if cord:
        # the cord: from each arm's end down behind the ears and round the nape
        el, er = ends
        nz = 1.455
        path = [el, Vector((0.045, HCY + 0.052, 1.50)), Vector((0, HCY + 0.066, nz - 0.006)),
                Vector((-0.045, HCY + 0.052, 1.50)), er]
        nrm = [((p - Vector((0, HCY, p.z))).normalized()) for p in path]
        b.ribbon([tuple(p) for p in path], [tuple(n) for n in nrm], 0.0022, 0.0018,
                 lambda p: {'head': 1.0} if p.z > 1.50 else {'head': 0.5, 'neck_01': 0.5}, swatch(1), caps=False)


# ---------------------------------------------------------------------------
# bodies
# ---------------------------------------------------------------------------

class BodySpec:
    """
    Landmarks (metres, world): crown H, shoulder z and half-width, chest/waist/hip
    sections, crotch, knee, ankle; arm joint positions; radii. Adult defaults are
    Leah's proportions (1.68 m) scaled; the child overrides them.
    """

    def __init__(self, **kw):
        k = kw.get('k', 1.0)
        self.k = k
        self.shoulder_z = 1.37 * k
        self.sw = 0.165               # shoulder half width (garment)
        self.neck_r = 0.052
        self.neck_top = 1.44 * k
        self.chest = (1.26 * k, 0.150, 0.098, 0.090)
        self.waist = (1.08 * k, 0.130, 0.082, 0.080)
        self.hip = (0.93 * k, 0.150, 0.088, 0.098)
        self.seat = (0.84 * k, 0.150, 0.088, 0.104)
        self.crotch = 0.78 * k
        self.hip_x = 0.085
        self.knee_z = 0.47 * k
        self.ankle_z = 0.085 * k
        self.foot_x = 0.094
        self.arm_r = 0.040            # upper arm sleeve radius
        self.fore_r = 0.036
        self.wrist_r = 0.029
        self.thigh_r = 0.068
        self.knee_r = 0.052
        self.calf_r = 0.050
        self.ankle_r = 0.040
        self.elbow_z = 1.09 * k
        self.wrist_z = 0.882 * k
        self.hand_s = 1.0
        self.belly = 0.0
        self.stoop = 0.0
        self.elbow_dx = 0.040
        self.wrist_dx = 0.052
        self.__dict__.update(kw)

    # arm joints (left)
    def shoulder_joint(self):
        return Vector((self.sw - 0.002, 0.0, self.shoulder_z - 0.005))

    def elbow(self):
        return Vector((self.sw + self.elbow_dx, 0.004, self.elbow_z))

    def wrist(self):
        return Vector((self.sw + self.wrist_dx, -0.045 * self.k, self.wrist_z))


def torso_weights(B):
    sz, cz, wz, hz, crz = B.shoulder_z, B.chest[0], B.waist[0], B.hip[0], B.crotch

    def w(z):
        def f(p):
            ax = abs(p.x)
            if z >= sz - 0.02:
                s = smooth(B.sw * 0.38, B.sw * 1.0, ax)
                arm = smooth(B.sw * 0.8, B.sw * 1.1, ax) * 0.3
                base = {'spine_03': 1 - s * 0.6}
                if z > sz + 0.03:
                    base = {'spine_03': 0.75 * (1 - s * 0.6), 'neck_01': 0.25 * (1 - s * 0.6)}
                return wsum(base, sided('clavicle', s * 0.6 - arm, p), sided('upperarm', arm, p))
            if z >= cz:
                return {'spine_03': 1.0}
            if z >= (cz + wz) / 2:
                return {'spine_03': 0.5, 'spine_02': 0.5}
            if z >= wz - 0.03:
                return {'spine_02': 0.6, 'spine_01': 0.4}
            if z >= hz:
                return {'spine_01': 0.5, 'pelvis': 0.5}
            if z >= crz + 0.06:
                return wsum({'pelvis': 0.7}, sided('thigh', 0.3, p, 0.08))
            return wsum({'pelvis': 0.45}, sided('thigh', 0.55, p, 0.08))
        return f
    return w


def torso(b, B, hem=None, flare=0.0, front_open=0.0, collar=None, uv=R_TORSO, extra_rows=()):
    """
    The trunk from the crotch to the collar, 16 sides. hem: (z, step) a garment's hem
    (a lip proud of what is below). Returns the ring table (z -> v) for painting.
    """
    k = B.k
    sz, sw = B.shoulder_z, B.sw
    rows = []
    cr = B.crotch
    rows.append((cr - 0.005, B.seat[1] * 0.70, B.seat[2] * 0.65, B.seat[3] * 0.65, 2.0))
    rows.append((cr + 0.03, B.seat[1] * 0.93, B.seat[2] * 0.95, B.seat[3] * 0.97, 2.1))
    rows.append((B.seat[0],) + B.seat[1:] + (2.2,))
    rows.append((B.hip[0],) + B.hip[1:] + (2.2,))
    wz = B.waist[0]
    rows.append((wz, B.waist[1], B.waist[2] + B.belly, B.waist[3], 2.2))
    rows.append(((wz + B.chest[0]) / 2, (B.waist[1] + B.chest[1]) / 2, (B.waist[2] + B.chest[2]) / 2 + B.belly * 0.6, (B.waist[3] + B.chest[3]) / 2, 2.2))
    rows.append((B.chest[0], B.chest[1], B.chest[2] + B.belly * 0.15, B.chest[3], 2.2))
    rows.append((sz - 0.048, sw * 1.0, B.chest[2] * 0.97, B.chest[3] * 1.02, 2.1))
    rows.append((sz - 0.014, sw * 0.95, B.chest[2] * 0.93, B.chest[3] * 0.98, 2.0))
    rows.append((sz + 0.014, sw * 0.82, B.chest[2] * 0.82, B.chest[3] * 0.88, 1.9))
    rows.append((sz + 0.034, sw * 0.60, B.chest[2] * 0.66, B.chest[3] * 0.70, 1.9))
    rows.append((sz + 0.050, B.neck_r * 1.12, B.neck_r * 1.05, B.neck_r * 1.12, 2.0))
    rows += list(extra_rows)
    rows.sort(key=lambda r: r[0])
    if hem is not None:
        hz, step = hem
        rx, rf, rb = (interp(hz, [r[0] for r in rows], [r[i] for r in rows]) for i in (1, 2, 3))
        rows = [r for r in rows if abs(r[0] - hz) > 0.025]
        rows.append((hz - 0.002, rx * (1 - step), rf * (1 - step), rb * (1 - step), 2.2))
        rows.append((hz, rx * (1 + flare), rf * (1 + flare), rb * (1 + flare), 2.2))
        rows.sort(key=lambda r: r[0])
    wfn = torso_weights(B)

    def mod(z):
        def m(j, t, x, y):
            if front_open and j == 8 and z < sz - 0.02:
                y += front_open
            if B.stoop and sz - 0.06 <= z <= sz + 0.04 and y < 0:
                y -= B.stoop * 0.5
            if B.stoop and sz - 0.08 <= z <= sz + 0.05 and y > 0:
                y += B.stoop
            return x, y
        return m
    z0, z1 = rows[0][0], rows[-1][0]
    rings = [Ring((0, 0, z), prof(16, rx, rf, rb, sq, mod(z)), wfn(z)) for z, rx, rf, rb, sq in rows]
    vl = [(z - z0) / (z1 - z0) for z, *_ in rows]
    b.loft(rings, uv, cap_start=True, cap_point=(Vector((0, 0.0, z0 + 0.02)), None), cap_rect=R_CAP, v_list=vl)
    return z0, z1


def collar_band(b, B, h=0.03, out=0.006, uv=None, open_front=False):
    """A collar standing round the neck (a shirt's, a cardigan's ribbed neck)."""
    cw = lambda p: {'spine_03': 0.6, 'neck_01': 0.4}  # noqa: E731
    z0 = B.shoulder_z + 0.040
    r = B.neck_r
    pts_o = prof(12, r + out + 0.004, r + out + 0.006, r + out + 0.002, 2.0)
    pts_i = prof(12, r + 0.002, r + 0.004, r + 0.002, 2.0)

    def lift(pts, dz):
        out_ = []
        for j, (x, y) in enumerate(pts):
            d = min(abs(j - 6), 12 - abs(j - 6))
            out_.append((x, y, (dz * (0.45 + 0.55 * d / 6)) if open_front else dz))
        return out_
    b.loft([Ring((0, 0.004, z0), lift(pts_o, 0.0), cw), Ring((0, 0.004, z0), lift(pts_o, h), cw),
            Ring((0, 0.004, z0), lift(pts_i, h - 0.004), cw), Ring((0, 0.004, z0 - 0.01), lift(pts_i, 0.0), cw)],
           uv or swatch(4), v_list=[0.0, 0.7, 0.85, 1.0])


def arm(b, B, uv=R_SLEEVE, cuff=0.006, puff=1.0):
    """Left sleeve (the caller mirrors): shoulder cap, a soft elbow, the cuff."""
    sj, el, wr = B.shoulder_joint(), B.elbow(), B.wrist()
    sz = B.shoulder_z
    pts = [
        (Vector((B.sw * 0.78, 0.0, sz - 0.015)), B.arm_r * 0.9, {'clavicle_l': 0.5, 'upperarm_l': 0.5}),
        (Vector((sj.x + 0.002, -0.002, sz - 0.030)), B.arm_r * 1.2 * puff, {'upperarm_l': 0.85, 'clavicle_l': 0.15}),
        (sj.lerp(el, 0.3) + Vector((0.006, 0, 0)), B.arm_r * 1.15 * puff, {'upperarm_l': 1.0}),
        (sj.lerp(el, 0.72) + Vector((0.004, 0, 0)), B.arm_r * 1.05, {'upperarm_l': 1.0}),
        (el, B.arm_r * 1.0, {'upperarm_l': 0.5, 'lowerarm_l': 0.5}),
        (el.lerp(wr, 0.45), B.fore_r * 1.05, {'lowerarm_l': 1.0}),
        (wr + Vector((0, 0, 0.008)), B.fore_r * 1.0 + cuff, {'lowerarm_l': 0.8, 'hand_l': 0.2}),
        (wr + Vector((0, 0, 0.016)), B.wrist_r, {'lowerarm_l': 0.8, 'hand_l': 0.2}),
    ]
    rs = []
    for i, (c, r, w) in enumerate(pts):
        j0, j1 = max(i - 1, 0), min(i + 1, len(pts) - 2)
        d = pts[j1][0] - pts[j0][0] if i < len(pts) - 1 else pts[-2][0] - pts[-3][0]
        a, bb = frame_for(d, FRONT)
        rs.append(Ring(c, prof(8, r, r * 1.06, r * 1.08, 2.2), w, a, bb))
    b.loft(rs, uv, v_range=(1.0, 0.04))


def hand(b, B, turn=40, curl=1.0, spread=1.0):
    s = B.hand_s
    wr = B.wrist() + Vector((0, 0, 0.004))
    ck.hand(b, tuple(wr), (0.02, -0.10, -1.0), turn,
            palm=[(0.000, 0.0095 * s, 0.019 * s), (0.030 * s, 0.0110 * s, 0.033 * s), (0.064 * s, 0.0105 * s, 0.036 * s), (0.084 * s, 0.0090 * s, 0.033 * s)],
            fingers=[(-0.023 * s * spread, 0.056 * s, 0.0082 * s, 0.55 * curl), (-0.008 * s * spread, 0.062 * s, 0.0086 * s, 0.6 * curl),
                     (0.007 * s * spread, 0.058 * s, 0.0083 * s, 0.66 * curl), (0.021 * s * spread, 0.046 * s, 0.0072 * s, 0.72 * curl)],
            thumb=[(0.020 * s, 0.026 * s, 0.006 * s, 0.0105 * s), (0.040 * s, 0.037 * s, 0.013 * s, 0.0088 * s), (0.060 * s, 0.040 * s, 0.018 * s, 0.0072 * s), (0.075 * s, 0.038 * s, 0.020 * s, 0.0055 * s)],
            w={'hand_l': 1.0}, uv_palm=R_SKIN, uv_finger=R_FINGER, uv_thumb=R_THUMB)


def leg(b, B, uv=R_LEG, hem_bunch=1.0, flare=1.0, top=None, hem=None):
    """Left trouser leg (the caller mirrors) from inside the trunk down onto the shoe."""
    x, k = B.hip_x, B.k
    kz, az = B.knee_z, B.ankle_z
    top = top or B.crotch + 0.12
    fx = B.foot_x
    hz = az + 0.065 * k if hem is None else hem
    p = [
        ((x - 0.002, 0.000, top), B.thigh_r, B.thigh_r, B.thigh_r * 1.08, {'thigh_l': 1.0}),
        ((x + 0.002, -0.006, kz), B.knee_r, B.knee_r * 1.05, B.knee_r, {'thigh_l': 0.5, 'calf_l': 0.5}),
        ((x + 0.004, -0.001, kz - 0.065 * k), B.knee_r * 1.0, B.knee_r * 0.95, B.calf_r * 1.2, {'calf_l': 1.0}),
        ((x + 0.005, 0.004, kz - 0.135 * k), B.calf_r, B.calf_r * 0.92, B.calf_r * 1.28, {'calf_l': 1.0}),
        ((fx - 0.001, 0.008, (kz + az) / 2 - 0.02), B.calf_r * 0.9 * flare, B.calf_r * 0.88 * flare, B.calf_r * 1.02 * flare, {'calf_l': 1.0}),
        ((fx, 0.010, az + 0.11 * k), B.ankle_r * 1.02 * flare, B.ankle_r * 1.03 * flare, B.ankle_r * 1.06 * flare, {'calf_l': 1.0}),
        ((fx, 0.011, hz), B.ankle_r * 1.16 * hem_bunch * flare, B.ankle_r * 1.28 * hem_bunch * flare, B.ankle_r * 1.24 * hem_bunch * flare, {'calf_l': 0.6, 'foot_l': 0.4}),
        ((fx, 0.011, hz + 0.007), B.ankle_r * 0.98, B.ankle_r * 1.04, B.ankle_r * 1.02, {'calf_l': 0.6, 'foot_l': 0.4}),
    ]
    b.loft([Ring(c, prof(10, ra, rf, rb, 2.0), w) for c, ra, rf, rb, w in p], uv, v_range=(1.0, 0.0))


def shoe(b, B, scale=1.0, shaft_top=0.10, heel=0.024, sole=0.014, width=1.0, light=False):
    s = scale
    ax, ay = B.foot_x, 0.012
    up = [(-0.066 * s, 0.029 * s * width, 0.072 * s), (-0.050 * s, 0.036 * s * width, 0.086 * s), (0.000, 0.040 * s * width, 0.080 * s),
                   (0.050 * s, 0.043 * s * width, 0.060 * s), (0.094 * s, 0.042 * s * width, 0.046 * s), (0.132 * s, 0.035 * s * width, 0.036 * s),
                   (0.156 * s, 0.022 * s * width, 0.026 * s)]
    if light:
        up = [up[0], up[2], up[3], up[5], up[6]]
    ck.boot(b, (ax, ay), 8,
            upper=up,
            shaft=[(0.035 * s, 0.040 * s, 0.048 * s, 0.046 * s), (0.068 * s, 0.036 * s, 0.040 * s, 0.040 * s), (shaft_top * s, 0.039 * s, 0.042 * s, 0.043 * s)],
            uv_upper=R_SHOE, uv_shaft=R_SHAFT, uv_sole=R_SOLE, uv_cap=R_SHOE_CAP,
            w_foot={'foot_l': 1.0}, w_ball={'ball_l': 1.0},
            w_shaft=lambda z: {'foot_l': 0.7, 'calf_l': 0.3} if z < 0.09 * s else {'calf_l': 0.6, 'foot_l': 0.4},
            sole=sole * s, heel=heel * s, ball_from=0.06 * s)


# ---------------------------------------------------------------------------
# TV housings, screens, straps
# ---------------------------------------------------------------------------

def tv_frame(zc, y_back, tilt_deg=0.0, x0=0.0):
    """Axes of a TV worn on the chest: origin on the chest at (x0, y_back, zc), d = out of the screen (-Y, tilted)."""
    R = Matrix.Rotation(math.radians(tilt_deg), 3, 'X')
    d = R @ Vector((0, -1, 0))
    up = R @ Vector((0, 0, 1))
    a = up.cross(d).normalized()
    return Vector((x0, y_back, zc)), d, a, up


def crt_box(b, origin, d, a, up, spec, w, uv_side, uv_bezel, uv_back, bezel_inset=0.02):
    """
    A tube TV seen from the front: spec = [(depth from the back, width, height, chamfer)]
    from the tube's narrow back to the bezel's front face, then the screen recess.
    Returns the front plane's centre (the screen goes there) and the recess size.
    """
    rings = []
    vl = []
    for i, row in enumerate(spec):
        df, ww, hh, c = row[:4]
        dx = row[4] if len(row) > 4 else 0.0
        v = row[5] if len(row) > 5 else i / (len(spec) - 1)
        cen = origin + d * df + a * dx
        rings.append(Ring(cen, ck.rect(ww, hh, c), w, a, up))
        vl.append(v)
    b.loft(rings, uv_side, cap_start=True, smooth=False, v_list=vl, cap_rect=uv_back)
    last = spec[-1]
    return origin + d * last[0] + a * (last[4] if len(last) > 4 else 0.0)


def screen_mesh(name, centre, d, a, up, W, H, bulge, bone='spine_03', nx=6, ny=4):
    """The glass: an nx x ny grid domed outward, UV 0..1 (the runtime maps the static onto it)."""
    bb = ck.Builder()
    ids = []
    w = {bone: 1.0}
    for iy in range(ny + 1):
        row = []
        for ix in range(nx + 1):
            u, v = ix / nx, iy / ny
            x, y = (u - 0.5) * W, (v - 0.5) * H
            bul = bulge * (1 - (2 * u - 1) ** 2 * 0.7) * (1 - (2 * v - 1) ** 2 * 0.7)
            p = centre + a * x + up * y + d * bul
            row.append((bb.vert(p, w), (u, v)))
        ids.append(row)
    for iy in range(ny):
        for ix in range(nx):
            q = [ids[iy][ix], ids[iy][ix + 1], ids[iy + 1][ix + 1], ids[iy + 1][ix]]
            bb.face([k for k, _ in q], [uv for _, uv in q], True)
    ob = bb.to_object(name)
    me = ob.data
    if me.polygons[0].normal.dot(d) < 0:
        for p in me.polygons:
            p.flip()
    return ob


def strap_round(b, z, rx, rf, rb, width, thick, uv, w, sides=16, front_extra=None, dz=None):
    """A belt round the trunk (or round the trunk and a TV in front: front_extra(j, x, y) -> (x, y))."""
    o = prof(sides, rx + thick, rf + thick, rb + thick, 2.2)
    i = prof(sides, rx, rf, rb, 2.2)
    if front_extra:
        o = [front_extra(j, x, y, thick) for j, (x, y) in enumerate(o)]
        i = [front_extra(j, x, y, 0.0) for j, (x, y) in enumerate(i)]

    def lift(pts, h):
        return [(x, y, h + (dz(j) if dz else 0.0)) for j, (x, y) in enumerate(pts)]
    hz = width / 2
    rs = [Ring((0, 0, z), lift(o, -hz), w), Ring((0, 0, z), lift(o, hz), w), Ring((0, 0, z), lift(i, hz), w), Ring((0, 0, z), lift(i, -hz), w), Ring((0, 0, z), lift(o, -hz), w)]
    b.loft(rs, uv, v_list=[0.1, 0.9, 1.0, 1.0, 0.0], smooth=False)


# ---------------------------------------------------------------------------
# skeleton
# ---------------------------------------------------------------------------

def skeleton(B, spec):
    """The Mannequin bone set from the landmarks, plus eyelid_upper_l/r and jaw (both under head)."""
    k = B.k
    sz = B.shoulder_z
    sj, el, wr = B.shoulder_joint(), B.elbow(), B.wrist()
    pel = B.hip[0] - 0.03 * k
    neck0 = sz + 0.03
    head0 = spec.to_world(Vector((0, -0.01, 1.50)))
    head1 = spec.to_world(Vector((0, -0.01, 1.68)))
    lid = spec.to_world(spec.pt(EYE_A, EYE_Z + 0.0063 * spec.eye_h, 0.004))
    hinge = spec.to_world(Vector((0, HCY + 0.012, 1.548)))
    chin = spec.to_world(Vector((0, -0.075, 1.500)))
    hand_dir = Vector((0.01, -0.06, -1.0)).normalized()
    bones = [
        ('root', None, (0, 0, 0), (0, -0.15, 0), 0),
        ('pelvis', 'root', (0, 0, pel), (0, 0, pel + 0.09 * k), 0),
        ('spine_01', 'pelvis', (0, 0, pel + 0.09 * k), (0, 0, B.waist[0] + 0.02 * k), 0),
        ('spine_02', 'spine_01', (0, 0, B.waist[0] + 0.02 * k), (0, 0, B.chest[0] - 0.03 * k), 0),
        ('spine_03', 'spine_02', (0, 0, B.chest[0] - 0.03 * k), (0, 0, sz + 0.01), 0),
        ('neck_01', 'spine_03', (0, 0, neck0), tuple(head0), 0),
        ('head', 'neck_01', tuple(head0), tuple(head1), 0),
        ('jaw', 'head', tuple(hinge), tuple(chin), 0),
        ('clavicle_l', 'spine_03', (0.02, -0.01, sz), (sj.x - 0.025, 0.0, sz + 0.012), 0),
        ('upperarm_l', 'clavicle_l', tuple(sj), tuple(el), 0),
        ('lowerarm_l', 'upperarm_l', tuple(el), tuple(wr), 0),
        ('hand_l', 'lowerarm_l', tuple(wr), tuple(wr + hand_dir * 0.16 * B.hand_s), 0),
        ('eyelid_upper_l', 'head', tuple(lid), tuple(lid - Vector((0, 0, 0.012 * spec.s))), 0),
        ('thigh_l', 'pelvis', (B.hip_x, 0, B.crotch + 0.09 * k), (B.hip_x + 0.003, -0.004, B.knee_z), 0),
        ('calf_l', 'thigh_l', (B.hip_x + 0.003, -0.004, B.knee_z), (B.foot_x, 0.012, B.ankle_z), 0),
        ('foot_l', 'calf_l', (B.foot_x, 0.012, B.ankle_z), (B.foot_x + 0.004, -0.09 * k, 0.022), 0),
        ('ball_l', 'foot_l', (B.foot_x + 0.004, -0.09 * k, 0.022), (B.foot_x + 0.006, -0.15 * k, 0.022), 0),
    ]
    return ck.mirror_bones(bones)


# ---------------------------------------------------------------------------
# animation helpers
# ---------------------------------------------------------------------------

def blink_fn(blinks, lid_open, period):
    def f(t):
        k = 0.0
        for t0 in blinks:
            d = (t - t0) % period
            if 0.0 <= d < 0.10:
                k = max(k, smooth(0.0, 0.10, d))
            elif 0.10 <= d < 0.15:
                k = 1.0
            elif 0.15 <= d < 0.32:
                k = max(k, 1.0 - smooth(0.15, 0.32, d))
        return lid_open + (1.0 - lid_open) * k
    return f


def arms_down(a_pose, arm_in, sw=0.0):
    """Rotations that bring A-pose arms back down to the authored hang (as Leah's idle)."""
    return [
        ('upperarm_l', (0, 1, 0), a_pose + arm_in + sw),
        ('upperarm_r', (0, 1, 0), -a_pose - arm_in + sw),
    ]


def key_take(ao, name, seconds, fps, pose_fn, step=1, post=None, skip=('jaw',)):
    """charkit.key_idle for any take (the jaw left free by default: the game drives it)."""
    act = ck.key_idle(ao, name, seconds, fps, pose_fn, step=step, post=post, skip=skip)
    return act


def export_fbx_takes(path, objs, ao, takes):
    """
    charkit.export_fbx_unreal with several takes: each action goes on its own NLA track
    (a strip named exactly after the action), so the FBX holds one take per action,
    each named `A_<Name>_<Take>`; the armature's active action is restored after.
    """
    ad = ao.animation_data
    active = ad.action
    ad.action = None
    tracks = []
    for act in takes:
        tr = ad.nla_tracks.new()
        tr.name = act.name
        st = tr.strips.new(act.name, int(act.frame_range[0]), act)
        st.name = act.name
        tracks.append(tr)
    try:
        ck.export_fbx_unreal(path, objs)
    finally:
        for tr in tracks:
            ad.nla_tracks.remove(tr)
        ad.action = active
    return fbx_take_names(path)


def fbx_take_names(path):
    """The AnimStack (take) names in a written FBX."""
    from io_scene_fbx import parse_fbx
    root, _ = parse_fbx.parse(path)
    objs = next(e for e in root.elems if e.id == b'Objects')
    return [e.props[1].split(b'\x00')[0].decode() for e in objs.elems if e.id == b'AnimationStack']


def assert_takes(path, want):
    got = fbx_take_names(path)
    missing = [w for w in want if w not in got]
    extra = [g for g in got if g not in want]
    if missing or extra:
        raise RuntimeError(f'[castkit] {os.path.basename(path)} takes {got}: want exactly {want}')
    print(f'[castkit] {os.path.basename(path)}: takes {got}')


# ---------------------------------------------------------------------------
# painting helpers (numpy, rows bottom-up)
# ---------------------------------------------------------------------------

def hexa(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], np.float32)


def knit(P, r, col, rib=3, amp=0.12, cell=5):
    P.fill(r, col)
    reg = P.region(r)
    w = reg.shape[1]
    for x in range(w):
        if x % rib == 0:
            P.vline(r, x, 0.86)
        elif x % rib == 1:
            P.vline(r, x, 1.1)
    P.noise(r, cell, amp)
    P.speckle(r, 0.25, 0.16)


def cloth(P, r, col, amp=0.1, streaks=0.15, cell=7):
    P.fill(r, col)
    P.noise(r, cell, amp)
    P.noise(r, 3, amp * 0.7)
    P.speckle(r, 0.18, 0.14)
    if streaks:
        P.vstreaks(r, streaks, width=2, density=0.5)


def denim(P, r, col):
    P.fill(r, col)
    for y in range(r[3] - r[1]):
        if y % 2:
            P.hline(r, y, 0.93)
    P.noise(r, 6, 0.12)
    P.speckle(r, 0.3, 0.12)


def plaid(P, r, base, a, b_, period=8, amp=0.5):
    """Flannel: two crossing stripe sets, a thin dark line, noise."""
    P.fill(r, base)
    reg = P.region(r)
    h, w = reg.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    ca, cb = hexa(a), hexa(b_)
    mx = ((xx % period) < period // 3)
    my = ((yy % period) < period // 3)
    reg[mx] = reg[mx] * (1 - amp) + ca * amp
    reg[my] = reg[my] * (1 - amp) + ca * amp
    both = mx & my
    reg[both] = reg[both] * 0.5 + cb * 0.5
    thin = ((xx % period) == period - 1) | ((yy % period) == period - 1)
    reg[thin] *= 0.8
    P.noise(r, 5, 0.08)


def leather(P, r, col, holes=False):
    P.fill(r, col)
    P.noise(r, 4, 0.16)
    P.speckle(r, 0.25, 0.18)
    reg = P.region(r)
    h = reg.shape[0]
    P.hline(r, 0, 0.6)
    P.hline(r, h - 1, 0.6)
    if holes:
        for x in range(4, reg.shape[1], 6):
            P.rect_mul(r, x, h // 2 - 1, x + 1, h // 2 + 1, 0.3)


def duct_tape(P, r):
    P.fill(r, '#7e7f7b')
    reg = P.region(r)
    w = reg.shape[1]
    for x in range(w):
        if x % 2:
            P.vline(r, x, 0.93)
    P.noise(r, 3, 0.12)
    P.speckle(r, 0.3, 0.2)
    P.vline(r, 0, 0.6)
    P.vline(r, w - 1, 0.6)


def paint_head_hi(Q, spec, look):
    """
    The face, in canonical (angle, z) per texel at 2x density into R_HEAD of the 512
    atlas: shading that follows the sculpt, the eyes, lids, brows, lips, nose and the
    mouth line the jaw opens on; then look-specific marks (age, beard, blush, stubble).
    look: dict(skin, lip_up, lip_lo, iris, white, brow, brow_w, hair, age, beard, beard_col,
               stubble, blush, tired, under_eye)
    """
    def R2(r):
        return tuple(2 * v for v in r)

    def gauss(x, x0, sx, y, y0, sy):
        return np.exp(-((x - x0) / sx) ** 2 - ((y - y0) / sy) ** 2)

    def mix(reg, mask, col, k=1.0):
        m = (np.clip(mask, 0, 1) * k)[..., None]
        reg[:] = reg * (1 - m) + hexa(col) * m

    col_idx = np.arange(NCOL + 1, dtype=np.float32)
    col_ang = np.array(COLS + [-180], np.float32)
    reg = Q.region(R2(R_HEAD))
    H, W = reg.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    u = (xx + 0.5) / W
    v = (yy + 0.5) / H
    A = np.interp(u * NCOL, col_idx, col_ang)
    Z = HEAD_V0 + v / 0.94 * (HEAD_V1 - HEAD_V0)
    aa = np.abs(A)
    skin = look['skin']
    reg[:] = hexa(skin)
    nz = Q.value_noise(W, H, 10)
    nz2 = Q.value_noise(W, H, 3)
    reg *= (1 + 0.05 * (nz - 0.5) + 0.04 * (nz2 - 0.5))[..., None]
    sh = look.get('shade', 1.0)
    form = np.ones((H, W), np.float32)
    side = np.clip((aa - 16) / 64, 0, 1)
    form *= 1 - 0.40 * sh * side * side * (3 - 2 * side)
    form *= 1 - 0.25 * sh * ((Z < 1.497) & (aa < 95)) * np.clip((1.497 - Z) / 0.012, 0, 1)
    form *= np.where(Z < 1.47, 0.93, 1.0)
    form *= 1 - 0.26 * sh * gauss(aa, 26, 12, Z, 1.582, 0.0065)
    form *= 1 - 0.12 * sh * gauss(aa, 60, 12, Z, 1.605, 0.012)
    form *= 1 - 0.16 * sh * look.get('hollow', 1.0) * gauss(aa, 40, 10, Z, 1.530, 0.007)
    for k in range(4):
        form *= 1 - 0.10 * look.get('fold', 1.0) * gauss(aa, 14.5 + 1.2 * k, 1.6, Z, 1.546 - 0.0055 * k, 0.0022)
    form *= 1 - 0.18 * sh * ((aa > 25) & (aa < 100)) * gauss(Z, 1.493, 0.006, Z, 1.493, 1.0)
    form *= 1 + 0.07 * gauss(aa, 48, 10, Z, 1.561, 0.005)
    form *= 1 + 0.07 * ((aa < 4) & (Z > 1.553) & (Z < 1.588))
    form *= 1 - 0.07 * (gauss(A, 11, 3.5, Z, 1.562, 0.008) + gauss(A, -11, 3.5, Z, 1.562, 0.008))
    form *= 1 - 0.16 * gauss(aa, 0, 7 * look.get('nose_w', 1.0), Z, 1.5452, 0.0016)
    form *= 1 - 0.14 * gauss(aa, 0, 9, Z, 1.5152, 0.0016)
    form *= 1 - 0.05 * gauss(aa, 0, 3, Z, 1.5395, 0.0020)
    form *= 1 + 0.05 * gauss(aa, 0, 7, Z, 1.502, 0.004)
    reg *= form[..., None]
    if look.get('under_eye'):
        mix(reg, gauss(aa, 24, 9, Z, 1.5735, 0.0024), look['under_eye'], look.get('tired', 0.25))
    if look.get('nose_tint'):
        mix(reg, gauss(aa, 0, 6, Z, 1.556, 0.004), look['nose_tint'], 0.2)
    if look.get('blush'):
        mix(reg, gauss(aa, 44, 11, Z, 1.545, 0.009), look['blush'], look.get('blush_k', 0.22))
    nw = look.get('nose_w', 1.0)
    mix(reg, gauss(aa, 6.0 * nw, 1.8 * nw, Z, 1.5462, 0.0010), look.get('nostril', '#4a2e26'), 0.75)
    # age: forehead lines, crow's feet, the folds deeper, a crease under the lower lip
    age = look.get('age', 0.0)
    if age:
        for zf in (1.612, 1.620, 1.628):
            line = (aa < 46) & (np.abs(Z - zf - 0.0012 * np.sin(A * 0.12)) < 0.0006)
            reg[line] *= 1 - 0.22 * age
        for k in range(3):
            cf = (np.abs(aa - (40 + 3 * k)) < 0.9) & (np.abs(Z - (1.578 + 0.0025 * (k - 1))) < 0.0028)
            reg[cf] *= 1 - 0.2 * age
        for k in range(5):
            reg *= (1 - 0.12 * age * gauss(aa, 15.5 + 1.6 * k, 1.4, Z, 1.548 - 0.006 * k, 0.0018))[..., None]
        reg *= (1 - 0.12 * age * gauss(aa, 22, 9, Z, 1.5705, 0.0018))[..., None]  # bags
    # beard / stubble (before the lips: the lips stay clear)
    bmask = None
    if look.get('beard') or look.get('stubble'):
        jaw_side = (aa > 70) & (aa < 100) & (Z > 1.50) & (Z < 1.585)            # sideburns into the beard
        chin_jaw = (aa < 100) & (Z < 1.522) & (Z > 1.484 + 0.008 * np.clip(1 - aa / 30, 0, 1))
        moust = (aa < 19) & (Z > 1.5322) & (Z < 1.5435)
        cheek = (aa < 72) & (aa > 18) & (Z < 1.538 - 0.0004 * (aa - 18)) & (Z > 1.50)
        bmask = (jaw_side | chin_jaw | moust | cheek).astype(np.float32)
        lips = (aa < 13.5) & (Z > 1.516) & (Z < 1.5325)
        bmask[lips] = 0.0
        grain = Q.value_noise(W, H, 1.3)
        if look.get('beard'):
            mix(reg, bmask * (0.55 + 0.45 * grain), look['beard_col'], look['beard'])
        if look.get('stubble'):
            mix(reg, bmask * (grain > 0.45), look.get('stubble_col', '#2a2420'), look['stubble'])
    # lips
    zl = MOUTH_Z - 0.0008 * np.clip((aa - 9) / 5, 0, 1)
    lw = look.get('lip_w', 1.0)
    up = (aa < 13 * lw) & (Z > zl) & (Z < 1.5312 + look.get('lip_up_h', 0.0) - 0.0018 * (aa / (13 * lw)) ** 2)
    lo = (aa < 12 * lw) & (Z < zl) & (Z > 1.5178 - look.get('lip_lo_h', 0.0) + 0.0016 * (aa / (12 * lw)) ** 2)
    mix(reg, up, look['lip_up'], look.get('lip_k', 0.68))
    mix(reg, lo, look['lip_lo'], look.get('lip_k', 0.68))
    mix(reg, lo & (Z > zl - 0.0025) & (aa < 6), look.get('lip_hi', '#a0726a'), 0.25)
    # the mouth line: dark, a texel or two; the jaw's split rings sample it when the mouth opens
    mix(reg, (aa < 14.5 * lw) & (np.abs(Z - zl) < 0.0008), look.get('mouth', '#2a1714'), 0.92)
    # eyes
    ew, eh = spec.eye_w, spec.eye_h
    for s in (1, -1):
        da = (A - s * EYE_A) / ew
        inner = np.clip(-da * s, 0, 1)
        dd = np.clip(1 - da * da, 0, 1)
        zt = EYE_Z + (0.0040 * dd ** 0.6 + 0.0004 * inner) * eh
        zb = EYE_Z - 0.0028 * dd ** 0.75 * eh
        inside = (np.abs(da) < 1) & (Z < zt) & (Z > zb)
        mix(reg, inside, look.get('white', '#b4a698'))
        mix(reg, inside & (np.abs(da) > 0.7), '#8c7c72', 0.6)
        irw = look.get('iris_r', 4.6)
        ir = ((A - s * (EYE_A - 0.6)) / irw) ** 2 + ((Z - (EYE_Z + 0.0001)) / (0.0038 * eh * irw / 4.6)) ** 2
        mix(reg, inside & (ir < 1), look.get('iris', '#3d2b20'))
        mix(reg, inside & (ir < 1) & (ir > 0.6), '#241812', 0.7)
        mix(reg, inside & (ir < 0.22), '#100b09')
        mix(reg, inside & (Z > zt - 0.0012), '#1e140f', 0.55)
        cl = gauss(A, s * (EYE_A - 1.6), 0.9, Z, EYE_Z + 0.0013, 0.0005)
        mix(reg, inside & (cl > 0.5), '#d6cec4', 0.8)
        lash = (np.abs(da) < 1.12) & (Z >= zt) & (Z < zt + 0.0012 + 0.0004 * np.clip(-inner + 0.3, 0, 1))
        mix(reg, lash, look.get('lash', '#21140e'), 0.95)
        lid = (np.abs(da) < 1.05) & (Z >= zt) & (Z < EYE_Z + 0.0073 * eh)
        reg[lid] *= 0.86
        crease = (np.abs(da) < 1.0) & (np.abs(Z - (EYE_Z + (0.0074 + 0.0007 * dd) * eh)) < 0.0006)
        reg[crease] *= look.get('crease', 0.72)
        rim = (np.abs(da) < 0.95) & (Z <= zb) & (Z > zb - 0.0010)
        mix(reg, rim, look.get('rim', '#8e5a54'), look.get('rim_k', 0.35))
        # brows
        t = np.clip((A * s - 7) / 33, 0, 1)
        lift = look.get('brow_lift', 1.0)
        zc = 1.5925 + look.get('brow_z', 0.0) + 0.0017 * lift * np.exp(-(t / 0.2) ** 2) + 0.0010 * np.sin(np.pi * np.clip(t * 1.15, 0, 1))
        hw = (0.0019 * (1 - t) + 0.0009) * look.get('brow_w', 1.0)
        brow = ((A * s) > 7) & ((A * s) < 40) & (np.abs(Z - zc) < hw)
        mix(reg, brow * (0.8 + 0.2 * nz2), look['brow'], look.get('brow_k', 0.9))
    # hair under the shell's edge, and the scalp above the hairline
    hl = np.interp(aa, HAIRLINE_A, spec.hairline_z)
    hairc = look['hair']
    soft = look.get('hairline_soft', 0.003)
    mix(reg, np.clip((Z - (hl - soft)) / soft, 0, 1) * 0.7 + (Z > hl) * 0.3, hairc)
    mix(reg, v > 0.94, hairc)


def paint_hair_shell(Q, spec, hair_col, skin, part=None, style='short', grey=0.0, sheen=0.32):
    def R2(r):
        return tuple(2 * v for v in r)

    col_idx = np.arange(NCOL + 1, dtype=np.float32)
    col_ang = np.array(COLS + [-180], np.float32)
    reg = Q.region(R2(R_HAIRSHELL))
    H, W = reg.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    u = (xx + 0.5) / W
    S = (yy + 0.5) / H / 0.88
    A = np.interp(u * NCOL, col_idx, col_ang)
    aa = np.abs(A)
    reg[:] = hexa(hair_col)
    sn = Q.value_noise(W, H, 2)
    if style == 'crop':
        # tight curls: a fine salt-and-pepper grain, no strands
        g = Q.value_noise(W, H, 1.1)
        reg *= (0.72 + 0.5 * g)[..., None]
        if grey:
            m = (Q.rng.random((H, W)) < grey).astype(np.float32) * (0.5 + 0.5 * g)
            reg[:] = reg * (1 - m[..., None]) + hexa('#948e86') * m[..., None]
        # the edge: scalp through thin hair at the hairline
        e = np.clip(1 - S / 0.12, 0, 1)
        reg[:] = reg * (1 - 0.5 * e[..., None]) + hexa(skin) * 0.5 * e[..., None]
        return
    streak = 0.5 + 0.5 * np.sin(xx * 1.7 + sn * 7 + yy * 0.08)
    reg *= (0.74 + 0.42 * streak + 0.1 * (Q.value_noise(W, H, 6) - 0.5))[..., None]
    reg *= (1 + sheen * np.exp(-((S - 0.5) / 0.16) ** 2) * (1 - np.clip((aa - 100) / 60, 0, 1)))[..., None]
    reg *= (1 - 0.18 * ((aa > 130) & (S < 0.35)))[..., None]
    if grey:
        m = (Q.rng.random((H, W)) < grey).astype(np.float32)
        reg[:] = reg * (1 - 0.6 * m[..., None]) + hexa('#a8a29a') * 0.6 * m[..., None]
    if part is not None:
        pm = (np.abs(A - part) < 1.2) & (S > 0.03) & (S < 0.5)
        reg[pm] = reg[pm] * 0.65 + hexa(skin) * 0.35 * 0.7
    e = np.clip(1 - S / 0.07, 0, 1) * (0.35 + 0.3 * streak)
    reg[:] = reg * (1 - 0.55 * e[..., None]) + hexa(skin) * 0.55 * e[..., None]


def paint_ears_lids(Q, skin_ear, lid, lash):
    def R2(r):
        return tuple(2 * v for v in r)
    r = R2(R_EAR)
    Q.fill(r, skin_ear)
    Q.noise(r, 5, 0.05)
    er = Q.region(r)
    Hh, Ww = er.shape[:2]
    er[int(Hh * 0.2):int(Hh * 0.85), int(Ww * 0.17):int(Ww * 0.33)] *= np.array([0.62, 0.55, 0.55], np.float32)
    er[:, int(Ww * 0.33):int(Ww * 0.5)] *= 1.07
    er[:, int(Ww * 0.66):] *= 0.75
    r = R2(R_LID)
    Q.fill(r, lid)
    lr = Q.region(r)
    lr[: max(2, lr.shape[0] // 4)] = hexa(lash)
    lr[lr.shape[0] // 4: lr.shape[0] // 2] *= 0.85


def to_512(P):
    Q = ck.Painter(512, seed=P.rng.integers(1, 1000))
    Q.img = np.repeat(np.repeat(P.img, 2, axis=0), 2, axis=1).copy()
    return Q


# ---------------------------------------------------------------------------
# build plumbing
# ---------------------------------------------------------------------------

def finish_mesh(b, name, head_range, spec, lid_hide=True):
    """Map the head's canonical vertices to the world, make the object."""
    v0, v1 = head_range
    for i in range(v0, v1):
        b.co[i] = spec.to_world(b.co[i])
    return b.to_object(name, sharp_angle=60)


def bake_body(body, extra=()):
    """AO into "Col" with the eyelids tucked inside the skull (they hang shut in the authored pose)."""
    me = body.data
    lids = [v.index for v in me.vertices if any(body.vertex_groups[g.group].name.startswith('eyelid') for g in v.groups)]
    head_c = None
    hb = [v.co for v in me.vertices if any(body.vertex_groups[g.group].name == 'head' for g in v.groups)]
    if hb:
        head_c = sum(hb, Vector()) / len(hb)
    lid_co = {i: me.vertices[i].co.copy() for i in lids}
    for i in lids:
        me.vertices[i].co = head_c
    ck.bake_ao_vertex_colors(body, samples=40, distance=0.25, strength=0.8, lift=0.15)
    for i in lids:
        me.vertices[i].co = lid_co[i]


def screen_material(ob, name):
    ob.data.materials.append(ck.make_material(name, None, (0, 0, 0, 1), emission=(0.75, 0.8, 0.82, 1)))
    ca = ob.data.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    for dd in ca.data:
        dd.color = (1, 1, 1, 1)


def render_previews(out_prefix, height, views=(('front', 0), ('threequarter', 35), ('side', 90), ('back', 180)), res=512, head=None, frame=0):
    """
    Review renders: orthographic, framed to the figure (it fills ~92 % of the frame
    height), a key, a fill and a cold rim; plus a head close-up when `head` = (z, size).
    """
    sc = bpy.context.scene
    sc.frame_set(frame)
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 16
    sc.cycles.use_denoising = False
    sc.render.resolution_x = sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'PNG'
    sc.world = sc.world or bpy.data.worlds.new('World')
    sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes.get('Background')
    bg.inputs[0].default_value = (0.06, 0.065, 0.07, 1)
    bg.inputs[1].default_value = 1.0
    cd = bpy.data.cameras.new('PrevCam')
    cd.type = 'ORTHO'
    cam = bpy.data.objects.new('PrevCam', cd)
    sc.collection.objects.link(cam)
    sc.camera = cam
    lights = []
    for nm, e, col in (('Key', 160, (1.0, 0.95, 0.88)), ('Fill', 50, (0.8, 0.85, 0.9)), ('Rim', 90, (0.7, 0.9, 0.85))):
        ld = bpy.data.lights.new(nm, 'AREA')
        ld.energy = e
        ld.size = 2.0
        ld.color = col
        lo = bpy.data.objects.new(nm, ld)
        sc.collection.objects.link(lo)
        lights.append(lo)
    out = []
    shots = [(n, d, height / 2, height * 1.08) for n, d in views]
    if head:
        shots += [('head', 20, head[0], head[1]), ('head_front', 0, head[0], head[1])]
    for name, deg, tz, size in shots:
        a = math.radians(deg)
        d = Vector((math.sin(a), -math.cos(a), 0))
        target = Vector((0, 0, tz))
        cd.ortho_scale = size
        cam.location = target + d * 6.0
        cam.rotation_euler = (math.radians(90), 0, math.atan2(d.x, -d.y))
        side = d.cross(UP)
        k, f, r = lights
        k.location = target + d * 3 + side * 2.0 + UP * 1.4
        f.location = target + d * 3 - side * 2.5 + UP * 0.2
        r.location = target - d * 2.5 + UP * 1.6 - side * 0.6
        for lo in lights:
            lo.rotation_euler = (target - lo.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = f'{out_prefix}_{name}.png'
        bpy.ops.render.render(write_still=True)
        out.append(sc.render.filepath)
    for o in [cam] + lights:
        bpy.data.objects.remove(o, do_unlink=True)
    return out


def standing_idle(t, a_pose, arm_in, breath=4.0, loop=8.0, sway=1.0, breath_amp=1.0, neck_fwd=5.0, head_fwd=2.5,
                  head_turn=-2.0, nod=1.0, elbow=3.0, hunch=0.0):
    """
    The cast's standing idle (Leah's, parameterised): a breath every `breath` seconds
    through chest and shoulders, the weight drifting foot to foot over `loop`, the head
    settling. Returns (rotations, translations); add the lids and any take-specific
    rotations after. hunch (degrees) rounds the shoulders forward (fear, age).
    """
    br = 0.5 - 0.5 * math.cos(2 * math.pi * t / breath)
    sw = math.sin(2 * math.pi * t / loop)
    nd = math.sin(2 * math.pi * t / (loop / 3.0))
    ba = breath_amp
    rots = [
        ('pelvis', (0, 1, 0), -1.4 * sw * sway),
        ('spine_01', (0, 1, 0), 0.8 * sw * sway),
        ('spine_02', (1, 0, 0), -0.7 * br * ba),
        ('spine_03', (0, 1, 0), 0.5 * sw * sway),
        ('spine_03', (1, 0, 0), -0.6 * br * ba + hunch * 0.5),
        ('clavicle_l', (0, 1, 0), -1.2 * br * ba),
        ('clavicle_r', (0, 1, 0), 1.2 * br * ba),
        ('clavicle_l', (0, 0, 1), -4.0 - hunch),
        ('clavicle_r', (0, 0, 1), 4.0 + hunch),
        ('upperarm_l', (0, 1, 0), a_pose + arm_in + 0.6 * sw * sway),
        ('upperarm_r', (0, 1, 0), -a_pose - arm_in + 0.6 * sw * sway),
        ('upperarm_l', (1, 0, 0), 2.0),
        ('upperarm_r', (1, 0, 0), 2.0),
        ('lowerarm_l', (1, 0, 0), -elbow - 0.8 * br * ba),
        ('lowerarm_r', (1, 0, 0), -elbow - 0.8 * br * ba),
        ('lowerarm_l', (0, 0, 1), 4.0),
        ('lowerarm_r', (0, 0, 1), -4.0),
        ('neck_01', (1, 0, 0), neck_fwd + 0.4 * br * ba),
        ('neck_01', (0, 1, 0), -0.4 * sw * sway),
        ('head', (1, 0, 0), head_fwd + 1.2 * nd * nod),
        ('head', (0, 0, 1), head_turn + 1.0 * sw * sway),
    ]
    return rots, {'pelvis': (0.014 * sw * sway, 0, 0.003 * br * ba)}


def lids(fn, t):
    k = fn(t)
    return {'eyelid_upper_l': (1, k, 1), 'eyelid_upper_r': (1, k, 1)}


def build_mesh(name, body_fn, paint_fn, spec, screens=(), root='.'):
    """
    Geometry (body_fn(b) -> the head's vertex range, mapped to the world here), the
    texture and material, the screens (mk() -> object named screen_front / screen_back),
    AO in vertex colour.
    """
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = 'METRIC'
    sc.unit_settings.scale_length = 1.0
    b = ck.Builder()
    hr = body_fn(b)
    body = finish_mesh(b, f'SK_{name}', hr if isinstance(hr, tuple) else (hr, len(b.co)), spec)
    tex_path = os.path.join(root, f'art/textures/T_{name}_D.png')
    img = paint_fn(tex_path)
    body.data.materials.append(ck.make_material(f'M_{name}', img))
    scr_objs = [mk() for mk in screens]
    for o in scr_objs:
        screen_material(o, 'M_Screen_Front' if o.name == 'screen_front' else 'M_Screen_Back')
    bake_body(body)
    ck.multiply_vertex_colors(body, lambda co, n: 0.7 + 0.3 * min(1.0, max(0.0, co.z / 0.9)) ** 0.5)
    return body, scr_objs, img


def hr_end(b, hr):
    return hr[1] if isinstance(hr, tuple) else len(b.co)


def rig_and_export(name, body, scr_objs, img, B, spec, takes_fn, glb_rel, preview_h, head_view, flags=(), root='.', a_pose=30.0):
    """
    Skeleton from the landmarks, the A-pose rebind, the takes (takes_fn(ao, rest_ankles)
    -> [actions], the idle first), GLB + FBX with every take (read back), previews, .blend.
    """
    meshes = [body] + scr_objs
    ao = ck.make_armature(skeleton(B, spec))
    ck.bind(meshes, ao)
    ck.rebind_rest(ao, meshes, [('upperarm_l', (0, 1, 0), -a_pose), ('upperarm_r', (0, 1, 0), a_pose)])
    rest_ankles = {sd: ao.data.bones['calf_' + sd].tail_local.copy() for sd in ('l', 'r')}
    takes = takes_fn(ao, rest_ankles)
    ao.animation_data.action = takes[0]
    tris = sum(ck.tri_count(o) for o in meshes)
    print(f'[{name}] triangles: body {ck.tri_count(body)}, screens {sum(ck.tri_count(o) for o in scr_objs)}, total {tris}')
    objs = [ao] + meshes
    os.makedirs(os.path.join(root, 'art/source'), exist_ok=True)
    ck.export_glb(os.path.join(root, glb_rel), objs)
    fbx = os.path.join(root, f'art/export/unreal/SK_{name}.fbx')
    export_fbx_takes(fbx, objs, ao, takes)
    assert_takes(fbx, [t.name for t in takes])
    if 'no-previews' not in flags:
        bpy.context.scene.frame_set(0)
        render_previews(os.path.join(root, f'art/previews/SK_{name}'), preview_h, head=head_view)
        for t in takes[1:]:
            ao.animation_data.action = t
            bpy.context.scene.frame_set(0)
            short = t.name.split('_')[-1]
            render_previews(os.path.join(root, f'art/previews/SK_{name}_{short}'), preview_h, views=(('front', 0), ('threequarter', 35), ('side', 90)))
        ao.animation_data.action = takes[0]
        bpy.context.scene.frame_set(0)
    img.filepath = f'//../textures/T_{name}_D.png'
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(root, f'art/source/SK_{name}.blend'), relative_remap=True)
    print(f'[{name}] done: {tris} triangles, takes {[t.name for t in takes]}')
    return ao, tris


_TALLY = [0]


def tally(b, label):
    """With CAST_TALLY=1 in the environment, print the triangles added since the last call (budget work)."""
    n = sum(len(f[0]) - 2 for f in b.faces)
    if os.environ.get('CAST_TALLY'):
        print(f'[tally] {label}: {n - _TALLY[0]}')
    _TALLY[0] = n
