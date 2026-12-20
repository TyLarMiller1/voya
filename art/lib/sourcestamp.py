"""
sourcestamp: binds every exported model to the sources it was built from (pure Python, no Blender).

The Blender scripts are the source of truth for every model (CLAUDE.md, Unreal handoff); this
module makes that checkable. Every exporter ends in glbkit.finish_glb(path), which calls
`stamp(path)`: when the build script exits, the GLB, its FBX twin (art/export/unreal/<dir>/X.fbx,
the city kit's props/city/ shipping as models/city/) and the shared textures the GLB points at
are recorded in the committed manifest `art/export/sources.json`, one line per output:

    "public/assets/models/SK_Leah.glb": {"by": "art/build_leah.py", "sha": "<output>",
        "deps": {"art/build_leah.py": "<h>", "art/lib/charkit.py": "<h>", ...},
        "fbx": {"art/export/unreal/SK_Leah.fbx": "<h>"},
        "textures": {"public/assets/textures/models/T_Leah_D.png": "<h>"}}

`deps` is the build script plus every local Python module it imports, transitively (any
`import x` / `from x import` whose x.py sits in the script's folder, art/lib or art/props;
stdlib, bpy and numpy are not files there), plus the tools a kit runs on its output
(EXTRA_DEPS: glbkit's GLB packer, tools/glb-pack/pack.mjs). Hashes are sha256, first 16 hex digits; text
sources are hashed with CRLF folded to LF so a Windows checkout reads the same.

tests/artSources.test.ts (and `npm run art:sources`, tools/art-sources) recompute it without
Blender and fail when
  - a source changed after the export (a script or kit edit that was never re-exported),
  - an output changed without a stamp (a GLB/FBX edited by hand or exported from a changed
    .blend, or a re-painted shared texture),
  - a committed GLB or FBX has no entry, or an entry names a file that is gone.
The fix is always to re-run the build script with the Blender command in art/README.md.
`node tools/art-sources/index.mjs --stamp <script>` restamps by hand: only right after a real
re-export by a Blender run that did not record (never to silence the test).

The .blend files under art/source are outputs of the scripts too, but Blender's own
save_as_mainfile is not byte-stable, so they are not hashed.
"""
import atexit
import hashlib
import json
import os
import re
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MANIFEST = os.path.join(ROOT, 'art', 'export', 'sources.json')
LIB_DIRS = [os.path.join(ROOT, 'art', 'lib'), os.path.join(ROOT, 'art', 'props')]
GLB_DIR = os.path.join(ROOT, 'public', 'assets', 'models')
FBX_DIR = os.path.join(ROOT, 'art', 'export', 'unreal')
FOLDER_MAP = [('props/city/', 'city/')]  # FBX folder -> GLB folder (tests/fbxExport.test.ts)
IMPORT = re.compile(r'^\s*(?:from\s+([A-Za-z_][\w.]*)\s+import\b|import\s+([A-Za-z_][\w.,\s]*?)\s*(?:#.*)?$)', re.M)

NOT_DEPS = {'art/lib/sourcestamp.py'}
# a tool a kit runs on its output is a source too: glbkit.finish_glb packs every GLB with
# tools/glb-pack/pack.mjs (meshopt compression; the encoder's version is pinned in that file)
EXTRA_DEPS = {
    'art/lib/glbkit.py': ['tools/glb-pack/pack.mjs'],
    # the soul eater's body is fitted from a generated scan (art/source/ai/README.md)
    'art/build_soul_eater.py': ['art/source/ai/soul_eater_body.ply', 'art/source/ai/soul_eater_body.json',
                                'art/source/ai/soul_eater_concept.png'],
}

_START = time.time()
_PENDING = []
_HOOKED = False
_FAILED = []


def rel(p):
    return os.path.relpath(os.path.abspath(p), ROOT).replace(os.sep, '/')


def text_hash(path):
    with open(path, 'rb') as fh:
        data = fh.read().replace(b'\r\n', b'\n')
    return hashlib.sha256(data).hexdigest()[:16]


def file_hash(path):
    with open(path, 'rb') as fh:
        return hashlib.sha256(fh.read()).hexdigest()[:16]


def imported_modules(src):
    """Top-level module names a Python source imports (anywhere in the file, indented too)."""
    out = []
    for m in IMPORT.finditer(src):
        names = [m.group(1)] if m.group(1) else [n.strip().split(' as ')[0] for n in m.group(2).split(',')]
        for n in names:
            n = n.strip().split('.')[0]
            if n and n not in out:
                out.append(n)
    return out


