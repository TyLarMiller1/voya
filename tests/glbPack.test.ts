import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { BITS, EXT, LOD, MESHOPT_VERSION, isPacked, openGlb, packGlb, readGlb, ready, writeGlb, type GlbDoc } from '../tools/glb-pack/pack.mjs';
import { LOD_FAR, LOD_NEAR, attachLod, isLod, lodBeforeRender, lodTwin, pickLod, registerLod } from '../src/assets/modelLod';

/**
 * The web GLBs are meshopt-compressed by tools/glb-pack/pack.mjs, the last step of every
 * export (art/lib/glbkit.py finish_glb), and characters carry a coarse index buffer per
 * primitive for the distance LOD (src/assets/modelLod.ts).
 *  - every committed GLB is packed, decodes with the decoder three ships, and still has
 *    Blender's shape: positions bit for bit (POSITION min/max are the decoded bounds), indices
 *    inside their vertices;
 *  - the pack is deterministic and idempotent, lossless where it says so and inside
 *    MAX_ERROR elsewhere, on a GLB built here;
 *  - a character's coarse buffer indexes the same vertices with fewer triangles;
 *  - the runtime LOD swaps on distance with hysteresis, follows the lens, and leaves a
 *    geometry it does not know alone.
 */

await ready();

const MODELS = join(__dirname, '..', 'public', 'assets', 'models');
function glbs(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir).sort()) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) glbs(p, out);
    else if (f.endsWith('.glb')) out.push(p);
  }
  return out;
}

/** A plain GLB: one skinned triangle grid, a UCX box and a two-key animation. */
function plainGlb(): Buffer {
  const n = 12;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let y = 0; y <= n; y++)
    for (let x = 0; x <= n; x++) {
      pos.push(x / n + 0.001234567 * y, y / n, Math.sin(x * 0.7) * 0.01);
      nor.push(0, 0, 1);
      uv.push(x / n, y / n);
    }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const a = y * (n + 1) + x;
      idx.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1);
    }
  const hull = [0.1, 0.2, 0.30000001192092896, 1.1, 0.2, 0.3, 0.1, 1.7, 0.3];
  const parts: Buffer[] = [];
  const views: NonNullable<GlbDoc['bufferViews']> = [];
  const accessors: NonNullable<GlbDoc['accessors']> = [];
  let at = 0;
  const add = (data: Float32Array | Uint16Array, type: string, target?: number, minmax = false): number => {
    const b = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    const pad = (4 - (b.length % 4)) % 4;
    views.push({ buffer: 0, byteOffset: at, byteLength: b.length, ...(target ? { target } : {}) });
    const c = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[type] as number;
    const a: NonNullable<GlbDoc['accessors']>[number] = { bufferView: views.length - 1, componentType: data instanceof Uint16Array ? 5123 : 5126, count: data.length / c, type };
    if (minmax) {
      a.min = Array.from({ length: c }, (_, k) => Math.min(...Array.from(data).filter((_, i) => i % c === k)));
      a.max = Array.from({ length: c }, (_, k) => Math.max(...Array.from(data).filter((_, i) => i % c === k)));
    }
    accessors.push(a);
    parts.push(b, Buffer.alloc(pad));
    at += b.length + pad;
    return accessors.length - 1;
  };
  const P = add(new Float32Array(pos), 'VEC3', 34962, true);
  const N = add(new Float32Array(nor), 'VEC3', 34962);
  const U = add(new Float32Array(uv), 'VEC2', 34962);
  const I = add(new Uint16Array(idx), 'SCALAR', 34963);
  const HP = add(new Float32Array(hull), 'VEC3', 34962, true);
  const HI = add(new Uint16Array([0, 1, 2]), 'SCALAR', 34963);
  const T = add(new Float32Array([0, 1]), 'SCALAR');
  const R = add(new Float32Array([0, 0, 0, 1, 0, 0.3826834261417389, 0, 0.9238795042037964]), 'VEC4');
  const doc: GlbDoc = {
    scene: 0,
    scenes: [{ nodes: [0, 1, 2] }],
    nodes: [{ name: 'body', mesh: 0, skin: 0 }, { name: 'UCX_body_00', mesh: 1 }, { name: 'root' }],
    meshes: [
      { name: 'body', primitives: [{ attributes: { POSITION: P, NORMAL: N, TEXCOORD_0: U }, indices: I }] },
      { name: 'UCX_body_00', primitives: [{ attributes: { POSITION: HP }, indices: HI }] },
    ],
    skins: [{ joints: [2] }],
    animations: [{ name: 'A_Test_Idle', channels: [{ sampler: 0, target: { node: 2, path: 'rotation' } }], samplers: [{ input: T, output: R, interpolation: 'LINEAR' }] }],
    accessors,
    bufferViews: views,
    buffers: [{ byteLength: at }],
  };
  return writeGlb(doc, Buffer.concat(parts));
}

