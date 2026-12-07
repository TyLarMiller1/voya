import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

/**
 * The web build's GLB files (public/assets/models), as the exporters write them
 * (art/lib/glbkit.py finish_glb, after every Blender export):
 *  - no node or mesh name carries a Blender name-collision suffix (`.001`): the game looks
 *    up SOCKET_Hinge / emit_screen by name, and Unreal's FBX twin must match;
 *  - no image is embedded: every atlas is one shared file under public/assets/textures,
 *    referenced by a relative uri that exists (AssetManager shares it by URL);
 *  - one name is one picture: every shared atlas is named T_<Name>_D.png (no content-hash fork),
 *    equals its source art/textures/<same name> byte for byte (glbkit.check_source), and is
 *    referenced by some GLB (no stale copy ships).
 * A GLB rebuilt by a script that skipped finish_glb fails here: run
 * `python3 art/lib/glbkit.py public/assets/models`.
 */
const ROOT = resolve(__dirname, '..');
const MODELS = join(ROOT, 'public/assets/models');
const TEXTURES = join(ROOT, 'public/assets/textures');

function glbs(dir: string): string[] {
  const out: string[] = [];
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) out.push(...glbs(p));
    else if (f.endsWith('.glb')) out.push(p);
  }
  return out.sort();
}

interface GltfJson {
  nodes?: { name?: string }[];
  meshes?: { name?: string }[];
  images?: { name?: string; uri?: string; bufferView?: number }[];
}

function gltfJson(path: string): GltfJson {
  const b = readFileSync(path);
  expect(b.readUInt32LE(0)).toBe(0x46546c67); // 'glTF'
  const len = b.readUInt32LE(12);
  return JSON.parse(b.subarray(20, 20 + len).toString('utf8')) as GltfJson;
}

const files = glbs(MODELS);

describe('web GLB exports', () => {
  it('finds the models', () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it('no node or mesh name ends in a Blender .NNN suffix', () => {
    const bad: string[] = [];
    for (const f of files) {
      const j = gltfJson(f);
      for (const n of [...(j.nodes ?? []), ...(j.meshes ?? [])]) if (/\.\d{3}$/.test(n.name ?? '')) bad.push(`${relative(ROOT, f)}: ${n.name}`);
    }
    expect(bad).toEqual([]);
  });

  it('every image is a shared external file that exists, none embedded', () => {
    const bad: string[] = [];
    const used = new Set<string>();
    for (const f of files) {
      for (const im of gltfJson(f).images ?? []) {
        if (im.bufferView !== undefined || !im.uri) {
          bad.push(`${relative(ROOT, f)}: ${im.name ?? '?'} embedded`);
          continue;
        }
        const p = resolve(dirname(f), im.uri);
        if (!p.startsWith(TEXTURES) || !existsSync(p)) bad.push(`${relative(ROOT, f)}: ${im.uri} missing`);
        else used.add(p);
      }
    }
    expect(bad).toEqual([]);
    // one file per atlas: far fewer files than GLBs that use them
    expect(used.size).toBeLessThan(files.length / 2);
  });

  it('every shared atlas is T_<Name>_D.png, equals its art/textures source and is used by a GLB', () => {
    const dir = join(TEXTURES, 'models');
    const used = new Set<string>();
    for (const f of files) for (const im of gltfJson(f).images ?? []) if (im.uri) used.add(resolve(dirname(f), im.uri));
    const bad: string[] = [];
    const shipped = readdirSync(dir).filter((n) => !statSync(join(dir, n)).isDirectory());
    for (const n of shipped) {
      const p = join(dir, n);
      if (!/^T_[A-Za-z0-9]+(?:_[A-Z][a-z]*)?_D\.png$/.test(n) || /_[0-9a-f]{8}\./.test(n)) bad.push(`${n}: not named T_<Name>_D.png`);
      const src = join(ROOT, 'art/textures', n);
      if (!existsSync(src)) bad.push(`${n}: no source art/textures/${n}`);
      else if (!readFileSync(src).equals(readFileSync(p))) bad.push(`${n}: differs from art/textures/${n} (re-export the GLBs that use it)`);
      if (!used.has(p)) bad.push(`${n}: no GLB references it (a stale copy)`);
    }
    expect(bad).toEqual([]);
    expect(shipped.length).toBeGreaterThan(20);
  });
});
