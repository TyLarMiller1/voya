#!/usr/bin/env node
// glb-pack: meshopt compression of the web GLBs (EXT_meshopt_compression), the exporters' last
// step on a model (art/lib/glbkit.py finish_glb runs it on every GLB a build script writes; the
// FBX twin for Unreal is never touched).
//
//   node tools/glb-pack/pack.mjs <file.glb | folder> [...]      pack in place (a packed file is left alone)
//   node tools/glb-pack/pack.mjs --stat <folder>                sizes only, nothing written
//
// What it does, and what it leaves alone:
//   - The node tree, names, materials, images, skins, animations (every channel and key) and
//     every accessor's type, componentType and count stay exactly as Blender wrote them, so
//     the game and the tests read the file as before (the index codec may rotate a triangle's
//     corners, a b c -> b c a: the same face and winding). Accessors with the same bytes and shape
//     become one, and every accessor's data moves into a few shared bufferViews, one per kind
//     (a character had ~1,000 bufferViews, one per animation channel).
//   - Each bufferView is stored with the meshopt codec. Lossless: positions (every vertex is
//     where Blender put it: colliders, bounds, accessor min/max and the 5 mm the coplanar test
//     measures are bit for bit), indices, vertex colours, joints, key times, inverse bind
//     matrices, `_PS1BAKED`, and everything on a `UCX_` collision hull. Lossy, through the
//     codec's exponential filter (the accessor stays FLOAT, values land on a binary grid of
//     BITS mantissa bits): normals, UVs (1/65536 of the atlas), skin weights and animation
//     values. A value that is exactly 0, 1 or a short binary fraction is unchanged. Lossless
//     positions cost 0.27 MB over a 20-bit grid across all 322 files: not worth one moved vertex.
//   - Every view is decoded again with the decoder three ships (the one AssetManager hands to
//     GLTFLoader): lossless views must come back byte for byte, lossy ones inside MAX_ERROR,
//     or the pack fails.
//
// Deterministic: the encoder is the pinned meshoptimizer WASM build (MESHOPT_VERSION, asserted
// below), no threads, no timestamps; the same GLB in gives the same bytes out on any machine.
// tools/art-sources hashes this file into every export's deps (sourcestamp.py EXTRA_DEPS): an
// edit here marks every model stale until art/rebuild_all.sh has re-exported it.
//
// Unreal: nothing to port. The FBX carries the uncompressed mesh; this is a web delivery format.

import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { MeshoptEncoder } from 'meshoptimizer/encoder';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export const MESHOPT_VERSION = '1.1.1';
export const EXT = 'EXT_meshopt_compression';

/** Mantissa bits of the exponential filter per kind of data (24 = a float's own). */
export const BITS = { normal: 12, uv: 16, weight: 12, rotation: 16, vector: 20 };
/** The largest error the verify step accepts, as a share of the accessor's largest |value| (of 1 when that is smaller: a vector with a zero in it shares the grid of 1). */
export const MAX_ERROR = { normal: 1e-3, uv: 6e-5, weight: 1e-3, rotation: 6e-5, vector: 4e-6 };

/**
 * Distance level of detail for characters (a file with a skin): every drawn primitive of at
 * least LOD.minTriangles gets a second, coarser index buffer over the same vertices (the
 * meshopt simplifier, aware of UVs and normals so the atlas does not smear; skinning is
 * untouched, the vertices are the same), named by the primitive's `extras.lod1` (an accessor
 * index). Kept only when it drops at least `minSaving` of the triangles. The game swaps to it
 * past src/assets/modelLod.ts LOD_FAR; Unreal builds its own LODs from the FBX.
 */
export const LOD = { ratio: 0.5, error: 0.02, minTriangles: 100, minSaving: 0.25, uvWeight: 1.5, normalWeight: 0.5 };

const MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const COMPONENT_BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const TYPE_COUNT = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

