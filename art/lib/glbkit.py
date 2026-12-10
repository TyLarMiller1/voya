"""
glbkit: post-export work on a written .glb, pure Python plus one Node tool (no Blender needed).

Every exporter (charkit.export_glb for characters, each prop/set script's export_glb
through propkit.finish_glb) calls `finish_glb(path)` right after Blender writes the file:

  - externalize_textures: the embedded PNG atlases move out of the GLB into one shared file
    each, `public/assets/textures/models/<image name>.png` (the image's Blender name, which
    is the T_<Name>_D source name), and the glTF image points at it by a relative `uri`.
    The picture must be its source art/textures/<name>.png byte for byte (check_source: a
    stale or different atlas fails the export); the shared file is overwritten with it, so a
    re-painted atlas keeps its plain name and no stale copy is left behind.
    One atlas used by 28 props was embedded 28 times (11.4 MB of PNGs in the GLBs, 1.76 MB
    unique) and decoded once per GLB; now the browser fetches it once and AssetManager
    shares one texture per URI (SharedTextures plugin). Unreal keeps its own T_*_D.png
    sources under art/textures (the FBX never embeds them).
  - sourcestamp.stamp: when the build script exits, the GLB, its FBX twin, its textures and
    the hashes of the script and every kit it imports are recorded in art/export/sources.json
    (tests/artSources.test.ts fails when a source changes without a re-export).
  - assert_plain_names: no node or mesh name ends in a Blender name-collision suffix
    (`.001`); the web code and Unreal look sockets and emit parts up by their plain names.
  - pack: the geometry and animation buffers are meshopt-compressed in place by
    tools/glb-pack/pack.mjs (Node; EXT_meshopt_compression, about half the file). The JSON
    stays readable here (read_glb); the binary chunk of a packed GLB is the compressed stream,
    so anything that needs vertex data reads it through tools/glb-pack (openGlb), not from
    `binary`. Collision hulls (`UCX_`) are stored losslessly and keep Blender's min/max.

Idempotent: a GLB whose images already have a uri is left as it is.
Command line (after a rebuild that skipped it, or over the whole tree):
    python3 art/lib/glbkit.py public/assets/models
"""
import json
import os
import re
import struct
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TEXTURE_DIR = os.path.join(ROOT, 'public', 'assets', 'textures', 'models')
SOURCE_DIR = os.path.join(ROOT, 'art', 'textures')
SUFFIX = re.compile(r'\.\d{3}$')

_GLB_MAGIC = 0x46546C67
_JSON = 0x4E4F534A
_BIN = 0x004E4942


def read_glb(path):
    with open(path, 'rb') as fh:
        data = fh.read()
    magic, version, _length = struct.unpack_from('<III', data, 0)
    if magic != _GLB_MAGIC or version != 2:
        raise ValueError(f'{path}: not a glTF 2 binary')
    off = 12
    doc, binary = None, b''
    while off < len(data):
        clen, ctype = struct.unpack_from('<II', data, off)
        chunk = data[off + 8: off + 8 + clen]
        if ctype == _JSON:
            doc = json.loads(chunk.decode('utf-8'))
        elif ctype == _BIN:
            binary = chunk
        off += 8 + clen
    return doc, binary


def write_glb(path, doc, binary):
    js = json.dumps(doc, separators=(',', ':'), sort_keys=False).encode('utf-8')
    js += b' ' * ((4 - len(js) % 4) % 4)
    binary = binary + b'\0' * ((4 - len(binary) % 4) % 4)
    total = 12 + 8 + len(js) + (8 + len(binary) if binary else 0)
    out = struct.pack('<III', _GLB_MAGIC, 2, total) + struct.pack('<II', len(js), _JSON) + js
    if binary:
        out += struct.pack('<II', len(binary), _BIN) + binary
    with open(path, 'wb') as fh:
        fh.write(out)


def _compact(doc, binary, drop):
    """Remove the bufferViews in `drop` and their bytes; re-index the rest (accessors, images)."""
    views = doc.get('bufferViews', [])
    keep = [i for i in range(len(views)) if i not in drop]
    remap = {}
    out = bytearray()
    new_views = []
    for i in keep:
        v = dict(views[i])
        start = v.get('byteOffset', 0)
        chunk = binary[start:start + v['byteLength']]
        while len(out) % 4:
            out.append(0)
        v['byteOffset'] = len(out)
        out += chunk
        remap[i] = len(new_views)
        new_views.append(v)
    doc['bufferViews'] = new_views
    for a in doc.get('accessors', []):
        if 'bufferView' in a:
            a['bufferView'] = remap[a['bufferView']]
        sp = a.get('sparse')
        if sp:
            sp['indices']['bufferView'] = remap[sp['indices']['bufferView']]
            sp['values']['bufferView'] = remap[sp['values']['bufferView']]
    for im in doc.get('images', []):
        if 'bufferView' in im:
            im['bufferView'] = remap[im['bufferView']]
    if doc.get('buffers'):
        doc['buffers'][0]['byteLength'] = len(out)
    return bytes(out)


