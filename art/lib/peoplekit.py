"""
peoplekit: the civilian cast on top of charkit (Peter, Dana, Milo, June; see art/README.md).

Leah's head (art/build_leah.py) is the reference the cast is sculpted from: the same
16 columns (dense across the face) and 17 rings placed on the features, the same
radial feature displacements (brow, sockets, cheekbones, nose, lips, chin, jaw angle).
A `Head` re-proportions it per character instead of copying it:
  - vertical: Leah's landmarks (chin, lips, nose base, eyes, brow, crown) are remapped
    to the character's (a child's face sits low on a big cranium), the neck lengthened
    or shortened (`neck_len`);
  - widths: per-height multiplier curves over Leah's normalised height t (0 chin, 1
    crown) for half-width, front and back depth, plus added squareness (a man's jaw);
  - features: each displacement's amplitude scaled by name (a child has no brow ridge,
    a softer nose; Peter a heavier brow and jaw); the nose profile scaled.
Face paint works the same way: the 2x head region is painted with Leah's recipe in
Leah's coordinates (each texel's height mapped back through the inverse remap), with
a per-character palette (skin, lips, irises, brows, stubble, freckles, flush).

Everything else is helpers the character scripts share: the skeleton from a handful
of joints (UE Mannequin names + eyelids + the jaw), torso skin weights, arm/leg lofts,
scaled hands and boots, the citizen's distortion suit (CRT housings, screen meshes
`screen_front`/`screen_back`, webbing), the idle (breath, weight shift, blinks; the
jaw left free) and the export (GLB + FBX with the read-back assert, 512 px previews).

Units/axes as charkit: metres, Z up, facing -Y, the character's left is +X.
"""

import math
import os

import bpy
import numpy as np
from mathutils import Matrix, Vector

import charkit as ck
from charkit import Ring, prof, rect, frame_for, FRONT, UP, X

smooth, sided, wsum, lerp_w = ck.smooth, ck.sided, ck.wsum, ck.lerp_w

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# ---------------------------------------------------------------------------
# atlas layout shared by the cast (256-px units; the texture is 512 px: regions
# marked 2x are painted at twice the density, the rest is painted at 256 and doubled)
# ---------------------------------------------------------------------------

R_TOP = (0, 0, 128, 128)          # the main garment round the torso
R_SLEEVE = (128, 0, 192, 96)
R_COLLAR = (128, 96, 192, 128)
R_A = (192, 0, 256, 64)           # a second garment (hoodie band, apron, skirt)
R_STRAP = (192, 64, 256, 96)      # suit webbing
R_METAL = (192, 96, 224, 112)
R_LANYARD = (192, 112, 224, 128)
R_BADGE = (224, 96, 256, 128)     # 2x
R_HAIRSHELL = (0, 128, 64, 186)   # 2x (its crown cap is the top strip)
R_HAIRCAP = (0, 180, 64, 186)
R_HAIR_LOCK = (48, 186, 64, 192)
R_B = (0, 186, 48, 192)           # a thin strip (a cuff, a band)
R_HAIR = (64, 128, 80, 160)       # tails, bun
R_SKIN = (80, 128, 96, 160)       # hands
R_PANTS = (96, 128, 128, 192)
R_BOOT = (64, 160, 96, 184)
R_SHAFT = (64, 184, 96, 192)
R_SOLE = (64, 192, 96, 200)
R_CAP = (0, 192, 32, 224)         # plain dark: caps, insides
R_EAR = (32, 192, 64, 224)        # 2x
R_LID = (32, 224, 48, 232)        # 2x
R_MOUTH = (48, 232, 56, 240)
R_STICKERS = (0, 224, 32, 256)    # 2x: four 16-px stickers (star, dinosaur, sun, heart)
R_SMALL = (56, 232, 64, 256)      # bobbles, buttons
R_HEAD = (128, 128, 256, 256)     # 2x
R_HOUSING = (64, 200, 128, 256)   # 2x
HI_REGIONS = (R_HEAD, R_HAIRSHELL, R_EAR, R_LID, R_STICKERS, R_HOUSING, R_BADGE)

STICKER = {  # u0, v0, u1, v1 inside R_STICKERS
    'star': (0.0, 0.5, 0.5, 1.0), 'dino': (0.5, 0.5, 1.0, 1.0),
    'sun': (0.0, 0.0, 0.5, 0.5), 'heart': (0.5, 0.0, 1.0, 0.5),
}


def sub(r, u0, v0, u1, v1):
    """A sub-rectangle of a region (fractions)."""
    x0, y0, x1, y1 = r
    return (x0 + (x1 - x0) * u0, y0 + (y1 - y0) * v0, x0 + (x1 - x0) * u1, y0 + (y1 - y0) * v1)


def _interp(x, xs, ys):
    if x <= xs[0]:
        return ys[0]
    for i in range(1, len(xs)):
        if x <= xs[i]:
            t = (x - xs[i - 1]) / (xs[i] - xs[i - 1])
            return ys[i - 1] + (ys[i] - ys[i - 1]) * t
    return ys[-1]


# ---------------------------------------------------------------------------
# the reference head (Leah's, art/build_leah.py)
# ---------------------------------------------------------------------------

