import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

/**
 * The web build's GLB files (public/assets/models), as the exporters write them
 * (art/lib/glbkit.py finish_glb, after every Blender export):
 *  - no node or mesh name carries a Blender name-collision suffix (`.001`): the game looks
 *    up SOCKET_Hinge / emit_screen by name, and Unreal's FBX twin must match (ENG r4 #2);
 *  - no image is embedded: every atlas is one shared file under public/assets/textures,
 *    referenced by a relative uri that exists (ENG r4 #4; AssetManager shares it by URL).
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
});