describe('glb-pack', () => {
  it('pins the encoder the committed bytes were made with', () => {
    const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8')) as { devDependencies: Record<string, string> };
    expect(pkg.devDependencies.meshoptimizer).toBe(MESHOPT_VERSION);
  });

  it('packs a GLB the same way every time, leaves a packed one alone, and keeps its shape', () => {
    const plain = plainGlb();
    const a = packGlb(plain, 'test');
    const b = packGlb(plainGlb(), 'test');
    expect(a.already).toBe(false);
    expect(a.out.equals(b.out)).toBe(true);
    expect(a.out.length).toBeLessThan(plain.length);
    const again = packGlb(a.out, 'test');
    expect(again.already).toBe(true);
    expect(again.out.equals(a.out)).toBe(true);

    const before = openGlb(plain);
    const after = openGlb(a.out);
    expect(isPacked(after.doc)).toBe(true);
    expect(after.doc.extensionsRequired).toContain(EXT);
    expect(after.doc.nodes).toEqual(before.doc.nodes);
    expect(after.doc.animations?.[0].name).toBe('A_Test_Idle');
    const bm = before.doc.meshes!;
    const am = after.doc.meshes!;
    const pair = (mi: number, name: string): [number[], number[]] => [before.read(bm[mi].primitives[0].attributes[name]), after.read(am[mi].primitives[0].attributes[name])];
    // positions are bit for bit, with Blender's min/max
    expect(pair(0, 'POSITION')[1]).toEqual(pair(0, 'POSITION')[0]);
    const pa = after.doc.accessors![am[0].primitives[0].attributes.POSITION];
    const pb = before.doc.accessors![bm[0].primitives[0].attributes.POSITION];
    expect([pa.min, pa.max]).toEqual([pb.min, pb.max]);
    // UVs are lossy but tight (a 16-bit grid of the atlas)
    const [u0, u1] = pair(0, 'TEXCOORD_0');
    let worst = 0;
    for (let i = 0; i < u0.length; i++) worst = Math.max(worst, Math.abs(u0[i] - u1[i]));
    expect(worst).toBeLessThan(2 ** -(BITS.uv - 2));
    expect(worst).toBeGreaterThan(0);
    // exact values stay exact: unit normals on an axis
    expect(pair(0, 'NORMAL')[1]).toEqual(pair(0, 'NORMAL')[0]);
    // the collision hull is bit for bit, with Blender's min/max
    expect(pair(1, 'POSITION')[1]).toEqual(pair(1, 'POSITION')[0]);
    const ha = after.doc.accessors![am[1].primitives[0].attributes.POSITION];
    const hb = before.doc.accessors![bm[1].primitives[0].attributes.POSITION];
    expect([ha.min, ha.max]).toEqual([hb.min, hb.max]);
    // key times are exact, rotations inside 16 bits
    const s0 = before.doc.animations![0].samplers[0];
    const s1 = after.doc.animations![0].samplers[0];
    expect(after.read(s1.input)).toEqual(before.read(s0.input));
    const r0 = before.read(s0.output);
    const r1 = after.read(s1.output);
    for (let i = 0; i < r0.length; i++) expect(Math.abs(r0[i] - r1[i])).toBeLessThan(1e-4);
    // the same triangles (the index codec may rotate a triangle's corners)
    const i0 = before.read(bm[0].primitives[0].indices!);
    const i1 = after.read(am[0].primitives[0].indices!);
    const key = (ix: number[], t: number): string => {
      const tri = [ix[t], ix[t + 1], ix[t + 2]];
      const k = tri.indexOf(Math.min(...tri));
      return `${tri[k]},${tri[(k + 1) % 3]},${tri[(k + 2) % 3]}`;
    };
    expect(i1.length).toBe(i0.length);
    for (let t = 0; t < i0.length; t += 3) expect(key(i1, t)).toBe(key(i0, t));
  });

  it('gives a skinned mesh a coarse index buffer over the same vertices', () => {
    const { doc, read } = openGlb(packGlb(plainGlb(), 'test').out);
    const prim = doc.meshes![0].primitives[0];
    expect(typeof prim.extras?.lod1).toBe('number');
    const full = read(prim.indices!);
    const lod = read(prim.extras!.lod1!);
    expect(lod.length % 3).toBe(0);
    expect(lod.length).toBeLessThanOrEqual(full.length * (1 - LOD.minSaving));
    expect(lod.length).toBeGreaterThan(0);
    const verts = doc.accessors![prim.attributes.POSITION].count;
    expect(Math.max(...lod)).toBeLessThan(verts);
    // the hull has none
    expect(doc.meshes![1].primitives[0].extras).toBeUndefined();
  });

  it('every committed GLB is packed and reads back whole', () => {
    const files = glbs(MODELS);
    expect(files.length).toBeGreaterThan(300);
    const bad: string[] = [];
    let lods = 0;
    for (const f of files) {
      const data = readFileSync(f);
      const { doc } = readGlb(data);
      const name = f.slice(MODELS.length + 1);
      if (!isPacked(doc)) {
        bad.push(`${name}: not packed (finish_glb packs every export: re-run its build script)`);
        continue;
      }
      const { read } = openGlb(data);
      const hull = new Set((doc.nodes ?? []).filter((n) => n.mesh !== undefined && (n.name ?? '').startsWith('UCX_')).map((n) => n.mesh));
      (doc.meshes ?? []).forEach((m, mi) => {
        for (const p of m.primitives) {
          const a = doc.accessors![p.attributes.POSITION];
          const pos = read(p.attributes.POSITION);
          if (pos.length !== a.count * 3 || pos.some((v) => !Number.isFinite(v))) bad.push(`${name}: ${m.name} positions do not decode`);
          for (let k = 0; k < 3; k++) {
            let lo = Infinity;
            let hi = -Infinity;
            for (let i = k; i < pos.length; i += 3) {
              lo = Math.min(lo, pos[i]);
              hi = Math.max(hi, pos[i]);
            }
            // Blender's own min/max (float32 values printed as doubles): equal as float32
            if (Math.fround(a.min![k]) !== lo || Math.fround(a.max![k]) !== hi) bad.push(`${name}: ${m.name} POSITION min/max are not its decoded bounds${hull.has(mi) ? ' (a UCX hull)' : ''}`);
          }
          if (p.indices !== undefined) {
            const ix = read(p.indices);
            let top = 0;
            for (const v of ix) top = Math.max(top, v);
            if (top >= a.count) bad.push(`${name}: ${m.name} indexes past its vertices`);
            if (p.extras?.lod1 !== undefined) {
              lods++;
              const lod = read(p.extras.lod1);
              let ltop = 0;
              for (const v of lod) ltop = Math.max(ltop, v);
              if (ltop >= a.count || lod.length >= ix.length || lod.length % 3) bad.push(`${name}: ${m.name} coarse index buffer is not a smaller mesh over the same vertices`);
              if (!(doc.skins ?? []).length) bad.push(`${name}: a static mesh with a coarse index buffer`);
            }
          }
        }
      });
    }
    expect(bad).toEqual([]);
    expect(lods).toBeGreaterThanOrEqual(20);
  });
});