COLS = [180, 150, 118, 88, 62, 42, 26, 12, 0, -12, -26, -42, -62, -88, -118, -150]
NCOL = len(COLS)
L_CY = -0.012
L_ROWS = [
    (1.380, 0.004, 0.045, 0.044, 0.046, 2.0),
    (1.440, 0.000, 0.042, 0.042, 0.044, 2.0),
    (1.470, -0.004, 0.044, 0.050, 0.046, 2.0),
    (1.487, -0.010, 0.046, 0.062, 0.050, 1.5),
    (1.499, -0.012, 0.051, 0.076, 0.058, 1.5),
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
L_CHIN, L_CROWN = 1.499, 1.6825
L_H = L_CROWN - L_CHIN
L_LIPS, L_NOSE, L_EYE, L_BROW = 1.524, 1.546, 1.5805, 1.593
L_MARKS = [0.0] + [(z - L_CHIN) / L_H for z in (L_LIPS, L_NOSE, L_EYE, L_BROW)] + [1.0]
# features: name, angle, z, angle sigma, z sigma, radial metres (mirrored left/right)
L_FEATURES = [
    ('nostrils', 12, 1.546, 5, 0.006, 0.006),
    ('bridge', 12, 1.568, 5, 0.006, 0.003),
    ('sockets', 26, 1.580, 9, 0.007, -0.008),
    ('inner', 12, 1.580, 5, 0.006, -0.003),
    ('undereye', 26, 1.568, 9, 0.005, -0.002),
    ('brow', 22, 1.593, 14, 0.005, 0.004),
    ('glabella', 0, 1.592, 6, 0.005, 0.002),
    ('cheekbones', 52, 1.560, 12, 0.008, 0.008),
    ('hollows', 40, 1.530, 10, 0.007, -0.004),
    ('upperlip', 0, 1.536, 9, 0.004, 0.002),
    ('lowerlip', 0, 1.512, 9, 0.005, 0.002),
    ('mouthline', 0, 1.524, 14, 0.003, -0.0015),
    ('corners', 14, 1.524, 5, 0.004, -0.003),
    ('chin', 0, 1.499, 11, 0.007, 0.010),
    ('jawangle', 100, 1.506, 12, 0.008, 0.006),
    ('temples', 62, 1.608, 10, 0.012, -0.003),
]
L_NOSE_Z = [1.530, 1.536, 1.546, 1.556, 1.568, 1.580, 1.592, 1.604]
L_NOSE_D = [0.0, 0.002, 0.012, 0.022, 0.014, 0.007, 0.002, 0.0]
L_HAIRLINE_A = [0, 12, 26, 42, 62, 88, 118, 150, 180]
L_HAIRLINE_Z = [1.641, 1.642, 1.637, 1.627, 1.603, 1.588, 1.548, 1.505, 1.493]


class Head:
    """
    A head re-proportioned from Leah's. chin/crown: world z of the chin's point and the
    skull's top; cy: the skull's centre line (y). marks: normalised heights (0 chin, 1
    crown) of [chin, lips, nose base, eyes, brow, crown] (Leah's by default). Curves
    are [(t, value)] over Leah's normalised height t (negative down the neck):
    rx/rf/rb multiply half-width/front/back depth, sq adds squareness. sx scales all
    widths. feat: {feature name: amplitude multiplier}; nose scales the nose profile,
    eye the painted eye and lids, ear the ears.
    """

    def __init__(self, chin, crown, cy=-0.012, marks=None, neck_len=1.0, sx=1.0, rx=None, rf=None, rb=None, sq=None,
                 feat=None, nose=1.0, nose_w=1.0, eye=1.0, ear=1.0, eye_a=26.0, lid_open=0.16):
        self.chin, self.crown, self.cy = chin, crown, cy
        self.H = crown - chin
        self.vs = self.H / L_H
        self.marks = list(marks or L_MARKS)
        self.neck_len = neck_len
        self.sx = sx
        self.c_rx, self.c_rf, self.c_rb, self.c_sq = rx, rf, rb, sq
        self.feat = feat or {}
        self.nose, self.nose_w, self.eye, self.ear = nose, nose_w, eye, ear
        self.eye_a = eye_a
        self.lid_open = lid_open
        self.rows = [self._row(r) for r in L_ROWS]
        self.features = [(n, a, self.Z(z), sa, sz * self.vs, amp * self.feat.get(n, 1.0) * sx) for n, a, z, sa, sz, amp in L_FEATURES]
        self.nose_z = [self.Z(z) for z in L_NOSE_Z]
        self.nose_d = [d * nose for d in L_NOSE_D]
        self.skull_c = Vector((0, cy, self.Z(1.58)))
        self.crown_pt = Vector((0, cy + 0.016 * self.vs, crown))
        self.eye_z = self.Z(L_EYE)
        self.lips_z = self.Z(L_LIPS)
        self.v0 = self.rows[0][0]
        self.v1 = crown + 0.0075 * self.vs

    # -- the remap ------------------------------------------------------------
    def Z(self, zl):
        """Leah's height zl -> this head's height."""
        if zl < L_CHIN:
            return self.chin + (zl - L_CHIN) * self.neck_len
        t = (zl - L_CHIN) / L_H
        if t > 1.0:
            return self.crown + (t - 1.0) * self.H
        return self.chin + _interp(t, L_MARKS, self.marks) * self.H

    def Zinv_np(self, z):
        """This head's heights (numpy) -> Leah's (for painting in Leah's coordinates)."""
        t = (z - self.chin) / self.H
        tl = np.interp(t, self.marks, L_MARKS)
        tl = np.where(t > 1.0, t, tl)
        zl = L_CHIN + tl * L_H
        return np.where(z < self.chin, L_CHIN + (z - self.chin) / self.neck_len, zl)

    @staticmethod
    def _curve(c, t, default):
        if not c:
            return default
        return _interp(t, [p[0] for p in c], [p[1] for p in c])

    def _row(self, r):
        z, cy, rx, rf, rb, sq = r
        t = (z - L_CHIN) / L_H
        return (self.Z(z), self.cy + (cy - L_CY) * self.vs,
                rx * self.sx * self._curve(self.c_rx, t, 1.0),
                rf * self.sx * self._curve(self.c_rf, t, 1.0),
                rb * self.sx * self._curve(self.c_rb, t, 1.0),
                sq + self._curve(self.c_sq, t, 0.0))

    def row_params(self, z):
        zs = [r[0] for r in self.rows]
        return [_interp(z, zs, [r[k] for r in self.rows]) for k in range(1, 6)]

    def disp(self, a, z):
        d = 0.0
        aa = abs(a)
        for _, a0, z0, sa, sz, amp in self.features:
            d += amp * math.exp(-((aa - a0) / sa) ** 2 - ((z - z0) / sz) ** 2)
        d += _interp(z, self.nose_z, self.nose_d) * math.exp(-(a / (6.0 * self.nose_w)) ** 2)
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
        cy = self.row_params(z)[0]
        x, f = self.xf(a, z)
        L = math.hypot(x, f) or 1.0
        return Vector((x + x / L * out, cy - (f + f / L * out), z))

    def shell_pt(self, a, z, off):
        p = self.pt(a, z)
        return p + (p - self.skull_c).normalized() * off

    def leah_hairline(self, a):
        return self.Z(_interp(abs(a), L_HAIRLINE_A, L_HAIRLINE_Z))

    def hv(self, z):
        return 0.94 * (z - self.v0) / (self.v1 - self.v0)

    # -- bones --------------------------------------------------------------
    def lid_rows(self):
        return [self.eye_z + (zl - L_EYE) * self.vs * self.eye for zl in (1.5868, 1.5818, 1.5766)]

    def lid_bone(self):
        top = self.lid_rows()[0]
        p = self.pt(self.eye_a, top, 0.004)
        return ('eyelid_upper_l', 'head', tuple(p), tuple(p - Vector((0, 0, 0.012 * self.vs * self.eye))), 0)

    def jaw(self):
        hinge = (0.0, self.cy + 0.008 * self.vs, self.Z(1.556))
        chin = self.pt(0, self.chin) + Vector((0, 0.008, 0.004)) * self.vs
        return ck.jaw_bone(hinge, chin)


def build_head(b, H, neck_bone='neck_01', head_uv=R_HEAD, cap_uv=(128, 250, 256, 256), ears=True, ear_uv=R_EAR, ear_cap=(34, 194, 40, 200)):
    """The head loft (split at the lips for the jaw, with the mouth slot), ears and eyelids."""
    zN, zJ = H.Z(1.44), H.Z(1.48)
    neck_w = lambda p: {neck_bone: 1.0}
    jaw_w = lambda p: {neck_bone: 0.4, 'head': 0.6}
    head_w = lambda p: {'head': 1.0}
    u_list = [j / NCOL for j in range(NCOL + 1)]
    z_l, z_c, z_t = H.lips_z, H.chin, H.Z(1.462)

    def with_jaw(base, z):
        def f(p):
            a = math.degrees(math.atan2(p.x, -(p.y - H.cy)))
            k = ck.jaw_weight(a, z, z_l, z_c, z_t)
            return lerp_w(base(p), {ck.JAW_BONE: 1.0}, k)
        return f

    rings = []
    for z, cy, rx, rf, rb, sq in H.rows:
        w = neck_w if z <= zN + 1e-6 else (jaw_w if z < zJ else head_w)
        pts = [H.xf(a, z, (cy, rx, rf, rb, sq)) for a in COLS]
        rings.append(Ring((0, cy, z), pts, with_jaw(w, z)))
    k = next(i for i, r in enumerate(H.rows) if abs(r[0] - z_l) < 1e-6)
    upper = Ring(rings[k].center, rings[k].pts, head_w)
    vl = [H.hv(r[0]) for r in H.rows]
    low = b.loft(rings[:k + 1], head_uv, v_list=vl[:k + 1], u_list=u_list)
    up = b.loft([upper] + rings[k + 1:], head_uv, cap_end=True, cap_point=H.crown_pt, v_list=vl[k:], u_list=u_list, cap_rect=cap_uv)
    mcols = [COLS.index(a) for a in (26, 12, 0, -12, -26)]
    H.mouth_inner = list(ck.mouth_slot(b, up[0], low[-1], mcols, Vector((0, H.cy + 0.01 * H.vs, z_l)), R_MOUTH, depth=0.011 * H.vs).values())

    if ears:
        m0 = b.mark()
        e = H.ear * H.vs
        prof_ear = [(0.0, 0.009), (0.007, 0.006), (0.014, -0.004), (0.011, -0.011), (0.004, -0.007), (-0.003, 0.002)]
        ear = []
        for zl, kk in ((1.547, 0.45), (1.556, 0.8), (1.571, 1.0), (1.586, 0.9), (1.597, 0.45)):
            zc = H.Z(1.571) + (zl - 1.571) * e
            hx = H.xf(90, zc)[0]
            tilt = (zc - H.Z(1.571)) * 0.25
            ear.append(Ring((hx - 0.004, H.cy + 0.002 + tilt, zc), [(x * e * (0.6 + 0.4 * kk), y * e * kk) for x, y in prof_ear], head_w, X, FRONT))
        b.loft(ear, ear_uv, cap_start=True, cap_end=True, cap_rect=ear_cap)
        b.mirror_from(*m0)

    # upper eyelids on their bones (authored shut; the idle scales them open and blinks)
    m0 = b.mark()
    lw = {'eyelid_upper_l': 1.0}
    cols_l = [H.eye_a + (c - 26) * H.eye for c in (14, 20, 26, 32, 38)]
    zl = H.lid_rows()
    ids = [[b.vert(H.pt(a, z, 0.0013), lw) for a in cols_l] for z in zl]
    for i in range(2):
        for j in range(4):
            q = [ids[i][j], ids[i + 1][j], ids[i + 1][j + 1], ids[i][j + 1]]
            uv = [b.uv(R_LID, j / 4, 1 - i / 2), b.uv(R_LID, j / 4, 1 - (i + 1) / 2), b.uv(R_LID, (j + 1) / 4, 1 - (i + 1) / 2), b.uv(R_LID, (j + 1) / 4, 1 - i / 2)]
            p0, p1, p2 = (b.co[kk] for kk in q[:3])
            if (p1 - p0).cross(p2 - p0).dot(p0 - H.skull_c) < 0:
                q.reverse()
                uv.reverse()
            b.face(q, uv, True)
    b.mirror_from(*m0)


def hair_shell(b, H, hairline, top, off, s_list=(0.0, 0.12, 0.3, 0.55, 0.8, 0.96), uv=R_HAIRSHELL, cap_uv=R_HAIRCAP, crown_lift=0.0055, w=None):
    """
    A hair shell from `hairline(a)` (world z per column angle) up to `top`, offset
    `off(a, s)` metres off the skull (s = 0 at the hairline, 1 at the top), capped at
    the crown. UV: u round the head (the same columns as the face), v up.
    """
    w = w or (lambda p: {'head': 1.0})
    u_list = [j / NCOL for j in range(NCOL + 1)]
    hr = []
    for s in s_list:
        pts = []
        for a in COLS:
            h = hairline(a)
            p = H.shell_pt(a, h + (top - h) * s, off(a, s))
            pts.append((p.x, -p.y, p.z))
        hr.append(Ring((0, 0, 0), pts, w))
    return b.loft(hr, uv, cap_end=True, cap_point=H.crown_pt + Vector((0, 0, crown_lift)), v_list=[s * 0.88 for s in s_list], u_list=u_list, cap_rect=cap_uv)


R_HAIR_CARD = (24, 140, 40, 170)  # inside the shell region round the front: strands match the shell


def strand(b, H, pts, width, thick=0.0012, uv=R_HAIR_CARD, w=None, flat=True):
    """
    A strand card over the head: pts [(angle, z, out)]. flat: a single-sided strip facing
    out from the skull (2 triangles a segment, UVs on the shell's own texels so it matches);
    else a thin ribbon box.
    """
    path = [H.pt(a, z, o) for a, z, o in pts]
    wf = w or (lambda p: {'head': 1.0})
    if not flat:
        nrm = [tuple((p - H.skull_c).normalized()) for p in path]
        b.ribbon([tuple(p) for p in path], nrm, width, thick, wf, uv, smooth=True)
        return
    n = len(path)
    L, R = [], []
    for i, p in enumerate(path):
        t = (path[min(i + 1, n - 1)] - path[max(i - 1, 0)]).normalized()
        out = (p - H.skull_c).normalized()
        side = t.cross(out).normalized()
        hw = width / 2 * (1.0 - 0.45 * (i / (n - 1)) ** 2)  # tapering to the tip
        L.append(b.vert(p - side * hw, wf(p)))
        R.append(b.vert(p + side * hw, wf(p)))
    for i in range(n - 1):
        q = [L[i], R[i], R[i + 1], L[i + 1]]
        v0, v1 = 1 - i / (n - 1), 1 - (i + 1) / (n - 1)
        uvs = [b.uv(uv, 0, v0), b.uv(uv, 1, v0), b.uv(uv, 1, v1), b.uv(uv, 0, v1)]
        p0, p1, p2 = (b.co[k] for k in q[:3])
        if (p1 - p0).cross(p2 - p0).dot(p0 - H.skull_c) < 0:
            q.reverse()
            uvs.reverse()
        b.face(q, uvs, True)


def lock(b, P, radii, uv=R_HAIR, w=None, sides=5, rot=0.0, flat=0.62, hint=(0, 1, 0), tip=0.012, v_range=(1.0, 0.0)):
    """A tapered lock of hair (a ponytail, a bunch) lofted along points P."""
    P = [Vector(p) for p in P]
    rs = []
    for i, c in enumerate(P):
        d = P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]
        a, bb = frame_for(d, hint)
        r = radii[i]
        rs.append(Ring(c, prof(sides, r, r * flat, r * flat, 2.0, rot=rot), w(c) if w else {'head': 1.0}, a, bb))
    tp = P[-1] + (P[-1] - P[-2]).normalized() * tip
    return b.loft(rs, uv, cap_end=True, cap_point=tp, v_range=v_range)


