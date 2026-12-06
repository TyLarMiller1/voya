"""
charkit: the small toolkit the character build scripts share.

Characters are authored as code: every part is a loft of cross-section rings
(or a ribbon along a path), so the topology is deliberate low-poly with clean
edge loops at the joints, and UVs and skin weights come out of the same
description. Conventions (see art/README.md):
  - metres, Z up, the character faces -Y, its left side (bones *_l) is +X
  - pivot between the feet at the origin
  - UE Mannequin bone names; rest pose converted to an A-pose before export
  - one 256 px atlas per character (T_<Name>_D.png), one material
    (plus the screen materials on the suited figure)

Ring coordinates: a ring is a list of 2D points (pa, pb) placed at a centre on
two axes a and b. For vertical parts a = +X (character's left) and b = -Y
(character's front), so pb > 0 is the front. prof() starts at the back centre
and runs left, front, right: the UV seam is at the back.
"""

import contextlib
import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

X = Vector((1, 0, 0))
FRONT = Vector((0, -1, 0))
UP = Vector((0, 0, 1))

ATLAS = 256


# ---------------------------------------------------------------------------
# deterministic outputs: re-running a build on unchanged source leaves git clean
# ---------------------------------------------------------------------------

# Blender's FBX exporter makes two things differ on every run: the header's creation
# time (datetime.now()) and every object id (fbx_utils._key_to_uuid hashes its string
# keys with Python's hash(), which is salted per process). Both are replaced here for
# every FBX written by a process that imports charkit (the characters and, through
# propkit.export_fbx, the props and sets): a fixed time and a stable 63-bit hash of the
# key. The written file is byte-identical from run to run.
FBX_EPOCH = (2000, 1, 1, 0, 0, 0)


def _stable_uuid(uuids, key):
    import hashlib
    from io_scene_fbx import fbx_utils
    if isinstance(key, int) and 0 <= key < 2 ** 63:
        uuid = key
    else:
        uuid = int.from_bytes(hashlib.blake2b(repr(key).encode('utf-8'), digest_size=8).digest(), 'little') >> 1
    if uuid > int(1e9) and (uuid % int(1e9)) not in uuids:
        uuid = uuid % int(1e9)
    while uuid in uuids:
        uuid += 1
    return fbx_utils.UUID(uuid)


def deterministic_fbx():
    """Patch Blender's FBX exporter in this process (idempotent; see above)."""
    import datetime
    try:
        from io_scene_fbx import export_fbx_bin, fbx_utils
    except ImportError:
        import addon_utils
        addon_utils.enable('io_scene_fbx')
        from io_scene_fbx import export_fbx_bin, fbx_utils
    if getattr(export_fbx_bin, '_charkit_deterministic', False):
        return
    fbx_utils._key_to_uuid = _stable_uuid
    header = export_fbx_bin.fbx_header_elements
    single = export_fbx_bin.save_single

    def fixed_header(root, scene_data, time=None):
        return header(root, scene_data, datetime.datetime(*FBX_EPOCH))

    def fresh_ids(*a, **kw):
        # forget earlier exports' ids: a file's ids never depend on what this process wrote before it
        fbx_utils._keys_to_uuids.clear()
        fbx_utils._uuids_to_keys.clear()
        return single(*a, **kw)
    export_fbx_bin.fbx_header_elements = fixed_header
    export_fbx_bin.save_single = fresh_ids
    export_fbx_bin._charkit_deterministic = True


deterministic_fbx()


def _sdna_field_offsets(data, struct_name, field):
    """Byte offset of `field` inside `struct_name` from a .blend's own SDNA (uncompressed file bytes)."""
    import struct as st
    i = data.rfind(b'SDNANAME')
    p = i + 8

    def align(q):  # 4-byte alignment counted from the SDNA's start
        return i + ((q - i + 3) & ~3)
    n, = st.unpack_from('<i', data, p)
    p += 4
    names = []
    for _ in range(n):
        e = data.index(b'\0', p)
        names.append(data[p:e].decode())
        p = e + 1
    p = align(p)
    assert data[p:p + 4] == b'TYPE'
    p += 4
    n, = st.unpack_from('<i', data, p)
    p += 4
    types = []
    for _ in range(n):
        e = data.index(b'\0', p)
        types.append(data[p:e].decode())
        p = e + 1
    p = align(p)
    assert data[p:p + 4] == b'TLEN'
    p += 4
    tlen = list(st.unpack_from('<%dh' % len(types), data, p))
    p = align(p + 2 * len(types))
    assert data[p:p + 4] == b'STRC'
    p += 4
    n, = st.unpack_from('<i', data, p)
    p += 4
    structs = []
    for _ in range(n):
        t, nf = st.unpack_from('<hh', data, p)
        p += 4
        fields = []
        for _ in range(nf):
            ft, fn = st.unpack_from('<hh', data, p)
            p += 4
            fields.append((ft, fn))
        structs.append((t, fields))

    def size_of(name, t):
        if name.startswith('*') or name.startswith('(*'):
            return 8
        k = 1
        for part in name.split('[')[1:]:
            k *= int(part.split(']')[0])
        return tlen[t] * k
    for sdna, (t, fields) in enumerate(structs):
        if types[t] != struct_name:
            continue
        off = 0
        for ft, fn in fields:
            nm = names[fn]
            base = nm.lstrip('*').split('[')[0]
            if base == field:
                return sdna, off
            off += size_of(nm, ft)
    return None, None


def _blend_blocks(data):
    """(code, sdna index, data offset, length) of every block of an uncompressed .blend (v1 or legacy header)."""
    import struct as st
    large = data[7:9] == b'17'
    o = 17 if large else 12
    while o < len(data):
        code = data[o:o + 4]
        if large:
            sdna, = st.unpack_from('<i', data, o + 4)
            ln, = st.unpack_from('<q', data, o + 16)
            hl = 32
        else:
            ln, = st.unpack_from('<i', data, o + 4)
            sdna, = st.unpack_from('<i', data, o + 16)
            hl = 24
        yield code, sdna, o + hl, ln
        if code == b'ENDB':
            return
        o += hl + ln


def save_blend(path, level=19):
    """
    Save the open file to `path` deterministically and only if it changed: written
    uncompressed to a temporary file, every mesh's `face_sets_color_seed` (Blender
    seeds it from the clock when a mesh is created, and it is not exposed to Python)
    zeroed in place, then zstd-compressed (Blender reads a plain zstd stream). The
    target is replaced only when the bytes differ, so a rebuild of unchanged source
    leaves git clean. Returns True if the file was written.
    """
    import tempfile
    import zstandard
    os.makedirs(os.path.dirname(path), exist_ok=True)
    fd, tmp = tempfile.mkstemp(suffix='.blend')
    os.close(fd)
    try:
        bpy.ops.wm.save_as_mainfile(filepath=tmp, compress=False, copy=True, relative_remap=False)
        data = bytearray(open(tmp, 'rb').read())
    finally:
        for p in (tmp, tmp + '1'):
            if os.path.exists(p):
                os.remove(p)
    sdna, off = _sdna_field_offsets(bytes(data), 'Mesh', 'face_sets_color_seed')
    if sdna is not None:
        for code, s, o, ln in _blend_blocks(bytes(data)):
            if s == sdna and code[:2] == b'ME':
                data[o + off:o + off + 4] = b'\0\0\0\0'
    out = zstandard.ZstdCompressor(level=level, write_content_size=True, threads=0).compress(bytes(data))
    if os.path.exists(path) and open(path, 'rb').read() == out:
        print(f'[charkit] {os.path.basename(path)}: unchanged')
        return False
    with open(path, 'wb') as f:
        f.write(out)
    print(f'[charkit] {os.path.basename(path)}: written')
    return True


# ---------------------------------------------------------------------------
# profiles
# ---------------------------------------------------------------------------

def prof(n, rx, rf, rb=None, sq=2.0, mod=None, rot=0.0):
    """
    n points round a (super)ellipse: half-width rx, front depth rf, back depth rb.
    sq = 2 is an ellipse, higher is boxier. mod(j, theta, x, y) -> (x, y) shapes
    single vertices (a nose, a brow). j = 0 is the back centre, n/4 the left
    side, n/2 the front centre (n even), 3n/4 the right side.
    """
    rb = rf if rb is None else rb
    pts = []
    for j in range(n):
        t = 2 * math.pi * j / n + rot
        s, c = math.sin(t), -math.cos(t)  # c > 0: front
        e = 2.0 / sq
        x = rx * math.copysign(abs(s) ** e, s)
        y = (rf if c > 0 else rb) * math.copysign(abs(c) ** e, c)
        if mod:
            x, y = mod(j, t, x, y)
        pts.append((x, y))
    return pts


def rect(w, h, c=0.0):
    """Rectangle (chamfered by c) as 4 or 8 ring points, starting at the bottom centre side, counter-clockwise."""
    hw, hh = w / 2, h / 2
    if c <= 0:
        return [(-hw, -hh), (hw, -hh), (hw, hh), (-hw, hh)]
    return [(-hw + c, -hh), (hw - c, -hh), (hw, -hh + c), (hw, hh - c), (hw - c, hh), (-hw + c, hh), (-hw, hh - c), (-hw, -hh + c)]


def frame_for(direction, hint_b=FRONT):
    """Ring axes (a, b) perpendicular to a loft direction, b as close to hint_b as possible."""
    d = Vector(direction).normalized()
    b = Vector(hint_b) - d * Vector(hint_b).dot(d)
    if b.length < 1e-6:
        b = Vector((0, 0, 1)) - d * d.z
    b.normalize()
    a = b.cross(d).normalized()
    return a, b


