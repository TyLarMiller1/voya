import { readFileSync } from 'node:fs';

/**
 * A small GLB reader for tests: every triangle of every drawn mesh in the file's frame (the
 * node tree's TRS applied), with its node name and material index. `UCX_` collision hulls are
 * skipped (hidden in game). Positions only: enough for geometric checks (coplanar faces).
 */
export interface Tri {
  a: [number, number, number];
  b: [number, number, number];
  c: [number, number, number];
  mesh: string;
  material: number;
}

interface Node {
  name?: string;
  mesh?: number;
  children?: number[];
  matrix?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
}
interface Json {
  scene?: number;
  scenes?: { nodes: number[] }[];
  nodes: Node[];
  meshes: { name?: string; primitives: { attributes: { POSITION: number }; indices?: number; material?: number; mode?: number }[] }[];
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string }[];
  bufferViews: { byteOffset?: number; byteLength: number; byteStride?: number }[];
}

type M4 = number[];
const ident = (): M4 => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a: M4, b: M4): M4 {
  const o = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
function trs(n: Node): M4 {
  if (n.matrix) return n.matrix.slice();
  const [tx, ty, tz] = n.translation ?? [0, 0, 0];
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale ?? [1, 1, 1];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

export function glbTriangles(path: string): Tri[] {
  const b = readFileSync(path);
  const jlen = b.readUInt32LE(12);
  const j = JSON.parse(b.subarray(20, 20 + jlen).toString('utf8')) as Json;
  const binStart = 20 + jlen + 8;
  const read = (acc: number): number[] => {
    const a = j.accessors[acc];
    const v = j.bufferViews[a.bufferView];
    const comps = a.type === 'VEC3' ? 3 : a.type === 'VEC2' ? 2 : a.type === 'VEC4' ? 4 : 1;
    const size = a.componentType === 5126 || a.componentType === 5125 ? 4 : a.componentType === 5123 ? 2 : 1;
    const stride = v.byteStride ?? comps * size;
    const base = binStart + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const out: number[] = [];
    for (let i = 0; i < a.count; i++) {
      for (let c = 0; c < comps; c++) {
        const o = base + i * stride + c * size;
        out.push(
          a.componentType === 5126 ? b.readFloatLE(o) : a.componentType === 5125 ? b.readUInt32LE(o) : a.componentType === 5123 ? b.readUInt16LE(o) : b.readUInt8(o),
        );
      }
    }
    return out;
  };
  const tris: Tri[] = [];
  const visit = (ni: number, parent: M4): void => {
    const n = j.nodes[ni];
    const m = mul(parent, trs(n));
    if ((n.name ?? '').startsWith('UCX_')) return;
    if (n.mesh !== undefined) {
      const mesh = j.meshes[n.mesh];
      for (const p of mesh.primitives) {
        if (p.mode !== undefined && p.mode !== 4) continue;
        const pos = read(p.attributes.POSITION);
        const idx = p.indices !== undefined ? read(p.indices) : Array.from({ length: pos.length / 3 }, (_, i) => i);
        const w = (i: number): [number, number, number] => {
          const x = pos[i * 3];
          const y = pos[i * 3 + 1];
          const z = pos[i * 3 + 2];
          return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
        };
        for (let t = 0; t + 2 < idx.length; t += 3) {
          tris.push({ a: w(idx[t]), b: w(idx[t + 1]), c: w(idx[t + 2]), mesh: n.name ?? mesh.name ?? '?', material: p.material ?? -1 });
        }
      }
    }
    for (const c of n.children ?? []) visit(c, m);
  };
  const roots = j.scenes?.[j.scene ?? 0]?.nodes ?? j.nodes.map((_, i) => i);
  for (const r of roots) visit(r, ident());
  return tris;
}
