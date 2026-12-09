"""
Act 2 kit: the set pieces and small props of Peter's route by day (2.2) and Okoye's dampener (2.5).

    <blender python> art/props/build_act2_kit.py

Built from code like the city kit (propkit, the city kit's painting helpers and pixel font from
citykit_atlas), so it is one hand with the street it stands in. Two atlases (one material each):
  M_Act2Kit    T_Act2Kit_D    (256)  board-marked concrete, wet asphalt, the flood water, the
                                     railway bridge's riveted girder, iron, the corrugated
                                     closure, Halcyon's closure notice, a tag, the noodle bar's
                                     sign and lantern, the dampener's case, the lanyard clip
  M_Act2Cutout T_Act2Cutout_D (128, RGBA, alpha-tested) the scrape marks (glTF alphaMode MASK)

Pieces (SM_<Name>; metres, Z up, the front faces -Y; pivot at the base centre unless noted):
  SM_Underpass        The underpass on Fifth (2.2): a road underpass through a railway
                      embankment where Cutler Street runs out east. The portal is a retaining
                      wall of board-marked concrete 19 m across and 7.6 m high, the bridge's
                      riveted girder and its parapet rail along the top; the tunnel is 7 m wide,
                      4.2 m high and UNDERPASS_L long (+Y). Its floor dips 0.12 m in the middle
                      (FLOOD_Y0..FLOOD_Y1): ankle-deep flood water stands there (SM_Underpass_Water).
                      Halfway, a caged fluorescent fitting (emit_tube, the scene's light under it)
                      and a dead one nearer the mouth. The far mouth is shut by Halcyon's
                      corrugated closure (floor to soffit but for a slit of daylight at the top:
                      emit_slit) with its notice. Pivot: the portal's floor centre (the wall's
                      face at y 0); the tunnel runs back +Y. UCX: the portal wall either side of
                      the opening, the tunnel's walls, its floor (dry ends at 0, the flooded dip
                      at -0.12: the water's own film-thin collider carries her there), the closure.
                      Sockets: SOCKET_Tube (under the live fitting), SOCKET_Slit (the daylight slit).
  SM_Underpass_Water  The flood: a sheet of still, murky water with ragged ends, 7 x
                      (FLOOD_Y1 - FLOOD_Y0) m, centred on its pivot. No UCX (the set row's `water`
                      adds the walkable film; scenes.json footsteps read it as water).
  SM_NoodleSign       The noodle bar's blade sign (Peter: "Passing the noodle place. Closed."):
                      a lightbox on a bracket out from the wall at 2.9 m, NOODLES down both
                      faces over a bowl, its tubes dead; a paper lantern under it, faded, torn.
                      Pivot: on the wall (the building line) at the pavement; the sign stands
                      out -Y. UCX none (over head height).
  SM_Decal_Scrape_A   Drag marks: something hard and boxy dragged on its corner across the
                      asphalt, two long gouged lines and a smear (2.6 x 0.7 m).
  SM_Decal_Scrape_B   Scuffs: heel skids, a kick of grit, a short gouge (1.6 x 0.9 m).
  SM_LanyardClip      The lanyard's clip, broken off (2.2): a lobster clip, its swivel and a
                      torn stub of the red lanyard, lying flat (0.13 m long).
  SM_Dampener         Okoye's signal dampener (2.5): a hand-built box of old-rig parts, 110 x
                      68 x 34 mm, a toggle, an amber LED (emit_led), a coiled lead to a crocodile
                      clip, masking tape on the lid.

Writes (paths from the repository root):
  art/textures/T_Act2Kit_D.png, art/textures/T_Act2Cutout_D.png
  public/assets/models/props/SM_<Name>.glb   (web build)
  art/export/unreal/props/SM_<Name>.fbx      (Unreal: UCX_, SOCKET_, emit_; FBX read back)
  art/source/SM_Act2Kit.blend
Unreal: Combine Meshes, Import Collision; M_Act2Cutout is Masked + two-sided.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'lib'))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import propkit as pk  # noqa: E402
import charkit as ck  # noqa: E402
from citykit_atlas import Canvas, ROOT, text_width  # noqa: E402

KIT, CUT = 0, 1
MAT_NAMES = ['M_Act2Kit', 'M_Act2Cutout']
TEX_NAMES = ['T_Act2Kit_D', 'T_Act2Cutout_D']

# ---- T_Act2Kit_D regions (x0, y0, x1, y1), rows bottom-up ----
A_CONC = (0, 128, 128, 256)       # board-marked concrete, 3.2 m square at 40 texels/m, tiles
A_ASPH = (128, 128, 256, 256)     # wet asphalt, 3.2 m square, tiles
A_WATER = (0, 64, 128, 128)       # still flood water, 3.2 x 1.6 m
A_GIRDER = (128, 96, 256, 128)    # the bridge's riveted girder, 3.2 x 0.8 m, tiles across
A_IRON = (128, 64, 160, 96)       # black iron, rust (rails, cage, brackets)
A_TAG = (160, 64, 224, 96)        # a spray tag and a crossed-out STAY BRIGHT on the wall
A_STAIN = (224, 64, 256, 96)      # a dark seep (the soffit's leaks), tiles across
A_NOTICE = (0, 32, 48, 64)        # Halcyon's closure notice
A_SIGN = (48, 32, 112, 64)        # NOODLES: the blade sign's face (64 x 32: 0.9 x 0.6 m)
A_LANTERN = (112, 32, 144, 64)    # the paper lantern, faded red, torn
A_HOARD = (144, 32, 224, 64)      # corrugated closure: Halcyon blue-grey, 2 m across
A_TUBE = (224, 32, 256, 48)       # a fitting's body (white enamel, dead flies)
A_METAL = (224, 48, 256, 64)      # galvanised steel
A_DAMP = (0, 0, 64, 32)           # the dampener's case: lid (left half), sides (right half)
A_TAPE = (64, 0, 96, 16)          # masking tape, pencil
A_CLIP = (64, 16, 96, 32)         # the clip's nickel and the red lanyard (bottom half)
A_DARK = (96, 0, 112, 16)         # flat near-black
A_LEAD = (112, 0, 128, 16)        # black lead

# ---- T_Act2Cutout_D regions ----
C_SCRAPE_A = (0, 64, 128, 128)
C_SCRAPE_B = (0, 0, 128, 64)

# ---- the underpass's dimensions (metres, the piece's own frame) ----
UNDERPASS_L = 19.0
TUNNEL_HW = 3.5
TUNNEL_H = 4.2
PORTAL_HW = 9.5
PORTAL_H = 7.6
FLOOD_Y0, FLOOD_Y1 = 3.5, 15.5
DIP = 0.12
SLOPE = 2.0
WATER_Z = -0.01


def V(x, y, z):
    return Vector((x, y, z))


class KMesh(pk.PMesh):
    """propkit.PMesh whose faces remember their atlas (material slot)."""

    def __init__(self, density=40.0):
        super().__init__(atlas=256, density=density)
        self.fm = []
        self.cur = KIT

    def use(self, slot):
        self.sync()
        self.cur = slot
        return self

    def sync(self):
        while len(self.fm) < len(self.f):
            self.fm.append(self.cur)

    def qn(self, pts, r, n, uvs=None):
        """A quad (or tri) whose winding is fixed so its normal points along n."""
        p = [Vector(x) for x in pts]
        if (p[1] - p[0]).cross(p[2] - p[0]).dot(Vector(n)) < 0:
            p = p[::-1]
            uvs = (uvs if uvs is not None else [(0, 0), (1, 0), (1, 1), (0, 1)][: len(p)])[::-1]
        return self.quad(p, r, uvs)

    def trect(self, o, U, V_, u0, u1, v0, v1, r, tw, th, n, cell=None, zfn=None):
        """
        A rectangle o + U*u + V*v (u0..u1, v0..v1 metres), mapped world-continuously onto the
        tiling region r (tw x th metres a repeat), cut where the texture wraps and into cells no
        bigger than `cell` (the affine warp and the AO bake want the vertices); `zfn(p)` moves a
        point (the floor's dip).
        """
        o, U, V_ = Vector(o), Vector(U), Vector(V_)

        def cuts(a, b, t):
            xs = [a]
            k = math.floor(a / t + 1e-6) + 1
            while k * t < b - 1e-6:
                xs.append(k * t)
                k += 1
            xs.append(b)
            if cell:
                out = [xs[0]]
                for x in xs[1:]:
                    seg = x - out[-1]
                    m = max(1, int(math.ceil(seg / cell - 1e-6)))
                    base = out[-1]
                    for i in range(1, m + 1):
                        out.append(base + seg * i / m)
                xs = out
            return xs

        us, vs = cuts(u0, u1, tw), cuts(v0, v1, th)
        for i in range(len(us) - 1):
            a, b = us[i], us[i + 1]
            ka = math.floor((a + b) / 2 / tw)
            ua, ub = a / tw - ka, b / tw - ka
            for j in range(len(vs) - 1):
                c, d = vs[j], vs[j + 1]
                kc = math.floor((c + d) / 2 / th)
                va, vb = c / th - kc, d / th - kc
                pts = [o + U * a + V_ * c, o + U * b + V_ * c, o + U * b + V_ * d, o + U * a + V_ * d]
                if zfn:
                    pts = [zfn(p) for p in pts]
                self.qn(pts, r, n, [(ua, va), (ub, va), (ub, vb), (ua, vb)])

    def to_object(self, name, mats, collection=None):
        import bmesh
        self.sync()
        used = sorted(set(self.fm))
        idx = {s: i for i, s in enumerate(used)}
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v) for v in self.v], [], [f[0] for f in self.f])
        me.update()
        uvl = me.uv_layers.new(name='UVMap')
        for p, f, s in zip(me.polygons, self.f, self.fm):
            p.use_smooth = False
            p.material_index = idx[s]
            for k, li in enumerate(p.loop_indices):
                uvl.data[li].uv = f[1][k]
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bm.to_mesh(me)
        bm.free()
        for s in used:
            me.materials.append(mats[s])
        ob = bpy.data.objects.new(name, me)
        (collection or bpy.context.scene.collection).objects.link(ob)
        return ob


def socket(name, at, parent, coll):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = 'PLAIN_AXES'
    e.empty_display_size = 0.1
    e.location = at
    e.parent = parent
    coll.objects.link(e)
    return e


def finish(m, name, mats, cols, coll, socks=(), emits=()):
    ob = m.to_object(name, mats, coll)
    cobs = pk.ucx(name, cols, coll)
    for e in emits:
        e.parent = ob
    out_socks = [socket(n, at, ob, coll) for n, at in socks]
    return ob, cobs, list(emits), out_socks


# ---------------------------------------------------------------------------
# painting
# ---------------------------------------------------------------------------

def paint_kit(path):
    p = Canvas(256, seed=2202, base=(0.3, 0.3, 0.3))
    # board-marked concrete: grey with the boards' grain in horizontal bands, tie holes, stains
    p.fill(A_CONC, '#6c6a62')
    p.tmottle(A_CONC, 32, 0.12, steps=6)
    R = p.reg(A_CONC)
    for y in range(0, 128, 8):
        R[y:y + 1] *= 0.82
        R[y + 3:y + 4] *= 1.05
    for y in range(4, 128, 32):
        for x in range(10, 128, 24):
            R[y:y + 2, x:x + 2] *= 0.45
    p.streaks(A_CONC, 18, '#3e3a32', 0.22, (1, 3))
    p.speckle(A_CONC, 220, '#4a4840', 0.5)
    for _ in range(6):
        p.crack(A_CONC, int(p.rng.random() * 128), int(p.rng.random() * 128), 30, 0.55)
    # wet asphalt: dark, aggregate speckle, a sheen in the low places, tyre polish
    p.fill(A_ASPH, '#2e302e')
    p.tmottle(A_ASPH, 24, 0.18, steps=5)
    p.speckle(A_ASPH, 900, '#55564f', 0.6)
    p.speckle(A_ASPH, 500, '#1a1b1a', 0.6)
    R = p.reg(A_ASPH)
    for x0 in (30, 86):
        R[:, x0:x0 + 10] *= 1.12
    # the flood: still, murky, a cold sheen and the slit's light laid along it, a scum line
    p.fill(A_WATER, '#1c2422')
    p.mottle(A_WATER, 20, 0.18, steps=4)
    R = p.reg(A_WATER)
    h, w = R.shape[:2]
    for k in range(9):
        y = int(4 + k * 6.8 + p.rng.random() * 3)
        for x in range(w):
            if p.rng.random() < 0.55:
                yy = y + int(1.2 * math.sin(x * 0.21 + k))
                if 0 <= yy < h:
                    R[yy, x] = R[yy, x] * 0.55 + p.hex('#5a6a66') * 0.45
    for x in range(52, 76):
        for y in range(h):
            if p.rng.random() < 0.35 * (1 - abs(x - 64) / 12):
                R[y, x] = R[y, x] * 0.5 + p.hex('#8c9a92') * 0.5
    p.speckle(A_WATER, 60, '#3a4438', 0.8)
    # the girder: rusted steel, a row of rivets top and bottom, stiffeners, rust runs
    p.fill(A_GIRDER, '#4a3a2e')
    p.tmottle(A_GIRDER, 16, 0.2, steps=5)
    R = p.reg(A_GIRDER)
    for x in range(2, 128, 5):
        R[3:5, x:x + 2] *= 1.45
        R[27:29, x:x + 2] *= 1.45
    for x in range(0, 128, 32):
        R[:, x:x + 3] *= 1.18
        R[:, x + 3:x + 4] *= 0.6
    p.runs(A_GIRDER, 0, 128, 26, 14, (6, 20), '#6a3a1c', 0.55)
    # iron
    p.fill(A_IRON, '#262422')
    p.mottle(A_IRON, 6, 0.2)
    p.speckle(A_IRON, 40, '#5a3420', 0.8, 2)
    # the tag on the wall: a crossed-out STAY BRIGHT in black, a scrawl
    p.fill(A_TAG, '#6c6a62')
    p.tmottle(A_TAG, 16, 0.1)
    p.sign_text(A_TAG, 4, 4, 'STAY', '#c8c2b0', sx=1, sy=1)
    p.sign_text(A_TAG, 4, 14, 'BRIGHT', '#c8c2b0', sx=1, sy=1)
    R = p.reg(A_TAG)
    for t in np.linspace(0, 1, 90):
        x = int(2 + 50 * t)
        y = int(10 + 10 * t + 2 * math.sin(t * 17))
        R[32 - 1 - y:32 - y + 1, x:x + 2] = p.hex('#141210')
    p.text(A_TAG, 4, 23, 'THEY EAT', '#1a1614')
    # a seep stain (the soffit's leaks)
    p.fill(A_STAIN, '#3a3832')
    p.runs(A_STAIN, 0, 32, 31, 10, (10, 30), '#22211c', 0.6, (1, 3))
    p.mottle(A_STAIN, 6, 0.15)
    # the notice: cream, a teal band, CLOSED / FLOOD WORKS / HALCYON CIVIC
    p.fill(A_NOTICE, '#d6d0bc')
    p.rect(A_NOTICE, 0, 24, 48, 32, '#2f6466')
    p.text(A_NOTICE, 3, 1, 'HALCYON', '#e8e4d4')
    p.text(A_NOTICE, 3, 10, 'CLOSED', '#2a2622')
    p.text(A_NOTICE, 3, 18, 'FLOOD', '#3a3630')
    p.text(A_NOTICE, 3, 25, 'WORKS', '#3a3630')
    p.grain(A_NOTICE, 0.08)
    p.runs(A_NOTICE, 0, 48, 31, 4, (8, 20), '#8a7a5a', 0.4)
    # the noodle sign: a faded red lightbox face, NOODLES in cream, a bowl with steam
    p.fill(A_SIGN, '#7a2a20')
    p.mottle(A_SIGN, 8, 0.12)
    p.frame(A_SIGN, 0, 0, 64, 32, '#d8c8a0', 1)
    p.sign_text(A_SIGN, 4, 4, 'NOODLES', '#e8d8b0', sx=1, sy=2, gap=1, dead=(2,), dead_col='#5a2a20', shadow='#3a1410')
    R = p.reg(A_SIGN)
    for x in range(20, 44):
        for y in range(3, 9):
            if (x - 32) ** 2 / 144 + (y - 3) ** 2 / 36 <= 1:
                R[y, x] = p.hex('#e8d8b0')
    for x in (27, 32, 37):
        for y in range(10, 14):
            R[y, x + (y % 2)] = p.hex('#d8c8a0')
    p.grain(A_SIGN, 0.06)
    p.runs(A_SIGN, 0, 64, 31, 5, (6, 16), '#3a2018', 0.4)
    # the lantern: faded red paper on ribs, a torn flap showing dark
    p.fill(A_LANTERN, '#8a3426')
    p.mottle(A_LANTERN, 6, 0.2)
    p.stripes(A_LANTERN, 4, 1, '#5a2018', 0.5, axis=1)
    p.rect(A_LANTERN, 18, 8, 26, 20, '#1a100e')
    p.rect(A_LANTERN, 0, 0, 32, 3, '#2a1e14')
    p.rect(A_LANTERN, 0, 29, 32, 32, '#2a1e14')
    # corrugated closure: blue-grey paint over galvanised, ribs, rust at the foot
    p.fill(A_HOARD, '#4c5a64')
    R = p.reg(A_HOARD)
    for x in range(80):
        R[:, x] *= 0.82 + 0.3 * (0.5 + 0.5 * math.sin(x * 2 * math.pi / 8))
    p.mottle(A_HOARD, 10, 0.1)
    p.runs(A_HOARD, 0, 80, 6, 12, (4, 9), '#6a3a1c', 0.5)
    R[0:4] = R[0:4] * 0.6 + p.hex('#5a3a22') * 0.4
    # the fitting
    p.fill(A_TUBE, '#b8b4a8')
    p.speckle(A_TUBE, 30, '#2a2620', 0.8)
    p.fill(A_METAL, '#7a7c78')
    p.mottle(A_METAL, 4, 0.15)
    # the dampener: grey ABS (lid left, sides right), screw heads, a scuffed corner
    p.fill(A_DAMP, '#6a6a62')
    p.mottle(A_DAMP, 4, 0.1)
    R = p.reg(A_DAMP)
    for x, y in ((3, 3), (28, 3), (3, 28), (28, 28)):
        R[y:y + 2, x:x + 2] = p.hex('#2a2a26')
    R[:, 32:] *= 0.82
    for x in range(36, 62, 4):
        R[12:20, x:x + 2] = p.hex('#2a2a26')
    p.fill(A_TAPE, '#c8b88a')
    p.grain(A_TAPE, 0.08)
    p.text(A_TAPE, 4, 5, 'DAMP 9', '#4a4438')
    p.fill(A_CLIP, '#9a9a92')
    p.mottle(A_CLIP, 3, 0.2)
    R = p.reg(A_CLIP)
    R[0:8] = p.hex('#7e2a22')
    for y in range(0, 8, 4):
        R[y:y + 2, 12:20] *= 1.5
    p.fill(A_DARK, '#121212')
    p.fill(A_LEAD, '#1a1a1a')
    p.posterize(48)
    return p.save(path, 'T_Act2Kit_D')


def paint_cutout(path):
    p = Canvas(128, seed=2203, base=(0.3, 0.3, 0.3))
    alpha = np.zeros((128, 128), np.float32)
    # drag marks: two long gouges (a housing's corner and its strap's buckle) and a pale smear
    x0, y0, x1, y1 = C_SCRAPE_A
    for x in range(x0, x1):
        u = (x - x0) / (x1 - x0)
        for line, (yc, wob, wd) in enumerate(((y0 + 22, 3.0, 2), (y0 + 40, 2.0, 1))):
            yy = int(yc + wob * math.sin(u * 7.1 + line) + 4 * u)
            if p.rng.random() < 0.88 - 0.4 * u:
                for d in range(wd):
                    alpha[yy + d, x] = 1
                    p.img[yy + d, x] = p.hex('#9c9a90') * (0.8 + 0.3 * p.rng.random())
                alpha[yy - 1, x] = 1
                p.img[yy - 1, x] = p.hex('#1c1c1a')
        # the smear between them: grit pushed along, patchy
        for yy in range(y0 + 26, y0 + 38):
            if p.rng.random() < 0.18 * (1 - u) and abs(yy - (y0 + 32)) < 6:
                alpha[yy, x] = 1
                p.img[yy, x] = p.hex('#6a665c')
    # scuffs: heel skids (short dark arcs), a kick of grit, a gouge
    x0, y0, x1, y1 = C_SCRAPE_B
    for k in range(5):
        cx, cy = 16 + k * 22 + int(p.rng.random() * 6), 18 + int(p.rng.random() * 26)
        for t in np.linspace(-0.6, 0.6, 30):
            x = int(cx + 12 * t)
            y = int(cy + 5 * math.cos(t * 2.4) - 5)
            for d in range(2):
                if 0 <= y + d < 64:
                    alpha[y0 + y + d, x0 + x] = 1
                    p.img[y0 + y + d, x0 + x] = p.hex('#141412')
    for _ in range(120):
        x, y = int(p.rng.random() * 128), int(p.rng.random() * 64)
        if (x - 64) ** 2 / 2500 + (y - 30) ** 2 / 500 < 1:
            alpha[y0 + y, x0 + x] = 1
            p.img[y0 + y, x0 + x] = p.hex('#7a766a')
    for x in range(30, 98):
        y = int(48 + (x - 30) * 0.08)
        alpha[y0 + y, x0 + x] = 1
        p.img[y0 + y, x0 + x] = p.hex('#a8a498')
    return p.save(path, 'T_Act2Cutout_D', alpha=alpha)


# ---------------------------------------------------------------------------
# pieces
# ---------------------------------------------------------------------------

def floor_z(y):
    """The underpass floor's height at depth y: 0 at the dry ends, -DIP in the flooded middle."""
    if y <= FLOOD_Y0 or y >= FLOOD_Y1:
        return 0.0
    if y < FLOOD_Y0 + SLOPE:
        return -DIP * (y - FLOOD_Y0) / SLOPE
    if y > FLOOD_Y1 - SLOPE:
        return -DIP * (FLOOD_Y1 - y) / SLOPE
    return -DIP


def underpass(mats, coll):
    name = 'SM_Underpass'
    m = KMesh(density=40)
    m.use(KIT)
    L, hw, H = UNDERPASS_L, TUNNEL_HW, TUNNEL_H
    CT = 3.2  # concrete repeat
    # --- the portal: the retaining wall's face either side of the opening, and over it
    for s in (-1, 1):
        x0, x1 = (hw, PORTAL_HW) if s > 0 else (-PORTAL_HW, -hw)
        m.trect(V(0, 0, 0), V(1, 0, 0), V(0, 0, 1), x0, x1, 0, PORTAL_H - 0.8, A_CONC, CT, CT, (0, -1, 0), cell=3.0)
    m.trect(V(0, 0, 0), V(1, 0, 0), V(0, 0, 1), -hw, hw, H, PORTAL_H - 0.8, A_CONC, CT, CT, (0, -1, 0), cell=3.0)
    # a plinth band at the foot (splash-darkened by the AO and the stain)
    # the girder along the top, standing 0.25 m proud, and its underside
    gz0, gz1 = PORTAL_H - 0.8, PORTAL_H
    m.trect(V(0, -0.25, 0), V(1, 0, 0), V(0, 0, 1), -PORTAL_HW, PORTAL_HW, gz0, gz1, A_GIRDER, 3.2, 0.8, (0, -1, 0))
    m.qn([V(-PORTAL_HW, -0.25, gz0), V(PORTAL_HW, -0.25, gz0), V(PORTAL_HW, 0, gz0), V(-PORTAL_HW, 0, gz0)], m.sub(A_IRON, 1, 0.25), (0, 0, -1))
    m.qn([V(-PORTAL_HW, -0.25, gz1), V(PORTAL_HW, -0.25, gz1), V(PORTAL_HW, 0.4, gz1), V(-PORTAL_HW, 0.4, gz1)], m.sub(A_IRON, 1, 0.6), (0, 0, 1))
    for s in (-1, 1):
        x = s * PORTAL_HW
        m.qn([V(x, -0.25, gz0), V(x, 0, gz0), V(x, 0, gz1), V(x, -0.25, gz1)], m.sub(A_IRON, 0.25, 0.8), (s, 0, 0))
    # the parapet rail on the girder: posts every 2 m, two rails
    for i in range(10):
        x = -PORTAL_HW + 0.2 + i * (2 * PORTAL_HW - 0.4) / 9
        m.box(V(x, -0.12, gz1 + 0.55), (0.06, 0.06, 1.1), A_IRON, seed=i)
    for z in (gz1 + 0.5, gz1 + 1.08):
        m.box(V(0, -0.12, z), (2 * PORTAL_HW, 0.05, 0.05), A_IRON, seed=int(z * 10))
    # the wall's ends: short returns back into the embankment (its earth is behind the buildings)
    for s in (-1, 1):
        x = s * PORTAL_HW
        m.trect(V(x, 0, 0), V(0, 1, 0), V(0, 0, 1), 0, 2.0, 0, PORTAL_H - 0.8, A_CONC, CT, CT, (s, 0, 0), cell=3.0)
    # --- the tunnel: walls, soffit, floor (with its dip), the reveal's arris
    for s in (-1, 1):
        x = s * hw
        m.trect(V(x, 0, 0), V(0, 1, 0), V(0, 0, 1), 0, L, 0, H, A_CONC, CT, CT, (-s, 0, 0), cell=1.8)
    m.trect(V(0, 0, H), V(1, 0, 0), V(0, 1, 0), -hw, hw, 0, L, A_CONC, CT, CT, (0, 0, -1), cell=1.8)

    def dip(p):
        return Vector((p.x, p.y, floor_z(p.y)))

    m.trect(V(0, 0, 0), V(1, 0, 0), V(0, 1, 0), -hw, hw, 0, L, A_ASPH, 3.2, 3.2, (0, 0, 1), cell=1.0, zfn=dip)
    # under the walls' foot in the dip: a skirt down to the floor so no gap shows where the floor dips
    for s in (-1, 1):
        x = s * hw
        for k in range(16):
            y0 = FLOOD_Y0 + (FLOOD_Y1 - FLOOD_Y0) * k / 16
            y1 = FLOOD_Y0 + (FLOOD_Y1 - FLOOD_Y0) * (k + 1) / 16
            m.qn([V(x, y0, floor_z(y0)), V(x, y1, floor_z(y1)), V(x, y1, 0), V(x, y0, 0)], m.sub(A_CONC, 0.2, 0.12), (-s, 0, 0))
    # seep stains down the walls under the soffit's joints, a tag on the north wall
    m.use(KIT)
    for i, y in enumerate((3.0, 7.4, 11.4, 15.6)):
        s = -1 if i % 2 else 1
        x = s * (hw - 0.01)
        m.qn([V(x, y, H - 2.4), V(x, y + 0.9, H - 2.4), V(x, y + 0.9, H), V(x, y, H)], A_STAIN, (-s, 0, 0))
    x = -(hw - 0.012)
    m.qn([V(x, 6.2, 0.9), V(x, 7.8, 0.9), V(x, 7.8, 1.7), V(x, 6.2, 1.7)], A_TAG, (1, 0, 0))
    # --- the fittings: a dead one near the mouth, the live one halfway (its tube is emit_tube)
    for yy in (4.5, 10.0):
        m.box(V(0, yy, H - 0.06), (0.22, 1.3, 0.1), {'+x': A_TUBE, '-x': A_TUBE, '+y': A_TUBE, '-y': A_TUBE, '+z': A_TUBE, '-z': A_DARK if yy < 6 else A_TUBE}, seed=int(yy))
        for k in range(5):
            m.box(V(0, yy - 0.6 + k * 0.3, H - 0.16), (0.24, 0.02, 0.02), A_IRON, seed=k)
    e = KMesh(density=40)
    e.use(KIT)
    e.qn([V(-0.06, 9.42, H - 0.115), V(0.06, 9.42, H - 0.115), V(0.06, 10.58, H - 0.115), V(-0.06, 10.58, H - 0.115)], A_TUBE, (0, 0, -1))
    tube = e.to_object('emit_tube', mats, coll)
    # --- the closure at the far mouth: corrugated sheet from the floor to under the soffit, the slit
    ys = L - 0.4
    m.trect(V(0, ys, 0), V(1, 0, 0), V(0, 0, 1), -hw, hw, 0, H - 0.3, A_HOARD, 2.0, 1.6, (0, -1, 0), cell=2.0)
    m.box(V(0, ys + 0.06, (H - 0.3) / 2), (2 * hw, 0.06, H - 0.3), {'+x': A_IRON, '-x': A_IRON, '+y': A_DARK, '-y': A_IRON, '+z': A_IRON, '-z': A_IRON}, skip=('-y',))
    for x in (-2.4, 0.0, 2.4):
        m.box(V(x, ys - 0.04, (H - 0.3) / 2), (0.08, 0.06, H - 0.3), A_METAL, seed=int(x * 10))
    m.qn([V(-0.55, ys - 0.012, 1.25), V(0.55, ys - 0.012, 1.25), V(0.55, ys - 0.012, 1.95), V(-0.55, ys - 0.012, 1.95)], A_NOTICE, (0, -1, 0))
    s2 = KMesh(density=40)
    s2.use(KIT)
    s2.qn([V(-hw, ys + 0.1, H - 0.3), V(hw, ys + 0.1, H - 0.3), V(hw, ys + 0.1, H), V(-hw, ys + 0.1, H)], A_TUBE, (0, -1, 0))
    slit = s2.to_object('emit_slit', mats, coll)
    # a drain grate at the north foot of the dip
    m.qn([V(-hw + 0.05, 8.5, floor_z(8.5) + 0.005), V(-hw + 0.45, 8.5, floor_z(8.5) + 0.005),
          V(-hw + 0.45, 9.3, floor_z(9.3) + 0.005), V(-hw + 0.05, 9.3, floor_z(9.3) + 0.005)], m.sub(A_IRON, 0.4, 0.8), (0, 0, 1))
    T = 1.0
    cols = [
        ((-(hw + PORTAL_HW) / 2, T / 2, PORTAL_H / 2), (PORTAL_HW - hw, T, PORTAL_H)),
        (((hw + PORTAL_HW) / 2, T / 2, PORTAL_H / 2), (PORTAL_HW - hw, T, PORTAL_H)),
        ((-(hw + T / 2), L / 2, H / 2), (T, L, H)),
        ((hw + T / 2, L / 2, H / 2), (T, L, H)),
        ((0, FLOOD_Y0 / 2, -0.25), (2 * hw, FLOOD_Y0, 0.5)),
        ((0, (FLOOD_Y0 + FLOOD_Y1) / 2, -DIP - 0.25), (2 * hw, FLOOD_Y1 - FLOOD_Y0, 0.5)),
        ((0, (FLOOD_Y1 + L) / 2, -0.25), (2 * hw, L - FLOOD_Y1, 0.5)),
        ((0, ys + 0.1, (H - 0.3) / 2), (2 * hw, 0.3, H - 0.3)),
    ]
    socks = [('SOCKET_Tube', (0, 10.0, H - 0.3)), ('SOCKET_Slit', (0, ys, H - 0.15))]
    return finish(m, name, mats, cols, coll, socks=socks, emits=[tube, slit])


def underpass_water(mats, coll):
    """The flood's sheet: 7 m across, ragged at both ends (the shoreline on the dip's slopes)."""
    name = 'SM_Underpass_Water'
    m = KMesh(density=40)
    m.use(KIT)
    hw = TUNNEL_HW
    half = (FLOOD_Y1 - FLOOD_Y0) / 2
    n = 10
    xs = [-hw + 2 * hw * i / n for i in range(n + 1)]
    # the shore's wobble at each end (the water reaches a little up or short of the slope's foot)
    def edge(i, end):
        return (0.12 + 0.18 * pk.dhash(i, end)) * (1 if end else -1)
    rows = [-half + 0.05, -half + 1.2, 0.0, half - 1.2, half - 0.05]
    grid = []
    for j, y in enumerate(rows):
        row = []
        for i, x in enumerate(xs):
            yy = y + (edge(i, 0) if j == 0 else edge(i, 1) if j == len(rows) - 1 else 0.0)
            row.append(V(x, yy, 0))
        grid.append(row)
    for j in range(len(rows) - 1):
        for i in range(n):
            q = [grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]]
            uvs = [((p.x + hw) / (2 * hw), (p.y + half) / (2 * half)) for p in q]
            m.qn(q, A_WATER, (0, 0, 1), uvs)
    return finish(m, name, mats, [], coll)


