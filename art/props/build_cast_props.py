"""
The cast's hand props (asset ids in src/data/assets.json):

    <blender python> art/props/build_cast_props.py

SM_PortableTV (model.prop.portable_tv): the small battery TV Leah's mother tunes to
static in P.1 and hands to Leah ("Hold this against you. Like a teddy bear."): a
late-80s black-and-white portable (a "SOLARTEC TV-5"), 0.20 x 0.16 x 0.15 m. A charcoal
moulded cabinet with bevelled edges, its section tapering over the tube's hump to the
back plate (battery door, model label, DC jack); the face: the curved CRT in a recess
behind a raised bezel with the maker's name on its chin, a brushed aluminium control
panel (a perforated grille plate, the VHF/UHF band window and its needle, the knurled
tuning and volume knobs in printed tick skirts, the battery lamp's window over BATT,
two push buttons), a chrome brand plate; a moulded carry handle on pivot bosses, a
three-section telescopic antenna on a swivel, rubber feet. Wear: pale scuffed edges,
grime in the corners, a child's star sticker half peeled off the side, masking tape
with "KITCHEN" in biro on top. The battery lamp's window is where P.1's lamp goes
(p1.ts TV_LED_AT: x 0.066, 0.056 up, on the face plane: keep LED in step).

Mesh names: `SM_PortableTV` (the cabinet), `emit_screen` (the glass: a 4 x 3 grid
domed out of its recess like a CRT's face, UVs on a painted frame of snow in the atlas;
a scene that wants the moving static gives it the runtime's static material: P.1 and
P.2 call BaseScene.liveScreen on it), `SOCKET_Light` (just in front of the glass: the
cold screen light), `SOCKET_Grip` (the middle of the carry handle: parent it to a hand
bone), `UCX_SM_PortableTV_00`. Pivot at the base centre, front -Y, metres; 256 px
atlas `T_CastProps_D`, AO in vertex colour. Exports: public/assets/models/props/
SM_PortableTV.glb, art/export/unreal/props/SM_PortableTV.fbx (read back by
charkit.assert_fbx_unreal_prop), art/source/SM_CastProps.blend.

SM_Slipper (model.prop.slipper): one of the mother's grey felt slippers (her left: the pair she
wears in SK_Mother), lying on its side where it came off her foot when she was dragged out
of Leah's room (P.1: the thing the empty room keeps). 0.235 m long: a felt upper worn
smooth at the toe with a darker binding round the foot's opening, the opening itself (the
dark worn lining, a quad just proud of the upper), a thin rubber sole gone pale at the heel.
Pivot under the sole's middle, toe toward -Y, metres; lay it on its side with the placement's
own rotation (the scene's mark). Mesh `SM_Slipper`, `UCX_SM_Slipper_00`; the same atlas.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'lib'))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402
import propkit as pk  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
N = 256

# --- the set's dimensions (metres; Blender: x across, -Y its front, z up; pivot base centre)
W, Hh, D = 0.200, 0.160, 0.150
Z0 = 0.004                      # on its rubber feet
ZC = Z0 + Hh / 2                # the cabinet's centre height
FRONT = -D / 2                  # the face plane (P.1's battery lamp sits proud of it: p1.ts TV_LED_AT)
LIP = 0.006                     # the face's moulded lip (the front edge's bevel)
FW, FH = W - 2 * LIP, Hh - 2 * LIP                # the face outline (chamfered corners)
FX0, FZ0 = -FW / 2, ZC - FH / 2                   # the face's bottom-left
# the screen opening in the face (left of the control panel) and the CRT recess behind it
SX0, SX1, SZ0, SZ1 = -0.086, 0.026, 0.027, 0.127
RECESS = 0.010                  # how deep the glass sits behind the face
BULGE = 0.0055                  # the CRT's curvature (the glass domes out toward the face)
INSET = 0.0025                  # the recess walls narrow by this at the glass
# the control panel (right of the screen): grille, band window, dials, battery lamp, buttons
DIALS = ((0.046, 0.0795, 0.0105), (0.077, 0.0795, 0.0085))   # (x, z, radius): tuning, volume
LED = (0.049, 0.083, 0.0505, 0.0615)                         # the battery lamp's window (x0 x1 z0 z1)

# --- atlas (256 px, rows bottom-up)
R_FACE = (0, 128, 128, 256)     # the face, mapped flat over the face outline
R_CASE = (128, 128, 256, 256)   # the cabinet round its sides (u round the section by length, v front -> back)
R_BACK = (128, 64, 192, 128)    # the back plate: battery door, label, DC jack
R_GRILLE = (192, 64, 256, 128)  # the speaker grille plate
R_SNOW = (0, 64, 64, 128)       # the glass's still frame of snow (a scene gives it live static)
R_METAL = (64, 64, 96, 80)      # chrome: antenna, handle pivots
R_HANDLE = (64, 80, 96, 96)     # the carry handle's moulded plastic
R_DIAL = (96, 64, 128, 96)      # knurled knob sides
R_DIAL_CAP = (64, 96, 96, 128)  # a knob's face (its pointer)
R_DARK = (96, 96, 112, 112)     # the recess walls, the lamp's housing
R_RUBBER = (112, 96, 128, 112)
R_TAPE = (0, 32, 64, 48)        # masking tape: "KITCHEN" in biro
R_PLATE = (0, 48, 64, 64)       # the brand plate
R_BUTTON = (96, 112, 128, 128)
R_FELT = (64, 32, 128, 64)      # the slipper's felt upper (u round the foot, v heel -> toe)
R_FELT_SOLE = (128, 32, 160, 64)
R_FELT_IN = (160, 32, 192, 64)  # the opening: the worn lining, dark
SLIPPER = (0.235, 0.088, 0.062)  # length, width, height


def face_uv(x, z):
    """A point on the face -> (u, v) in R_FACE (the face is mapped flat)."""
    return ((x - FX0) / FW, (z - FZ0) / FH)


def socket(name, at, parent, coll):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = 'PLAIN_AXES'
    e.empty_display_size = 0.03
    coll.objects.link(e)
    e.parent = parent
    e.location = Vector(at)
    return e


def section(w, h, c):
    """The cabinet's chamfered section (x, z) round its centre, counter-clockwise from the bottom's left end."""
    hw, hh = w / 2, h / 2
    return [(-hw + c, -hh), (hw - c, -hh), (hw, -hh + c), (hw, hh - c), (hw - c, hh), (-hw + c, hh), (-hw, hh - c), (-hw, -hh + c)]


def perim_u(pts):
    """u round a closed section by length (n + 1 values, 0 .. 1)."""
    L = [0.0]
    for i in range(len(pts)):
        a, b = pts[i], pts[(i + 1) % len(pts)]
        L.append(L[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    return [v / L[-1] for v in L]


# u round the full section, so the paint can find the faces: bottom, sides, top, the bevels
_U = perim_u(section(W, Hh, 0.014))
BOTTOM_U, SIDE_R_U, TOP_U, SIDE_L_U = (_U[0], _U[1]), (_U[2], _U[3]), (_U[4], _U[5]), (_U[6], _U[7])
CORNER_U = [_U[k] for k in range(8)]


# ---------------------------------------------------------------------------
# paint
# ---------------------------------------------------------------------------

FONT = {
    'A': ['010', '101', '111', '101', '101'], 'B': ['110', '101', '110', '101', '110'], 'C': ['011', '100', '100', '100', '011'],
    'E': ['111', '100', '110', '100', '111'], 'F': ['111', '100', '110', '100', '100'], 'H': ['101', '101', '111', '101', '101'],
    'I': ['111', '010', '010', '010', '111'], 'K': ['101', '110', '100', '110', '101'], 'L': ['100', '100', '100', '100', '111'],
    'M': ['101', '111', '111', '101', '101'], 'N': ['101', '111', '111', '111', '101'], 'O': ['010', '101', '101', '101', '010'],
    'R': ['110', '101', '110', '101', '101'], 'S': ['011', '100', '010', '001', '110'], 'T': ['111', '010', '010', '010', '010'],
    'U': ['101', '101', '101', '101', '111'], 'V': ['101', '101', '101', '101', '010'], 'D': ['110', '101', '101', '101', '110'],
    '5': ['111', '100', '110', '001', '110'], '6': ['011', '100', '111', '101', '111'], '-': ['000', '000', '111', '000', '000'],
    ' ': ['000', '000', '000', '000', '000'],
}


def text(P, r, x, y, s, col, k=1.0, jitter=0.0):
    """3x5 pixel type into region r: (x, y) its bottom-left pixel (rows bottom-up)."""
    R = P.reg(r)
    c = P.hex(col)
    for i, ch in enumerate(s.upper()):
        g = FONT.get(ch, FONT[' '])
        dy = int(round((P.rng.random() - 0.5) * 2 * jitter))
        for row, line in enumerate(g):
            for q, bit in enumerate(line):
                if bit == '1':
                    yy, xx = y + 4 - row + dy, x + 4 * i + q
                    if 0 <= yy < R.shape[0] and 0 <= xx < R.shape[1]:
                        R[yy, xx] = R[yy, xx] * (1 - k) + c * k


def fpx(x, z):
    """A face point -> pixel (x, y) inside R_FACE."""
    u, v = face_uv(x, z)
    return int(round(u * (R_FACE[2] - R_FACE[0]))), int(round(v * (R_FACE[3] - R_FACE[1])))


def face_rect(P, x0, z0, x1, z1, col=None, f=None):
    a, b = fpx(x0, z0)
    c, d = fpx(x1, z1)
    R = P.reg(R_FACE)
    if col is not None:
        R[b:d, a:c] = P.hex(col)
    if f is not None:
        R[b:d, a:c] *= f
    return a, b, c, d


def star_mask(h, w, cx, cy, r0, r1):
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    ang = np.arctan2(yy - cy, xx - cx)
    rr = np.hypot(xx - cx, yy - cy)
    a2 = np.abs(np.mod(ang - np.pi / 2 + np.pi / 5, 2 * np.pi / 5) - np.pi / 5) / (np.pi / 5)
    return rr < r0 + r1 * (1 - a2) ** 1.6, xx, yy


def paint_case(P):
    """The cabinet: charcoal moulded plastic, a fine pebble grain, worn pale on the bevels."""
    P.fill(R_CASE, '#3e3c37')
    P.mottle(R_CASE, 18, 0.07)
    P.grain(R_CASE, 0.06)
    C = P.reg(R_CASE)
    ch, cw = C.shape[:2]
    for u in CORNER_U:  # the bevels catch hands and go pale and shiny
        x = int(u * cw)
        C[:, max(0, x - 1):x + 2] *= 1.3
    C[:, int(BOTTOM_U[0] * cw):int(BOTTOM_U[1] * cw)] *= 0.7
    C[int(ch * 0.30):int(ch * 0.30) + 1, :] *= 0.68   # the mould's parting line
    for (u0, u1) in (SIDE_L_U, SIDE_R_U, TOP_U):        # cooling slots over the tube's hump
        for k in range(5):
            x = int((u0 + (u1 - u0) * (0.2 + 0.15 * k)) * cw)
            C[int(ch * 0.66):int(ch * 0.9), x:x + 2] *= 0.3
    for _ in range(70):  # scuffs
        x, y = int(P.rng.integers(0, cw)), int(P.rng.integers(0, ch))
        C[y:y + 1, x:x + int(P.rng.integers(1, 4))] *= P.rng.uniform(1.15, 1.45)
    for _ in range(10):  # grime where it was handled and set down
        P.stain(R_CASE, P.rng.uniform(0, cw), P.rng.uniform(0, ch * 0.5), P.rng.uniform(3, 7), P.rng.uniform(2, 5), '#2a2620', k=0.25, rim=0.92)
    # a child's gold star on the left side, half peeled; its ghost (a pale outline) on the top
    for (u0, u1), (fx, fy), col, k in ((SIDE_L_U, (0.5, 0.32), '#cc9c36', 0.8), (TOP_U, (0.28, 0.2), '#8a8470', 0.35)):
        cx = (u0 + (u1 - u0) * fx) * cw
        m, xx, yy = star_mask(ch, cw, cx, fy * ch, 2.4, 4.0)
        C[m] = C[m] * (1 - k) + P.hex(col) * k
        peel = m & (xx > cx + 1) & (yy > fy * ch)
        C[peel] = C[peel] * 0.5 + P.hex('#d4ccb0') * 0.5


def paint_face(P):
    P.fill(R_FACE, '#312f2b')
    P.mottle(R_FACE, 14, 0.06)
    P.grain(R_FACE, 0.05)
    F = P.reg(R_FACE)
    # the control panel: a brushed aluminium inset, a dark keyline round it
    a, b, c, d = face_rect(P, 0.031, 0.015, 0.091, 0.153, col='#7e7b70')
    for y in range(b, d):
        F[y, a:c] *= 0.94 + 0.12 * P.rng.random()
    F[b:d, a - 1:a] = P.hex('#161614')
    F[b - 1:b, a:c] = P.hex('#161614')
    F[d - 1:d, a:c] *= 1.25
    face_rect(P, 0.035, 0.111, 0.088, 0.150, col='#1c1c1a')   # the grille plate's shadow gap
    # the band window: a cream scale, ticks, VHF / UHF, the red needle
    a2, b2, c2, d2 = face_rect(P, 0.036, 0.095, 0.088, 0.107, col='#cdbf94')
    for x in range(a2 + 1, c2 - 1, 3):
        F[b2:b2 + 2, x] = P.hex('#2a2418')
    text(P, R_FACE, a2 + 2, b2 + 2, 'VHF', '#3a3020', 0.8)
    text(P, R_FACE, c2 - 14, b2 + 2, 'UHF', '#3a3020', 0.8)
    nx = a2 + int((c2 - a2) * 0.58)
    F[b2:d2, nx:nx + 1] = P.hex('#b0281a')
    F[b2 - 1:b2, a2:c2] = P.hex('#141412')
    F[d2:d2 + 1, a2:c2] = P.hex('#9a9688')
    # the knobs' skirts: rings of printed ticks, the knob's shadow
    yy, xx = np.mgrid[0:F.shape[0], 0:F.shape[1]].astype(np.float32)
    for x, z, r in DIALS:
        cx, cy = fpx(x, z)
        rp = r / FW * (R_FACE[2] - R_FACE[0])
        rr = np.hypot(xx - cx, yy - cy)
        ang = np.arctan2(yy - cy, xx - cx)
        ticks = (rr > rp + 1.0) & (rr < rp + 2.8) & (np.mod(ang + 4.0, 0.45) < 0.18) & (yy > cy - rp * 0.5)
        F[ticks] = P.hex('#1a1a18')
        F[rr <= rp + 0.9] *= 0.5
    # the battery lamp's window (p1.ts lights its lamp in it), BATT under it
    a3, b3, c3, d3 = face_rect(P, LED[0] - 0.002, LED[2] - 0.002, LED[1] + 0.002, LED[3] + 0.002, col='#111211')
    F[b3 - 1:b3, a3:c3] = P.hex('#a8a598')
    text(P, R_FACE, *fpx(0.057, 0.040), 'BATT', '#1e1e1c', 0.85)
    # the screen's bezel: a raised mid-grey frame, a highlight on its top lip, a dark keyline
    # into the tube, its corners rounded by a texel
    a4, b4, c4, d4 = face_rect(P, SX0 - 0.0058, SZ0 - 0.0058, SX1 + 0.0058, SZ1 + 0.0058, col='#58564c')
    for y in range(b4, d4):
        F[y, a4:c4] *= 0.9 + 0.12 * (y - b4) / max(1, d4 - b4)
    F[d4 - 1:d4, a4 + 1:c4 - 1] *= 1.35
    F[b4:b4 + 1, a4 + 1:c4 - 1] *= 0.7
    for (y_, x_) in ((b4, a4), (b4, c4 - 1), (d4 - 1, a4), (d4 - 1, c4 - 1)):
        F[y_, x_] = P.hex('#312f2b')
    face_rect(P, SX0 - 0.0012, SZ0 - 0.0012, SX1 + 0.0012, SZ1 + 0.0012, col='#0b0b0b')
    text(P, R_FACE, *fpx(0.060, 0.0185), 'TV-5', '#2a2a26', 0.8)
    # wear: grime in the corners and along the foot, scratches, thumb-polish round the knobs
    for _ in range(14):
        P.stain(R_FACE, P.rng.uniform(0, 128), P.rng.uniform(0, 22), P.rng.uniform(3, 9), P.rng.uniform(2, 5), '#24221c', k=0.3, rim=0.9)
    for _ in range(4):
        P.stain(R_FACE, P.rng.uniform(0, 128), P.rng.uniform(100, 128), P.rng.uniform(4, 10), P.rng.uniform(2, 4), '#24221c', k=0.22, rim=0.92)
    for _ in range(30):
        x0, y0 = P.rng.uniform(0, 128), P.rng.uniform(0, 128)
        P.line(R_FACE, (x0, y0), (x0 + P.rng.uniform(-6, 6), y0 + P.rng.uniform(-3, 3)), 1.3)
    for x, z, r in DIALS:
        cx, cy = fpx(x, z)
        rr = np.hypot(xx - cx, yy - cy)
        ring = (rr > r / FW * 128 + 3) & (rr < r / FW * 128 + 6)
        F[ring] *= 1.08


def paint_parts(P):
    # the grille plate: punched slots in perforated steel, dusty along its foot
    P.fill(R_GRILLE, '#3a3934')
    G = P.reg(R_GRILLE)
    for y in range(3, 62, 4):
        for x in range(3, 61, 5):
            G[y:y + 2, x:x + 3] = P.hex('#0e0e0d')
    P.grain(R_GRILLE, 0.08)
    G[0:3, :] *= 0.6
    G[61:64, :] *= 1.3
    # the glass's still frame of snow (UV 0..1 over the glass; a scene replaces it), the tube's vignette
    S = P.reg(R_SNOW)
    S[:] = (0.3 + 0.45 * P.rng.random(S.shape[:2]))[..., None] * P.hex('#aeb8c4')
    yy, xx = np.mgrid[0:S.shape[0], 0:S.shape[1]].astype(np.float32)
    S *= (1 - 0.45 * (((xx - 31.5) / 32) ** 2 + ((yy - 31.5) / 32) ** 2))[..., None]
    S[20:24] *= 1.2
    # the back plate: the battery door, the model label, the DC jack, four screws
    P.fill(R_BACK, '#34322e')
    P.grain(R_BACK, 0.06)
    B = P.reg(R_BACK)
    B[6:34, 8:56] *= 0.85
    for sl in ((slice(6, 7), slice(8, 56)), (slice(33, 34), slice(8, 56)), (slice(6, 34), slice(8, 9)), (slice(6, 34), slice(55, 56))):
        B[sl] *= 0.6
    B[18:22, 28:36] *= 0.6
    B[40:56, 10:44] = P.hex('#b8b0a0')
    text(P, R_BACK, 12, 49, 'SOLARTEC', '#2a2620', 0.9)
    text(P, R_BACK, 12, 42, 'TV-5', '#2a2620', 0.9)
    B[44:50, 48:54] = P.hex('#101010')
    for (x, y) in ((4, 4), (58, 4), (4, 58), (58, 58)):
        B[y:y + 2, x:x + 2] = P.hex('#8a8880')
    # small parts
    P.fill(R_METAL, '#9a9a92')
    P.grain(R_METAL, 0.12)
    P.reg(R_METAL)[:, ::4] *= 1.25
    P.fill(R_HANDLE, '#2e2d29')
    P.grain(R_HANDLE, 0.06)
    P.reg(R_HANDLE)[7:9, :] *= 1.3
    P.fill(R_DIAL, '#1f1f1d')
    P.reg(R_DIAL)[:, ::3] *= 1.6            # knurling
    P.reg(R_DIAL)[0:3, :] = P.hex('#8a8880')  # the chrome ring at the knob's base
    P.fill(R_DIAL_CAP, '#262624')
    Dc = P.reg(R_DIAL_CAP)
    yy, xx = np.mgrid[0:32, 0:32].astype(np.float32)
    rr = np.hypot(xx - 15.5, yy - 15.5)
    Dc[rr < 13] *= 1.25
    Dc[(np.abs(xx - 15.5) < 1.6) & (yy > 15) & (rr < 14)] = P.hex('#d8d4c4')   # the pointer
    P.fill(R_DARK, '#121212')
    P.fill(R_RUBBER, '#1a1918')
    P.fill(R_BUTTON, '#4a4842')
    P.reg(R_BUTTON)[12:16, :] *= 1.3
    # masking tape: "KITCHEN" in blue biro, torn ends, a tea ring
    P.fill(R_TAPE, '#c2b07e')
    P.grain(R_TAPE, 0.06)
    T = P.reg(R_TAPE)
    T[:, 0:2] *= 0.8
    T[:, 62:64] *= 0.8
    text(P, R_TAPE, 4, 5, 'KITCHEN', '#2a3070', 0.85, jitter=0.6)
    P.stain(R_TAPE, 52, 8, 6, 4, '#8a7448', k=0.3, rim=0.85)
    # the brand plate: chrome, black-filled letters
    P.fill(R_PLATE, '#a4a29a')
    P.grain(R_PLATE, 0.08)
    text(P, R_PLATE, 16, 6, 'SOLARTEC', '#141414', 1.0)
    P.reg(R_PLATE)[0:2, :] *= 0.6
    P.reg(R_PLATE)[14:16, :] *= 1.3


def paint_slipper(P):
    """The mother's felt slipper (SK_Mother's own grey-blue felt, art/build_parents.py R_BOOT): pilled, flattened, dirty at the toe."""
    P.fill(R_FELT, '#5a6068')
    P.grain(R_FELT, 0.10)
    F = P.reg(R_FELT)
    F *= (0.9 + 0.2 * P.rng.random((F.shape[0] // 2, F.shape[1] // 2, 1))).repeat(2, 0).repeat(2, 1)   # pilling
    F[26:32, :] *= 0.72                         # the toe's grime (v runs heel -> toe)
    F[0:3, :] *= 0.8
    F[:, 0:2] *= 0.78                           # the seam along the sole
    F[:, 62:64] *= 0.78
    P.stain(R_FELT, 40, 18, 7, 5, '#3a3c40', k=0.35, rim=0.8)
    P.fill(R_FELT_SOLE, '#2a2624')
    P.grain(R_FELT_SOLE, 0.10)
    S = P.reg(R_FELT_SOLE)
    S[0:8, :] *= 1.35                           # worn pale at the heel
    S[::4, :] *= 0.8                            # the tread's ribs
    P.fill(R_FELT_IN, '#1c1a1c')
    P.grain(R_FELT_IN, 0.12)
    I = P.reg(R_FELT_IN)  # noqa: E741
    I[0:3, :] = P.hex('#3e4248')                # the binding round the opening
    I[29:32, :] = P.hex('#3e4248')
    I[:, 0:3] = P.hex('#3e4248')
    I[:, 29:32] = P.hex('#3e4248')


def paint(path):
    P = pk.Paint(N, seed=5)
    P.fill((0, 0, N, N), '#1a1a19')
    paint_case(P)
    paint_face(P)
    paint_parts(P)
    paint_slipper(P)
    P.posterize(48)
    return P.save(path, 'T_CastProps_D')


# ---------------------------------------------------------------------------
# geometry
# ---------------------------------------------------------------------------

def oriented(m, pts, r, uvs, outward):
    """A polygon wound to face `outward`."""
    pts = [Vector(p) for p in pts]
    n = (pts[1] - pts[0]).cross(pts[2] - pts[0])
    if n.dot(Vector(outward)) < 0:
        pts, uvs = pts[::-1], uvs[::-1]
    m.quad(pts, r, uvs)


def portable_tv(mat, coll):
    m = pk.PMesh(atlas=N, density=640)
    # --- the cabinet: the face's lip, the full section, the tube's hump tapering to the back plate
    rings = [(FRONT, FW, FH, 0.007), (FRONT + LIP, W, Hh, 0.014), (0.012, W, Hh, 0.014), (0.050, W - 0.03, Hh - 0.026, 0.02),
             (D / 2, W - 0.06, Hh - 0.05, 0.016)]
    vs = [0.0, 0.06, 0.55, 0.85, 1.0]
    R3 = [[Vector((x, y, ZC + z)) for x, z in section(w, h, c)] for y, w, h, c in rings]
    U = [perim_u(section(w, h, c)) for _, w, h, c in rings]
    for j in range(len(rings) - 1):
        for k in range(8):
            k1 = (k + 1) % 8
            q = [R3[j][k], R3[j][k1], R3[j + 1][k1], R3[j + 1][k]]
            uv = [(U[j][k], vs[j]), (U[j][k + 1], vs[j]), (U[j + 1][k + 1], vs[j + 1]), (U[j + 1][k], vs[j + 1])]
            mid = (q[0] + q[1]) / 2
            oriented(m, q, R_CASE, uv, (mid.x, 0, mid.z - ZC))
    # the back plate (flat), the face round the screen opening (flat, eight pieces: no T-junctions)
    back = R3[-1]
    bw, bh = rings[-1][1] / 2, rings[-1][2] / 2
    oriented(m, back, R_BACK, [(0.5 - p.x / bw * 0.5, 0.5 + (p.z - ZC) / bh * 0.5) for p in back], (0, 1, 0))
    f = R3[0]
    h0, h1, h2, h3 = (Vector((SX0, FRONT, SZ0)), Vector((SX1, FRONT, SZ0)), Vector((SX1, FRONT, SZ1)), Vector((SX0, FRONT, SZ1)))
    pieces = [(f[0], f[1], h1, h0), (f[1], f[2], h1), (f[2], f[3], h2, h1), (f[3], f[4], h2), (f[4], f[5], h3, h2), (f[5], f[6], h3),
              (f[6], f[7], h0, h3), (f[7], f[0], h0)]
    for pc in pieces:
        oriented(m, pc, R_FACE, [face_uv(p.x, p.z) for p in pc], (0, -1, 0))
    # --- the CRT's recess: the opening's walls step back to the glass
    yi = FRONT + RECESS
    inner = [Vector((SX0 + INSET, yi, SZ0 + INSET)), Vector((SX1 - INSET, yi, SZ0 + INSET)), Vector((SX1 - INSET, yi, SZ1 - INSET)),
             Vector((SX0 + INSET, yi, SZ1 - INSET))]
    outer = [h0, h1, h2, h3]
    cx, cz = (SX0 + SX1) / 2, (SZ0 + SZ1) / 2
    for k in range(4):
        k1 = (k + 1) % 4
        q = [outer[k], outer[k1], inner[k1], inner[k]]
        mid = (q[0] + q[1]) / 2
        oriented(m, q, R_DARK, [(0, 0), (1, 0), (1, 1), (0, 1)], (cx - mid.x, 0, cz - mid.z))
    # --- the speaker grille plate (proud of the panel), the brand plate under the screen
    m.box((0.0615, FRONT - 0.0008, 0.1305), (0.050, 0.0016, 0.036), R_GRILLE, by_size=False)
    m.box((-0.062, FRONT - 0.0006, 0.0170), (0.038, 0.0012, 0.0085), R_PLATE, by_size=False)
    # --- the knobs: knurled, tapering a little, a face with the pointer
    for x, z, r in DIALS:
        p0, p1 = Vector((x, FRONT, z)), Vector((x, FRONT - 0.011, z))
        m.cyl(p0, p1, r, 10, R_DIAL, caps=False, r1=r * 0.9)
        n = 10
        cap = [p1 + Vector((math.cos(2 * math.pi * k / n) * r * 0.9, 0, math.sin(2 * math.pi * k / n) * r * 0.9)) for k in range(n)]
        oriented(m, cap, R_DIAL_CAP, [(0.5 + 0.5 * math.cos(2 * math.pi * k / n), 0.5 + 0.5 * math.sin(2 * math.pi * k / n)) for k in range(n)], (0, -1, 0))
    # --- two push buttons (power, AFC) at the panel's foot
    for x in (0.044, 0.064):
        m.box((x, FRONT - 0.0015, 0.0285), (0.012, 0.003, 0.0075), R_BUTTON, by_size=False)
    # --- the battery lamp's housing: a shallow dark hood over and under its window
    lx0, lx1, lz0, lz1 = LED
    for zz in (lz0 - 0.0016, lz1 + 0.0016):
        m.box(((lx0 + lx1) / 2, FRONT - 0.0012, zz), (lx1 - lx0 + 0.004, 0.0024, 0.0012), R_DARK, by_size=False)
    # --- rubber feet
    for x in (-0.07, 0.07):
        for y in (-0.05, 0.0):
            m.box((x, y, Z0 / 2), (0.022, 0.018, Z0), R_RUBBER, by_size=False)
    # --- the carry handle: a moulded bar on two pivot bosses, swung up and back
    for s in (-1, 1):
        m.cyl((s * W / 2, 0.006, ZC + 0.045), (s * (W / 2 + 0.006), 0.006, ZC + 0.045), 0.010, 8, R_METAL)
    hp = [Vector((W / 2 + 0.003, 0.006, ZC + 0.045)), Vector((W / 2 + 0.004, 0.016, ZC + 0.092)), Vector((W / 2 - 0.016, 0.021, ZC + 0.108)),
          Vector((0.0, 0.023, ZC + 0.112))]
    hp = hp + [Vector((-p.x, p.y, p.z)) for p in reversed(hp[:-1])]
    hr = []
    for i, p in enumerate(hp):
        t = (hp[min(i + 1, len(hp) - 1)] - hp[max(i - 1, 0)]).normalized()
        out = Vector((p.x, 0, p.z - ZC)).normalized()
        out = (out - t * out.dot(t)).normalized()
        side = t.cross(out).normalized()
        hr.append([p + side * sx * 0.008 + out * oy * 0.0035 for sx, oy in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    nh = len(hr) - 1
    for i in range(nh):
        c0 = (hp[i] + hp[i + 1]) / 2
        for k in range(4):
            k1 = (k + 1) % 4
            q = [hr[i][k], hr[i][k1], hr[i + 1][k1], hr[i + 1][k]]
            mid = (q[0] + q[1] + q[2] + q[3]) / 4
            oriented(m, q, R_HANDLE, [(i / nh, k / 4), ((i + 1) / nh, k / 4), ((i + 1) / nh, (k + 1) / 4), (i / nh, (k + 1) / 4)], mid - c0)
    # --- the telescopic antenna: a swivel on the back right, three sections raked back and out, a ball tip
    a0 = Vector((W / 2 - 0.035, D / 2 - 0.03, ZC + Hh / 2 - 0.004))
    a1 = a0 + Vector((0.05, 0.075, 0.25))
    m.box(a0, (0.014, 0.014, 0.010), R_DARK, by_size=False)
    m.cyl(a0, a0.lerp(a1, 0.4), 0.0032, 5, R_METAL)
    m.cyl(a0.lerp(a1, 0.4), a0.lerp(a1, 0.72), 0.0025, 5, R_METAL)
    m.cyl(a0.lerp(a1, 0.72), a1, 0.0018, 5, R_METAL)
    m.box(a1, (0.006, 0.006, 0.006), R_METAL, by_size=False)
    # --- masking tape across the top: KITCHEN
    tp = ZC + Hh / 2 + 0.0006
    m.quad([Vector((-0.075, -0.055, tp)), Vector((-0.012, -0.058, tp)), Vector((-0.011, -0.041, tp)), Vector((-0.074, -0.038, tp))], R_TAPE)
    ob = m.to_object('SM_PortableTV', mat, coll)
    # --- the glass: a 4 x 3 grid domed toward the face (UV over R_SNOW: the runtime remaps it 0..1)
    g = pk.PMesh(atlas=N, density=640)
    gx0, gx1, gz0, gz1 = SX0 + INSET - 0.001, SX1 - INSET + 0.001, SZ0 + INSET - 0.001, SZ1 - INSET + 0.001

    def fn(u, v):
        bul = BULGE * (1 - (2 * u - 1) ** 2 * 0.75) * (1 - (2 * v - 1) ** 2 * 0.75)
        return Vector((gx0 + (gx1 - gx0) * u, yi + 0.0005 - bul, gz0 + (gz1 - gz0) * v))
    g.grid(fn, 4, 3, R_SNOW)
    glass = g.to_object('emit_screen', mat, coll)
    glass.parent = ob
    me = glass.data
    if me.polygons[0].normal.y > 0:
        for p in me.polygons:
            p.flip()
    socks = [socket('SOCKET_Light', (cx, FRONT - 0.03, cz), ob, coll),
             socket('SOCKET_Grip', (0.0, 0.023, ZC + 0.112), ob, coll)]
    cols = pk.ucx('SM_PortableTV', [((0, 0, Z0 + Hh / 2), (W, D, Hh + Z0))], coll)
    return ob, [glass], cols, socks


def slipper(mat, coll):
    """SM_Slipper: propkit.shoe as a low felt slipper, toe toward -Y, with the foot's opening on top of its heel half."""
    L, Wd, Ht = SLIPPER
    m = pk.PMesh(atlas=N, density=640)
    pk.shoe(m, (0, 0, 0), -90, L, Wd, Ht, R_FELT, R_FELT_SOLE)
    # the opening: from just inside the heel to the instep, following the upper's fall (shoe(): the top is
    # at height Ht over the heel third, 0.95 Ht at 0.3 of the length, 0.62 Ht at 0.62); toe along -Y
    z = lambda t: Ht * (1.0 if t <= 0.0 else (1.0 - 0.05 * t / 0.3 if t <= 0.3 else 0.95 - 0.33 * (t - 0.3) / 0.32)) + 0.0012  # noqa: E731
    y = lambda t: -(t - 0.5) * L  # noqa: E731
    hw = 0.2 * Wd
    for t0, t1 in ((0.04, 0.3), (0.3, 0.46)):
        w0, w1 = hw * (0.82 if t0 < 0.1 else 1.0), hw * (1.0 if t1 < 0.4 else 0.7)
        u0, u1 = (t0 - 0.04) / 0.42, (t1 - 0.04) / 0.42
        r = (R_FELT_IN[0], R_FELT_IN[1] + 32 * u0, R_FELT_IN[2], R_FELT_IN[1] + 32 * u1)
        m.quad([Vector((-w0, y(t0), z(t0))), Vector((w0, y(t0), z(t0))), Vector((w1, y(t1), z(t1))), Vector((-w1, y(t1), z(t1)))], r)
    ob = m.to_object('SM_Slipper', mat, coll)
    me = ob.data
    for pl in me.polygons[-2:]:
        if pl.normal.z < 0:
            pl.flip()
    cols = pk.ucx('SM_Slipper', [((0, 0, Ht / 2), (Wd, L, Ht))], coll)
    return ob, cols


