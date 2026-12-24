"""
Depot kit: Halcyon Depot 9, the suit-charging warehouse of scene 2.6 (and the loading bay the 2.7
chase leaves from). Its placements are sets.json `depot_nine` (art/sets/depot_nine.py).

    <blender python> art/props/build_depot_kit.py [-- only=SM_A,SM_B]

Built from code like the city kit and the Act 2 kit (propkit, the city kit's Canvas and pixel
font), one hand with the street outside. Three atlases (one material each):
  M_DepotKit    T_DepotKit_D    (256)  the hall: power-floated concrete, ribbed cladding over a
                                       painted blockwork dado, the roof deck, Halcyon blue-grey
                                       steel, hazard chevrons, the roller shutter, the side door,
                                       signage (HALCYON DEPOT 9, the staff plates, the warning
                                       board, EXIT), lamp bodies and lenses, the badge reader
  M_DepotProps  T_DepotProps_D  (256)  everything that stands in it: the hanging coveralls and
                                       their units, crates, pallets, shrink-wrap, charging
                                       cabinets, the forklift, cable drum, drums, lockers (Peter's
                                       door), the bench, the office (partition panel, desk, filing
                                       cabinet, chair, lamp), the manifests, Peter's note
  M_DepotCutout T_DepotCutout_D (256, RGBA, alpha-tested: glTF alphaMode MASK) chain-link, the roof
                                       truss lattice, wired glass, the far rows' suit cards, floor
                                       paint (walkway lines, hatching), oil and tyre marks, drains,
                                       a wall seep

Pieces (SM_<Name>; metres, Z up, the front faces -Y; pivot at the base centre unless noted):
  Hall shell (pivot: the inner face's foot, centre of the bay; the wall stands back +Y)
    SM_Depot_Floor_6          6 x 6 m slab, top at 0 (UCX under it), 1.5 m cells for the warp
    SM_Depot_Wall_6           a 6 m bay, 7.2 m to the eaves: painted blockwork dado to 1.2 m
                              standing 6 cm proud, ribbed cladding over it, a girt at 3.6 m, the
                              eaves beam, the portal column at its -X end (hazard-banded foot)
    SM_Depot_Wall_6_Window    the same with a band of wired clerestory glass at 5.0-6.0 m
    SM_Depot_Wall_6_Door      the same with the personnel door opening (1.0 x 2.1 m, centred):
                              frame, reveals, threshold; the leaf is SM_Depot_SideDoor
    SM_Depot_Wall_6_Roller    the same with a 4 x 4.2 m loading opening shut by a roller
                              shutter: guides, hood, lintel, hand chain, two bollards
    SM_Depot_RoofBay_6        the roof seen from below, 6 x 6 m at 7.2 m: a soot-dark deck, three
                              purlins, one lattice truss (its chords solid, the web a cutout card)
                              along the bay's -Y edge. Pivot at the floor below its centre.
    SM_Depot_RoofBay_6_Duct   the same with a ventilation duct along it at 6.3 m
    SM_Depot_Fence_3          a 3 m chain-link cage panel 4 m high (the suit store's partition)
    SM_Depot_Fence_3_Sign     the same with the SUIT STORE B / AUTHORISED ONLY board
    SM_Depot_Sign_Depot9      HALCYON DEPOT 9 / CHARGING HALL painted on a board (4.8 x 1.6 m),
                              pivot at the board's back centre (on the wall)
  Charging rows (pivot: the floor under the rail's centre; the rail runs along X, the suits
  face -Y; every screen, chest and back, is in ONE `emit_screen` mesh with UVs 0..1 per glass, so
  one shared static material shows the same frame on all of them)
    SM_Depot_SuitRail         5 m rail on two posts at 2.35 m, a cable tray over it, a charge
                              box with its LED, 8 coveralls hanging empty from it:
                              headless, sleeves limp, legs flat, each with its chest and back unit
    SM_Depot_SuitRail_Sparse  the same, five suits and three bare hangers (taken out on shift)
    SM_Depot_SuitRail_Kids    the same rail, ten children's suits (Halcyon's junior line, pale)
    SM_Depot_SuitRail_Nook    the same with a 1.2 m gap in the middle: a place to hide (2.6's hides)
    SM_Depot_SuitRail_Bare    every hanger empty (slots every 0.6 m from -2.1): the scene hangs its own
    SM_Depot_HungSuit         one suit off the rail, pivot on the floor under its hanger; _Hands and
                              _Legs: what should not be in it, same pivot
    SM_Depot_SuitRail_Far     the far rows' LOD: 10 suits as cutout cards, their screens, a rail
  SM_Depot_ScannerGate        an arch over an aisle (post centres 2.9 m apart, clear height
                              2.6 m): Halcyon-white posts, the head with its scanner, a red sweep
                              strip under the head and down both posts (emit_sweep), a beacon
                              (emit_beacon), a hazard line on the floor. SOCKET_Sweep, SOCKET_Light.
                              UCX: the posts only.
  Cover
    SM_Depot_Crate, SM_Depot_CrateStack, SM_Depot_PalletStack, SM_Depot_PalletWrapped (junior
    units, cartons under shrink-wrap), SM_Depot_ChargeCabinet (emit_led, conduit to the roof),
    SM_Depot_Forklift (forks -Y, lowered), SM_Depot_CableSpool, SM_Depot_Barrels (three drums)
  Locker room
    SM_Depot_Partition_2      a 2 m blockwork partition, 3 m high, 0.15 thick, painted both faces
    SM_Depot_Partition_2_Door the same with a 1 m door gap and the STAFF LOCKERS plate
    SM_Depot_LockerBank       six steel lockers (2.4 m), 1.95 m with the sloped top
    SM_Depot_LockerBank_Open  the same, its third locker (local x -0.4..0) without its door: the
                              inside, a shelf at 1.5 m, a hook, a kid's drawing taped up
    SM_Depot_LockerDoor       Peter's locker door, its own mesh so the scene can swing it: pivot
                              ON THE HINGE (the door spans +X 0..0.38 from it, its foot at the
                              bank's plinth top, 0.12): place it at the bank's slot edge
    SM_PeterNote              his note, folded once, standing like a tent (0.1 x 0.07 m)
    SM_Depot_Bench            the locker room bench
  Shipping office
    SM_Depot_OfficeWall_2     a 2 m glazed partition, 2.7 m: a panelled dado to 1 m, wired glass
                              over it in an aluminium frame
    SM_Depot_OfficeWall_Door  the same with the door opening (local x -0.9..0, 2.1 m) and a
                              transom, the SHIPPING OFFICE plate
    SM_Depot_OfficeDoor       the door leaf, half-glazed: pivot ON THE HINGE (spans +X 0..0.88)
    SM_Depot_OfficeDesk, SM_Depot_FilingCabinet (one drawer left open), SM_Depot_OfficeChair,
    SM_Depot_DeskLamp (emit_lamp, SOCKET_Light), SM_Manifests (an open ring binder, the clipboard)
  Lights and fittings
    SM_Depot_HighBay          a sodium high-bay on a drop rod: pivot at the mount (the deck,
                              7.2 m); the lamp hangs 1.6 m under it. emit_lamp, SOCKET_Light.
    SM_Depot_BayLamp          the loading bay's floodlight on a wall bracket (pivot: wall plate
                              centre), the head tipped down 40 degrees. emit_lamp, SOCKET_Light.
    SM_Depot_ExitSign         a wall box, red EXIT (emit_sign), pivot at its back centre.
    SM_Depot_BadgeReader      the card reader by the side door (emit_led), pivot back centre.
    SM_Depot_SideDoor         the side door's leaf: pivot ON THE HINGE (spans +X 0..1.0), push
                              bar on its inside (-Y), closer arm.
  Floor and wall paint (cutout, no UCX): SM_Depot_Decal_Lane (6 m, a walkway's two lines),
    SM_Depot_Decal_Hatch (3 x 3 m keep-clear hatching), SM_Depot_Decal_Oil, SM_Depot_Decal_Tyre,
    SM_Depot_Drain (a grate in a wet patch), SM_Depot_Decal_Seep (a leak down a wall, 1.2 x 3 m,
    pivot at its foot on the wall face).

Writes (paths from the repository root):
  art/textures/T_DepotKit_D.png, T_DepotProps_D.png, T_DepotCutout_D.png
  public/assets/models/props/depot/SM_<Name>.glb   (web build)
  art/export/unreal/props/depot/SM_<Name>.fbx      (Unreal: UCX_, SOCKET_, emit_; FBX read back)
  art/source/SM_DepotKit.blend
Unreal: Combine Meshes, Import Collision; M_DepotCutout is Masked + two-sided; the emit_ slots get
MI_Depot_Emit (lamps, signs), the screens MI_SuitStatic (one material instance: they stay in sync).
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
from citykit_atlas import Canvas, ROOT  # noqa: E402

KIT, PROP, CUT = 0, 1, 2
MAT_NAMES = ['M_DepotKit', 'M_DepotProps', 'M_DepotCutout']
TEX_NAMES = ['T_DepotKit_D', 'T_DepotProps_D', 'T_DepotCutout_D']
OUT_GLB = 'public/assets/models/props/depot'
OUT_FBX = 'art/export/unreal/props/depot'

# ---- T_DepotKit_D regions (x0, y0, x1, y1), rows bottom-up ----
K_FLOOR = (0, 128, 128, 256)      # power-floated concrete, a 3 m repeat (saw cuts, tyre polish, stains)
K_CLAD = (128, 192, 256, 256)     # ribbed cladding, 3 x 1.5 m repeat, rust runs, a leak's tide marks
K_BLOCK = (128, 128, 192, 192)    # blockwork painted two-tone (dado green under grey), 1.6 m repeat
K_ROOF = (192, 128, 256, 192)     # the roof deck from below: ribbed, sooted, 3 m repeat
K_STEEL = (0, 96, 32, 128)        # Halcyon blue-grey paint on steel, chipped to rust
K_HAZARD = (32, 96, 64, 128)      # yellow / black chevrons, scuffed
K_SHUTTER = (64, 96, 128, 128)    # roller shutter slats, 1.6 x 0.8 m repeat
K_DOOR = (0, 32, 32, 96)          # the side door's face: grey steel, kick plate, FIRE EXIT
K_SIGN = (32, 64, 128, 96)        # HALCYON DEPOT 9 / CHARGING HALL (96 x 32: 4.8 x 1.6 m)
K_WARN = (32, 32, 80, 64)         # SUIT STORE B / AUTHORISED ONLY (48 x 32: 0.9 x 0.6 m)
K_EXIT = (80, 48, 112, 64)        # EXIT, red on black (the emit face)
K_PLATE_L = (80, 72, 128, 80)     # STAFF LOCKERS plate
K_PLATE_O = (80, 64, 128, 72)     # SHIPPING OFFICE plate
K_LAMP = (80, 32, 112, 48)        # lamp bodies: dark enamel, dust
K_LENS = (112, 32, 128, 48)       # a sodium lens, warm
K_RUST = (112, 48, 128, 64)       # rusted steel
K_WINDOW = (128, 96, 256, 128)    # clerestory wired glass at night (3.2 x 0.8 m repeat)
K_CONC = (64, 0, 128, 32)         # bare concrete (plinths, thresholds, caps), 1.6 x 0.8 m
K_DARK = (0, 0, 16, 16)           # flat near-black
K_RUBBER = (16, 0, 32, 16)        # black rubber
K_READER = (32, 0, 48, 16)        # the badge reader's face
K_LED_R = (48, 0, 56, 8)
K_LED_G = (56, 0, 64, 8)
K_GALV = (0, 16, 32, 32)          # galvanised steel
K_ALU = (32, 16, 64, 32)          # aluminium, dull

# ---- T_DepotProps_D regions ----
P_CRATE = (0, 192, 64, 256)       # a crate's face: plywood, battens, the stencil
P_PALLET = (64, 224, 128, 256)    # a pallet's side: boards, blocks, the gaps
P_WRAP = (64, 192, 128, 224)      # cartons of junior units under shrink-wrap
P_CAB = (128, 192, 192, 256)      # charging cabinet front: meters, breakers, a label
P_CABSIDE = (192, 224, 256, 256)  # its sides and top: vents, grey steel
P_FORK = (192, 192, 256, 224)     # forklift yellow, chipped, oil
P_SPOOL = (0, 160, 32, 192)       # the cable drum's flange
P_CABLE = (32, 160, 48, 192)      # wound black cable
P_BARREL = (48, 160, 80, 192)     # a drum's side, blue, ribbed, chipped
P_BTOP = (80, 176, 96, 192)       # a drum's lid
P_TYRE = (80, 160, 96, 176)       # solid tyres
P_LOCKER = (96, 128, 112, 192)    # a locker door (16 x 64)
P_LOCKER_B = (112, 128, 128, 192) # a dented one, a sticker
P_LOCKER_P = (128, 128, 144, 192) # Peter's: tape across with his name, June's star sticker
P_LOCKSIDE = (144, 128, 160, 192) # the bank's sides and inside
P_DESK = (160, 128, 224, 160)     # the desk top: laminate, cup rings, a burn
P_WOOD = (224, 128, 256, 144)     # the bench's slats
P_CHAIR = (224, 144, 256, 160)    # chair fabric, worn
P_FILE = (160, 160, 192, 192)     # filing cabinet front: four drawers, labels
P_CLIP = (192, 160, 224, 176)     # the clipboard's board
P_BINDER = (192, 176, 224, 192)   # the binder's cover: MANIFESTS
P_PAPER = (224, 160, 256, 192)    # a manifest sheet: BRIGHTWATER FACILITY in the header
P_SUIT = (0, 64, 64, 128)         # the coverall, front half then back half round the body
P_KIDSUIT = (64, 64, 96, 96)      # a junior coverall (pale blue)
P_HOUSING = (96, 64, 128, 96)     # a unit's bezel and housing (Halcyon roundel, label)
P_KIDHOUSE = (64, 96, 96, 112)    # a junior unit's housing (pale)
P_RAIL = (64, 112, 96, 128)       # galvanised rail and posts
P_NOTE = (96, 96, 128, 128)       # Peter's note: lined paper, his hand
P_GATE = (128, 96, 192, 128)      # the scanner gate's post face: Halcyon white, the sun, SCAN ZONE
P_GATESIDE = (192, 96, 224, 128)  # its sides
P_TRAY = (224, 96, 256, 128)      # cable tray, cable bundles
P_PANEL = (128, 64, 192, 96)      # office partition dado panel, scuffed beige
P_ALU = (192, 64, 224, 96)        # aluminium frames
P_OFFDOOR = (224, 64, 256, 96)    # office door's lower panel and kick plate
P_SHADE = (0, 32, 16, 48)         # the desk lamp's green enamel
P_DRAW = (16, 32, 48, 64)         # a child's drawing (inside Peter's locker)
P_LETTERS = (64, 32, 128, 64)     # row plates A..H (16 x 16 cells)
P_BENCHLEG = (48, 32, 64, 48)     # painted tube
P_DARK = (48, 48, 56, 56)
P_RUBBER = (56, 48, 64, 56)
P_LED = (48, 56, 56, 64)
P_BULB = (56, 56, 64, 64)
P_CARTON = (0, 0, 64, 32)         # a bare carton's side
P_MUG = (64, 0, 80, 16)           # a mug, a phone body
P_TRAYPAPER = (80, 0, 112, 16)    # papers in a tray (side view)
P_SKIN = (128, 0, 160, 32)        # skin that has not seen light: grey-white, veined, the nails dark
P_TAPE = (128, 32, 192, 64)       # masking tape: PETER, in marker (his locker)
P_STICKERS = (192, 32, 224, 64)   # June's stickers: a sheet of stars, some gone

# ---- T_DepotCutout_D regions ----
C_CHAIN = (0, 128, 128, 256)      # chain-link, 1.25 m repeat
C_GLASS = (128, 128, 256, 256)    # wired glass: wire, grime, a sheen (the rest clear)
C_TRUSS = (0, 64, 256, 128)       # a lattice truss, 6 x 1.5 m
C_FAR_A = (0, 0, 32, 64)          # a hanging coverall's silhouette (0.62 x 2.0 m)
C_FAR_B = (32, 0, 64, 64)         # another (sleeve turned, a unit tilted)
C_LANE = (64, 56, 128, 64)        # a walkway line: worn yellow, 1.6 x 0.2 m
C_HATCH = (64, 0, 128, 48)        # keep-clear hatching, 1.6 x 1.2 m repeat
C_OIL = (128, 64, 192, 128)       # an oil stain
C_TYRE = (192, 64, 256, 128)      # tyre marks: a forklift's turn
C_DRAIN = (128, 32, 160, 64)      # a grate in its wet patch
C_SEEP = (160, 0, 192, 64)        # a leak down a wall: a tide-marked run
C_SCUFF = (192, 0, 256, 64)       # boot scuffs and grit by a door

H_WALL = 7.2       # eaves
H_DADO = 1.2       # the blockwork's top
DADO_OUT = 0.06    # it stands proud of the cladding
RAIL_Z = 2.35      # the charging rail's underside
SUIT_PITCH = 0.6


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

    def rect(self, o, U, V_, r, n, uvs=None):
        """The quad o, o+U, o+U+V, o+V, facing n, the whole of r (or uvs) on it."""
        o, U, V_ = Vector(o), Vector(U), Vector(V_)
        return self.qn([o, o + U, o + U + V_, o + V_], r, n, uvs)

    def trect(self, o, U, V_, u0, u1, v0, v1, r, tw, th, n, cell=None):
        """
        A rectangle o + U*u + V*v (u0..u1, v0..v1 metres) mapped world-continuously onto the
        tiling region r (tw x th metres a repeat), cut where the texture wraps and into cells no
        bigger than `cell` (the affine warp and the AO bake want the vertices).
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
    out_emits = []
    for em in emits:
        if isinstance(em, tuple):
            ename, emesh = em
            if not emesh.f:
                continue
            em = emesh.to_object(ename, mats, coll)
        em.parent = ob
        out_emits.append(em)
    out_socks = [socket(n, at, ob, coll) for n, at in socks]
    return ob, cobs, out_emits, out_socks


def hsh(*xs):
    return pk.dhash(*xs)