def noodle_sign(mats, coll):
    name = 'SM_NoodleSign'
    m = KMesh(density=70)
    m.use(KIT)
    z0 = 2.9
    W, Hs, T = 0.9, 0.6, 0.1
    yc = -0.25 - W / 2
    # the bracket: a wall plate and two arms out to the box
    m.box(V(0, -0.02, z0 + Hs + 0.05), (0.12, 0.04, 0.3), A_IRON, seed=1)
    m.box(V(0, -0.02, z0 - 0.08), (0.12, 0.04, 0.2), A_IRON, seed=2)
    m.box(V(0, -0.25 / 2, z0 + Hs + 0.08), (0.04, 0.25, 0.04), A_IRON, seed=3)
    m.box(V(0, -0.25 / 2, z0 - 0.05), (0.04, 0.25, 0.04), A_IRON, seed=4)
    # the box: faces on both sides (+-X), edges in iron
    for s in (-1, 1):
        x = s * T / 2
        uvs = [(0, 0), (1, 0), (1, 1), (0, 1)] if s < 0 else [(1, 0), (0, 0), (0, 1), (1, 1)]
        m.qn([V(x, -0.25, z0), V(x, -0.25 - W, z0), V(x, -0.25 - W, z0 + Hs), V(x, -0.25, z0 + Hs)], A_SIGN, (s, 0, 0), uvs)
    m.box(V(0, yc, z0 + Hs + 0.015), (T + 0.02, W + 0.02, 0.03), A_IRON, seed=5)
    m.box(V(0, yc, z0 - 0.015), (T + 0.02, W + 0.02, 0.03), A_IRON, seed=6)
    m.box(V(0, -0.25 - W - 0.01, z0 + Hs / 2), (T + 0.02, 0.02, Hs), A_IRON, seed=7)
    m.box(V(0, -0.24, z0 + Hs / 2), (T + 0.02, 0.02, Hs), A_IRON, seed=8)
    # the lantern under the sign's outer end: ribs and paper, on a short cord
    lc = V(0, -0.25 - W + 0.18, z0 - 0.42)
    m.cyl(lc + V(0, 0, 0.16), lc + V(0, 0, 0.3), 0.004, 4, A_IRON, caps=False)
    rings = [(-0.16, 0.06), (-0.12, 0.13), (-0.04, 0.16), (0.04, 0.16), (0.12, 0.13), (0.16, 0.06)]
    for k in range(len(rings) - 1):
        (z0r, r0), (z1r, r1) = rings[k], rings[k + 1]
        m.cyl(lc + V(0, 0, z0r), lc + V(0, 0, z1r), r0, 8, A_LANTERN, caps=False, r1=r1)
    m.cyl(lc + V(0, 0, 0.16), lc + V(0, 0, 0.18), 0.065, 8, A_DARK, caps=True)
    m.cyl(lc + V(0, 0, -0.18), lc + V(0, 0, -0.16), 0.065, 8, A_DARK, caps=True)
    return finish(m, name, mats, [], coll)