def smooth(e0, e1, x):
    t = min(1.0, max(0.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def sided(base, amount, p, width=0.05):
    """Split `amount` of weight between base_l / base_r by the vertex's side (+X is left)."""
    sl = smooth(-width, width, p.x)
    return {base + '_l': amount * sl, base + '_r': amount * (1 - sl)}


def wsum(*ds):
    out = {}
    for d in ds:
        for k, v in d.items():
            out[k] = out.get(k, 0) + v
    return out


def lerp_w(w0, w1, t):
    """Blend two weight dicts."""
    out = {}
    for k, v in w0.items():
        out[k] = out.get(k, 0) + v * (1 - t)
    for k, v in w1.items():
        out[k] = out.get(k, 0) + v * t
    return out


# ---------------------------------------------------------------------------
# mesh builder
# ---------------------------------------------------------------------------

class Ring:
    def __init__(self, center, pts, weights, a=X, b=FRONT):
        self.center = Vector(center)
        self.pts = pts
        self.weights = weights
        self.a = Vector(a)
        self.b = Vector(b)

    def world(self):
        c = self.b.cross(self.a)  # along the loft (+Z for a vertical ring)
        return [self.center + self.a * p[0] + self.b * p[1] + (c * p[2] if len(p) > 2 else Vector()) for p in self.pts]

    def weights_at(self, p):
        return self.weights(p) if callable(self.weights) else self.weights


class Builder:
    """Collects vertices (with skin weights), faces (with per-corner UVs) and per-face smooth flags."""

    def __init__(self, atlas=ATLAS):
        self.co = []
        self.w = []
        self.faces = []  # (indices, uvs, smooth)
        self.atlas = atlas

    def vert(self, co, weights):
        self.co.append(Vector(co))
        self.w.append(dict(weights))
        return len(self.co) - 1

    def face(self, idx, uvs, smooth=True):
        self.faces.append((tuple(idx), [tuple(u) for u in uvs], smooth))

    def uv(self, rect_px, u, v):
        """u, v in 0..1 inside a pixel rectangle (x0, y0, x1, y1) of the atlas (y up)."""
        x0, y0, x1, y1 = rect_px
        # inset half a texel: the runtime samples nearest with repeat wrapping and the
        # PS1 affine warp, so a UV sitting exactly on a region's edge can pick up the
        # neighbouring region (or wrap to the far side of the atlas: a stray line of
        # another colour down a seam)
        h = 0.5
        return ((x0 + h + u * (x1 - x0 - 2 * h)) / self.atlas, (y0 + h + v * (y1 - y0 - 2 * h)) / self.atlas)

    # -- lofts ----------------------------------------------------------------

    def loft(self, rings, uv_rect, cap_start=False, cap_end=False, closed=True, smooth=True, v_range=(0.0, 1.0), u_range=(0.0, 1.0), cap_point=None, cap_rect=None, v_list=None, u_list=None):
        """
        Quads between consecutive rings (all the same point count). UV: u round the
        ring (seam between the last point and the first), v along the loft by arc
        length (or v_list per ring), u_list (n + 1 values) spaces u unevenly round the ring
        (e.g. more texels across a face than round the back of a head), both inside uv_rect. Winding is chosen so normals face away from the
        loft's axis. cap_start / cap_end close the ends with a fan (to the ring centre,
        or `cap_point`).
        """
        n = len(rings[0].pts)
        idx = []
        for r in rings:
            idx.append([self.vert(p, r.weights_at(p)) for p in r.world()])
        # v by arc length of the ring centres
        L = [0.0]
        for i in range(1, len(rings)):
            L.append(L[-1] + (rings[i].center - rings[i - 1].center).length + 1e-6)
        tot = L[-1] or 1.0
        vs = [v_range[0] + (v_range[1] - v_range[0]) * (l / tot) for l in L]
        if v_list is not None:
            vs = list(v_list)
        cols = n if closed else n - 1
        # winding: the first strip's normals must face away from the ring's centroid
        cen = sum((self.co[k] for k in idx[0]), Vector()) / n
        score = 0.0
        for j in range(cols):
            j1 = (j + 1) % n
            p0, p1, p2 = self.co[idx[0][j]], self.co[idx[0][j1]], self.co[idx[1][j1]]
            nrm = (p1 - p0).cross(p2 - p0)
            out = (p0 + p1 + p2) / 3 - cen
            score += nrm.dot(out)
        flip = score < 0
        for i in range(len(rings) - 1):
            for j in range(cols):
                j1 = (j + 1) % n
                f0, f1 = (u_list[j], u_list[j + 1]) if u_list is not None else (j / cols, (j + 1) / cols)
                u0 = u_range[0] + (u_range[1] - u_range[0]) * f0
                u1 = u_range[0] + (u_range[1] - u_range[0]) * f1
                q = [idx[i][j], idx[i][j1], idx[i + 1][j1], idx[i + 1][j]]
                uv = [self.uv(uv_rect, u0, vs[i]), self.uv(uv_rect, u1, vs[i]), self.uv(uv_rect, u1, vs[i + 1]), self.uv(uv_rect, u0, vs[i + 1])]
                if flip:
                    q.reverse()
                    uv.reverse()
                self.face(q, uv, smooth)
        crect = cap_rect or uv_rect
        if cap_start:
            self._cap(rings[0], idx[0], crect, not flip, smooth, cap_point[0] if isinstance(cap_point, tuple) else None)
        if cap_end:
            self._cap(rings[-1], idx[-1], crect, flip, smooth, cap_point[1] if isinstance(cap_point, tuple) else cap_point)
        return idx

    def _cap(self, ring, ids, uv_rect, flip, smooth, point=None):
        n = len(ids)
        cp = point if point is not None else ring.center
        c = self.vert(cp, ring.weights_at(Vector(cp)))
        # planar UVs of the cap: the ring's own 2D points, fitted into the rect
        xs = [p[0] for p in ring.pts]
        ys = [p[1] for p in ring.pts]
        mx = max(max(abs(v) for v in xs), max(abs(v) for v in ys), 1e-6)
        def cuv(p):
            return self.uv(uv_rect, 0.5 + 0.5 * p[0] / mx, 0.5 + 0.5 * p[1] / mx)
        for j in range(n):
            j1 = (j + 1) % n
            tri = [ids[j], ids[j1], c]
            uv = [cuv(ring.pts[j]), cuv(ring.pts[j1]), cuv((0, 0))]
            if flip:
                tri.reverse()
                uv.reverse()
            self.face(tri, uv, smooth)

    def ribbon(self, path, normals, width, thick, weights_fn, uv_rect, smooth=False, caps=True):
        """
        A strap: a thin box section swept along a polyline. normals[i] is the
        outward direction at path[i] (the strap's flat side faces it).
        """
        rings = []
        P = [Vector(p) for p in path]
        for i, p in enumerate(P):
            t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
            nrm = Vector(normals[i])
            nrm = (nrm - t * nrm.dot(t)).normalized()
            side = t.cross(nrm).normalized()
            pts = [(-width / 2, 0.0), (width / 2, 0.0), (width / 2, thick), (-width / 2, thick)]
            rings.append(Ring(p, pts, weights_fn(p), a=side, b=nrm))
        return self.loft(rings, uv_rect, cap_start=caps, cap_end=caps, smooth=smooth, cap_rect=uv_rect)

    def box(self, center, size, weights, uv_rect, rot=None, smooth=False):
        """Axis box (optionally rotated by a Matrix) with each face mapped onto the whole uv_rect."""
        c = Vector(center)
        hx, hy, hz = (s / 2 for s in size)
        R = rot or Matrix.Identity(3)
        corners = [c + R @ Vector((sx * hx, sy * hy, sz * hz)) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
        if callable(weights):
            weights = weights(c)
        ids = [self.vert(p, weights) for p in corners]
        # index = (sx>0)*4 + (sy>0)*2 + (sz>0)
        quads = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
        uvq = [self.uv(uv_rect, 0, 0), self.uv(uv_rect, 1, 0), self.uv(uv_rect, 1, 1), self.uv(uv_rect, 0, 1)]
        for q in quads:
            self.face([ids[k] for k in q], uvq, smooth)
        return ids

    # -- mirror ---------------------------------------------------------------

    def mirror_from(self, start_vert, start_face):
        """Mirror everything added since (start_vert, start_face) across X, swapping _l/_r weights."""
        nv = len(self.co)
        remap = {}
        for i in range(start_vert, nv):
            w = {}
            for k, v in self.w[i].items():
                k2 = k[:-2] + '_r' if k.endswith('_l') else (k[:-2] + '_l' if k.endswith('_r') else k)
                w[k2] = v
            co = self.co[i]
            remap[i] = self.vert((-co.x, co.y, co.z), w)
        nf = len(self.faces)
        for fi in range(start_face, nf):
            idx, uvs, sm = self.faces[fi]
            self.face([remap[k] for k in reversed(idx)], list(reversed(uvs)), sm)

    def mark(self):
        return len(self.co), len(self.faces)

    def keep_smooth(self, f0, f1=None):
        """Faces f0..f1 (default: to the last one) shade as one smooth surface: to_object's
        sharp_angle never splits an edge between two of them (a face's midline, the chin's V and
        the nose ridge are modelled creases that must still Gouraud-shade across: split, they
        read as a seam in close-ups)."""
        self.__dict__.setdefault('smooth_faces', set()).update(range(f0, len(self.faces) if f1 is None else f1))

    # -- output ---------------------------------------------------------------

    def to_object(self, name, collection=None, sharp_angle=None):
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v) for v in self.co], [], [f[0] for f in self.faces])
        me.update()
        uvl = me.uv_layers.new(name='UVMap')
        li = 0
        for p, f in zip(me.polygons, self.faces):
            p.use_smooth = f[2]
            for k, l in enumerate(p.loop_indices):
                uvl.data[l].uv = f[1][k]
        ob = bpy.data.objects.new(name, me)
        (collection or bpy.context.scene.collection).objects.link(ob)
        # skin weights
        groups = {}
        for i, w in enumerate(self.w):
            tot = sum(w.values()) or 1.0
            for k, v in w.items():
                if v <= 1e-4:
                    continue
                if k not in groups:
                    groups[k] = ob.vertex_groups.new(name=k)
                groups[k].add([i], v / tot, 'REPLACE')
        if sharp_angle is not None:
            set_sharp_by_angle(me, sharp_angle, getattr(self, 'smooth_faces', ()))
        if getattr(self, 'normal_welds', None):
            weld_normals(me, self.normal_welds, getattr(self, 'weld_skip_faces', ()))
        # merge duplicate verts at the mirror seam etc. is not needed: parts are built closed
        return ob


def set_sharp_by_angle(me, angle_deg, keep_smooth=()):
    """Mark edges sharper than angle_deg (and open/non-manifold edges) sharp, except an edge
    between two faces of keep_smooth (Builder.keep_smooth)."""
    bm = bmesh.new()
    bm.from_mesh(me)
    lim = math.radians(angle_deg)
    sharp = []
    for e in bm.edges:
        if len(e.link_faces) == 2:
            f0, f1 = e.link_faces
            if f0.index in keep_smooth and f1.index in keep_smooth:
                sharp.append(False)
            else:
                sharp.append(e.calc_face_angle(0) > lim)
        else:
            sharp.append(True)
    bm.free()
    attr = me.attributes.get('sharp_edge') or me.attributes.new('sharp_edge', 'BOOLEAN', 'EDGE')
    for i, s in enumerate(sharp):
        attr.data[i].value = s


def join(objs, name):
    """Join meshes into the first one (vertex groups and UVs merge by name)."""
    base = objs[0]
    with bpy.context.temp_override(active_object=base, selected_editable_objects=objs, object=base):
        bpy.ops.object.join()
    base.name = name
    base.data.name = name
    return base