export function readGlb(data) {
  if (data.readUInt32LE(0) !== MAGIC || data.readUInt32LE(4) !== 2) throw new Error('not a glTF 2 binary');
  let off = 12;
  let doc = null;
  let bin = Buffer.alloc(0);
  while (off < data.length) {
    const len = data.readUInt32LE(off);
    const type = data.readUInt32LE(off + 4);
    const chunk = data.subarray(off + 8, off + 8 + len);
    if (type === JSON_CHUNK) doc = JSON.parse(chunk.toString('utf8'));
    else if (type === BIN_CHUNK) bin = chunk;
    off += 8 + len;
  }
  return { doc, bin };
}

export function writeGlb(doc, bin) {
  let js = Buffer.from(JSON.stringify(doc), 'utf8');
  if (js.length % 4) js = Buffer.concat([js, Buffer.alloc(4 - (js.length % 4), 0x20)]);
  if (bin.length % 4) bin = Buffer.concat([bin, Buffer.alloc(4 - (bin.length % 4))]);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(MAGIC, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
  head.writeUInt32LE(js.length, 12);
  head.writeUInt32LE(JSON_CHUNK, 16);
  const bh = Buffer.alloc(8);
  bh.writeUInt32LE(bin.length, 0);
  bh.writeUInt32LE(BIN_CHUNK, 4);
  return Buffer.concat([head, js, bh, bin]);
}

export const isPacked = (doc) => (doc.extensionsUsed ?? []).includes(EXT);

/**
 * What each accessor is used for: `kind` picks the view it goes into and its coding.
 * An accessor used two ways (never by Blender's exporter) takes the lossless one.
 */
function accessorKinds(doc) {
  const kinds = new Array((doc.accessors ?? []).length).fill(null);
  const set = (i, k) => {
    if (i === undefined) return;
    if (kinds[i] !== null && kinds[i] !== k) kinds[i] = 'raw';
    else kinds[i] = k;
  };
  const hull = new Set();
  for (const n of doc.nodes ?? []) if (n.mesh !== undefined && (n.name ?? '').startsWith('UCX_')) hull.add(n.mesh);
  (doc.meshes ?? []).forEach((m, mi) => {
    for (const p of m.primitives) {
      if (p.targets) throw new Error('morph targets are not handled');
      const exact = hull.has(mi) || (m.name ?? '').startsWith('UCX_');
      const tris = (p.mode ?? 4) === 4;
      set(p.indices, tris ? 'index' : 'sequence');
      if (p.extras?.lod1 !== undefined) set(p.extras.lod1, 'index');
      for (const [name, a] of Object.entries(p.attributes)) {
        if (exact) set(a, 'raw');
        else if (name === 'NORMAL') set(a, 'normal');
        else if (name.startsWith('TEXCOORD_')) set(a, doc.accessors[a].componentType === 5126 ? 'uv' : 'raw');
        else if (name.startsWith('WEIGHTS_')) set(a, doc.accessors[a].componentType === 5126 ? 'weight' : 'raw');
        else set(a, 'raw');
      }
    }
  });
  for (const an of doc.animations ?? []) {
    const path = new Map();
    for (const c of an.channels) path.set(c.sampler, c.target.path);
    an.samplers.forEach((s, si) => {
      set(s.input, 'raw');
      const p = path.get(si);
      set(s.output, p === 'rotation' ? 'rotation' : p === 'translation' || p === 'scale' ? 'vector' : 'raw');
    });
  }
  for (const s of doc.skins ?? []) set(s.inverseBindMatrices, 'raw');
  return kinds;
}

const EXP_MODE = { uv: 'SharedComponent', vector: 'SharedVector', normal: 'Separate', weight: 'Separate', rotation: 'Separate' };

function f32(bytes) {
  const copy = new Uint8Array(bytes); // aligned
  return new Float32Array(copy.buffer, 0, copy.byteLength / 4);
}

/**
 * Pack one GLB (a Buffer) and return the packed Buffer and a few numbers; a packed GLB comes
 * back unchanged (`already`).
 */
export function packGlb(data, label = 'glb') {
  const { doc, bin } = readGlb(data);
  if (isPacked(doc)) return { out: data, already: true };
  if ((doc.buffers ?? []).length !== 1 || doc.buffers[0].uri) throw new Error(`${label}: expected one embedded buffer`);
  const accessors = doc.accessors ?? [];
  const views = doc.bufferViews ?? [];
  for (const im of doc.images ?? []) if (im.bufferView !== undefined) throw new Error(`${label}: an embedded image (run glbkit.externalize_textures first)`);

  // 1. every accessor's bytes, tightly packed
  const bytesOf = accessors.map((a, i) => {
    if (a.sparse || a.bufferView === undefined) throw new Error(`${label}: accessor ${i} is sparse or has no data`);
    const v = views[a.bufferView];
    const size = COMPONENT_BYTES[a.componentType] * TYPE_COUNT[a.type];
    if (v.byteStride && v.byteStride !== size) throw new Error(`${label}: accessor ${i} is interleaved`);
    const start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    return bin.subarray(start, start + size * a.count);
  });

  // 1b. characters: a coarser index buffer per primitive (LOD)
  let lodBefore = 0;
  let lodAfter = 0;
  if ((doc.skins ?? []).length) {
    const hull = new Set();
    for (const n of doc.nodes ?? []) if (n.mesh !== undefined && (n.name ?? '').startsWith('UCX_')) hull.add(n.mesh);
    const floats = (i) => f32(bytesOf[i]);
    (doc.meshes ?? []).forEach((m, mi) => {
      if (hull.has(mi)) return;
      for (const p of m.primitives) {
        if ((p.mode ?? 4) !== 4 || p.indices === undefined) continue;
        const ia = accessors[p.indices];
        const pa = accessors[p.attributes.POSITION];
        if (ia.count < LOD.minTriangles * 3 || pa.componentType !== 5126) continue;
        const ib = bytesOf[p.indices];
        const src = new Uint8Array(ib);
        const indices = ia.componentType === 5123 ? Uint32Array.from(new Uint16Array(src.buffer, 0, ia.count)) : ia.componentType === 5125 ? new Uint32Array(src.buffer, 0, ia.count) : Uint32Array.from(src);
        const pos = floats(p.attributes.POSITION);
        const uv = p.attributes.TEXCOORD_0 !== undefined && accessors[p.attributes.TEXCOORD_0].componentType === 5126 ? floats(p.attributes.TEXCOORD_0) : null;
        const nor = p.attributes.NORMAL !== undefined ? floats(p.attributes.NORMAL) : null;
        const attrs = new Float32Array(pa.count * 5);
        for (let v = 0; v < pa.count; v++) {
          if (uv) attrs.set([uv[v * 2], uv[v * 2 + 1]], v * 5);
          if (nor) attrs.set([nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]], v * 5 + 2);
        }
        const target = Math.floor((ia.count / 3) * LOD.ratio) * 3;
        const w = [LOD.uvWeight, LOD.uvWeight, LOD.normalWeight, LOD.normalWeight, LOD.normalWeight];
        const [lod] = MeshoptSimplifier.simplifyWithAttributes(indices, pos, 3, attrs, 5, w, null, target, LOD.error);
        if (lod.length === 0 || lod.length > ia.count * (1 - LOD.minSaving)) continue;
        const bytes = ia.componentType === 5123 ? Buffer.from(Uint16Array.from(lod).buffer) : ia.componentType === 5125 ? Buffer.from(lod.buffer, lod.byteOffset, lod.byteLength) : Buffer.from(Uint8Array.from(lod).buffer);
        p.extras = { ...(p.extras ?? {}), lod1: accessors.length };
        accessors.push({ bufferView: ia.bufferView, componentType: ia.componentType, count: lod.length, type: 'SCALAR' });
        bytesOf.push(bytes);
        lodBefore += ia.count / 3;
        lodAfter += lod.length / 3;
      }
    });
  }
  const kinds = accessorKinds(doc);

  // 2. accessors with the same shape, use and bytes become one (min/max follow the bytes)
  const firstOf = new Map();
  const remap = accessors.map((a, i) => {
    if (kinds[i] === null) return i; // not referenced: kept as it is, alone
    const key = `${kinds[i]}|${a.componentType}|${a.type}|${a.count}|${a.normalized ? 1 : 0}|${bytesOf[i].toString('latin1')}`;
    if (!firstOf.has(key)) firstOf.set(key, i);
    return firstOf.get(key);
  });
  const keep = [];
  const newIndex = new Map();
  accessors.forEach((_, i) => {
    if (remap[i] === i) {
      newIndex.set(i, keep.length);
      keep.push(i);
    }
  });
  const re = (i) => (i === undefined ? undefined : newIndex.get(remap[i]));
  for (const m of doc.meshes ?? [])
    for (const p of m.primitives) {
      if (p.indices !== undefined) p.indices = re(p.indices);
      for (const k of Object.keys(p.attributes)) p.attributes[k] = re(p.attributes[k]);
      if (p.extras?.lod1 !== undefined) p.extras.lod1 = re(p.extras.lod1);
    }
  for (const an of doc.animations ?? [])
    for (const s of an.samplers) {
      s.input = re(s.input);
      s.output = re(s.output);
    }
  for (const s of doc.skins ?? []) if (s.inverseBindMatrices !== undefined) s.inverseBindMatrices = re(s.inverseBindMatrices);

  // 3. group the kept accessors into views: one per (kind, element size, vertex or not)
  const groups = new Map();
  for (const i of keep) {
    const a = accessors[i];
    const kind = kinds[i] ?? 'raw';
    const size = COMPONENT_BYTES[a.componentType] * TYPE_COUNT[a.type];
    const vertex = views[a.bufferView].target === 34962;
    const stride = kind === 'index' || kind === 'sequence' ? size : Math.ceil(size / 4) * 4;
    const key = `${kind}|${size}|${vertex ? 'v' : ''}`;
    if (!groups.has(key)) groups.set(key, { kind, size, stride, vertex, target: views[a.bufferView].target, items: [] });
    groups.get(key).items.push(i);
  }

  const rawParts = [];
  const packedParts = [];
  let rawLen = 0;
  let packedLen = 0;
  const newViews = [];
  const outAccessors = [];
  const pad4 = (parts, len) => {
    const p = (4 - (len % 4)) % 4;
    if (p) parts.push(Buffer.alloc(p));
    return len + p;
  };
  for (const g of groups.values()) {
    // an element narrower than its 4-byte stride (u8 VEC3 colours: not written by Blender) is not handled
    if (g.stride !== g.size) throw new Error(`${label}: ${g.kind} elements of ${g.size} bytes need padding`);
    const raw = Buffer.concat(g.items.map((i) => bytesOf[i]));
    const count = raw.length / g.stride;
    const lossy = g.kind in BITS;
    let source = raw;
    if (lossy) {
      // the filter runs per accessor: each mesh gets its own grid
      const parts = [];
      for (const i of g.items) {
        const b = bytesOf[i];
        parts.push(Buffer.from(MeshoptEncoder.encodeFilterExp(f32(b), b.length / g.stride, g.stride, BITS[g.kind], EXP_MODE[g.kind])));
      }
      source = Buffer.concat(parts);
    }
    const mode = g.kind === 'index' ? 'TRIANGLES' : g.kind === 'sequence' ? 'INDICES' : 'ATTRIBUTES';
    const src8 = new Uint8Array(source);
    const enc =
      mode === 'TRIANGLES'
        ? MeshoptEncoder.encodeIndexBuffer(src8, count, g.stride)
        : mode === 'INDICES'
          ? MeshoptEncoder.encodeIndexSequence(src8, count, g.stride)
          : MeshoptEncoder.encodeVertexBufferLevel(src8, count, g.stride, 3, 0);
    // verify with the decoder the game uses
    const back = new Uint8Array(count * g.stride);
    MeshoptDecoder.decodeGltfBuffer(back, count, g.stride, enc, mode, lossy ? 'EXPONENTIAL' : 'NONE');
    const backBuf = Buffer.from(back.buffer);
    if (mode === 'TRIANGLES') {
      // the index codec may rotate a triangle's corners (a b c -> b c a): same face, same winding
      const w = g.stride === 2 ? new Uint16Array(new Uint8Array(raw).buffer) : new Uint32Array(new Uint8Array(raw).buffer);
      const d = g.stride === 2 ? new Uint16Array(back.buffer) : new Uint32Array(back.buffer);
      for (let t = 0; t < w.length; t += 3) {
        const [a, b, c] = [w[t], w[t + 1], w[t + 2]];
        const [x, y, z] = [d[t], d[t + 1], d[t + 2]];
        if (!((x === a && y === b && z === c) || (x === b && y === c && z === a) || (x === c && y === a && z === b))) throw new Error(`${label}: triangle ${t / 3} did not decode to its source`);
      }
    } else if (!lossy && !backBuf.equals(raw)) throw new Error(`${label}: ${g.kind} view did not decode to its source`);

    rawLen = pad4(rawParts, rawLen);
    packedLen = pad4(packedParts, packedLen);
    const view = { buffer: 1, byteOffset: rawLen, byteLength: raw.length };
    if (g.vertex) view.byteStride = g.stride;
    if (g.target !== undefined) view.target = g.target;
    view.extensions = { [EXT]: { buffer: 0, byteOffset: packedLen, byteLength: enc.length, byteStride: g.stride, count, mode } };
    if (lossy) view.extensions[EXT].filter = 'EXPONENTIAL';
    const viewIndex = newViews.length;
    newViews.push(view);
    rawParts.push(raw);
    packedParts.push(Buffer.from(enc));

    let at = 0;
    for (const i of g.items) {
      const a = accessors[i];
      const out = {};
      for (const [k, v] of Object.entries(a)) {
        if (k === 'bufferView') {
          out.bufferView = viewIndex;
          if (at) out.byteOffset = at;
        } else if (k !== 'byteOffset') out[k] = v;
      }
      const n = bytesOf[i].length;
      if (lossy) {
        const want = f32(bytesOf[i]);
        const got = f32(backBuf.subarray(at, at + n));
        let peak = 0;
        let err = 0;
        for (let k = 0; k < want.length; k++) {
          peak = Math.max(peak, Math.abs(want[k]));
          err = Math.max(err, Math.abs(want[k] - got[k]));
        }
        const share = err / Math.max(peak, 1);
        if (!(share <= MAX_ERROR[g.kind])) throw new Error(`${label}: ${g.kind} accessor ${i} is off by ${share} of its range (limit ${MAX_ERROR[g.kind]})`);
      }
      outAccessors[newIndex.get(i)] = out;
      at += n;
    }
    rawLen += raw.length;
    packedLen += enc.length;
  }

  doc.accessors = outAccessors;
  doc.bufferViews = newViews;
  doc.buffers = [{ byteLength: packedLen }, { byteLength: rawLen, extensions: { [EXT]: { fallback: true } } }];
  doc.extensionsUsed = [...(doc.extensionsUsed ?? []), EXT];
  doc.extensionsRequired = [...(doc.extensionsRequired ?? []), EXT];
  const out = writeGlb(doc, Buffer.concat(packedParts));
  return { out, already: false, before: data.length, after: out.length, raw: rawLen, accessors: [accessors.length, outAccessors.length], views: [views.length, newViews.length], lod: [lodBefore, lodAfter] };
}

