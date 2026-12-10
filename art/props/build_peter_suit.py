"""
SM_PeterSuit_Flooded (model.prop.peter_suit_flooded) and SM_MemoryModule (model.prop.memory_module):
Peter's suit where Leah finds it in 2.2 (script.md 2.2: "Halfway through, in ankle-deep water:
Peter's suit, straps torn, screen face-up and still playing static ... The red lanyard is
snagged in the strap ... The memory module on the back is intact. She pulls it.").

    <blender python> art/props/build_peter_suit.py

It is HIS suit's chest unit, the one SK_Peter wears (art/build_peter.py: the people kit's one
suit builder, peoplekit.suit_crt, painted with paint_housing '#5a5244' and paint_webbing), torn off
him: lying on its back in the water, the screen up and still alive (emit_screen: the scene gives
it the static), the two shoulder straps torn short at their anchors (frayed, split ends), the
cinch strap whole and trailing off one side with its buckle, and his red lanyard (R_LANYARD,
faded red, the pale repeat print) wound once round the cinch's buckle and snagged there, its
broken end lying in the water (the clip is the one Leah picked up on Fifth: SM_LanyardClip,
art/props/build_act2_kit.py). On the housing's back, the memory module's bay (a recess with two
guide ribs and the latch) where SM_MemoryModule sits: SOCKET_Module (the bay's floor, its normal
straight out of the back, -Z of the lying unit) is where the scene parents the module; pulled
in the cinematic.

Frame (metres, Z up, the unit lying screen-up): pivot at the unit's centre on the floor it lies
on (its back plate's lowest point at z 0), the screen's normal +Z, the unit's width along X (the
screen's +u along +X), its top edge toward -Y. The scene turns the whole object over about X to
show the back. Sockets: SOCKET_Module (on the back), SOCKET_Light (over the glass, for a lamp or
a mark), SOCKET_Lanyard (the snag on the buckle). No collision (it lies in the water, kicked or
knelt by; the floor's UCX carries her).

SM_MemoryModule: the cartridge, 76 x 52 x 14 mm, grey-green plastic, a cream label (HALCYON,
MEM-2, a serial), a pull tab and its contact edge; pivot at its base centre, its top +Z. Shares
the atlas.

Atlas T_PeterSuitWreck_D (256 px, the people kit's layout: R_HOUSING at 2x, R_STRAP, R_METAL,
R_LANYARD, R_BADGE as the module's label, R_STICKERS, R_CAP). AO in vertex colour.

Writes: public/assets/models/props/SM_PeterSuit_Flooded.glb, SM_MemoryModule.glb,
art/export/unreal/props/SM_PeterSuit_Flooded.fbx, SM_MemoryModule.fbx (read back by
charkit.assert_fbx_unreal_prop), art/textures/T_PeterSuitWreck_D.png (+ hires/ source),
art/source/SM_PeterSuit_Flooded.blend.
"""

import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'lib'))

import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import charkit as ck  # noqa: E402
import peoplekit as pe  # noqa: E402
import propkit as pk  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(HERE))
W = {'root': 1.0}   # the builder's skin weight (a static mesh: dropped before export)

# his chest unit (art/build_peter.py's housing, the hung suit's proportions), built upright
CHEST = dict(w=0.33, h=0.245, depth=0.165, zc=0.0, f0=0.0, tilt=0.0)
CHEST['depth'] = pe.crt_depth(CHEST['w'], CHEST['depth'])  # Phase 8 (2017): a Halcyon flat panel
# lying: the unit's screen (-Y upright) turned to +Z; its back plate then lies at z = -BACK_Z
TO_LYING = Matrix.Rotation(math.radians(-90), 3, 'X')
# the module bay on the back plate (upright frame: x across, z up the unit, +y out of the back)
BAY = dict(w=0.082, h=0.058, depth=0.008, zc=-0.02)
MODULE = dict(w=0.076, h=0.052, t=0.014)


def lay(b, start=0):
    """Turn every vertex from `start` on from upright to lying (screen up)."""
    for i in range(start, len(b.co)):
        b.co[i] = TO_LYING @ b.co[i]