def tri_count(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


# Stress poses for the hidden-face cull, on top of the first take's first frame: what a
# take written later (a sit, a kneel, arms raised, the head turned, the mouth open) can
# uncover. (bone, armature-space axis, degrees), parents first; bones missing are skipped.
CULL_POSES = [
    [('upperarm_l', (0, 1, 0), -80), ('upperarm_r', (0, 1, 0), 80)],                       # arms out level
    [('upperarm_l', (0, 1, 0), -150), ('upperarm_r', (0, 1, 0), 150)],                     # arms up
    [('upperarm_l', (1, 0, 0), 85), ('upperarm_r', (1, 0, 0), 85), ('lowerarm_l', (1, 0, 0), 60), ('lowerarm_r', (1, 0, 0), 60)],  # reaching forward
    [('upperarm_l', (1, 0, 0), -50), ('upperarm_r', (1, 0, 0), -50), ('lowerarm_l', (1, 0, 0), -110), ('lowerarm_r', (1, 0, 0), -110)],  # hugging / elbows bent
    [('upperarm_l', (0, 0, 1), 60), ('upperarm_r', (0, 0, 1), -60), ('clavicle_l', (0, 1, 0), -15), ('clavicle_r', (0, 1, 0), 15)],
    [('thigh_l', (1, 0, 0), -95), ('thigh_r', (1, 0, 0), -95), ('calf_l', (1, 0, 0), 95), ('calf_r', (1, 0, 0), 95)],   # sitting
    [('thigh_l', (1, 0, 0), -120), ('thigh_r', (1, 0, 0), 10), ('calf_l', (1, 0, 0), 140), ('calf_r', (1, 0, 0), 100)],  # kneeling
    [('thigh_l', (0, 1, 0), 35), ('thigh_r', (0, 1, 0), -35), ('thigh_l', (1, 0, 0), 40), ('thigh_r', (1, 0, 0), -40)],  # legs apart, a stride
    [('spine_01', (1, 0, 0), 25), ('spine_02', (1, 0, 0), 25), ('spine_03', (1, 0, 0), 20), ('neck_01', (1, 0, 0), 30), ('head', (1, 0, 0), 25)],  # bent over, head down
    [('spine_02', (1, 0, 0), -20), ('spine_03', (1, 0, 0), -15), ('neck_01', (1, 0, 0), -35), ('head', (1, 0, 0), -30)],  # looking up
    [('spine_02', (0, 0, 1), 30), ('spine_03', (0, 0, 1), 25), ('neck_01', (0, 0, 1), 45), ('head', (0, 0, 1), 40), ('spine_02', (0, 1, 0), 15)],
    [('spine_02', (0, 0, 1), -30), ('spine_03', (0, 0, 1), -25), ('neck_01', (0, 0, 1), -45), ('head', (0, 0, 1), -40), ('spine_02', (0, 1, 0), -15)],
    [('jaw', (1, 0, 0), 22), ('head', (0, 1, 0), 30)],                                       # mouth open, head tilted
    [('jaw', (1, 0, 0), 22), ('head', (0, 1, 0), -30)],
]


def _hemisphere(n=48, max_deg=82.0):
    """Ray directions round +Z (a spiral over the cap up to max_deg from the pole)."""
    out = []
    zmin = math.cos(math.radians(max_deg))
    ga = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(n):
        z = 1.0 - (1.0 - zmin) * (i + 0.5) / n
        r = math.sqrt(max(0.0, 1.0 - z * z))
        out.append(Vector((math.cos(ga * i) * r, math.sin(ga * i) * r, z)))
    return out


def cull_hidden_faces(obs, ao, actions, keep_groups=(), optional=(), poses=None, samples_per_take=6, rays=48, report=True):
    """
    Delete the faces no pose can show (LOD-quality decimation without touching the
    silhouette): the scalp under the hair shell, a limb's end inside the trunk, the body
    under a fixed housing, the inside of a doubled hem. A face is visible in a pose if a
    ray from it (its centre or a point near a corner, nudged off the surface) leaves the
    character in any direction within 82 degrees of its normal. Poses: frames of every
    take, then CULL_POSES on top of the first take's first frame. A face visible in one
    pose is kept. `optional` meshes (a removable suit, a badge, an apron: the game can
    hide them) never hide another mesh's faces; faces with a vertex in `keep_groups`
    (eyelids, scaled shut by a blink) are always kept. The armature is left on the first
    take's frame 0. Returns {object name: faces removed}.
    """
    from mathutils.bvhtree import BVHTree
    sc = bpy.context.scene
    dg = bpy.context.evaluated_depsgraph_get()
    poses = CULL_POSES if poses is None else poses
    optional = set(o.name for o in optional)
    dirs = _hemisphere(rays)
    keep = {}
    for ob in obs:
        gidx = {g.index for g in ob.vertex_groups if g.name in keep_groups}
        kv = {v.index for v in ob.data.vertices if any(g.group in gidx and g.weight > 0 for g in v.groups)}
        keep[ob.name] = {p.index for p in ob.data.polygons if any(i in kv for i in p.vertices)}
    visible = {ob.name: set(keep[ob.name]) for ob in obs}
    offsets = {}

    def escapes(t, o, d, own):
        # a curved quad can hide its own centre under one of its two triangles: a hit on
        # the face itself (or within a millimetre of the start) is passed through
        for _ in range(4):
            loc, _n, idx, dist = t.ray_cast(o, d, 20.0)
            if loc is None:
                return True
            if idx != own and dist > 0.001:
                return False
            o = loc + d * 0.0002
        return False

    def test_pose():
        bpy.context.view_layer.update()
        dgv = bpy.context.evaluated_depsgraph_get()
        geo = {}
        for ob in obs:
            ev = ob.evaluated_get(dgv)
            me = ev.to_mesh()
            M = ev.matrix_world
            co = [M @ v.co for v in me.vertices]
            ev.to_mesh_clear()
            polys = [tuple(p.vertices) for p in ob.data.polygons]
            geo[ob.name] = (co, polys)

        def tree(names):
            verts, faces = [], []
            for nm in names:
                co, polys = geo[nm]
                o = len(verts)
                if nm == names[-1] or nm not in offsets:
                    offsets.setdefault(nm, len(faces))
                verts += co
                faces += [tuple(o + i for i in p) for p in polys]
            return BVHTree.FromPolygons(verts, faces, epsilon=0.0)
        offsets.clear()
        base = [o.name for o in obs if o.name not in optional]
        t_all = tree([o.name for o in obs])
        t_base = tree(base) if len(base) < len(obs) else t_all
        for ob in obs:
            nm = ob.name
            co, polys = geo[nm]
            # an optional part is hidden by everything; the rest only by what is always there
            t = t_all if nm in optional else (tree(base + [nm]) if nm not in base else t_base)
            vis = visible[nm]
            off = offsets[nm]
            for fi, p in enumerate(polys):
                if fi in vis:
                    continue
                pts = [co[i] for i in p]
                c = sum(pts, Vector()) / len(pts)
                n = (pts[1] - pts[0]).cross(pts[2] - pts[0])
                if len(pts) > 3:
                    n = n + (pts[2] - pts[0]).cross(pts[3] - pts[0])
                if n.length < 1e-12:
                    vis.add(fi)
                    continue
                n.normalize()
                q = n.to_track_quat('Z', 'Y').to_matrix()
                world_dirs = [q @ d for d in dirs]
                found = False
                for s in [c] + [c.lerp(x, 0.7) for x in pts]:
                    o = s + n * 0.0006
                    for d in world_dirs:
                        if escapes(t, o, d, off + fi):
                            found = True
                            break
                    if found:
                        break
                if found:
                    vis.add(fi)

    ad = ao.animation_data
    for act in actions:
        ad.action = act
        f0, f1 = (int(x) for x in act.frame_range)
        for k in range(samples_per_take):
            sc.frame_set(f0 + round((f1 - f0) * k / samples_per_take))
            test_pose()
    # stress poses on top of the first take's frame 0
    ad.action = actions[0]
    sc.frame_set(int(actions[0].frame_range[0]))
    bpy.context.view_layer.update()
    basis = {pb.name: pb.matrix_basis.copy() for pb in ao.pose.bones}
    ad.action = None
    names = set(ao.pose.bones.keys())
    for pose in poses:
        for pb in ao.pose.bones:
            pb.rotation_mode = 'QUATERNION'
            pb.matrix_basis = basis[pb.name]
        bpy.context.view_layer.update()
        for bone, axis, deg in pose:
            if bone in names:
                pose_rotate(ao, bone, axis, deg)
        test_pose()
    for pb in ao.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    ad.action = actions[0]
    sc.frame_set(int(actions[0].frame_range[0]))
    removed = {}
    for ob in obs:
        me = ob.data
        dead = [p.index for p in me.polygons if p.index not in visible[ob.name]]
        removed[ob.name] = len(dead)
        if os.environ.get('CK_CULL_DUMP'):
            for i in dead:
                p = me.polygons[i]
                print('[cull]', ob.name, i, tuple(round(x, 3) for x in p.center), tuple(round(x, 2) for x in p.normal))
        if not dead:
            continue
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in dead], context='FACES_ONLY')
        loose = [v for v in bm.verts if not v.link_faces]
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
        bm.to_mesh(me)
        bm.free()
        me.update()
    if report:
        print(f'[charkit] hidden faces culled: {removed}')
    return removed


# Where triangles go first when a character is over budget: the parts that are a few
# pixels on a 320x240 frame (fingers, the shoe's toe), then the limbs inside sleeves and
# trouser legs; never the head, the neck or the chest (the face and the suit's screen
# read there). (bone prefixes, the lowest ratio allowed)
DECIMATE_LADDER = [
    (('hand_',), 0.5),
    (('foot_', 'ball_'), 0.5),
    (('calf_', 'lowerarm_'), 0.6),
    (('thigh_', 'upperarm_', 'pelvis', 'spine_01'), 0.7),
]


# the shoulder line is never collapsed: a face with any vertex weighted at least
# DECIMATE_PROTECT_W on these bones stays (ART r8 #5: the upper arm's collapse reached up
# into the shoulder cap and the collar's seam and crumpled them into facets in a two-shot)
DECIMATE_PROTECT = ('clavicle_', 'neck_01', 'spine_03', 'head')
DECIMATE_PROTECT_W = 0.2


