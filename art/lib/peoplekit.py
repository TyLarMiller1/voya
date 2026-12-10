"""
peoplekit: the one people kit, on top of charkit. Every human in the demo except Leah
(her own script, the reference) and the eater (build_suited_figure.py, which takes its
chest CRT from here) is built with it: Peter, Dana, Milo, June (build_peter/dana/milo/
june.py), Okoye old and young (build_okoye.py), Leah's parents (build_parents.py),
Leah at nine (build_leah_young.py) and the street's citizens (build_citizens.py). The
character scripts are data: proportions, clothes, palettes, takes.

One of everything (art/README.md "People kit"):
  - `Head`: Leah's head (art/build_leah.py: 16 columns dense across the face, 17 rings on
    the features, radial feature displacements) re-proportioned by ONE remap, a
    piecewise-linear map of Leah's heights to the character's (`zmap` knots: chin, lips,
    nose base, eyes, brow and crown marks, or a scale about the eyes with `Head.scaled`)
    plus width curves over Leah's normalised height, feature and nose multipliers. Every
    position the kit and the scripts give in "Leah space" (hair-card heights, the glasses,
    a curtain of hair) goes through the same map (`Head.Z`, `Head.W`), and the face is
    painted in Leah's coordinates through its inverse, so paint and sculpt agree.
  - `build_head`: the loft split at the lips for the `jaw` bone with a mouth slot behind
    (charkit.jaw_weight / mouth_slot), ears, upper eyelids on their own bones.
  - hair: `hair_shell` (+ `strand` cards, `lock` tails) and `hair_style` (crop / short /
    long with a curtain to the shoulders, Leah-space cards), `glasses`.
  - bodies: one `skeleton(J, H)` (UE Mannequin names + eyelid_upper_l/r + jaw), one
    `torso_w` weight scheme, `torso` / `panel` / `arm` / `forearm` / `leg` / `hand` /
    `boot` lofts on the joints J; `BodySpec` turns a few landmarks into J and the ring
    tables (the P.1/P.2 cast and the citizens describe bodies that way).
  - the distortion suit: ONE CRT housing (`crt`, section `CITIZEN_CRT`, `suit_crt` for
    the Halcyon chest/back units the citizens, Peter's family, Okoye and the eater wear),
    ONE screen builder (`screen_mesh` / `suit_screen`: meshes named `screen_front` /
    `screen_back`, UV 0..1, the runtime's static; optional `screenGain` extra), the
    citizen harness (`suit`: webbing, buckle, cinch), stickers, housing paint.
  - paint: `paint_face` (Leah's recipe with a palette), `paint_hair_shell`,
    `paint_ears_lids`, cloth patterns, `paint_housing`, `paint_webbing`, stickers.
  - takes: `idle` / `standing_idle` (breath, weight shift, blinks; the jaw left free),
    `Take` + `finish` (AO bake, rig, A-pose rebind, every take keyed, hidden-face cull,
    GLB + FBX with each take read back, previews, the deterministic .blend).

Take naming (other scripts rely on it; keep it): every take is an action named
`A_<Anim>_<Take>` (`<Anim>` = the character's name, or the shared `Citizen` for the
citizen variants); the idle is `A_<Anim>_Idle` and comes first. In the FBX each action
is one take of exactly that name (`export_fbx_takes`, checked by `assert_takes`); the
GLB carries each as an animation clip of that name (`BaseScene.playIdle(obj, name)`).
Add a take with `finish(..., takes=[Take('SitStep', 4.0, pose_fn)])`; pose_fn(t) returns
(rotations, translations[, scales]) like charkit.key_idle's, built from `stand_rots`.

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
# atlas layout (256-px units; a cast atlas is painted at 512 px: regions marked 2x are
# painted at twice the density, the rest at 256 and doubled; the shipped texture is
# downsampled to 256 by charkit.Painter.save, the 512 source kept in textures/hires/)
# ---------------------------------------------------------------------------

# the kit's own regions (every character: head family, hands, boots, caps)
R_HAIRSHELL = (0, 128, 64, 186)   # 2x (its crown cap is the top strip)
R_HAIRCAP = (0, 180, 64, 186)
R_HAIR_LOCK = (48, 186, 64, 192)
R_HAIR = (64, 128, 80, 160)       # tails, buns, curtains along their length
R_SKIN = (80, 128, 96, 160)       # hands (fingers in 4-px columns, the thumb below)
R_BOOT = (64, 160, 96, 184)
R_BOOT_CAP = (64, 160, 72, 168)
R_SHAFT = (64, 184, 96, 192)
R_SOLE = (64, 192, 96, 200)
R_CAP = (0, 192, 32, 224)         # plain dark: caps, insides
R_EAR = (32, 192, 64, 224)        # 2x
R_EAR_CAP = (34, 194, 40, 200)
R_LID = (32, 224, 48, 232)        # 2x
R_MOUTH = (48, 232, 56, 240)
R_HEAD = (128, 128, 256, 256)     # 2x
R_HEAD_CAP = (128, 250, 256, 256)

# garment layout A (Peter's family, the citizens)
R_TOP = (0, 0, 128, 128)          # the main garment round the torso
R_SLEEVE = (128, 0, 192, 96)
R_COLLAR = (128, 96, 192, 128)
R_A = (192, 0, 256, 64)           # a second garment (hoodie band, apron, skirt)
R_STRAP = (192, 64, 256, 96)      # suit webbing
R_METAL = (192, 96, 224, 112)
R_LANYARD = (192, 112, 224, 128)
R_BADGE = (224, 96, 256, 128)     # 2x
R_B = (0, 186, 48, 192)           # a thin strip (a cuff, a band)
R_PANTS = (96, 128, 128, 192)
R_STICKERS = (0, 224, 32, 256)    # 2x: four 16-px stickers (star, dinosaur, sun, heart)
R_SMALL = (56, 232, 64, 256)      # bobbles, buttons
R_HOUSING = (64, 200, 128, 256)   # 2x

# garment layout B (the P.1/P.2 cast: Okoye, the parents, Leah at nine)
R_TORSO = R_TOP
R_LEG = (192, 0, 256, 96)
R_RIG_A = (128, 96, 192, 128)     # a housing's sides / an apron
R_RIG_B = (192, 96, 256, 128)     # a housing's front bezel
R_RIG_BACK = (128, 96, 144, 104)  # a housing's back plate
R_MISC = (96, 128, 128, 192)      # swatches, 8x8 each (see swatch())
R_BELT = (64, 200, 96, 224)       # belts / webbing along their length
R_TAPE = (64, 224, 96, 240)
R_EXTRA = (96, 192, 128, 256)     # per-character (an apron's pocket, a label)

STICKER = {  # u0, v0, u1, v1 inside R_STICKERS
    'star': (0.0, 0.5, 0.5, 1.0), 'dino': (0.5, 0.5, 1.0, 1.0),
    'sun': (0.0, 0.0, 0.5, 0.5), 'heart': (0.5, 0.0, 1.0, 0.5),
}


def sub(r, u0, v0, u1, v1):
    """A sub-rectangle of a region (fractions)."""
    x0, y0, x1, y1 = r
    return (x0 + (x1 - x0) * u0, y0 + (y1 - y0) * v0, x0 + (x1 - x0) * u1, y0 + (y1 - y0) * v1)


def swatch(k):
    """One of the 32 8x8 solid swatches in R_MISC (k = 0..31, 4 across, 8 up)."""
    x0, y0 = R_MISC[0] + 8 * (k % 4), R_MISC[1] + 8 * (k // 4)
    return (x0 + 2, y0 + 2, x0 + 6, y0 + 6)


def R2(r):
    """A 256-px region in the 512-px atlas."""
    return tuple(2 * v for v in r)


def _interp(x, xs, ys):
    """Piecewise-linear, clamped at the ends."""
    if x <= xs[0]:
        return ys[0]
    for i in range(1, len(xs)):
        if x <= xs[i]:
            t = (x - xs[i - 1]) / (xs[i] - xs[i - 1])
            return ys[i - 1] + (ys[i] - ys[i - 1]) * t
    return ys[-1]


def _interp_ext(x, xs, ys):
    """Piecewise-linear, extended along the end segments."""
    if x <= xs[1]:
        i = 1
    elif x >= xs[-2]:
        i = len(xs) - 1
    else:
        i = next(k for k in range(1, len(xs)) if x <= xs[k])
    t = (x - xs[i - 1]) / (xs[i] - xs[i - 1])
    return ys[i - 1] + (ys[i] - ys[i - 1]) * t


interp = _interp

# ---------------------------------------------------------------------------
# the reference head (Leah's, art/build_leah.py), in "Leah space"
# ---------------------------------------------------------------------------

# 18 columns round the head: dense across the face (the nose has its own ridge between
# the +-6 degree columns, so its bridge, sides and tip are modelled planes that hold a
# silhouette in profile), sparse round the back of the skull
COLS = [180, 150, 118, 88, 62, 42, 26, 12, 6, 0, -6, -12, -26, -42, -62, -88, -118, -150]
NCOL = len(COLS)
COL_ANG = COLS + [-180]


def _u_density(a, base=0.35, s=42.0):
    """The head's u (round the head) as the integral of a texel density over the column angle:
    the face (|a| < ~45 degrees) gets about three times the back of the skull's density."""
    return base * a + s * math.sqrt(math.pi) / 2 * math.erf(a / s)


# u of each column (and the seam at -180): the UV layout the loft, the hair shell and every
# painter share (np.interp(u, U_COLS, COL_ANG) is a texel's column angle)
U_COLS = [(_u_density(180) - _u_density(a)) / (_u_density(180) - _u_density(-180)) for a in COL_ANG]
# v up the head, by Leah height: the neck (under collars) is squeezed, the face from the
# chin to the hairline gets 70 % of the region (the shipped texture is 128 px for the whole
# head; this puts ~90 x 90 texels on the face)
HEAD_VZ = [1.380, 1.470, 1.499, 1.655, 1.690]
HEAD_VV = [0.0, 0.08, 0.15, 0.86, 0.94]


def head_v(zl):
    """Leah height -> the head region's v (piecewise linear, extended past the ends)."""
    return _interp_ext(zl, HEAD_VZ, HEAD_VV)


def head_z_np(v):
    """The head region's v (numpy) -> Leah height (the inverse of head_v)."""
    v = np.asarray(v, np.float64)
    z = np.interp(v, HEAD_VV, HEAD_VZ)
    s0 = (HEAD_VZ[1] - HEAD_VZ[0]) / (HEAD_VV[1] - HEAD_VV[0])
    s1 = (HEAD_VZ[-1] - HEAD_VZ[-2]) / (HEAD_VV[-1] - HEAD_VV[-2])
    z = np.where(v < HEAD_VV[0], HEAD_VZ[0] + (v - HEAD_VV[0]) * s0, z)
    z = np.where(v > HEAD_VV[-1], HEAD_VZ[-1] + (v - HEAD_VV[-1]) * s1, z)
    return z.astype(np.float32)


def col_angle_np(u):
    """The head region's u (numpy) -> column angle (degrees)."""
    return np.interp(u, U_COLS, COL_ANG).astype(np.float32)
L_CY = -0.012
L_ROWS = [  # z, centre y, half-width, front depth, back depth, front squareness
    (1.380, 0.004, 0.045, 0.044, 0.046, 2.0),
    (1.440, 0.000, 0.042, 0.042, 0.044, 2.0),
    (1.470, -0.004, 0.044, 0.050, 0.046, 2.0),
    (1.487, -0.010, 0.046, 0.062, 0.050, 1.7),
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
L_CHIN, L_CROWN = 1.499, 1.6825
L_H = L_CROWN - L_CHIN
L_LIPS, L_NOSE, L_EYE, L_BROW = 1.524, 1.546, 1.5805, 1.593
L_MARK_Z = [L_CHIN, L_LIPS, L_NOSE, L_EYE, L_BROW, L_CROWN]
L_MARKS = [(z - L_CHIN) / L_H for z in L_MARK_Z]
# features: name, angle, z, angle sigma, z sigma, radial metres (mirrored left/right);
# the last three are 0 unless a character asks for them (amplitude in metres in `feat`)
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
    ('chin', 0, 1.499, 20, 0.007, 0.009),  # a broad point (ART r7 #5: sigma 11 made a 3 mm wedge, a ridge down the chin)
    ('jawangle', 100, 1.506, 12, 0.008, 0.006),
    ('temples', 62, 1.608, 10, 0.012, -0.003),
    ('cheeks', 42, 1.545, 14, 0.010, 0.0),      # a child's round cheeks
    ('beard', 0, 1.505, 70, 0.020, 0.0),        # a beard's volume over chin and jaw
    ('moustache', 0, 1.540, 16, 0.003, 0.0),
]
OPTIONAL_FEATURES = ('cheeks', 'beard', 'moustache')
L_NOSE_Z = [1.530, 1.536, 1.546, 1.556, 1.568, 1.580, 1.592, 1.604]
L_NOSE_D = [0.0, 0.002, 0.012, 0.022, 0.014, 0.007, 0.002, 0.0]
L_HAIRLINE_A = [0, 12, 26, 42, 62, 88, 118, 150, 180]
L_HAIRLINE_Z = [1.641, 1.642, 1.637, 1.627, 1.603, 1.588, 1.548, 1.505, 1.493]


def rows_with(rows, extra):
    """L_ROWS with more rows at the Leah heights `extra`, each interpolated between its neighbours."""
    if not extra:
        return list(rows)
    zs = [r[0] for r in rows]
    out = list(rows)
    for z in extra:
        if any(abs(z - r[0]) < 1e-4 for r in out) or abs(z - L_LIPS) < 2e-3 or not (zs[0] < z < zs[-1]):
            raise ValueError(f'[peoplekit] extra head row {z} clashes with a row, the lips or the ends')
        out.append(tuple([z] + [_interp(z, zs, [r[k] for r in rows]) for k in range(1, 6)]))
    return sorted(out, key=lambda r: r[0])