def build_unit(b):
    """The chest unit, upright (screen -Y), plus the module bay on its back."""
    front = pe.suit_crt(b, 1, CHEST['w'], CHEST['h'], CHEST['depth'], CHEST['zc'], CHEST['f0'], weights=W, bone='root',
                        knob=True, switch=True, tilt=CHEST['tilt'])
    cs = pe.chin_size(dict(hf=CHEST['h']))
    cz = -(CHEST['h'] / 2) + cs / 2 + 0.003
    pe.sticker(b, front.front + front.a * -(CHEST['w'] * 0.40) + front.up * cz, front.d, cs, 'halcyon', 8, w=W)
    pe.sticker(b, front.front + front.a * (CHEST['w'] * 0.40) + front.up * cz, front.d, cs, 'label', 0, w=W)
    # the back plate: the narrow end of the tube is at the origin (f0 0); the bay sits proud of it
    metal = pe.sub(pe.R_METAL, 0.0, 0.0, 0.25, 1.0)
    dark = pe.sub(pe.R_CAP, 0.1, 0.1, 0.9, 0.9)
    yb = 0.0
    # the bay: a frame round the recess (four rails), two guide ribs, the latch tab
    fw, fh, ft = BAY['w'] + 0.012, BAY['h'] + 0.012, 0.006
    zc = BAY['zc']
    b.box((0, yb + ft / 2, zc + fh / 2 - 0.003), (fw, ft, 0.006), W, metal)
    b.box((0, yb + ft / 2, zc - fh / 2 + 0.003), (fw, ft, 0.006), W, metal)
    b.box((fw / 2 - 0.003, yb + ft / 2, zc), (0.006, ft, fh), W, metal)
    b.box((-fw / 2 + 0.003, yb + ft / 2, zc), (0.006, ft, fh), W, metal)
    b.box((0, yb + 0.0008, zc), (BAY['w'], 0.0016, BAY['h']), W, dark)
    b.box((0, yb + ft + 0.002, zc + fh / 2 + 0.006), (0.022, 0.004, 0.01), W, metal)
    return front


def strap(b, path, nrm, width=0.038):
    b.ribbon(path, nrm, width, 0.005, lambda p: W, pe.R_STRAP)


def frayed(b, root, d, length, width, n_up=(0, 0, 1), seed=0):
    """A torn webbing stub: a strap run from `root` along `d`, splitting into two ragged tongues."""
    root, d = Vector(root), Vector(d).normalized()
    side = d.cross(Vector(n_up)).normalized()
    mid = root + d * length * 0.55
    path = [root, root + d * length * 0.25, mid]
    strap(b, [tuple(p) for p in path], [n_up] * 3, width)
    for k, (s, ln, droop) in enumerate(((1, 0.45, 0.004), (-1, 0.3, 0.007))):
        o = mid + side * s * width * 0.22
        tip = o + d * length * ln + side * s * width * (0.25 + 0.1 * pk.dhash(seed, k))
        tip.z -= droop
        strap(b, [tuple(o), tuple(o.lerp(tip, 0.5)), tuple(tip)], [n_up] * 3, width * 0.42)


