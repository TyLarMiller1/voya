import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, checkSources, depsOf, formatManifest, importedModules, readManifest } from '../tools/art-sources/sources.mjs';

/**
 * Every committed model export comes from the current Blender sources (ENG r10 #1).
 * art/export/sources.json is written by the exporters themselves (art/lib/sourcestamp.py, run
 * from glbkit.finish_glb at the end of every build script): for each GLB, the hash of its build
 * script and every local kit module it imports, and the hashes of the GLB, its FBX twin and its
 * shared textures. This test recomputes them without Blender. A failure names the script to
 * re-run (art/README.md has the commands); `npm run art:sources` prints the same list.
 */

describe('model exports match their Blender sources (art/export/sources.json)', () => {
  const outputs = readManifest();

  it('every committed GLB and FBX is stamped, current, and unchanged since its export', () => {
    const problems = checkSources(outputs);
    const scripts = [...new Set(problems.map((p) => p.by).filter(Boolean))];
    expect(problems.map((p) => `${p.kind}: ${p.detail}`), `re-export with: ${scripts.join(' ')}`).toEqual([]);
  });

  it('covers the characters and every prop kit', () => {
    const by = new Set(Object.values(outputs).map((e) => e.by));
    for (const s of ['art/build_leah.py', 'art/build_suited_figure.py', 'art/props/build_city_kit.py', 'art/sets/build_flat.py']) expect(by.has(s), s).toBe(true);
    expect(Object.keys(outputs).length).toBeGreaterThanOrEqual(200);
  });

  it('a kit edit, a hand-edited output and an unstamped file are each caught', () => {
    const [glb, e] = Object.entries(outputs).find(([, v]) => v.by === 'art/build_leah.py')!;
    const lib = Object.keys(e.deps).find((d) => d.endsWith('peoplekit.py'))!;
    const stale = checkSources({ [glb]: { ...e, deps: { ...e.deps, [lib]: '0000000000000000' } } });
    expect(stale.find((p) => p.kind === 'stale')?.detail).toMatch(/peoplekit\.py changed since .*SK_Leah\.glb was exported: re-run art\/build_leah\.py/);
    const edited = checkSources({ [glb]: { ...e, sha: 'ffffffffffffffff' } });
    expect(edited.find((p) => p.kind === 'outputs')?.detail).toMatch(/SK_Leah\.glb is not the file art\/build_leah\.py exported/);
    const fbx = Object.keys(e.fbx ?? {})[0];
    const editedFbx = checkSources({ [glb]: { ...e, fbx: { [fbx]: '1111111111111111' } } });
    expect(editedFbx.some((p) => p.kind === 'outputs' && p.detail.startsWith(fbx))).toBe(true);
    // with only one entry, every other committed model is reported as unstamped
    expect(stale.filter((p) => p.kind === 'missing').length).toBeGreaterThan(100);
    const newImport = checkSources({ [glb]: { ...e, deps: Object.fromEntries(Object.entries(e.deps).filter(([d]) => d !== lib)) } });
    expect(newImport.some((p) => p.kind === 'deps')).toBe(true);
  });

  it('reads Python imports the way sourcestamp.py does', () => {
    const src = ['import math', 'import bpy  # noqa: E402', 'import numpy as np', 'from charkit import Ring, prof', 'import a, b as c', '    import glbkit', 'from io_scene_fbx import parse_fbx', '"""from the door head up"""', 'x = 1  # import nothing'].join('\n');
    expect(importedModules(src)).toEqual(['math', 'bpy', 'numpy', 'charkit', 'a', 'b', 'glbkit', 'io_scene_fbx']);
    expect(depsOf(join(ROOT, 'art/build_leah.py'))).toEqual(['art/build_leah.py', 'art/lib/actingtakes.py', 'art/lib/charkit.py', 'art/lib/glbkit.py', 'art/lib/peoplekit.py', 'tools/glb-pack/pack.mjs']);
    expect(depsOf(join(ROOT, 'art/props/build_city_kit.py'))).toContain('art/props/citykit_atlas.py');
  });

  it('the JS twin resolves the same dependencies and writes the same manifest as the Python stamp', () => {
    const scripts = [...new Set(Object.values(outputs).map((e) => e.by))].sort();
    const py = spawnSync('python3', ['-I', '-c', `import json, sys; sys.path.insert(0, ${JSON.stringify(join(ROOT, 'art', 'lib'))}); import sourcestamp as s; print(json.dumps({p: s.deps_of(s.os.path.join(s.ROOT, p)) for p in json.loads(sys.argv[1])}))`, JSON.stringify(scripts)], { encoding: 'utf8' });
    if (py.error || py.status !== 0) {
      console.warn(`[artSources] python3 not available (${py.error?.message ?? py.stderr}): Python/JS parity not checked`);
      return;
    }
    const want = JSON.parse(py.stdout) as Record<string, string[]>;
    for (const s of scripts) expect(depsOf(join(ROOT, s)), s).toEqual(want[s]);
    // a manifest the JS writes (npm run art:sources -- --stamp) is byte for byte the Python one
    expect(formatManifest(outputs)).toBe(readFileSync(join(ROOT, 'art/export/sources.json'), 'utf8'));
  });
});