def export_glb(path, objs):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    pk.plain_names(objs)  # no Blender .001 suffix on a socket or emit part
    for o in bpy.context.view_layer.objects:
        o.select_set(o in objs)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
        export_texcoords=True, export_normals=True, export_vertex_color='ACTIVE', export_attributes=False,
        export_extras=False, export_skins=False, export_animations=False, export_image_format='AUTO',
        export_materials='EXPORT', export_morph=False, export_tangents=False,
    )
    pk.finish_glb(path)  # atlases shared by URI, names checked (art/lib/glbkit.py)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    img = paint(os.path.join(ROOT, 'art/textures/T_CastProps_D.png'))
    mat = pk.make_material('M_CastProps', img)
    coll = bpy.context.scene.collection
    ob, emits, cols, socks = portable_tv(mat, coll)
    for c in cols:
        c.hide_render = True
    pk.bake_ao(ob, occluders=tuple(emits), samples=32, distance=0.03, strength=0.75, lift=0.3)
    for e in emits:
        pk.white_col(e)
    for c in cols:
        c.hide_render = False
    objs = [ob, *emits, *cols, *socks]
    tris = sum(len(p.vertices) - 2 for o in [ob, *emits] for p in o.data.polygons)
    print(f'{ob.name}: {tris} tris, {len(emits)} emit, {len(cols)} UCX, sockets {[s.name for s in socks]}')
    export_glb(os.path.join(ROOT, 'public/assets/models/props/SM_PortableTV.glb'), objs)
    pk.export_fbx(os.path.join(ROOT, 'art/export/unreal/props/SM_PortableTV.fbx'), objs, ob.name, empties=True)
    # the mother's slipper (after the set, so the set's export is untouched by it)
    sl, sl_cols = slipper(mat, coll)
    pk.bake_ao(sl, samples=32, distance=0.05, strength=0.7, lift=0.3)
    sl_objs = [sl, *sl_cols]
    print(f'{sl.name}: {sum(len(pl.vertices) - 2 for pl in sl.data.polygons)} tris, {len(sl_cols)} UCX')
    export_glb(os.path.join(ROOT, 'public/assets/models/props/SM_Slipper.glb'), sl_objs)
    pk.export_fbx(os.path.join(ROOT, 'art/export/unreal/props/SM_Slipper.fbx'), sl_objs, sl.name)
    img.filepath = '//../textures/T_CastProps_D.png'
    os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art/source/SM_CastProps.blend'), relative_remap=True)


if __name__ == '__main__':
    main()