def decimate_to_budget(obs, budget, ladder=None, report=True, protect=DECIMATE_PROTECT):
    """
    Collapse-decimate faces by region (a face belongs to the bone most of its vertices
    weigh on) down the ladder until the meshes `obs` together are at or under `budget`
    triangles, each region by no more than its ratio; symmetric in X, UVs, colours and
    weights interpolated by the collapse. Faces touching a `protect` bone (the shoulder
    line, the collar, the head) are left out of every region. Returns the triangles after.
    """
    ladder = DECIMATE_LADDER if ladder is None else ladder
    total = lambda: sum(tri_count(o) for o in obs)  # noqa: E731

    def region_faces(ob, prefixes):
        names = {g.index: g.name for g in ob.vertex_groups}
        dom = {}
        guarded = set()
        for v in ob.data.vertices:
            if v.groups:
                g = max(v.groups, key=lambda g: g.weight)
                dom[v.index] = names[g.group]
                if protect and any(gg.weight >= DECIMATE_PROTECT_W and names[gg.group].startswith(protect) for gg in v.groups):
                    guarded.add(v.index)
        out = []
        for p in ob.data.polygons:
            if any(i in guarded for i in p.vertices):
                continue
            hits = sum(1 for i in p.vertices if dom.get(i, '').startswith(prefixes))
            if hits * 2 > len(p.vertices):
                out.append(p.index)
        return out
    for prefixes, min_ratio in ladder:
        need = total() - budget
        if need <= 0:
            break
        regions = [(ob, region_faces(ob, prefixes)) for ob in obs]
        rt = sum(sum(len(ob.data.polygons[i].vertices) - 2 for i in fs) for ob, fs in regions)
        if rt == 0:
            continue
        ratio = max(min_ratio, 1.0 - (need * 1.08) / rt)
        for ob, fs in regions:
            if not fs:
                continue
            bpy.context.view_layer.objects.active = ob
            for o in bpy.context.view_layer.objects:
                o.select_set(o is ob)
            me = ob.data
            for p in me.polygons:
                p.select = False
            for e in me.edges:
                e.select = False
            for v in me.vertices:
                v.select = False
            for i in fs:
                me.polygons[i].select = True
                for vi in me.polygons[i].vertices:
                    me.vertices[vi].select = True
            bpy.ops.object.mode_set(mode='EDIT')
            bpy.ops.mesh.select_mode(type='FACE')
            bpy.ops.mesh.decimate(ratio=ratio, use_symmetry=True, symmetry_axis='X')
            bpy.ops.object.mode_set(mode='OBJECT')
        if report:
            print(f'[charkit] decimated {prefixes} ({rt} triangles) by {ratio:.2f}: total {total()}')
    return total()


# ---------------------------------------------------------------------------
# shared body parts (left side; the caller mirrors)
# ---------------------------------------------------------------------------

def boot(b, ankle, splay_deg, upper, shaft, uv_upper, uv_shaft, uv_sole, uv_cap, w_foot, w_ball, w_shaft,
         sole=0.014, heel=0.026, margin=0.0045, toe_spring=0.005, ball_from=0.06):
    """
    A boot standing on the ground (z = 0) under `ankle` (x, y): a separate sole slab
    (a rubber/leather sole proud of the upper all round, a heel block at the back,
    the toe sprung up off the floor) under an upper lofted from heel to toe, and a
    shaft rising round the ankle (narrow at the ankle bones, flaring to its top).
      upper: [(yf, half_width, height)] from the heel back (yf < 0) to the toe tip,
             yf measured forward along the splayed foot from under the ankle
      shaft: [(z, rx, rf, rb)] from the foot up to the top of the shaft
    Weights: w_foot for the heel and instep, w_ball past `ball_from`, w_shaft(z) up the shaft.
    """
    sp = math.radians(splay_deg)
    d = Vector((math.sin(sp), -math.cos(sp), 0))
    a = UP.cross(d).normalized()
    c0 = Vector((ankle[0], ankle[1], 0.0))

    def sole_top(yf):
        # the heel block, its breast just behind the arch
        return sole + (heel - sole) * (1.0 - smooth(-0.035, -0.012, yf))

    def sole_bottom(yf):
        return toe_spring * smooth(upper[-2][0], upper[-1][0] + 0.01, yf)

    def wts(yf):
        t = smooth(ball_from - 0.02, ball_from + 0.03, yf)
        return lerp_w(w_foot, w_ball, t)

    # --- upper ---
    rings = []
    vl = []
    for yf, w, h in upper:
        z0 = sole_top(yf) + sole_bottom(yf) - 0.002
        pts = [(-w * 0.92, 0.0), (w * 0.92, 0.0), (w * 1.02, h * 0.22), (w * 0.93, h * 0.62), (w * 0.55, h * 0.93), (0.0, h),
               (-w * 0.55, h * 0.93), (-w * 0.93, h * 0.62), (-w * 1.02, h * 0.22)]
        rings.append(Ring(c0 + d * yf + UP * z0, pts, wts(yf), a, UP))
        vl.append((yf - upper[0][0]) / (upper[-1][0] - upper[0][0]))
    b.loft(rings, uv_upper, cap_start=True, cap_end=True, cap_rect=uv_cap, v_list=vl)
    # --- sole: outline proud of the upper by `margin`, heel block, toe spring ---
    right = [(yf, w + margin) for yf, w, h in upper]
    outline = [(w, yf) for yf, w in right] + [(0.0, upper[-1][0] + margin * 1.2)] + [(-w, yf) for yf, w in reversed(right)] + [(0.0, upper[0][0] - margin)]
    bot = [(x, y, sole_bottom(y)) for x, y in outline]
    top = [(x, y, sole_top(y) + sole_bottom(y)) for x, y in outline]
    # per-vertex weights through a lookup on the vertex's forward offset
    def wfun(p):
        yf = (Vector(p) - c0).dot(d)
        return wts(yf)
    b.loft([Ring(c0, bot, wfun, a, d), Ring(c0, top, wfun, a, d)], uv_sole, cap_start=True, smooth=False, v_list=[0.0, 1.0])
    # --- shaft round the ankle ---
    srings = []
    for z, rx, rf, rb in shaft:
        srings.append(Ring((ankle[0], ankle[1], z), prof(10, rx, rf, rb, 2.0), w_shaft(z)))
    zt, rx, rf, rb = shaft[-1]
    srings.append(Ring((ankle[0], ankle[1], zt - 0.008), prof(10, rx * 0.86, rf * 0.86, rb * 0.86, 2.0), w_shaft(zt)))
    vls = [(z - shaft[0][0]) / (zt - shaft[0][0]) * 0.9 for z, *_ in shaft] + [1.0]
    b.loft(srings, uv_shaft, v_list=vls)


def hand(b, wrist, down, turn_deg, palm, fingers, thumb, w, uv_palm, uv_finger, uv_thumb, finger_sides=4):
    """
    A hand hanging from `wrist` along `down` (unit, roughly -Z), its palm turned
    `turn_deg` from facing the thigh toward the back. palm: [(along, half_thick,
    half_width)]; fingers: [(offset across the knuckles, length, radius, curl)],
    hanging from the palm's last ring and curling in toward the palm side; thumb:
    [(along, across, out, radius)] points in the hand frame (a split thumb, apart from
    the fingers). uv_finger(k) gives finger k's atlas rect.
    """
    D = Vector(down).normalized()
    t = math.radians(turn_deg)
    HA0 = Vector((math.cos(t), -math.sin(t), 0))
    HA = (HA0 - D * HA0.dot(D)).normalized()      # out of the back of the hand
    HB = D.cross(HA).normalized()                 # across the knuckles
    if HB.y > 0:
        HB = -HB                                  # -HB: the index side, forward
    wc = Vector(wrist)
    pr = []
    for along, ta, tb in palm:
        pr.append(Ring(wc + D * along, [(x * ta / 0.02, y * tb / 0.04) for x, y in prof(8, 0.02, 0.04, 0.04, 2.6)], w, HA, HB))
    b.loft(pr, uv_palm, cap_end=True, v_range=(1.0, 0.3))
    kl = palm[-1][0] - 0.006
    for k, (off, ln, r, curl) in enumerate(fingers):
        base = wc + D * kl + HB * off
        pts = []
        n = 3
        for i in range(n + 1):
            u = i / n
            ang = curl * u * u
            pts.append(base + D * ln * u * math.cos(ang) - HA * ln * u * math.sin(ang) * 0.9)
        fr = []
        for i, c in enumerate(pts):
            dd = pts[min(i + 1, n)] - pts[max(i - 1, 0)]
            aa, bb = frame_for(dd, HB)
            rr = r * (1.0 - 0.2 * i / n)
            fr.append(Ring(c, prof(finger_sides, rr, rr * 1.05, rr, 2.0, rot=math.pi / finger_sides), w, aa, bb))
        b.loft(fr, uv_finger(k), cap_end=True)
    tp = [wc + D * al - HB * ac - HA * ou for al, ac, ou, r in thumb]
    tr = []
    for i, c in enumerate(tp):
        dd = tp[min(i + 1, len(tp) - 1)] - tp[max(i - 1, 0)]
        aa, bb = frame_for(dd, -HB)
        r = thumb[i][3]
        tr.append(Ring(c, prof(5, r, r, r, 2.0), w, aa, bb))
    b.loft(tr, uv_thumb, cap_end=True)


# ---------------------------------------------------------------------------
# skeleton
# ---------------------------------------------------------------------------

# the jaw: one bone, child of `head`, from the hinge (just in front of the ears, on the
# midline) to the point of the chin. Not on the UE4 Mannequin (UE5's MetaHuman face rig has
# FACIAL_C_Jaw; retargeting leaves it alone). Idles never key it (key_idle(skip=(JAW_BONE,))),
# so the game drives it freely: src/assets/modelAnimation.ts `talk(obj, amount)` turns it
# about the character's left-right axis, positive opens, JAW_OPEN_DEG at amount 1.
JAW_BONE = 'jaw'
JAW_OPEN_DEG = 7.0
# Expression bones (peoplekit heads): the inner brows and the mouth's corners, moved (not
# turned) by a take to set the face's expression; every take keys their location (rest
# when it sets none), so a cross-fade between takes blends the expression too.
FACE_BONES = ('brow_l', 'brow_r', 'lip_corner_l', 'lip_corner_r')


def jaw_bone(hinge, chin, parent='head'):
    """The jaw bone tuple for make_armature: (name, parent, head, tail, roll)."""
    return (JAW_BONE, parent, tuple(hinge), tuple(chin), 0)


def jaw_weight(a_deg, z, z_lips, z_chin, z_throat, corner=(3.0, 14.0), side=(40.0, 125.0)):
    """
    How much of a head-loft vertex at column angle a_deg (0 = the face's centre line)
    and height z the jaw carries: all of the lower lip and chin, fading toward the jaw's
    angle round the sides (`side` degrees) and down the throat (z_throat .. z_chin), and
    pinched to nothing at the mouth's corners on the lips' own row (`corner` degrees), so
    the mouth opens lens-shaped and only inside the painted lips (a wider opening showed
    the slot as a dark dash past the lip's corner in close-ups). Rows above z_lips: 0.
    """
    aa = abs(a_deg)
    if z > z_lips + 1e-6:
        return 0.0
    if z > z_lips - 1e-4:
        return 1.0 - smooth(corner[0], corner[1], aa)
    k = 1.0 - smooth(side[0], side[1], aa)
    return k * smooth(z_throat, z_chin, z)


