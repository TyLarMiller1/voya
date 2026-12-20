// The model export manifest, checked without Blender (twin of art/lib/sourcestamp.py: the
// same import scan, the same hashes). art/export/sources.json binds every committed GLB, its
// FBX twin and its shared textures to the hashes of the build script and every local kit
// module it imports, as they were when the script last exported. `checkSources()` lists:
//   - stale:     a dependency's text changed since the export (re-run the script),
//   - deps:      the script now imports a different set of local modules,
//   - outputs:   a GLB / FBX / texture whose bytes are not the stamped ones (edited by hand,
//                exported from a changed .blend, or another script overwrote it),
//   - missing:   a committed GLB or FBX with no manifest entry, or an entry whose file is gone.
// Used by tests/artSources.test.ts and `npm run art:sources` (index.mjs).

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const MANIFEST = join(ROOT, 'art', 'export', 'sources.json');
const LIB_DIRS = [join(ROOT, 'art', 'lib'), join(ROOT, 'art', 'props')];
const GLB_DIR = join(ROOT, 'public', 'assets', 'models');
const FBX_DIR = join(ROOT, 'art', 'export', 'unreal');
const NOT_DEPS = new Set(['art/lib/sourcestamp.py']);
// sourcestamp.EXTRA_DEPS: the tools a kit runs on its output (glbkit packs every GLB)
const EXTRA_DEPS = {
  'art/lib/glbkit.py': ['tools/glb-pack/pack.mjs'],
  'art/build_soul_eater.py': ['art/source/ai/soul_eater_body.ply', 'art/source/ai/soul_eater_body.json', 'art/source/ai/soul_eater_concept.png'],
};
const FOLDER_MAP = [['props/city/', 'city/']];
// the same pattern as sourcestamp.IMPORT (Python's re.M)
const IMPORT = /^[ \t]*(?:from[ \t]+([A-Za-z_][\w.]*)[ \t]+import\b|import[ \t]+([A-Za-z_][\w.,\t ]*?)[ \t]*(?:#.*)?$)/gm;

const posix = (p) => p.split(sep).join('/');
export const rel = (p) => posix(relative(ROOT, resolve(p)));
const sha16 = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 16);

/** A text source's hash, CRLF folded to LF (sourcestamp.text_hash). */
export function textHash(path) {
  const b = readFileSync(path);
  const out = [];
  for (let i = 0; i < b.length; i++) if (!(b[i] === 13 && b[i + 1] === 10)) out.push(b[i]);
  return sha16(Buffer.from(out));
}
export const fileHash = (path) => sha16(readFileSync(path));

/** Top-level module names a Python source imports (sourcestamp.imported_modules). */
export function importedModules(src) {
  const out = [];
  for (const m of src.matchAll(IMPORT)) {
    const names = m[1] ? [m[1]] : m[2].split(',').map((n) => n.trim().split(' as ')[0]);
    for (let n of names) {
      n = n.trim().split('.')[0];
      if (n && !out.includes(n)) out.push(n);
    }
  }
  return out;
}

/** The script and every local module it imports, transitively; repo-relative, sorted. */
export function depsOf(script) {
  const seen = new Set();
  const todo = [resolve(script)];
  while (todo.length) {
    const p = todo.pop();
    if (seen.has(p)) continue;
    seen.add(p);
    const dirs = [dirname(p), ...LIB_DIRS];
    for (const name of importedModules(readFileSync(p, 'utf8'))) {
      for (const d of dirs) {
        const f = join(d, `${name}.py`);
        if (existsSync(f)) {
          todo.push(f);
          break;
        }
      }
    }
  }
  // the stamping tool itself shapes no output (sourcestamp.NOT_DEPS)
  const out = new Set([...seen].map(rel).filter((f) => !NOT_DEPS.has(f)));
  for (const [kit, tools] of Object.entries(EXTRA_DEPS)) if (out.has(kit)) for (const t of tools) out.add(t);
  return [...out].sort();
}

function walk(dir, ext, out = []) {
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir).sort()) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, ext, out);
    else if (f.endsWith(ext)) out.push(p);
  }
  return out;
}