class Head:
    """
    A head re-proportioned from Leah's by one remap.

    Vertical: `zmap` [(leah_z, world_z)] knots, piecewise linear and extended along the end
    segments; by default built from chin/crown (world z of the chin's point and the skull's
    top), `marks` (normalised heights, 0 chin .. 1 crown, of [chin, lips, nose base, eyes,
    brow, crown]; Leah's by default) and `neck_len` (the slope under the chin).
    Plan: half-width / front / back depth x `sx` x the curves rx/rf/rb ([(t, k)] over Leah's
    normalised height t, negative down the neck); `sq` adds front squareness; the rows'
    centre line moves by `cy_scale` (default the vertical scale) about `cy`.
    Features: `feat` {name: amplitude multiplier} (or metres for cheeks/beard/moustache),
    evaluated in Leah space; `nose` scales the nose profile, `nose_w` its width; `eye` the
    eye's width (painted eye and lids), `eye_h` its height (default eye), `eye_a` its angle;
    `ear` the ears; `hairline` Leah-space hairline heights at L_HAIRLINE_A (default Leah's).
    """

    def __init__(self, chin=None, crown=None, cy=-0.012, marks=None, neck_len=1.0, sx=1.0, rx=None, rf=None, rb=None, sq=None,
                 feat=None, nose=1.0, nose_w=1.0, eye=1.0, eye_h=None, ear=1.0, eye_a=26.0, lid_open=0.16, zmap=None,
                 cy_scale=None, hairline=None, extra_rows=()):
        if zmap is None:
            H = crown - chin
            m = list(marks or L_MARKS)
            zmap = [(L_CHIN - 1.0, chin - neck_len)] + [(zl, chin + t * H) for zl, t in zip(L_MARK_Z, m)] + \
                   [(L_CROWN + 1.0, crown + H / L_H)]
        self.zmap = list(zmap)
        self._zl = [k[0] for k in self.zmap]
        self._zw = [k[1] for k in self.zmap]
        self.cy = cy
        self.chin, self.crown = self.Z(L_CHIN), self.Z(L_CROWN)
        self.H = self.crown - self.chin
        self.vs = self.H / L_H
        self.cy_scale = self.vs if cy_scale is None else cy_scale
        self.sx = sx
        self.c_rx, self.c_rf, self.c_rb, self.c_sq = rx, rf, rb, sq
        self.feat = feat or {}
        unknown = set(self.feat) - {f[0] for f in L_FEATURES}
        if unknown:
            raise ValueError(f'[peoplekit] unknown head features {sorted(unknown)}')
        self.nose, self.nose_w, self.eye, self.ear = nose, nose_w, eye, ear
        self.eye_h = eye if eye_h is None else eye_h
        self.eye_a = eye_a
        self.lid_open = lid_open
        self.hairline_z = list(hairline or L_HAIRLINE_Z)
        # extra_rows: more loops at these Leah-space heights (the rows' values interpolated from
        # L_ROWS), for a head whose jaw line is seen in profile (ART r6 #2: Okoye's jaw read as a
        # faceted block with one loop between the neck and the chin). Never at the lips' row.
        self.rows = [self._row(r) for r in rows_with(L_ROWS, extra_rows)]
        amps = []
        for n, a, z, sa, sz, amp in L_FEATURES:
            k = self.feat.get(n, 0.0) if n in OPTIONAL_FEATURES else amp * self.feat.get(n, 1.0)
            if n == 'nostrils':
                sa = sa * nose_w
            if k:
                amps.append((a, z, sa, sz, k * sx))
        self.features = amps
        self.skull_c = Vector((0, cy, self.Z(1.58)))
        self.crown_pt = Vector((0, cy + 0.016 * self.cy_scale, self.crown))
        self.eye_z = self.Z(L_EYE)
        self.lips_z = self.Z(L_LIPS)
        self.v0 = self.rows[0][0]
        self.v1 = self.crown + 0.0075 * self.vs

    @classmethod
    def scaled(cls, s=1.0, eye=L_EYE, y0=0.0, cz=1.0, fz=1.0, crown_z=1.0, jaw_w=1.0, cheek_w=1.0, neck_w=1.0, jaw_sq=0.0,
               eye_w=11.5, eye_h=1.0, nose=1.0, **kw):
        """
        A head scaled about the eyes: uniform scale s, the eyes at world z `eye`, the face
        below them `fz` and the cranium above `cz` times taller (`crown_z` more above the
        brow: a child's taller cranium), y0 the world y of Leah's y = 0; jaw_w / cheek_w /
        neck_w widen the jaw, cheeks and neck, jaw_sq squares the jaw; eye_w is the eye's
        half-width in degrees (Leah 11.5), eye_h its height multiplier.
        """
        e0 = 0.06
        zmap = [(L_EYE - 1.0, eye - fz * s), (L_EYE, eye), (L_EYE + e0, eye + e0 * cz * s),
                (L_EYE + e0 + 1.0, eye + e0 * cz * s + cz * crown_z * s)]
        c_rx, c_rf, c_sq = [], [], []
        for z, *_ in L_ROWS:
            jaw = 1.0 - smooth(1.50, 1.56, z)
            chk = math.exp(-((z - 1.545) / 0.02) ** 2)
            m = 1.0 + (jaw_w - 1.0) * jaw * smooth(1.43, 1.47, z) + (cheek_w - 1.0) * chk
            nk = 1.0 + (neck_w - 1.0) * (1.0 - smooth(1.455, 1.49, z))
            t = (z - L_CHIN) / L_H
            c_rx.append((t, m * nk))
            c_rf.append((t, nk))
            c_sq.append((t, jaw_sq * jaw))
        return cls(zmap=zmap, cy=y0 + L_CY * s, cy_scale=s, sx=s, rx=c_rx, rf=c_rf, rb=c_rf, sq=c_sq,
                   nose=nose * s, eye=eye_w / 11.5, eye_h=eye_h, **kw)

    # -- the remap ------------------------------------------------------------
    def Z(self, zl):
        """Leah's height zl -> this head's height."""
        return _interp_ext(zl, self._zl, self._zw)

    def Zinv(self, z):
        return _interp_ext(z, self._zw, self._zl)

    def Zinv_np(self, z):
        """This head's heights (numpy) -> Leah's (for painting in Leah's coordinates)."""
        z = np.asarray(z, np.float64)
        out = np.interp(z, self._zw, self._zl)
        lo = z < self._zw[1]
        hi = z > self._zw[-2]
        s0 = (self._zl[1] - self._zl[0]) / (self._zw[1] - self._zw[0])
        s1 = (self._zl[-1] - self._zl[-2]) / (self._zw[-1] - self._zw[-2])
        out = np.where(lo, self._zl[1] + (z - self._zw[1]) * s0, out)
        out = np.where(hi, self._zl[-2] + (z - self._zw[-2]) * s1, out)
        return out.astype(np.float32)

    def W(self, p):
        """A Leah-space point -> the world (plan x by sx, the centre line by cy_scale, z by Z)."""
        p = Vector(p)
        return Vector((p.x * self.sx, self.cy + (p.y - L_CY) * self.cy_scale, self.Z(p.z)))

    def slope(self, zl):
        """dZ/dz at Leah's height zl (the local vertical scale)."""
        return (self.Z(zl + 0.002) - self.Z(zl - 0.002)) / 0.004

    @staticmethod
    def _curve(c, t, default):
        if not c:
            return default
        return _interp(t, [p[0] for p in c], [p[1] for p in c])

    def _row(self, r):
        z, cy, rx, rf, rb, sq = r
        t = (z - L_CHIN) / L_H
        return (self.Z(z), self.cy + (cy - L_CY) * self.cy_scale,
                rx * self.sx * self._curve(self.c_rx, t, 1.0),
                rf * self.sx * self._curve(self.c_rf, t, 1.0),
                rb * self.sx * self._curve(self.c_rb, t, 1.0),
                sq + self._curve(self.c_sq, t, 0.0))

    def row_params(self, z):
        zs = [r[0] for r in self.rows]
        return [_interp(z, zs, [r[k] for r in self.rows]) for k in range(1, 6)]

    def disp(self, a, z):
        """The features' radial displacement at angle a, world height z (evaluated in Leah space)."""
        zl = self.Zinv(z)
        d = 0.0
        aa = abs(a)
        for a0, z0, sa, sz, amp in self.features:
            d += amp * math.exp(-((aa - a0) / sa) ** 2 - ((zl - z0) / sz) ** 2)
        d += _interp(zl, L_NOSE_Z, L_NOSE_D) * self.nose * math.exp(-(a / (6.0 * self.nose_w)) ** 2)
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
        """The head's surface at angle a (0 = the front, + = the character's left), world z, plus `out` metres in plan."""
        cy = self.row_params(z)[0]
        x, f = self.xf(a, z)
        L = math.hypot(x, f) or 1.0
        return Vector((x + x / L * out, cy - (f + f / L * out), z))

    def shell_pt(self, a, z, off):
        p = self.pt(a, z)
        return p + (p - self.skull_c).normalized() * off

    def hairline(self, a):
        """World z of the hairline at column angle a."""
        return self.Z(_interp(abs(a), L_HAIRLINE_A, self.hairline_z))

    leah_hairline = hairline

    def hv(self, z):
        """World z on the head -> its v in the head region (head_v, in Leah space)."""
        return head_v(self.Zinv(z))

    # -- bones --------------------------------------------------------------
    def lid_rows(self):
        return [self.Z(L_EYE + (zl - L_EYE) * self.eye_h) for zl in (1.5868, 1.5818, 1.5766)]

    def lid_bone(self):
        top = self.lid_rows()[0]
        p = self.pt(self.eye_a, top, 0.004)
        return ('eyelid_upper_l', 'head', tuple(p), tuple(p - Vector((0, 0, 0.012 * self.vs * self.eye_h))), 0)

    # the expression bones (charkit.FACE_BONES): Leah-space spots and their weight falloffs
    BROW_AT = (14.0, 1.5925)       # the inner brow (column angle, Leah z)
    BROW_FALL = (13.0, 0.0075)     # half-widths of its weight (degrees, metres)
    CORNER_AT = (12.5, L_LIPS)     # the mouth's corner
    CORNER_FALL = (8.5, 0.0055)

    def face_bones(self):
        """brow_l and lip_corner_l (mirrored by skeleton()): short bones on the surface, parent head, pointing out of the face."""
        out = []
        for name, (a, zl) in (('brow_l', self.BROW_AT), ('lip_corner_l', self.CORNER_AT)):
            p = self.pt(a, self.Z(zl), -0.004 * self.vs)
            out.append((name, 'head', tuple(p), tuple(p + Vector((0, -0.012 * self.vs, 0))), 0))
        return out

    def face_weights(self, p):
        """{bone: weight} of the expression bones at a head vertex p (world), by its column angle and Leah height."""
        a = math.degrees(math.atan2(p.x, -(p.y - self.cy)))
        zl = self.Zinv(p.z)
        side = 'l' if a >= 0 else 'r'
        aa = abs(a)
        w = {}
        for name, (a0, z0), (sa, sz), peak in (('brow_', self.BROW_AT, self.BROW_FALL, 1.0), ('lip_corner_', self.CORNER_AT, self.CORNER_FALL, 0.9)):
            k = peak * math.exp(-((aa - a0) / sa) ** 2 - ((zl - z0) / sz) ** 2)
            if aa < 3.0:  # the centre line is shared by both sides: half each
                k *= 0.5
                if k > 0.02:
                    w[name + ('r' if side == 'l' else 'l')] = k
            if k > 0.02:
                w[name + side] = k
        return w

    def jaw(self):
        hinge = self.W((0.0, L_CY + 0.008, 1.556))
        chin = self.pt(0, self.chin) + Vector((0, 0.008, 0.004)) * self.vs
        return ck.jaw_bone(tuple(hinge), chin)


def build_head(b, H, neck_bone='neck_01', head_uv=R_HEAD, cap_uv=R_HEAD_CAP, ears=True, ear_uv=R_EAR, ear_cap=R_EAR_CAP, mouth_uv=R_MOUTH):
    """The head loft (split at the lips for the jaw, with the mouth slot), ears and eyelids."""
    zN, zJ = H.Z(1.44), H.Z(1.48)
    neck_w = lambda p: {neck_bone: 1.0}  # noqa: E731
    jaw_w = lambda p: {neck_bone: 0.4, 'head': 0.6}  # noqa: E731
    head_w = lambda p: {'head': 1.0}  # noqa: E731
    u_list = U_COLS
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
    f_skin = b.mark()[1]
    low = b.loft(rings[:k + 1], head_uv, v_list=vl[:k + 1], u_list=u_list)
    up = b.loft([upper] + rings[k + 1:], head_uv, cap_end=True, cap_point=H.crown_pt, v_list=vl[k:], u_list=u_list, cap_rect=cap_uv)
    b.keep_smooth(f_skin)  # the skin is one smooth surface: no hard edge down the nose and chin (ART r7 #5)
    # the expression bones take their share of the face (both split rings at the lips get the
    # same corner weight, so the mouth's line moves as one); the slot below stays head/jaw
    for ring in low + up:
        for vid in ring:
            fw = H.face_weights(b.co[vid])
            if fw:
                tot = sum(fw.values())
                keep = max(0.0, 1.0 - tot)
                w0 = b.w[vid]
                s0 = sum(w0.values()) or 1.0
                b.w[vid] = {k: v / s0 * keep for k, v in w0.items()}
                b.w[vid].update(fw)
    mcols = [COLS.index(a) for a in (26, 12, 6, 0, -6, -12, -26)]
    H.mouth_inner = list(ck.mouth_slot(b, up[0], low[-1], mcols, Vector((0, H.cy + 0.01 * H.vs, z_l)), mouth_uv, depth=0.011 * H.vs).values())

    if ears:
        m0 = b.mark()
        e = H.ear * H.sx
        prof_ear = [(0.0, 0.009), (0.007, 0.006), (0.014, -0.004), (0.011, -0.011), (0.004, -0.007), (-0.003, 0.002)]
        ear = []
        z_mid = H.Z(1.571)
        for zl, kk in ((1.547, 0.45), (1.562, 0.92), (1.584, 0.95), (1.597, 0.45)):
            zc = H.Z(1.571 + (zl - 1.571) * H.ear)
            hx = H.xf(90, zc)[0]
            tilt = (zc - z_mid) * 0.25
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


# ---------------------------------------------------------------------------
# hair
# ---------------------------------------------------------------------------

# metres a crop shell keeps clear of the skull above its hairline ring (hair_style 'crop')
CROP_MIN = 0.0034
# metres the hair shell's lowest ring sits under the skin (hair_shell)
HAIR_SKIRT = 0.0015


def hair_shell(b, H, hairline, top, off, s_list=(0.0, 0.12, 0.3, 0.55, 0.8, 0.96), uv=R_HAIRSHELL, cap_uv=R_HAIRCAP, crown_lift=0.0055, w=None):
    """
    A hair shell from `hairline(a)` (world z per column angle) up to `top`, offset
    `off(a, s)` metres off the skull (s = 0 at the hairline, 1 at the top), capped at
    the crown. UV: u round the head (the same columns as the face), v up.
    """
    w = w or (lambda p: {'head': 1.0})
    u_list = U_COLS
    hr = []
    for s in s_list:
        pts = []
        for a in COLS:
            h = hairline(a)
            # the lowest ring is skirted SKIRT into the scalp (ART r10 #2): the shell grows out of
            # the skin along the hairline, so the vertex snap can never open a crack under its lip
            o = -HAIR_SKIRT * H.sx if s == s_list[0] else off(a, s)
            p = H.shell_pt(a, h + (top - h) * s, o)
            pts.append((p.x, -p.y, p.z))
        hr.append(Ring((0, 0, 0), pts, w))
    return b.loft(hr, uv, cap_end=True, cap_point=H.crown_pt + Vector((0, 0, crown_lift)), v_list=[s * 0.88 for s in s_list], u_list=u_list, cap_rect=cap_uv)


R_HAIR_CARD = (24, 140, 40, 170)  # inside the shell region round the front: strands match the shell