def deps_of(script):
    """The script and every local module it imports, transitively; repo-relative, sorted."""
    seen = set()
    todo = [os.path.abspath(script)]
    while todo:
        p = todo.pop()
        if p in seen:
            continue
        seen.add(p)
        with open(p, encoding='utf-8') as fh:
            src = fh.read()
        dirs = [os.path.dirname(p)] + LIB_DIRS
        for name in imported_modules(src):
            for d in dirs:
                f = os.path.join(d, name + '.py')
                if os.path.isfile(f):
                    todo.append(f)
                    break
    # the stamping tool itself shapes no output: editing it must not mark every model stale
    out = {rel(p) for p in seen if rel(p) not in NOT_DEPS}
    for kit, tools in EXTRA_DEPS.items():
        if kit in out:
            out.update(tools)
    return sorted(out)


def fbx_twin(glb):
    """art/export/unreal/<dir>/X.fbx for public/assets/models/<dir>/X.glb (None outside models/)."""
    r = os.path.relpath(os.path.abspath(glb), GLB_DIR).replace(os.sep, '/')
    if r.startswith('..'):
        return None
    for fbx_dir, glb_dir in FOLDER_MAP:
        if r.startswith(glb_dir):
            r = fbx_dir + r[len(glb_dir):]
            break
    return os.path.join(FBX_DIR, r[:-4] + '.fbx')


def glb_textures(glb):
    """The shared texture files a GLB's images point at (by uri)."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import glbkit

    doc, _ = glbkit.read_glb(glb)
    out = []
    for im in doc.get('images', []):
        uri = im.get('uri')
        if uri and not uri.startswith('data:'):
            out.append(os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(glb)), uri)))
    return out


def running_script():
    """The build script this process runs (`python x.py`, or `blender -b -P x.py --`)."""
    argv = sys.argv
    for i, a in enumerate(argv[:-1]):
        if a in ('-P', '--python'):
            return os.path.abspath(argv[i + 1])
    if argv and argv[0].endswith('.py') and os.path.isfile(argv[0]):
        return os.path.abspath(argv[0])
    main = sys.modules.get('__main__')
    f = getattr(main, '__file__', None)
    return os.path.abspath(f) if f and f.endswith('.py') else None


def entry(glb, script):
    e = {'by': rel(script), 'sha': file_hash(glb), 'deps': {d: text_hash(os.path.join(ROOT, d)) for d in deps_of(script)}}
    fbx = fbx_twin(glb)
    if fbx and os.path.isfile(fbx):
        e['fbx'] = {rel(fbx): file_hash(fbx)}
    tex = {rel(t): file_hash(t) for t in glb_textures(glb) if os.path.isfile(t)}
    if tex:
        e['textures'] = dict(sorted(tex.items()))
    return e


def load():
    if not os.path.isfile(MANIFEST):
        return {}
    with open(MANIFEST, encoding='utf-8') as fh:
        return json.load(fh).get('outputs', {})


def save(outputs):
    """One output per line, sorted: a merge touching two different models never conflicts."""
    lines = ['{', '  "note": "Written by art/lib/sourcestamp.py when a build script exports; checked by tests/artSources.test.ts. Re-run the build script (art/README.md) when the test names it.",', '  "outputs": {']
    keys = sorted(outputs)
    for i, k in enumerate(keys):
        lines.append(f'    {json.dumps(k)}: {json.dumps(outputs[k], sort_keys=True, separators=(", ", ": "))}' + (',' if i < len(keys) - 1 else ''))
    lines += ['  }', '}', '']
    os.makedirs(os.path.dirname(MANIFEST), exist_ok=True)
    with open(MANIFEST, 'w', encoding='utf-8', newline='\n') as fh:
        fh.write('\n'.join(lines))


def stamp_now(glbs, script):
    outputs = load()
    for g in glbs:
        outputs[rel(g)] = entry(g, script)
    save(outputs)


def _flush():
    if not _PENDING:
        return
    if _FAILED:
        print('[sourcestamp] the build failed: art/export/sources.json not updated')
        return
    script = running_script()
    if script is None:
        print('[sourcestamp] no build script on the command line: art/export/sources.json not updated')
        return
    # the FBX twin is written after finish_glb, so the stamp waits for the process to end;
    # a GLB the run did not rewrite (an export that failed after it) is left as it was
    live = [g for g in dict.fromkeys(_PENDING) if os.path.isfile(g) and os.path.getmtime(g) >= _START - 1]
    stamp_now(live, script)
    print(f'[sourcestamp] {len(live)} output(s) stamped from {rel(script)} into {rel(MANIFEST)}')


def stamp(glb):
    """Record `glb` (and its FBX twin and textures) for the running build script at exit."""
    global _HOOKED
    _PENDING.append(os.path.abspath(glb))
    if not _HOOKED:
        atexit.register(_flush)
        prev = sys.excepthook

        def hook(*exc):
            _FAILED.append(exc[0])
            prev(*exc)

        sys.excepthook = hook
        _HOOKED = True