# ---------------------------------------------------------------------------
# face paint (the 2x head region), Leah's recipe with a palette
# ---------------------------------------------------------------------------

def hexa(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], np.float32)


def gauss(x, x0, sx, y, y0, sy):
    return np.exp(-((x - x0) / sx) ** 2 - ((y - y0) / sy) ** 2)


def mix(reg, mask, col, k=1.0):
    m = (np.clip(mask, 0, 1) * k)[..., None]
    reg[:] = reg * (1 - m) + hexa(col) * m


FACE_DEFAULT = dict(
    skin='#9c7a66', side_dark=0.46, under_eye=('#6e5258', 0.30), nose=('#a86452', 0.25), cheek=('#9c6456', 0.12),
    lip_up='#8e564e', lip_lo='#9a6259', lip_line='#3a221e', lip_k=0.68, iris='#3d2b20', iris_ring='#241812',
    white='#b4a698', brow='#33221a', brow_w=1.0, brow_lift=1.0, brow_z=0.0, rim=('#8e5a54', 0.55), lash='#21140e',
    stubble=None, freckles=0.0, smile_lines=0.0, forehead_lines=0.0, hair='#312a27', eye_w=1.0, eye_h=1.0,
    hollows=0.18, sockets=0.28, mouth_down=1.0,
)


def paint_face(Q, H, pal, hairline=None, seed=3):
    """Paint the head region of the 512 atlas Q for head H with palette `pal` (FACE_DEFAULT keys)."""
    p = dict(FACE_DEFAULT)
    p.update(pal)
    reg = Q.region(tuple(2 * v for v in R_HEAD))
    Hh, W = reg.shape[:2]
    yy, xx = np.mgrid[0:Hh, 0:W].astype(np.float32)
    u = (xx + 0.5) / W
    v = (yy + 0.5) / Hh
    col_idx = np.arange(NCOL + 1, dtype=np.float32)
    col_ang = np.array(COLS + [-180], np.float32)
    A = np.interp(u * NCOL, col_idx, col_ang)
    Zc = H.v0 + v / 0.94 * (H.v1 - H.v0)
    Z = H.Zinv_np(Zc)  # Leah's heights from here on
    aa = np.abs(A)
    reg[:] = hexa(p['skin'])
    nz = Q.value_noise(W, Hh, 10)
    nz2 = Q.value_noise(W, Hh, 3)
    reg *= (1 + 0.05 * (nz - 0.5) + 0.04 * (nz2 - 0.5))[..., None]
    form = np.ones((Hh, W), np.float32)
    side = np.clip((aa - 16) / 64, 0, 1)
    form *= 1 - p['side_dark'] * side * side * (3 - 2 * side)
    form *= 1 - 0.25 * ((Z < 1.497) & (aa < 95)) * np.clip((1.497 - Z) / 0.012, 0, 1)
    form *= np.where(Z < 1.47, 0.86, 1.0)
    form *= 1 - p['sockets'] * gauss(aa, 26, 12, Z, 1.582, 0.0065)
    form *= 1 - 0.14 * gauss(aa, 60, 12, Z, 1.605, 0.012)
    form *= 1 - p['hollows'] * gauss(aa, 40, 10, Z, 1.530, 0.007)
    for k in range(4):
        form *= 1 - 0.10 * gauss(aa, 14.5 + 1.2 * k, 1.6, Z, 1.546 - 0.0055 * k, 0.0022)
    form *= 1 - 0.20 * ((aa > 25) & (aa < 100)) * gauss(Z, 1.493, 0.006, Z, 1.493, 1.0)
    form *= 1 + 0.07 * gauss(aa, 48, 10, Z, 1.561, 0.005)
    form *= 1 + 0.07 * ((aa < 4) & (Z > 1.553) & (Z < 1.588))
    form *= 1 - 0.07 * (gauss(A, 11, 3.5, Z, 1.562, 0.008) + gauss(A, -11, 3.5, Z, 1.562, 0.008))
    form *= 1 - 0.16 * gauss(aa, 0, 7, Z, 1.5452, 0.0016)
    form *= 1 - 0.14 * gauss(aa, 0, 9, Z, 1.5152, 0.0016)
    form *= 1 - 0.05 * gauss(aa, 0, 3, Z, 1.5395, 0.0020)
    form *= 1 + 0.05 * gauss(aa, 0, 7, Z, 1.502, 0.004)
    reg *= form[..., None]
    mix(reg, gauss(aa, 24, 9, Z, 1.5735, 0.0024), p['under_eye'][0], p['under_eye'][1])
    mix(reg, gauss(aa, 0, 6, Z, 1.556, 0.004), p['nose'][0], p['nose'][1])
    mix(reg, gauss(aa, 46, 10, Z, 1.548, 0.008), p['cheek'][0], p['cheek'][1])
    if p['stubble']:
        col, k = p['stubble']
        # jaw, chin and upper lip, sparing the lips and the cheeks above the jawline
        sm = ((Z < 1.541) & (aa < 112)) * np.clip((1.541 - Z) / 0.004, 0, 1)
        sm *= 1 - ((aa < 14) & (Z > 1.517) & (Z < 1.532))
        sm = np.where((aa > 30) & (Z > 1.512), sm * np.clip((1.53 - Z) / 0.018, 0, 1), sm)
        sm *= np.where(Z < 1.47, np.clip((Z - 1.452) / 0.018, 0, 1), 1.0)
        grain = (Q.rng.random((Hh, W)) < 0.55) * 0.5 + 0.5
        mix(reg, sm * grain, col, k)
    if p['freckles'] > 0:
        fm = (Q.rng.random((Hh, W)) < 0.05) * gauss(aa, 30, 22, Z, 1.560, 0.010)
        mix(reg, fm, '#7a5040', p['freckles'])
    if p['smile_lines'] > 0:
        for s in (1, -1):
            for k in range(5):
                mix(reg, gauss(A, s * (17 + 1.0 * k), 1.0, Z, 1.540 - 0.0045 * k, 0.0016), '#5e4236', p['smile_lines'])
            for k in range(3):  # crow's feet
                mix(reg, gauss(A, s * 41, 1.6, Z, 1.579 + 0.0025 * (k - 1), 0.0005), '#5e4236', p['smile_lines'] * 0.6)
    if p['forehead_lines'] > 0:
        for zz in (1.605, 1.613):
            mix(reg, (aa < 30) * gauss(aa, 0, 22, Z, zz, 0.0006), '#5e4236', p['forehead_lines'])
    mix(reg, gauss(aa, 6.0, 1.8, Z, 1.5462, 0.0010), '#4a2e26', 0.75)
    zl = 1.5245 - 0.0008 * p['mouth_down'] * np.clip((aa - 9) / 5, 0, 1)
    up = (aa < 13) & (Z > zl) & (Z < 1.5312 - 0.0018 * (aa / 13) ** 2)
    lo = (aa < 12) & (Z < zl) & (Z > 1.5178 + 0.0016 * (aa / 12) ** 2)
    mix(reg, up, p['lip_up'], p['lip_k'])
    mix(reg, lo, p['lip_lo'], p['lip_k'])
    mix(reg, lo & (Z > zl - 0.0025) & (aa < 6), '#a0726a', 0.25)
    mix(reg, (aa < 14.5) & (np.abs(Z - zl) < 0.0007), p['lip_line'], 0.85)
    ew, eh = p['eye_w'], p['eye_h']
    for s in (1, -1):
        da = (A - s * H.eye_a) / (11.5 * ew)
        inner = np.clip(-da * s, 0, 1)
        dd = np.clip(1 - da * da, 0, 1)
        zt = L_EYE + (0.0040 * dd ** 0.6 + 0.0004 * inner) * eh
        zb = L_EYE - 0.0028 * dd ** 0.75 * eh
        inside = (np.abs(da) < 1) & (Z < zt) & (Z > zb)
        mix(reg, inside, p['white'])
        mix(reg, inside & (np.abs(da) > 0.7), '#8c7c72', 0.6)
        ir = ((A - s * (H.eye_a - 0.6)) / (4.6 * ew)) ** 2 + ((Z - (L_EYE + 0.0001)) / (0.0038 * eh)) ** 2
        mix(reg, inside & (ir < 1), p['iris'])
        mix(reg, inside & (ir < 1) & (ir > 0.6), p['iris_ring'], 0.7)
        mix(reg, inside & (ir < 0.22), '#100b09')
        mix(reg, inside & (Z > zt - 0.0012 * eh), '#1e140f', 0.55)
        cl = gauss(A, s * (H.eye_a - 1.6 * ew), 0.9 * ew, Z, L_EYE + 0.0013 * eh, 0.0005 * eh)
        mix(reg, inside & (cl > 0.5), '#d6cec4', 0.8)
        lash = (np.abs(da) < 1.12) & (Z >= zt) & (Z < zt + 0.0012 + 0.0004 * np.clip(-inner + 0.3, 0, 1))
        mix(reg, lash, p['lash'], 0.95)
        lidm = (np.abs(da) < 1.05) & (Z >= zt) & (Z < 1.5878 + 0.0008 * (eh - 1))
        reg[lidm] *= 0.86
        crease = (np.abs(da) < 1.0) & (np.abs(Z - (1.5879 + 0.0008 * (eh - 1) + 0.0007 * dd)) < 0.0006)
        reg[crease] *= 0.72
        rim = (np.abs(da) < 0.95) & (Z <= zb) & (Z > zb - 0.0010)
        mix(reg, rim, p['rim'][0], p['rim'][1])
        mix(reg, gauss(da, -0.97 * s, 0.07, Z, L_EYE - 0.0003, 0.0011), '#9a5e58', 0.6 * p['rim'][1] / 0.55)
        t = np.clip((A * s - 7) / 33, 0, 1)
        zc = 1.5925 + p['brow_z'] + 0.0017 * p['brow_lift'] * np.exp(-(t / 0.2) ** 2) + 0.0010 * np.sin(np.pi * np.clip(t * 1.15, 0, 1))
        hw = (0.0019 * (1 - t) + 0.0009) * p['brow_w']
        brow = ((A * s) > 7) & ((A * s) < 40) & (np.abs(Z - zc) < hw)
        mix(reg, brow * (0.85 + 0.15 * nz2), p['brow'], 0.9)
    hl_c = np.array([hairline(a) for a in COLS] + [hairline(-180)], np.float32) if hairline else None
    if hl_c is not None:
        hlz = np.interp(u * NCOL, col_idx, hl_c)
        hl = H.Zinv_np(hlz)
    else:
        hl = np.interp(aa, L_HAIRLINE_A, L_HAIRLINE_Z)
    mix(reg, np.clip((Z - (hl - 0.003)) / 0.003, 0, 1) * 0.7 + (Z > hl) * 0.3, p['hair'])
    mix(reg, v > 0.94, p['hair'])