def build(b):
    front = build_unit(b)
    lay(b)
    # lying: find the back plate's lowest point to put it on the floor
    zmin = min(v.z for v in b.co)
    for i in range(len(b.co)):
        b.co[i].z -= zmin
    # where the housing's flanks are (lying): x +-w/2, y +-h/2 (top edge toward -Y), z 0..depth
    hw, hh = CHEST['w'] / 2, CHEST['h'] / 2
    top = pe.crt_depth(CHEST['w'], CHEST['depth']) * 0.45
    m0 = b.mark()
    # --- the shoulder straps, torn short at their anchors on the top edge (-Y): frayed stubs lying out
    frayed(b, (0.095, -hh * 0.9, top), (0.25, -1, -0.35), 0.16, 0.038, seed=1)
    frayed(b, (-0.1, -hh * 0.9, top * 0.9), (-0.45, -1, -0.4), 0.12, 0.038, seed=2)
    # --- the cinch: whole, off the right flank, out across the floor and its buckle undone
    cinch = [(hw * 0.95, 0.02, top * 0.7), (hw + 0.05, 0.04, 0.05), (hw + 0.16, 0.07, 0.012), (hw + 0.34, 0.03, 0.012),
             (hw + 0.5, -0.05, 0.012), (hw + 0.62, -0.08, 0.014)]
    cn = [(1, 0, 0.6), (0.6, 0, 1), (0, 0, 1), (0, 0, 1), (0, 0, 1), (0, 0, 1)]
    strap(b, cinch, cn, 0.034)
    buck_a, buck_b = Vector(cinch[2]), Vector(cinch[3])
    pe.buckle(b, buck_a, buck_a.lerp(buck_b, 0.35), Vector((0, 0, 1)), (0.048, 0.03, 0.008), W, uv=pe.R_METAL)
    # --- the lanyard: wound once round the buckle (a loop over it), snagged, its broken end out in the water
    bc = buck_a.lerp(buck_b, 0.18) + Vector((0, 0, 0.012))
    loop = []
    for k in range(9):
        t = k / 8 * 2 * math.pi
        loop.append((bc.x + 0.012 * math.cos(t) + 0.03 * k / 8, bc.y + 0.026 * math.sin(t), bc.z + 0.01 * math.cos(t) + 0.004))
    tail = [(bc.x + 0.05, bc.y + 0.04, 0.008), (bc.x + 0.14, bc.y + 0.13, 0.006), (bc.x + 0.26, bc.y + 0.16, 0.006),
            (bc.x + 0.33, bc.y + 0.26, 0.006)]
    path = loop + tail
    nrm = [(0, 0, 1)] * len(path)
    b.ribbon(path, nrm, 0.014, 0.0025, lambda p: W, pe.R_LANYARD)
    # the torn end: a frayed tongue past the last point
    end = Vector(tail[-1])
    b.ribbon([tuple(end), tuple(end + Vector((0.02, 0.035, 0))), tuple(end + Vector((0.026, 0.055, -0.002)))], [(0, 0, 1)] * 3, 0.007, 0.002,
             lambda p: W, pe.R_LANYARD)
    # nothing above the water under the strap's run: the straps lie at the floor (z ~0.012)
    _ = m0
    return front, zmin, bc


def build_module(b):
    """SM_MemoryModule: a cartridge, base centre at the origin, top +Z, its label on top."""
    w, h, t = MODULE['w'], MODULE['h'], MODULE['t']
    body = pe.sub(pe.R_METAL, 0.3, 0.0, 1.0, 1.0)
    label = pe.sub(pe.R_BADGE, 0.0, 0.3, 1.0, 1.0)
    b.box((0, 0, t / 2), (w, h, t), W, body)
    # the label on the top face
    z = t + 0.0006
    ids = [b.vert(Vector((x, y, z)), W) for x, y in ((-w * 0.42, -h * 0.4), (w * 0.42, -h * 0.4), (w * 0.42, h * 0.4), (-w * 0.42, h * 0.4))]
    b.face(ids, [b.uv(label, u, v) for u, v in ((0, 0), (1, 0), (1, 1), (0, 1))], False)
    # the pull tab (one end) and the contact edge (the other)
    b.box((w / 2 + 0.006, 0, t * 0.6), (0.012, 0.026, 0.004), W, body)
    b.box((-w / 2 - 0.002, 0, t * 0.35), (0.004, h * 0.8, t * 0.4), W, pe.sub(pe.R_METAL, 0.0, 0.0, 0.2, 1.0))


def paint(path):
    """His suit's paint (art/build_peter.py): the housing '#5a5244', the olive webbing, the red lanyard; the module's label."""
    P = ck.Painter(256, seed=29)
    P.fill((0, 0, 256, 256), '#121110')
    P.fill(pe.R_CAP, '#141210')
    pe.paint_webbing(P)
    P.rect_mul(pe.R_METAL, 0, 0, 32, 16, 0.72)
    # the webbing soaked: darker, a tide line
    P.rect_mul(pe.R_STRAP, 0, 0, 64, 32, 0.78)
    P.fill(pe.R_LANYARD, '#7e2a22')
    P.noise(pe.R_LANYARD, 3, 0.12)
    for y in range(0, 16, 4):
        P.rect_mul(pe.R_LANYARD, 12, y, 20, y + 2, 1.5)
    # the module's plastic (R_METAL's right part) grey-green; its label in R_BADGE
    P.rect_set(pe.R_METAL, 10, 0, 32, 16, '#5a6458')
    P.noise(pe.R_METAL, 2, 0.08)
    P.fill(pe.R_BADGE, '#cfc8b0')
    P.noise(pe.R_BADGE, 3, 0.06)
    P.posterize(64)
    Q = pe.to_512(P)
    pe.paint_housing(Q, '#5a5244', bezel=1.15, grime=0.75)
    pe.paint_halcyon_decals(Q, wear=0.6)
    # the label's print (2x region): HALCYON, MEM-2, a serial, a barcode
    r = pe.R2(pe.R_BADGE)
    reg = Q.region(r)
    HH = reg.shape[0]
    reg[HH - 14:HH - 4, 4:60] = pe.hexa('#2f6466')
    pe.paint_text(reg, 8, 18, 'HALCYON', '#2a2622')
    pe.paint_text(reg, 8, 30, 'MEM-2', '#2a2622')
    pe.paint_text(reg, 8, 42, 'P-0917', '#4a4438')
    for x in range(36, 60):
        if (x * 5) % 7 < 3:
            reg[4:14, x] = pe.hexa('#26231e')
    Q.posterize(64)
    return Q.save(path, 'T_PeterSuitWreck_D')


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