def decal(mats, coll, name, r, L, Wd):
    m = KMesh()
    m.use(CUT)
    m.qn([V(-L / 2, -Wd / 2, 0.012), V(L / 2, -Wd / 2, 0.012), V(L / 2, Wd / 2, 0.012), V(-L / 2, Wd / 2, 0.012)], r, (0, 0, 1), [(0, 0), (1, 0), (1, 1), (0, 1)])
    return finish(m, name, mats, [], coll)


def lanyard_clip(mats, coll):
    """The clip off the lanyard, lying flat: a lobster claw, its swivel and ring, a torn stub of the red strap."""
    name = 'SM_LanyardClip'
    m = KMesh(density=600)
    m.use(KIT)
    nick = (A_CLIP[0], A_CLIP[1] + 8, A_CLIP[2], A_CLIP[3])
    red = (A_CLIP[0], A_CLIP[1], A_CLIP[2], A_CLIP[1] + 8)
    z = 0.006
    # the claw: a bent tube round an oval, the gate a short bar
    pts = []
    for k in range(10):
        t = math.pi * 0.15 + k / 9 * math.pi * 1.7
        pts.append(V(0.022 + 0.014 * math.cos(t), 0.009 * math.sin(t), z))
    m.tube(pts, 0.0028, 4, nick, caps=True)
    m.box(V(0.035, 0.0, z), (0.008, 0.003, 0.004), nick, seed=1)
    # the swivel and the ring
    m.box(V(0.004, 0, z), (0.012, 0.006, 0.006), nick, seed=2)
    ring = [V(-0.008 + 0.007 * math.cos(k / 8 * 2 * math.pi), 0.007 * math.sin(k / 8 * 2 * math.pi), z) for k in range(9)]
    m.tube(ring, 0.0015, 4, nick, caps=False)
    # the strap's stub: folded through the ring, torn ragged
    m.box(V(-0.045, 0.002, 0.0015), (0.07, 0.014, 0.0025), red, rot=pk.rot_z(6), seed=3)
    m.box(V(-0.086, 0.001, 0.0015), (0.016, 0.006, 0.0022), red, rot=pk.rot_z(-12), seed=4)
    m.box(V(-0.085, 0.008, 0.0015), (0.012, 0.004, 0.0022), red, rot=pk.rot_z(20), seed=5)
    return finish(m, name, mats, [], coll)