def sub(r, u0, v0, u1, v1):
    """A sub-rectangle of r by fractions."""
    x0, y0, x1, y1 = r
    return (x0 + (x1 - x0) * u0, y0 + (y1 - y0) * v0, x0 + (x1 - x0) * u1, y0 + (y1 - y0) * v1)


# ---------------------------------------------------------------------------
# painting
# ---------------------------------------------------------------------------

def tide_stain(p, r, cx, cy, rx, ry, col, k=0.5):
    p.stain(r, cx, cy, rx, ry, col, k=k, rim=0.78, rough=0.4, rings=1)


def paint_kit(path):
    p = Canvas(256, seed=2601, base=(0.3, 0.3, 0.3))
    # --- the floor: power-floated concrete, a 3 m repeat: saw-cut joints at the bay lines,
    # forklift polish in two lanes, oil weeping from a long-gone machine, hairline cracks, grit
    p.fill(K_FLOOR, '#5e5c56')
    p.tmottle(K_FLOOR, 40, 0.10, steps=7)
    p.tmottle(K_FLOOR, 10, 0.05)
    R = p.reg(K_FLOOR)
    R[:, 0:1] *= 0.55          # a saw cut on the repeat's edge (lands on the 6 m bay lines and between)
    R[0:1, :] *= 0.55
    R[:, 1:2] *= 1.06
    for x0 in (22, 88):        # the polished lanes
        R[:, x0:x0 + 14] *= 1.07
        R[:, x0 + 3:x0 + 5] *= 0.92
    for _ in range(5):
        tide_stain(p, K_FLOOR, p.rng.random() * 128, p.rng.random() * 128, 4 + p.rng.random() * 9, 3 + p.rng.random() * 6, '#3c3a34', 0.35)
    p.speckle(K_FLOOR, 500, '#47453f', 0.45)
    p.speckle(K_FLOOR, 160, '#77746a', 0.35)
    for _ in range(7):
        p.crack(K_FLOOR, int(p.rng.random() * 128), int(p.rng.random() * 128), 40, 0.6)
    # --- the cladding: ribbed sheet, once cream, now nicotine and soot, rust from every fixing,
    # a leak's tide marks down one sheet
    p.fill(K_CLAD, '#77715e')
    R = p.reg(K_CLAD)
    for x in range(128):
        ph = (x % 10) / 10.0
        R[:, x] *= 0.86 + 0.22 * (0.5 + 0.5 * math.cos(ph * 2 * math.pi)) - (0.12 if x % 10 == 7 else 0.0)
    p.tmottle(K_CLAD, 24, 0.12, steps=6)
    p.streaks(K_CLAD, 26, '#3e3a2e', 0.22, (1, 3))
    for y in (62, 30):
        for x in range(4, 128, 10):
            R[y:y + 1, x:x + 1] = p.hex('#2a2016')
    p.runs(K_CLAD, 0, 128, 61, 18, (6, 26), '#5a3418', 0.5)
    p.runs(K_CLAD, 0, 128, 29, 10, (4, 14), '#5a3418', 0.45)
    p.runs(K_CLAD, 70, 92, 63, 6, (30, 60), '#2e2a20', 0.45, (2, 4))
    p.speckle(K_CLAD, 140, '#2c2a24', 0.4)
    # --- blockwork: 440 x 215 blocks (16 x 8 texels a block at 36/m), painted: a bottle-green dado
    # to 0.6 m under pale grey, the paint scuffed through where pallets hit it
    p.fill(K_BLOCK, '#8a8a80')
    R = p.reg(K_BLOCK)
    R[0:24] = p.hex('#2f4a3c')
    R[24:26] = p.hex('#22302a')
    for y in range(0, 64, 8):
        R[y:y + 1] *= 0.72
        off = 0 if (y // 8) % 2 == 0 else 8
        for x in range(off, 64, 16):
            R[y:y + 8, x:x + 1] *= 0.75
    p.tmottle(K_BLOCK, 16, 0.12, steps=5)
    for _ in range(14):
        x, y = int(p.rng.random() * 60), int(p.rng.random() * 26)
        R[y:y + 2, x:x + 4] = R[y:y + 2, x:x + 4] * 0.4 + p.hex('#6a6a62') * 0.6
    p.runs(K_BLOCK, 0, 64, 63, 8, (8, 30), '#5a564a', 0.35)
    p.speckle(K_BLOCK, 90, '#3a3a34', 0.4)
    # --- roof deck from below: dark ribs, soot, a few drips of condensation rust
    p.fill(K_ROOF, '#2a2a28')
    R = p.reg(K_ROOF)
    for x in range(64):
        R[:, x] *= 0.75 + 0.4 * (0.5 + 0.5 * math.cos((x % 8) / 8 * 2 * math.pi))
    p.tmottle(K_ROOF, 16, 0.18, steps=4)
    p.speckle(K_ROOF, 60, '#4a3220', 0.5)
    # --- painted steel: Halcyon blue-grey, chipped to rust at the edges
    p.fill(K_STEEL, '#4c5a62')
    p.mottle(K_STEEL, 6, 0.12)
    p.speckle(K_STEEL, 50, '#5a3a22', 0.7)
    p.speckle(K_STEEL, 30, '#7a8a90', 0.4)
    p.runs(K_STEEL, 0, 32, 31, 4, (6, 20), '#5a3a22', 0.4)
    # --- hazard chevrons: yellow and black diagonals, scuffed by forks
    R = p.reg(K_HAZARD)
    for y in range(32):
        for x in range(32):
            R[y, x] = p.hex('#c8a024') if ((x + y) // 6) % 2 == 0 else p.hex('#1a1816')
    p.mottle(K_HAZARD, 4, 0.18)
    p.speckle(K_HAZARD, 60, '#6a6656', 0.7)
    # --- the roller shutter's slats
    p.fill(K_SHUTTER, '#5c6064')
    R = p.reg(K_SHUTTER)
    for y in range(32):
        R[y] *= 0.8 + 0.3 * (0.5 + 0.5 * math.sin(y / 4 * 2 * math.pi))
        if y % 4 == 0:
            R[y] *= 0.6
    p.tmottle(K_SHUTTER, 12, 0.12, steps=4)
    p.runs(K_SHUTTER, 0, 64, 31, 8, (6, 24), '#4a3018', 0.4)
    p.rect(K_SHUTTER, 0, 0, 64, 3, '#2a2620', 0.6)
    # --- the side door: grey steel, a kick plate, push-side FIRE EXIT, scuffs at handle height
    p.fill(K_DOOR, '#5a5e60')
    p.mottle(K_DOOR, 5, 0.1)
    p.rect(K_DOOR, 2, 0, 30, 10, '#6a6a66')
    p.frame(K_DOOR, 2, 0, 30, 10, '#3a3a38')
    p.rect(K_DOOR, 0, 0, 1, 64, '#2a2c2c')
    p.rect(K_DOOR, 31, 0, 32, 64, '#2a2c2c')
    p.rect(K_DOOR, 0, 63, 32, 64, '#2a2c2c')
    p.rect(K_DOOR, 4, 40, 28, 47, '#7a2a20')
    p.text(K_DOOR, 5, 17, 'FIRE', '#d8d0c0')
    p.speckle(K_DOOR, 40, '#2a2a28', 0.5, 2)
    p.runs(K_DOOR, 2, 30, 20, 3, (4, 10), '#3a3630', 0.4)
    # --- HALCYON DEPOT 9 / CHARGING HALL, sign-written on a board, the sun beside it
    p.fill(K_SIGN, '#2c3c44')
    p.mottle(K_SIGN, 8, 0.08)
    p.frame(K_SIGN, 0, 0, 96, 32, '#c8c4b4', 1)
    p.sign_text(K_SIGN, 26, 4, 'HALCYON', '#d8d4c4', sx=1, sy=2, gap=1, shadow='#141c20')
    p.sign_text(K_SIGN, 26, 20, 'DEPOT 9', '#c8a024', sx=1, sy=1, gap=1)
    R = p.reg(K_SIGN)
    for y in range(32):
        for x in range(22):
            d = math.hypot(x - 12, y - 16)
            if d < 5.5:
                R[y, x] = p.hex('#c8a024')
            elif 7 < d < 10 and (int(math.degrees(math.atan2(y - 16, x - 12)) + 360) // 30) % 2 == 0:
                R[y, x] = p.hex('#c8a024') * 0.85
    p.runs(K_SIGN, 0, 96, 31, 10, (6, 20), '#141c20', 0.45)
    p.grain(K_SIGN, 0.05)
    # --- SUIT STORE B / AUTHORISED ONLY
    p.fill(K_WARN, '#c8c0a4')
    p.rect(K_WARN, 0, 24, 48, 32, '#9a2a1e')
    p.text(K_WARN, 3, 1, 'WARNING', '#ece4d0')
    p.text(K_WARN, 3, 10, 'SUIT', '#1e1c18')
    p.text(K_WARN, 28, 10, 'B', '#9a2a1e')
    p.text(K_WARN, 3, 19, 'STAFF', '#3a3630')
    p.text(K_WARN, 3, 26, 'ONLY', '#3a3630')
    p.grain(K_WARN, 0.06)
    p.runs(K_WARN, 0, 48, 31, 4, (6, 18), '#6a5a3a', 0.35)
    # --- EXIT: red letters and the running figure on black (the emit face)
    p.fill(K_EXIT, '#140606')
    p.text(K_EXIT, 2, 5, 'EXIT', '#ff3a26')
    R = p.reg(K_EXIT)
    for x, y in ((28, 12), (27, 11), (28, 10), (29, 9), (27, 9), (28, 8), (29, 7), (27, 6), (30, 6)):
        R[y - 3, x] = p.hex('#ff3a26')
    # --- the staff plates
    for r, t in ((K_PLATE_L, 'LOCKERS'), (K_PLATE_O, 'OFFICE')):
        p.fill(r, '#d8d4c4')
        p.frame(r, 0, 0, 48, 8, '#3a3a38')
        p.text(r, 3, 1, t, '#1e1e1c')
    # --- lamp bodies, the sodium lens, rust, the clerestory at night
    p.fill(K_LAMP, '#2c2e2c')
    p.mottle(K_LAMP, 4, 0.2)
    p.speckle(K_LAMP, 30, '#6a6a5a', 0.5)
    p.fill(K_LENS, '#ffcf8a')
    p.mottle(K_LENS, 3, 0.1)
    p.rect(K_LENS, 0, 0, 16, 2, '#c88a40')
    p.fill(K_RUST, '#5a3a24')
    p.mottle(K_RUST, 4, 0.3)
    p.fill(K_WINDOW, '#1a2026')
    R = p.reg(K_WINDOW)
    for x in range(0, 128, 32):
        R[:, x:x + 2] = p.hex('#3c4448')
    R[0:2] = p.hex('#3c4448')
    R[30:32] = p.hex('#3c4448')
    for x in range(0, 128, 4):
        R[:, x] = R[:, x] * 0.7 + p.hex('#30383c') * 0.3
    for y in range(0, 32, 4):
        R[y] = R[y] * 0.7 + p.hex('#30383c') * 0.3
    p.mottle(K_WINDOW, 8, 0.25)
    for k in range(3):
        x0 = 8 + k * 40
        for t in range(12):
            if 0 <= x0 + t < 128:
                R[min(31, 4 + t), x0 + t] = p.hex('#4a5660')
    p.speckle(K_WINDOW, 40, '#0c0e10', 0.7, 2)
    # --- plain stuff
    p.fill(K_CONC, '#6a675e')
    p.tmottle(K_CONC, 12, 0.12)
    p.speckle(K_CONC, 120, '#4a4840', 0.5)
    p.fill(K_DARK, '#121212')
    p.fill(K_RUBBER, '#1c1c1a')
    p.mottle(K_RUBBER, 3, 0.2)
    p.fill(K_READER, '#2a2c2e')
    p.rect(K_READER, 3, 3, 13, 9, '#3a3e42')
    p.rect(K_READER, 5, 11, 11, 13, '#0e0e0e')
    p.text(K_READER, 2, 1, 'H', '#8a8e90')
    p.fill(K_LED_R, '#ff2a1a')
    p.fill(K_LED_G, '#3aff6a')
    p.fill(K_GALV, '#80827e')
    p.mottle(K_GALV, 4, 0.18)
    p.speckle(K_GALV, 30, '#5a4a3a', 0.5)
    p.fill(K_ALU, '#8a8c88')
    p.mottle(K_ALU, 4, 0.1)
    p.posterize(48)
    return p.save(path, 'T_DepotKit_D')


def paint_coverall(p, r, base, seam, kid=False):
    """A coverall's cloth round the body: u wraps once from the right flank (u 0) over the front
    (u 0.25) to the left flank (0.5), round the back (0.75); v up from the hem (0) to the collar (1).
    The suit's harness is printed on it (the straps' dark bands), a zip, a name patch, knees bagged,
    the hem grubby, sweat salt under the units."""
    p.fill(r, base)
    p.mottle(r, 6, 0.12, steps=5)
    p.grain(r, 0.05)
    R = p.reg(r)
    h, w = R.shape[:2]
    # the zip down the front, the back seam
    R[int(h * 0.45):, int(w * 0.25)] *= 0.55
    R[int(h * 0.45):, int(w * 0.25) + 1] *= 1.18
    R[:, int(w * 0.75)] *= 0.8
    # the legs' split (front and back) below the crotch, inner seams
    R[: int(h * 0.42), int(w * 0.25) - 1:int(w * 0.25) + 1] *= 0.35
    R[: int(h * 0.42), int(w * 0.75) - 1:int(w * 0.75) + 1] *= 0.35
    # the harness straps printed dark over the shoulders, the cinch band under the units
    for u in (0.25 - 0.09, 0.25 + 0.09, 0.75 - 0.09, 0.75 + 0.09):
        x = int(u * w)
        R[int(h * 0.82):, x - 1:x + 2] = R[int(h * 0.82):, x - 1:x + 2] * 0.3 + p.hex(seam) * 0.7
    yb = int(h * 0.62)
    R[yb:yb + 3] = R[yb:yb + 3] * 0.35 + p.hex(seam) * 0.65
    # a name patch on the chest (left), knees bagged and paler, grime at the hem and cuffs
    if not kid:
        x0 = int(w * 0.33)
        R[int(h * 0.74):int(h * 0.78), x0:x0 + 5] = p.hex('#c8c4b4')
        R[int(h * 0.755), x0 + 1:x0 + 4] = p.hex('#3a3a3a')
    for u in (0.2, 0.3, 0.7, 0.8):
        x = int(u * w)
        R[int(h * 0.18):int(h * 0.26), x - 2:x + 2] *= 1.12
    R[0:4] *= np.linspace(0.55, 0.85, 4)[:, None, None]
    # sweat salt / staining under the units, front and back
    for u in (0.25, 0.75):
        p.stain(r, u * w, h * 0.7, 6, 4, '#8a8a7a', k=0.18, rim=0.85, rough=0.5)


def paint_props(path):
    p = Canvas(256, seed=2602, base=(0.3, 0.3, 0.3))
    # --- crate: plywood, edge battens, HALCYON stencil, a delivery slip, fork scrapes
    p.fill(P_CRATE, '#8a7656')
    p.tmottle(P_CRATE, 10, 0.1, steps=5)
    R = p.reg(P_CRATE)
    for y in range(64):
        R[y] *= 0.95 + 0.08 * math.sin(y * 0.9 + math.sin(y * 0.13) * 3)
    for a, b in ((0, 5), (59, 64)):
        R[a:b] = R[a:b] * 0.5 + p.hex('#6e5a3c') * 0.5
        R[:, a:b] = R[:, a:b] * 0.5 + p.hex('#6e5a3c') * 0.5
    for t in range(5, 59):  # the diagonal brace batten
        R[t, t - 2:t + 3] = R[t, t - 2:t + 3] * 0.45 + p.hex('#6e5a3c') * 0.55
    p.sign_text(P_CRATE, 10, 18, 'HALCYON', '#2a2622', sx=1, sy=1, gap=1, k=0.8)
    p.text(P_CRATE, 12, 30, 'DEPOT 9', '#2a2622', k=0.75)
    p.text(P_CRATE, 12, 39, 'DS-4', '#7a2a20', k=0.7)
    p.rect(P_CRATE, 40, 6, 54, 16, '#d6d0bc')
    p.speckle(P_CRATE, 60, '#3a3024', 0.5)
    p.runs(P_CRATE, 0, 64, 63, 5, (6, 18), '#4a3c28', 0.3)
    # --- pallet side: three boards over blocks, dark gaps
    p.fill(P_PALLET, '#7a6a4e')
    R = p.reg(P_PALLET)
    R[:, :] *= 0.9
    R[0:6] = p.hex('#6a5a40')
    R[26:32] = p.hex('#86765a')
    R[6:26] = p.hex('#141210')
    for x0 in (0, 28, 56):
        R[6:26, x0:x0 + 8] = p.hex('#5e5038')
    p.tmottle(P_PALLET, 8, 0.15)
    p.speckle(P_PALLET, 60, '#2a241a', 0.6)
    # --- shrink-wrapped cartons of junior units: milky film, carton seams, labels, a torn flap
    p.fill(P_WRAP, '#8a826e')
    R = p.reg(P_WRAP)
    for y in (0, 15, 31):
        R[y:y + 1] *= 0.5
    for x in (0, 21, 42, 63):
        R[:, x:x + 1] *= 0.5
    for x0 in (3, 24, 45):
        for y0 in (4, 19):
            p.rect(P_WRAP, x0, y0, x0 + 14, y0 + 7, '#d8d4c4', 0.85)
            p.rect(P_WRAP, x0 + 1, y0 + 1, x0 + 4, y0 + 6, '#7aa0b4', 0.8)
            R[y0 + 3, x0 + 5:x0 + 13] = p.hex('#3a3a3a')
    R[:] = R * 0.75 + p.hex('#c8ccc8') * 0.25
    for t in range(0, 64, 3):
        R[int(16 + 10 * math.sin(t * 0.21)), t] = p.hex('#e8ece8')
    p.rect(P_WRAP, 50, 22, 60, 30, '#4a4232', 0.7)
    # --- charging cabinet front: grey steel, a meter bank, breakers, a CHARGE BAY label, cables
    p.fill(P_CAB, '#5a6064')
    p.mottle(P_CAB, 5, 0.1)
    p.frame(P_CAB, 1, 1, 63, 63, '#3a3e40', 1)
    p.rect(P_CAB, 31, 2, 33, 62, '#3a3e40')
    for k in range(3):
        x0 = 6 + k * 8
        p.rect(P_CAB, x0, 44, x0 + 6, 52, '#d8d4c0')
        p.rect(P_CAB, x0 + 1, 47, x0 + 5, 48, '#2a2a2a')
    for k in range(6):
        p.rect(P_CAB, 36 + k * 4, 46, 38 + k * 4, 52, '#1a1a1a')
        p.rect(P_CAB, 36 + k * 4, 50 if k != 4 else 47, 38 + k * 4, 52 if k != 4 else 49, '#cfcfcf')
    p.rect(P_CAB, 6, 30, 28, 36, '#c8a024')
    p.text(P_CAB, 7, 28, 'BAY', '#1a1816')
    p.rect(P_CAB, 38, 26, 58, 40, '#d8d4c0')
    for y in (29, 32, 35):
        p.rect(P_CAB, 40, y, 56, y + 1, '#5a5a5a')
    p.speckle(P_CAB, 40, '#2a2a2a', 0.5)
    p.runs(P_CAB, 2, 62, 25, 6, (4, 14), '#3a3430', 0.35)
    p.fill(P_CABSIDE, '#555a5e')
    p.mottle(P_CABSIDE, 5, 0.1)
    for y in range(18, 28, 3):
        p.rect(P_CABSIDE, 10, y, 54, y + 1, '#2a2c2e')
    # --- forklift yellow
    p.fill(P_FORK, '#b08a20')
    p.mottle(P_FORK, 5, 0.15)
    p.speckle(P_FORK, 120, '#3a3020', 0.8)
    p.speckle(P_FORK, 40, '#6a3a1a', 0.6, 2)
    p.runs(P_FORK, 0, 64, 31, 8, (4, 14), '#2a2418', 0.5)
    p.rect(P_FORK, 0, 0, 64, 3, '#2a2418', 0.6)
    # --- cable drum: flange (rings, stencil), wound cable, drums, tyres
    p.fill(P_SPOOL, '#7a6448')
    R = p.reg(P_SPOOL)
    for y in range(32):
        for x in range(32):
            d = math.hypot(x - 15.5, y - 15.5)
            if d < 5:
                R[y, x] *= 0.5
            elif abs(d - 9) < 0.6 or abs(d - 14) < 0.6:
                R[y, x] *= 0.75
    for y in range(0, 32, 6):
        R[y:y + 1] *= 0.85
    p.text(P_SPOOL, 2, 12, 'HSC', '#2a2420', k=0.7)
    p.fill(P_CABLE, '#1a1a1a')
    R = p.reg(P_CABLE)
    for x in range(16):
        R[:, x] *= 0.8 + 0.5 * (0.5 + 0.5 * math.cos(x / 4 * 2 * math.pi))
    p.fill(P_BARREL, '#2a4a6a')
    p.mottle(P_BARREL, 5, 0.15)
    R = p.reg(P_BARREL)
    for y in (9, 22):
        R[y:y + 2] *= 1.3
        R[y + 2:y + 3] *= 0.6
    p.speckle(P_BARREL, 60, '#6a3a1e', 0.7, 2)
    p.runs(P_BARREL, 0, 32, 31, 6, (4, 18), '#1a2430', 0.5)
    p.rect(P_BARREL, 8, 12, 24, 19, '#d8d0bc', 0.85)
    p.fill(P_BTOP, '#2a4a6a')
    R = p.reg(P_BTOP)
    for y in range(16):
        for x in range(16):
            if abs(math.hypot(x - 7.5, y - 7.5) - 6.5) < 0.7:
                R[y, x] *= 1.3
    R[3:5, 9:11] = p.hex('#141414')
    p.fill(P_TYRE, '#1a1a1a')
    p.mottle(P_TYRE, 2, 0.2)
    # --- lockers: grey-green steel, louvres, a number plate, a hasp; one dented with stickers;
    # Peter's with a strip of tape on it and his name in marker, June's gold star sticker
    for r, kind in ((P_LOCKER, 'a'), (P_LOCKER_B, 'b'), (P_LOCKER_P, 'p')):
        p.fill(r, '#56625a')
        p.mottle(r, 4, 0.1)
        p.frame(r, 0, 0, 16, 64, '#3a443e', 1)
        for y in range(52, 60, 2):
            p.rect(r, 4, y, 12, y + 1, '#2a302c')
        for y in range(4, 10, 2):
            p.rect(r, 4, y, 12, y + 1, '#2a302c')
        p.rect(r, 11, 30, 14, 36, '#2a2c2a')
        p.rect(r, 5, 44, 11, 48, '#c8c4b4')
        p.speckle(r, 12, '#2a2a26', 0.5)
        p.runs(r, 1, 15, 30, 2, (4, 12), '#3a3a34', 0.35)
    p.rect(P_LOCKER_B, 3, 20, 9, 27, '#46524a')
    p.rect(P_LOCKER_B, 2, 38, 7, 42, '#9a2a24')
    p.rect(P_LOCKER_P, 1, 40, 15, 43, '#d8ccaa')
    R = p.reg(P_LOCKER_P)
    for x in (3, 5, 6, 8, 10, 12):
        R[41, x] = p.hex('#1a1a30')
    for x, y in ((7, 24), (6, 23), (7, 23), (8, 23), (7, 22), (6, 21), (8, 21)):
        R[y, x] = p.hex('#e0b020')
    p.fill(P_LOCKSIDE, '#4e5a52')
    p.mottle(P_LOCKSIDE, 4, 0.12)
    p.speckle(P_LOCKSIDE, 20, '#2a2a26', 0.5)
    # --- desk top, bench slats, chair cloth, filing cabinet
    p.fill(P_DESK, '#8a8270')
    p.tmottle(P_DESK, 10, 0.06)
    for cx, cy in ((14, 18), (40, 10), (44, 22)):
        R = p.reg(P_DESK)
        for y in range(32):
            for x in range(64):
                if abs(math.hypot(x - cx, y - cy) - 3.5) < 0.55:
                    R[y, x] *= 0.75
    p.rect(P_DESK, 50, 4, 52, 6, '#2a2018')
    p.speckle(P_DESK, 40, '#4a4438', 0.5)
    p.fill(P_WOOD, '#7a5a3a')
    R = p.reg(P_WOOD)
    for y in range(16):
        R[y] *= 0.85 + 0.2 * math.sin(y * 1.7)
    p.speckle(P_WOOD, 30, '#3a2a1a', 0.5)
    p.fill(P_CHAIR, '#3a3a40')
    p.mottle(P_CHAIR, 3, 0.18)
    p.rect(P_CHAIR, 10, 6, 22, 10, '#5a5a5c', 0.6)
    p.fill(P_FILE, '#6a6e68')
    p.mottle(P_FILE, 4, 0.08)
    for k in range(4):
        y0 = k * 8
        p.rect(P_FILE, 0, y0, 32, y0 + 1, '#2e302e')
        p.rect(P_FILE, 12, y0 + 3, 20, y0 + 4, '#2a2a28')
        p.rect(P_FILE, 13, y0 + 5, 19, y0 + 7, '#d8d4c4')
    p.speckle(P_FILE, 20, '#3a3a36', 0.5)
    # --- the manifests: a red ring binder, the clipboard's board, a printed sheet
    p.fill(P_BINDER, '#6a1e1a')
    p.mottle(P_BINDER, 4, 0.12)
    p.rect(P_BINDER, 4, 4, 28, 12, '#d8d0bc')
    p.text(P_BINDER, 5, 5, 'SHIP', '#1a1a1a')
    p.fill(P_CLIP, '#7a5e40')
    p.mottle(P_CLIP, 3, 0.1)
    p.rect(P_CLIP, 10, 12, 22, 16, '#8a8c88')
    p.fill(P_PAPER, '#d8d4c4')
    p.rect(P_PAPER, 0, 27, 32, 32, '#2f5a64')
    p.text(P_PAPER, 1, 0, 'BRIGHT', '#e8e4d4')
    p.text(P_PAPER, 2, 6, '2017', '#2a2a28')   # Phase 8: the sheet's date (the year on a prop, never in dialogue)
    for y in range(4, 20, 3):
        n = 6 + int(p.rng.random() * 20)
        p.rect(P_PAPER, 2, y, 2 + n, y + 1, '#4a4a48')
        p.rect(P_PAPER, 26, y, 30, y + 1, '#4a4a48')
    p.rect(P_PAPER, 1, 12, 31, 13, '#9a2a24', 0.5)
    # --- coveralls: Halcyon slate for the adults, pale blue for the junior line; unit housings
    paint_coverall(p, P_SUIT, '#4a525a', '#1e2226')
    paint_coverall(p, P_KIDSUIT, '#7a9aac', '#3a4a54', kid=True)
    for r, base in ((P_HOUSING, '#5a5a54'), (P_KIDHOUSE, '#b8bcb4')):
        p.fill(r, base)
        p.mottle(r, 4, 0.1)
        R = p.reg(r)
        h, w = R.shape[:2]
        R[: h // 4] *= 0.65
        p.speckle(r, 12, '#2a2a28', 0.5)
    R = p.reg(P_HOUSING)
    for y in range(32):
        for x in range(32):
            if math.hypot(x - 24, y - 26) < 3:
                R[y, x] = p.hex('#c8a024')
    p.rect(P_HOUSING, 2, 24, 10, 28, '#d8d4c4')
    p.fill(P_RAIL, '#7a7c78')
    p.mottle(P_RAIL, 4, 0.2)
    p.speckle(P_RAIL, 30, '#5a3a22', 0.6)
    # --- Peter's note: lined paper folded once, his hand in blue (unreadable at 320x240; the scene
    # shows the words), a coffee ring
    p.fill(P_NOTE, '#e0dccc')
    R = p.reg(P_NOTE)
    for y in range(2, 32, 4):
        R[y] = R[y] * 0.8 + p.hex('#8aa0c0') * 0.2
    R[:, 15:17] *= 0.88
    for k, (y, n) in enumerate(((26, 20), (22, 24), (18, 12))):
        x = 3
        while x < 3 + n:
            ln = 2 + int(p.rng.random() * 4)
            R[y, x:x + ln] = p.hex('#2a3460')
            if p.rng.random() < 0.5:
                R[y + 1, x + 1] = p.hex('#2a3460')
            x += ln + 1
    R[24:26, 27:29] = p.hex('#e0b020')
    # --- the scanner gate's face: Halcyon white, a sun, SCAN ZONE, red stripes
    p.fill(P_GATE, '#c8c8c0')
    p.mottle(P_GATE, 6, 0.06)
    p.rect(P_GATE, 0, 0, 64, 4, '#9a2a1e')
    p.rect(P_GATE, 0, 28, 64, 32, '#9a2a1e')
    p.text(P_GATE, 8, 10, 'SCAN', '#2a2a2a')
    R = p.reg(P_GATE)
    for y in range(32):
        for x in range(42, 60):
            if math.hypot(x - 51, y - 16) < 5:
                R[y, x] = p.hex('#c8a024')
    p.speckle(P_GATE, 30, '#5a5a52', 0.5)
    p.runs(P_GATE, 0, 64, 27, 6, (4, 12), '#6a6a60', 0.35)
    p.fill(P_GATESIDE, '#aeaea6')
    p.mottle(P_GATESIDE, 5, 0.08)
    p.fill(P_TRAY, '#6a6c68')
    R = p.reg(P_TRAY)
    for y in range(8, 28, 4):
        R[y:y + 3] = p.hex('#1c1c1c') if (y // 4) % 2 else p.hex('#2a2a26')
    # --- office: dado panel, aluminium, door panel
    p.fill(P_PANEL, '#a29a84')
    p.mottle(P_PANEL, 6, 0.08)
    p.frame(P_PANEL, 0, 0, 64, 32, '#7a7464')
    for _ in range(10):
        x, y = int(p.rng.random() * 60), int(p.rng.random() * 10)
        p.rect(P_PANEL, x, y, x + 3, y + 1, '#4a463c', 0.6)
    p.fill(P_ALU, '#8a8c88')
    p.mottle(P_ALU, 3, 0.1)
    p.fill(P_OFFDOOR, '#8e8672')
    p.mottle(P_OFFDOOR, 4, 0.08)
    p.rect(P_OFFDOOR, 0, 0, 32, 6, '#7a7c78')
    p.rect(P_OFFDOOR, 26, 20, 30, 22, '#c8c8c0')
    # --- lamp shade, a child's drawing (a house, a sun, two stick people, a big star), row plates
    p.fill(P_SHADE, '#2a4a36')
    p.mottle(P_SHADE, 3, 0.12)
    p.fill(P_DRAW, '#e8e4d8')
    R = p.reg(P_DRAW)
    for x in range(6, 18):
        R[8, x] = p.hex('#3a6aa0')
        R[16, x] = p.hex('#3a6aa0')
    for y in range(8, 17):
        R[y, 6] = p.hex('#3a6aa0')
        R[y, 17] = p.hex('#3a6aa0')
    for t in range(7):
        R[16 + t, 6 + t] = p.hex('#b02a20')
        R[16 + t, 17 - t] = p.hex('#b02a20')
    for y in range(24, 30):
        for x in range(22, 30):
            if math.hypot(x - 26, y - 27) < 2.6:
                R[y, x] = p.hex('#e0b020')
    for x0 in (21, 26):
        for y in range(3, 9):
            R[y, x0] = p.hex('#1a1a1a')
        R[9, x0] = p.hex('#1a1a1a')
        R[10, x0 - 1:x0 + 2] = p.hex('#1a1a1a')
    p.fill(P_LETTERS, '#d8d4c4')
    for i, ch in enumerate('ABCDEFGH'):
        cx, yb = (i % 4) * 16, 16 * (1 - i // 4)
        p.rect(P_LETTERS, cx + 1, yb + 1, cx + 15, yb + 15, '#c8a024')
        p.text(P_LETTERS, cx + 5, (i // 4) * 16 + 4, ch, '#1a1816')
    p.fill(P_BENCHLEG, '#3a3e3a')
    p.fill(P_DARK, '#121212')
    p.fill(P_RUBBER, '#1c1c1a')
    p.fill(P_LED, '#3aff6a')
    p.fill(P_BULB, '#fff0c8')
    p.fill(P_CARTON, '#9a8664')
    p.mottle(P_CARTON, 6, 0.1)
    p.rect(P_CARTON, 0, 14, 64, 17, '#c8b88a')
    p.text(P_CARTON, 4, 4, 'DS-1 JR', '#2a2420', k=0.7)
    p.fill(P_MUG, '#c8c4b8')
    p.rect(P_MUG, 0, 0, 16, 3, '#6a3a24')
    p.fill(P_TRAYPAPER, '#d8d4c4')
    for y in range(0, 16, 2):
        p.rect(P_TRAYPAPER, 0, y, 32, y + 1, '#a8a49a')
    # --- the ones that are not empty: skin; Peter's name on tape; June's stickers
    p.fill(P_SKIN, '#b9b0a6')
    p.mottle(P_SKIN, 5, 0.12)
    p.mottle(P_SKIN, 2, 0.06)
    p.runs(P_SKIN, 0, 32, 32, 7, (8, 22), '#6f7480', 0.35)
    p.rect(P_SKIN, 0, 0, 32, 3, '#4a4248', 0.8)
    p.fill(P_TAPE, '#d8c896')
    p.mottle(P_TAPE, 4, 0.06)
    p.frame(P_TAPE, 0, 0, 64, 32, '#b8a878')
    for dx, dy in ((0, 0), (1, 0), (0, 1), (1, 1)):
        for i, ch in enumerate('PETER'):
            p.text(P_TAPE, 5 + i * 11 + dx, 11 + (i % 2) * 2 + dy, ch, '#1a1a22')
    p.fill(P_STICKERS, '#e6e2d6')
    R = p.reg(P_STICKERS)
    for cx, cy, col in ((8, 23, '#e0a020'), (23, 24, '#c83a5a'), (8, 8, '#3a78c0'), (24, 8, '#c9c4b4')):
        for y in range(32):
            for x in range(32):
                a = math.atan2(y - cy, x - cx)
                if math.hypot(x - cx, y - cy) < 4.2 + 2.2 * math.cos(5 * (a - math.pi / 2)):
                    R[y, x] = p.hex(col)
    p.posterize(48)
    return p.save(path, 'T_DepotProps_D')


def paint_cutout(path):
    p = Canvas(256, seed=2603, base=(0.3, 0.3, 0.3))
    alpha = np.zeros((256, 256), np.float32)

    def A(r):
        x0, y0, x1, y1 = r
        return alpha[y0:y1, x0:x1]

    # --- chain-link: galvanised diamonds (8 texels across, 1.25 m = 128 texels), a top tension wire
    x0, y0, x1, y1 = C_CHAIN
    R, M = p.reg(C_CHAIN), A(C_CHAIN)
    for y in range(128):
        for x in range(128):
            a = (x + y) % 9
            b = (x - y) % 9
            if a == 0 or b == 0:
                M[y, x] = 1
                g = 0.75 + 0.35 * p.rng.random()
                R[y, x] = p.hex('#8a8c86') * g
                if p.rng.random() < 0.08:
                    R[y, x] = p.hex('#6a4a2a')
    # --- wired glass: the wire grid, grime blotched at the foot and where hands pushed, a sheen
    R, M = p.reg(C_GLASS), A(C_GLASS)
    for y in range(128):
        for x in range(128):
            if x % 12 == 0 or y % 12 == 0:
                M[y, x] = 1
                R[y, x] = p.hex('#4a4e4a')
    gm = p.fbm(128, 128, 10, 3)
    for y in range(128):
        for x in range(128):
            v = gm[y, x] - 0.25 * (y / 128)
            if v > 0.62 and ((x + y) % 2 == 0):
                M[y, x] = 1
                R[y, x] = p.hex('#3a3c36') * (0.8 + 0.4 * p.rng.random())
    for k in range(3):
        sx = 20 + k * 38
        for t in range(40):
            x, y = sx + t, 100 - t
            if 0 <= x < 128 and 0 <= y < 128 and (t % 3) != 1:
                M[y, x] = 1
                R[y, x] = p.hex('#7a8a92')
    # --- the truss: top and bottom chords, verticals every 1.5 m, diagonals (Warren), gussets
    R, M = p.reg(C_TRUSS), A(C_TRUSS)
    h, w = R.shape[:2]
    col = p.hex('#2e3236')

    def put(x, y, t=2):
        for dx in range(t):
            for dy in range(t):
                xx, yy = int(x) + dx, int(y) + dy
                if 0 <= xx < w and 0 <= yy < h:
                    M[yy, xx] = 1
                    R[yy, xx] = col * (0.8 + 0.4 * p.rng.random())
    for x in range(w):
        put(x, 0, 3)
        put(x, h - 3, 3)
    for k in range(5):
        xa = int(k * (w - 2) / 4)
        for y in range(h):
            put(xa, y, 2)
    for k in range(8):
        xa, xb = k * (w / 8), (k + 1) * (w / 8)
        ya, yb = (2, h - 3) if k % 2 == 0 else (h - 3, 2)
        n = int(max(abs(xb - xa), abs(yb - ya))) + 1
        for i in range(n):
            t = i / max(1, n - 1)
            put(xa + (xb - xa) * t, ya + (yb - ya) * t, 2)
    # --- far suits: a coverall's silhouette (headless, units front and back, sleeves limp) in the
    # coverall's slate with the units' dark housings; the scene's fog does the rest
    for r, var in ((C_FAR_A, 0), (C_FAR_B, 1)):
        R, M = p.reg(r), A(r)
        h, w = R.shape[:2]
        for y in range(h):
            z = y / (h - 1) * 2.0          # metres up the card (0 the hem's foot, 2.0 the hook)
            half = 0.0
            if 1.88 <= z <= 1.96:
                half = 0.06 + (1.96 - z) * 1.6
            elif 1.45 <= z < 1.88:
                half = 0.2
            elif 1.1 <= z < 1.45:
                half = 0.17
            elif 0.0 <= z < 1.1:
                half = 0.19 - 0.03 * (1.1 - z)
            hx = half / 0.62 * w
            for x in range(w):
                dx = abs(x - (w - 1) / 2)
                inside = dx <= hx
                sleeve = 1.15 <= z <= 1.86 and hx < dx <= hx + 0.1 / 0.62 * w and not (var and z < 1.3 and x < w / 2)
                hook = z > 1.96 and dx < 1
                if inside or sleeve or hook:
                    M[y, x] = 1
                    c = p.hex('#3a4248') * (0.85 + 0.2 * p.rng.random())
                    if 1.5 <= z <= 1.78 and dx < 0.17 / 0.62 * w:
                        c = p.hex('#2a2a28')
                    if sleeve:
                        c = c * 0.8
                    if inside and 0.0 <= z < 1.0 and dx < 1:
                        c = c * 0.4
                    R[y, x] = c
    # --- walkway line: worn yellow paint, scuffed through
    R, M = p.reg(C_LANE), A(C_LANE)
    for y in range(8):
        for x in range(64):
            if 1 <= y <= 6 and p.rng.random() > 0.12 + 0.3 * (0.5 + 0.5 * math.sin(x * 0.37)) * (y in (1, 6)):
                M[y, x] = 1
                R[y, x] = p.hex('#b89a2a') * (0.75 + 0.3 * p.rng.random())
    # --- hatching: diagonal yellow bars between two border lines
    R, M = p.reg(C_HATCH), A(C_HATCH)
    for y in range(48):
        for x in range(64):
            if ((x + y) % 16) < 5 and p.rng.random() > 0.15:
                M[y, x] = 1
                R[y, x] = p.hex('#b89a2a') * (0.75 + 0.3 * p.rng.random())
    # --- oil: a dark stain with a darker rim and drips, dithered edge
    R, M = p.reg(C_OIL), A(C_OIL)
    nz = p.fbm(64, 64, 7, 3)
    for y in range(64):
        for x in range(64):
            d = math.hypot((x - 32) / 26, (y - 30) / 20)
            v = 1.0 - d + 0.45 * (nz[y, x] - 0.5)
            if v > 0.0 and (v > 0.12 or (x + y) % 2 == 0):
                M[y, x] = 1
                R[y, x] = p.hex('#1e1c18') * (0.7 + 0.5 * nz[y, x]) * (0.8 if v < 0.18 else 1.0)
    # --- tyre marks: two arcs of rubber, patchy
    R, M = p.reg(C_TYRE), A(C_TYRE)
    for t in np.linspace(0.0, 1.0, 400):
        for off in (-7, 7):
            ang = math.pi * (0.15 + 0.6 * t)
            x = 32 + (50 + off) * math.cos(ang) - 10
            y = -14 + (50 + off) * math.sin(ang)
            for d in range(3):
                xx, yy = int(x) + d, int(y)
                if 0 <= xx < 64 and 0 <= yy < 64 and p.rng.random() < 0.7:
                    M[yy, xx] = 1
                    R[yy, xx] = p.hex('#161614')
    # --- a drain: the grate (slots) in a wet, darker patch
    R, M = p.reg(C_DRAIN), A(C_DRAIN)
    for y in range(32):
        for x in range(32):
            d = math.hypot(x - 15.5, y - 15.5)
            if 9 <= x <= 22 and 9 <= y <= 22:
                M[y, x] = 1
                R[y, x] = p.hex('#1a1a18') if (x % 3 == 0 and 10 < y < 21) else p.hex('#3a3834')
            elif d < 15 - 2 * p.rng.random() and (d < 12 or (x + y) % 2 == 0):
                M[y, x] = 1
                R[y, x] = p.hex('#3a3934') * (0.85 + 0.2 * p.rng.random())
    # --- a seep: a leak's run down the cladding (rust and soot), tide-marked
    R, M = p.reg(C_SEEP), A(C_SEEP)
    for y in range(64):
        wd = 4 + 5 * (y / 63) ** 1.5 + 1.5 * math.sin(y * 0.3)
        for x in range(32):
            dx = abs(x - 15.5 - 2 * math.sin(y * 0.11))
            if dx < wd and (dx < wd - 1 or (x + y) % 2 == 0):
                M[y, x] = 1
                R[y, x] = p.hex('#3a2c1c') * (0.8 + 0.3 * p.rng.random()) * (0.75 if abs(dx - wd + 1) < 1 else 1.0)
    # --- scuffs and grit by a door
    R, M = p.reg(C_SCUFF), A(C_SCUFF)
    for _ in range(14):
        cx, cy = p.rng.random() * 60 + 2, p.rng.random() * 60 + 2
        for t in np.linspace(-0.5, 0.5, 14):
            x, y = int(cx + 8 * t), int(cy + 3 * math.cos(t * 3) - 3)
            if 0 <= x < 64 and 0 <= y < 64:
                M[y, x] = 1
                R[y, x] = p.hex('#1a1816')
    for _ in range(200):
        x, y = int(p.rng.random() * 64), int(p.rng.random() * 64)
        M[y, x] = 1
        R[y, x] = p.hex('#6a665c')
    return p.save(path, 'T_DepotCutout_D', alpha=alpha)


# ---------------------------------------------------------------------------
# hall shell
# ---------------------------------------------------------------------------

def floor6(mats, coll):
    name = 'SM_Depot_Floor_6'
    m = KMesh(density=42.7)
    m.use(KIT)
    m.trect(V(-3, -3, 0), V(1, 0, 0), V(0, 1, 0), 0, 6, 0, 6, K_FLOOR, 3.0, 3.0, (0, 0, 1), cell=1.5)
    return finish(m, name, mats, [((0, 0, -0.25), (6, 6, 0.5))], coll)


def wall6(mats, coll, kind='plain'):
    """A 6 m bay of the hall's wall (see the module doc). kind: plain, window, door, roller."""
    name = {'plain': 'SM_Depot_Wall_6', 'window': 'SM_Depot_Wall_6_Window', 'door': 'SM_Depot_Wall_6_Door',
            'roller': 'SM_Depot_Wall_6_Roller'}[kind]
    m = KMesh(density=40)
    m.use(KIT)
    W = 6.0
    x0, x1 = -W / 2, W / 2
    # the opening (x range, head height) a door or a shutter cuts through dado and cladding
    hole = {'door': (-0.5, 0.5, 2.1), 'roller': (-2.0, 2.0, 4.2)}.get(kind)
    dy = -DADO_OUT

    def spans(a, b):
        """[a, b] minus the opening's x range (for the faces beside the opening)."""
        if not hole:
            return [(a, b)]
        out = []
        if hole[0] > a:
            out.append((a, min(b, hole[0])))
        if hole[1] < b:
            out.append((max(a, hole[1]), b))
        return out
    # --- the dado: blockwork standing DADO_OUT proud, a concrete cap on its ledge
    for a, b in spans(x0, x1):
        m.trect(V(0, dy, 0), V(1, 0, 0), V(0, 0, 1), a, b, 0, H_DADO, K_BLOCK, 1.6, 1.6, (0, -1, 0), cell=1.5)
        m.qn([V(a, dy, H_DADO), V(b, dy, H_DADO), V(b, 0, H_DADO), V(a, 0, H_DADO)], m.sub(K_CONC, b - a, 0.06), (0, 0, 1))
    # --- the cladding over it, around the opening
    if hole:
        for a, b in spans(x0, x1):
            m.trect(V(0, 0, 0), V(1, 0, 0), V(0, 0, 1), a, b, H_DADO, hole[2], K_CLAD, 3.0, 1.5, (0, -1, 0), cell=1.6)
    zc0 = hole[2] if hole else H_DADO
    if kind == 'window':
        m.trect(V(0, 0, 0), V(1, 0, 0), V(0, 0, 1), x0, x1, zc0, 5.0, K_CLAD, 3.0, 1.5, (0, -1, 0), cell=1.6)
        m.trect(V(0, 0, 0), V(1, 0, 0), V(0, 0, 1), x0, x1, 6.0, H_WALL, K_CLAD, 3.0, 1.5, (0, -1, 0), cell=1.6)
        # the clerestory: wired glass set 8 cm back, its cill and head in steel
        m.trect(V(0, 0.08, 0), V(1, 0, 0), V(0, 0, 1), x0, x1, 5.0, 6.0, K_WINDOW, 3.2, 1.0, (0, -1, 0), cell=1.6)
        for z, s in ((5.0, 1), (6.0, -1)):
            m.qn([V(x0, 0, z), V(x1, 0, z), V(x1, 0.08, z), V(x0, 0.08, z)], m.sub(K_STEEL, W, 0.08), (0, 0, s))
        m.box(V(0, -0.04, 4.97), (W, 0.1, 0.06), K_STEEL, seed=11)
    else:
        m.trect(V(0, 0, 0), V(1, 0, 0), V(0, 0, 1), x0, x1, zc0, H_WALL, K_CLAD, 3.0, 1.5, (0, -1, 0), cell=1.6)
    # --- the portal column at -X: an I-section (flange face, web shadow), its foot hazard-banded
    cx = x0 + 0.16
    m.box(V(cx, -0.21, H_WALL / 2 + 0.5), (0.3, 0.02, H_WALL - 1.0), K_STEEL, seed=1, skip=('+y',))
    m.box(V(cx, -0.21, 0.5), (0.3, 0.02, 1.0), {'-y': K_HAZARD, '+x': K_HAZARD, '-x': K_HAZARD, '+z': K_STEEL, '-z': K_STEEL, '+y': K_STEEL},
          by_size=True, seed=2, skip=('+y', '-z'))
    m.box(V(cx, -0.1, H_WALL / 2), (0.012, 0.2, H_WALL), K_DARK, seed=3, skip=('+y', '-z', '+z'))
    m.box(V(cx, -0.21, 0.02), (0.42, 0.3, 0.04), K_CONC, seed=4, skip=('-z',))
    # --- the girt at 3.6 m and the eaves beam
    for a, b in (spans(x0, x1) if hole and hole[2] > 3.5 else [(x0, x1)]):
        m.box(V((a + b) / 2, -0.06, 3.6), (b - a - (0.1 if hole and hole[2] > 3.5 else 0), 0.12, 0.16), K_STEEL, seed=5, skip=('+y',))
    m.box(V(0, -0.15, H_WALL - 0.2), (W, 0.3, 0.4), K_STEEL, seed=6, skip=('+y', '+z'))
    cols = [((0, 0.15 + dy / 2, H_WALL / 2), (W, 0.3 - dy, H_WALL)), ((cx, -0.18, H_WALL / 2), (0.32, 0.36, H_WALL))]
    socks = []
    if hole:
        hx0, hx1, hz = hole
        # the opening's reveals (the wall's 0.3 m), its soffit, a steel frame
        for x, s in ((hx0, 1), (hx1, -1)):
            m.qn([V(x, dy, 0), V(x, 0.3, 0), V(x, 0.3, hz), V(x, dy, hz)], m.sub(K_CONC, 0.36, hz), (s, 0, 0))
        m.qn([V(hx0, dy, hz), V(hx1, dy, hz), V(hx1, 0.3, hz), V(hx0, 0.3, hz)], m.sub(K_CONC, hx1 - hx0, 0.36), (0, 0, -1))
        fr = 0.08
        for x in (hx0 - fr / 2, hx1 + fr / 2):
            m.box(V(x, dy - 0.02, hz / 2), (fr, 0.04, hz), K_STEEL, seed=int(x * 10) + 20, skip=('+y',))
        m.box(V((hx0 + hx1) / 2, dy - 0.02, hz + fr / 2), (hx1 - hx0 + 2 * fr, 0.04, fr), K_STEEL, seed=22, skip=('+y',))
        cols = [(((x0 + hx0) / 2, 0.15 + dy / 2, H_WALL / 2), (hx0 - x0, 0.3 - dy, H_WALL)),
                (((hx1 + x1) / 2, 0.15 + dy / 2, H_WALL / 2), (x1 - hx1, 0.3 - dy, H_WALL)),
                ((0, 0.15 + dy / 2, (hz + H_WALL) / 2), (hx1 - hx0, 0.3 - dy, H_WALL - hz)),
                ((cx, -0.18, H_WALL / 2), (0.32, 0.36, H_WALL))]
        if kind == 'door':
            # the threshold, a worn steel strip; the leaf (and its UCX) is SM_Depot_SideDoor
            m.qn([V(hx0, dy, 0.005), V(hx1, dy, 0.005), V(hx1, 0.3, 0.005), V(hx0, 0.3, 0.005)], m.sub(K_GALV, 1.0, 0.36), (0, 0, 1))
            # the yard beyond is dark: a black reveal plane behind the leaf's swing
            m.qn([V(hx0, 0.3, 0), V(hx1, 0.3, 0), V(hx1, 0.3, hz), V(hx0, 0.3, hz)], K_DARK, (0, -1, 0))
            cols.append(((0, 0.32, hz / 2), (hx1 - hx0, 0.04, hz)))
            socks = [('SOCKET_Door', (0.0, 0.1, 1.05))]
        else:
            # the shutter: slats from the floor to the head, 0.12 back; guides; hood; hand chain
            ys = 0.12
            m.trect(V(0, ys, 0), V(1, 0, 0), V(0, 0, 1), hx0, hx1, 0, hz, K_SHUTTER, 1.6, 0.8, (0, -1, 0), cell=1.4)
            m.box(V(0, ys - 0.04, 0.04), (hx1 - hx0, 0.08, 0.08), K_RUBBER, seed=30, skip=('+y', '-z'))
            for x in (hx0 + 0.06, hx1 - 0.06):
                m.box(V(x, ys - 0.03, hz / 2), (0.12, 0.1, hz), K_GALV, seed=int(x * 7) + 31, skip=('+y',))
            m.box(V(0, ys - 0.25, hz + 0.3), (hx1 - hx0 + 0.3, 0.5, 0.6), K_GALV, seed=33, skip=('+y',))
            m.qn([V(hx0 - 0.15, ys - 0.501, hz), V(hx1 + 0.15, ys - 0.501, hz), V(hx1 + 0.15, ys - 0.501, hz + 0.08),
                  V(hx0 - 0.15, ys - 0.501, hz + 0.08)], m.sub(K_HAZARD, 4.3, 0.08), (0, -1, 0))
            # the hand chain: a loop down the right guide to a cleat
            m.cyl(V(hx1 - 0.2, ys - 0.3, hz + 0.2), V(hx1 - 0.2, ys - 0.3, 1.0), 0.012, 4, K_RUST, caps=False)
            m.cyl(V(hx1 - 0.26, ys - 0.3, hz + 0.2), V(hx1 - 0.26, ys - 0.3, 1.1), 0.012, 4, K_RUST, caps=False)
            m.box(V(hx1 + 0.25, -0.08, 1.2), (0.08, 0.08, 0.14), K_STEEL, seed=35)
            # two bollards before it: yellow steel posts
            for x in (hx0 - 0.35, hx1 + 0.35):
                m.cyl(V(x, -0.7, 0.0), V(x, -0.7, 1.1), 0.08, 8, K_HAZARD, caps=True)
            cols.append(((0, ys + 0.04, hz / 2), (hx1 - hx0, 0.12, hz)))
            cols += [((x, -0.7, 0.55), (0.16, 0.16, 1.1)) for x in (hx0 - 0.35, hx1 + 0.35)]
    return finish(m, name, mats, cols, coll, socks=socks)


def roof_bay(mats, coll, duct=False):
    name = 'SM_Depot_RoofBay_6_Duct' if duct else 'SM_Depot_RoofBay_6'
    m = KMesh(density=40)
    m.use(KIT)
    Z = H_WALL
    m.trect(V(-3, -3, Z), V(1, 0, 0), V(0, 1, 0), 0, 6, 0, 6, K_ROOF, 3.0, 3.0, (0, 0, -1), cell=3.0)
    # three purlins along Y under the deck
    for x in (-2.0, 0.0, 2.0):
        m.box(V(x, 0, Z - 0.09), (0.08, 6.0, 0.18), K_STEEL, seed=int(x * 3) + 40, skip=('+z', '+y', '-y'))
    # the truss along the -Y edge: chords solid, its web a cutout card (seen from both sides)
    yt = -3.0
    zb, zt = Z - 1.4, Z - 0.12
    for z in (zb, zt):
        m.box(V(0, yt, z), (6.0, 0.14, 0.12), K_STEEL, seed=int(z * 10), skip=('+x', '-x'))
    m.use(CUT)
    m.rect(V(-3, yt, zb), V(6, 0, 0), V(0, 0, zt - zb), C_TRUSS, (0, -1, 0))
    m.use(KIT)
    if duct:
        # a galvanised duct on hangers at 6.25 m
        zc = 6.25
        for k in range(4):
            xa = -3 + k * 1.5
            m.cyl(V(xa, 1.2, zc), V(xa + 1.5, 1.2, zc), 0.32, 8, K_GALV, caps=False)
        for x in (-1.5, 1.5):
            m.cyl(V(x, 1.2, zc + 0.32), V(x, 1.2, Z - 0.18), 0.012, 4, K_STEEL, caps=False)
    return finish(m, name, mats, [], coll)


def fence3(mats, coll, sign=False):
    name = 'SM_Depot_Fence_3_Sign' if sign else 'SM_Depot_Fence_3'
    m = KMesh(density=40)
    m.use(KIT)
    L, H = 3.0, 4.0
    for x in (-L / 2, L / 2):
        m.box(V(x, 0, H / 2), (0.06, 0.06, H), K_GALV, seed=int(x * 10) + 50, skip=('-z',))
        m.box(V(x, 0, 0.01), (0.18, 0.18, 0.02), K_GALV, seed=int(x * 10) + 51, skip=('-z',))
    for z in (0.12, H / 2, H - 0.03):
        m.box(V(0, 0, z), (L, 0.04, 0.04), K_GALV, seed=int(z * 10) + 52, skip=('+x', '-x'))
    m.use(CUT)
    m.trect(V(0, 0, 0), V(1, 0, 0), V(0, 0, 1), -L / 2, L / 2, 0.14, H - 0.05, C_CHAIN, 1.25, 1.25, (0, -1, 0))
    m.use(KIT)
    if sign:
        m.box(V(0.2, -0.04, 1.55), (0.9, 0.012, 0.6), {'-y': K_WARN, '+y': K_DARK, '+x': K_DARK, '-x': K_DARK, '+z': K_DARK, '-z': K_DARK}, by_size=False, seed=53)
        for x in (-0.15, 0.55):
            m.box(V(x, -0.02, 1.84), (0.02, 0.03, 0.04), K_GALV, seed=int(x * 10) + 54)
    return finish(m, name, mats, [((0, 0, H / 2), (L, 0.1, H))], coll)


def sign_depot9(mats, coll):
    name = 'SM_Depot_Sign_Depot9'
    m = KMesh(density=20)
    m.use(KIT)
    W, H = 4.8, 1.6
    m.box(V(0, -0.025, H / 2), (W, 0.05, H), {'-y': K_SIGN, '+y': K_DARK, '+x': K_STEEL, '-x': K_STEEL, '+z': K_STEEL, '-z': K_STEEL},
          by_size=False, skip=('+y',))
    return finish(m, name, mats, [], coll)


# ---------------------------------------------------------------------------
# the charging rows
# ---------------------------------------------------------------------------

def hash_seed(*xs):
    return int(hsh(*xs) * 100000)


def ring_pts(c, hw, d, n=6):
    """A soft hexagon round c: u 0 at +X, the front (-Y) in the first half."""
    return [c + Vector((hw * math.cos(2 * math.pi * k / n), -d * math.sin(2 * math.pi * k / n), 0)) for k in range(n)]


def loft(m, rings, vs, r, n=6):
    """Loft closed rings of n points, u round, v per ring; faces wound outward."""
    for j in range(len(rings) - 1):
        a, b = rings[j], rings[j + 1]
        ca = sum(a, Vector()) / n
        cb = sum(b, Vector()) / n
        for k in range(n):
            k1 = (k + 1) % n
            q = [a[k], a[k1], b[k1], b[k]]
            out = (a[k] + a[k1] + b[k1] + b[k]) / 4 - (ca + cb) / 2
            out.z = 0.0
            u0, u1 = k / n, (k + 1) / n
            m.qn(q, r, out, [(u0, vs[j]), (u1, vs[j]), (u1, vs[j + 1]), (u0, vs[j + 1])])


def hang_suit(m, e, x, seed, kid=False, tilt=0.0):
    """
    One coverall hanging empty from the rail at (x, 0): headless, its shoulders on a wire hanger, the
    sleeves limp at its sides, the legs hanging flat together (the trouser split painted), the chest
    unit and the back unit strapped on, their glass in `e` (UV 0..1 a pane). ~90 triangles.
    """
    s = 0.62 if kid else 1.0
    yaw = (hsh(seed, 1) - 0.5) * 16.0
    R = Matrix.Rotation(math.radians(yaw), 3, 'Z') @ Matrix.Rotation(math.radians(tilt), 3, 'X')
    top = RAIL_Z - 0.02
    hook = 0.42 if kid else 0.1      # the junior suits hang lower, on longer hooks
    O = V(x, 0, top - hook)          # the hanger's bar (collar height)

    def P(px, py, pz):
        return O + R @ Vector((px * s, py * s, pz * s))
    cloth = P_KIDSUIT if kid else P_SUIT
    house = P_KIDHOUSE if kid else P_HOUSING
    m.use(PROP)
    # the hook: a flat strip from the rail to the bar
    for ax in ((1, 0, 0),):
        a = Vector(ax) * 0.006
        p0, p1 = V(x, 0, top), O + V(0, 0, 0.01)
        m.qn([p1 - a, p1 + a, p0 + a, p0 - a], P_RAIL, (1, 0, 0) if ax[1] else (0, -1, 0))
    # the body: collar, shoulders, chest, waist, the legs' hem (deflated, flattened)
    sw = 0.2 + 0.02 * (hsh(seed, 2) - 0.5)
    rows = [(-0.02, 0.07, 0.045, 1.0), (-0.09, sw, 0.075, 0.95), (-0.88, sw * 0.88, 0.05, 0.47),
            (-1.62 - 0.04 * hsh(seed, 3), sw * 0.92, 0.045, 0.0)]
    rings = [[P(p.x, p.y, p.z) for p in ring_pts(Vector((0, 0.005, z)), hw, d)] for z, hw, d, _ in rows]
    loft(m, rings, [r[3] for r in rows], cloth)
    # the hem closed (dark inside), so a crouching eye sees no hollow
    m.qn(rings[-1], P_DARK, R @ Vector((0, 0, -1)), [(0.5, 0.5)] * 6)
    # the sleeves: limp, a little apart from the body, cuffs hanging
    for sd in (-1, 1):
        sh = P(sd * (sw - 0.02), 0.0, -0.11)
        sway = (hsh(seed, 4 + sd) - 0.5) * 0.08
        cuff = P(sd * (sw + 0.035 + sway * 0.3), -0.03 + sway, -0.78 - 0.04 * hsh(seed, 6 + sd))
        m.cyl(sh, cuff, 0.05 * s, 3, sub(cloth, 0.0, 0.3, 1.0, 0.9), caps=False, r1=0.042 * s, phase=math.pi / 4)
    # the units: the chest unit on the front (glass -Y), the back unit behind (glass +Y)
    # (Phase 8, 2017: Halcyon flat panels, a slim slab with a chin under the glass; they were tube units)
    for sign, (w, h, dpt, zc, f0) in ((1, (0.34, 0.26, 0.03, -0.36, 0.075)), (-1, (0.30, 0.23, 0.027, -0.33, 0.07))):
        if kid and sign < 0 and hsh(seed, 9) < 0.3:
            continue
        c = P(0, -sign * (f0 + dpt / 2), zc)
        m.box(c, (w * s, dpt * s, h * s), house, rot=R, skip=('+y',) if sign > 0 else ('-y', '-z'), seed=seed * 3 + sign)
        gw, gh = w * 0.93 * s / 2, h * 0.835 * s / 2
        fc = c + R @ Vector((0, -sign * (dpt * s / 2 + 0.003), h * 0.036 * s))
        Ua, Uu = R @ Vector((1, 0, 0)), R @ Vector((0, 0, 1))
        n = R @ Vector((0, -sign, 0))
        e.use(PROP)
        e.qn([fc - Ua * gw - Uu * gh, fc + Ua * gw - Uu * gh, fc + Ua * gw + Uu * gh, fc - Ua * gw + Uu * gh], (0, 0, 256, 256), n,
             [(0, 0), (1, 0), (1, 1), (0, 1)] if sign > 0 else [(1, 0), (0, 0), (0, 1), (1, 1)])


def suit_rail(mats, coll, variant='full'):
    name = {'full': 'SM_Depot_SuitRail', 'sparse': 'SM_Depot_SuitRail_Sparse', 'kids': 'SM_Depot_SuitRail_Kids',
            'nook': 'SM_Depot_SuitRail_Nook', 'bare': 'SM_Depot_SuitRail_Bare'}[variant]
    m = KMesh(density=80)
    e = KMesh(density=80)
    L = 5.0
    m.use(PROP)
    # posts, feet, the rail, the cable tray over it with its bundle, a charge box on one post
    for x in (-L / 2 + 0.05, L / 2 - 0.05):
        m.box(V(x, 0, (RAIL_Z + 0.3) / 2), (0.07, 0.07, RAIL_Z + 0.3), P_RAIL, seed=int(x * 10) + 60, skip=('-z',))
        m.box(V(x, 0, 0.006), (0.24, 0.24, 0.012), P_RAIL, seed=int(x * 10) + 61, skip=('-z',))
    m.box(V(0, 0, RAIL_Z + 0.05), (L, 0.05, 0.1), P_RAIL, seed=62, skip=('+x', '-x'))
    m.box(V(0, 0, RAIL_Z + 0.32), (L, 0.28, 0.05), P_TRAY, seed=63, skip=('+x', '-x'))
    m.box(V(0, 0, RAIL_Z + 0.37), (L, 0.18, 0.05), P_DARK, seed=64, skip=('+x', '-x', '-z'))
    cb = V(L / 2 - 0.05, -0.1, 1.55)
    m.box(cb, (0.2, 0.12, 0.3), P_CABSIDE, seed=65, skip=('+y',))
    m.cyl(cb + V(0, 0.02, 0.15), V(L / 2 - 0.05, -0.08, RAIL_Z + 0.3), 0.015, 4, P_DARK, caps=False)
    # its charge LED painted on (unlit: the rail's one emit slot is the screens' static)
    m.rect(cb + V(-0.05, -0.0605, 0.08), V(0.025, 0, 0), V(0, 0, 0.02), P_LED, (0, -1, 0))
    n = 10 if variant == 'kids' else 8
    pitch = 0.46 if variant == 'kids' else SUIT_PITCH
    # nook: the two middle suits left out (the scene hangs its own there, pushed aside: a place to
    # crouch among them); bare: every hanger empty (the scene hangs its own suits on it)
    empty = {'sparse': (1, 4, 6), 'nook': (3, 4), 'bare': tuple(range(n))}.get(variant, ())
    top = RAIL_Z - 0.02
    for i in range(n):
        x = -(n - 1) * pitch / 2 + i * pitch + (hsh(variant, i, 7) - 0.5) * 0.06
        if variant == 'bare':
            x = -(n - 1) * pitch / 2 + i * pitch
        if i in empty:
            if variant == 'nook':
                continue
            # a bare hanger: its hook and the wire triangle
            m.use(PROP)
            m.qn([V(x - 0.006, 0, top - 0.12), V(x + 0.006, 0, top - 0.12), V(x + 0.006, 0, top), V(x - 0.006, 0, top)], P_RAIL, (0, -1, 0))
            m.qn([V(x - 0.2, 0, top - 0.24), V(x + 0.2, 0, top - 0.24), V(x, 0, top - 0.11)], P_RAIL, (0, -1, 0))
            continue
        hang_suit(m, e, x, seed=hash_seed(variant, i), kid=(variant == 'kids'), tilt=(hsh(variant, i, 8) - 0.5) * 6.0)
    H = RAIL_Z + 0.4
    cols = [((0, 0, H / 2), (L, 0.62, H))]
    if variant == 'nook':
        # clear between: NOOK_HALF either side of the middle, floor to rail
        w = L / 2 - NOOK_HALF
        cols = [((sd * (NOOK_HALF + w / 2), 0, H / 2), (w, 0.62, H)) for sd in (-1, 1)]
    return finish(m, name, mats, cols, coll, emits=[('emit_screen', e)] if e.f else [])


# half the opening of the nook rail (m): her body is 0.6 across
NOOK_HALF = 0.6


def hung_suit(mats, coll):
    """One coverall on its hanger, the pivot on the floor under it: the scene hangs, turns and moves these."""
    m, e = KMesh(density=80), KMesh(density=80)
    hang_suit(m, e, 0.0, seed=hash_seed('hung', 0))
    return finish(m, 'SM_Depot_HungSuit', mats, [], coll, emits=[('emit_screen', e)])


def limb(m, a, b, r0, r1, n=5):
    """A tapering limb from a to b, its length along the skin's height (the dark band at b)."""
    m.cyl(a, b, r0, n, P_SKIN, caps=False, r1=r1)


def hung_suit_hands(mats, coll):
    """What the empty suit's sleeves end in when it is not empty: two long hands, hanging open. Same pivot."""
    m = KMesh(density=80)
    m.use(PROP)
    z = RAIL_Z - 0.12 - 0.76
    for sd in (-1, 1):
        x = sd * 0.235
        limb(m, V(x, -0.02, z + 0.08), V(x, -0.025, z - 0.03), 0.026, 0.02)
        # the palm, turned in to the thigh
        m.box(V(x, -0.03, z - 0.075), (0.028, 0.082, 0.1), P_SKIN, by_size=False, seed=300 + sd)
        for k in range(4):
            y = -0.062 + k * 0.021
            ln = (0.105, 0.125, 0.118, 0.09)[k]
            a = V(x, y, z - 0.12)
            b = V(x - sd * 0.012, y - 0.004, z - 0.12 - ln * 0.55)
            c = V(x - sd * 0.034, y - 0.008, z - 0.12 - ln * 1.15)
            limb(m, a, b, 0.0095, 0.0085, 4)
            limb(m, b, c, 0.0085, 0.004, 4)
        limb(m, V(x, -0.07, z - 0.05), V(x - sd * 0.012, -0.112, z - 0.13), 0.011, 0.006, 4)
    return finish(m, 'SM_Depot_HungSuit_Hands', mats, [], coll)


def hung_suit_legs(mats, coll):
    """What stands under the hem when it is not empty: two bare shins and long feet, flat on the floor. Same pivot."""
    m = KMesh(density=80)
    m.use(PROP)
    for sd in (-1, 1):
        hip = V(sd * 0.095, 0.0, 0.74)
        knee = V(sd * 0.1, -0.015, 0.5)
        calf = V(sd * 0.104, 0.012, 0.32)
        ank = V(sd * 0.1, 0.01, 0.075)
        limb(m, hip, knee, 0.052, 0.046, 6)
        limb(m, knee, calf, 0.046, 0.044, 6)
        limb(m, calf, ank, 0.044, 0.027, 6)
        # the foot: heel, a long flat instep, the toes
        m.box(V(sd * 0.105, -0.045, 0.034), (0.07, 0.2, 0.066), P_SKIN, by_size=False, rot=pk.rot_z(-sd * 7), seed=310 + sd)
        m.box(V(sd * 0.118, -0.172, 0.018), (0.082, 0.075, 0.034), P_SKIN, by_size=False, rot=pk.rot_z(-sd * 7), seed=312 + sd)
    return finish(m, 'SM_Depot_HungSuit_Legs', mats, [], coll)


def suit_rail_far(mats, coll):
    """The far rows' LOD: ten coverall cards on a rail and their chest screens, nothing else."""
    name = 'SM_Depot_SuitRail_Far'
    m = KMesh(density=40)
    e = KMesh(density=40)
    L = 5.0
    m.use(KIT)
    m.box(V(0, 0, RAIL_Z + 0.05), (L, 0.05, 0.1), K_GALV, seed=70, skip=('+x', '-x', '+y'))
    for x in (-L / 2 + 0.05, L / 2 - 0.05):
        m.qn([V(x - 0.035, 0, 0), V(x + 0.035, 0, 0), V(x + 0.035, 0, RAIL_Z + 0.1), V(x - 0.035, 0, RAIL_Z + 0.1)], K_GALV, (0, -1, 0))
    m.use(CUT)
    e.use(KIT)
    for i in range(10):
        x = -2.25 + i * 0.5 + (hsh('far', i) - 0.5) * 0.08
        w, h = 0.62, 2.0
        r = C_FAR_A if hsh('far', i, 1) < 0.55 else C_FAR_B
        uv = [(0, 0), (1, 0), (1, 1), (0, 1)] if hsh('far', i, 2) < 0.5 else [(1, 0), (0, 0), (0, 1), (1, 1)]
        m.qn([V(x - w / 2, 0, RAIL_Z - h), V(x + w / 2, 0, RAIL_Z - h), V(x + w / 2, 0, RAIL_Z), V(x - w / 2, 0, RAIL_Z)], r, (0, -1, 0), uv)
        gw, gh = 0.14, 0.1
        zc = RAIL_Z - 0.48
        e.qn([V(x - gw, -0.08, zc - gh), V(x + gw, -0.08, zc - gh), V(x + gw, -0.08, zc + gh), V(x - gw, -0.08, zc + gh)], (0, 0, 256, 256), (0, -1, 0))
    return finish(m, name, mats, [], coll, emits=[('emit_screen', e)])


def scanner_gate(mats, coll):
    name = 'SM_Depot_ScannerGate'
    m = KMesh(density=60)
    m.use(PROP)
    S = 1.45      # post centres at +-S
    Hh = 2.7      # the head's underside
    pw, pd = 0.22, 0.3
    face = {'-y': P_GATE, '+y': P_GATE, '+x': P_GATESIDE, '-x': P_GATESIDE, '+z': P_GATESIDE, '-z': P_GATESIDE}
    for x in (-S, S):
        m.box(V(x, 0, Hh / 2), (pw, pd, Hh), face, by_size=False, seed=int(x * 10), skip=('-z',))
        m.box(V(x, 0, 0.01), (pw + 0.1, pd + 0.1, 0.02), P_DARK, seed=int(x * 10) + 1, skip=('-z',))
    m.box(V(0, 0, Hh + 0.17), (2 * S + pw, pd + 0.04, 0.34), face, by_size=True, seed=81)
    # the scanner head under the beam's middle, its lens down
    m.box(V(0, 0, Hh - 0.08), (0.36, 0.22, 0.16), P_DARK, seed=82, skip=('+z',))
    m.cyl(V(S + 0.12, 0.05, 0.0), V(S + 0.12, 0.05, Hh + 0.1), 0.02, 4, P_DARK, caps=False)
    # the scan line painted across the floor between the posts
    m.use(KIT)
    m.qn([V(-S + pw / 2, -0.08, 0.006), V(S - pw / 2, -0.08, 0.006), V(S - pw / 2, 0.08, 0.006), V(-S + pw / 2, 0.08, 0.006)],
         m.sub(K_HAZARD, 2.7, 0.16), (0, 0, 1))
    # emit_sweep: the red strip under the head and down the posts' inner faces
    sw = KMesh(density=60)
    sw.use(KIT)
    sw.qn([V(-S + pw / 2, -0.02, Hh - 0.001), V(S - pw / 2, -0.02, Hh - 0.001), V(S - pw / 2, 0.02, Hh - 0.001), V(-S + pw / 2, 0.02, Hh - 0.001)], K_LED_R, (0, 0, -1))
    for x, s in ((-S + pw / 2 + 0.001, 1), (S - pw / 2 - 0.001, -1)):
        sw.qn([V(x, -0.015, 0.4), V(x, 0.015, 0.4), V(x, 0.015, Hh - 0.1), V(x, -0.015, Hh - 0.1)], K_LED_R, (s, 0, 0))
    bc = KMesh(density=60)
    bc.use(KIT)
    bc.cyl(V(S - 0.02, 0, Hh + 0.34), V(S - 0.02, 0, Hh + 0.44), 0.05, 6, K_LED_R, caps=True, r1=0.035)
    cols = [((x, 0, Hh / 2), (pw, pd, Hh)) for x in (-S, S)]
    socks = [('SOCKET_Sweep', (0, 0, Hh - 0.05)), ('SOCKET_Light', (S - 0.02, 0, Hh + 0.5))]
    return finish(m, name, mats, cols, coll, socks=socks, emits=[('emit_sweep', sw), ('emit_beacon', bc)])


# ---------------------------------------------------------------------------
# cover
# ---------------------------------------------------------------------------

def crate_box(m, c, size, seed, rot=None):
    m.box(c, size, {'-y': P_CRATE, '+y': P_CRATE, '+x': P_CRATE, '-x': P_CRATE, '+z': sub(P_CRATE, 0.1, 0.1, 0.6, 0.6), '-z': P_DARK},
          by_size=False, rot=rot, seed=seed, skip=('-z',))
    R = rot or Matrix.Identity(3)
    m.box(c + R @ V(0, 0, size[2] / 2 + 0.012), (size[0] + 0.04, size[1] + 0.04, 0.025), sub(P_CRATE, 0.0, 0.0, 1.0, 0.12), by_size=False,
          rot=rot, seed=seed + 1)


def crate(mats, coll, stack=False):
    name = 'SM_Depot_CrateStack' if stack else 'SM_Depot_Crate'
    m = KMesh(density=53)
    m.use(PROP)
    crate_box(m, V(0, 0, 0.55), (1.2, 1.0, 1.1), 90)
    cols = [((0, 0, 0.56), (1.24, 1.04, 1.12))]
    if stack:
        crate_box(m, V(0.05, 0.04, 1.125 + 0.45), (1.1, 0.9, 0.9), 92, rot=pk.rot_z(7))
        crate_box(m, V(-0.1, 0.02, 2.06 + 0.25), (0.7, 0.6, 0.5), 94, rot=pk.rot_z(-12))
        cols = [((0, 0, 1.17), (1.24, 1.04, 2.34))]
    return finish(m, name, mats, cols, coll)


def pallet(m, z, seed, rot=None, off=(0, 0)):
    m.box(V(off[0], off[1], z + 0.072), (1.2, 1.0, 0.144),
          {'-y': P_PALLET, '+y': P_PALLET, '+x': P_PALLET, '-x': P_PALLET, '+z': sub(P_PALLET, 0, 0.8, 1, 1), '-z': P_DARK},
          by_size=False, rot=rot, seed=seed, skip=('-z',))


def pallet_stack(mats, coll):
    name = 'SM_Depot_PalletStack'
    m = KMesh(density=53)
    m.use(PROP)
    for k in range(8):
        pallet(m, k * 0.144, 100 + k, rot=pk.rot_z((hsh('pal', k) - 0.5) * 6), off=((hsh('pal', k, 1) - 0.5) * 0.06, (hsh('pal', k, 2) - 0.5) * 0.06))
    return finish(m, name, mats, [((0, 0, 0.58), (1.24, 1.04, 1.16))], coll)


def pallet_wrapped(mats, coll):
    name = 'SM_Depot_PalletWrapped'
    m = KMesh(density=53)
    m.use(PROP)
    pallet(m, 0.0, 110)
    m.box(V(0, 0, 0.144 + 0.62), (1.18, 0.98, 1.24), {'-y': P_WRAP, '+y': P_WRAP, '+x': P_WRAP, '-x': P_WRAP, '+z': P_CARTON, '-z': P_DARK},
          by_size=False, seed=111, skip=('-z',))
    # the film's slack gathered at two top corners
    for sx, sy in ((-1, -1), (1, 1)):
        m.qn([V(sx * 0.59, sy * 0.3, 1.384), V(sx * 0.59, sy * 0.49, 1.384), V(sx * 0.45, sy * 0.49, 1.42)], sub(P_WRAP, 0.8, 0.8, 1, 1), (sx, sy, 1))
    return finish(m, name, mats, [((0, 0, 0.7), (1.22, 1.02, 1.4))], coll)


def charge_cabinet(mats, coll):
    name = 'SM_Depot_ChargeCabinet'
    m = KMesh(density=40)
    m.use(PROP)
    W, D, H = 1.2, 0.6, 1.8
    m.box(V(0, 0, 0.05), (W - 0.04, D - 0.04, 0.1), P_DARK, seed=120, skip=('-z',))
    m.box(V(0, 0, 0.1 + (H - 0.1) / 2), (W, D, H - 0.1), {'-y': P_CAB, '+y': P_CABSIDE, '+x': P_CABSIDE, '-x': P_CABSIDE, '+z': P_CABSIDE, '-z': P_DARK},
          by_size=False, seed=121, skip=('-z',))
    for x in (-0.06, 0.06):
        m.box(V(x, -D / 2 - 0.02, 1.0), (0.025, 0.04, 0.16), P_DARK, seed=int(x * 100) + 122)
    # the conduit up into the dark, a cable bundle out of the top toward the rows
    m.cyl(V(-0.35, 0.05, H), V(-0.35, 0.05, H_WALL - 0.1), 0.04, 6, P_RAIL, caps=False)
    m.box(V(-0.35, 0.05, H + 0.06), (0.14, 0.14, 0.12), P_RAIL, seed=123)
    m.tube([V(0.3, 0.0, H), V(0.32, 0.02, H + 0.25), V(0.3, 0.1, H + 0.45), V(0.28, 0.25, H + 0.55)], 0.035, 5, P_CABLE, caps=True)
    led = KMesh(density=40)
    led.use(PROP)
    for k in range(4):
        led.rect(V(0.06 + k * 0.08, -D / 2 - 0.002, 1.48), V(0.025, 0, 0), V(0, 0, 0.025), P_LED, (0, -1, 0))
    return finish(m, name, mats, [((0, 0, H / 2), (W, D + 0.04, H))], coll, emits=[('emit_led', led)])


def forklift(mats, coll):
    """A counterbalance forklift parked with its forks down (front -Y)."""
    name = 'SM_Depot_Forklift'
    m = KMesh(density=40)
    m.use(PROP)
    W = 1.1
    m.box(V(0, 0.35, 0.55), (W, 1.5, 0.7), {'-y': P_FORK, '+y': P_FORK, '+x': P_FORK, '-x': P_FORK, '+z': P_FORK, '-z': P_DARK}, seed=130, skip=('-z',))
    m.cyl(V(-W / 2, 1.1, 0.75), V(W / 2, 1.1, 0.75), 0.42, 8, P_FORK, caps=True)        # counterweight
    m.box(V(0, 0.55, 0.98), (0.5, 0.45, 0.16), P_DARK, seed=131)                        # the seat
    m.box(V(0, 0.78, 1.25), (0.5, 0.1, 0.45), P_DARK, seed=132)                         # its back
    for x in (-0.48, 0.48):
        for y in (-0.25, 0.95):
            m.box(V(x, y, 1.55), (0.06, 0.06, 1.3), P_DARK, seed=int(x * 10 + y * 7) + 133)
    m.box(V(0, 0.35, 2.2), (1.02, 1.3, 0.05), P_DARK, seed=134)
    m.cyl(V(0, 0.12, 0.9), V(0, 0.05, 1.3), 0.03, 4, P_DARK, caps=False)
    m.cyl(V(0, 0.07, 1.28), V(0, 0.03, 1.34), 0.17, 8, P_DARK, caps=True)
    for x in (-W / 2 + 0.02, W / 2 - 0.02):
        sg = 1 if x > 0 else -1
        for y, r in ((-0.25, 0.28), (1.0, 0.24)):
            m.cyl(V(x, y, r), V(x + sg * 0.2, y, r), r, 8, P_TYRE, caps=True)
    for x in (-0.36, 0.36):
        m.box(V(x, -0.48, 1.15), (0.1, 0.12, 2.3), P_DARK, seed=int(x * 10) + 136)
    m.box(V(0, -0.5, 2.25), (0.82, 0.1, 0.1), P_DARK, seed=137)
    m.box(V(0, -0.56, 0.35), (0.9, 0.06, 0.5), P_FORK, seed=138)
    for x in (-0.28, 0.28):
        m.box(V(x, -0.62, 0.25), (0.12, 0.05, 0.5), P_DARK, seed=int(x * 10) + 139)
        m.box(V(x, -1.18, 0.025), (0.12, 1.1, 0.05), P_DARK, seed=int(x * 10) + 140)
    m.cyl(V(0.3, 0.12, 2.25), V(0.3, 0.12, 2.36), 0.06, 6, sub(P_FORK, 0, 0, 0.3, 0.3), caps=True)   # the beacon, dead
    cols = [((0, 0.45, 1.1), (W + 0.4, 1.9, 2.2)), ((0, -0.5, 1.15), (0.9, 0.2, 2.3)), ((0, -1.1, 0.1), (0.7, 1.2, 0.2))]
    return finish(m, name, mats, cols, coll)


def cable_spool(mats, coll):
    name = 'SM_Depot_CableSpool'
    m = KMesh(density=40)
    m.use(PROP)
    R, Wd = 0.65, 0.9
    for x in (-Wd / 2, Wd / 2 - 0.05):
        m.cyl(V(x, 0, R), V(x + 0.05, 0, R), R, 12, sub(P_SPOOL, 0, 0.9, 1, 1), caps=True, cap_r=P_SPOOL)
    m.cyl(V(-Wd / 2 + 0.05, 0, R), V(Wd / 2 - 0.05, 0, R), 0.48, 12, P_CABLE, caps=False)
    m.tube([V(0.3, -0.42, R + 0.18), V(0.35, -0.62, R - 0.2), V(0.4, -0.7, 0.02), V(0.55, -1.1, 0.02)], 0.022, 4, P_CABLE, caps=True)
    return finish(m, name, mats, [((0, 0, R), (Wd, 2 * R, 2 * R))], coll)


def barrels(mats, coll):
    name = 'SM_Depot_Barrels'
    m = KMesh(density=40)
    m.use(PROP)
    cols = []
    for x, y, rz in ((-0.32, 0.05, 0), (0.3, -0.12, 40), (0.02, 0.5, 100)):
        c = V(x, y, 0)
        m.cyl(c, c + V(0, 0, 0.88), 0.29, 10, P_BARREL, caps=True, cap_r=P_BTOP, phase=math.radians(rz))
        cols.append(((x, y, 0.44), (0.58, 0.58, 0.88)))
    m.box(V(0.02, 0.5, 0.895), (0.3, 0.22, 0.03), P_RUBBER, rot=pk.rot_z(20), seed=150)   # a rag folded on a lid
    return finish(m, name, mats, cols, coll)


# ---------------------------------------------------------------------------
# locker room
# ---------------------------------------------------------------------------

def partition(mats, coll, door=False):
    name = 'SM_Depot_Partition_2_Door' if door else 'SM_Depot_Partition_2'
    m = KMesh(density=40)
    m.use(KIT)
    W, H, T = 2.0, 3.0, 0.15
    spans = [(-1.0, -0.5), (0.5, 1.0)] if door else [(-1.0, 1.0)]
    for s in (-1, 1):
        y = s * T / 2
        for a, b in spans:
            m.trect(V(0, y, 0), V(1, 0, 0), V(0, 0, 1), a, b, 0, H, K_BLOCK, 1.6, 1.6, (0, s, 0), cell=1.5)
        if door:
            m.trect(V(0, y, 0), V(1, 0, 0), V(0, 0, 1), -0.5, 0.5, 2.1, H, K_BLOCK, 1.6, 1.6, (0, s, 0), cell=1.5)
    for x, s in ((-1.0, -1), (1.0, 1)):
        m.qn([V(x, -T / 2, 0), V(x, T / 2, 0), V(x, T / 2, H), V(x, -T / 2, H)], m.sub(K_CONC, T, H), (s, 0, 0))
    m.qn([V(-1, -T / 2, H), V(1, -T / 2, H), V(1, T / 2, H), V(-1, T / 2, H)], m.sub(K_CONC, W, T), (0, 0, 1))
    cols = [((0, 0, H / 2), (W, T, H))]
    if door:
        for x, s in ((-0.5, 1), (0.5, -1)):
            m.qn([V(x, -T / 2, 0), V(x, T / 2, 0), V(x, T / 2, 2.1), V(x, -T / 2, 2.1)], m.sub(K_CONC, T, 2.1), (s, 0, 0))
        m.qn([V(-0.5, -T / 2, 2.1), V(0.5, -T / 2, 2.1), V(0.5, T / 2, 2.1), V(-0.5, T / 2, 2.1)], m.sub(K_CONC, 1.0, T), (0, 0, -1))
        m.box(V(0, -T / 2 - 0.008, 2.35), (0.96, 0.015, 0.16), {'-y': K_PLATE_L, '+y': K_DARK, '+x': K_DARK, '-x': K_DARK, '+z': K_DARK, '-z': K_DARK},
              by_size=False, seed=160, skip=('+y',))
        cols = [((-0.75, 0, H / 2), (0.5, T, H)), ((0.75, 0, H / 2), (0.5, T, H)), ((0, 0, (2.1 + H) / 2), (1.0, T, H - 2.1))]
    return finish(m, name, mats, cols, coll)


LOCK_W, LOCK_D, LOCK_H = 0.4, 0.5, 1.82


def locker_bank(mats, coll, open_slot=None):
    name = 'SM_Depot_LockerBank_Open' if open_slot is not None else 'SM_Depot_LockerBank'
    m = KMesh(density=35)
    m.use(PROP)
    n = 6
    W = n * LOCK_W
    z0 = 0.12
    m.box(V(0, 0.02, z0 / 2), (W, LOCK_D - 0.04, z0), P_DARK, seed=170, skip=('-z', '+y'))
    m.box(V(0, 0.01, z0 + LOCK_H / 2), (W, LOCK_D - 0.02, LOCK_H), P_LOCKSIDE, seed=171, skip=('-y', '-z', '+y'))
    ya, yb = -LOCK_D / 2, LOCK_D / 2
    zt = z0 + LOCK_H
    m.qn([V(-W / 2, ya, zt), V(W / 2, ya, zt), V(W / 2, yb, zt + 0.14), V(-W / 2, yb, zt + 0.14)], P_LOCKSIDE, (0, -1, 1))
    for x, s in ((-W / 2, -1), (W / 2, 1)):
        m.qn([V(x, ya, zt), V(x, yb, zt), V(x, yb, zt + 0.14)], P_LOCKSIDE, (s, 0, 0))
    doors = [P_LOCKER, P_LOCKER_B, P_LOCKER, P_LOCKER, P_LOCKER_B, P_LOCKER]
    yi, yk = ya + 0.02, yb - 0.02
    for k in range(n):
        xa = -W / 2 + k * LOCK_W
        xb = xa + LOCK_W
        if k == open_slot:
            # the open locker: its back, sides, floor and roof, a shelf at 1.5 m, a hook, a drawing
            m.qn([V(xa + 0.01, yk, z0), V(xb - 0.01, yk, z0), V(xb - 0.01, yk, zt - 0.02), V(xa + 0.01, yk, zt - 0.02)], P_LOCKSIDE, (0, -1, 0))
            for x, s in ((xa + 0.01, 1), (xb - 0.01, -1)):
                m.qn([V(x, yi, z0), V(x, yk, z0), V(x, yk, zt - 0.02), V(x, yi, zt - 0.02)], P_LOCKSIDE, (s, 0, 0))
            m.qn([V(xa + 0.01, yi, z0 + 0.005), V(xb - 0.01, yi, z0 + 0.005), V(xb - 0.01, yk, z0 + 0.005), V(xa + 0.01, yk, z0 + 0.005)], P_DARK, (0, 0, 1))
            m.qn([V(xa + 0.01, yi, zt - 0.02), V(xb - 0.01, yi, zt - 0.02), V(xb - 0.01, yk, zt - 0.02), V(xa + 0.01, yk, zt - 0.02)], P_LOCKSIDE, (0, 0, -1))
            m.box(V(xa + LOCK_W / 2, 0.0, 1.5), (LOCK_W - 0.02, LOCK_D - 0.06, 0.02), P_LOCKSIDE, seed=172)
            m.box(V(xa + LOCK_W / 2, yk - 0.03, 1.35), (0.02, 0.05, 0.02), P_RAIL, seed=173)
            m.rect(V(xa + 0.08, yk - 0.005, 0.95), V(0.24, 0, 0), V(0, 0, 0.3), P_DRAW, (0, -1, 0))
            # his work jumper, folded on the locker's floor
            m.box(V(xa + LOCK_W / 2, 0.02, z0 + 0.06), (0.3, 0.3, 0.1), sub(P_SUIT, 0.1, 0.4, 0.4, 0.6), rot=pk.rot_z(6), seed=174)
            continue
        m.qn([V(xa + 0.008, ya - 0.004, z0 + 0.01), V(xb - 0.008, ya - 0.004, z0 + 0.01), V(xb - 0.008, ya - 0.004, zt - 0.01), V(xa + 0.008, ya - 0.004, zt - 0.01)],
             doors[k], (0, -1, 0))
    # the dark frame between the doors
    for k in range(n + 1):
        x = -W / 2 + k * LOCK_W
        m.qn([V(x - 0.008, ya - 0.002, z0), V(x + 0.008, ya - 0.002, z0), V(x + 0.008, ya - 0.002, zt), V(x - 0.008, ya - 0.002, zt)], P_DARK, (0, -1, 0))
    for z in (z0, zt - 0.01):
        m.qn([V(-W / 2, ya - 0.002, z), V(W / 2, ya - 0.002, z), V(W / 2, ya - 0.002, z + 0.01), V(-W / 2, ya - 0.002, z + 0.01)], P_DARK, (0, -1, 0))
    hh = zt + 0.14
    cols = [((0, 0, hh / 2), (W, LOCK_D, hh))]
    if open_slot is not None:
        xa = -W / 2 + open_slot * LOCK_W
        xb = xa + LOCK_W
        cols = [(((-W / 2 + xa) / 2, 0, hh / 2), (xa + W / 2, LOCK_D, hh)),
                (((xb + W / 2) / 2, 0, hh / 2), (W / 2 - xb, LOCK_D, hh)),
                ((xa + LOCK_W / 2, 0.06, hh / 2), (LOCK_W, LOCK_D - 0.12, hh))]
    return finish(m, name, mats, cols, coll)


def locker_door(mats, coll):
    """Peter's locker door: pivot on the hinge, the leaf along +X, its face toward -Y."""
    name = 'SM_Depot_LockerDoor'
    m = KMesh(density=35)
    m.use(PROP)
    w = LOCK_W - 0.016
    z0, z1 = 0.13, 0.12 + LOCK_H - 0.01
    m.box(V(w / 2, -0.008, (z0 + z1) / 2), (w, 0.012, z1 - z0),
          {'-y': P_LOCKER_P, '+y': P_LOCKSIDE, '+x': P_LOCKSIDE, '-x': P_LOCKSIDE, '+z': P_LOCKSIDE, '-z': P_LOCKSIDE}, by_size=False, seed=180)
    # his name on tape at eye height, June's stickers under it
    m.qn([V(0.03, -0.0155, 1.475), V(w - 0.03, -0.0155, 1.488), V(w - 0.03, -0.0155, 1.628), V(0.03, -0.0155, 1.615)], P_TAPE, (0, -1, 0))
    m.qn([V(0.05, -0.0155, 1.25), V(0.23, -0.0155, 1.235), V(0.245, -0.0155, 1.415), V(0.065, -0.0155, 1.43)], P_STICKERS, (0, -1, 0))
    # the handle and the hasp (no padlock)
    m.box(V(w - 0.04, -0.03, 1.0), (0.025, 0.03, 0.12), P_RAIL, seed=181)
    m.box(V(w - 0.02, -0.03, 1.12), (0.02, 0.02, 0.05), P_RAIL, rot=pk.rot_xyz(y=20), seed=182)
    return finish(m, name, mats, [((w / 2, -0.008, (z0 + z1) / 2), (w, 0.02, z1 - z0))], coll)


def peter_note(mats, coll):
    name = 'SM_PeterNote'
    m = KMesh(density=300)
    m.use(PROP)
    w, d, h = 0.1, 0.07, 0.025
    # folded once, standing like a tent: two leaves meeting at the fold along X (the writing outside, -Y)
    m.qn([V(-w / 2, -d / 2, 0), V(w / 2, -d / 2, 0), V(w / 2, 0, h), V(-w / 2, 0, h)], sub(P_NOTE, 0, 0, 1, 0.5), (0, -1, 2))
    m.qn([V(-w / 2, 0, h), V(w / 2, 0, h), V(w / 2, d / 2, 0), V(-w / 2, d / 2, 0)], sub(P_NOTE, 0, 0.5, 1, 1), (0, 1, 2))
    m.qn([V(-w / 2, -d / 2 + 0.001, 0.0005), V(w / 2, -d / 2 + 0.001, 0.0005), V(w / 2, 0, h - 0.001), V(-w / 2, 0, h - 0.001)], sub(P_NOTE, 0.2, 0.2, 0.3, 0.3), (0, 1, -2))
    m.qn([V(-w / 2, 0, h - 0.001), V(w / 2, 0, h - 0.001), V(w / 2, d / 2 - 0.001, 0.0005), V(-w / 2, d / 2 - 0.001, 0.0005)], sub(P_NOTE, 0.2, 0.2, 0.3, 0.3), (0, -1, -2))
    return finish(m, name, mats, [], coll)


def bench(mats, coll):
    name = 'SM_Depot_Bench'
    m = KMesh(density=60)
    m.use(PROP)
    L = 1.8
    for y in (-0.11, 0.0, 0.11):
        m.box(V(0, y, 0.44), (L, 0.1, 0.03), P_WOOD, seed=int(y * 100) + 190)
    for x in (-0.75, 0.75):
        for y in (-0.13, 0.13):
            m.box(V(x, y, 0.21), (0.035, 0.035, 0.42), P_BENCHLEG, seed=int(x * 10 + y * 50) + 191, skip=('-z',))
        m.box(V(x, 0, 0.41), (0.04, 0.32, 0.03), P_BENCHLEG, seed=int(x * 10) + 192)
    return finish(m, name, mats, [((0, 0, 0.23), (L, 0.34, 0.46))], coll)


# ---------------------------------------------------------------------------
# shipping office
# ---------------------------------------------------------------------------

OFF_H = 2.7


def office_wall(mats, coll, door=False):
    name = 'SM_Depot_OfficeWall_Door' if door else 'SM_Depot_OfficeWall_2'
    m = KMesh(density=40)
    m.use(PROP)
    W, T = 2.0, 0.08
    dz = 1.0
    hx0, hx1, hz = -0.9, 0.0, 2.1
    spans = [(-1.0, hx0), (hx1, 1.0)] if door else [(-1.0, 1.0)]
    for a, b in spans:
        m.box(V((a + b) / 2, 0, dz / 2), (b - a, T, dz), {'-y': P_PANEL, '+y': P_PANEL, '+x': P_ALU, '-x': P_ALU, '+z': P_ALU, '-z': P_DARK},
              by_size=True, seed=int(a * 10) + 200, skip=('-z',))
        m.box(V((a + b) / 2, 0, dz + 0.03), (b - a, T + 0.01, 0.06), P_ALU, seed=int(a * 10) + 201)
        m.use(CUT)
        for s in (-1, 1):
            m.trect(V(0, s * 0.004, 0), V(1, 0, 0), V(0, 0, 1), a + 0.03, b - 0.03, dz + 0.06, OFF_H - 0.08, C_GLASS, 1.6, 1.6, (0, s, 0))
        m.use(PROP)
    if door:
        m.use(CUT)
        for s in (-1, 1):
            m.trect(V(0, s * 0.004, 0), V(1, 0, 0), V(0, 0, 1), hx0 + 0.03, hx1 - 0.03, hz + 0.06, OFF_H - 0.08, C_GLASS, 1.6, 1.6, (0, s, 0))
        m.use(PROP)
        m.box(V((hx0 + hx1) / 2, 0, hz + 0.03), (hx1 - hx0, T + 0.01, 0.06), P_ALU, seed=205)
        m.use(KIT)
        m.box(V(0.5, -T / 2 - 0.006, 1.75), (0.62, 0.01, 0.11), {'-y': K_PLATE_O, '+y': K_DARK, '+x': K_DARK, '-x': K_DARK, '+z': K_DARK, '-z': K_DARK},
              by_size=False, seed=206, skip=('+y',))
        m.use(PROP)
    posts = [-1.0, 1.0] + ([hx0, hx1] if door else [0.0])
    for x in posts:
        m.box(V(x, 0, OFF_H / 2), (0.05, T + 0.02, OFF_H), P_ALU, seed=int(x * 10) + 207)
    m.box(V(0, 0, OFF_H - 0.03), (W, T + 0.02, 0.06), P_ALU, seed=208)
    cols = [((0, 0, OFF_H / 2), (W, T + 0.04, OFF_H))]
    if door:
        cols = [((-0.95, 0, OFF_H / 2), (0.1, T + 0.04, OFF_H)), ((0.5, 0, OFF_H / 2), (1.0, T + 0.04, OFF_H)),
                (((hx0 + hx1) / 2, 0, (hz + OFF_H) / 2), (hx1 - hx0, T + 0.04, OFF_H - hz))]
    return finish(m, name, mats, cols, coll)


def office_door(mats, coll):
    """The office door leaf: pivot on its hinge, the leaf along +X (0.88 m), half-glazed."""
    name = 'SM_Depot_OfficeDoor'
    m = KMesh(density=40)
    m.use(PROP)
    w, t = 0.88, 0.04
    m.box(V(w / 2, 0, 0.55), (w, t, 1.1), {'-y': P_OFFDOOR, '+y': P_OFFDOOR, '+x': P_ALU, '-x': P_ALU, '+z': P_ALU, '-z': P_DARK}, by_size=False, seed=210, skip=('-z',))
    for x in (0.03, w - 0.03):
        m.box(V(x, 0, 1.6), (0.06, t, 1.0), P_ALU, seed=int(x * 10) + 211)
    m.box(V(w / 2, 0, 2.08), (w, t, 0.04), P_ALU, seed=212)
    m.use(CUT)
    for s in (-1, 1):
        m.trect(V(0, s * 0.006, 0), V(1, 0, 0), V(0, 0, 1), 0.06, w - 0.06, 1.1, 2.06, C_GLASS, 1.6, 1.6, (0, s, 0))
    m.use(PROP)
    for s in (-1, 1):
        m.box(V(w - 0.09, s * 0.04, 1.02), (0.12, 0.02, 0.025), P_ALU, seed=213 + s)
    return finish(m, name, mats, [((w / 2, 0, 1.05), (w, 0.06, 2.1))], coll)


def office_desk(mats, coll):
    name = 'SM_Depot_OfficeDesk'
    m = KMesh(density=60)
    m.use(PROP)
    W, D, H = 1.5, 0.75, 0.75
    m.box(V(0, 0, H - 0.015), (W, D, 0.03), {'+z': P_DESK, '-z': P_DARK, '-y': P_ALU, '+y': P_ALU, '+x': P_ALU, '-x': P_ALU}, by_size=False, seed=220)
    m.box(V(0.48, 0, (H - 0.03) / 2), (0.45, D - 0.05, H - 0.03), {'-y': P_FILE, '+y': P_CABSIDE, '+x': P_CABSIDE, '-x': P_CABSIDE, '+z': P_CABSIDE, '-z': P_DARK},
          by_size=True, seed=221, skip=('-z',))
    for x in (-0.7, -0.26):
        for y in (-0.33, 0.33):
            m.box(V(x, y, (H - 0.03) / 2), (0.04, 0.04, H - 0.03), P_BENCHLEG, seed=int(x * 10 + y * 10) + 222, skip=('-z',))
    m.box(V(-0.48, 0.34, 0.45), (0.46, 0.02, 0.5), P_CABSIDE, seed=223)
    # on it: a desk phone, an in-tray of paper, a mug, a spike of dockets
    m.box(V(-0.55, 0.15, H + 0.04), (0.2, 0.22, 0.08), P_MUG, seed=224)
    m.box(V(-0.55, 0.06, H + 0.09), (0.2, 0.05, 0.04), P_DARK, rot=pk.rot_xyz(x=-10), seed=225)
    m.box(V(0.5, 0.18, H + 0.04), (0.34, 0.26, 0.08), {'-y': P_TRAYPAPER, '+y': P_TRAYPAPER, '+x': P_TRAYPAPER, '-x': P_TRAYPAPER, '+z': P_PAPER, '-z': P_DARK},
          by_size=False, seed=226)
    m.cyl(V(0.2, 0.25, H), V(0.2, 0.25, H + 0.1), 0.04, 6, P_MUG, caps=True)
    m.cyl(V(-0.25, 0.28, H), V(-0.25, 0.28, H + 0.14), 0.003, 3, P_RAIL, caps=False)
    m.box(V(-0.25, 0.28, H + 0.07), (0.08, 0.06, 0.05), P_PAPER, seed=227)
    return finish(m, name, mats, [((0, 0, H / 2), (W, D, H))], coll)


def filing_cabinet(mats, coll):
    name = 'SM_Depot_FilingCabinet'
    m = KMesh(density=60)
    m.use(PROP)
    W, D, H = 0.47, 0.62, 1.32
    m.box(V(0, 0, H / 2), (W, D, H), {'-y': P_FILE, '+y': P_CABSIDE, '+x': P_CABSIDE, '-x': P_CABSIDE, '+z': P_CABSIDE, '-z': P_DARK}, by_size=False, seed=230, skip=('-z',))
    # the second drawer pulled out 0.3 m and left like that
    z0, z1 = H * 0.5, H * 0.74
    m.box(V(0, -D / 2 - 0.15, (z0 + z1) / 2), (W - 0.02, 0.3, z1 - z0 - 0.01),
          {'-y': sub(P_FILE, 0, 0.5, 1, 0.74), '+y': P_DARK, '+x': P_CABSIDE, '-x': P_CABSIDE, '+z': P_TRAYPAPER, '-z': P_CABSIDE}, by_size=False, seed=231)
    return finish(m, name, mats, [((0, 0, H / 2), (W, D, H)), ((0, -D / 2 - 0.15, (z0 + z1) / 2), (W, 0.3, z1 - z0))], coll)


def office_chair(mats, coll):
    name = 'SM_Depot_OfficeChair'
    m = KMesh(density=60)
    m.use(PROP)
    for k in range(5):
        a = 2 * math.pi * k / 5
        m.box(V(0.16 * math.cos(a), 0.16 * math.sin(a), 0.06), (0.32, 0.04, 0.03), P_DARK, rot=pk.rot_z(math.degrees(a)), seed=240 + k)
    m.cyl(V(0, 0, 0.06), V(0, 0, 0.42), 0.025, 6, P_RAIL, caps=False)
    m.box(V(0, 0, 0.46), (0.46, 0.44, 0.08), P_CHAIR, seed=246)
    m.box(V(0, 0.22, 0.78), (0.42, 0.06, 0.48), P_CHAIR, rot=pk.rot_xyz(x=-8), seed=247)
    m.box(V(0, 0.24, 0.5), (0.05, 0.04, 0.2), P_DARK, seed=248)
    return finish(m, name, mats, [((0, 0, 0.5), (0.5, 0.5, 1.0))], coll)


def desk_lamp(mats, coll):
    name = 'SM_Depot_DeskLamp'
    m = KMesh(density=200)
    m.use(PROP)
    m.cyl(V(0, 0, 0), V(0, 0, 0.025), 0.08, 8, P_SHADE, caps=True)
    a0, a1, a2 = V(0, 0.02, 0.025), V(0.02, -0.05, 0.3), V(0.0, -0.22, 0.42)
    m.cyl(a0, a1, 0.008, 4, P_BENCHLEG, caps=False)
    m.cyl(a1, a2, 0.008, 4, P_BENCHLEG, caps=False)
    sc = a2 + V(0, -0.03, -0.04)
    m.cyl(sc + V(0, 0.03, 0.05), sc + V(0, -0.02, -0.05), 0.03, 8, P_SHADE, caps=True, r1=0.075)
    e = KMesh(density=200)
    e.use(PROP)
    e.cyl(sc + V(0, -0.015, -0.035), sc + V(0, -0.02, -0.048), 0.055, 8, P_BULB, caps=True)
    return finish(m, name, mats, [], coll, socks=[('SOCKET_Light', tuple(sc + V(0, -0.03, -0.12)))], emits=[('emit_lamp', e)])


def manifests(mats, coll):
    """The manifests on the desk: a ring binder lying open, the clipboard beside it."""
    name = 'SM_Manifests'
    m = KMesh(density=300)
    m.use(PROP)
    bw, bd = 0.3, 0.32
    for s in (-1, 1):
        cx = s * (bw / 2 + 0.012)
        m.box(V(cx, 0, 0.002), (bw, bd, 0.004), P_BINDER, by_size=False, seed=250 + s)
        th = 0.016 * (1.4 if s > 0 else 0.6)
        m.box(V(cx, 0, 0.004 + th / 2), (bw - 0.02, bd - 0.02, th),
              {'+z': P_PAPER, '-z': P_PAPER, '+x': P_TRAYPAPER, '-x': P_TRAYPAPER, '+y': P_TRAYPAPER, '-y': P_TRAYPAPER}, by_size=False, seed=252 + s)
    m.box(V(0, 0, 0.004), (0.024, bd, 0.008), P_BINDER, seed=254)
    for y in (-0.08, 0.0, 0.08):
        m.cyl(V(-0.01, y, 0.016), V(0.01, y, 0.016), 0.012, 6, P_RAIL, caps=False)
    R = pk.rot_z(-14)
    c = V(0.52, 0.02, 0.003)
    m.box(c, (0.23, 0.32, 0.006), {'+z': P_PAPER, '-z': P_CLIP, '+x': P_CLIP, '-x': P_CLIP, '+y': P_CLIP, '-y': P_CLIP}, rot=R, by_size=False, seed=255)
    m.box(c + R @ V(0, 0.15, 0.008), (0.09, 0.03, 0.012), P_RAIL, rot=R, seed=256)
    return finish(m, name, mats, [], coll)


# ---------------------------------------------------------------------------
# lights, signs, doors, the reader
# ---------------------------------------------------------------------------

def high_bay(mats, coll):
    name = 'SM_Depot_HighBay'
    m = KMesh(density=60)
    m.use(KIT)
    drop = 1.6
    m.box(V(0, 0, -0.03), (0.16, 0.16, 0.06), K_LAMP, seed=260, skip=('+z',))
    m.cyl(V(0, 0, -0.06), V(0, 0, -drop + 0.3), 0.012, 4, K_GALV, caps=False)
    m.cyl(V(0, 0, -drop + 0.3), V(0, 0, -drop + 0.12), 0.09, 8, K_LAMP, caps=True)
    m.cyl(V(0, 0, -drop + 0.12), V(0, 0, -drop), 0.12, 8, K_LAMP, caps=False, r1=0.26)
    e = KMesh(density=60)
    e.use(KIT)
    e.cyl(V(0, 0, -drop + 0.05), V(0, 0, -drop + 0.01), 0.18, 8, K_LENS, caps=True, r1=0.22)
    return finish(m, name, mats, [], coll, socks=[('SOCKET_Light', (0, 0, -drop - 0.15))], emits=[('emit_lamp', e)])


def bay_lamp(mats, coll):
    name = 'SM_Depot_BayLamp'
    m = KMesh(density=60)
    m.use(KIT)
    m.box(V(0, -0.01, 0), (0.18, 0.02, 0.26), K_LAMP, seed=270, skip=('+y',))
    m.box(V(0, -0.22, 0.02), (0.05, 0.42, 0.05), K_LAMP, seed=271)
    R = Matrix.Rotation(math.radians(-40), 3, 'X')
    hc = V(0, -0.48, -0.02)
    m.box(hc, (0.42, 0.14, 0.32), K_LAMP, rot=R, seed=272, skip=('-y',))
    e = KMesh(density=60)
    e.use(KIT)
    f = hc + R @ V(0, -0.072, 0)
    U, Vv = R @ V(0.19, 0, 0), R @ V(0, 0, 0.14)
    e.qn([f - U - Vv, f + U - Vv, f + U + Vv, f - U + Vv], K_LENS, R @ V(0, -1, 0))
    return finish(m, name, mats, [], coll, socks=[('SOCKET_Light', tuple(hc + R @ V(0, -0.3, 0)))], emits=[('emit_lamp', e)])


def exit_sign(mats, coll):
    name = 'SM_Depot_ExitSign'
    m = KMesh(density=80)
    m.use(KIT)
    m.box(V(0, -0.05, 0), (0.42, 0.1, 0.2), K_LAMP, seed=280, skip=('+y', '-y'))
    m.qn([V(-0.21, -0.1, -0.1), V(0.21, -0.1, -0.1), V(0.21, -0.1, -0.085), V(-0.21, -0.1, -0.085)], K_LAMP, (0, -1, 0))
    m.qn([V(-0.21, -0.1, 0.085), V(0.21, -0.1, 0.085), V(0.21, -0.1, 0.1), V(-0.21, -0.1, 0.1)], K_LAMP, (0, -1, 0))
    e = KMesh(density=80)
    e.use(KIT)
    e.rect(V(-0.2, -0.101, -0.085), V(0.4, 0, 0), V(0, 0, 0.17), K_EXIT, (0, -1, 0))
    return finish(m, name, mats, [], coll, socks=[('SOCKET_Light', (0, -0.3, -0.05))], emits=[('emit_sign', e)])


def badge_reader(mats, coll):
    name = 'SM_Depot_BadgeReader'
    m = KMesh(density=200)
    m.use(KIT)
    m.box(V(0, -0.02, 0), (0.09, 0.04, 0.14), {'-y': K_READER, '+y': K_DARK, '+x': K_DARK, '-x': K_DARK, '+z': K_DARK, '-z': K_DARK}, by_size=False, seed=290, skip=('+y',))
    m.cyl(V(0, -0.01, -0.07), V(0, -0.01, -0.4), 0.008, 4, K_GALV, caps=False)
    e = KMesh(density=200)
    e.use(KIT)
    e.rect(V(-0.01, -0.0405, 0.05), V(0.02, 0, 0), V(0, 0, 0.012), K_LED_R, (0, -1, 0))
    return finish(m, name, mats, [], coll, socks=[('SOCKET_Light', (0, -0.1, 0.05))], emits=[('emit_led', e)])


def side_door(mats, coll):
    """The side door's leaf: pivot on the hinge (the leaf along +X), the push bar on its inside (-Y)."""
    name = 'SM_Depot_SideDoor'
    m = KMesh(density=30)
    m.use(KIT)
    w, h, t = 1.0, 2.1, 0.05
    m.box(V(w / 2, 0, h / 2), (w - 0.01, t, h - 0.01), {'-y': K_DOOR, '+y': K_DOOR, '+x': K_STEEL, '-x': K_STEEL, '+z': K_STEEL, '-z': K_STEEL}, by_size=False, seed=300)
    m.box(V(w / 2, -t / 2 - 0.05, 1.0), (0.8, 0.04, 0.06), K_GALV, seed=301)
    for x in (0.15, 0.85):
        m.box(V(x, -t / 2 - 0.03, 1.0), (0.05, 0.05, 0.1), K_GALV, seed=int(x * 10) + 302)
    m.box(V(0.25, -t / 2 - 0.04, h - 0.12), (0.4, 0.05, 0.05), K_DARK, seed=304)
    return finish(m, name, mats, [((w / 2, 0, h / 2), (w, t + 0.02, h))], coll)


# ---------------------------------------------------------------------------
# paint on the floor and walls (cutout decals)
# ---------------------------------------------------------------------------

def decal_floor(mats, coll, name, r, L, Wd, tile=None):
    m = KMesh(density=40)
    m.use(CUT)
    z = 0.008
    if tile:
        m.trect(V(0, 0, z), V(1, 0, 0), V(0, 1, 0), -L / 2, L / 2, -Wd / 2, Wd / 2, r, tile[0], tile[1], (0, 0, 1))
    else:
        m.qn([V(-L / 2, -Wd / 2, z), V(L / 2, -Wd / 2, z), V(L / 2, Wd / 2, z), V(-L / 2, Wd / 2, z)], r, (0, 0, 1))
    return finish(m, name, mats, [], coll)


def decal_lane(mats, coll):
    name = 'SM_Depot_Decal_Lane'
    m = KMesh(density=40)
    m.use(CUT)
    for y in (-0.7, 0.7):
        m.trect(V(0, y, 0.008), V(1, 0, 0), V(0, 1, 0), -3, 3, -0.05, 0.05, C_LANE, 1.6, 0.1, (0, 0, 1))
    return finish(m, name, mats, [], coll)


def decal_seep(mats, coll):
    name = 'SM_Depot_Decal_Seep'
    m = KMesh(density=40)
    m.use(CUT)
    m.qn([V(-0.6, -0.012, 0), V(0.6, -0.012, 0), V(0.6, -0.012, 3.0), V(-0.6, -0.012, 3.0)], C_SEEP, (0, -1, 0))
    return finish(m, name, mats, [], coll)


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


BUILDERS = {
    'SM_Depot_Floor_6': lambda M, C: floor6(M, C),
    'SM_Depot_Wall_6': lambda M, C: wall6(M, C, 'plain'),
    'SM_Depot_Wall_6_Window': lambda M, C: wall6(M, C, 'window'),
    'SM_Depot_Wall_6_Door': lambda M, C: wall6(M, C, 'door'),
    'SM_Depot_Wall_6_Roller': lambda M, C: wall6(M, C, 'roller'),
    'SM_Depot_RoofBay_6': lambda M, C: roof_bay(M, C),
    'SM_Depot_RoofBay_6_Duct': lambda M, C: roof_bay(M, C, duct=True),
    'SM_Depot_Fence_3': lambda M, C: fence3(M, C),
    'SM_Depot_Fence_3_Sign': lambda M, C: fence3(M, C, sign=True),
    'SM_Depot_Sign_Depot9': lambda M, C: sign_depot9(M, C),
    'SM_Depot_SuitRail': lambda M, C: suit_rail(M, C, 'full'),
    'SM_Depot_SuitRail_Sparse': lambda M, C: suit_rail(M, C, 'sparse'),
    'SM_Depot_SuitRail_Kids': lambda M, C: suit_rail(M, C, 'kids'),
    'SM_Depot_SuitRail_Far': lambda M, C: suit_rail_far(M, C),
    'SM_Depot_SuitRail_Nook': lambda M, C: suit_rail(M, C, 'nook'),
    'SM_Depot_SuitRail_Bare': lambda M, C: suit_rail(M, C, 'bare'),
    'SM_Depot_HungSuit': lambda M, C: hung_suit(M, C),
    'SM_Depot_HungSuit_Hands': lambda M, C: hung_suit_hands(M, C),
    'SM_Depot_HungSuit_Legs': lambda M, C: hung_suit_legs(M, C),
    'SM_Depot_ScannerGate': lambda M, C: scanner_gate(M, C),
    'SM_Depot_Crate': lambda M, C: crate(M, C),
    'SM_Depot_CrateStack': lambda M, C: crate(M, C, stack=True),
    'SM_Depot_PalletStack': lambda M, C: pallet_stack(M, C),
    'SM_Depot_PalletWrapped': lambda M, C: pallet_wrapped(M, C),
    'SM_Depot_ChargeCabinet': lambda M, C: charge_cabinet(M, C),
    'SM_Depot_Forklift': lambda M, C: forklift(M, C),
    'SM_Depot_CableSpool': lambda M, C: cable_spool(M, C),
    'SM_Depot_Barrels': lambda M, C: barrels(M, C),
    'SM_Depot_Partition_2': lambda M, C: partition(M, C),
    'SM_Depot_Partition_2_Door': lambda M, C: partition(M, C, door=True),
    'SM_Depot_LockerBank': lambda M, C: locker_bank(M, C),
    'SM_Depot_LockerBank_Open': lambda M, C: locker_bank(M, C, open_slot=2),
    'SM_Depot_LockerDoor': lambda M, C: locker_door(M, C),
    'SM_PeterNote': lambda M, C: peter_note(M, C),
    'SM_Depot_Bench': lambda M, C: bench(M, C),
    'SM_Depot_OfficeWall_2': lambda M, C: office_wall(M, C),
    'SM_Depot_OfficeWall_Door': lambda M, C: office_wall(M, C, door=True),
    'SM_Depot_OfficeDoor': lambda M, C: office_door(M, C),
    'SM_Depot_OfficeDesk': lambda M, C: office_desk(M, C),
    'SM_Depot_FilingCabinet': lambda M, C: filing_cabinet(M, C),
    'SM_Depot_OfficeChair': lambda M, C: office_chair(M, C),
    'SM_Depot_DeskLamp': lambda M, C: desk_lamp(M, C),
    'SM_Manifests': lambda M, C: manifests(M, C),
    'SM_Depot_HighBay': lambda M, C: high_bay(M, C),
    'SM_Depot_BayLamp': lambda M, C: bay_lamp(M, C),
    'SM_Depot_ExitSign': lambda M, C: exit_sign(M, C),
    'SM_Depot_BadgeReader': lambda M, C: badge_reader(M, C),
    'SM_Depot_SideDoor': lambda M, C: side_door(M, C),
    'SM_Depot_Decal_Lane': lambda M, C: decal_lane(M, C),
    'SM_Depot_Decal_Hatch': lambda M, C: decal_floor(M, C, 'SM_Depot_Decal_Hatch', C_HATCH, 3.0, 3.0, tile=(1.6, 1.2)),
    'SM_Depot_Decal_Oil': lambda M, C: decal_floor(M, C, 'SM_Depot_Decal_Oil', C_OIL, 1.6, 1.6),
    'SM_Depot_Decal_Tyre': lambda M, C: decal_floor(M, C, 'SM_Depot_Decal_Tyre', C_TYRE, 2.4, 2.4),
    'SM_Depot_Drain': lambda M, C: decal_floor(M, C, 'SM_Depot_Drain', C_DRAIN, 0.8, 0.8),
    'SM_Depot_Decal_Scuff': lambda M, C: decal_floor(M, C, 'SM_Depot_Decal_Scuff', C_SCUFF, 1.6, 1.6),
    'SM_Depot_Decal_Seep': lambda M, C: decal_seep(M, C),
}

# AO per piece: (distance, strength, lift, planes) or None (flat white). planes: the floor under it.
FLOOR = ((0.0, 1),)
_WALL = (1.0, 0.9, 0.2, FLOOR)
_PROP = (0.4, 0.8, 0.25, FLOOR)
AO = {
    'SM_Depot_Floor_6': None, 'SM_Depot_Wall_6': _WALL, 'SM_Depot_Wall_6_Window': _WALL, 'SM_Depot_Wall_6_Door': _WALL,
    'SM_Depot_Wall_6_Roller': _WALL, 'SM_Depot_RoofBay_6': (0.8, 0.7, 0.3, ()), 'SM_Depot_RoofBay_6_Duct': (0.8, 0.7, 0.3, ()),
    'SM_Depot_Fence_3': (0.3, 0.6, 0.4, FLOOR), 'SM_Depot_Fence_3_Sign': (0.3, 0.6, 0.4, FLOOR), 'SM_Depot_Sign_Depot9': None,
    'SM_Depot_SuitRail': (0.35, 0.8, 0.25, FLOOR), 'SM_Depot_SuitRail_Sparse': (0.35, 0.8, 0.25, FLOOR),
    'SM_Depot_SuitRail_Kids': (0.35, 0.8, 0.25, FLOOR), 'SM_Depot_SuitRail_Far': None,
    'SM_Depot_SuitRail_Nook': (0.35, 0.8, 0.25, FLOOR), 'SM_Depot_SuitRail_Bare': (0.35, 0.8, 0.25, FLOOR),
    'SM_Depot_HungSuit': (0.35, 0.8, 0.25, FLOOR), 'SM_Depot_HungSuit_Hands': (0.1, 0.6, 0.35, ()), 'SM_Depot_HungSuit_Legs': (0.2, 0.7, 0.3, FLOOR),
    'SM_Depot_ScannerGate': (0.4, 0.7, 0.3, FLOOR), 'SM_Depot_Crate': _PROP, 'SM_Depot_CrateStack': _PROP,
    'SM_Depot_PalletStack': (0.3, 0.8, 0.25, FLOOR), 'SM_Depot_PalletWrapped': _PROP, 'SM_Depot_ChargeCabinet': _PROP,
    'SM_Depot_Forklift': (0.4, 0.85, 0.2, FLOOR), 'SM_Depot_CableSpool': _PROP, 'SM_Depot_Barrels': (0.3, 0.8, 0.25, FLOOR),
    'SM_Depot_Partition_2': (0.6, 0.8, 0.3, FLOOR), 'SM_Depot_Partition_2_Door': (0.6, 0.8, 0.3, FLOOR),
    'SM_Depot_LockerBank': (0.35, 0.8, 0.25, FLOOR), 'SM_Depot_LockerBank_Open': (0.35, 0.85, 0.2, FLOOR),
    'SM_Depot_LockerDoor': None, 'SM_PeterNote': None, 'SM_Depot_Bench': (0.2, 0.7, 0.3, FLOOR),
    'SM_Depot_OfficeWall_2': (0.3, 0.6, 0.35, FLOOR), 'SM_Depot_OfficeWall_Door': (0.3, 0.6, 0.35, FLOOR),
    'SM_Depot_OfficeDoor': None, 'SM_Depot_OfficeDesk': (0.3, 0.8, 0.25, FLOOR), 'SM_Depot_FilingCabinet': (0.3, 0.8, 0.25, FLOOR),
    'SM_Depot_OfficeChair': (0.2, 0.7, 0.3, FLOOR), 'SM_Depot_DeskLamp': (0.05, 0.6, 0.4, FLOOR), 'SM_Manifests': (0.03, 0.5, 0.5, FLOOR),
    'SM_Depot_HighBay': (0.1, 0.6, 0.4, ()), 'SM_Depot_BayLamp': (0.1, 0.6, 0.4, ()), 'SM_Depot_ExitSign': None,
    'SM_Depot_BadgeReader': None, 'SM_Depot_SideDoor': (0.1, 0.5, 0.4, FLOOR),
    'SM_Depot_Decal_Lane': None, 'SM_Depot_Decal_Hatch': None, 'SM_Depot_Decal_Oil': None, 'SM_Depot_Decal_Tyre': None,
    'SM_Depot_Drain': None, 'SM_Depot_Decal_Scuff': None, 'SM_Depot_Decal_Seep': None,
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
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    only = None
    for a in args:
        if a.startswith('only='):
            only = set(a[5:].split(','))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    imgs = [paint_kit(os.path.join(ROOT, 'art/textures/T_DepotKit_D.png')),
            paint_props(os.path.join(ROOT, 'art/textures/T_DepotProps_D.png')),
            paint_cutout(os.path.join(ROOT, 'art/textures/T_DepotCutout_D.png'))]
    mats = materials(imgs)
    coll = bpy.context.scene.collection
    built = [b(mats, coll) for n, b in BUILDERS.items() if only is None or n in only]
    for ob, cols, emits, socks in built:
        for c in cols:
            c.hide_render = True
        ao = AO[ob.name]
        if ao:
            dist, strength, lift, planes = ao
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
        print(f'{ob.name}: {tris} tris, {len(cols)} UCX, {[e.name.split(".")[0] for e in emits]}, sockets {[s.name for s in socks]}')
        export_glb(os.path.join(ROOT, OUT_GLB, f'{ob.name}.glb'), objs)
        pk.export_fbx(os.path.join(ROOT, OUT_FBX, f'{ob.name}.fbx'), objs, ob.name, empties=bool(socks))
    for s in all_socks:
        s.name = f'{base[s]}_{s.parent.name}'
    print(f'total {total} tris')
    for img, tn in zip(imgs, TEX_NAMES):
        img.filepath = f'//../textures/{tn}.png'
    if only is None:
        os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
        ck.save_blend(os.path.join(ROOT, 'art/source/SM_DepotKit.blend'))


if __name__ == '__main__':
    main()