def paint_hair_shell(Q, base, sheen=0.32, part=None, skin='#9c7a66', short=False, dark='#1c1817', tone=None):
    """The hair shell's region: strands running back from the hairline, a sheen, an optional parting angle."""
    reg = Q.region(tuple(2 * v for v in R_HAIRSHELL))
    Hh, W = reg.shape[:2]
    yy, xx = np.mgrid[0:Hh, 0:W].astype(np.float32)
    u = (xx + 0.5) / W
    S = (yy + 0.5) / Hh / 0.88
    col_idx = np.arange(NCOL + 1, dtype=np.float32)
    A = np.interp(u * NCOL, col_idx, np.array(COLS + [-180], np.float32))
    aa = np.abs(A)
    reg[:] = hexa(base)
    sn = Q.value_noise(W, Hh, 2)
    if short:
        # short cropped hair: tufts, not long strands
        streak = Q.value_noise(W, Hh, 1.5)
        reg *= (0.72 + 0.5 * streak + 0.12 * (Q.value_noise(W, Hh, 5) - 0.5))[..., None]
    else:
        streak = 0.5 + 0.5 * np.sin(xx * 1.7 + sn * 7 + yy * 0.08)
        reg *= (0.74 + 0.42 * streak + 0.1 * (Q.value_noise(W, Hh, 6) - 0.5))[..., None]
    reg *= (1 + sheen * np.exp(-((S - 0.5) / 0.16) ** 2) * (1 - np.clip((aa - 100) / 60, 0, 1)))[..., None]
    reg *= (1 - 0.18 * ((aa > 130) & (S < 0.35)))[..., None]
    if part is not None:
        mix(reg, (np.abs(A - part) < 1.4) & (S > 0.03) & (S < 0.6), '#6e5c54', 0.6)
        mix(reg, (np.abs(np.abs(A - part) - 2.2) < 0.9) & (S > 0.03) & (S < 0.6), dark, 0.5)
    mix(reg, np.clip(1 - S / 0.07, 0, 1) * (0.35 + 0.3 * streak), skin, 0.55)
    Q.fill(tuple(2 * v for v in R_HAIRCAP), tone or base)
    Q.region(tuple(2 * v for v in R_HAIRCAP))[:] *= 0.85