def check_source(path, filename, png, source_dir=SOURCE_DIR):
    """
    An atlas leaving a GLB must be its art/textures source byte for byte: one name is one
    picture (the FBX twin references that source; the shipped PNG is tested equal to it). A GLB
    carrying another picture under a source's name, or a name with no source, fails the export
    loudly instead of forking the name (`<name>_<hash>.png`) or leaving a stale file behind.
    """
    if source_dir is None:
        return
    src = os.path.join(source_dir, filename)
    if not os.path.isfile(src):
        raise RuntimeError(f'[glbkit] {os.path.basename(path)}: image {filename} has no source in art/textures (save the atlas there before export)')
    with open(src, 'rb') as fh:
        if fh.read() != png:
            raise RuntimeError(f'[glbkit] {os.path.basename(path)}: image {filename} differs from art/textures/{filename} (save the atlas, then export: the GLB must carry the saved file)')


def externalize_textures(path, texture_dir=TEXTURE_DIR, source_dir=SOURCE_DIR):
    """Move every embedded image of the GLB at `path` to texture_dir/<name>.png (shared, equal to its art/textures source); returns the files used."""
    doc, binary = read_glb(path)
    images = doc.get('images', [])
    drop = set()
    used = []
    for k, im in enumerate(images):
        if 'bufferView' not in im:
            continue
        v = doc['bufferViews'][im['bufferView']]
        start = v.get('byteOffset', 0)
        png = binary[start:start + v['byteLength']]
        mime = im.get('mimeType', 'image/png')
        ext = '.jpg' if mime == 'image/jpeg' else '.png'
        name = re.sub(r'[^A-Za-z0-9_\-]', '_', im.get('name') or f'image{k}')
        os.makedirs(texture_dir, exist_ok=True)
        dest = os.path.join(texture_dir, name + ext)
        check_source(path, name + ext, png, source_dir)
        old = None
        if os.path.exists(dest):
            with open(dest, 'rb') as fh:
                old = fh.read()
        if old != png:
            # the shipped file always equals its source: a re-painted atlas replaces it under
            # the same name (every GLB using it picks the new picture up), never a hashed fork
            with open(dest, 'wb') as fh:
                fh.write(png)
        drop.add(im['bufferView'])
        uri = os.path.relpath(dest, os.path.dirname(os.path.abspath(path))).replace(os.sep, '/')
        images[k] = {'name': im.get('name', name), 'uri': uri, 'mimeType': mime}
        used.append(dest)
    if drop:
        binary = _compact(doc, binary, drop)
        write_glb(path, doc, binary)
    return used


def suffixed_names(path):
    """Node and mesh names of the GLB that end in a Blender `.NNN` suffix."""
    doc, _ = read_glb(path)
    bad = [n['name'] for n in doc.get('nodes', []) if SUFFIX.search(n.get('name', ''))]
    bad += [m['name'] for m in doc.get('meshes', []) if SUFFIX.search(m.get('name', ''))]
    return bad


def assert_plain_names(path):
    bad = suffixed_names(path)
    if bad:
        raise RuntimeError(f'[glbkit] {os.path.basename(path)}: Blender name-collision suffixes {bad} (export under plain names: propkit.plain_names)')


PACKER = os.path.join(ROOT, 'tools', 'glb-pack', 'pack.mjs')


def pack(path):
    """
    Meshopt-compress the GLB in place (tools/glb-pack/pack.mjs, EXT_meshopt_compression): the
    web build's delivery format, about half the bytes; AssetManager decodes it with the decoder
    three ships. Deterministic (a pinned WASM encoder), verified against that decoder as it
    packs, and a packed file is left as it is. Needs `node` and the repository's node_modules
    (`npm ci`); the FBX twin is never packed.
    """
    import subprocess

    node = os.environ.get('NODE', 'node')
    try:
        r = subprocess.run([node, PACKER, os.path.abspath(path)], cwd=ROOT, capture_output=True, text=True)
    except FileNotFoundError:
        raise RuntimeError('[glbkit] `node` was not found: the GLB packer (tools/glb-pack) needs Node and `npm ci` (set NODE=<path to node> if it is not on PATH)')
    if r.returncode != 0:
        raise RuntimeError(f'[glbkit] {os.path.basename(path)}: glb-pack failed: {(r.stderr or r.stdout).strip()}')


def is_packed(path):
    doc, _ = read_glb(path)
    return 'EXT_meshopt_compression' in doc.get('extensionsUsed', [])


def finish_glb(path):
    """The exporters' last step: shared external textures, the name check, the meshopt pack, then the source stamp."""
    externalize_textures(path)
    assert_plain_names(path)
    pack(path)
    # at exit the build script's hash (and its kits') goes into art/export/sources.json with
    # the GLB's, its FBX twin's and its textures' (sourcestamp.py; tests/artSources.test.ts)
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import sourcestamp

    sourcestamp.stamp(path)


if __name__ == '__main__':
    roots = sys.argv[1:] or [os.path.join(ROOT, 'public', 'assets', 'models')]
    n = 0
    for r in roots:
        for d, _, files in os.walk(r):
            for f in sorted(files):
                if f.endswith('.glb'):
                    p = os.path.join(d, f)
                    externalize_textures(p)
                    bad = suffixed_names(p)
                    if bad:
                        print(f'[glbkit] {os.path.relpath(p, ROOT)}: suffixed names {bad}')
                    n += 1
    print(f'[glbkit] {n} GLB files: textures shared under {os.path.relpath(TEXTURE_DIR, ROOT)}')