def mouth_slot(b, upper, lower, cols, center, uv_rect, depth=0.012, w_inner=None):
    """
    The mouth's opening for a head loft split at the lips' line: `upper` and `lower` are
    the vertex ids of two coincident rings (the lower one skinned to the jaw, the upper
    to the head), `cols` the consecutive column indices round the front the mouth spans.
    Adds a slot folding `depth` metres in toward `center` (the skull's centre) and back:
    at rest it closes to a line inside the head; when the jaw drops it opens into a dark
    mouth (uv_rect: a dark region of the atlas). w_inner: weights of the inner fold
    (default half head, half jaw). 4 triangles per column span.
    """
    w_in = w_inner or {'head': 0.5, JAW_BONE: 0.5}
    C = Vector(center)
    # the split rings shade as one surface: to_object welds their normals (and leaves the
    # slot's own faces out of them), so no shading seam runs across the face at the lips
    b.__dict__.setdefault('normal_welds', []).extend((upper[j], lower[j]) for j in range(len(upper)))
    f0 = len(b.faces)
    inner = {}
    for j in cols:
        p = b.co[upper[j]]
        # the inner fold carries half of what its column's lower lip carries (w_inner's
        # split at the centre): where the lips stay shut (the corners) it stays put, so
        # the bag never swings out through the cheek beside the mouth
        kj = b.w[lower[j]].get(JAW_BONE, 0.0) / (sum(b.w[lower[j]].values()) or 1.0)
        w_j = w_in if w_inner else {'head': 1.0 - 0.5 * kj, JAW_BONE: 0.5 * kj}
        inner[j] = b.vert(p + (C - p).normalized() * depth, w_j)
    n = len(cols)
    for k in range(n - 1):
        j0, j1 = cols[k], cols[k + 1]
        u0, u1 = k / (n - 1), (k + 1) / (n - 1)
        for ring, va, dz in ((upper, 1.0, -1.0), (lower, 0.0, 1.0)):
            q = [ring[j0], ring[j1], inner[j1], inner[j0]]
            uv = [b.uv(uv_rect, u0, va), b.uv(uv_rect, u1, va), b.uv(uv_rect, u1, 0.5), b.uv(uv_rect, u0, 0.5)]
            # the upper flap faces down and out of the face, the lower one up and out
            p0, p1, p2 = b.co[q[0]], b.co[q[1]], b.co[q[2]]
            nrm = (p1 - p0).cross(p2 - p0)
            want = ((p0 + p1) / 2 - C).normalized() + Vector((0, 0, dz))
            if nrm.dot(want) < 0:
                q.reverse()
                uv.reverse()
            b.face(q, uv, True)
    b.__dict__.setdefault('weld_skip_faces', set()).update(range(f0, len(b.faces)))
    return inner


def weld_normals(me, pairs, skip_faces=()):
    """
    Give coincident vertex pairs (two rings of a split loft) one shared normal (area-weighted
    over both sides' faces, `skip_faces` left out) as custom split normals; every other corner
    keeps the normal it has (smooth groups and sharp edges as set).
    """
    me.update()
    skip = set(skip_faces)
    want = {v for pr in pairs for v in pr}
    acc = {v: Vector() for v in want}
    for p in me.polygons:
        if p.index in skip:
            continue
        n = p.normal * p.area
        for v in p.vertices:
            if v in want:
                acc[v] += n
    shared = {}
    for a, c in pairs:
        n = (acc[a] + acc[c]).normalized()
        shared[a] = shared[c] = n
    cn = [Vector(c.vector) for c in me.corner_normals]
    for p in me.polygons:
        if p.index in skip:
            continue
        for li in p.loop_indices:
            v = me.loops[li].vertex_index
            if v in shared:
                cn[li] = shared[v]
    # the mouth slot's own faces (skip_faces) face up and down into the mouth: lit by
    # their true normals, an overhead room light left the open mouth pitch black, a wide
    # black crescent in close-ups. They take the lips' welded normal instead, so the
    # inside of the mouth shades like the lips round it (its painted colour darkens it)
    for p in me.polygons:
        if p.index not in skip:
            continue
        ns = [shared[v] for v in p.vertices if v in shared]
        if not ns:
            continue
        n = sum(ns, Vector()).normalized()
        for li in p.loop_indices:
            cn[li] = n
    me.normals_split_custom_set(cn)



def bend_normals(me, fn):
    """
    Bend shading normals, the way a lighter would paint them: fn(co, normal, uv) -> (target, k)
    or None; the corner's normal goes k of the way to `target` (a direction). Keeps every other
    corner's normal (custom normals already set included). For a surface whose true normal
    faces away from every light the scene has (a throat under the jaw, facing down at a 45
    degree slope): it shades like the soft, bounce-lit form it is instead of a black band.
    """
    me.update()
    cn = [Vector(c.vector) for c in me.corner_normals]
    uvd = me.uv_layers[0].data
    hit = False
    for p in me.polygons:
        for li in p.loop_indices:
            v = me.vertices[me.loops[li].vertex_index]
            r = fn(v.co, cn[li], tuple(uvd[li].uv))
            if r is None:
                continue
            t, k = r
            cn[li] = cn[li].lerp(Vector(t).normalized(), k).normalized()
            hit = True
    if hit:
        me.normals_split_custom_set(cn)

def make_armature(bones, name='Armature'):
    """
    bones: list of (name, parent, head, tail, roll_deg). Returns the armature object.
    The object is named "Armature" so Unreal's FBX import drops it and the real
    "root" bone becomes the skeleton's root, as on the Mannequin.
    """
    arm = bpy.data.armatures.new(name)
    ao = bpy.data.objects.new(name, arm)
    bpy.context.scene.collection.objects.link(ao)
    bpy.context.view_layer.objects.active = ao
    bpy.ops.object.mode_set(mode='EDIT')
    for bname, parent, head, tail, roll in bones:
        eb = arm.edit_bones.new(bname)
        eb.head = head
        eb.tail = tail
        eb.roll = math.radians(roll)
        if parent:
            eb.parent = arm.edit_bones[parent]
            eb.use_connect = False
    bpy.ops.object.mode_set(mode='OBJECT')
    return ao


def mirror_bones(bones):
    """Add the _r copy of every _l bone (mirrored across X, roll negated)."""
    out = list(bones)
    for bname, parent, h, t, roll in bones:
        if bname.endswith('_l'):
            p = parent[:-2] + '_r' if parent and parent.endswith('_l') else parent
            out.append((bname[:-2] + '_r', p, (-h[0], h[1], h[2]), (-t[0], t[1], t[2]), -roll))
    return out


def bind(mesh_obs, ao):
    for ob in mesh_obs:
        ob.parent = ao
        m = ob.modifiers.new('Armature', 'ARMATURE')
        m.object = ao