/**
 * A packed (or plain) GLB's JSON and a reader of any accessor's decoded numbers: the tests'
 * and tools' way into the geometry (tests/glbTris.ts).
 */
export function openGlb(data) {
  const { doc, bin } = readGlb(data);
  const decoded = new Map();
  const viewBytes = (vi) => {
    if (decoded.has(vi)) return decoded.get(vi);
    const v = doc.bufferViews[vi];
    const e = v.extensions?.[EXT];
    let bytes;
    if (e) {
      bytes = new Uint8Array(e.count * e.byteStride);
      MeshoptDecoder.decodeGltfBuffer(bytes, e.count, e.byteStride, bin.subarray(e.byteOffset ?? 0, (e.byteOffset ?? 0) + e.byteLength), e.mode, e.filter ?? 'NONE');
    } else bytes = new Uint8Array(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength));
    decoded.set(vi, bytes);
    return bytes;
  };
  const read = (ai) => {
    const a = doc.accessors[ai];
    const v = doc.bufferViews[a.bufferView];
    const n = TYPE_COUNT[a.type];
    const size = COMPONENT_BYTES[a.componentType] * n;
    const stride = v.byteStride ?? size;
    const bytes = viewBytes(a.bufferView);
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const out = new Array(a.count * n);
    for (let i = 0; i < a.count; i++)
      for (let c = 0; c < n; c++) {
        const o = (a.byteOffset ?? 0) + i * stride + c * COMPONENT_BYTES[a.componentType];
        out[i * n + c] =
          a.componentType === 5126 ? dv.getFloat32(o, true) : a.componentType === 5125 ? dv.getUint32(o, true) : a.componentType === 5123 ? dv.getUint16(o, true) : a.componentType === 5122 ? dv.getInt16(o, true) : a.componentType === 5121 ? dv.getUint8(o) : dv.getInt8(o);
      }
    return out;
  };
  return { doc, read };
}