def dampener(mats, coll):
    name = 'SM_Dampener'
    m = KMesh(density=600)
    m.use(KIT)
    W, D, H = 0.11, 0.068, 0.034
    lid = (A_DAMP[0], A_DAMP[1], A_DAMP[0] + 32, A_DAMP[3])
    side = (A_DAMP[0] + 32, A_DAMP[1], A_DAMP[2], A_DAMP[3])
    m.box(V(0, 0, H / 2), (W, D, H), {'+z': lid, '-z': side, '+x': side, '-x': side, '+y': side, '-y': side}, by_size=False)
    # the lid's lip, the tape label, the toggle, the LED's bezel
    m.box(V(0, 0, H + 0.002), (W - 0.006, D - 0.006, 0.004), lid, by_size=False)
    m.qn([V(-0.045, -0.024, H + 0.0045), V(0.012, -0.024, H + 0.0045), V(0.012, -0.004, H + 0.0045), V(-0.045, -0.004, H + 0.0045)], A_TAPE, (0, 0, 1))
    m.cyl(V(0.032, 0.012, H + 0.004), V(0.032, 0.012, H + 0.01), 0.006, 6, A_METAL, caps=True)
    m.cyl(V(0.032, 0.012, H + 0.01), V(0.035, 0.014, H + 0.024), 0.0018, 4, A_METAL, caps=True)
    m.cyl(V(0.032, -0.016, H + 0.004), V(0.032, -0.016, H + 0.008), 0.004, 6, A_DARK, caps=False)
    e = KMesh(density=600)
    e.use(KIT)
    e.cyl(V(0.032, -0.016, H + 0.006), V(0.032, -0.016, H + 0.0095), 0.0028, 6, A_TUBE, caps=True)
    led = e.to_object('emit_led', mats, coll)
    # the lead: out of a grommet on the -X end, a few loose coils, a crocodile clip
    path = [V(-W / 2, 0.01, 0.012), V(-W / 2 - 0.02, 0.014, 0.006)]
    for k in range(1, 13):
        t = k / 12 * 3 * math.pi
        path.append(V(-W / 2 - 0.03 - 0.035 * k / 12, 0.02 + 0.018 * math.sin(t), 0.006 + 0.008 * (1 - math.cos(t)) * 0.5))
    m.tube(path, 0.0022, 4, A_LEAD, caps=True)
    end = path[-1]
    m.box(end + V(-0.016, 0, 0.0), (0.028, 0.008, 0.007), {'+z': A_METAL, '-z': A_METAL, '+x': A_METAL, '-x': A_METAL, '+y': A_METAL, '-y': A_METAL}, seed=9)
    m.box(end + V(-0.03, 0, 0.004), (0.01, 0.007, 0.003), A_METAL, seed=10)
    return finish(m, name, mats, [((0, 0, H / 2), (W, D, H))], coll)