def eval_coords(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = ev.to_mesh()
    co = [v.co.copy() for v in me.vertices]
    ev.to_mesh_clear()
    return co


def pose_rotate(ao, bone, axis, angle_deg):
    """Rotate a pose bone about an armature-space axis through its head (relative to its current pose)."""
    bpy.context.view_layer.update()
    pb = ao.pose.bones[bone]
    pb.rotation_mode = 'QUATERNION'
    M = pb.matrix.copy()
    h = M.to_translation()
    R = Matrix.Rotation(math.radians(angle_deg), 4, Vector(axis))
    pb.matrix = Matrix.Translation(h) @ R @ Matrix.Translation(-h) @ M
    bpy.context.view_layer.update()


def rebind_rest(ao, mesh_obs, rotations):
    """
    Make a new rest pose: pose the bones (rotations: list of (bone, axis, deg)), bake the
    deformation into the meshes, then move the bones' rest to the pose. Used to turn the
    authored pose (arms hanging as the character stands) into the Mannequin-like A-pose
    rest, so the authored shape is what the idle animation shows.
    """
    for pb in ao.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
    for bone, axis, deg in rotations:
        pose_rotate(ao, bone, axis, deg)
    bpy.context.view_layer.update()
    for ob in mesh_obs:
        co = eval_coords(ob)
        for v, c in zip(ob.data.vertices, co):
            v.co = c
        ob.data.update()
    mats = {pb.name: pb.matrix.copy() for pb in ao.pose.bones}
    bpy.context.view_layer.objects.active = ao
    bpy.ops.object.mode_set(mode='EDIT')
    for eb in ao.data.edit_bones:
        eb.matrix = mats[eb.name]
    bpy.ops.object.mode_set(mode='OBJECT')
    for pb in ao.pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
    bpy.context.view_layer.update()


# ---------------------------------------------------------------------------
# animation
# ---------------------------------------------------------------------------

def plant_feet(ao, targets, sides=('l', 'r'), iters=3):
    """
    Keep the ankles where they stand at rest while the pelvis sways: swing each thigh
    about the forward axis (Y) until the ankle's x is back on its target, then
    counter-roll the foot so the sole stays flat. targets: side -> rest ankle (Vector).
    """
    for sd in sides:
        total = 0.0
        for _ in range(iters):
            bpy.context.view_layer.update()
            th = ao.pose.bones['thigh_' + sd]
            ank = ao.pose.bones['calf_' + sd].tail
            h = th.head
            v = ank - h
            if abs(v.z) < 1e-6:
                break
            a = (targets[sd].x - ank.x) / v.z
            # rotation about +Y: x' = x cos a + z sin a, so dx ~ z * a
            pose_rotate(ao, 'thigh_' + sd, (0, 1, 0), math.degrees(a))
            total += a
        pose_rotate(ao, 'foot_' + sd, (0, 1, 0), -math.degrees(total))


def key_idle(ao, action_name, seconds, fps, pose_fn, step=2, post=None, skip=()):
    """
    Key an idle clip: pose_fn(t) returns a list of (bone, axis, deg) rotations (applied
    in order, armature-space axes through each bone's head, so list parents first)
    and a dict of bone -> armature-space translation, optionally a third dict of
    bone -> local scale (keyed for exactly the bones it names, e.g. eyelids that blink). Keys every `step` frames,
    quaternions on all deform bones but `skip` (bones left free for the game to drive)
    so the clip loops cleanly.
    """
    sc = bpy.context.scene
    sc.render.fps = fps
    frames = int(round(seconds * fps))
    sc.frame_start = 0
    sc.frame_end = frames
    ao.animation_data_create()
    act = bpy.data.actions.new(action_name)
    act.use_fake_user = True
    ao.animation_data.action = act
    for f in list(range(0, frames, step)) + [frames]:
        t = f / fps
        for pb in ao.pose.bones:
            pb.rotation_mode = 'QUATERNION'
            pb.rotation_quaternion = (1, 0, 0, 0)
            pb.location = (0, 0, 0)
            pb.scale = (1, 1, 1)
        res = pose_fn(t % seconds if f < frames else 0.0)
        rots, locs = res[0], res[1]
        scales = res[2] if len(res) > 2 else {}
        for bone, sc3 in scales.items():
            ao.pose.bones[bone].scale = sc3
        bpy.context.view_layer.update()
        for bone, off in locs.items():
            pb = ao.pose.bones[bone]
            M = pb.matrix.copy()
            M.translation = M.translation + Vector(off)
            pb.matrix = M
            bpy.context.view_layer.update()
        for bone, axis, deg in rots:
            pose_rotate(ao, bone, axis, deg)
        if post:
            post(ao, t)
        for pb in ao.pose.bones:
            if pb.name in skip:
                continue
            pb.keyframe_insert('rotation_quaternion', frame=f)
            if pb.name in ('pelvis', 'root') or pb.name in FACE_BONES:
                pb.keyframe_insert('location', frame=f)
            if pb.name in scales:
                pb.keyframe_insert('scale', frame=f)
    # linear-ish: keys are dense, keep Blender's default bezier (smooth through samples)
    for pb in ao.pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
        pb.scale = (1, 1, 1)
    sc.frame_set(0)
    return act


HAND_GROUPS = ('hand_l', 'hand_r')


def assert_hands_clear(ao, body, screens, actions, samples=8, margin=0.015, behind=0.22, in_front=0.12, min_weight=0.5):
    """
    Build-time acting check: in every take (`actions`, `samples` frames each, the ends
    included) no vertex of the hands (weighted >= min_weight to hand_l / hand_r) may enter
    a screen's box: the posed glass rectangle grown by `margin` round its edges, from
    `behind` m back into the housing to `in_front` m out of the glass. A hand in it passes
    through the CRT, or lies across the glass close enough that every front camera sees
    it painted over the static (the 1.4 back step's clasped hands). Raises listing every take, frame and hand.
    Returns {take: closest clearance in metres} for the build log.
    """
    import numpy as np
    sc = bpy.context.scene
    groups = {body.vertex_groups[n].index: n for n in HAND_GROUPS if n in body.vertex_groups}
    hand = {}
    for v in body.data.vertices:
        for g in v.groups:
            if g.group in groups and g.weight >= min_weight:
                hand[v.index] = groups[g.group]
    if not hand or not screens:
        return {}
    idx = np.array(sorted(hand), dtype=np.int64)
    side = [hand[i] for i in idx]
    active = ao.animation_data.action
    fails, report = [], {}
    for act in actions:
        ao.animation_data.action = act
        f0, f1 = (int(round(x)) for x in act.frame_range)
        frames = sorted({int(round(f0 + (f1 - f0) * k / max(1, samples - 1))) for k in range(samples)})
        best = 1e9
        for f in frames:
            sc.frame_set(f)
            dg = bpy.context.evaluated_depsgraph_get()
            ev = body.evaluated_get(dg)
            me = ev.to_mesh()
            co = np.empty(len(me.vertices) * 3, np.float64)
            me.vertices.foreach_get('co', co)
            ev.to_mesh_clear()
            co = co.reshape(-1, 3)[idx]
            co = co @ np.array(body.matrix_world.to_3x3()).T + np.array(body.matrix_world.translation)
            for scr in screens:
                se = scr.evaluated_get(dg)
                sm = se.to_mesh()
                sv = np.empty(len(sm.vertices) * 3, np.float64)
                sm.vertices.foreach_get('co', sv)
                nrm = Vector(sm.polygons[0].normal)
                se.to_mesh_clear()
                sv = sv.reshape(-1, 3) @ np.array(scr.matrix_world.to_3x3()).T + np.array(scr.matrix_world.translation)
                n = np.array(scr.matrix_world.to_3x3() @ nrm)
                n /= np.linalg.norm(n)
                c = sv.mean(axis=0)
                # in-plane axes: the glass's principal directions with the normal taken out
                q = sv - c
                q = q - np.outer(q @ n, n)
                _, _, vt = np.linalg.svd(q, full_matrices=False)
                ax, ay = vt[0], vt[1]
                hx, hy = np.abs(q @ ax).max() + margin, np.abs(q @ ay).max() + margin
                r = co - c
                px, py, pd = r @ ax, r @ ay, r @ n
                inside = (np.abs(px) < hx) & (np.abs(py) < hy) & (pd > -behind) & (pd < in_front)
                # clearance: how far outside the box the nearest hand vertex is (negative = inside)
                gap = np.maximum.reduce([np.abs(px) - hx, np.abs(py) - hy, -behind - pd, pd - in_front])
                best = min(best, float(gap.min()))
                if inside.any():
                    sides = sorted({side[k] for k in np.nonzero(inside)[0]})
                    fails.append(f'{act.name} frame {f}: {", ".join(sides)} inside {scr.name} (by {-float(gap.min()) * 1000:.0f} mm)')
        report[act.name] = best
    ao.animation_data.action = active
    sc.frame_set(0)
    if fails:
        msg = '[charkit] hands pass through a suit screen:\n  ' + '\n  '.join(fails)
        if os.environ.get('CK_HANDS_WARN'):  # CK_HANDS_WARN=1: report only (while posing a take)
            print(msg)
            return report
        raise RuntimeError(msg)
    print('[charkit] hands clear of the screens: ' + ', '.join(f'{k} {v * 1000:.0f} mm' for k, v in report.items()))
    return report


def bone_head_world(ao, bone):
    bpy.context.view_layer.update()
    return (ao.matrix_world @ ao.pose.bones[bone].head).copy()


# ---------------------------------------------------------------------------
# baking
# ---------------------------------------------------------------------------

def bake_ao_vertex_colors(ob, others=(), samples=64, distance=0.35, floor=True, strength=1.0, tint=(1.0, 1.0, 1.0), lift=0.0):
    """
    Ambient occlusion into a byte corner colour attribute "Col" (used by both the web
    build, as COLOR_0, and Unreal, as vertex colour). A floor plane is added for the bake
    so feet and hems darken toward the ground. lift raises the darkest value.
    """
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.world = sc.world or bpy.data.worlds.new('World')
    sc.world.light_settings.distance = distance
    plane = None
    if floor:
        bpy.ops.mesh.primitive_plane_add(size=6, location=(0, 0, -0.001))
        plane = bpy.context.active_object
    me = ob.data
    ca = me.color_attributes.get('Col') or me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    me.color_attributes.active_color = ca
    me.attributes.active_color = ca
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    sc.render.bake.target = 'VERTEX_COLORS'
    bpy.ops.object.bake(type='AO')
    # strength / lift / tint
    for d in ca.data:
        c = d.color
        a = c[0]
        a = 1 - (1 - a) * strength
        a = lift + (1 - lift) * a
        d.color = (a * tint[0], a * tint[1], a * tint[2], 1.0)
    if plane:
        bpy.data.objects.remove(plane, do_unlink=True)
    return ca


def multiply_vertex_colors(ob, fn):
    """fn(co, normal) -> factor; multiplies the "Col" attribute per corner."""
    me = ob.data
    ca = me.color_attributes['Col']
    for p in me.polygons:
        for li in p.loop_indices:
            vi = me.loops[li].vertex_index
            f = fn(me.vertices[vi].co, me.vertices[vi].normal)
            c = ca.data[li].color
            ca.data[li].color = (c[0] * f, c[1] * f, c[2] * f, 1.0)


def floor_vertex_colors(ob, floor, groups, min_weight=0.5, uv_min=None):
    """
    Raise the "Col" (AO) of vertices skinned >= min_weight to `groups` to at least `floor`
    (uv_min (u, v): only the corners whose UV is at or past it, e.g. the head's skin region).
    The head and its hair: hair hanging a few millimetres off the cheek baked a near-black
    ring round the face and the curtain's inner side, which the PS1 snap drew as a jagged
    dark outline on every silhouette in close-ups (the hair's own colour and the face's
    painted shading carry the form there instead).
    """
    me = ob.data
    ca = me.color_attributes['Col']
    gi = {ob.vertex_groups[n].index for n in groups if n in ob.vertex_groups}
    hit = set()
    for v in me.vertices:
        if sum(g.weight for g in v.groups if g.group in gi) >= min_weight:
            hit.add(v.index)
    uvd = me.uv_layers[0].data if uv_min else None
    for p in me.polygons:
        for li in p.loop_indices:
            if me.loops[li].vertex_index in hit:
                if uvd is not None and (uvd[li].uv[0] < uv_min[0] or uvd[li].uv[1] < uv_min[1]):
                    continue
                c = ca.data[li].color
                ca.data[li].color = (max(c[0], floor), max(c[1], floor), max(c[2], floor), 1.0)
    return len(hit)


# ---------------------------------------------------------------------------
# texture painting (numpy, rows bottom-up like Blender's pixels)
# ---------------------------------------------------------------------------

# shipped textures are at most this many pixels across (Painter.save; art/README.md)
SHIP_TEXTURE = 256


class Painter:
    def __init__(self, size=ATLAS, seed=1):
        self.n = size
        self.img = np.zeros((size, size, 3), np.float32)
        self.rng = np.random.default_rng(seed)

    def hex(self, h):
        h = h.lstrip('#')
        return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], np.float32)

    def region(self, r):
        x0, y0, x1, y1 = r
        return self.img[y0:y1, x0:x1]

    def fill(self, r, col):
        self.region(r)[:] = self.hex(col) if isinstance(col, str) else col

    def gradient_v(self, r, top, bottom):
        reg = self.region(r)
        h = reg.shape[0]
        t = np.linspace(0, 1, h, dtype=np.float32)[:, None, None]
        reg[:] = self.hex(bottom) * (1 - t) + self.hex(top) * t

    def value_noise(self, w, h, cell, wrap_x=True):
        gx = max(1, int(math.ceil(w / cell))) + 1
        gy = max(1, int(math.ceil(h / cell))) + 1
        g = self.rng.random((gy, gx)).astype(np.float32)
        if wrap_x:
            g[:, -1] = g[:, 0]
        ys = np.arange(h) / cell
        xs = np.arange(w) / cell
        y0 = np.floor(ys).astype(int)
        x0 = np.floor(xs).astype(int)
        fy = (ys - y0)[:, None]
        fx = (xs - x0)[None, :]
        fy = fy * fy * (3 - 2 * fy)
        fx = fx * fx * (3 - 2 * fx)
        a = g[y0][:, x0]
        b = g[y0][:, x0 + 1]
        c = g[y0 + 1][:, x0]
        d = g[y0 + 1][:, x0 + 1]
        return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy

    def noise(self, r, cell, amp, wrap_x=True):
        """Multiply by (1 + amp * (noise - 0.5) * 2)."""
        reg = self.region(r)
        h, w = reg.shape[:2]
        nz = self.value_noise(w, h, cell, wrap_x)
        reg *= (1 + amp * (nz - 0.5) * 2)[:, :, None]

    def speckle(self, r, amount, amp):
        reg = self.region(r)
        h, w = reg.shape[:2]
        m = self.rng.random((h, w)) < amount
        f = 1 + amp * (self.rng.random((h, w)) - 0.5) * 2
        reg *= np.where(m, f, 1.0)[:, :, None]

    def vstreaks(self, r, amp, width=1, density=0.5, taper=True):
        """Vertical fold streaks (cloth hanging): random columns darker/lighter, fading at the top."""
        reg = self.region(r)
        h, w = reg.shape[:2]
        col = np.ones(w, np.float32)
        x = 0
        while x < w:
            if self.rng.random() < density:
                f = 1 + amp * (self.rng.random() - 0.6) * 2
                col[x:x + width] *= f
            x += width
        prof = np.ones(h, np.float32)
        if taper:
            prof = np.linspace(1.0, 0.35, h, dtype=np.float32)
        reg *= (1 + (col[None, :] - 1) * prof[:, None])[:, :, None]

    def hline(self, r, y, f, thick=1, x0=0, x1=None):
        reg = self.region(r)
        x1 = reg.shape[1] if x1 is None else x1
        reg[y:y + thick, x0:x1] *= f

    def vline(self, r, x, f, thick=1, y0=0, y1=None):
        reg = self.region(r)
        y1 = reg.shape[0] if y1 is None else y1
        reg[y0:y1, x:x + thick] *= f

    def rect_mul(self, r, x0, y0, x1, y1, f):
        self.region(r)[y0:y1, x0:x1] *= f

    def rect_set(self, r, x0, y0, x1, y1, col):
        self.region(r)[y0:y1, x0:x1] = self.hex(col) if isinstance(col, str) else col

    def blob(self, r, cx, cy, rx, ry, f, soft=0.5, col=None):
        """Elliptical stain: multiply by f (or blend toward col), soft edge."""
        reg = self.region(r)
        h, w = reg.shape[:2]
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        d = np.sqrt(((xx - cx) / max(rx, 0.5)) ** 2 + ((yy - cy) / max(ry, 0.5)) ** 2)
        k = np.clip((1 - d) / max(soft, 1e-3), 0, 1)
        if col is None:
            reg *= (1 + (f - 1) * k)[:, :, None]
        else:
            c = self.hex(col)
            reg[:] = reg * (1 - (k * f)[:, :, None]) + c * (k * f)[:, :, None]

    def drip(self, r, x, y, length, f):
        reg = self.region(r)
        for i in range(length):
            yy = y - i
            if 0 <= yy < reg.shape[0] and 0 <= x < reg.shape[1]:
                reg[yy, x] *= 1 + (f - 1) * (1 - i / length)

    def posterize(self, levels=32):
        self.img = np.round(np.clip(self.img, 0, 1) * (levels - 1)) / (levels - 1)

    def save(self, path, name, ship=SHIP_TEXTURE, levels=64):
        """
        Write the texture the game and Unreal use at `path` and return it as a Blender
        image (what the material samples and the GLB embeds). Shipped textures are at
        most `ship` px (the PSX look's 64-256 px rule): a painter at a higher resolution
        (the cast's 512 px atlases, painted at 2x so a face can be painted finely) writes
        that full-resolution source to `hires/<file>` next to it and ships a box-filtered
        downsample, re-posterized to `levels` like the painted original.
        """
        os.makedirs(os.path.dirname(path), exist_ok=True)
        px = np.clip(self.img, 0, 1)
        if self.n > ship:
            src = os.path.join(os.path.dirname(path), 'hires', os.path.basename(path))
            _write_png(src, name + '_src', px)
            k = self.n // ship
            px = px.reshape(ship, k, ship, k, 3).mean(axis=(1, 3))
            if levels:
                px = np.round(px * (levels - 1)) / (levels - 1)
        return _write_png(path, name, px)