def socket(name, at, parent, coll):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = 'PLAIN_AXES'
    e.empty_display_size = 0.05
    coll.objects.link(e)
    e.parent = parent
    e.location = Vector(at)
    return e


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    coll = bpy.context.scene.collection
    img = paint(os.path.join(ROOT, 'art/textures/T_PeterSuitWreck_D.png'))
    mat = pk.make_material('M_PeterSuitWreck', img)

    # --- the suit
    b = ck.Builder()
    front, zmin, snag = build(b)
    ob = b.to_object('SM_PeterSuit_Flooded', sharp_angle=None)
    ob.vertex_groups.clear()
    ob.data.materials.append(mat)
    # the glass: built upright in the bezel, then laid down and lifted with the unit
    glass = pe.suit_screen('emit_screen', front, bone='root')
    glass.vertex_groups.clear()
    zmin_shift = -zmin
    for v in glass.data.vertices:
        v.co = TO_LYING @ v.co
        v.co.z += zmin_shift
    glass.data.materials.append(mat)
    glass.parent = ob
    # the bay's centre on the back plate (upright: (0, 0, BAY zc), +y out of the back) -> lying
    bay = TO_LYING @ Vector((0, 0.0016, BAY['zc']))
    bay.z += zmin_shift
    sock_mod = socket('SOCKET_Module', bay, ob, coll)
    sock_mod.rotation_euler = (math.pi, 0, 0)   # its +Z out of the back (down, while it lies screen-up)
    glass_c = TO_LYING @ (front.front)
    glass_c.z += zmin_shift
    light = socket('SOCKET_Light', glass_c + Vector((0, 0, 0.35)), ob, coll)
    lan = socket('SOCKET_Lanyard', tuple(snag), ob, coll)
    pk.bake_ao(ob, planes=((0.0, 1),), samples=24, distance=0.06, strength=0.7, lift=0.32)
    pk.white_col(glass)
    objs = [ob, glass, sock_mod, light, lan]
    tris = sum(len(p.vertices) - 2 for o in (ob, glass) for p in o.data.polygons)
    zmax = max(v.co.z for v in ob.data.vertices)
    print(f'SM_PeterSuit_Flooded: {tris} tris, height {zmax:.3f} m, glass at z {glass_c.z:.3f}, module bay at {tuple(round(c, 3) for c in bay)}')
    export_glb(os.path.join(ROOT, 'public/assets/models/props/SM_PeterSuit_Flooded.glb'), objs)
    pk.export_fbx(os.path.join(ROOT, 'art/export/unreal/props/SM_PeterSuit_Flooded.fbx'), objs, ob.name, empties=True)

    # --- the module (its own file, the same atlas)
    mb = ck.Builder()
    build_module(mb)
    mo = mb.to_object('SM_MemoryModule', sharp_angle=None)
    mo.vertex_groups.clear()
    mo.data.materials.append(mat)
    pk.bake_ao(mo, planes=((0.0, 1),), samples=16, distance=0.01, strength=0.5, lift=0.5)
    print(f'SM_MemoryModule: {sum(len(p.vertices) - 2 for p in mo.data.polygons)} tris')
    export_glb(os.path.join(ROOT, 'public/assets/models/props/SM_MemoryModule.glb'), [mo])
    pk.export_fbx(os.path.join(ROOT, 'art/export/unreal/props/SM_MemoryModule.fbx'), [mo], mo.name)

    img.filepath = '//../textures/T_PeterSuitWreck_D.png'
    os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
    ck.save_blend(os.path.join(ROOT, 'art/source/SM_PeterSuit_Flooded.blend'))


if __name__ == '__main__':
    main()