def materials(imgs):
    mats = {}
    for slot, (mn, img) in enumerate(zip(MAT_NAMES, imgs)):
        mt = pk.make_material(mn, img)
        if slot == CUT:
            nt = mt.node_tree
            tex = [n for n in nt.nodes if n.type == 'TEX_IMAGE'][0]
            bsdf = nt.nodes.get('Principled BSDF')
            gt = nt.nodes.new('ShaderNodeMath')
            gt.operation = 'GREATER_THAN'
            gt.inputs[1].default_value = 0.5
            nt.links.new(tex.outputs['Alpha'], gt.inputs[0])
            nt.links.new(gt.outputs[0], bsdf.inputs['Alpha'])
            mt.use_backface_culling = False
        mats[slot] = mt
    return mats


BUILDERS = [
    lambda M, C: underpass(M, C),
    lambda M, C: underpass_water(M, C),
    lambda M, C: noodle_sign(M, C),
    lambda M, C: decal(M, C, 'SM_Decal_Scrape_A', C_SCRAPE_A, 2.6, 0.7),
    lambda M, C: decal(M, C, 'SM_Decal_Scrape_B', C_SCRAPE_B, 1.6, 0.9),
    lambda M, C: lanyard_clip(M, C),
    lambda M, C: dampener(M, C),
]