def _write_png(path, name, px):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    n = px.shape[0]
    img = bpy.data.images.new(name, n, n, alpha=False)
    rgba = np.ones((n, n, 4), np.float32)
    rgba[:, :, :3] = px
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    if name.endswith('_src'):
        bpy.data.images.remove(img)
        return None
    return img


# ---------------------------------------------------------------------------
# materials and export
# ---------------------------------------------------------------------------

def make_material(name, image=None, color=(1, 1, 1, 1), emission=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = 0.95
    bsdf.inputs['Base Color'].default_value = color
    if image is not None:
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = image
        tex.interpolation = 'Closest'
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    if emission is not None:
        bsdf.inputs['Emission Color'].default_value = emission
        bsdf.inputs['Emission Strength'].default_value = 1.0
    return m


def export_glb(path, objs):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for o in bpy.context.view_layer.objects:
        o.select_set(o in objs)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_vertex_color='ACTIVE',
        export_attributes=True,
        export_extras=True,
        export_skins=True,
        export_animations=True,
        export_animation_mode='ACTIONS',
        export_force_sampling=True,
        export_frame_step=1,
        export_def_bones=True,
        export_image_format='AUTO',
        export_materials='EXPORT',
        export_morph=False,
        export_tangents=False,
    )
    # the atlas moves to a shared file by URI, names checked (glbkit.finish_glb)
    import glbkit

    glbkit.finish_glb(path)


def export_fbx_unreal(path, objs, height_range=(1.0, 2.5)):
    """
    Unreal preset. Units: the file stays in METRES (vertex positions and bone
    translations as authored: Leah's head top is 1.688 in the file) and its
    GlobalSettings declare UnitScaleFactor 100 (one file unit = 100 cm);
    Unreal's FBX importer applies that factor, so at Import Uniform Scale 1.0
    the character arrives in centimetres (168.8 cm). Axes declared Z up / -Y
    forward (UpAxis +Z, FrontAxis +Y, CoordAxis -X), i.e. Blender's frame: the
    character faces -Y, which Unreal's import (Convert Scene on, Force Front
    XAxis off) maps to its +Y, the way the UE5 Mannequin faces. No leaf bones,
    deform bones only, nothing embedded: every texture is referenced by a path
    relative to the FBX into art/textures (fbx_texture_paths), so the file
    resolves in any checkout and its bytes do not depend on where it was built.
    assert_fbx_unreal() reads the written file back and fails the build if any
    of that is not so.

    The armature's action is exported as one take named exactly after the action
    (`A_<Name>_Idle`): it is put on an NLA strip of that name for the export (the
    all-actions mode would name the take `Armature|<action>`), then taken off again.
    """
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for o in bpy.context.view_layer.objects:
        o.select_set(o in objs)
    tracks = []
    for o in objs:
        ad = o.animation_data if o.type == 'ARMATURE' else None
        if ad and ad.action:
            act = ad.action
            tr = ad.nla_tracks.new()
            tr.name = act.name
            st = tr.strips.new(act.name, int(act.frame_range[0]), act)
            st.name = act.name
            tracks.append((ad, tr, act))
    with fbx_texture_paths(path):
        _export_fbx_character(path)
    for ad, tr, act in tracks:
        ad.nla_tracks.remove(tr)
        ad.action = act
    assert_fbx_unreal(path, height_range)


TEXTURES_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'textures')


def fbx_texture_name(img):
    """The art/textures file an image stands for: its file name (or its name), without `.NNN`."""
    import re

    raw = img.filepath_raw or img.filepath or ''
    base = os.path.basename(raw.replace('\\', '/')) if raw else ''
    if not base:
        base = re.sub(r'\.\d{3}$', '', img.name)
    if not base.lower().endswith('.png'):
        base += '.png'
    return base


@contextlib.contextmanager
def fbx_texture_paths(fbx_path):
    """
    While an FBX export runs, every texture reference it writes (Texture FileName and
    RelativeFilename, Video Path and RelativeFilename) is the POSIX path from the FBX's folder
    to the atlas's shipped source in art/textures, e.g. `../../textures/T_Leah_D.png` from
    art/export/unreal. Blender's own path modes always write an absolute FileName (STRIP: the
    output folder + the bare name, which resolves nowhere since no PNG sits beside the FBX;
    RELATIVE/ABSOLUTE: the checkout's absolute path), so the exporter's path function is
    swapped for this one: the file resolves from any checkout (Unreal's importer, the FBX SDK
    and ufbx all fall back to RelativeFilename beside the FBX) and the bytes are the same in
    every checkout. An image with no source in art/textures fails the export.
    tests/fbxExport.test.ts re-checks every committed FBX (no absolute path, every reference
    resolves to art/textures).
    """
    from io_scene_fbx import export_fbx_bin as fb

    original = fb._gen_vid_path
    base = os.path.dirname(os.path.abspath(fbx_path))

    def gen_vid_path(img, scene_data):
        src = os.path.join(TEXTURES_DIR, fbx_texture_name(img))
        if not os.path.isfile(src):
            raise RuntimeError(f'[charkit] {os.path.basename(fbx_path)}: image {img.name!r} has no source {os.path.relpath(src, os.path.dirname(TEXTURES_DIR))} (save the atlas to art/textures before export)')
        rel = os.path.relpath(src, base).replace(os.sep, '/')
        return rel, rel

    fb._gen_vid_path = gen_vid_path
    try:
        yield
    finally:
        fb._gen_vid_path = original


def _export_fbx_character(path):
    bpy.ops.export_scene.fbx(
        filepath=path,
        use_selection=True,
        object_types={'ARMATURE', 'MESH'},
        global_scale=1.0,
        apply_unit_scale=True,
        apply_scale_options='FBX_SCALE_ALL',
        axis_forward='-Y',
        axis_up='Z',
        use_space_transform=True,
        bake_space_transform=False,
        mesh_smooth_type='FACE',
        colors_type='SRGB',
        use_tspace=False,
        use_triangles=False,
        use_custom_props=False,
        add_leaf_bones=False,
        primary_bone_axis='Y',
        secondary_bone_axis='X',
        use_armature_deform_only=True,
        armature_nodetype='NULL',
        bake_anim=True,
        bake_anim_use_all_bones=True,
        bake_anim_use_nla_strips=True,
        bake_anim_use_all_actions=False,
        bake_anim_force_startend_keying=True,
        bake_anim_step=1.0,
        bake_anim_simplify_factor=0.0,
        path_mode='STRIP',  # the paths themselves come from fbx_texture_paths
        embed_textures=False,
    )


def fbx_unreal_facts(path):
    """
    What an exported FBX declares and contains, read back with Blender's own
    FBX parser: GlobalSettings units and axes, the raw vertex height range (in
    file units) and the armature node's scale.
    """
    from io_scene_fbx import parse_fbx

    root, version = parse_fbx.parse(path)

    def child(elem, name):
        return next((e for e in elem.elems if e.id == name), None)

    def props70(elem):
        p70 = child(elem, b'Properties70')
        return {p.props[0].decode(): p.props[4:] for p in (p70.elems if p70 else [])}

    gs = props70(child(root, b'GlobalSettings'))
    zmin, zmax = float('inf'), float('-inf')
    extent = 0.0
    arm_scale = None
    uid_model = {}
    geometries = []
    for e in child(root, b'Objects').elems:
        if e.id == b'Geometry':
            geometries.append(e.props[1].split(b'\x00')[0].decode())
            v = child(e, b'Vertices')
            if v is not None:
                zs = v.props[0][2::3]
                if len(zs):
                    zmin, zmax = min(zmin, min(zs)), max(zmax, max(zs))
                    for axis in range(3):
                        cs = v.props[0][axis::3]
                        extent = max(extent, max(cs) - min(cs))
        elif e.id == b'Model':
            name = e.props[1].split(b'\x00')[0].decode()
            uid_model[e.props[0]] = (name, e.props[2].decode())
            if name == 'Armature':
                arm_scale = list(props70(e).get('Lcl Scaling', [1.0, 1.0, 1.0]))
    # the node tree: Model -> parent Model (None = the scene root), from the OO connections
    parents = {}
    conns = child(root, b'Connections')
    for c in (conns.elems if conns else []):
        if c.props[0] == b'OO' and c.props[1] in uid_model:
            parents[c.props[1]] = uid_model[c.props[2]][0] if c.props[2] in uid_model else None
    models = {name: {'type': kind, 'parent': parents.get(u)} for u, (name, kind) in uid_model.items()}

    def one(k):
        return gs[k][0] if k in gs and len(gs[k]) else None

    return {
        'version': version,
        'UnitScaleFactor': one('UnitScaleFactor'),
        'UpAxis': (one('UpAxis'), one('UpAxisSign')),
        'FrontAxis': (one('FrontAxis'), one('FrontAxisSign')),
        'CoordAxis': (one('CoordAxis'), one('CoordAxisSign')),
        'height': zmax - zmin if zmax >= zmin else 0.0,
        # the largest axis-aligned size of any one geometry, file units
        'extent': extent,
        'armatureScale': arm_scale,
        # every node: name -> {'type': 'Mesh' | 'Null' | ..., 'parent': parent node name or None}
        'models': models,
        # every Geometry (mesh data) name
        'geometries': geometries,
    }