def paint_strands(Q, r, base, period=7, amp=0.5, lighter_tips=True):
    r2 = tuple(2 * v for v in r)
    Q.fill(r2, base)
    pr = Q.region(r2)
    for x in range(pr.shape[1]):
        pr[:, x] *= 0.75 + amp * ((x * period) % 5) / 4
    Q.noise(r2, 3, 0.14)
    if lighter_tips:
        pr[: pr.shape[0] // 5] *= 1.12


def paint_ears_lids(Q, ear='#8e6c5c', lid='#806052', lash='#21140e', mouth='#1e1210'):
    r = tuple(2 * v for v in R_EAR)
    Q.fill(r, ear)
    Q.noise(r, 5, 0.05)
    er = Q.region(r)
    Hh, Ww = er.shape[:2]
    er[int(Hh * 0.2):int(Hh * 0.85), int(Ww * 0.17):int(Ww * 0.33)] *= np.array([0.62, 0.55, 0.55], np.float32)
    er[:, int(Ww * 0.33):int(Ww * 0.5)] *= 1.07
    er[:, int(Ww * 0.66):] *= 0.75
    r = tuple(2 * v for v in R_LID)
    Q.fill(r, lid)
    lr = Q.region(r)
    lr[: max(2, lr.shape[0] // 4)] = hexa(lash)
    lr[lr.shape[0] // 4: lr.shape[0] // 2] *= 0.85
    r = tuple(2 * v for v in R_MOUTH)
    Q.fill(r, mouth)
    mr = Q.region(r)
    mr[mr.shape[0] // 2 - 1: mr.shape[0] // 2 + 1] *= 0.6  # the back of the mouth darker


def paint_stickers(Q):
    """Four kids' stickers at 2x into R_STICKERS (each 32 px at 512): a gold star, a green
    dinosaur, a sun, a pink heart; white die-cut borders, a little scuffed."""
    r2 = tuple(2 * v for v in R_STICKERS)
    reg = Q.region(r2)
    reg[:] = hexa('#d8d2c0')
    n = reg.shape[0] // 2
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    cx = cy = (n - 1) / 2
    dx, dy = xx - cx, yy - cy
    ang = np.arctan2(dy, dx)
    rr = np.hypot(dx, dy)

    def tile(ix, iy, inside, col, border='#e8e2d2'):
        t = reg[iy * n:(iy + 1) * n, ix * n:(ix + 1) * n]
        # the die-cut white border (a dilated outline) on a transparent-looking dark backing
        t[:] = hexa('#2a2622')
        # a kiss-cut round sticker: a cream paper margin round the die-cut shape (the
        # decal's octagon geometry trims the tile's dark corners away)
        t[rr < n / 2 - 0.5] = hexa('#cfc6b0')
        dil = np.zeros_like(inside)
        for ox in (-2, -1, 0, 1, 2):
            for oy in (-2, -1, 0, 1, 2):
                if abs(ox) + abs(oy) <= 3:
                    dil |= np.roll(np.roll(inside, ox, 1), oy, 0)
        t[dil] = hexa(border)
        t[inside] = hexa(col)
        return t

    # star (top left: v 0.5..1 -> rows n..2n are the top in Blender's bottom-up rows)
    a2 = np.abs(np.mod(ang - np.pi / 2 + np.pi / 5, 2 * np.pi / 5) - np.pi / 5) / (np.pi / 5)  # 0 at a point's tip, 1 between
    star = rr < 5.5 + 8.0 * (1 - a2) ** 1.6
    t = tile(0, 1, star, '#d6a630')
    t[(rr < 4) & star] *= 1.12
    # dinosaur (top right): body, tail, head, legs, spikes
    dino = ((dx / 8.5) ** 2 + ((dy + 1) / 5.0) ** 2 < 1)
    dino |= ((dx - 7) / 4.0) ** 2 + ((dy - 6) / 3.2) ** 2 < 1          # head up on its neck
    dino |= (np.abs(dx - 5) < 2) & (dy > 0) & (dy < 6)                 # neck
    dino |= (dx < -6) & (dx > -14) & (np.abs(dy + 1 - (dx + 6) * 0.35) < 2.2 + (dx + 14) * 0.15)  # tail
    dino |= ((np.abs(dx + 4) < 1.6) | (np.abs(dx - 3) < 1.6)) & (dy < -4) & (dy > -10)  # legs
    spikes = (dy > 3) & (dy < 6.5) & (np.abs(dx) < 7) & (np.mod(dx + 20, 3.5) < 1.6) & (dy < 4.5 + 2 - np.abs(np.mod(dx + 20, 3.5) - 0.8) * 2)
    t = tile(1, 1, dino | spikes, '#5d9448')
    t[spikes & ~dino] = hexa('#c96a2e')
    t[(np.abs(dx - 8.5) < 0.8) & (np.abs(dy - 6.5) < 0.8)] = hexa('#141210')  # eye
    # sun (bottom left): a disc and rays
    sun = rr < 6.5
    rays = (rr < 13) & (rr > 8) & (np.abs(np.mod(ang, 2 * np.pi / 8) - np.pi / 8) < 0.16)
    t = tile(0, 0, sun | rays, '#e0a032')
    t[sun] = hexa('#e6b23a')
    t[(np.abs(dy - 1.5) < 0.8) & (np.abs(np.abs(dx) - 2.3) < 0.8)] = hexa('#3a2a14')  # a smiling face
    t[(np.abs(rr - 3.2) < 0.6) & (dy < -0.5)] = hexa('#3a2a14')
    # heart (bottom right)
    hx, hy = dx / 9.5, (dy - 1.5) / 9.5
    heart = (hx ** 2 + hy ** 2 - 1) ** 3 - hx ** 2 * hy ** 3 < 0
    t = tile(1, 0, heart, '#c85a78')
    # wear: scuffed and a little grubby (they have been on for weeks)
    reg *= (1 - 0.12 * Q.value_noise(reg.shape[1], reg.shape[0], 3))[..., None]
    m = Q.rng.random(reg.shape[:2]) < 0.04
    reg[m] *= 0.8


# ---------------------------------------------------------------------------
# skeleton and skin weights
# ---------------------------------------------------------------------------

def skeleton(J, H):
    """
    Bones (UE Mannequin names, left side mirrored) from joints:
      J: pelvis, s1, s2, s3, neck, head (z); clav (x, y, z: clavicle inner head);
      shoulder, elbow, wrist, hand_tip, hip, knee, ankle, ball, toe (x, y, z, left side).
    Plus eyelid_upper_l/r and the jaw from the Head.
    """
    v = lambda k: tuple(J[k])
    top = H.crown
    bones = [
        ('root', None, (0, 0, 0), (0, -0.15, 0), 0),
        ('pelvis', 'root', (0, 0, J['pelvis']), (0, 0, J['s1']), 0),
        ('spine_01', 'pelvis', (0, 0, J['s1']), (0, 0, J['s2']), 0),
        ('spine_02', 'spine_01', (0, 0, J['s2']), (0, 0, J['s3']), 0),
        ('spine_03', 'spine_02', (0, 0, J['s3']), (0, 0, J['neck'] - 0.02), 0),
        ('neck_01', 'spine_03', (0, 0, J['neck']), (0, -0.01, J['head']), 0),
        ('head', 'neck_01', (0, -0.01, J['head']), (0, -0.01, top), 0),
        ('clavicle_l', 'spine_03', v('clav'), (J['shoulder'][0] - 0.025, J['shoulder'][1], J['shoulder'][2] + 0.02), 0),
        ('upperarm_l', 'clavicle_l', v('shoulder'), v('elbow'), 0),
        ('lowerarm_l', 'upperarm_l', v('elbow'), v('wrist'), 0),
        ('hand_l', 'lowerarm_l', v('wrist'), v('hand_tip'), 0),
        H.lid_bone(),
        ('thigh_l', 'pelvis', v('hip'), v('knee'), 0),
        ('calf_l', 'thigh_l', v('knee'), v('ankle'), 0),
        ('foot_l', 'calf_l', v('ankle'), v('ball'), 0),
        ('ball_l', 'foot_l', v('ball'), v('toe'), 0),
        H.jaw(),
    ]
    return ck.mirror_bones(bones)


def torso_w(J):
    """Skin weights for a torso ring at height z (Leah's scheme, placed on this skeleton's joints)."""
    sx = J['shoulder'][0]
    k = sx / 0.165
    z_sh = J['clav'][2] - 0.02
    z_nk = J['neck']
    b3 = J['s3'] + 0.04
    b23 = J['s2'] + 0.06
    b12 = J['s1'] + 0.06
    b1p = J['pelvis'] + 0.03
    bh = J['pelvis'] - 0.12 * (J['hip'][2] / 0.87)

    def at(z):
        def f(p):
            ax = abs(p.x)
            if z >= z_sh:
                s = smooth(0.06 * k, 0.17 * k, ax)
                arm = smooth(0.13 * k, 0.18 * k, ax) * 0.3
                base = {'spine_03': 1 - s * 0.6}
                if z > z_nk:
                    base = {'spine_03': 0.75 * (1 - s * 0.6), 'neck_01': 0.25 * (1 - s * 0.6)}
                return wsum(base, sided('clavicle', s * 0.6 - arm, p), sided('upperarm', arm, p))
            if z >= b3:
                return {'spine_03': 1.0}
            if z >= b23:
                return {'spine_03': 0.5, 'spine_02': 0.5}
            if z >= b12:
                return {'spine_02': 0.6, 'spine_01': 0.4}
            if z >= b1p:
                return {'spine_01': 0.5, 'pelvis': 0.5}
            if z >= bh:
                return wsum({'pelvis': 0.7}, sided('thigh', 0.3, p, 0.08 * k))
            return wsum({'pelvis': 0.45}, sided('thigh', 0.55, p, 0.08 * k))
        return f
    return at


def torso(b, table, uv, J, mod=None, cap_end=False, cap_start=False, cap_point=None, cap_rect=None, v_range=(1.0, 0.0), n=16, y0=0.0, v_list=None):
    """A 16-sided loft of (z, rx, rf, rb, sq) rings, top first; mod(z) -> prof modifier; y0 or (z)->y shifts the centre."""
    tw = torso_w(J)
    rings = []
    for z, rx, rf, rb, sq in table:
        yc = y0(z) if callable(y0) else y0
        rings.append(Ring((0, yc, z), prof(n, rx, rf, rb, sq, mod(z) if mod else None), tw(z)))
    return b.loft(rings, uv, cap_end=cap_end, cap_start=cap_start, cap_point=cap_point, cap_rect=cap_rect or R_CAP, v_range=v_range, v_list=v_list)


def panel(b, table, cols, uv, J, mod=None, n=16, y0=0.0, v_range=(1.0, 0.0), weights=None):
    """
    An open loft round part of the torso (an open cardigan, an apron's bib): the same
    (z, rx, rf, rb, sq) rings as torso() but only the prof() points `cols` (in order,
    e.g. [9..15, 0..7] for everything but the front centre). One-sided: cloth.
    """
    tw = weights or torso_w(J)
    rings = []
    for z, rx, rf, rb, sq in table:
        pts = prof(n, rx, rf, rb, sq, mod(z) if mod else None)
        yc = y0(z) if callable(y0) else y0
        rings.append(Ring((0, yc, z), [pts[j] for j in cols], tw(z)))
    return b.loft(rings, uv, closed=False, v_range=v_range)


def arm(b, J, r, uv, sides=8, cuff_in=0.75, v_range=(1.0, 0.04), sq=2.2, fwd_el=0.0, end=1.0):
    """
    A sleeve from the shoulder to the wrist (left; the caller mirrors), Leah's ring
    layout placed on this skeleton: r = dict(cap, sh, up, el, fa, wr) radii (ra, rf, rb).
    The sleeve's end folds back in at the wrist (cuff_in of the cuff's radius).
    """
    S, E, W = Vector(J['shoulder']), Vector(J['elbow']), Vector(J['wrist'])
    k = S.x / 0.165
    ww = {'lowerarm_l': 0.8, 'hand_l': 0.2}
    if end < 1.0:  # a sleeve pushed up: it ends on the forearm
        W = E.lerp(W, end)
        ww = {'lowerarm_l': 1.0}
    pts = [
        (S + Vector((-0.037 * k, 0, -0.013)), r['cap'], {'clavicle_l': 0.5, 'upperarm_l': 0.5}),
        (S + Vector((0.001, -0.002, -0.029 * k)), r['sh'], {'upperarm_l': 0.85, 'clavicle_l': 0.15}),
        (S.lerp(E, 0.36) + Vector((0.004, 0.002, 0)), r['up'], {'upperarm_l': 1.0}),
        (S.lerp(E, 0.80) + Vector((0.002, 0.002, 0)), r['up2'] if 'up2' in r else r['el'], {'upperarm_l': 1.0}),
        (E + Vector((0, fwd_el, 0)), r['el'], {'upperarm_l': 0.5, 'lowerarm_l': 0.5}),
        (E.lerp(W, 0.53), r['fa'], {'lowerarm_l': 1.0}),
        (W + (W - E).normalized() * 0.004, r['wr'], ww),
        (W - (W - E).normalized() * 0.004, tuple(x * cuff_in for x in r['wr']), ww),
    ]
    rs = []
    for i, (c, (ra, rf, rb), w) in enumerate(pts):
        if i < len(pts) - 1:
            d = pts[min(i + 1, len(pts) - 2)][0] - pts[max(i - 1, 0)][0]
        else:
            d = pts[-2][0] - pts[-3][0]
        a, bb = frame_for(d, FRONT)
        rs.append(Ring(c, prof(sides, ra, rf, rb, sq), w, a, bb))
    return b.loft(rs, uv, v_range=v_range)


def forearm(b, J, start, radii, uv=R_SKIN, sides=8):
    """Bare forearm from `start` (fraction elbow -> wrist, inside a pushed-up sleeve) to the wrist; radii per ring (ra, rf)."""
    E, W = Vector(J['elbow']), Vector(J['wrist'])
    d = (W - E).normalized()
    a, bb = frame_for(d, FRONT)
    n = len(radii)
    rs = []
    for i, (ra, rf) in enumerate(radii):
        t = start + (1.0 - start) * i / (n - 1)
        c = E.lerp(W, t) + d * (0.006 if i == n - 1 else 0.0)
        w = {'lowerarm_l': 1.0 - 0.4 * smooth(0.8, 1.0, t), 'hand_l': 0.4 * smooth(0.8, 1.0, t)}
        rs.append(Ring(c, prof(sides, ra, rf, rf, 2.0), w, a, bb))
    return b.loft(rs, uv, v_range=(1.0, 0.0))


def leg(b, J, table, uv, sides=10, v_range=(1.0, 0.0), hem=None):
    """
    A trouser leg (left): table [(z, ra, rf, rb)] top down, centres on the hip-knee-ankle
    line; weights thigh / knee blend / calf / ankle blend. hem=(ra, rf, rb): the hem's
    turn back in (a last ring, inside, a little higher).
    """
    Hp, K, A = Vector(J['hip']), Vector(J['knee']), Vector(J['ankle'])

    def centre(z):
        if z >= K.z:
            t = (Hp.z - z) / (Hp.z - K.z)
            return Hp.lerp(K, t)
        t = (K.z - z) / (K.z - A.z)
        return K.lerp(A, t)

    def wts(z):
        if z > K.z + 0.03:
            return {'thigh_l': 1.0}
        if z > K.z - 0.03:
            t = smooth(K.z + 0.03, K.z - 0.03, z)
            return {'thigh_l': 1 - t, 'calf_l': t}
        if z > A.z + 0.06:
            return {'calf_l': 1.0}
        return {'calf_l': 0.6, 'foot_l': 0.4}

    rows = list(table)
    rs = []
    for z, ra, rf, rb in rows:
        c = centre(z)
        rs.append(Ring((c.x, c.y, z), prof(sides, ra, rf, rb, 2.0), wts(z)))
    if hem:
        z = rows[-1][0] + 0.007
        c = centre(z)
        rs.append(Ring((c.x, c.y, z), prof(sides, *hem, 2.0), wts(z)))
    return b.loft(rs, uv, v_range=v_range)


def hand(b, J, s=1.0, fat=1.0, turn=40, uv=R_SKIN, side_w='hand_l', down=(0.02, -0.10, -1.0)):
    """Leah's bare hand (charkit.hand) scaled by s, fingers fat x thicker."""
    ck.hand(b, tuple(Vector(J['wrist']) + Vector((0, 0, 0.004 * s))), down, turn,
            palm=[(0.000 * s, 0.0095 * s * fat, 0.019 * s), (0.030 * s, 0.0110 * s * fat, 0.033 * s), (0.064 * s, 0.0105 * s * fat, 0.036 * s), (0.084 * s, 0.0090 * s * fat, 0.033 * s)],
            fingers=[(-0.023 * s, 0.056 * s, 0.0082 * s * fat, 0.55), (-0.008 * s, 0.062 * s, 0.0086 * s * fat, 0.6), (0.007 * s, 0.058 * s, 0.0083 * s * fat, 0.66), (0.021 * s, 0.046 * s, 0.0072 * s * fat, 0.72)],
            thumb=[(0.020 * s, 0.026 * s, 0.006 * s, 0.0105 * s * fat), (0.040 * s, 0.037 * s, 0.013 * s, 0.0088 * s * fat), (0.060 * s, 0.040 * s, 0.018 * s, 0.0072 * s * fat), (0.075 * s, 0.038 * s, 0.020 * s, 0.0055 * s * fat)],
            w={side_w: 1.0}, uv_palm=uv, uv_finger=lambda k: (uv[0] + 4 * k, uv[1], uv[0] + 3 + 4 * k, uv[1] + 14), uv_thumb=(uv[0], uv[1] + 16, uv[0] + 8, uv[1] + 24))


def boot(b, J, s=1.0, w=1.0, shaft_h=1.0, sole=0.014, heel=0.026, splay=8, toe=1.0, shaft_w=1.0):
    """Leah's ankle boot (charkit.boot) scaled: s length, w width, shaft_h the shaft's height (a sneaker ~0.45)."""
    A = J['ankle']
    sh = [(0.035, 0.040, 0.048, 0.046), (0.072, 0.035, 0.039, 0.039), (0.110, 0.038, 0.041, 0.042), (0.160, 0.042, 0.045, 0.045)]
    zt = 0.160 * shaft_h * s
    shaft = []
    for z, rx, rf, rb in sh:
        zz = 0.035 * s + (z - 0.035) * s * shaft_h if shaft_h < 1 else z * s * shaft_h
        shaft.append((zz, rx * w * s * shaft_w, rf * w * s * shaft_w, rb * w * s * shaft_w))
    up = [(-0.068, 0.029, 0.074), (-0.050, 0.036, 0.090), (0.000, 0.039, 0.084), (0.050, 0.041, 0.060), (0.092, 0.040, 0.046), (0.128, 0.033, 0.037), (0.150, 0.021, 0.027)]
    upper = [(yf * s * (toe if yf > 0 else 1.0), hw * w * s, hh * s) for yf, hw, hh in up]
    ck.boot(b, (A[0], A[1] + 0.004 * s), splay, upper=upper, shaft=shaft,
            uv_upper=R_BOOT, uv_shaft=R_SHAFT, uv_sole=R_SOLE, uv_cap=(64, 160, 72, 168),
            w_foot={'foot_l': 1.0}, w_ball={'ball_l': 1.0},
            w_shaft=lambda z: {'foot_l': 0.7, 'calf_l': 0.3} if z < 0.09 * s else {'calf_l': 0.6, 'foot_l': 0.4},
            sole=sole * s, heel=heel * s, ball_from=0.06 * s, toe_spring=0.005 * s)
    return zt


# ---------------------------------------------------------------------------
# the citizen's distortion suit: CRT housings (body material), screens (own meshes)
# ---------------------------------------------------------------------------

def crt(b, sign, w, h, depth, zc, f0, uv=R_HOUSING, bone='spine_03', knob=True, xc=0.0):
    """
    A CRT housing on the chest (sign 1, facing -Y) or the back (sign -1): w x h at the
    bezel, `depth` deep, its back plate f0 from the body's axis. The figure's section
    (tapered back, bezel lip, a recessed glass). Returns the bezel's front (y distance).
    """
    d = Vector((0, -sign, 0))
    a = UP.cross(d).normalized()
    wt = {bone: 1.0}
    kk = depth / 0.141
    spec = [(0.000, 0.75, 0.74, 0.030), (0.39, 0.925, 0.92, 0.030), (0.943, 1.0, 1.0, 0.022), (1.0, 1.0, 1.0, 0.022), (1.0, 0.8375, 0.79, 0.012), (0.93, 0.8375, 0.79, 0.012)]
    rings = []
    s = w / 0.40
    for df, fw, fh, c in spec:
        cen = Vector((xc, 0, zc)) + d * (f0 + df * depth)
        rings.append(Ring(cen, rect(w * fw, h * fh, c * s), wt, a, UP))
    b.loft(rings, uv, cap_start=True, smooth=False, v_list=[0.0, 0.28, 0.6, 0.65, 0.86, 0.95], cap_rect=sub(uv, 0.0, 0.0, 0.25, 0.2))
    front = f0 + depth
    if knob:
        b.box(Vector((xc + 0.135 * s * (1 if sign > 0 else -1), 0, zc - 0.44 * h)) + d * (front + 0.007), (0.026 * s, 0.014, 0.022 * s), wt, (200, 72, 208, 80) if uv == R_HOUSING else R_METAL)
    return front


def screen(name, sign, w, h, zc, front, bone='spine_03', nx=6, ny=4, xc=0.0):
    """The glass (its own mesh, named for the runtime's static): a domed nx x ny grid, UV 0..1."""
    b = ck.Builder()
    d = Vector((0, -sign, 0))
    a = UP.cross(d).normalized()
    W, Hh = w * 0.8375, h * 0.79
    ids = []
    wt = {bone: 1.0}
    s = w / 0.40
    for iy in range(ny + 1):
        row = []
        for ix in range(nx + 1):
            u, v = ix / nx, iy / ny
            x, y = (u - 0.5) * W, (v - 0.5) * Hh
            bul = 0.008 * s * (1 - (2 * u - 1) ** 2 * 0.7) * (1 - (2 * v - 1) ** 2 * 0.7)
            p = Vector((xc, 0, zc)) + a * x + UP * y + d * (front - 0.010 * s + bul)
            row.append((b.vert(p, wt), (u, v)))
        ids.append(row)
    for iy in range(ny):
        for ix in range(nx):
            q = [ids[iy][ix], ids[iy][ix + 1], ids[iy + 1][ix + 1], ids[iy + 1][ix]]
            b.face([k for k, _ in q], [uv for _, uv in q], True)
    ob = b.to_object(name)
    me = ob.data
    if me.polygons[0].normal.dot(d) < 0:
        for p in me.polygons:
            p.flip()
    me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    for dd in me.color_attributes['Col'].data:
        dd.color = (1, 1, 1, 1)
    return ob


def sticker(b, centre, normal, size, kind, rot_deg=0.0, w=None, lift=0.0015):
    """A sticker decal: a quad `size` metres square on a surface, facing `normal`, UV on the sticker sheet."""
    n = Vector(normal).normalized()
    a, bb = frame_for(n, UP)  # a: across, bb: up the surface
    # frame_for(d, hint) gives (a, b) perpendicular to d with b near hint
    R = Matrix.Rotation(math.radians(rot_deg), 3, n)
    a, bb = R @ a, R @ bb
    c = Vector(centre) + n * lift
    hs = size / 2
    u0, v0, u1, v1 = STICKER[kind]
    r = sub(R_STICKERS, u0, v0, u1, v1)
    wt = w or {'spine_03': 1.0}
    # an octagon round the round sticker (its corners would show the sheet's backing)
    R8 = hs / math.cos(math.pi / 8)
    corners, uv = [], []
    for k in range(8):
        t = math.pi / 8 + k * math.pi / 4
        x, y = R8 * math.cos(t), R8 * math.sin(t)
        corners.append(c + a * x + bb * y)
        uv.append(b.uv(r, 0.5 - 0.5 * x / hs, 0.5 + 0.5 * y / hs))
    ids = [b.vert(p, wt) for p in corners]
    p0, p1, p2 = corners[:3]
    if (p1 - p0).cross(p2 - p0).dot(n) < 0:
        ids.reverse()
        uv.reverse()
    b.face(ids, uv, False)


def suit(b, S):
    """
    A citizen's distortion suit sized by S (dict): chest housing zc_f, f0_f, wf, hf, df;
    back housing zc_b, f0_b, wb, hb, db; `strap` (a left shoulder strap path, front box top
    -> over the shoulder -> back box top; mirrored), `strap_w` its width, `side` (a left side
    strap path, optional), `cinch` (z0, z1, rx, rf, rb) a strap round the torso. Returns the
    two bezel fronts. Body-material parts; the screens are made separately (screen()).
    """
    front = crt(b, 1, S['wf'], S['hf'], S['df'], S['zc_f'], S['f0_f'], knob=S.get('knob', True))
    back = crt(b, -1, S['wb'], S['hb'], S['db'], S['zc_b'], S['f0_b'], knob=False)
    hi = S['strap'][3][2] - 0.04

    def strap_w(p):
        if p.z > hi and abs(p.x) > 0.05:
            return wsum({'spine_03': 0.6}, sided('clavicle', 0.4, p))
        return {'spine_03': 1.0}
    m0 = b.mark()
    path = S['strap']
    nrm = strap_normals(path, (0, 0, S['zc_f'] + 0.03))
    b.ribbon(path, nrm, S.get('strap_w', 0.042), S.get('strap_t', 0.007), strap_w, R_STRAP)
    k = S.get('strap_w', 0.042) / 0.042
    buckle(b, path[2], path[3], Vector(nrm[2]) + Vector(nrm[3]), (0.054 * k, 0.034 * k, 0.008), strap_w)
    if S.get('side'):
        b.ribbon(S['side'], [(1, -0.4, 0.05)] * len(S['side']), 0.03 * k, 0.006, lambda p: {'spine_03': 1.0}, R_STRAP)
    b.mirror_from(*m0)
    if S.get('cinch'):
        z0, z1, rx, rf, rb = S['cinch']
        cw = lambda p: {'spine_02': 0.5, 'spine_03': 0.5}
        o = prof(16, rx + 0.008, rf + 0.008, rb + 0.008, 2.3)
        i = prof(16, rx, rf, rb, 2.3)
        b.loft([Ring((0, 0, z0), o, cw), Ring((0, 0, z1), o, cw), Ring((0, 0, z1), i, cw), Ring((0, 0, z0), i, cw), Ring((0, 0, z0), o, cw)],
               R_STRAP, v_list=[0.1, 0.9, 1.0, 1.0, 0.0], smooth=False)
        b.box((-(rx + 0.0), -rf * 0.55, (z0 + z1) / 2), (0.012, 0.05 * k, (z1 - z0) * 1.3), cw, R_METAL, rot=Matrix.Rotation(math.radians(-38), 3, 'Z'))
    return front, back


def housing_sticker_spots(S, front, back):
    """Places a sticker can sit on the suit: (centre, normal) by name."""
    zf, wf, hf = S['zc_f'], S['wf'], S['hf']
    zb, wb, hb = S['zc_b'], S['wb'], S['hb']
    bez = (wf - wf * 0.8375) / 4
    return {
        'f_tl': (Vector((wf / 2 - bez * 1.6, -front, zf + hf / 2 - bez * 1.6)), (0, -1, 0)),
        'f_tr': (Vector((-(wf / 2 - bez * 1.6), -front, zf + hf / 2 - bez * 1.6)), (0, -1, 0)),
        'f_bl': (Vector((wf / 2 - bez * 1.8, -front, zf - hf / 2 + bez * 1.8)), (0, -1, 0)),
        'f_br': (Vector((-(wf / 2 - bez * 1.8), -front, zf - hf / 2 + bez * 1.8)), (0, -1, 0)),
        'top': (Vector((0.02, -(S['f0_f'] + S['df'] * 0.55), zf + hf / 2)), (0, 0, 1)),
        'flank_l': (Vector((wf / 2, -(S['f0_f'] + S['df'] * 0.6), zf - 0.01)), (1, 0, 0)),
        'flank_r': (Vector((-wf / 2, -(S['f0_f'] + S['df'] * 0.6), zf + 0.01)), (-1, 0, 0)),
        'b_tl': (Vector((-(wb / 2 - bez * 1.5), back, zb + hb / 2 - bez * 1.5)), (0, 1, 0)),
        'b_br': (Vector((wb / 2 - bez * 1.7, back, zb - hb / 2 + bez * 1.7)), (0, 1, 0)),
    }


def paste_sticker(Q, kind, u, v, px, rot=0):
    """Paint a sticker from the sheet into the 2x housing region at (u, v) (fractions), px pixels across (its backing left out)."""
    sr = Q.region(R2(R_STICKERS))
    n = sr.shape[0] // 2
    u0, v0, _, _ = STICKER[kind]
    tile = sr[int(v0 * 2 * n):int(v0 * 2 * n) + n, int(u0 * 2 * n):int(u0 * 2 * n) + n]
    tile = np.rot90(tile, rot)
    back = hexa('#2a2622')
    hr = Q.region(R2(R_HOUSING))
    H, W = hr.shape[:2]
    x0, y0 = int(u * W - px / 2), int(v * H - px / 2)
    for yy in range(px):
        for xx in range(px):
            c = tile[int(yy * n / px), int(xx * n / px)]
            if c.mean() < 0.19 and np.abs(c - back).sum() < 0.25:
                continue  # the sheet's dark backing
            X, Y = x0 + xx, y0 + yy
            if 0 <= X < W and 0 <= Y < H:
                hr[Y, X] = c


def paint_housing(Q, base, bezel=1.22, grime=0.35, label=True):
    """The housing region at 2x: moulded plastic, darker flanks, a lighter bezel, the recess black."""
    r2 = tuple(2 * v for v in R_HOUSING)
    Q.fill(r2, base)
    Q.noise(r2, 14, 0.06)
    Q.noise(r2, 4, 0.04)
    Q.speckle(r2, 0.1, 0.2)
    reg = Q.region(r2)
    HH, HW = reg.shape[:2]
    hv = lambda v: int(v * HH)
    for y in range(hv(0.0), hv(0.28)):
        reg[y] *= 0.55 + 0.3 * (y / hv(0.28))
    for u0 in (0.25, 0.75):
        x0 = int(u0 * HW) + 3
        for k in range(5):
            y = hv(0.33) + k * 5
            reg[y:y + 2, x0:x0 + 8] *= 0.4
        reg[hv(0.28):hv(0.65), int(u0 * HW):int((u0 + 0.125) * HW)] *= 0.7
    reg[hv(0.28):hv(0.65), 0:int(0.125 * HW)] *= 0.62
    reg[hv(0.28):hv(0.6), int(0.5 * HW):int(0.625 * HW)] *= 1.15
    reg[hv(0.65):hv(0.86)] *= bezel
    reg[hv(0.65):hv(0.65) + 2] *= 1.2
    reg[hv(0.85):hv(0.85) + 2] *= 0.6
    reg[hv(0.86):] *= 0.25
    if label:
        lx = int(0.02 * HW)
        reg[hv(0.70):hv(0.74), lx:lx + 12] = hexa('#2a2620')
        reg[hv(0.715):hv(0.725), lx + 2:lx + 10] = hexa('#8a8070')
    for _ in range(int(40 * grime)):
        Q.blob(r2, Q.rng.integers(0, HW), Q.rng.integers(hv(0.3), hv(0.86)), Q.rng.uniform(1, 4), Q.rng.uniform(1, 4), Q.rng.uniform(0.65, 0.9))
    for x in range(0, HW, 18):
        Q.drip(r2, x + int(Q.rng.integers(0, 8)), hv(0.62), int(Q.rng.integers(4, 16)), 0.75)


def paint_webbing(P, base='#4a4836'):
    P.fill(R_STRAP, base)
    sr = P.region(R_STRAP)
    SH, SW = sr.shape[:2]
    for y in range(SH):
        if y % 2:
            P.hline(R_STRAP, y, 0.86)
    P.noise(R_STRAP, 5, 0.12)
    P.rect_mul(R_STRAP, 0, 0, SW // 4, SH, 0.6)
    for x in (SW // 2 + 1, 3 * SW // 4 - 2):
        for y in range(0, SH, 3):
            P.rect_mul(R_STRAP, x, y, x + 1, y + 1, 1.4)
    P.rect_mul(R_STRAP, SW // 4, 0, SW // 2, SH, 0.75)
    P.rect_mul(R_STRAP, 3 * SW // 4, 0, SW, SH, 0.75)
    for _ in range(10):
        P.blob(R_STRAP, P.rng.integers(0, SW), P.rng.integers(0, SH), 2, 3, 0.75)
    P.fill(R_METAL, '#6c6a62')
    P.noise(R_METAL, 3, 0.2)
    for _ in range(6):
        P.blob(R_METAL, P.rng.integers(0, 32), P.rng.integers(0, 16), 2, 2, 0.8, col='#5a3420')
    P.rect_set(R_METAL, 0, 0, 8, 16, '#141414')


def strap_normals(path, centre):
    return [tuple((Vector(p) - Vector(centre)).normalized()) for p in path]


def buckle(b, p0, p1, n, size, w, uv=R_METAL):
    p0, p1, n = Vector(p0), Vector(p1), Vector(n).normalized()
    t = (p1 - p0).normalized()
    sdv = t.cross(n).normalized()
    R = Matrix((sdv, t, n)).transposed()
    b.box((p0 + p1) / 2 + n * size[2], size, w, uv, rot=R)


# ---------------------------------------------------------------------------
# idle
# ---------------------------------------------------------------------------

def blink_fn(times, lid_open):
    def blink(t):
        k = 0.0
        for t0 in times:
            d = t - t0
            if 0.0 <= d < 0.10:
                k = max(k, smooth(0.0, 0.10, d))
            elif 0.10 <= d < 0.15:
                k = 1.0
            elif 0.15 <= d < 0.32:
                k = max(k, 1.0 - smooth(0.15, 0.32, d))
        return lid_open + (1.0 - lid_open) * k
    return blink


def idle(seconds, a_pose, arm_in=3.0, breath=4.0, br_amp=1.0, sway=1.0, sway_period=None, head_bow=2.5, nod=1.2, neck=5.0,
         head_turn=-2.0, elbow=3.0, clav_drop=4.0, blinks=(1.6, 5.3), lid_open=0.16, extra=None, pelvis_shift=0.014, head_side=0.0, fidget=None):
    """
    The cast's idle: a breath every `breath` s through chest and shoulders, weight drifting
    foot to foot over `sway_period` (default the loop), the head settling and lifting, the
    arms back down from the A-pose rest, blinks. extra(t) -> more (bone, axis, deg).
    Returns pose_fn for charkit.key_idle (pass post=plant_feet, skip=(jaw,)).
    """
    sp = sway_period or seconds
    blink = blink_fn(blinks, lid_open)

    def pose(t):
        br = (0.5 - 0.5 * math.cos(2 * math.pi * t / breath)) * br_amp
        sw = math.sin(2 * math.pi * t / sp) * sway
        nd = math.sin(2 * math.pi * t / (seconds / 3.0))
        rots = [
            ('pelvis', (0, 1, 0), -1.4 * sw),
            ('spine_01', (0, 1, 0), 0.8 * sw),
            ('spine_02', (1, 0, 0), -0.7 * br),
            ('spine_03', (0, 1, 0), 0.5 * sw),
            ('spine_03', (1, 0, 0), -0.6 * br),
            ('clavicle_l', (0, 1, 0), -1.2 * br),
            ('clavicle_r', (0, 1, 0), 1.2 * br),
            ('clavicle_l', (0, 0, 1), -clav_drop),
            ('clavicle_r', (0, 0, 1), clav_drop),
            ('upperarm_l', (0, 1, 0), a_pose + arm_in + 0.6 * sw),
            ('upperarm_r', (0, 1, 0), -a_pose - arm_in + 0.6 * sw),
            ('upperarm_l', (1, 0, 0), 2.0),
            ('upperarm_r', (1, 0, 0), 2.0),
            ('lowerarm_l', (1, 0, 0), -elbow - 0.8 * br),
            ('lowerarm_r', (1, 0, 0), -elbow - 0.8 * br),
            ('lowerarm_l', (0, 0, 1), 4.0),
            ('lowerarm_r', (0, 0, 1), -4.0),
            ('neck_01', (1, 0, 0), neck + 0.4 * br),
            ('neck_01', (0, 1, 0), -0.4 * sw + head_side),
            ('head', (1, 0, 0), head_bow + nod * nd),
            ('head', (0, 0, 1), head_turn + 1.0 * sw),
        ]
        if extra:
            rots += extra(t)
        lid = blink(t)
        return rots, {'pelvis': (pelvis_shift * sw, 0, 0.003 * br)}, {'eyelid_upper_l': (1, lid, 1), 'eyelid_upper_r': (1, lid, 1)}
    return pose


# ---------------------------------------------------------------------------
# texture: 256 body painter -> 512 atlas
# ---------------------------------------------------------------------------

def to_512(P):
    Q = ck.Painter(512, seed=int(P.rng.integers(1, 1000)))
    Q.img = np.repeat(np.repeat(P.img, 2, axis=0), 2, axis=1).copy()
    return Q


def R2(r):
    return tuple(2 * v for v in r)


# ---------------------------------------------------------------------------
# build, bake, rig, export
# ---------------------------------------------------------------------------

def finish(name, glb, meshes, H, J, a_pose, pose_fn, seconds, extra_mats=None, ao_kw=None, preview_z=None, height=1.7, lids_tuck=True, head_view=True):
    """
    meshes: [(object, material)] (the first is SK_<name>, the body); bake AO into each,
    rig to the skeleton, rebind to the A-pose rest, key the idle (jaw free), export GLB +
    FBX (read back), render 512 px previews, save the .blend.
    """
    body = meshes[0][0]
    for ob, mat in meshes:
        if not ob.data.materials:
            ob.data.materials.append(mat)
    kw = dict(samples=48, distance=0.25 * max(0.7, height / 1.7), strength=0.8, lift=0.15)
    kw.update(ao_kw or {})
    for ob, _ in meshes:
        if ob.name.startswith('screen_'):
            continue
        lids = []
        lid_co = {}
        if lids_tuck and ob is body:
            # the eyelids (authored shut) and the mouth slot's inner fold go inside the skull
            # for the bake, or they would darken the eyes and the lips they sit against
            lids = [v.index for v in ob.data.vertices if any(ob.vertex_groups[g.group].name.startswith('eyelid') for g in v.groups)]
            lids += list(getattr(H, 'mouth_inner', []))
            lid_co = {i: ob.data.vertices[i].co.copy() for i in lids}
            for i in lids:
                ob.data.vertices[i].co = H.skull_c
        ck.bake_ao_vertex_colors(ob, **kw)
        for i in lids:
            ob.data.vertices[i].co = lid_co[i]
        ck.multiply_vertex_colors(ob, lambda co, n: 0.7 + 0.3 * min(1.0, max(0.0, co.z / (0.53 * height))) ** 0.5)
    ao = ck.make_armature(skeleton(J, H))
    obs = [o for o, _ in meshes]
    ck.bind(obs, ao)
    ck.rebind_rest(ao, obs, [('upperarm_l', (0, 1, 0), -a_pose), ('upperarm_r', (0, 1, 0), a_pose)])
    rest_ankles = {sd: ao.data.bones['calf_' + sd].tail_local.copy() for sd in ('l', 'r')}
    ck.key_idle(ao, f'A_{name}_Idle', seconds, 30, pose_fn, step=1, post=lambda a, t: ck.plant_feet(a, rest_ankles), skip=(ck.JAW_BONE,))
    tris = {o.name: ck.tri_count(o) for o in obs}
    print(f'[{name}] triangles: {tris} total {sum(tris.values())}')
    objs = [ao] + obs
    os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
    ck.export_glb(os.path.join(ROOT, 'public/assets/models', glb), objs)
    ck.export_fbx_unreal(os.path.join(ROOT, f'art/export/unreal/SK_{name}.fbx'), objs)
    return ao, tris


def previews(name, height, flags):
    if 'no-previews' in flags:
        return
    bpy.context.scene.frame_set(0)
    dist = 1.62 * height + 0.15
    ck.render_turnaround(height * 0.5, height, os.path.join(ROOT, f'art/previews/SK_{name}'), dist=dist, res=(512, 512))


def head_previews(name, H, flags):
    if 'no-previews' in flags:
        return
    bpy.context.scene.frame_set(0)
    zc = (H.chin + H.crown) / 2 - 0.01
    ck.render_turnaround(zc, 0.3, os.path.join(ROOT, f'art/previews/SK_{name}_head'), dist=0.62, res=(512, 512), views=[('front', 0), ('threequarter', 35)])


def save_blend(name, img):
    img.filepath = f'//../textures/T_{name}_D.png'
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, f'art/source/SK_{name}.blend'), relative_remap=True)
    print(f'[{name}] done')