# AO by piece: (distance, strength, lift) or None (flat white)
AO = {
    'SM_Underpass': (3.2, 1.0, 0.12),
    'SM_Underpass_Water': None,
    'SM_NoodleSign': (0.3, 0.7, 0.35),
    'SM_Decal_Scrape_A': None,
    'SM_Decal_Scrape_B': None,
    'SM_LanyardClip': (0.01, 0.5, 0.5),
    'SM_Dampener': (0.02, 0.6, 0.45),
}


def export_glb(path, objs):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    pk.plain_names(objs)
    for o in bpy.context.view_layer.objects:
        o.select_set(o in objs)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
        export_texcoords=True, export_normals=True, export_vertex_color='ACTIVE', export_attributes=False,
        export_extras=False, export_skins=False, export_animations=False, export_image_format='AUTO',
        export_materials='EXPORT', export_morph=False, export_tangents=False,
    )
    pk.finish_glb(path)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    imgs = [paint_kit(os.path.join(ROOT, 'art/textures/T_Act2Kit_D.png')),
            paint_cutout(os.path.join(ROOT, 'art/textures/T_Act2Cutout_D.png'))]
    mats = materials(imgs)
    coll = bpy.context.scene.collection
    built = [b(mats, coll) for b in BUILDERS]
    for ob, cols, emits, socks in built:
        for c in cols:
            c.hide_render = True
        ao = AO[ob.name]
        if ao:
            dist, strength, lift = ao
            planes = () if ob.name == 'SM_Underpass' else ((0.0, 1),)
            pk.bake_ao(ob, occluders=tuple(emits), planes=planes, samples=24, distance=dist, strength=strength, lift=lift)
        else:
            pk.white_col(ob)
        for e in emits:
            pk.white_col(e)
    all_socks = [s for _, _, _, ss in built for s in ss]
    base = {s: s.name.split('.')[0] for s in all_socks}
    total = 0
    for ob, cols, emits, socks in built:
        for i, s in enumerate(all_socks):
            s.name = f'parked_{i}'
        for s in socks:
            s.name = base[s]
        for c in cols:
            c.hide_render = False
        objs = [ob, *emits, *cols, *socks]
        tris = sum(len(p.vertices) - 2 for o in [ob, *emits] for p in o.data.polygons)
        total += tris
        print(f'{ob.name}: {tris} tris, {len(cols)} UCX, {len(emits)} emit, sockets {[s.name for s in socks]}')
        export_glb(os.path.join(ROOT, f'public/assets/models/props/{ob.name}.glb'), objs)
        pk.export_fbx(os.path.join(ROOT, f'art/export/unreal/props/{ob.name}.fbx'), objs, ob.name, empties=bool(socks))
    for s in all_socks:
        s.name = f'{base[s]}_{s.parent.name}'
    print(f'total {total} tris')
    for img, tn in zip(imgs, TEX_NAMES):
        img.filepath = f'//../textures/{tn}.png'
    os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
    ck.save_blend(os.path.join(ROOT, 'art/source/SM_Act2Kit.blend'))


if __name__ == '__main__':
    main()