def strand(b, H, pts, width, thick=0.0012, uv=R_HAIR_CARD, w=None, flat=True):
    """
    A strand card over the head: pts [(angle, z, out)] (world z). flat: a single-sided strip
    facing out from the skull (2 triangles a segment, UVs on the shell's own texels so it
    matches); else a thin ribbon box.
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


def hair_style(b, H, hair):
    """
    A styled head of hair from a dict (heights in Leah space, offsets in Leah's metres):
    style 'crop' (a tight shell, receding temples), 'short' (a shell with combed locks and
    fringe cards) or 'long' (the shell plus a curtain to the shoulders); top (Leah z of the
    shell's top), thick, part (a column angle grooved in), locks (the combed ridges), cards
    [[(angle, z, out)...]] strand ribbons, card_w; for 'long': span, length (see curtain()).
    """
    style = hair.get('style', 'short')
    top = H.Z(hair.get('top', 1.681))
    thick = hair.get('thick', 1.0)
    part = hair.get('part', None)
    S = (0.0, 0.12, 0.35, 0.68, 0.94)

    def off(a, s):
        if style == 'crop':
            o = _interp(s, [0.0, 0.15, 0.5, 1.0], [0.0012, 0.0032, 0.0042, 0.0040]) * thick
            if 70 < abs(a) < 130:
                o *= 0.8
            if s > 0.0:
                # ART r10 #2: a thin crop (old Okoye, 0.62) let the skull's loft rows between the
                # shell's rings poke through at the back of the head (dark scalp diamonds); the
                # shell keeps CROP_MIN clear of the skull above its hairline ring
                o = max(o, CROP_MIN * smooth(0.0, 0.15, s))
            return o * H.sx
        o = _interp(s, [0.0, 0.12, 0.3, 0.55, 0.8, 1.0], [0.0006, 0.0035, 0.0065, 0.0075, 0.007, 0.006]) * thick
        if style == 'short' and 70 < abs(a) < 130:
            o *= 1.0 - 0.35 * (1.0 - smooth(0.2, 0.5, s))
        if style == 'long' and abs(a) > 60:
            o *= 1.0 - 0.3 * (1.0 - smooth(0.2, 0.6, s))  # the curtain takes over lower down
        if part is not None and a == part and 0.1 < s < 0.6:
            o -= 0.002
        if abs(a) >= 42 and s >= 0.12 and a in COLS:
            o += (0.0012 if (COLS.index(a) % 2) else -0.0008) * hair.get('locks', 1.0)
        return o * H.sx

    hair_shell(b, H, H.hairline, top, off, s_list=S, crown_lift=max(0.0035 + 0.002 * thick, 0.0035 + CROP_MIN if style == 'crop' else 0.0) * H.vs)
    head_w = {'head': 1.0}
    for pts in hair.get('cards', []):
        path = [tuple(H.pt(a, H.Z(z), o * H.sx)) for a, z, o in pts]
        nrm = [tuple((Vector(p) - H.skull_c).normalized()) for p in path]
        b.ribbon(path, nrm, hair.get('card_w', 0.0055) * H.sx, 0.0012, lambda p: head_w, R_HAIR_LOCK, smooth=True)
    if style == 'long':
        curtain(b, H, hair)


# metres the curtain's inner surface sits inside the head down to the jaw (curtain)
CURTAIN_HUG = 0.002


def curtain(b, H, hair):
    """
    Loose hair hanging to the shoulders: a thick crescent (outer and inner surface, so it
    never shows a hole from below) from round the back of the skull down past the jaw, the
    ears covered, the ends lifted off the shoulders a little and uneven. span: degrees from
    the front where the hair falls past the cheek; length: Leah z of the ends at the back.
    """
    span = hair.get('span', 104)
    length = hair.get('length', 1.40)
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
            p = H.pt(a, H.Z(zc))
            rel = Vector((p.x, p.y - H.cy, 0))
            r0 = rel.length
            dirn = rel.normalized()
            widen = 0.0 if zz >= 1.50 else (1.50 - zz) * 0.18
            ro = r0 + (out + widen + 0.002 * math.sin(k * 1.7 + li)) * H.sx
            ri = ro - (0.007 + 0.004 * li / len(levels)) * H.sx
            if zz >= 1.50:
                # ART r10 #2: down the head the inner surface lies on (a little inside) the skull,
                # so there is no air gap between the hair and the cheek or the side of the head to
                # see the room through (a black crack in a close-up); below the jaw it hangs free
                ri = min(ri, r0 - CURTAIN_HUG * H.sx)
            zw = H.Z(zz)
            pts.append(Vector((dirn.x * ro, H.cy + dirn.y * ro, zw)))
            inner.append(Vector((dirn.x * ri, H.cy + dirn.y * ri, zw)))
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
    orient(b, f0, len(b.faces), f0, lambda c: Vector((c.x, c.y - H.cy, 0)))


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


def glasses(b, H, drop=0.006, cord=True, uv_frame=None, uv_cord=None):
    """Reading glasses low on the nose: two rims, a bridge, the arms to the ears; a cord round the back of the neck (Leah space, mapped)."""
    hw = lambda p: {'head': 1.0}  # noqa: E731
    uv_frame = uv_frame or swatch(0)
    uv_cord = uv_cord or swatch(1)
    sx = H.sx
    rims = []
    for s in (1, -1):
        c = H.pt(s * (H.eye_a - 1), H.Z(L_EYE - drop), 0.0) + Vector((0, -0.013 * sx, 0))
        hwid, hh = 0.0175 * sx, 0.0105 * H.slope(L_EYE)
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
            b.face(q, [b.uv(uv_frame, 0, 0), b.uv(uv_frame, 1, 0), b.uv(uv_frame, 1, 1), b.uv(uv_frame, 0, 1)], False)
        rims.append(c)
    l, r = rims
    b.ribbon([tuple(Vector((l.x - hwid, l.y, l.z + 0.003))), tuple(Vector((0, l.y - 0.003, l.z + 0.005))), tuple(Vector((r.x + hwid, r.y, r.z + 0.003)))],
             [(0, 0, 1)] * 3, 0.003, 0.002, hw, uv_frame)
    ends = []
    for s, c in ((1, l), (-1, r)):
        hx = H.xf(90 * s, H.Z(1.585))[0]
        yb = H.W((0, L_CY, 0)).y
        p0 = Vector((c.x + s * hwid, c.y, c.z + 0.004))
        p1 = Vector((hx + s * 0.004, yb - 0.035 * sx, H.Z(1.5835)))
        p2 = Vector((hx + s * 0.003, yb - 0.002 * sx, H.Z(1.582)))
        p3 = Vector((hx - s * 0.002, yb + 0.012 * sx, H.Z(1.570)))
        b.ribbon([tuple(p0), tuple(p1), tuple(p2), tuple(p3)], [(s, 0, 0)] * 4, 0.003, 0.0018, hw, uv_frame)
        ends.append(p3)
    if cord:
        # the cord: from each arm's end down behind the ears and round the nape
        el, er = ends
        path = [el, H.W((0.045, L_CY + 0.052, 1.50)), H.W((0, L_CY + 0.066, 1.449)), H.W((-0.045, L_CY + 0.052, 1.50)), er]
        nrm = [((p - Vector((0, H.cy, p.z))).normalized()) for p in path]
        z50 = H.Z(1.50)
        b.ribbon([tuple(p) for p in path], [tuple(n) for n in nrm], 0.0022, 0.0018,
                 lambda p: {'head': 1.0} if p.z > z50 else {'head': 0.5, 'neck_01': 0.5}, uv_cord, caps=False)


# ---------------------------------------------------------------------------
# bodies: joints, skeleton, skin weights, lofts
# ---------------------------------------------------------------------------

def skeleton(J, H):
    """
    Bones (UE Mannequin names, left side mirrored) from joints:
      J: pelvis, s1, s2, s3, neck, head (z); clav (x, y, z: clavicle inner head);
      shoulder, elbow, wrist, hand_tip, hip, knee, ankle, ball, toe (x, y, z, left side).
    Plus eyelid_upper_l/r, the expression bones brow_l/r and lip_corner_l/r (charkit.FACE_BONES)
    and the jaw from the Head.
    """
    v = lambda k: tuple(J[k])  # noqa: E731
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
        *H.face_bones(),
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
    """A 16-sided loft of (z, rx, rf, rb, sq) rings; mod(z) -> prof modifier; y0 or (z)->y shifts the centre."""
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
    layout placed on this skeleton: r = dict(cap, sh, up, [up2,] el, fa, wr) radii (ra, rf, rb).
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


def hand(b, J, s=1.0, fat=1.0, turn=40, curl=1.0, spread=1.0, uv=R_SKIN, side_w='hand_l', down=(0.02, -0.10, -1.0)):
    """Leah's bare hand (charkit.hand: palm, four curled fingers, a split thumb) scaled by s; fat thickens, curl bends, spread splays the fingers."""
    ck.hand(b, tuple(Vector(J['wrist']) + Vector((0, 0, 0.004 * s))), down, turn,
            palm=[(0.000 * s, 0.0095 * s * fat, 0.019 * s), (0.030 * s, 0.0110 * s * fat, 0.033 * s), (0.064 * s, 0.0105 * s * fat, 0.036 * s), (0.084 * s, 0.0090 * s * fat, 0.033 * s)],
            fingers=[(-0.023 * s * spread, 0.056 * s, 0.0082 * s * fat, 0.55 * curl), (-0.008 * s * spread, 0.062 * s, 0.0086 * s * fat, 0.6 * curl),
                     (0.007 * s * spread, 0.058 * s, 0.0083 * s * fat, 0.66 * curl), (0.021 * s * spread, 0.046 * s, 0.0072 * s * fat, 0.72 * curl)],
            thumb=[(0.020 * s, 0.026 * s, 0.006 * s, 0.0105 * s * fat), (0.040 * s, 0.037 * s, 0.013 * s, 0.0088 * s * fat), (0.060 * s, 0.040 * s, 0.018 * s, 0.0072 * s * fat), (0.075 * s, 0.038 * s, 0.020 * s, 0.0055 * s * fat)],
            w={side_w: 1.0}, uv_palm=uv, uv_finger=lambda k: (uv[0] + 4 * k, uv[1], uv[0] + 3 + 4 * k, uv[1] + 14), uv_thumb=(uv[0], uv[1] + 16, uv[0] + 8, uv[1] + 24))


def boot(b, J, s=1.0, w=1.0, shaft_h=1.0, sole=0.014, heel=0.026, splay=8, toe=1.0, shaft_w=1.0, shaft_top=None, light=False):
    """
    Leah's ankle boot (charkit.boot) scaled: s length, w width, shaft_h the shaft's height (a
    sneaker ~0.45); or a low shoe: shaft_top (metres, before s) gives a three-ring shaft
    ending there. light drops two rings off the upper (a slipper, a sock). Returns the
    shaft's top height.
    """
    A = J['ankle']
    if shaft_top is not None:
        sh = [(0.035, 0.040, 0.048, 0.046), (0.068, 0.036, 0.040, 0.040), (shaft_top, 0.039, 0.042, 0.043)]
        shaft = [(z * s, rx * w * s * shaft_w, rf * w * s * shaft_w, rb * w * s * shaft_w) for z, rx, rf, rb in sh]
        zt = shaft_top * s
    else:
        sh = [(0.035, 0.040, 0.048, 0.046), (0.072, 0.035, 0.039, 0.039), (0.110, 0.038, 0.041, 0.042), (0.160, 0.042, 0.045, 0.045)]
        zt = 0.160 * shaft_h * s
        shaft = []
        for z, rx, rf, rb in sh:
            zz = 0.035 * s + (z - 0.035) * s * shaft_h if shaft_h < 1 else z * s * shaft_h
            shaft.append((zz, rx * w * s * shaft_w, rf * w * s * shaft_w, rb * w * s * shaft_w))
    up = [(-0.068, 0.029, 0.074), (-0.050, 0.036, 0.090), (0.000, 0.039, 0.084), (0.050, 0.041, 0.060), (0.092, 0.040, 0.046), (0.128, 0.033, 0.037), (0.150, 0.021, 0.027)]
    if light:
        up = [up[0], up[2], up[3], up[5], up[6]]
    upper = [(yf * s * (toe if yf > 0 else 1.0), hw * w * s, hh * s) for yf, hw, hh in up]
    ck.boot(b, (A[0], A[1] + 0.004 * s), splay, upper=upper, shaft=shaft,
            uv_upper=R_BOOT, uv_shaft=R_SHAFT, uv_sole=R_SOLE, uv_cap=R_BOOT_CAP,
            w_foot={'foot_l': 1.0}, w_ball={'ball_l': 1.0},
            w_shaft=lambda z: {'foot_l': 0.7, 'calf_l': 0.3} if z < 0.09 * s else {'calf_l': 0.6, 'foot_l': 0.4},
            sole=sole * s, heel=heel * s, ball_from=0.06 * s, toe_spring=0.005 * s)
    return zt


class BodySpec:
    """
    A body from a few landmarks (metres, world): shoulder z and half-width (sw), chest /
    waist / hip / seat sections (z, half-width, front, back), crotch, knee, ankle; arm
    joints from elbow_z / wrist_z and their outward offsets; limb radii; belly and stoop.
    Adult defaults are Leah's proportions (1.68 m) scaled by k; a child overrides them.
    `joints(H)` gives the skeleton's J, `torso_rows` the trunk's rings; body_torso / body_arm /
    body_hand / body_leg / body_shoe build on it.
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
        unknown = set(kw) - set(self.__dict__)
        if unknown:
            raise ValueError(f'[peoplekit] unknown BodySpec keys {sorted(unknown)}')
        self.__dict__.update(kw)

    # arm joints (left)
    def shoulder_joint(self):
        return Vector((self.sw - 0.002, 0.0, self.shoulder_z - 0.005))

    def elbow(self):
        return Vector((self.sw + self.elbow_dx, 0.004, self.elbow_z))

    def wrist(self):
        return Vector((self.sw + self.wrist_dx, -0.045 * self.k, self.wrist_z))

    def joints(self, H):
        k, sz = self.k, self.shoulder_z
        pel = self.hip[0] - 0.03 * k
        wr = self.wrist()
        hand_dir = Vector((0.01, -0.06, -1.0)).normalized()
        return dict(
            pelvis=pel, s1=pel + 0.09 * k, s2=self.waist[0] + 0.02 * k, s3=self.chest[0] - 0.03 * k,
            neck=sz + 0.03, head=H.Z(1.50), clav=(0.02, -0.01, sz),
            shoulder=tuple(self.shoulder_joint()), elbow=tuple(self.elbow()), wrist=tuple(wr),
            hand_tip=tuple(wr + hand_dir * 0.16 * self.hand_s),
            hip=(self.hip_x, 0, self.crotch + 0.09 * k), knee=(self.hip_x + 0.003, -0.004, self.knee_z),
            ankle=(self.foot_x, 0.012, self.ankle_z), ball=(self.foot_x + 0.004, -0.09 * k, 0.022),
            toe=(self.foot_x + 0.006, -0.15 * k, 0.022),
        )

    def torso_rows(self, hem=None, flare=0.0, extra_rows=()):
        """The trunk's rings (z, rx, rf, rb, sq) bottom up, crotch to collar; hem=(z, step): a garment's hem lip, flared."""
        sz, sw = self.shoulder_z, self.sw
        cr = self.crotch
        rows = [
            (cr - 0.005, self.seat[1] * 0.70, self.seat[2] * 0.65, self.seat[3] * 0.65, 2.0),
            (cr + 0.03, self.seat[1] * 0.93, self.seat[2] * 0.95, self.seat[3] * 0.97, 2.1),
            (self.seat[0],) + tuple(self.seat[1:]) + (2.2,),
            (self.hip[0],) + tuple(self.hip[1:]) + (2.2,),
        ]
        wz = self.waist[0]
        rows.append((wz, self.waist[1], self.waist[2] + self.belly, self.waist[3], 2.2))
        rows.append(((wz + self.chest[0]) / 2, (self.waist[1] + self.chest[1]) / 2, (self.waist[2] + self.chest[2]) / 2 + self.belly * 0.6, (self.waist[3] + self.chest[3]) / 2, 2.2))
        rows.append((self.chest[0], self.chest[1], self.chest[2] + self.belly * 0.15, self.chest[3], 2.2))
        rows.append((sz - 0.048, sw * 1.0, self.chest[2] * 0.97, self.chest[3] * 1.02, 2.1))
        # Phase 8 (less boxy, the owner's playtest): the shoulder line carried out square to the
        # deltoid before it turns up into the trapezius (it sloped off from the chest like a bottle)
        rows.append((sz - 0.014, sw * 0.985, self.chest[2] * 0.94, self.chest[3] * 0.99, 2.1))
        rows.append((sz + 0.012, sw * 0.89, self.chest[2] * 0.84, self.chest[3] * 0.90, 2.0))
        rows.append((sz + 0.032, sw * 0.63, self.chest[2] * 0.68, self.chest[3] * 0.73, 1.9))
        rows.append((sz + 0.050, self.neck_r * 1.12, self.neck_r * 1.05, self.neck_r * 1.12, 2.0))
        rows += list(extra_rows)
        rows.sort(key=lambda r: r[0])
        if hem is not None:
            hz, step = hem
            rx, rf, rb = (_interp(hz, [r[0] for r in rows], [r[i] for r in rows]) for i in (1, 2, 3))
            rows = [r for r in rows if abs(r[0] - hz) > 0.025]
            rows.append((hz - 0.002, rx * (1 - step), rf * (1 - step), rb * (1 - step), 2.2))
            rows.append((hz, rx * (1 + flare), rf * (1 + flare), rb * (1 + flare), 2.2))
            rows.sort(key=lambda r: r[0])
        return rows

    def torso_mod(self, front_open=0.0):
        sz = self.shoulder_z

        def mod(z):
            def m(j, t, x, y):
                if front_open and j == 8 and z < sz - 0.02:
                    y += front_open
                if self.stoop and sz - 0.06 <= z <= sz + 0.04 and y < 0:
                    y -= self.stoop * 0.5
                if self.stoop and sz - 0.08 <= z <= sz + 0.05 and y > 0:
                    y += self.stoop
                return x, y
            return m
        return mod


def body_torso(b, B, J, hem=None, flare=0.0, front_open=0.0, uv=R_TORSO, extra_rows=()):
    """The trunk of a BodySpec body (16 sides, capped under the crotch). Returns (z0, z1)."""
    rows = B.torso_rows(hem, flare, extra_rows)
    z0, z1 = rows[0][0], rows[-1][0]
    torso(b, rows, uv, J, mod=B.torso_mod(front_open), cap_start=True, cap_point=(Vector((0, 0.0, z0 + 0.02)), None),
          cap_rect=R_CAP, v_list=[(r[0] - z0) / (z1 - z0) for r in rows])
    return z0, z1


def body_arm(b, B, J=None, uv=R_SLEEVE, cuff=0.006, puff=1.0):
    """A BodySpec body's left sleeve (the caller mirrors): shoulder cap, a soft elbow, the cuff turned in at the wrist."""
    sj, el, wr = B.shoulder_joint(), B.elbow(), B.wrist()
    sz = B.shoulder_z
    pts = [
        (Vector((B.sw * 0.78, 0.0, sz - 0.015)), B.arm_r * 0.9, {'clavicle_l': 0.5, 'upperarm_l': 0.5}),
        # Phase 8 (less boxy): a deltoid over the joint, the upper arm tapering to the elbow, the
        # forearm's belly under it, then the wrist (the sleeve was one even tube)
        (Vector((sj.x + 0.003, -0.002, sz - 0.030)), B.arm_r * 1.27 * puff, {'upperarm_l': 0.85, 'clavicle_l': 0.15}),
        (sj.lerp(el, 0.3) + Vector((0.006, 0, 0)), B.arm_r * 1.14 * puff, {'upperarm_l': 1.0}),
        (sj.lerp(el, 0.72) + Vector((0.004, 0, 0)), B.arm_r * 1.0, {'upperarm_l': 1.0}),
        (el, B.arm_r * 0.95, {'upperarm_l': 0.5, 'lowerarm_l': 0.5}),
        (el.lerp(wr, 0.38), B.fore_r * 1.11, {'lowerarm_l': 1.0}),
        (wr + Vector((0, 0, 0.008)), B.fore_r * 1.0 + cuff, {'lowerarm_l': 0.8, 'hand_l': 0.2}),
        (wr + Vector((0, 0, 0.016)), B.wrist_r, {'lowerarm_l': 0.8, 'hand_l': 0.2}),
    ]
    rs = []
    for i, (c, r, w) in enumerate(pts):
        j0, j1 = max(i - 1, 0), min(i + 1, len(pts) - 2)
        d = pts[j1][0] - pts[j0][0] if i < len(pts) - 1 else pts[-2][0] - pts[-3][0]
        a, bb = frame_for(d, FRONT)
        rs.append(Ring(c, prof(8, r, r * 1.06, r * 1.08, 2.2), w, a, bb))
    return b.loft(rs, uv, v_range=(1.0, 0.04))


def body_hand(b, B, J, turn=40, curl=1.0, spread=1.0, fat=1.0):
    """A BodySpec body's left hand (hand(), sized by B.hand_s)."""
    return hand(b, J, s=B.hand_s, fat=fat, turn=turn, curl=curl, spread=spread)


def body_leg(b, B, J=None, uv=R_LEG, hem_bunch=1.0, flare=1.0, top=None, hem=None):
    """A BodySpec body's left trouser leg (the caller mirrors), from inside the trunk down onto the shoe, the hem turned in."""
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
    return b.loft([Ring(c, prof(10, ra, rf, rb, 2.0), w) for c, ra, rf, rb, w in p], uv, v_range=(1.0, 0.0))


def body_shoe(b, B, J, scale=1.0, shaft_top=0.10, heel=0.024, sole=0.014, width=1.0, light=False):
    """A BodySpec body's left shoe: boot() as a low shoe (a three-ring shaft ending at shaft_top), `light` a slipper or a sock."""
    return boot(b, J, s=scale, w=width, shaft_top=shaft_top, heel=heel, sole=sole, light=light)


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


# ---------------------------------------------------------------------------
# the distortion suit: one CRT housing, one screen, the citizen harness
# ---------------------------------------------------------------------------

# The Halcyon suit unit's section (the eater's, the citizens', Peter's family's): rings from
# the tube's tapered back to the bezel lip and the recessed glass, as fractions of the unit's
# depth, width and height; the chamfer as a fraction of the width. UV v per ring.
CITIZEN_CRT = [(0.000, 0.75, 0.742, 0.075), (0.39, 0.925, 0.919, 0.075), (0.943, 1.0, 1.0, 0.055),
               (1.0, 1.0, 1.0, 0.055), (1.0, 0.8375, 0.79, 0.030), (0.929, 0.8375, 0.79, 0.030)]
CITIZEN_CRT_V = [0.0, 0.28, 0.6, 0.65, 0.86, 0.95]
GLASS = (0.8375, 0.79)  # the glass's share of the unit's width and height
# A suit unit is a tube TV, never a plank: at least this share of its bezel width deep
# (a 0.36 m chest unit is 0.18 m deep, its tube's bell tapering back to the chest). Every
# suit_crt is deepened to it (crt_depth); scripts that place parts off the depth use it too.
CRT_DEPTH = 0.5


# Phase 8, the setting year: the prologue is 1999 (jury-rigged tube sets: crt()), everything
# from 1.1 on is 2017, where a Halcyon suit unit is a manufactured flat panel: a slim slab
# (PANEL_DEPTH x its width deep, at least PANEL_MIN), a thin bezel with a chin under the glass
# (the maker's mark and the power LED on it), a moulded back, a power button on the flank and
# two strap lugs on the top edge. suit_crt / suit / suit_spec / crt_depth take `era` (default
# SUIT_ERA); era 1999 still builds the Halcyon tube unit (CITIZEN_CRT).
SUIT_ERA = 2017
PANEL_DEPTH = 0.085
PANEL_MIN = 0.026
PANEL_GLASS = (0.93, 0.835)   # the glass's share of the panel's width and height
PANEL_GLASS_UP = 0.036        # the glass sits this share of the height above centre: the chin
PANEL_V = [0.0, 0.28, 0.65, 0.86, 0.95]  # ring v's on paint_housing's bands (back, flank, bezel, recess)
# u round a panel's 8-point ring (bottom, chamfer, right, chamfer, top, chamfer, left, chamfer):
# the bottom edge takes half the atlas region's width, so the chin can carry the wordmark
PANEL_U = [0.0, 0.5, 0.515, 0.635, 0.65, 0.85, 0.865, 0.985, 1.0]


def flat_era(era=None):
    return (era or SUIT_ERA) >= 2017


def crt_depth(w, depth, era=None):
    """The depth a suit unit `w` wide is built at: a 2017 panel's slab (PANEL_DEPTH x w), or the tube's `depth` (CRT_DEPTH x w if that is deeper)."""
    if flat_era(era):
        return max(PANEL_MIN, PANEL_DEPTH * w)
    return max(depth, CRT_DEPTH * w)


def glass_share(era=None):
    """(w, h) share of a unit's face its glass takes: PANEL_GLASS for a 2017 panel, GLASS for a tube."""
    return PANEL_GLASS if flat_era(era) else GLASS


def fit_strap(path, front=None, back=None):
    """
    A hand-laid strap path (points (x, y, z), front unit at -Y) pulled in onto slim panels:
    no point further out than the middle of the front unit's slab (or the back unit's), so a
    path drawn for a deep tube housing does not bridge the air in front of a 2017 panel.
    """
    lo = (front.front - front.d * (front.depth * 0.5)).y if front is not None else -1e9
    hi = (back.front - back.d * (back.depth * 0.5)).y if back is not None else 1e9
    return [(p[0], min(max(p[1], lo), hi), p[2]) for p in path]


class CRT:
    """Where a housing's front is: centre of the bezel's front plane, d out of the screen, a across (the glass's +u), up."""

    def __init__(self, front, d, a, up, glass_w, glass_h, scale=1.0):
        self.front, self.d, self.a, self.up = Vector(front), Vector(d), Vector(a), Vector(up)
        self.glass_w, self.glass_h, self.scale = glass_w, glass_h, scale
        self.flat = False        # a 2017 flat panel (suit_screen: flat glass, a shallow recess)
        self.glass_up = 0.0      # the glass centre's offset along `up` from `front` (a panel's chin)
        self.depth = 0.0


def tv_frame(zc, y_back, tilt_deg=0.0, x0=0.0):
    """Axes of a TV worn on the chest: origin on the chest at (x0, y_back, zc), d = out of the screen (-Y, tilted)."""
    R = Matrix.Rotation(math.radians(tilt_deg), 3, 'X')
    d = R @ Vector((0, -1, 0))
    up = R @ Vector((0, 0, 1))
    a = up.cross(d).normalized()
    return Vector((x0, y_back, zc)), d, a, up


def crt(b, origin, d, a, up, spec, w, uv_side, uv_back, glass=None):
    """
    A tube TV housing, the one builder for every set and suit unit: spec = [(distance from
    the back along d, width, height, chamfer[, offset along a[, v]])] from the tube's narrow
    back to the bezel's front face, then the screen recess. Flat-shaded, the back capped.
    Returns a CRT at the last ring (the recessed glass plane) with glass = (w, h).
    """
    rings = []
    vl = []
    for i, row in enumerate(spec):
        df, ww, hh, c = row[:4]
        dx = row[4] if len(row) > 4 else 0.0
        v = row[5] if len(row) > 5 else i / (len(spec) - 1)
        cen = origin + d * df + a * dx
        rings.append(Ring(cen, rect(ww, hh, c), w, a, up))
        vl.append(v)
    b.loft(rings, uv_side, cap_start=True, smooth=False, v_list=vl, cap_rect=uv_back)
    last = spec[-1]
    face = origin + d * last[0] + a * (last[4] if len(last) > 4 else 0.0)
    gw, gh = glass or (last[1], last[2])
    return CRT(face, d, a, up, gw, gh)


def suit_crt(b, sign, w, h, depth, zc, f0, uv=R_HOUSING, uv_back=None, bone='spine_03', knob=True, switch=False, xc=0.0, tilt=0.0,
             weights=None, knob_uv=None, era=None, lugs=True):
    """
    A Halcyon suit unit on the chest (sign 1, facing -Y) or the back (sign -1): w x h at the
    bezel, its back plate f0 from the body's axis, tilted `tilt` degrees (top out). Era 2017
    (the default, SUIT_ERA): a slim flat panel (crt_depth: `depth` is ignored), a thin bezel
    with a chin, a power button on its flank (`knob`) and two strap lugs on its top edge
    (`lugs`). Era 1999: the tube unit (CITIZEN_CRT) `depth` deep with a control knob (and
    the eater's power `switch`) on the bezel's bottom rail. Returns the CRT (its `front` is
    the bezel's front plane; `suit_screen` puts the glass in it).
    """
    flat = flat_era(era)
    depth = crt_depth(w, depth, era)
    R = Matrix.Rotation(math.radians(tilt * sign), 3, 'X')
    d = R @ Vector((0, -sign, 0))
    up = R @ UP
    a = up.cross(d).normalized()
    wt = weights or {bone: 1.0}
    s = w / 0.40
    origin = Vector((xc, 0, zc)) + Vector((0, -sign, 0)) * f0
    back_uv = uv_back or sub(uv, 0.0, 0.0, 0.25, 0.2)
    k_uv = knob_uv or ((200, 72, 208, 80) if uv == R_HOUSING else R_METAL)
    rot = Matrix((a, -d, up)).transposed()
    front = origin + d * depth  # the bezel's front plane (the glass sits a little behind it)
    if flat:
        gw, gh = w * PANEL_GLASS[0], h * PANEL_GLASS[1]
        gup = h * PANEL_GLASS_UP
        c = 0.030 * w
        rows = [  # distance along d, width, height, chamfer, offset along up
            (0.0, w * 0.84, h * 0.80, c * 1.6, 0.0),
            (depth * 0.50, w, h, c, 0.0),
            (depth, w, h, c, 0.0),
            (depth, gw, gh, c * 0.35, gup),
            (depth - 0.004 * s, gw, gh, c * 0.35, gup),
        ]
        rings = [Ring(origin + d * df + up * du, rect(ww, hh, cc), wt, a, up) for df, ww, hh, cc, du in rows]
        b.loft(rings, uv, cap_start=True, smooth=False, v_list=PANEL_V, u_list=PANEL_U, cap_rect=back_uv)
        unit = CRT(front, d, a, up, gw, gh)
        unit.flat, unit.glass_up = True, gup
        if knob:  # the power button, on the wearer's left flank near the bottom
            b.box(front - d * (depth * 0.5) + a * (w / 2 + 0.002) - up * (0.30 * h), (0.006, depth * 0.42, 0.034 * s), wt, k_uv, rot=rot)
        if lugs:  # where the harness clips on: two moulded lugs on the top edge
            for sx in (-1, 1):
                b.box(front - d * (depth * 0.5) + a * (sx * 0.27 * w) + up * (h / 2 + 0.005), (0.058 * s, depth * 0.72, 0.012), wt, k_uv, rot=rot)
    else:
        spec = [(df * depth, w * fw, h * fh, c * w, 0.0, v) for (df, fw, fh, c), v in zip(CITIZEN_CRT, CITIZEN_CRT_V)]
        unit = crt(b, origin, d, a, up, spec, wt, uv, back_uv, glass=(w * GLASS[0], h * GLASS[1]))
        if knob:
            b.box(front + d * 0.007 + a * (0.135 * s) - up * (0.44 * h), (0.026 * s, 0.014, 0.022 * s), wt, k_uv, rot=rot)
        if switch:
            b.box(front + d * 0.004 - a * (0.1 * s) - up * (0.44 * h), (0.04 * s, 0.008, 0.012 * s), wt, k_uv, rot=rot)
    unit.front = front
    unit.scale = s
    unit.depth = depth
    return unit


def screen_mesh(name, centre, d, a, up, W, H, bulge, bone='spine_03', nx=4, ny=3, gain=None):
    """
    The glass, the one screen builder: an nx x ny grid domed `bulge` outward, UV 0..1 (u along
    a, v along up: the runtime maps the static onto it), a white `Col` layer, its own object
    named for the runtime (`screen_front` / `screen_back`); gain sets the `screenGain` extra
    (dimmed static, no halo: the kids' screens indoors).
    """
    bb = ck.Builder()
    ids = []
    w = {bone: 1.0}
    for iy in range(ny + 1):
        row = []
        for ix in range(nx + 1):
            u, v = ix / nx, iy / ny
            x, y = (u - 0.5) * W, (v - 0.5) * H
            bul = bulge * (1 - (2 * u - 1) ** 2 * 0.7) * (1 - (2 * v - 1) ** 2 * 0.7)
            p = Vector(centre) + a * x + up * y + d * bul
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
    ca = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    for dd in ca.data:
        dd.color = (1, 1, 1, 1)
    if gain is not None:
        ob['screenGain'] = gain  # glTF extras -> userData.screenGain
    return ob


def suit_screen(name, unit, inset=0.010, bulge=0.008, bone='spine_03', nx=4, ny=3, gain=None):
    """
    The glass of a suit unit: in its bezel, `inset` (x the unit's scale) behind the front plane, domed `bulge`.
    A 2017 panel's glass (unit.flat) is flat, one quad, 3 mm behind the bezel, over the chin.
    """
    s = unit.scale
    if unit.flat:
        return screen_mesh(name, unit.front + unit.up * unit.glass_up - unit.d * (0.003 * s), unit.d, unit.a, unit.up,
                           unit.glass_w, unit.glass_h, 0.0, bone=bone, nx=1, ny=1, gain=gain)
    return screen_mesh(name, unit.front - unit.d * (inset * s), unit.d, unit.a, unit.up, unit.glass_w, unit.glass_h, bulge * s,
                       bone=bone, nx=nx, ny=ny, gain=gain)


def sticker(b, centre, normal, size, kind, rot_deg=0.0, w=None, lift=0.0015):
    """A sticker decal: an octagon `size` metres across on a surface, facing `normal`, UV on the sticker sheet."""
    n = Vector(normal).normalized()
    a, bb = frame_for(n, UP)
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
    A citizen's distortion suit sized by S (dict): chest unit zc_f, f0_f, wf, hf, df; back
    unit zc_b, f0_b, wb, hb, db; `strap` (a left shoulder strap path, front box top -> over
    the shoulder -> back box top; mirrored), `strap_w` its width, `side` (a left side strap
    path, optional), `cinch` (z0, z1, rx, rf, rb) a strap round the torso; knob, tilt;
    atlas overrides for a character whose layout differs: uv_housing, uv_housing_back,
    uv_strap, uv_metal, knob_uv. Body-material parts; returns the two CRTs (suit_screen() makes the glass). S['df'] /
    S['db'] are set to the built depth (crt_depth), so stickers placed from S sit on it;
    S['era'] (default SUIT_ERA: 2017 flat panels) picks the unit; the strap path is pulled in
    onto the units (fit_strap); S['lugs'] adds the panels' strap lugs (off by default: the
    strap's own end sits on the top edge, and the triangles go to the hands).
    """
    era = S.get('era')
    S['df'], S['db'] = crt_depth(S['wf'], S['df'], era), crt_depth(S['wb'], S['db'], era)
    uv_h, uv_hb = S.get('uv_housing', R_HOUSING), S.get('uv_housing_back')
    uv_s, uv_m = S.get('uv_strap', R_STRAP), S.get('uv_metal', R_METAL)
    front = suit_crt(b, 1, S['wf'], S['hf'], S['df'], S['zc_f'], S['f0_f'], uv=uv_h, uv_back=uv_hb, knob=S.get('knob', True),
                     tilt=S.get('tilt', 0.0), knob_uv=S.get('knob_uv'), era=era, lugs=S.get('lugs', False))
    back = suit_crt(b, -1, S['wb'], S['hb'], S['db'], S['zc_b'], S['f0_b'], uv=uv_h, uv_back=uv_hb, knob=False, knob_uv=S.get('knob_uv'), era=era,
                    lugs=S.get('lugs', False))
    S['strap'] = fit_strap(S['strap'], front, back)
    hi = S['strap'][3][2] - 0.04

    def strap_w(p):
        if p.z > hi and abs(p.x) > 0.05:
            return wsum({'spine_03': 0.6}, sided('clavicle', 0.4, p))
        return {'spine_03': 1.0}
    m0 = b.mark()
    path = S['strap']
    nrm = strap_normals(path, (0, 0, S['zc_f'] + 0.03))
    b.ribbon(path, nrm, S.get('strap_w', 0.042), S.get('strap_t', 0.007), strap_w, uv_s)
    k = S.get('strap_w', 0.042) / 0.042
    buckle(b, path[2], path[3], Vector(nrm[2]) + Vector(nrm[3]), (0.054 * k, 0.034 * k, 0.008), strap_w, uv=uv_m)
    if S.get('side'):
        b.ribbon(S['side'], [(1, -0.4, 0.05)] * len(S['side']), 0.03 * k, 0.006, lambda p: {'spine_03': 1.0}, uv_s)
    b.mirror_from(*m0)
    if S.get('cinch'):
        z0, z1, rx, rf, rb = S['cinch']
        cw = lambda p: {'spine_02': 0.5, 'spine_03': 0.5}  # noqa: E731
        o = prof(16, rx + 0.008, rf + 0.008, rb + 0.008, 2.3)
        i = prof(16, rx, rf, rb, 2.3)
        b.loft([Ring((0, 0, z0), o, cw), Ring((0, 0, z1), o, cw), Ring((0, 0, z1), i, cw), Ring((0, 0, z0), i, cw), Ring((0, 0, z0), o, cw)],
               uv_s, v_list=[0.1, 0.9, 1.0, 1.0, 0.0], smooth=False)
        b.box((-(rx + 0.0), -rf * 0.55, (z0 + z1) / 2), (0.012, 0.05 * k, (z1 - z0) * 1.3), cw, uv_m, rot=Matrix.Rotation(math.radians(-38), 3, 'Z'))
    return front, back


def torso_surface_y(rows, x, z, side=1):
    """The y of a BodySpec torso's surface (front side 1, back -1) at (x, z), from its ring table (superellipse rings)."""
    zs = [r[0] for r in rows]
    rx, rf, rb, sq = (_interp(z, zs, [r[i] for r in rows]) for i in (1, 2, 3, 4))
    t = min(0.999, abs(x) / rx)
    r = rf if side > 0 else rb
    e = sq if side > 0 else 2.0
    return -side * r * (1.0 - t ** e) ** (1.0 / e)


def suit_spec(B, front=(0.36, 0.27, 0.125), back=(0.32, 0.24, 0.105), zc_f=None, zc_b=None, gap=0.012, strap_x=0.62, strap_w=0.042,
              cinch=True, tilt=4.0, knob=True, rows=None, era=None):
    """
    The Halcyon suit sized to a BodySpec body (its garment's ring table `rows`, default
    B.torso_rows()): the chest unit front (w, h, depth) centred zc_f (default: its top 12 mm over the
    shoulder line, as Peter's), the back unit, `gap` off the garment, the shoulder straps at strap_x of the
    shoulder's half-width, a cinch strap under the chest unit. Returns the dict suit() takes.
    """
    rows = rows or B.torso_rows()
    front = (front[0], front[1], crt_depth(front[0], front[2], era))
    back = (back[0], back[1], crt_depth(back[0], back[2], era))
    zf = zc_f if zc_f is not None else B.shoulder_z + 0.012 - front[1] / 2
    zb = zc_b if zc_b is not None else B.shoulder_z + 0.022 - back[1] / 2
    sz = B.shoulder_z
    f0_f = max(-torso_surface_y(rows, 0.0, z, 1) for z in (zf - front[1] / 2, zf, zf + front[1] / 2)) + gap
    f0_b = max(-torso_surface_y(rows, 0.0, z, -1) * -1 for z in (zb - back[1] / 2, zb, zb + back[1] / 2)) + gap
    x = strap_x * B.sw
    top_f, top_b = zf + front[1] / 2, zb + back[1] / 2
    over = max(r[0] for r in rows if r[1] >= x * 1.02) + 0.006
    pts = [(x, -(f0_f + front[2] * 0.2), top_f + 0.004)]  # off the housing's back half: no strap bridging the air
    for z in (top_f + 0.03, (top_f + sz) / 2 + 0.015, sz - 0.01):
        z = min(z, over - 0.012)
        pts.append((x + 0.002, torso_surface_y(rows, x, z, 1) - 0.007, z))
    pts.append((x + 0.004, 0.0, over + 0.007))
    for z in (sz - 0.005, (top_b + sz) / 2 + 0.01):
        z = min(z, over - 0.012)
        pts.append((x + 0.002, torso_surface_y(rows, x, z, -1) + 0.007, z))
    pts.append((x, f0_b + back[2] * 0.2, top_b + 0.004))
    S = dict(zc_f=zf, f0_f=f0_f, wf=front[0], hf=front[1], df=front[2], zc_b=zb, f0_b=f0_b, wb=back[0], hb=back[1], db=back[2],
             strap=pts, strap_w=strap_w, knob=knob, tilt=tilt)
    if era is not None:
        S['era'] = era
    if cinch:
        z0 = zf - front[1] / 2 - 0.045
        zs = [r[0] for r in rows]
        rx, rf, rb = (_interp(z0, zs, [r[i] for r in rows]) for i in (1, 2, 3))
        S['cinch'] = (z0, z0 + 0.036, rx + 0.004, rf + 0.004, rb + 0.004)
    return S


def chin_size(S):
    """The widest sticker a 2017 panel's chin takes (metres): the chin's height less a margin."""
    return S['hf'] * (0.5 - PANEL_GLASS[1] / 2 - PANEL_GLASS_UP) - 0.004


def housing_sticker_spots(S, front, back):
    """
    Places a sticker can sit on the suit: (centre, normal) by name (front/back: the CRTs, or
    their bezel distances). On a 2017 panel the bezel is too thin for a sticker: the corner,
    flank and top spots are on the glass's corners and edges (the kids' stickers go over the
    picture), `chin`, `chin_l`, `chin_r`, `b_chin_r` on the chin (at most `chin_size(S)` across).
    """
    flat = flat_era(S.get('era'))
    front = front.front.y * -1 if isinstance(front, CRT) else front
    back = back.front.y if isinstance(back, CRT) else back
    zf, wf, hf = S['zc_f'], S['wf'], S['hf']
    zb, wb, hb = S['zc_b'], S['wb'], S['hb']
    bez = (wf - wf * 0.8375) / 4
    if flat:
        ch = chin_size(S) / 2 + 0.003
        chb = ch * hb / hf
        gz0 = zf + hf * (PANEL_GLASS_UP - PANEL_GLASS[1] / 2)   # the chest glass's bottom edge
        gb0 = zb + hb * (PANEL_GLASS_UP - PANEL_GLASS[1] / 2)
        xi, xb = wf / 2 - bez * 2.0, wb / 2 - bez * 2.0
        return {
            'f_tl': (Vector((xi, -front, zf + hf / 2 - bez * 2.0)), (0, -1, 0)),
            'f_tr': (Vector((-xi, -front, zf + hf / 2 - bez * 2.0)), (0, -1, 0)),
            'f_bl': (Vector((xi, -front, gz0 + bez * 1.6)), (0, -1, 0)),
            'f_br': (Vector((-xi, -front, gz0 + bez * 1.6)), (0, -1, 0)),
            'flank_l': (Vector((xi + bez * 0.4, -front, zf + 0.004)), (0, -1, 0)),
            'flank_r': (Vector((-(xi + bez * 0.4), -front, zf + 0.012)), (0, -1, 0)),
            'top': (Vector((0.01, back, zb + hb / 2 - bez * 2.2)), (0, 1, 0)),
            'b_tl': (Vector((-xb, back, zb + hb / 2 - bez * 2.0)), (0, 1, 0)),
            'b_br': (Vector((xb, back, gb0 + bez * 1.6)), (0, 1, 0)),
            'chin': (Vector((0.0, -front, zf - hf / 2 + ch)), (0, -1, 0)),
            'chin_l': (Vector((wf * 0.40, -front, zf - hf / 2 + ch)), (0, -1, 0)),
            'chin_r': (Vector((-wf * 0.40, -front, zf - hf / 2 + ch)), (0, -1, 0)),
            'b_chin_r': (Vector((wb * 0.40, back, zb - hb / 2 + chb)), (0, 1, 0)),
        }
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


def strap_normals(path, centre):
    return [tuple((Vector(p) - Vector(centre)).normalized()) for p in path]


def buckle(b, p0, p1, n, size, w, uv=R_METAL):
    p0, p1, n = Vector(p0), Vector(p1), Vector(n).normalized()
    t = (p1 - p0).normalized()
    sdv = t.cross(n).normalized()
    R = Matrix((sdv, t, n)).transposed()
    b.box((p0 + p1) / 2 + n * size[2], size, w, uv, rot=R)


# ---------------------------------------------------------------------------
# paint (numpy, rows bottom-up)
# ---------------------------------------------------------------------------

def hexa(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], np.float32)


def gauss(x, x0, sx, y, y0, sy):
    return np.exp(-((x - x0) / sx) ** 2 - ((y - y0) / sy) ** 2)


def mix(reg, mask, col, k=1.0):
    m = (np.clip(mask, 0, 1) * k)[..., None]
    reg[:] = reg * (1 - m) + hexa(col) * m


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


FACE_DEFAULT = dict(
    skin='#9c7a66', side_dark=0.46, jaw_shade=0.25, neck_shade=0.86, under_jaw=0.20, sockets=0.28, temples=0.14, hollows=0.18,
    folds=0.10, nose_shade=1.0, under_eye=('#6e5258', 0.30), nose=('#a86452', 0.25), cheek=('#9c6456', 0.12), blush=None,
    nostril='#4a2e26', nose_w=1.0, lip_up='#8e564e', lip_lo='#9a6259', lip_hi='#a0726a', lip_line='#3a221e', lip_line_k=0.85,
    lip_k=0.68, lip_w=1.0, lip_up_h=0.0, lip_lo_h=0.0, mouth_down=1.0,
    iris='#3d2b20', iris_ring='#241812', iris_r=4.6, white='#b4a698', lash='#21140e', crease=0.72, rim=('#8e5a54', 0.55),
    brow='#33221a', brow_w=1.0, brow_k=0.9, brow_lift=1.0, brow_z=0.0, eye_w=None, eye_h=None,
    stubble=None, beard=None, freckles=0.0, smile_lines=0.0, forehead_lines=0.0, age=0.0,
    hair='#312a27', hairline_soft=0.003,
    planes=0.0, bands=0.0, catch='#d6cec4', catch_k=0.8, catch_size=1.0, hairline_fuzz=0.0,
    warm_shadow=0.0, mottle=0.0,
)


# Face expressions (ART r9 #2: the emotional close-ups cut on faces that gave them nothing):
# PS1-style texture swaps. Each is a set of paint_face offsets in Leah space (metres of
# Leah height; strengths 0..1); `save_expressions` paints every one as a whole variant atlas,
# T_<Name>_<Expr>_D.png (the neutral face is the character's own T_<Name>_D), and the runtime
# (src/scenes/shared/faceExpressions.ts) swaps the head material's map. Unreal: the same PNGs
# as a texture parameter (FaceTexture) on MI_<Name>, set by the Level Sequence per beat (or a
# 4-frame flipbook), with the lid cue (`LIDS`) on the eyelid bones.
#   brow_in / brow_out: the inner / outer end of each brow up (+) or down (-)
#   knit: the inner brows drawn together (vertical lines between them, the heads closer)
#   worry: forehead lines raised in the middle (the grief "omega")
#   open: the painted eye's opening x (the upper edge); low: the lower lid's edge up (+) / down (-)
#   droop: the outer upper lid hooded down over the eye (sadness)
#   curve: the mouth's corners up (+) or down (-); wide: the mouth's width x; part: lips parted
#   cheek: the cheeks lifted (apples lit, the nasolabial folds and crow's feet in); rims: red-rimmed eyes
#   roll: the eyes rolled back (0..1): iris, pupil and catchlight slide up under the upper lid,
#         the whites fill the opening (2.7's soul pull: `rolled`, painted for Leah only)
FACE_EXPRESSIONS = {
    'neutral': {},
    'sad': dict(brow_in=0.0044, brow_out=-0.0014, knit=0.8, worry=0.6, open=0.84, droop=0.0012, curve=-1.5, rims=0.6, chin=0.6),
    'smile': dict(brow_in=0.0006, brow_out=0.0005, open=0.82, low=0.0010, curve=1.7, wide=1.08, cheek=1.2),
    'fear': dict(brow_in=0.0038, brow_out=0.0016, knit=0.5, worry=0.8, open=1.2, low=-0.0012, curve=-0.4, wide=1.08, part=0.8),
    'rolled': dict(brow_in=0.0030, brow_out=-0.0004, knit=0.3, worry=0.7, open=0.92, low=-0.0006, curve=-0.6, wide=1.04, part=1.0, roll=1.0),
}
EXPRESSION_KEYS = ('brow_in', 'brow_out', 'knit', 'worry', 'open', 'low', 'droop', 'curve', 'wide', 'part', 'cheek', 'rims', 'chin', 'roll')
# the eyelid cue per expression (EyeLids.hold opening: 1 = the character's rest)
LIDS = {'neutral': 1.0, 'sad': 0.82, 'smile': 0.9, 'fear': 1.2, 'rolled': 0.9}


def soft_shading(shade=1.0, hollow=1.0, fold=1.0):
    """
    paint_face keys for the P.1/P.2 cast's softer modelling (lit by a candle or a TV, not a
    street): lighter side falloff and sockets, no cheek tint, `shade` scaling the form
    shading, `hollow` the cheek hollows, `fold` the nasolabial folds. pal = dict(soft_shading(...), skin=...).
    """
    return dict(side_dark=0.40 * shade, jaw_shade=0.25 * shade, sockets=0.26 * shade, temples=0.12 * shade, under_jaw=0.18 * shade,
                hollows=0.16 * shade * hollow, folds=0.10 * fold, neck_shade=0.93, cheek=None, nose=None, rim=('#8e5a54', 0.35),
                under_eye=('#6e5258', 0.25), lip_line='#2a1714', lip_line_k=0.92)


def face_planes(A, Z, k):
    """
    The face's planes painted as light, the PSX way (the light lives in the texture, so the
    head reads in any lighting, a candle or a doorway behind it): a key from above the brow.
    A: column angle (degrees), Z: Leah height; k: strength. Returns a multiplier map.
    Lit planes: the forehead, the brow ridge, the bridge and tip of the nose, the cheekbones,
    the chin. Shadowed: under the brow into the socket, beside the bridge, the nose's sides
    and its underside, the plane under the cheekbone, the jaw's side and its edge, under the
    lower lip, the temples, in front of the ear, the neck under the jaw.
    """
    aa = np.abs(A)

    def g1(x, x0, sx):
        return np.exp(-((x - x0) / sx) ** 2)
    m = np.ones_like(A, dtype=np.float32)
    lit = [
        (g1(aa, 0, 34) * np.clip((Z - 1.597) / 0.006, 0, 1) * np.clip((1.642 - Z) / 0.012, 0, 1), 0.12),  # forehead
        (gauss(aa, 20, 13, Z, 1.5968, 0.0017), 0.14),          # brow ridge
        (g1(aa, 0, 3.2) * np.clip((Z - 1.551) / 0.004, 0, 1) * np.clip((1.592 - Z) / 0.006, 0, 1), 0.18),  # bridge
        (gauss(aa, 0, 4.5, Z, 1.5545, 0.0026), 0.18),          # tip of the nose
        (gauss(aa, 46, 11, Z, 1.5615, 0.0045), 0.16),          # cheekbones
        (gauss(aa, 0, 9, Z, 1.5045, 0.0030), 0.14),            # the chin's point
        (gauss(aa, 0, 7, Z, 1.5195, 0.0018), 0.08),            # the lower lip's fullness
    ]
    dark = [
        (gauss(aa, 23, 12, Z, 1.5888, 0.0030), 0.34),          # under the brow, into the socket
        (gauss(aa, 13, 4.5, Z, 1.5800, 0.0060), 0.26),         # the socket beside the bridge
        (gauss(aa, 33, 7, Z, 1.5790, 0.0045), 0.16),           # the outer orbit
        (gauss(aa, 8.5, 2.8, Z, 1.5610, 0.0085), 0.26),        # the nose's sides
        (gauss(aa, 0, 9, Z, 1.5435, 0.0017), 0.26),            # under the nose
        (gauss(aa, 50, 17, Z, 1.5320, 0.0080), 0.20),          # the plane under the cheekbone
        (((aa > 62) & (aa < 118)) * np.clip((1.530 - Z) / 0.012, 0, 1) * (Z > 1.494), 0.20),  # the jaw's side
        (g1(Z, 1.4985, 0.0022) * ((aa > 16) & (aa < 120)), 0.26),  # the jaw's edge
        (gauss(aa, 0, 8, Z, 1.5142, 0.0014), 0.26),            # under the lower lip
        (gauss(aa, 64, 10, Z, 1.6120, 0.0120), 0.16),          # temples
        (gauss(aa, 84, 6, Z, 1.5720, 0.0140), 0.18),           # in front of the ear
        (np.clip((1.496 - Z) / 0.010, 0, 1) * (aa < 120), 0.34),  # the neck under the jaw
    ]
    for mask, amt in lit:
        m *= 1 + amt * k * mask
    for mask, amt in dark:
        m *= 1 - amt * k * mask
    return m


def paint_face(Q, H, pal, hairline=None, seed=3, expr=None):
    """
    Paint the head region of the 512 atlas Q for head H with palette `pal` (FACE_DEFAULT
    keys): skin shading that follows the sculpt, nose, lips and the mouth line the jaw
    opens on, eyes, lids, brows; then marks (stubble or a beard (colour, strength), age,
    smile lines, freckles, a blush). Painted in Leah's coordinates through H's inverse map.
    hairline: a world-z function of the column angle (default H.hairline).
    expr: a FACE_EXPRESSIONS name (None = neutral). The expression's strokes draw no random
    numbers, so a variant painted from the same rng state differs from the neutral face only
    where the expression moves something (save_expressions relies on it). Each call is
    recorded for save_expressions.
    """
    if expr is None:
        _FACE_CALLS[id(Q)] = (H, dict(pal), hairline, seed, Q.rng.bit_generator.state)
    E = dict.fromkeys(EXPRESSION_KEYS, 0.0)
    E.update(open=1.0, wide=1.0)
    E.update(FACE_EXPRESSIONS[expr or 'neutral'])
    p = dict(FACE_DEFAULT)
    unknown = set(pal) - set(FACE_DEFAULT)
    if unknown:
        raise ValueError(f'[peoplekit] unknown face palette keys {sorted(unknown)}')
    p.update(pal)
    ew = p['eye_w'] if p['eye_w'] is not None else H.eye
    eh = p['eye_h'] if p['eye_h'] is not None else H.eye_h
    reg = Q.region(R2(R_HEAD))
    Hh, W = reg.shape[:2]
    yy, xx = np.mgrid[0:Hh, 0:W].astype(np.float32)
    u = (xx + 0.5) / W
    v = (yy + 0.5) / Hh
    A = col_angle_np(u)
    Z = head_z_np(v)  # Leah's heights from here on
    aa = np.abs(A)
    reg[:] = hexa(p['skin'])
    nz = Q.value_noise(W, Hh, 10)
    nz2 = Q.value_noise(W, Hh, 3)
    reg *= (1 + 0.05 * (nz - 0.5) + 0.04 * (nz2 - 0.5))[..., None]
    form = np.ones((Hh, W), np.float32)
    side = np.clip((aa - 16) / 64, 0, 1)
    form *= 1 - p['side_dark'] * side * side * (3 - 2 * side)
    form *= 1 - p['jaw_shade'] * ((Z < 1.497) & (aa < 95)) * np.clip((1.497 - Z) / 0.012, 0, 1)
    form *= np.where(Z < 1.47, p['neck_shade'], 1.0)
    form *= 1 - p['sockets'] * gauss(aa, 26, 12, Z, 1.582, 0.0065)
    form *= 1 - p['temples'] * gauss(aa, 60, 12, Z, 1.605, 0.012)
    form *= 1 - p['hollows'] * gauss(aa, 40, 10, Z, 1.530, 0.007)
    for k in range(4):
        form *= 1 - p['folds'] * gauss(aa, 14.5 + 1.2 * k, 1.6, Z, 1.546 - 0.0055 * k, 0.0022)
    form *= 1 - p['under_jaw'] * ((aa > 25) & (aa < 100)) * gauss(Z, 1.493, 0.006, Z, 1.493, 1.0)
    form *= 1 + 0.07 * gauss(aa, 48, 10, Z, 1.561, 0.005)
    form *= 1 + 0.07 * ((aa < 4) & (Z > 1.553) & (Z < 1.588))
    form *= 1 - 0.07 * (gauss(A, 11, 3.5, Z, 1.562, 0.008) + gauss(A, -11, 3.5, Z, 1.562, 0.008))
    form *= 1 - 0.16 * p['nose_shade'] * gauss(aa, 0, 7 * p['nose_w'], Z, 1.5452, 0.0016)
    form *= 1 - 0.14 * gauss(aa, 0, 9, Z, 1.5152, 0.0016)
    form *= 1 - 0.05 * gauss(aa, 0, 3, Z, 1.5395, 0.0020)
    form *= 1 + 0.05 * gauss(aa, 0, 7, Z, 1.502, 0.004)
    if p['planes']:
        form *= face_planes(A, Z, p['planes'])
    if p['bands']:
        # hand-painted value steps: the form quantised to ~7 % steps through an ordered
        # dither (a painter's flat planes, not an airbrushed gradient)
        st = 0.07
        bay = (np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]], np.float32) + 0.5) / 16
        dth = np.tile(bay, (Hh // 4 + 1, W // 4 + 1))[:Hh, :W]
        fq = (np.floor(form / st + dth) * st).astype(np.float32)
        form = form * (1 - p['bands']) + fq * p['bands']
    if p['warm_shadow']:
        # painted warmth: the form's shadow falls off into red-brown, not grey (blood under the
        # skin; the terminator of a painted face is warm). Each channel takes the form to its own
        # power: red less, blue more, so a shadowed plane keeps its hue under a cool fill
        w = p['warm_shadow']
        fc = np.clip(form, 1e-3, None)
        reg *= np.stack([fc ** (1 - 0.30 * w), fc ** (1 + 0.06 * w), fc ** (1 + 0.32 * w)], axis=-1)
    else:
        reg *= form[..., None]
    if p['under_eye']:
        mix(reg, gauss(aa, 24, 9, Z, 1.5735, 0.0024), p['under_eye'][0], p['under_eye'][1])
    if p['nose']:
        mix(reg, gauss(aa, 0, 6, Z, 1.556, 0.004), p['nose'][0], p['nose'][1])
    if p['cheek']:
        mix(reg, gauss(aa, 46, 10, Z, 1.548, 0.008), p['cheek'][0], p['cheek'][1])
    if p['blush']:
        mix(reg, gauss(aa, 44, 11, Z, 1.545, 0.009), p['blush'][0], p['blush'][1])
    if p['mottle']:
        # living skin, not wax: soft warm and cool patches in colour (not value), a ruddier nose
        # tip, ears and cheeks, a faint olive under the jaw, and a fine broken grain over all of it
        mk = p['mottle']
        blot = Q.value_noise(W, Hh, 5)
        mix(reg, np.clip((blot - 0.5) * 2.6, 0, 1) * (Z > 1.50), '#a8604c', 0.16 * mk)
        mix(reg, np.clip((0.5 - blot) * 2.6, 0, 1) * (Z > 1.50), '#8a7a62', 0.10 * mk)
        mix(reg, gauss(aa, 0, 5, Z, 1.5520, 0.0040) + gauss(aa, 44, 12, Z, 1.552, 0.010) * 0.8, '#b0584a', 0.14 * mk)
        mix(reg, np.clip((1.512 - Z) / 0.014, 0, 1) * (aa < 110), '#6e6a52', 0.10 * mk)
        grain = Q.rng.random((Hh, W)).astype(np.float32)
        reg *= (1 + 0.05 * mk * (grain - 0.5))[..., None]
    age = p['age']
    if age:
        # forehead lines, crow's feet, the folds deeper, bags under the eyes
        for zf in (1.612, 1.620, 1.628):
            line = (aa < 46) & (np.abs(Z - zf - 0.0012 * np.sin(A * 0.12)) < 0.0006)
            reg[line] *= 1 - 0.22 * age
        for k in range(3):
            cf = (np.abs(aa - (40 + 3 * k)) < 0.9) & (np.abs(Z - (1.578 + 0.0025 * (k - 1))) < 0.0028)
            reg[cf] *= 1 - 0.2 * age
        for k in range(5):
            reg *= (1 - 0.12 * age * gauss(aa, 15.5 + 1.6 * k, 1.4, Z, 1.548 - 0.006 * k, 0.0018))[..., None]
        reg *= (1 - 0.12 * age * gauss(aa, 22, 9, Z, 1.5705, 0.0018))[..., None]
    if p['beard']:
        # a full short beard: sideburns into the jaw, chin, moustache, the cheeks under the cheekbones; the lips clear
        col, k = p['beard']
        jaw_side = (aa > 70) & (aa < 100) & (Z > 1.50) & (Z < 1.585)
        chin_jaw = (aa < 100) & (Z < 1.522) & (Z > 1.484 + 0.008 * np.clip(1 - aa / 30, 0, 1))
        moust = (aa < 19) & (Z > 1.5322) & (Z < 1.5435)
        cheek = (aa < 72) & (aa > 18) & (Z < 1.538 - 0.0004 * (aa - 18)) & (Z > 1.50)
        bmask = (jaw_side | chin_jaw | moust | cheek).astype(np.float32)
        # ART r10 #9: the mouth clear of the beard with room round it (the lips, their corners
        # and a little skin), the beard thinning toward it, so the lips and the lip flap read
        mouth = (aa < 16.5) & (Z > 1.5145) & (Z < 1.5330)
        bmask[mouth] = 0.0
        near = np.clip(1 - np.sqrt((aa / 24.0) ** 2 + ((Z - 1.524) / 0.016) ** 2), 0, 1)
        bmask *= 1 - 0.45 * near
        # clumps: strokes running down the jaw, dark partings between them (hair, not a felt pad)
        grain = Q.value_noise(W, Hh, 1.3)
        ph = (xx * 0.55 + (Q.value_noise(W, Hh, 4) - 0.5) * 3.0)
        f = ph - np.floor(ph)
        part_gap = np.clip(1 - np.minimum(f, 1 - f) / 0.22, 0, 1)
        mix(reg, bmask * (0.5 + 0.5 * grain) * (1 - 0.55 * part_gap), col, k)
        # under the moustache's edge and the lower lip's: the shadow they cast, and the mouth
        # line between the lips dark (a cavity), so the mouth is a shape in the beard
        mix(reg, (aa < 15) & (np.abs(Z - 1.5318) < 0.0010), '#2a1a14', 0.55)
        mix(reg, (aa < 13) & (np.abs(Z - 1.5155) < 0.0010), '#2a1a14', 0.4)
        mix(reg, (aa < 11.5) & (np.abs(Z - 1.5240) < 0.0007), '#120806', 0.85)
    if p['stubble']:
        col, k = p['stubble']
        # a day's growth follows the beard line, never a band across the face (ART r8 #5: a
        # flat tint over the lower face read as a dark smear across the jaw): the upper lip,
        # the chin and the jaw's underside full; up the jaw's side to the sideburn; the cheek
        # clear above a line that falls from the sideburn to the mouth's corner. The edge is
        # soft and thins out in stipple; the growth itself is a fine grain of hairs over a
        # faint shadow, so the skin's warmth shows through it
        zb = np.interp(aa, [0, 12, 16, 24, 40, 58, 74, 88, 104, 116], [1.541, 1.540, 1.531, 1.524, 1.519, 1.524, 1.540, 1.556, 1.552, 1.53])
        sm = np.clip((zb - Z) / 0.007, 0, 1) * (aa < 116)
        sm *= 1 - ((aa < 14) & (Z > 1.517) & (Z < 1.532))
        sm *= np.where(Z < 1.47, np.clip((Z - 1.452) / 0.018, 0, 1), 1.0)
        dots = (Q.rng.random((Hh, W)) < 0.25 + 0.45 * sm).astype(np.float32)
        mix(reg, sm * (0.3 + 0.7 * dots), col, k)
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
    nw = p['nose_w']
    mix(reg, gauss(aa, 6.0 * nw, 1.8 * nw, Z, 1.5462, 0.0010), p['nostril'], 0.75)
    # lips and the mouth line (the jaw's split rings sample it when the mouth opens)
    lw = p['lip_w'] * E['wide']
    zl = 1.5245 - 0.0008 * p['mouth_down'] * np.clip((aa - 9) / 5, 0, 1)
    if E['curve']:
        zl = zl + 0.0016 * E['curve'] * np.clip((aa - 5) / (9 * lw), 0, 1) ** 1.6
    up = (aa < 13 * lw) & (Z > zl) & (Z < 1.5312 + p['lip_up_h'] - 0.0018 * (aa / (13 * lw)) ** 2)
    lo = (aa < 12 * lw) & (Z < zl) & (Z > 1.5178 - p['lip_lo_h'] + 0.0016 * (aa / (12 * lw)) ** 2)
    mix(reg, up, p['lip_up'], p['lip_k'])
    mix(reg, lo, p['lip_lo'], p['lip_k'])
    mix(reg, lo & (Z > zl - 0.0025) & (aa < 6), p['lip_hi'], 0.25)
    mix(reg, (aa < 14.5 * lw) & (np.abs(Z - zl) < 0.0007), p['lip_line'], p['lip_line_k'])
    if E['part']:
        # lips parted: a dark gap along the line, the teeth's edge a dull line under the upper lip
        gap = (aa < 11 * lw) & (np.abs(Z - zl) < 0.0007 + 0.0011 * E['part'] * np.clip(1 - (aa / (11 * lw)) ** 2, 0, 1))
        mix(reg, gap, '#1a0d0b', 0.9)
        mix(reg, gap & (Z > zl + 0.0002) & (aa < 7), '#8a7c70', 0.5)
    if E['curve'] > 0:
        # a smile: the corners tucked in (a dimple each side), the lower lip's shadow lighter
        for s in (1, -1):
            mix(reg, gauss(A, s * 15.0 * lw, 1.2, Z, 1.5262, 0.0011), '#4a2a22', 0.55 * E['curve'])
    elif E['curve'] < 0:
        # turned down: a short shadow falling from each corner toward the jaw
        for s in (1, -1):
            mix(reg, gauss(A, s * 14.5 * lw, 1.1, Z, 1.5195, 0.0022), '#4e3028', -0.5 * E['curve'])
    if E['chin']:
        # the chin's muscle pulled up (holding back tears): a dimpled pad, a crease above it
        mix(reg, gauss(aa, 0, 9, Z, 1.5135, 0.0009), '#5a3a30', 0.35 * E['chin'])
        reg *= (1 + 0.06 * E['chin'] * gauss(aa, 0, 7, Z, 1.506, 0.004))[..., None]
    if E['cheek']:
        # the cheeks lifted: the apples catch the light, the folds from the nose deepen
        k = E['cheek']
        reg *= (1 + 0.07 * k * gauss(aa, 36, 9, Z, 1.5545, 0.0055))[..., None]
        for s in (1, -1):
            for kk in range(5):
                mix(reg, gauss(A, s * (16.5 + 1.1 * kk), 1.0, Z, 1.541 - 0.0045 * kk, 0.0016), '#5e4236', 0.35 * k)
            for kk in range(3):
                mix(reg, gauss(A, s * 41, 1.6, Z, 1.579 + 0.0025 * (kk - 1), 0.0005), '#5e4236', 0.22 * k)
    for s in (1, -1):
        da = (A - s * H.eye_a) / (11.5 * ew)
        inner = np.clip(-da * s, 0, 1)
        dd = np.clip(1 - da * da, 0, 1)
        outer = np.clip(da * s, 0, 1)
        zt = L_EYE + (0.0040 * dd ** 0.6 + 0.0004 * inner) * eh * E['open'] - E['droop'] * outer * dd
        zb = L_EYE - 0.0028 * dd ** 0.75 * eh + E['low'] * dd
        inside = (np.abs(da) < 1) & (Z < zt) & (Z > zb)
        mix(reg, inside, p['white'])
        mix(reg, inside & (np.abs(da) > 0.7), '#8c7c72', 0.6)
        irw = p['iris_r'] / 4.6
        up = 0.0052 * eh * E['roll']   # rolled back: the iris up under the lid
        zi = L_EYE + 0.0001 + up
        ir = ((A - s * (H.eye_a - 0.6)) / (4.6 * ew * irw)) ** 2 + ((Z - zi) / (0.0038 * eh * irw)) ** 2
        mix(reg, inside & (ir < 1), p['iris'])
        mix(reg, inside & (ir < 1) & (ir > 0.6), p['iris_ring'], 0.7)
        mix(reg, inside & (ir < 0.22), '#100b09')
        mix(reg, inside & (Z > zt - 0.0012 * eh), '#1e140f', 0.55)
        cs = p['catch_size']
        cl = gauss(A, s * (H.eye_a - 1.6 * ew), 0.9 * ew * cs, Z, L_EYE + 0.0013 * eh + up, 0.0005 * eh * cs)
        mix(reg, inside & (cl > 0.5), p['catch'], p['catch_k'])
        lash = (np.abs(da) < 1.12) & (Z >= zt) & (Z < zt + 0.0012 + 0.0004 * np.clip(-inner + 0.3, 0, 1))
        mix(reg, lash, p['lash'], 0.95)
        lidm = (np.abs(da) < 1.05) & (Z >= zt) & (Z < 1.5878 + 0.0008 * (eh - 1))
        reg[lidm] *= 0.86
        if E['droop']:
            # the hooded outer lid: the fold over it in shadow
            mix(reg, (np.abs(da) < 1.1) & (np.abs(Z - (zt + 0.0016 - 0.0004 * outer)) < 0.0007) & (da * s > 0.1), '#4a3028', 0.4)
        crease = (np.abs(da) < 1.0) & (np.abs(Z - (1.5879 + 0.0008 * (eh - 1) + 0.0007 * dd)) < 0.0006)
        reg[crease] *= p['crease']
        rim = (np.abs(da) < 0.95) & (Z <= zb) & (Z > zb - 0.0010)
        mix(reg, rim, p['rim'][0], p['rim'][1])
        if E['rims']:
            # red-rimmed: the lower rim wider and raw, the lids pink
            mix(reg, (np.abs(da) < 1.05) & (Z <= zb) & (Z > zb - 0.0018), '#9a4c48', 0.45 * E['rims'])
            mix(reg, gauss(da, 0, 0.8, Z, zt + 0.0016, 0.0012) * (np.abs(da) < 1.1), '#a05a52', 0.25 * E['rims'])
        if E['low'] > 0:
            # the lower lid pushed up by the cheek: its edge a soft fold under the eye
            mix(reg, (np.abs(da) < 0.95) & (np.abs(Z - (zb - 0.0012)) < 0.0005), '#6e4c40', 0.35)
        mix(reg, gauss(da, -0.97 * s, 0.07, Z, L_EYE - 0.0003, 0.0011), '#9a5e58', 0.6 * p['rim'][1] / 0.55)
        t = np.clip((A * s - 7) / 33, 0, 1)
        zc = 1.5925 + p['brow_z'] + 0.0017 * p['brow_lift'] * np.exp(-(t / 0.2) ** 2) + 0.0010 * np.sin(np.pi * np.clip(t * 1.15, 0, 1))
        zc = zc + E['brow_in'] * np.exp(-(t / 0.35) ** 2) + E['brow_out'] * t
        hw = (0.0019 * (1 - t) + 0.0009) * p['brow_w']
        brow = ((A * s) > 7 - 2.5 * E['knit']) & ((A * s) < 40) & (np.abs(Z - zc) < hw)
        mix(reg, brow * (0.85 + 0.15 * nz2), p['brow'], p['brow_k'])
    if E['knit']:
        # two short vertical creases between the brows
        for s in (1, -1):
            mix(reg, gauss(A, s * 3.2, 0.7, Z, 1.5945, 0.0028), '#4e3428', 0.45 * E['knit'])
    if E['worry']:
        # forehead lines that rise in the middle over the lifted inner brows
        for zz in (1.604, 1.611, 1.618):
            zline = zz + 0.0022 * np.exp(-(A / 13.0) ** 2)
            mix(reg, gauss(aa, 0, 20, Z, zline, 0.0006) * (aa < 32), '#5a3e32', 0.42 * E['worry'])
    hlf = hairline or H.hairline
    hl_c = np.array([hlf(a) for a in COLS] + [hlf(-180)], np.float32)
    hl = H.Zinv_np(np.interp(u, U_COLS, hl_c))
    soft = p['hairline_soft']
    mix(reg, np.clip((Z - (hl - soft)) / soft, 0, 1) * 0.7 + (Z > hl) * 0.3, p['hair'])
    if p['hairline_fuzz']:
        # fine hairs below the shell's edge: broken, uneven, thinning out (no hard helmet line)
        fz = p['hairline_fuzz']
        grain = (Q.rng.random((Hh, W)) < 0.5).astype(np.float32)
        band = np.clip(1 - (hl - Z) / fz, 0, 1) * (Z <= hl)
        mix(reg, band * band * grain * (0.6 + 0.4 * nz2), p['hair'], 0.75)
    mix(reg, v > 0.94, p['hair'])


_FACE_CALLS = {}


def save_expressions(Q, name, path, exprs=('sad', 'smile', 'fear')):
    """
    The expression variants of atlas Q (painted by paint_face, which recorded its call), each
    written as a whole atlas T_<name>_<Expr>_D.png next to `path` (the neutral atlas's file;
    the 512 source in hires/), and copied to public/assets/textures/faces/ for the runtime (not models/: no GLB references them)
    (assets.json tex.face.<key>.<expr>). Each variant repaints the face from the same random
    state with and without the expression and adds the difference to Q's head region, so
    whatever was painted over the face after paint_face (glasses, hair) is kept. Returns the
    shipped paths.
    """
    import shutil
    H, pal, hairline, seed, state = _FACE_CALLS[id(Q)]
    out = []
    r = R2(R_HEAD)

    def face(expr):
        T = ck.Painter(Q.n)
        T.rng.bit_generator.state = state
        paint_face(T, H, pal, hairline, seed, expr=expr) if expr else _paint_neutral(T, H, pal, hairline, seed)
        return T.region(r).copy()
    neutral = face(None)
    for ex in exprs:
        V = ck.Painter(Q.n)
        V.img = Q.img.copy()
        V.region(r)[:] += face(ex) - neutral
        cap = ex[0].upper() + ex[1:]
        dest = os.path.join(os.path.dirname(path), f'T_{name}_{cap}_D.png')
        img = V.save(dest, f'T_{name}_{cap}_D')
        if img is not None:
            bpy.data.images.remove(img)
        ship = os.path.join(ROOT, 'public/assets/textures/faces', os.path.basename(dest))
        os.makedirs(os.path.dirname(ship), exist_ok=True)
        shutil.copyfile(dest, ship)
        out.append(ship)
    print(f'[{name}] expressions: {", ".join(exprs)}')
    return out


def _paint_neutral(T, H, pal, hairline, seed):
    """paint_face's neutral face without recording the call (save_expressions' reference)."""
    keep = dict(_FACE_CALLS)
    paint_face(T, H, pal, hairline, seed)
    _FACE_CALLS.clear()
    _FACE_CALLS.update(keep)


def paint_hair_shell(Q, base, sheen=0.32, part=None, skin='#9c7a66', style='strands', dark='#1c1817', tone=None, grey=0.0, clumps=0.0,
                     edge=0.0):
    """
    The hair shell's region: style 'strands' (strands running back from the hairline, a
    sheen), 'tufts' (short cropped tufts) or 'crop' (tight curls, a fine grain, the scalp
    through it at the edge); grey: the share of grey hairs; part: a parting's column angle.
    """
    reg = Q.region(R2(R_HAIRSHELL))
    Hh, W = reg.shape[:2]
    yy, xx = np.mgrid[0:Hh, 0:W].astype(np.float32)
    u = (xx + 0.5) / W
    S = (yy + 0.5) / Hh / 0.88
    A = col_angle_np(u)
    aa = np.abs(A)
    reg[:] = hexa(base)
    sn = Q.value_noise(W, Hh, 2)
    if style == 'crop':
        g = Q.value_noise(W, Hh, 1.1)
        reg *= (0.72 + 0.5 * g)[..., None]
        if grey:
            m = (Q.rng.random((Hh, W)) < grey).astype(np.float32) * (0.5 + 0.5 * g)
            mix(reg, m, '#948e86')
        mix(reg, np.clip(1 - S / 0.12, 0, 1), skin, 0.5)
    else:
        if style == 'tufts':
            streak = Q.value_noise(W, Hh, 1.5)
            reg *= (0.72 + 0.5 * streak + 0.12 * (Q.value_noise(W, Hh, 5) - 0.5))[..., None]
        else:
            streak = 0.5 + 0.5 * np.sin(xx * 1.7 + sn * 7 + yy * 0.08)
            reg *= (0.74 + 0.42 * streak + 0.1 * (Q.value_noise(W, Hh, 6) - 0.5))[..., None]
        reg *= (1 + sheen * np.exp(-((S - 0.5) / 0.16) ** 2) * (1 - np.clip((aa - 100) / 60, 0, 1)))[..., None]
        reg *= (1 - 0.18 * ((aa > 130) & (S < 0.35)))[..., None]
        if grey:
            mix(reg, (Q.rng.random((Hh, W)) < grey), '#a8a29a', 0.6)
        if part is not None:
            mix(reg, (np.abs(A - part) < 1.4) & (S > 0.03) & (S < 0.6), '#6e5c54', 0.6)
            mix(reg, (np.abs(np.abs(A - part) - 2.2) < 0.9) & (S > 0.03) & (S < 0.6), dark, 0.5)
        mix(reg, np.clip(1 - S / 0.07, 0, 1) * (0.35 + 0.3 * streak), skin, 0.55)
    if clumps and style != 'crop':
        # clumps: the hair parts into locks `clumps` texels wide running back from the
        # hairline, dark partings between them, each lock's crest a little lighter
        cw = float(clumps)
        wav = (sn - 0.5) * cw * 1.8 + np.sin(yy * 0.09 + xx * 0.04) * cw * 0.3
        ph = (xx + wav) / cw
        f = ph - np.floor(ph)
        gap = np.clip(1 - np.minimum(f, 1 - f) / 0.17, 0, 1)
        crest = np.sin(np.pi * f) ** 2
        reg *= (1 - 0.45 * gap ** 1.5 + 0.16 * crest * np.clip(S / 0.2, 0, 1))[..., None]
    if style == 'crop':
        # tight coils: a cellular grain of curls with dark pits between, patchier grey over
        # the ears and the back, darker on the crown (salt and pepper, never a flat cap)
        pits = Q.value_noise(W, Hh, 0.7)
        coil = (Q.rng.random((Hh, W)) < 0.35).astype(np.float32)
        reg *= (0.78 + 0.34 * pits - 0.16 * coil)[..., None]
        if grey:
            side = np.clip((aa - 50) / 50, 0, 1) * (S < 0.6)
            mix(reg, side * (Q.rng.random((Hh, W)) < 0.5), '#a29c94', 0.45)
            mix(reg, np.clip((S - 0.55) / 0.3, 0, 1) * (aa < 60), dark, 0.35)
    if edge:
        # a broken hairline: the shell's lowest band thins into the skin in uneven tufts
        tuft = Q.value_noise(W, Hh, 2.5)
        thin = np.clip(1 - S / edge, 0, 1) * (0.5 + 0.5 * tuft)
        mix(reg, thin * (Q.rng.random((Hh, W)) < 0.6), skin, 0.7)
    # the crown cap (a fan of triangles over the top: R_HAIRCAP, the shell region's top strip)
    # carries the shell's own texture from just under it, a shade darker toward the crown: a
    # flat fill read as dark diamonds on the back of a cropped grey head (ART r10 #2)
    cap = Q.region(R2(R_HAIRCAP))
    ch = cap.shape[0]
    y1 = Hh - ch - 2
    src = reg[max(0, y1 - ch):y1].copy()
    cap[:] = src[::-1] * 0.93
    if tone:
        mix(cap, np.ones(cap.shape[:2], np.float32), tone, 0.35)


def paint_strands(Q, r, base, period=7, amp=0.5, lighter_tips=True):
    r2 = R2(r)
    Q.fill(r2, base)
    pr = Q.region(r2)
    for x in range(pr.shape[1]):
        pr[:, x] *= 0.75 + amp * ((x * period) % 5) / 4
    Q.noise(r2, 3, 0.14)
    if lighter_tips:
        pr[: pr.shape[0] // 5] *= 1.12


EAR_MATCH = 0.85
EAR_WARM = (1.03, 0.95, 0.93)


def ear_tone(Q, fallback, k=EAR_MATCH):
    """
    The ear's skin from the painted face beside it (ART r10 #2: an ear filled with its own
    flat colour read as a pale card stuck on the head): the median of the face region's texels
    in front of the ear (column angles 64-84 degrees either side, Leah heights 1.552-1.586,
    which paint_face shaded with the side of the head), a touch warmer (an ear is thinner,
    redder skin), blended `k` of the way from `fallback`. Call after paint_face.
    """
    reg = Q.region(R2(R_HEAD))
    Hh, W = reg.shape[:2]
    u = (np.arange(W, dtype=np.float32) + 0.5) / W
    v = (np.arange(Hh, dtype=np.float32) + 0.5) / Hh
    A = np.abs(col_angle_np(u))
    Z = head_z_np(v)
    m = ((Z >= 1.552) & (Z <= 1.586))[:, None] & ((A >= 64) & (A <= 84))[None, :]
    if not m.any():
        return hexa(fallback)
    med = np.median(reg[m], axis=0) * np.array(EAR_WARM, np.float32)
    return hexa(fallback) * (1 - k) + med * k


def paint_ear(Q, base, r=None):
    """The ear region (R_EAR, or `r` at 512 px) from a base colour (an array or a hex): the bowl
    (concha) in shadow, the rim catching light, the back of the ear darker; low contrast, so the
    ear reads as the same skin as the face (shaded by the face's own lights), not a card."""
    r = r or R2(R_EAR)
    reg = Q.region(r)
    reg[:] = hexa(base) if isinstance(base, str) else base
    Q.noise(r, 5, 0.04)
    Hh, Ww = reg.shape[:2]
    reg[int(Hh * 0.2):int(Hh * 0.85), int(Ww * 0.17):int(Ww * 0.33)] *= np.array([0.74, 0.68, 0.68], np.float32)
    reg[:, int(Ww * 0.33):int(Ww * 0.5)] *= 1.04
    reg[:, int(Ww * 0.66):] *= 0.82


def paint_ears_lids(Q, ear='#8e6c5c', lid='#806052', lash='#21140e', mouth='#5a2e29', match=True):
    """Ears (matched to the painted face beside them unless `match` is False: ear_tone), the
    upper lids with their lash line, and the mouth slot. Call after paint_face."""
    paint_ear(Q, ear_tone(Q, ear) if match else hexa(ear))
    r = R2(R_LID)
    Q.fill(r, lid)
    lr = Q.region(r)
    lr[: max(2, lr.shape[0] // 4)] = hexa(lash)
    lr[lr.shape[0] // 4: lr.shape[0] // 2] *= 0.85
    r = R2(R_MOUTH)
    Q.fill(r, mouth)
    mr = Q.region(r)
    # the lips' wet inner edge lighter, the back of the mouth darker: a sliver of open mouth
    # under the PS1 snap reads as the lips parting, never a black dash
    mr[: max(1, mr.shape[0] // 4)] *= 1.35
    mr[mr.shape[0] - max(1, mr.shape[0] // 4):] *= 1.35
    mr[mr.shape[0] // 2 - 1: mr.shape[0] // 2 + 1] *= 0.72


def paint_stickers(Q):
    """Four kids' stickers at 2x into R_STICKERS (each 32 px at 512): a gold star, a green
    dinosaur, a sun, a pink heart; white die-cut borders, a little scuffed."""
    r2 = R2(R_STICKERS)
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
    a2 = np.abs(np.mod(ang - np.pi / 2 + np.pi / 5, 2 * np.pi / 5) - np.pi / 5) / (np.pi / 5)
    star = rr < 5.5 + 8.0 * (1 - a2) ** 1.6
    t = tile(0, 1, star, '#f2c034')
    t[(rr < 4) & star] *= 1.12
    # dinosaur (top right): body, tail, head, legs, spikes
    dino = ((dx / 8.5) ** 2 + ((dy + 1) / 5.0) ** 2 < 1)
    dino |= ((dx - 7) / 4.0) ** 2 + ((dy - 6) / 3.2) ** 2 < 1
    dino |= (np.abs(dx - 5) < 2) & (dy > 0) & (dy < 6)
    dino |= (dx < -6) & (dx > -14) & (np.abs(dy + 1 - (dx + 6) * 0.35) < 2.2 + (dx + 14) * 0.15)
    dino |= ((np.abs(dx + 4) < 1.6) | (np.abs(dx - 3) < 1.6)) & (dy < -4) & (dy > -10)
    spikes = (dy > 3) & (dy < 6.5) & (np.abs(dx) < 7) & (np.mod(dx + 20, 3.5) < 1.6) & (dy < 4.5 + 2 - np.abs(np.mod(dx + 20, 3.5) - 0.8) * 2)
    t = tile(1, 1, dino | spikes, '#5ec24a')
    t[spikes & ~dino] = hexa('#f07a2a')
    t[(np.abs(dx - 8.5) < 0.8) & (np.abs(dy - 6.5) < 0.8)] = hexa('#141210')
    # sun (bottom left): a disc and rays
    sun = rr < 6.5
    rays = (rr < 13) & (rr > 8) & (np.abs(np.mod(ang, 2 * np.pi / 8) - np.pi / 8) < 0.16)
    t = tile(0, 0, sun | rays, '#f6b030')
    t[sun] = hexa('#ffd040')
    t[(np.abs(dy - 1.5) < 0.8) & (np.abs(np.abs(dx) - 2.3) < 0.8)] = hexa('#3a2a14')
    t[(np.abs(rr - 3.2) < 0.6) & (dy < -0.5)] = hexa('#3a2a14')
    # heart (bottom right)
    hx, hy = dx / 9.5, (dy - 1.5) / 9.5
    heart = (hx ** 2 + hy ** 2 - 1) ** 3 - hx ** 2 * hy ** 3 < 0
    t = tile(1, 0, heart, '#f0528a')
    # wear: scuffed and a little grubby (they have been on for weeks)
    reg *= (1 - 0.12 * Q.value_noise(reg.shape[1], reg.shape[0], 3))[..., None]
    m = Q.rng.random(reg.shape[:2]) < 0.04
    reg[m] *= 0.8


FONT3x5 = {
    'H': ['101', '101', '111', '101', '101'], 'A': ['010', '101', '111', '101', '101'], 'L': ['100', '100', '100', '100', '111'],
    'C': ['011', '100', '100', '100', '011'], 'Y': ['101', '101', '010', '010', '010'], 'O': ['010', '101', '101', '101', '010'],
    'N': ['101', '111', '111', '111', '101'], 'S': ['011', '100', '010', '001', '110'], 'E': ['111', '100', '110', '100', '111'],
    'P': ['110', '101', '110', '100', '100'], 'D': ['110', '101', '101', '101', '110'], 'T': ['111', '010', '010', '010', '010'],
    'I': ['111', '010', '010', '010', '111'], 'R': ['110', '101', '110', '101', '101'], '9': ['111', '101', '111', '001', '111'],
    '0': ['111', '101', '101', '101', '111'], '1': ['010', '110', '010', '010', '111'], '-': ['000', '000', '111', '000', '000'],
    ' ': ['000', '000', '000', '000', '000'],
}


def paint_text(reg, x, y, text, col, k=1.0):
    """A 3x5 pixel font into a numpy region (rows bottom-up: y is the text's top row from the top)."""
    c = hexa(col)
    H_ = reg.shape[0]
    for i, ch in enumerate(text):
        g = FONT3x5.get(ch.upper(), FONT3x5[' '])
        for r, line in enumerate(g):
            for q, bit in enumerate(line):
                if bit == '1':
                    yy, xx = H_ - 1 - (y + r), x + 4 * i + q
                    if 0 <= yy < H_ and 0 <= xx < reg.shape[1]:
                        reg[yy, xx] = reg[yy, xx] * (1 - k) + c * k


def paint_halcyon_decals(Q, wear=0.3):
    """
    The suit's own decals into two sticker slots (the citizens' sheet: no kids' stickers):
    'halcyon' (the heart slot) the maker's roundel, a teal ring round a pale sun and HALCYON
    under it; 'label' (the dinosaur slot) a cream inspection label, a serial and a barcode.
    Both faded, scuffed, a corner lifting.
    """
    sr = Q.region(R2(R_STICKERS))
    n = sr.shape[0] // 2
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    cx = cy = (n - 1) / 2
    rr = np.hypot(xx - cx, yy - cy)
    t = sr[0:n, n:2 * n]  # heart slot (bottom right)
    t[:] = hexa('#2a2622')
    t[rr < n / 2 - 0.5] = hexa('#c8c2ae')
    t[(rr < n / 2 - 2.5) & (rr > n / 2 - 6.5)] = hexa('#2f6466')
    t[rr < 5.0] = hexa('#d8b860')
    paint_text(t, 2, 22, 'HALCYON', '#1e3c3e')
    t = sr[n:2 * n, n:2 * n]  # dinosaur slot (top right)
    t[:] = hexa('#2a2622')
    t[rr < n / 2 - 0.5] = hexa('#cfc6a8')
    paint_text(t, 6, 6, 'INSP', '#3a3630')
    paint_text(t, 4, 13, 'D-09', '#3a3630')
    for x in range(6, n - 6):
        if (x * 7) % 5 < 3:
            t[6:11, x] = hexa('#26231e')
    sr *= (1 - wear * 0.4 * Q.value_noise(sr.shape[1], sr.shape[0], 3))[..., None]


STICKER['halcyon'] = STICKER['heart']
STICKER['label'] = STICKER['dino']


def paste_sticker(Q, kind, u, v, px, rot=0):
    """Paint a sticker from the sheet into the 2x housing region at (u, v) (fractions), px pixels across (its backing left out)."""
    sr = Q.region(R2(R_STICKERS))
    n = sr.shape[0] // 2
    u0, v0, _, _ = STICKER[kind]
    tile = sr[int(v0 * 2 * n):int(v0 * 2 * n) + n, int(u0 * 2 * n):int(u0 * 2 * n) + n]
    tile = np.rot90(tile, rot)
    back = hexa('#2a2622')
    hr = Q.region(R2(R_HOUSING))
    Hh, W = hr.shape[:2]
    x0, y0 = int(u * W - px / 2), int(v * Hh - px / 2)
    for yy in range(px):
        for xx in range(px):
            c = tile[int(yy * n / px), int(xx * n / px)]
            if c.mean() < 0.19 and np.abs(c - back).sum() < 0.25:
                continue  # the sheet's dark backing
            X_, Y_ = x0 + xx, y0 + yy
            if 0 <= X_ < W and 0 <= Y_ < Hh:
                hr[Y_, X_] = c


def paint_panel(P, r, base, bezel=1.25, grime=0.3, mark=True, led='#7fd8c8', ink=None):
    """
    A 2017 Halcyon panel's housing into region r of Painter P (any size; PANEL_V bands up
    the region, PANEL_U round it): satin moulded plastic, the back's slope in shade, a
    parting line and a charge port on the flank, the bezel a shade lighter with a catch-light
    on its outer edge and a dark lip at the glass; on the chin (the bottom edge: the first
    half of the region) the HALCYON wordmark and the power LED.
    """
    P.fill(r, base)
    reg = P.region(r)
    HH, HW = reg.shape[:2]
    P.noise(r, max(3, HW // 9), 0.05)
    P.noise(r, max(2, HW // 32), 0.03)
    P.speckle(r, 0.05, 0.12)
    hv = lambda v: int(round(v * HH))  # noqa: E731
    y1, y2, y3 = hv(0.28), hv(0.65), hv(0.86)
    for y in range(0, y1):
        reg[y] *= 0.5 + 0.3 * (y / max(1, y1))
    reg[y1:y2] *= 0.8
    ym = (y1 + y2) // 2
    reg[ym:ym + 1] *= 0.6                                   # the mould's parting line
    px = int(0.12 * HW)
    reg[y1 + 1:max(y1 + 2, ym - 1), px:px + max(2, HW // 16)] *= 0.35   # the charge port, under the chin
    reg[y2:y3] *= bezel
    reg[y2:y2 + max(1, HH // 28)] *= 1.3                    # catch-light on the outer edge
    reg[y3 - max(1, HH // 28):y3] *= 0.5                    # the lip at the glass
    reg[y3:] *= 0.2
    if mark:
        band = y3 - y2
        ky = max(1, band // 9)                              # the 3x5 font's rows, stretched to the chin's texel aspect
        col = hexa(ink) if ink else np.clip(hexa(base) * 2.4 + 0.12, 0, 0.75)
        text = 'HALCYON'
        x0 = int(0.25 * HW) - (len(text) * 4 - 1) // 2
        yb = y2 + (band - 5 * ky) // 2
        for i, ch in enumerate(text):
            g = FONT3x5.get(ch, FONT3x5[' '])
            for rr, line in enumerate(g):
                for q, bit in enumerate(line):
                    if bit == '1':
                        yy = yb + (4 - rr) * ky
                        reg[yy:yy + ky, x0 + 4 * i + q] = col
        lx = int(0.455 * HW)
        reg[yb + ky:yb + 3 * ky, lx:lx + max(1, HW // 64)] = hexa(led)
    for _ in range(int(24 * grime)):
        P.blob(r, P.rng.integers(0, HW), P.rng.integers(y1, y3), P.rng.uniform(1, 3) * HW / 128, P.rng.uniform(1, 3) * HW / 128, P.rng.uniform(0.72, 0.92))


def paint_housing(Q, base, bezel=1.22, grime=0.35, label=True, r=R_HOUSING, scale=2, era=None):
    """
    A suit unit's housing region: a 2017 panel (paint_panel; `label`: the wordmark on its
    chin), or, era 1999, the tube unit (CITIZEN_CRT_V bands): moulded plastic, darker flanks,
    a lighter bezel, the recess black.
    """
    r2 = tuple(scale * v for v in r)
    if flat_era(era):
        return paint_panel(Q, r2, base, bezel=min(bezel, 1.2), grime=grime * 0.7, mark=label)
    Q.fill(r2, base)
    Q.noise(r2, 14, 0.06)
    Q.noise(r2, 4, 0.04)
    Q.speckle(r2, 0.1, 0.2)
    reg = Q.region(r2)
    HH, HW = reg.shape[:2]
    hv = lambda v: int(v * HH)  # noqa: E731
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


def to_512(P):
    """The 256-px body painter doubled into a 512-px painter (nearest), for the 2x head regions."""
    Q = ck.Painter(512, seed=int(P.rng.integers(1, 1000)))
    Q.img = np.repeat(np.repeat(P.img, 2, axis=0), 2, axis=1).copy()
    return Q


# ---------------------------------------------------------------------------
# takes: idle, blinks, keying, the multi-take FBX
# ---------------------------------------------------------------------------

def blink_fn(times, lid_open, period=None):
    """Lid scale over time: shut in 0.1 s, held 0.05 s, open over 0.17 s at each of `times` (repeating every `period`, if given)."""
    def blink(t):
        k = 0.0
        for t0 in times:
            d = (t - t0) % period if period else t - t0
            if 0.0 <= d < 0.10:
                k = max(k, smooth(0.0, 0.10, d))
            elif 0.10 <= d < 0.15:
                k = 1.0
            elif 0.15 <= d < 0.32:
                k = max(k, 1.0 - smooth(0.15, 0.32, d))
        return lid_open + (1.0 - lid_open) * k
    return blink


def lids(fn, t):
    k = fn(t)
    return {'eyelid_upper_l': (1, k, 1), 'eyelid_upper_r': (1, k, 1)}


# The breath every idle and held pose carries (degrees at the top of an in-breath: spine_02,
# spine_03; the shoulders' rise; the pelvis's lift, metres). ART r6 #4: at 0.7 / 0.6 / 1.2 the
# breath was under a pixel at 320 x 240 and the cast read as mannequins at the emotional
# beats; this is a calm breath you can see from across a room.
BREATH_CHEST = (1.5, 1.2)
BREATH_SHOULDER = 2.4
BREATH_LIFT = 0.005


def stand_rots(t, a_pose, arm_in=3.0, breath=4.0, loop=8.0, sway=1.0, sway_period=None, br_amp=1.0, neck=5.0, head_bow=2.5, nod=1.2,
               head_turn=-2.0, head_side=0.0, elbow=3.0, clav_drop=4.0, hunch=0.0, pelvis_shift=0.014):
    """
    Leah's standing idle, parameterised (the one the cast shares): a breath every `breath`
    seconds through chest and shoulders, the weight drifting foot to foot over
    `sway_period` (default `loop`), the head settling and lifting on a third of the loop,
    the arms back down from the A-pose rest; hunch (degrees) rounds the shoulders forward.
    Returns (rotations, translations) for charkit.key_idle.
    """
    br = (0.5 - 0.5 * math.cos(2 * math.pi * t / breath)) * br_amp
    sw = math.sin(2 * math.pi * t / (sway_period or loop)) * sway
    nd = math.sin(2 * math.pi * t / (loop / 3.0))
    rots = [
        ('pelvis', (0, 1, 0), -1.4 * sw),
        ('spine_01', (0, 1, 0), 0.8 * sw),
        ('spine_02', (1, 0, 0), -BREATH_CHEST[0] * br),
        ('spine_03', (0, 1, 0), 0.5 * sw),
        ('spine_03', (1, 0, 0), -BREATH_CHEST[1] * br + hunch * 0.5),
        ('clavicle_l', (0, 1, 0), -BREATH_SHOULDER * br),
        ('clavicle_r', (0, 1, 0), BREATH_SHOULDER * br),
        ('clavicle_l', (0, 0, 1), -clav_drop - hunch),
        ('clavicle_r', (0, 0, 1), clav_drop + hunch),
        ('upperarm_l', (0, 1, 0), a_pose + arm_in + 0.6 * sw),
        ('upperarm_r', (0, 1, 0), -a_pose - arm_in + 0.6 * sw),
        ('upperarm_l', (1, 0, 0), 2.0),
        ('upperarm_r', (1, 0, 0), 2.0),
        ('lowerarm_l', (1, 0, 0), -elbow - 1.2 * br),
        ('lowerarm_r', (1, 0, 0), -elbow - 1.2 * br),
        ('lowerarm_l', (0, 0, 1), 4.0),
        ('lowerarm_r', (0, 0, 1), -4.0),
        ('neck_01', (1, 0, 0), neck + 0.4 * br),
        ('neck_01', (0, 1, 0), -0.4 * sw + head_side),
        ('head', (1, 0, 0), head_bow + nod * nd),
        ('head', (0, 0, 1), head_turn + 1.0 * sw),
    ]
    return rots, {'pelvis': (pelvis_shift * sw, 0, BREATH_LIFT * br)}


def standing_idle(t, a_pose, arm_in, breath=4.0, loop=8.0, sway=1.0, breath_amp=1.0, neck_fwd=5.0, head_fwd=2.5,
                  head_turn=-2.0, nod=1.0, elbow=3.0, hunch=0.0):
    """stand_rots under the cast's older parameter names (kept for take functions written against them)."""
    return stand_rots(t, a_pose, arm_in, breath=breath, loop=loop, sway=sway, br_amp=breath_amp, neck=neck_fwd, head_bow=head_fwd,
                      nod=nod, head_turn=head_turn, elbow=elbow, clav_drop=4.0, hunch=hunch)


def idle(seconds, a_pose, arm_in=3.0, breath=4.0, br_amp=1.0, sway=1.0, sway_period=None, head_bow=2.5, nod=1.2, neck=5.0,
         head_turn=-2.0, elbow=3.0, clav_drop=4.0, blinks=(1.6, 5.3), lid_open=0.16, extra=None, pelvis_shift=0.014, head_side=0.0,
         hunch=0.0, blink_period=None):
    """
    The idle take's pose function (stand_rots looped over `seconds`, plus blinks; extra(t)
    -> more (bone, axis, deg)). Returns pose_fn for charkit.key_idle.
    """
    blink = blink_fn(blinks, lid_open, blink_period)

    def pose(t):
        rots, locs = stand_rots(t, a_pose, arm_in, breath=breath, loop=seconds, sway=sway, sway_period=sway_period, br_amp=br_amp,
                                neck=neck, head_bow=head_bow, nod=nod, head_turn=head_turn, head_side=head_side, elbow=elbow,
                                clav_drop=clav_drop, hunch=hunch, pelvis_shift=pelvis_shift)
        if extra:
            rots += extra(t)
        return rots, locs, lids(blink, t)
    return pose


# Expressions: offsets (metres, Leah's head scale: x the head's vs) of the expression
# bones, in the character's frame (+X her left, -Y forward, +Z up): brow = the inner brow
# (up, and in toward the nose when it knits), corner = the mouth's corner (down, in).
EXPRESSIONS = {
    'neutral': dict(brow=(0.0, 0.0, 0.0), corner=(0.0, 0.0, 0.0)),
    'frightened': dict(brow=(-0.0004, 0.0, 0.0024), corner=(-0.0006, 0.0, -0.0010)),   # brows up and drawn, lips tight
    'numb': dict(brow=(-0.0006, 0.0, 0.0016), corner=(-0.0004, 0.0004, -0.0024)),     # a wrecked flatness, corners down
    'grief': dict(brow=(-0.0010, 0.0, 0.0030), corner=(-0.0002, 0.0004, -0.0030)),    # brows knit and up, mouth pulled down
}


def expression(H, name, k=1.0):
    """locs entries (bone -> armature-space offset) for a take's pose_fn: expression `name` at strength k on head H."""
    e = EXPRESSIONS[name]
    s = H.vs * k
    out = {}
    for side, sx in (('l', 1.0), ('r', -1.0)):
        bx, by, bz = e['brow']
        cx, cy, cz = e['corner']
        out['brow_' + side] = (bx * sx * s, by * s, bz * s)
        out['lip_corner_' + side] = (cx * sx * s, cy * s, cz * s)
    return out


def with_expression(pose_fn, H, name, k=1.0):
    """A pose_fn with expression `name` added to its translations (rotations and scales untouched)."""
    ex = expression(H, name, k)

    def f(t):
        res = pose_fn(t)
        locs = dict(res[1])
        locs.update(ex)
        return (res[0], locs) + tuple(res[2:])
    return f


def key_take(ao, name, seconds, fps, pose_fn, step=1, post=None, skip=('jaw',)):
    """charkit.key_idle for any take (the jaw left free by default: the game drives it)."""
    return ck.key_idle(ao, name, seconds, fps, pose_fn, step=step, post=post, skip=skip)


class Take:
    """
    One take for finish(): the action `A_<anim>_<name>` keyed from pose_fn over `seconds` at
    30 fps every `step` frames; plant: the feet held where the rest pose has them (standing
    and walking-in-place takes; a sit or kneel moves them and passes plant=False).
    """

    def __init__(self, name, seconds, pose_fn, step=1, plant=True):
        self.name, self.seconds, self.pose_fn, self.step, self.plant = name, seconds, pose_fn, step, plant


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
        raise RuntimeError(f'[peoplekit] {os.path.basename(path)} takes {got}: want exactly {want}')
    print(f'[peoplekit] {os.path.basename(path)}: takes {got}')


# ---------------------------------------------------------------------------
# build plumbing: scene, materials, finish (bake, rig, takes, cull, export), previews
# ---------------------------------------------------------------------------

def new_scene():
    """An empty metric scene for a build."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = 'METRIC'
    sc.unit_settings.scale_length = 1.0
    return sc


def screen_material(name):
    """The screens' slot material (M_Screen_Front / M_Screen_Back): black with a cold emission; the runtime replaces it with the static."""
    return ck.make_material(name, None, (0, 0, 0, 1), emission=(0.75, 0.8, 0.82, 1))


def screen_pair_materials(obs):
    """[(object, material)] for screen objects, by their names."""
    return [(o, screen_material('M_Screen_Front' if o.name == 'screen_front' else 'M_Screen_Back')) for o in obs]


TRI_BUDGET = 2990  # every character under 3,000 triangles (screens and optional parts included)


def finish(name, glb, meshes, H, J, a_pose, pose_fn, seconds, extra_mats=None, ao_kw=None, preview_z=None, height=1.7, lids_tuck=True,
           head_view=True, takes=(), anim=None, idle_step=1, cull=True, budget=TRI_BUDGET):
    """
    meshes: [(object, material)] (the first is SK_<name>, the body; screens named
    screen_front / screen_back skip the bake); bake AO into each, rig to skeleton(J, H),
    rebind to the A-pose rest (arms raised a_pose degrees), key the idle `A_<anim>_Idle`
    (pose_fn over `seconds`, feet planted) and every extra take (a Take, or a keyer
    f(armature) -> action such as `lambda ao: actingtakes.stir(ao, name)`; keyed before the
    cull so their poses count as stress poses), cull the faces no pose can
    show (charkit.cull_hidden_faces: the head under the hair, limb ends inside the trunk,
    the body under a fixed housing), decimate hands, feet and limbs down to `budget`
    triangles if still over (charkit.decimate_to_budget), export the GLB (every take a clip) and the FBX (every
    take one AnimStack, read back). Returns (armature, {mesh: triangles}, [actions]).
    """
    anim = anim or name
    body = meshes[0][0]
    for ob, mat in meshes:
        if not ob.data.materials:
            ob.data.materials.append(mat)
    kw = dict(samples=48, distance=0.25 * max(0.7, height / 1.7), strength=0.8, lift=0.15)
    kw.update(ao_kw or {})
    for ob, _ in meshes:
        if ob.name.startswith('screen_'):
            continue
        tucked = []
        if lids_tuck and ob is body:
            # the eyelids (authored shut) and the mouth slot's inner fold go inside the skull
            # for the bake, or they would darken the eyes and the lips they sit against
            tucked = [v.index for v in ob.data.vertices if any(ob.vertex_groups[g.group].name.startswith('eyelid') for g in v.groups)]
            tucked += list(getattr(H, 'mouth_inner', []))
        co = {i: ob.data.vertices[i].co.copy() for i in tucked}
        for i in tucked:
            ob.data.vertices[i].co = H.skull_c
        ck.bake_ao_vertex_colors(ob, **kw)
        for i in tucked:
            ob.data.vertices[i].co = co[i]
        ck.multiply_vertex_colors(ob, lambda c, n: 0.7 + 0.3 * min(1.0, max(0.0, c.z / (0.53 * height))) ** 0.5)
    ao = ck.make_armature(skeleton(J, H))
    obs = [o for o, _ in meshes]
    ck.bind(obs, ao)
    # no baked AO ring round the face and hair (charkit.floor_vertex_colors); the face's own skin
    # (its atlas region) higher still: a collar, a scarf or a suit's box under the chin baked the
    # lower face down to 0.66 and it read as a dark smear across the jaw (ART r8 #5)
    ck.floor_vertex_colors(body, 0.66, ('head', 'jaw') + ck.FACE_BONES)
    ck.floor_vertex_colors(body, FACE_AO_FLOOR, ('head', 'jaw') + ck.FACE_BONES, uv_min=(0.5, 0.5))
    soften_face_normals(body, H)
    ck.rebind_rest(ao, obs, [('upperarm_l', (0, 1, 0), -a_pose), ('upperarm_r', (0, 1, 0), a_pose)])
    rest_ankles = {sd: ao.data.bones['calf_' + sd].tail_local.copy() for sd in ('l', 'r')}
    plant = lambda a, t: ck.plant_feet(a, rest_ankles)  # noqa: E731
    actions = [key_take(ao, f'A_{anim}_Idle', seconds, 30, pose_fn, step=idle_step, post=plant)]
    for tk in takes:
        if isinstance(tk, Take):
            actions.append(key_take(ao, f'A_{anim}_{tk.name}', tk.seconds, 30, tk.pose_fn, step=tk.step, post=plant if tk.plant else None))
        else:  # a keyer: f(armature) -> its action (art/lib/actingtakes.py: lambda ao: at.stir(ao, NAME, ...))
            actions.append(tk(ao))
    ao.animation_data.action = actions[0]
    solid = [o for o in obs if not o.name.startswith('screen_')]
    # no take may put a hand through a suit screen (fails the build: re-pose the take)
    ck.assert_hands_clear(ao, body, [o for o in obs if o.name.startswith('screen_')], actions)
    if cull and not os.environ.get('PK_NO_CULL'):  # PK_NO_CULL=1: debug a build without the cull
        ck.cull_hidden_faces(solid, ao, actions, keep_groups=('eyelid_upper_l', 'eyelid_upper_r'), optional=solid[1:])
    if budget:
        screens = sum(ck.tri_count(o) for o in obs if o.name.startswith('screen_'))
        ck.decimate_to_budget(solid, budget - screens)
    tris = {o.name: ck.tri_count(o) for o in obs}
    print(f'[{name}] triangles: {tris} total {sum(tris.values())}')
    if budget and sum(tris.values()) > budget:
        raise RuntimeError(f'[{name}] {sum(tris.values())} triangles after the decimation ladder: over the budget of {budget}')
    objs = [ao] + obs
    ck.export_glb(os.path.join(ROOT, 'public/assets/models', glb), objs)
    fbx = os.path.join(ROOT, f'art/export/unreal/SK_{name}.fbx')
    export_fbx_takes(fbx, objs, ao, actions)
    assert_takes(fbx, [a.name for a in actions])
    ao.animation_data.action = actions[0]
    return ao, tris, actions


FACE_AO_FLOOR = 0.86
FACE_SOFTEN = 0.45
FACE_SOFTEN_UNDER = 0.75


def soften_face_normals(body, H, k=FACE_SOFTEN, under=FACE_SOFTEN_UNDER, skull=None):
    """
    The face's shading normals bent toward an ellipsoid round the skull, the way a lighter
    paints a face (ART r8 #5): the lower face and the jaw's underside face the floor 25-60
    degrees (60 on the kids' small receding chins), and every scene's key is above the cast, so
    a dark wedge ran from the nose across the jaw (black under a child's lip). The face goes `k`
    of the way to the ellipsoid; under the jaw (down to the neck's top) `under` of the way, its
    target held no steeper than 12 degrees below level, so the jaw's underside takes the light
    a soft, bounce-lit form does. The painted planes (paint_face: the jaw's edge, under the jaw,
    the neck) carry the form there. Only the head's skin (its atlas region: UV u, v >= 0.5); the
    silhouette is unchanged. skull: (centre, radii) instead of the skin's bounding box.
    Unreal: the same custom normals import with the mesh (Import Normals).
    """
    me = body.data
    uvd = me.uv_layers[0].data
    z0, z1, z2, z3 = H.Z(1.452), H.Z(1.470), H.Z(1.497), H.Z(1.520)
    if skull is None:
        pts = set()
        for p in me.polygons:
            for li in p.loop_indices:
                u, v = uvd[li].uv
                co = me.vertices[me.loops[li].vertex_index].co
                if u >= 0.5 and v >= 0.5 and co.z >= z2:
                    pts.add(tuple(co))
        lo = Vector([min(p[i] for p in pts) for i in range(3)])
        hi = Vector([max(p[i] for p in pts) for i in range(3)])
        c, r = (lo + hi) / 2, (hi - lo) / 2
    else:
        c, r = Vector(skull[0]), Vector(skull[1])
    floor_z = -math.sin(math.radians(12))

    def fn(co, n, uv):
        if uv[0] < 0.5 or uv[1] < 0.5 or co.z < z0:
            return None
        d = co - c
        t = Vector((d.x / (r.x * r.x), d.y / (r.y * r.y), d.z / (r.z * r.z))).normalized()
        if t.z < floor_z:
            h = Vector((t.x, t.y, 0.0))
            h = h.normalized() if h.length > 1e-6 else Vector((0, -1, 0))
            t = (h * math.cos(math.radians(12)) + Vector((0, 0, floor_z)))
        kk = under * ck.smooth(z0, z1, co.z) + (k - under) * ck.smooth(z2, z3, co.z)
        return t, kk
    ck.bend_normals(me, fn)


def posed_z_range(frame=0):
    """The (lowest, highest) z of every visible mesh as posed at `frame` (frames a sit or a kneel)."""
    sc = bpy.context.scene
    sc.frame_set(frame)
    dg = bpy.context.evaluated_depsgraph_get()
    lo, hi = 1e9, -1e9
    for ob in sc.objects:
        if ob.type != 'MESH' or ob.hide_render:
            continue
        ev = ob.evaluated_get(dg)
        me = ev.to_mesh()
        for v in me.vertices:
            z = (ob.matrix_world @ v.co).z
            lo, hi = min(lo, z), max(hi, z)
        ev.to_mesh_clear()
    return lo, hi


def render_previews(out_prefix, height, views=(('front', 0), ('threequarter', 35), ('side', 90), ('back', 180)), res=512, head=None, frame=0,
                    zrange=None):
    """
    Review renders: orthographic, framed to the figure (it fills ~92 % of the frame
    height; `zrange` (lo, hi) frames that span instead of 0..height), a key, a fill and a
    cold rim; plus head close-ups when `head` = (z, size).
    """
    ck.assert_textures_resolve()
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
    lo, hi = zrange or (0.0, height)
    shots = [(n, d, (lo + hi) / 2, (hi - lo) * 1.08) for n, d in views]
    if head:
        shots += [('head_front', 0, head[0], head[1]), ('head_threequarter', 35, head[0], head[1])]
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


def previews(name, height, flags, H=None, ao=None, actions=()):
    """
    art/previews/SK_<name>_{front,threequarter,side,back}.png (frame 0 of the idle), the
    head close-ups SK_<name>_head_{front,threequarter}.png, and each extra take's
    SK_<name>_<Take>_{front,threequarter,side}.png. Skipped with the `no-previews` flag.
    """
    if 'no-previews' in flags:
        return
    prefix = os.path.join(ROOT, f'art/previews/SK_{name}')
    head = ((H.chin + H.crown) / 2 - 0.01, 0.36 * H.vs) if H is not None else None
    if ao is not None and actions:
        ao.animation_data.action = actions[0]
    render_previews(prefix, height, head=head)
    if ao is not None:
        for act in actions[1:]:
            ao.animation_data.action = act
            render_previews(f'{prefix}_{act.name.split("_")[-1]}', height, views=(('front', 0), ('threequarter', 35), ('side', 90)),
                            zrange=posed_z_range(0))
        if actions:
            ao.animation_data.action = actions[0]
    bpy.context.scene.frame_set(0)


def head_previews(name, H, flags):
    """Kept for scripts that call it: the head close-ups are part of previews(H=...) now."""
    return


def save_blend(name, img):
    """art/source/SK_<name>.blend (the texture linked relative to it), written only when it changed (charkit.save_blend)."""
    img.filepath = f'//../textures/T_{name}_D.png'
    ck.save_blend(os.path.join(ROOT, f'art/source/SK_{name}.blend'))
    # back to the absolute path: the session's own file is never saved, so a relative path
    # would leave the previews rendered after this without their texture (magenta)
    img.filepath = os.path.join(ROOT, f'art/textures/T_{name}_D.png')
    print(f'[{name}] done')


_TALLY = [0]


def tally(b, label):
    """With CAST_TALLY=1 in the environment, print the triangles added since the last call (budget work)."""
    n = sum(len(f[0]) - 2 for f in b.faces)
    if os.environ.get('CAST_TALLY'):
        print(f'[tally] {label}: {n - _TALLY[0]}')
    _TALLY[0] = n