describe('character LOD (modelLod.ts)', () => {
  const geo = (): [THREE.BufferGeometry, THREE.BufferAttribute] => {
    const g = new THREE.PlaneGeometry(1, 1, 4, 4);
    return [g, new THREE.BufferAttribute(new Uint16Array([0, 4, 24, 0, 24, 20]), 1)];
  };
  const focal65 = 1 / Math.tan((65 / 2) * (Math.PI / 180));

  it('the coarse twin shares the vertices and swaps on distance with hysteresis', () => {
    const [full, index] = geo();
    const lod = registerLod(full, index)!;
    expect(lod.attributes.position).toBe(full.attributes.position);
    expect(lod.index!.count).toBe(6);
    expect(lod.boundingSphere).toBe(full.boundingSphere);
    expect(registerLod(full, index)).toBe(lod);
    expect(lodTwin(full)).toBe(lod);
    expect(lodTwin(lod)).toBe(full);
    expect(isLod(lod)).toBe(true);
    expect(isLod(full)).toBe(false);
    const at = (g: THREE.BufferGeometry, d: number, focal = focal65) => pickLod(g, d * d, focal);
    expect(at(full, LOD_FAR - 0.1)).toBe(full);
    expect(at(full, LOD_FAR + 0.1)).toBe(lod);
    // between the two distances each keeps what it draws
    expect(at(lod, (LOD_FAR + LOD_NEAR) / 2)).toBe(lod);
    expect(at(full, (LOD_FAR + LOD_NEAR) / 2)).toBe(full);
    expect(at(lod, LOD_NEAR - 0.1)).toBe(full);
    // a long lens (a cutscene's 25 degree shot) keeps the full mesh much further out
    const tele = 1 / Math.tan((25 / 2) * (Math.PI / 180));
    expect(at(full, LOD_FAR * 2, tele)).toBe(full);
    expect(at(full, LOD_FAR * 4, tele)).toBe(lod);
  });

  it('a clone hooks only the meshes with a twin, and a geometry of the scene\'s own is left alone', () => {
    const [full, index] = geo();
    const lod = registerLod(full, index)!;
    const root = new THREE.Group();
    const body = new THREE.Mesh(full);
    const own = new THREE.Mesh(full.clone());
    const plain = new THREE.Mesh(new THREE.BoxGeometry());
    root.add(body, own, plain);
    attachLod(root);
    expect(body.onBeforeRender).toBe(lodBeforeRender);
    expect(own.onBeforeRender).not.toBe(lodBeforeRender);
    expect(plain.onBeforeRender).not.toBe(lodBeforeRender);
    const cam = new THREE.PerspectiveCamera(65, 4 / 3, 0.1, 100);
    cam.updateProjectionMatrix();
    const draw = (m: THREE.Mesh, d: number): void => {
      m.position.set(0, 0, -d);
      m.updateMatrixWorld(true);
      cam.updateMatrixWorld(true);
      lodBeforeRender.call(m, null, null, cam);
    };
    draw(body, 30);
    expect(body.geometry).toBe(lod);
    draw(body, 14);
    expect(body.geometry).toBe(lod);
    draw(body, 5);
    expect(body.geometry).toBe(full);
    const mine = own.geometry;
    draw(own, 30);
    expect(own.geometry).toBe(mine);
  });

  it('a geometry with material groups or no smaller index gets no twin', () => {
    const g = new THREE.BoxGeometry();
    expect(registerLod(g, new THREE.BufferAttribute(new Uint16Array([0, 1, 2]), 1))).toBeNull();
    const [full] = geo();
    expect(registerLod(full, full.index as THREE.BufferAttribute)).toBeNull();
  });
});