function walk(p, out = []) {
  if (statSync(p).isDirectory()) for (const f of readdirSync(p).sort()) walk(join(p, f), out);
  else if (p.endsWith('.glb')) out.push(p);
  return out;
}

export async function ready() {
  const version = JSON.parse(readFileSync(join(dirname(createRequire(import.meta.url).resolve('meshoptimizer/encoder')), 'package.json'), 'utf8')).version;
  if (version !== MESHOPT_VERSION) throw new Error(`glb-pack needs meshoptimizer ${MESHOPT_VERSION} (installed: ${version}): the packed bytes are part of the export (npm ci)`);
  await MeshoptEncoder.ready;
  await MeshoptSimplifier.ready;
  await MeshoptDecoder.ready;
}

async function main(argv) {
  const stat = argv[0] === '--stat';
  const paths = (stat ? argv.slice(1) : argv).flatMap((p) => walk(p));
  if (!paths.length) {
    console.error('usage: pack.mjs [--stat] <file.glb | folder> [...]');
    process.exit(2);
  }
  await ready();
  let before = 0;
  let after = 0;
  let n = 0;
  const lod = [0, 0];
  for (const p of paths) {
    const data = readFileSync(p);
    const r = packGlb(data, p);
    before += r.already ? data.length : r.before;
    after += r.out.length;
    if (r.already) continue;
    n++;
    lod[0] += r.lod[0];
    lod[1] += r.lod[1];
    if (stat && r.lod[0]) console.log(`[glb-pack] ${p}: lod ${r.lod[0]} -> ${r.lod[1]} triangles`);
    if (!stat) writeFileSync(p, r.out);
  }
  console.log(`[glb-pack] ${n} of ${paths.length} GLB file(s) ${stat ? 'would be ' : ''}packed: ${before} -> ${after} bytes`);
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').replace(/^.*\/tools\//, '/tools/'))) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(`[glb-pack] ${e.message}`);
    process.exit(1);
  });
}