def fbx_frame_errors(f):
    """The part of the contract every Unreal FBX shares (characters and props): units and axes."""
    errors = []
    if f['UnitScaleFactor'] is None or abs(f['UnitScaleFactor'] - 100.0) > 1e-6:
        errors.append(f"UnitScaleFactor {f['UnitScaleFactor']} (want 100: metres in the file, Unreal scales to cm)")
    if f['UpAxis'] != (2, 1) or f['FrontAxis'] != (1, 1) or f['CoordAxis'] != (0, -1):
        errors.append(f"axes up {f['UpAxis']} front {f['FrontAxis']} coord {f['CoordAxis']} (want Blender's Z up / -Y forward: (2, 1), (1, 1), (0, -1))")
    return errors


def assert_fbx_unreal_prop(path, mesh):
    """
    The Unreal static mesh contract (art/props/propkit.py, docs/UNREAL_HANDOFF.md
    "Assets"): the shared units/axes (fbx_frame_errors), metres in the file (no
    single part over 20 file units: a cm file would read 100 x larger), and the
    node tree the importer and the web build both rely on:
      - the visible mesh `mesh` (SM_<Name>), a Mesh at the scene root;
      - collision named exactly `UCX_<mesh>_NN` (two digits), Meshes at the root
        (Unreal pairs them with `mesh` by name; the web build makes them colliders);
      - `SOCKET_<Name>` empties (Null) parented to `mesh` (static mesh sockets);
      - `emit_<part>` Meshes parented to `mesh` (Combine Meshes gives each its slot);
      - nothing else;
      - no Blender name-collision suffix (`.001`) on any node or mesh data: Unreal would
        import a socket `Hinge.001` that a Blueprint looking up `Hinge` never finds
        (SOCKET_ names are `SOCKET_[A-Za-z][A-Za-z0-9]*`, emit_ names `emit_[a-z][a-z0-9_]*`).
    Raises otherwise; returns the facts.
    """
    import re

    socket_name = re.compile(r'^SOCKET_[A-Za-z][A-Za-z0-9]*$')
    emit_name = re.compile(r'^emit_[a-z][a-z0-9_]*$')
    suffix = re.compile(r'\.\d{3}$')

    f = fbx_unreal_facts(path)
    errors = fbx_frame_errors(f)
    if not (0.0 < f['extent'] <= 20.0):
        errors.append(f"largest part {f['extent']:.3f} file units (want metres: 0-20)")
    models = f['models']
    top = models.get(mesh)
    if top is None or top['type'] != 'Mesh' or top['parent'] is not None:
        errors.append(f'no root Mesh named {mesh} (found {top})')
    ucx_name = re.compile(r'^UCX_' + re.escape(mesh) + r'_\d\d$')
    counts = {'UCX': 0, 'SOCKET': 0, 'emit': 0}
    for name in [*models, *f.get('geometries', [])]:
        if suffix.search(name):
            errors.append(f'{name} carries a Blender name-collision suffix (export it under its plain name: propkit.plain_names)')
    for name, m in models.items():
        if name == mesh:
            continue
        if name.startswith('UCX_'):
            counts['UCX'] += 1
            if not ucx_name.match(name):
                errors.append(f'collision {name} is not named UCX_{mesh}_NN')
            if m['type'] != 'Mesh' or m['parent'] is not None:
                errors.append(f"collision {name}: {m['type']} under {m['parent']} (want a Mesh at the root, beside {mesh})")
        elif name.startswith('SOCKET_'):
            counts['SOCKET'] += 1
            if m['type'] != 'Null' or m['parent'] != mesh:
                errors.append(f"socket {name}: {m['type']} under {m['parent']} (want an empty parented to {mesh})")
            if not socket_name.match(name):
                errors.append(f'socket {name} is not named SOCKET_<Name> (letters and digits)')
        elif name.startswith('emit_'):
            counts['emit'] += 1
            if m['type'] != 'Mesh' or m['parent'] != mesh:
                errors.append(f"emissive part {name}: {m['type']} under {m['parent']} (want a Mesh parented to {mesh})")
            if not emit_name.match(name):
                errors.append(f'emissive part {name} is not named emit_<part> (lower case, digits, _)')
        else:
            errors.append(f"unexpected node {name} ({m['type']}): a prop holds only {mesh}, UCX_, SOCKET_ and emit_ nodes")
    if errors:
        raise RuntimeError(f'[charkit] {os.path.basename(path)} breaks the Unreal static mesh contract: ' + '; '.join(errors))
    print(f"[charkit] {os.path.basename(path)}: FBX {f['version']}, metres x UnitScaleFactor {f['UnitScaleFactor']:g}, Z up / -Y forward; {counts['UCX']} UCX, {counts['SOCKET']} socket, {counts['emit']} emit")
    return f


def assert_fbx_unreal(path, height_range=(1.0, 2.5)):
    """
    The Unreal FBX contract (art/README.md, docs/UNREAL_HANDOFF.md): metres in
    the file, UnitScaleFactor 100 declared, Z up / -Y forward (fbx_frame_errors,
    shared with props: assert_fbx_unreal_prop), armature at scale 1, a
    human-sized figure (1-2.5 file units tall; `height_range` for a part rig such as
    the first-person arms, whose mesh spans only the arms). Raises otherwise.
    """
    f = fbx_unreal_facts(path)
    errors = fbx_frame_errors(f)
    lo, hi = height_range
    if not (lo <= f['height'] <= hi):
        errors.append(f"figure {f['height']:.3f} file units tall (want metres: {lo:g}-{hi:g})")
    if f['armatureScale'] is not None and any(abs(x - 1.0) > 1e-4 for x in f['armatureScale']):
        errors.append(f"armature scale {f['armatureScale']} (want 1: the unit scale lives in UnitScaleFactor only)")
    if errors:
        raise RuntimeError(f'[charkit] {os.path.basename(path)} breaks the Unreal FBX contract: ' + '; '.join(errors))
    print(f"[charkit] {os.path.basename(path)}: FBX {f['version']}, metres in the file x UnitScaleFactor {f['UnitScaleFactor']:g} -> {f['height'] * f['UnitScaleFactor']:.1f} cm tall in Unreal, Z up / -Y forward")
    return f


# ---------------------------------------------------------------------------
# preview renders (320x240, flat-lit studio, for art/previews/)
# ---------------------------------------------------------------------------

def assert_textures_resolve():
    """Every image a material samples must load from its file (or be packed / generated): a
    preview rendered without its texture comes out magenta and is a wrong reference sheet
    (ART r9 #12: the suited figure's previews). Raises with the images that do not."""
    bad = []
    for mat in bpy.data.materials:
        if not mat.use_nodes or not mat.users:
            continue
        for n in mat.node_tree.nodes:
            im = getattr(n, 'image', None)
            if im is None or im.packed_file is not None or im.source != 'FILE':
                continue
            path = bpy.path.abspath(im.filepath)
            if not path or not os.path.isfile(path):
                bad.append(f'{im.name} ({im.filepath})')
    if bad:
        raise RuntimeError(f'[charkit] preview textures do not resolve (the render would be magenta): {sorted(set(bad))}')


def render_turnaround(target_z, height, out_prefix, dist=3.4, views=None, res=(320, 240)):
    assert_textures_resolve()
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 16
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = 'PNG'
    sc.world = sc.world or bpy.data.worlds.new('World')
    sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes.get('Background')
    bg.inputs[0].default_value = (0.05, 0.055, 0.06, 1)
    bg.inputs[1].default_value = 1.0
    cam_data = bpy.data.cameras.new('PreviewCam')
    cam_data.lens = 50
    cam = bpy.data.objects.new('PreviewCam', cam_data)
    sc.collection.objects.link(cam)
    sc.camera = cam
    key = bpy.data.lights.new('Key', 'AREA')
    key.energy = 120
    key.size = 2
    ko = bpy.data.objects.new('Key', key)
    sc.collection.objects.link(ko)
    rim = bpy.data.lights.new('Rim', 'AREA')
    rim.energy = 80
    rim.color = (0.7, 0.9, 0.85)
    ro = bpy.data.objects.new('Rim', rim)
    sc.collection.objects.link(ro)
    views = views or [('front', 0), ('threequarter', 35), ('side', 90), ('back', 180)]
    out = []
    for name, deg in views:
        a = math.radians(deg)
        # the character faces -Y: the front camera sits on -Y
        d = Vector((math.sin(a), -math.cos(a), 0))
        cam.location = Vector((0, 0, target_z)) + d * dist
        cam.rotation_euler = (math.radians(90), 0, math.atan2(d.x, -d.y))
        ko.location = cam.location + Vector((0.8, 0, 1.2)) + d.cross(UP) * 1.2
        ko.rotation_euler = (Vector((0, 0, target_z)) - ko.location).to_track_quat('-Z', 'Y').to_euler()
        ro.location = Vector((0, 0, target_z + 1.0)) - d * 2.0
        ro.rotation_euler = (Vector((0, 0, target_z)) - ro.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = f'{out_prefix}_{name}.png'
        bpy.ops.render.render(write_still=True)
        out.append(sc.render.filepath)
    for o in (cam, ko, ro):
        bpy.data.objects.remove(o, do_unlink=True)
    return out


def parse_args(argv):
    """Arguments after "--" as a set of flags plus key=value pairs."""
    if '--' in argv:
        argv = argv[argv.index('--') + 1:]
    else:
        argv = []
    flags = set()
    kv = {}
    for a in argv:
        if '=' in a:
            k, v = a.lstrip('-').split('=', 1)
            kv[k] = v
        else:
            flags.add(a.lstrip('-'))
    return flags, kv
