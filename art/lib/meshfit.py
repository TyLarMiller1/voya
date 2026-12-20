"""
meshfit: an AI-generated body (an image-to-3D model's marching-cubes mesh, committed under
art/source/ai/ with its provenance) made into a game character's body, in Blender.

The generated mesh is a raw scan: an arbitrary frame, its own proportions and pose, a dense
uniform triangulation, colour that is a guess. This kit turns it into a body that drives off an
existing skeleton (the character's bones, unchanged, so every take keeps working):

  import_ply       load the committed mesh (binary PLY, as the generator wrote it).
  orient           its frame to Blender's (Z up, facing -Y, metres), from a 3x3 of signed axes.
  keep_largest     drop floating crumbs (the reconstruction's specks) and faces a predicate rejects
                   (the floor disc the generator stands it on).
  skin_weights     weights to a landmark skeleton placed in the scan (a fit table, `joints` in the
                   provenance JSON): each vertex to its nearest bone and that bone's neighbours by
                   distance to their segments, smoothed over the mesh; written as vertex groups
                   named after the bones.
  fit_to_skeleton  linear-blend skinning from the scan's landmark skeleton to the character's
                   rest skeleton: each bone's segment turned onto the character's, stretched to its
                   length and scaled `radial` across it (the gaunt limbs), so the scan takes the
                   character's proportions and pose; the scan's own position is kept per vertex
                   in the attribute `raw_co` (for the colour, below).
  bake_projection  the colour: the concept image the mesh was generated from projected onto the
                   low-poly body through the scan's front view. For every texel of the body's UV
                   region the point on the low body is found on the dense fitted scan (nearest
                   surface), its raw position read back (`raw_co`) and projected into the concept
                   picture, so the texture keeps the picture's detail (ribs, sinew) at texture
                   resolution, not at the scan's vertex density; faces turned away from the
                   picture's camera are darkened. Gutters filled (push-pull).

Deterministic throughout (no random state, fixed iteration orders): art/rebuild_all.sh requires
byte-identical exports. Pure bpy + mathutils + numpy.
"""

import math

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def import_ply(path, name):
    before = set(bpy.data.objects)
    bpy.ops.wm.ply_import(filepath=path)
    ob = [o for o in bpy.data.objects if o not in before][0]
    ob.name = name
    ob.data.name = name
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    return ob


def orient(ob, axes, scale=1.0, offset=(0.0, 0.0, 0.0)):
    """axes: three (source axis index, sign) for Blender X, Y, Z. Then scale, then offset."""
    off = Vector(offset)
    for v in ob.data.vertices:
        c = v.co.copy()
        v.co = Vector(tuple(c[a] * s for a, s in axes)) * scale + off
    ob.data.update()