export const readManifest = () => (existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')).outputs ?? {} : {});

/** Every problem with the committed exports against their sources (empty = all current). */
export function checkSources(outputs = readManifest()) {
  const problems = [];
  const depCache = new Map();
  const hashCache = new Map();
  const h = (file) => {
    if (!hashCache.has(file)) hashCache.set(file, existsSync(join(ROOT, file)) ? textHash(join(ROOT, file)) : null);
    return hashCache.get(file);
  };
  const covered = new Set();
  for (const [out, e] of Object.entries(outputs)) {
    covered.add(out);
    for (const f of Object.keys(e.fbx ?? {})) covered.add(f);
    const files = { [out]: e.sha, ...(e.fbx ?? {}), ...(e.textures ?? {}) };
    for (const [f, want] of Object.entries(files)) {
      const p = join(ROOT, f);
      if (!existsSync(p)) problems.push({ kind: 'missing', output: out, by: e.by, detail: `${f} is in the manifest but not in the tree` });
      else if (fileHash(p) !== want) problems.push({ kind: 'outputs', output: out, by: e.by, detail: `${f} is not the file ${e.by} exported (edited by hand, a changed .blend, or another export): re-run ${e.by}` });
    }
    const changed = Object.entries(e.deps).filter(([f, want]) => h(f) !== want).map(([f]) => f);
    if (changed.length) problems.push({ kind: 'stale', output: out, by: e.by, detail: `${changed.join(', ')} changed since ${out} was exported: re-run ${e.by}` });
    if (existsSync(join(ROOT, e.by))) {
      if (!depCache.has(e.by)) depCache.set(e.by, depsOf(join(ROOT, e.by)).join(','));
      if (depCache.get(e.by) !== Object.keys(e.deps).sort().join(',')) problems.push({ kind: 'deps', output: out, by: e.by, detail: `${e.by} now imports ${depCache.get(e.by)} (stamped: ${Object.keys(e.deps).sort().join(',')}): re-run it` });
    }
  }
  for (const p of [...walk(GLB_DIR, '.glb'), ...walk(FBX_DIR, '.fbx')]) {
    const r = rel(p);
    if (!covered.has(r)) problems.push({ kind: 'missing', output: r, by: null, detail: `${r} has no entry in art/export/sources.json: export it from its build script` });
  }
  return problems;
}

/** sourcestamp.fbx_twin */
export function fbxTwin(glb) {
  let r = posix(relative(GLB_DIR, resolve(glb)));
  if (r.startsWith('..')) return null;
  for (const [f, g] of FOLDER_MAP) if (r.startsWith(g)) { r = f + r.slice(g.length); break; }
  return join(FBX_DIR, r.slice(0, -4) + '.fbx');
}

/** The shared textures a GLB's images point at (by uri). */
export function glbTextures(glb) {
  const data = readFileSync(glb);
  const len = data.readUInt32LE(12);
  const doc = JSON.parse(data.subarray(20, 20 + len).toString('utf8'));
  return (doc.images ?? []).filter((im) => im.uri && !im.uri.startsWith('data:')).map((im) => resolve(dirname(glb), im.uri));
}

/** sourcestamp.entry: what a fresh export of `glb` by `script` records. */
export function entryFor(glb, script) {
  const deps = {};
  for (const d of depsOf(script)) deps[d] = textHash(join(ROOT, d));
  const e = { by: rel(script), deps, sha: fileHash(glb) };
  const fbx = fbxTwin(glb);
  if (fbx && existsSync(fbx)) e.fbx = { [rel(fbx)]: fileHash(fbx) };
  const tex = {};
  for (const t of glbTextures(glb).sort()) if (existsSync(t)) tex[rel(t)] = fileHash(t);
  if (Object.keys(tex).length) e.textures = Object.fromEntries(Object.entries(tex).sort());
  return e;
}

const sortKeys = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v);

/** sourcestamp.save: one output per line, sorted, the same bytes Python writes. */
export function formatManifest(outputs) {
  const keys = Object.keys(outputs).sort();
  const lines = ['{', '  "note": "Written by art/lib/sourcestamp.py when a build script exports; checked by tests/artSources.test.ts. Re-run the build script (art/README.md) when the test names it.",', '  "outputs": {'];
  keys.forEach((k, i) => {
    const body = JSON.stringify(sortKeys(outputs[k])).replace(/","/g, '", "').replace(/":/g, '": ').replace(/},"/g, '}, "');
    lines.push(`    ${JSON.stringify(k)}: ${body}${i < keys.length - 1 ? ',' : ''}`);
  });
  lines.push('  }', '}', '');
  return lines.join('\n');
}
