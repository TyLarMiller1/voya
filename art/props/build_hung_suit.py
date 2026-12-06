"""
SM_Apt_HungSuit (model.apt.hung_suit): Leah's distortion suit hanging on its charger hook
by her front door in 1.1 (she lifts it off in first person: SK_LeahArms A_LeahArms_TakeSuit,
SOCKET_Suit), and on the hook again by night (1.5-1.8; its chest screen flicks on by itself
in 1.7).

    <blender python> art/props/build_hung_suit.py

It is HER suit, the one SK_Leah wears (art/build_leah.py SUIT / paint_suit), built with
the people kit's one suit builder (peoplekit.suit_crt: the Halcyon unit's tube section,
bezel lip, recessed glass; peoplekit.buckle) and painted with the same recipe
(peoplekit.paint_housing '#5e5d57', paint_webbing '#2c2b28') plus the suit's own decals
(paint_halcyon_decals: the maker's roundel on the bezel, the inspection label on the
flank): one art direction for the suit seen on her, on the hook and in her hands.

Hanging: the chest unit out front (screen to the room), the back unit behind it (screen
to the wall), back to back as they sit on a body; a webbing carry loop from the units'
tops over the hook; the shoulder straps hang slack in a U at each side, a cam buckle on
each; the cinch strap sags under both units; the charge lead runs from the chest unit's
flank down to the charger by the skirting (SM_Apt_SuitHook).

Mesh names: `SM_Apt_HungSuit` (everything but the glass), `emit_screen` (the chest
unit's glass: a 4 x 3 grid domed out, UV 0..1 across it; ApartmentSet gives it the standby
static), `SOCKET_Light` (in front of the glass). No collision (it hangs out of the way;
the hook's UCX covers it). Pivot at the hook's tip (the top of the carry loop), front -Y,
metres. Atlas T_HungSuit_D (256 px, the people kit's layout: R_HOUSING at 2x, R_STRAP,
R_METAL, R_STICKERS), AO in vertex colour.

Frame the arms take depends on (art/build_fp_arms.py HUNG_SUIT: keep in step): the chest
unit's centre is CHEST_C below/in front of the pivot, its screen plane CHEST_FRONT.

Writes: public/assets/models/props/SM_Apt_HungSuit.glb, art/export/unreal/props/
SM_Apt_HungSuit.fbx (read back by charkit.assert_fbx_unreal_prop), art/textures/
T_HungSuit_D.png (+ hires/ source), art/source/SM_Apt_HungSuit.blend.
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

# the units (her suit: art/build_leah.py SUIT, slightly larger housings on the hook read the same)
CHEST = dict(w=0.33, h=0.245, depth=0.165, zc=-0.40, f0=0.085, tilt=-4.0, turn=-5.0)
BACK = dict(w=0.29, h=0.215, depth=0.145, zc=-0.395, f0=-0.062, tilt=-3.0)
# the chest unit's centre (mid-depth) and its screen plane from the pivot (Blender: -Y out)
CHEST_C = (0.0, -(CHEST['f0'] + CHEST['depth'] / 2), CHEST['zc'])
CHEST_FRONT = -(CHEST['f0'] + CHEST['depth'])


def turned(b, mark, about, deg):
    """Turn every vertex added since `mark` about the vertical through `about` (a unit hanging a little askew)."""
    R = Matrix.Rotation(math.radians(deg), 3, 'Z')
    c = Vector(about)
    for i in range(mark[0], len(b.co)):
        b.co[i] = c + R @ (b.co[i] - c)


def build(b):
    # --- the chest unit (screen to the room) and the back unit (screen to the wall)
    m0 = b.mark()
    front = pe.suit_crt(b, 1, CHEST['w'], CHEST['h'], CHEST['depth'], CHEST['zc'], CHEST['f0'], weights=W, bone='root',
                        knob=True, switch=True, tilt=CHEST['tilt'])
    # the maker's roundel on the bezel's top-left corner, the inspection label on the flank
    bez = (CHEST['w'] - CHEST['w'] * pe.GLASS[0]) / 4
    pe.sticker(b, front.front + front.a * -(CHEST['w'] / 2 - bez * 1.7) + front.up * (CHEST['h'] / 2 - bez * 1.7), front.d, 0.036, 'halcyon', 8, w=W)
    fl = front.front - front.d * (CHEST['depth'] * 0.22) + front.a * (CHEST['w'] / 2 + 0.0004) - front.up * 0.03
    pe.sticker(b, fl, front.a, 0.034, 'label', 90, w=W)
    # three vent slots on the other flank
    for k in range(3):
        c = front.front - front.d * (CHEST['depth'] * 0.3) - front.a * (CHEST['w'] / 2 + 0.001) + front.up * (-0.03 + k * 0.026)
        b.box(c, (0.003, 0.07, 0.01), W, pe.sub(pe.R_METAL, 0.0, 0.0, 0.25, 1.0), rot=Matrix((front.a, -front.d, front.up)).transposed())
    turned(b, m0, CHEST_C, CHEST['turn'])
    back = pe.suit_crt(b, -1, BACK['w'], BACK['h'], BACK['depth'], BACK['zc'], BACK['f0'], weights=W, bone='root', knob=False,
                       tilt=BACK['tilt'])
    # the back unit's glass (to the wall, dead): a dark pane in its bezel, part of the mesh
    gc = back.front - back.d * (0.010 * back.scale)
    gw, gh = back.glass_w / 2, back.glass_h / 2
    ids = [b.vert(gc + back.a * x + back.up * y, W) for x, y in ((-gw, -gh), (gw, -gh), (gw, gh), (-gw, gh))]
    uvs = [b.uv(pe.R_CAP, u, v) for u, v in ((0, 0), (1, 0), (1, 1), (0, 1))]
    p0, p1, p2 = (b.co[i] for i in ids[:3])
    if (p1 - p0).cross(p2 - p0).dot(back.d) < 0:
        ids.reverse()
        uvs.reverse()
    b.face(ids, uvs, False)
    top_f = CHEST['zc'] + CHEST['h'] / 2
    top_b = BACK['zc'] + BACK['h'] / 2
    yf = -(CHEST['f0'] + CHEST['depth'] * 0.45)   # over the chest unit's middle
    yb = -(BACK['f0']) + BACK['depth'] * 0.45     # over the back unit's middle
    # --- the carry loop: from the chest unit's top, up over the hook, down to the back unit's
    loop = [(0.0, yf, top_f - 0.004), (0.0, yf * 0.55, top_f + 0.11), (0.0, -0.022, -0.035), (0.0, -0.008, 0.004),
            (0.0, 0.008, 0.004), (0.0, 0.022, -0.035), (0.0, yb * 0.55, top_b + 0.11), (0.0, yb, top_b - 0.004)]
    nrm = pe.strap_normals(loop, (0, 0, -0.15))
    b.ribbon(loop, nrm, 0.034, 0.006, lambda p: W, pe.R_STRAP)
    pe.buckle(b, loop[1], loop[2], Vector(nrm[1]) + Vector(nrm[2]), (0.044, 0.03, 0.007), W, uv=pe.R_METAL)
    # --- the shoulder straps, slack: from the chest unit's top corner, out and down in a U
    # beside the units, up to the back unit's top corner; a cam buckle on the front run
    m1 = b.mark()
    sx = 0.105
    strap = [(sx, yf * 0.9, top_f - 0.003), (sx + 0.05, yf * 0.85, top_f + 0.005), (0.188, yf * 0.6, top_f - 0.09),
             (0.196, yf * 0.3, -0.52), (0.19, 0.0, -0.585), (0.184, yb * 0.4, -0.53), (0.178, yb * 0.7, top_b - 0.09),
             (sx + 0.045, yb * 0.85, top_b + 0.004), (sx, yb * 0.9, top_b - 0.003)]
    snrm = [(0.3, 0, 1)] * 2 + [(1, -0.1, 0.1), (1, 0, -0.2), (0.6, 0, -1), (1, 0, -0.2), (1, 0.1, 0.1)] + [(0.3, 0, 1)] * 2
    b.ribbon(strap, snrm, 0.038, 0.006, lambda p: W, pe.R_STRAP)
    pe.buckle(b, strap[2], strap[3], Vector(snrm[2]) + Vector(snrm[3]), (0.05, 0.032, 0.008), W, uv=pe.R_METAL)
    b.mirror_from(*m1)
    # --- the cinch strap, unbuckled, sagging under both units
    cz = min(CHEST['zc'] - CHEST['h'] / 2, BACK['zc'] - BACK['h'] / 2)
    cinch = [(-0.15, yf * 0.7, cz + 0.02), (-0.16, yf * 0.55, cz - 0.16), (-0.06, yf * 0.25, cz - 0.27), (0.07, 0.0, cz - 0.25),
             (0.155, yb * 0.3, cz - 0.13), (0.15, yb * 0.6, cz + 0.02)]
    cn = [(-1, -0.2, 0), (-0.7, -0.3, -0.6), (0, -0.3, -1), (0.2, 0.1, -1), (0.8, 0.3, -0.5), (1, 0.2, 0)]
    b.ribbon(cinch, cn, 0.034, 0.005, lambda p: W, pe.R_STRAP)
    pe.buckle(b, cinch[1], cinch[2], Vector(cn[1]) + Vector(cn[2]), (0.046, 0.03, 0.008), W, uv=pe.R_METAL)
    # --- the charge lead: from the chest unit's flank (its socket) down to the charger by the skirting
    lead = [Vector((-0.17, yf * 0.8, CHEST['zc'] - 0.06)), Vector((-0.2, yf * 0.6, CHEST['zc'] - 0.2)), Vector((-0.18, -0.03, -0.85)),
            Vector((-0.08, 0.02, -1.25)), Vector((0.06, 0.03, -1.42)), Vector((0.08, 0.03, -1.46))]
    rings = []
    for i, p in enumerate(lead):
        t = (lead[min(i + 1, len(lead) - 1)] - lead[max(i - 1, 0)]).normalized()
        a, bb = ck.frame_for(t, Vector((0, -1, 0)))
        rings.append(ck.Ring(p, ck.prof(4, 0.0045, 0.0045, 0.0045, 2.0), W, a, bb))
    b.loft(rings, pe.sub(pe.R_METAL, 0.0, 0.0, 0.25, 1.0), smooth=False)
    b.box(lead[0] + Vector((0.008, 0, 0)), (0.02, 0.022, 0.026), W, pe.sub(pe.R_METAL, 0.0, 0.0, 0.25, 1.0))
    return front, back


def paint(path):
    """Her suit's paint (art/build_leah.py paint_suit), plus the suit's decals and the lead."""
    P = ck.Painter(256, seed=17)
    P.fill((0, 0, 256, 256), '#121110')
    pe.paint_webbing(P, '#2c2b28')
    Q = pe.to_512(P)
    pe.paint_housing(Q, '#5e5d57', bezel=1.15, grime=0.5)
    pe.paint_halcyon_decals(Q, wear=0.45)
    Q.posterize(64)
    return Q.save(path, 'T_HungSuit_D')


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
    img = paint(os.path.join(ROOT, 'art/textures/T_HungSuit_D.png'))
    mat = pk.make_material('M_HungSuit', img)
    b = ck.Builder()
    front, _ = build(b)
    ob = b.to_object('SM_Apt_HungSuit', sharp_angle=None)
    ob.vertex_groups.clear()
    ob.data.materials.append(mat)
    # the glass: the people kit's screen in the chest unit's bezel (UV 0..1), turned with the unit
    glass = pe.suit_screen('emit_screen', front, bone='root')
    glass.vertex_groups.clear()
    R = Matrix.Rotation(math.radians(CHEST['turn']), 3, 'Z')
    c = Vector(CHEST_C)
    for v in glass.data.vertices:
        v.co = c + R @ (v.co - c)
    glass.data.materials.append(mat)
    glass.parent = ob
    light = socket('SOCKET_Light', (c + R @ (front.front - c)) + Vector((0, -0.3, 0)), ob, coll)
    pk.bake_ao(ob, planes=(), samples=24, distance=0.05, strength=0.75, lift=0.3)
    pk.white_col(glass)
    objs = [ob, glass, light]
    tris = sum(len(p.vertices) - 2 for o in (ob, glass) for p in o.data.polygons)
    print(f'SM_Apt_HungSuit: {tris} tris; chest centre {CHEST_C}, screen plane y {CHEST_FRONT:.3f}')
    export_glb(os.path.join(ROOT, 'public/assets/models/props/SM_Apt_HungSuit.glb'), objs)
    pk.export_fbx(os.path.join(ROOT, 'art/export/unreal/props/SM_Apt_HungSuit.fbx'), objs, ob.name, empties=True)
    img.filepath = '//../textures/T_HungSuit_D.png'
    os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art/source/SM_Apt_HungSuit.blend'), relative_remap=True)


if __name__ == '__main__':
    main()