def keep_largest(ob, reject=None, min_share=0.05):
    """Delete the faces `reject(center)` says no to, then every island under `min_share` of the
    largest's vertex count; loose vertices and edges with them."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    if reject is not None:
        dead = [f for f in bm.faces if reject(f.calc_center_median())]
        bmesh.ops.delete(bm, geom=dead, context='FACES')
    bm.verts.ensure_lookup_table()
    seen = set()
    islands = []
    for v in bm.verts:
        if v.index in seen:
            continue
        stack = [v]
        seen.add(v.index)
        isl = []
        while stack:
            a = stack.pop()
            isl.append(a)
            for e in a.link_edges:
                b = e.other_vert(a)
                if b.index not in seen:
                    seen.add(b.index)
                    stack.append(b)
        islands.append(isl)
    big = max(len(i) for i in islands)
    dead = [v for isl in islands if len(isl) < min_share * big for v in isl]
    bmesh.ops.delete(bm, geom=dead, context='VERTS')
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()
    return len(islands)


def _seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / max(1e-12, ab.length_squared)))
    return (p - (a + ab * t)).length


def _adjacency(me):
    nb = [[] for _ in me.vertices]
    for e in me.edges:
        a, b = e.vertices
        nb[a].append(b)
        nb[b].append(a)
    return nb


def skin_weights(ob, bones, falloff=0.6, smooth=4, keep=3):
    """
    bones: list of (name, parent, head, tail) of the scan's landmark skeleton (deforming bones
    only). Each vertex: its nearest bone; the candidates are that bone, its parent and its children
    (and, at the shoulders, the clavicles' and the neck's siblings); weights exp(-(d / (falloff * d_min + eps))^2) over the candidates' segment
    distances, the `keep` largest kept; then `smooth` passes of neighbour averaging over the
    mesh (a joint's crease blends over a few rings). Vertex groups by bone name.
    """
    me = ob.data
    segs = {n: (Vector(h), Vector(t)) for n, _p, h, t in bones}
    parent = {n: p for n, p, _h, _t in bones}
    kids = {}
    for n, p in parent.items():
        kids.setdefault(p, []).append(n)
    names = [n for n, _p, _h, _t in bones]
    near = {}
    for n in names:
        c = set([n])
        if parent[n] in segs:
            c.add(parent[n])
        c.update(kids.get(n, []))
        if n.startswith('clavicle_') or n == 'neck_01':
            # the shoulders' line: the clavicles and the neck blend across the top of the chest
            c.update(k for k in kids.get(parent[n], []) if k.startswith('clavicle_') or k == 'neck_01')
        near[n] = sorted(c, key=names.index)
    W = np.zeros((len(me.vertices), len(names)), np.float64)
    col = {n: i for i, n in enumerate(names)}
    for v in me.vertices:
        p = v.co
        ds = [(_seg_dist(p, *segs[n]), n) for n in names]
        d0, n0 = min(ds)
        cand = [(_seg_dist(p, *segs[n]), n) for n in near[n0]]
        s = falloff * d0 + 0.004
        ws = sorted(((math.exp(-(d / s) ** 2), n) for d, n in cand), reverse=True)[:keep]
        for w, n in ws:
            W[v.index, col[n]] = w
    nb = _adjacency(me)
    for _ in range(smooth):
        W2 = W.copy()
        for i, ns in enumerate(nb):
            if ns:
                W2[i] = 0.5 * W[i] + 0.5 * W[ns].mean(axis=0)
        W = W2
    W /= np.maximum(1e-12, W.sum(axis=1, keepdims=True))
    for g in list(ob.vertex_groups):
        ob.vertex_groups.remove(g)
    groups = [ob.vertex_groups.new(name=n) for n in names]
    for i in range(len(me.vertices)):
        row = W[i]
        order = np.argsort(-row, kind='stable')[:4]
        tot = float(row[order].sum())
        for j in order:
            if row[j] > 1e-3:
                groups[j].add([i], float(row[j] / tot), 'REPLACE')
    return names


def bone_transform(src, dst, radial):
    """The map of a point near the scan's bone `src` (head, tail) onto the character's `dst`."""
    ha, ta = Vector(src[0]), Vector(src[1])
    he, te = Vector(dst[0]), Vector(dst[1])
    da, de = ta - ha, te - he
    q = da.normalized().rotation_difference(de.normalized())
    k = de.length / max(1e-9, da.length)
    ua = da.normalized()

    def f(p):
        r = p - ha
        along = r.dot(ua)
        perp = r - ua * along
        return he + q @ (ua * along * k + perp * radial)
    return f


def fit_to_skeleton(ob, src_bones, dst_bones, radial=None):
    """Move every vertex by its weights' blend of the per-bone maps (src -> dst). Stores the scan's
    own positions in `raw_co` first. radial: {bone: scale across it} (default 1)."""
    me = ob.data
    raw = me.attributes.get('raw_co') or me.attributes.new('raw_co', 'FLOAT_VECTOR', 'POINT')
    rno = me.attributes.get('raw_no') or me.attributes.new('raw_no', 'FLOAT_VECTOR', 'POINT')
    for i, v in enumerate(me.vertices):
        raw.data[i].vector = v.co
        rno.data[i].vector = v.normal
    radial = radial or {}
    maps = {n: bone_transform(src_bones[n], dst_bones[n], radial.get(n, 1.0)) for n in src_bones}
    gname = {g.index: g.name for g in ob.vertex_groups}
    out = []
    for v in me.vertices:
        acc = Vector((0, 0, 0))
        tot = 0.0
        for g in v.groups:
            n = gname[g.group]
            if n in maps and g.weight > 0:
                acc += maps[n](v.co) * g.weight
                tot += g.weight
        out.append(acc / tot if tot > 0 else v.co.copy())
    for v, c in zip(me.vertices, out):
        v.co = c
    me.update()


def delete_where(ob, fn):
    """Delete the vertices fn(vertex, {group name: weight}) picks (their faces with them)."""
    gname = {g.index: g.name for g in ob.vertex_groups}
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    dl = bm.verts.layers.deform.active
    dead = [v for v in bm.verts if fn(v, {gname[k]: w for k, w in v[dl].items()} if dl else {})]
    bmesh.ops.delete(bm, geom=dead, context='VERTS')
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()


def cap_holes(ob, max_sides=80):
    """Close every boundary loop of up to max_sides edges with a fan (the cut wrists and neck)."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    edges = [e for e in bm.edges if e.is_boundary]
    res = bmesh.ops.holes_fill(bm, edges=edges, sides=max_sides)
    faces = res.get('faces', [])
    if faces:
        bmesh.ops.triangulate(bm, faces=faces)
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()


def decimate(ob, target_tris, symmetric=True):
    for o in bpy.context.view_layer.objects:
        o.select_set(o is ob)
    bpy.context.view_layer.objects.active = ob
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    m = ob.modifiers.new('Decimate', 'DECIMATE')
    m.decimate_type = 'COLLAPSE'
    m.ratio = min(1.0, target_tris / max(1, tris))
    m.use_symmetry = symmetric
    m.symmetry_axis = 'X'
    m.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=m.name)
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def symmetrize(ob, direction='POSITIVE_X', threshold=0.002):
    for o in bpy.context.view_layer.objects:
        o.select_set(o is ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.symmetrize(direction=direction, threshold=threshold)
    bpy.ops.object.mode_set(mode='OBJECT')


def mirror_groups(ob, eps=1e-4):
    """After `symmetrize` (+X copied onto -X with its groups as they were): the -X half's `_l`
    groups renamed `_r` (and the other way), so each side follows its own bones."""
    names = {g.name: g for g in ob.vertex_groups}

    def flip(n):
        return n[:-2] + '_r' if n.endswith('_l') else n[:-2] + '_l' if n.endswith('_r') else n
    for n in list(names):
        if flip(n) not in names:
            names[flip(n)] = ob.vertex_groups.new(name=flip(n))
    gname = {g.index: g.name for g in ob.vertex_groups}
    for v in ob.data.vertices:
        if v.co.x >= -eps:
            continue
        ws = [(gname[g.group], g.weight) for g in v.groups]
        for n, _w in ws:
            names[n].remove([v.index])
        for n, w in ws:
            names[flip(n)].add([v.index], w, 'ADD')


def unwrap(ob, rect, angle=66.0, margin=0.004, atlas=256):
    """Smart-project UVs, packed (concave shapes, rotated) into `rect` (x0, y0, x1, y1 in atlas
    pixels, y up): packed in the unit square, then laid on the rect (a 2:1 rect halves the
    density across v; the packer turns the long limbs along u)."""
    for o in bpy.context.view_layer.objects:
        o.select_set(o is ob)
    bpy.context.view_layer.objects.active = ob
    if not ob.data.uv_layers:
        ob.data.uv_layers.new(name='UVMap')
    x0, y0, x1, y1 = (c / atlas for c in rect)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=margin, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(shape_method='CONCAVE', rotate=True, rotate_method='CARDINAL', margin=margin)
    bpy.ops.object.mode_set(mode='OBJECT')
    uv = ob.data.uv_layers.active.data
    for lp in uv:
        u, v = lp.uv
        lp.uv = (x0 + u * (x1 - x0), y0 + v * (y1 - y0))


def _load_rgba(path):
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(h, w, 4)   # row 0 = bottom


def _push_pull(rgb, mask, levels=8):
    """Fill the pixels outside mask from the ones inside (a pyramid push-pull)."""
    if levels == 0 or min(mask.shape) < 2 or mask.all():
        out = rgb.copy()
        if not mask.all() and mask.any():
            out[~mask] = rgb[mask].mean(axis=0)
        return out
    h, w = mask.shape
    h2, w2 = (h + 1) // 2, (w + 1) // 2
    m = np.zeros((h2 * 2, w2 * 2), np.float32)
    c = np.zeros((h2 * 2, w2 * 2, 3), np.float32)
    m[:h, :w] = mask
    c[:h, :w] = rgb * mask[..., None]
    ms = m.reshape(h2, 2, w2, 2).sum(axis=(1, 3))
    cs = c.reshape(h2, 2, w2, 2, 3).sum(axis=(1, 3))
    low = np.where(ms[..., None] > 0, cs / np.maximum(ms[..., None], 1e-9), 0)
    low = _push_pull(low, ms > 0, levels - 1)
    up = np.repeat(np.repeat(low, 2, axis=0), 2, axis=1)[:h, :w]
    return np.where(mask[..., None], rgb, up)


def concept_projection(image_path, scan_front_bounds, flip_x=False):
    """
    A function raw_point -> rgb sampling the concept picture: the scan seen from its front (-Y,
    Blender frame after `orient`), its X range and Z range (scan_front_bounds: (x0, x1, z0, z1))
    laid on the picture's foreground box (alpha > 0.5). Outside the silhouette it reads the
    nearest figure colour (the picture is filled outward by push-pull first).
    """
    px = _load_rgba(image_path)
    h, w = px.shape[:2]
    a = px[..., 3] > 0.5
    ys, xs = np.nonzero(a)
    bx0, bx1, by0, by1 = xs.min(), xs.max(), ys.min(), ys.max()
    rgb = _push_pull(px[..., :3], a)
    x0, x1, z0, z1 = scan_front_bounds

    def sample(p):
        u = (p.x - x0) / (x1 - x0)
        if flip_x:
            u = 1.0 - u
        v = (p.z - z0) / (z1 - z0)
        fx = bx0 + u * (bx1 - bx0)
        fy = by0 + v * (by1 - by0)
        ix = min(w - 2, max(0, int(math.floor(fx))))
        iy = min(h - 2, max(0, int(math.floor(fy))))
        tx, ty = min(1.0, max(0.0, fx - ix)), min(1.0, max(0.0, fy - iy))
        c = (rgb[iy, ix] * (1 - tx) * (1 - ty) + rgb[iy, ix + 1] * tx * (1 - ty)
             + rgb[iy + 1, ix] * (1 - tx) * ty + rgb[iy + 1, ix + 1] * tx * ty)
        return c
    return sample


RAY_OUT = 0.03   # m: the ray's start outside the low face, toward its normal


def bake_projection(low, high, sample, rect, size, back_dark=0.5, side_dark=0.25, positions=False):
    """
    Bake `sample(raw point)` into a (size x size) float RGB image's rect (in pixels of `size`,
    y up) through low's UVs: each texel's point on `low` found on `high` (BVH nearest), the raw
    position there (high's `raw_co`, barycentric) projected; darkened by the raw surface normal
    turning away from the picture's camera (raw -Y is toward it). Returns (pixels, mask), and with
    `positions` a third (size x size x 3) image: each texel's point on `low` (its own frame), so
    a painter can lay seamless 3D patterns over the UV islands.
    """
    hm = high.data
    hraw = hm.attributes['raw_co']
    hverts = [v.co.copy() for v in hm.vertices]
    hraws = [Vector(hraw.data[i].vector) for i in range(len(hm.vertices))]
    hno = hm.attributes['raw_no']
    hnos = [Vector(hno.data[i].vector) for i in range(len(hm.vertices))]
    htris = [(p.vertices[0], p.vertices[k], p.vertices[k + 1]) for p in hm.polygons for k in range(1, len(p.vertices) - 1)]
    bvh = BVHTree.FromPolygons(hverts, htris)
    out = np.zeros((size, size, 3), np.float32)
    mask = np.zeros((size, size), bool)
    pos = np.zeros((size, size, 3), np.float32) if positions else None
    lm = low.data
    uv = lm.uv_layers.active.data
    x0, y0, x1, y1 = rect
    for poly in lm.polygons:
        li = list(poly.loop_indices)
        for k in range(1, len(li) - 1):
            tri = (li[0], li[k], li[k + 1])
            P = [lm.vertices[lm.loops[t].vertex_index].co for t in tri]
            fn = (P[1] - P[0]).cross(P[2] - P[0])
            fn = fn.normalized() if fn.length > 1e-12 else Vector((0, 0, 1))
            U = [Vector(uv[t].uv) * size for t in tri]
            umin = max(x0, int(math.floor(min(u.x for u in U))))
            umax = min(x1 - 1, int(math.ceil(max(u.x for u in U))))
            vmin = max(y0, int(math.floor(min(u.y for u in U))))
            vmax = min(y1 - 1, int(math.ceil(max(u.y for u in U))))
            d = (U[1].x - U[0].x) * (U[2].y - U[0].y) - (U[2].x - U[0].x) * (U[1].y - U[0].y)
            if abs(d) < 1e-12:
                continue
            for iy in range(vmin, vmax + 1):
                for ix in range(umin, umax + 1):
                    cx, cy = ix + 0.5, iy + 0.5
                    b1 = ((cx - U[0].x) * (U[2].y - U[0].y) - (U[2].x - U[0].x) * (cy - U[0].y)) / d
                    b2 = ((U[1].x - U[0].x) * (cy - U[0].y) - (cx - U[0].x) * (U[1].y - U[0].y)) / d
                    b0 = 1.0 - b1 - b2
                    if min(b0, b1, b2) < -0.02:
                        continue
                    p = P[0] * b0 + P[1] * b1 + P[2] * b2
                    # the scan's surface on this face's own side: a ray in along the face's normal
                    # (the nearest point on a thin limb is often the far side's skin)
                    loc, _n, fi, _d = bvh.ray_cast(p + fn * RAY_OUT, -fn, RAY_OUT * 2.5)
                    if fi is None or _n.dot(fn) < 0.0:
                        loc, _n, fi, _d = bvh.find_nearest(p)
                    if fi is None:
                        continue
                    a, b, c = htris[fi]
                    r = _bary(loc, hverts[a], hverts[b], hverts[c])
                    raw = hraws[a] * r[0] + hraws[b] * r[1] + hraws[c] * r[2]
                    rn = hnos[a] * r[0] + hnos[b] * r[1] + hnos[c] * r[2]
                    rn = rn.normalized() if rn.length > 1e-9 else Vector((0, -1, 0))
                    col = np.asarray(sample(raw), np.float32)
                    away = max(0.0, rn.y)          # turned from the camera (back faces)
                    side = 1.0 - abs(rn.y)          # grazing (the picture smears there)
                    col = col * (1.0 - back_dark * away) * (1.0 - side_dark * side * side)
                    out[iy, ix] = col
                    mask[iy, ix] = True
                    if pos is not None:
                        pos[iy, ix] = (p.x, p.y, p.z)
    return (out, mask, pos) if positions else (out, mask)


def _bary(p, a, b, c):
    v0, v1, v2 = b - a, c - a, p - a
    d00, d01, d11 = v0.dot(v0), v0.dot(v1), v1.dot(v1)
    d20, d21 = v2.dot(v0), v2.dot(v1)
    den = d00 * d11 - d01 * d01
    if abs(den) < 1e-18:
        return (1.0, 0.0, 0.0)
    v = (d11 * d20 - d01 * d21) / den
    w = (d00 * d21 - d01 * d20) / den
    return (1.0 - v - w, v, w)


def fill_gutters(img, mask):
    return _push_pull(img, mask)
