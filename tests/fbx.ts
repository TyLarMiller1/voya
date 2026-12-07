/**
 * A small binary FBX 7.x reader for the tests (no Blender, no dependency): enough to read back
 * what charkit.fbx_unreal_facts reads inside Blender, so `npm test` re-checks every committed
 * FBX under art/export/unreal against the Unreal contract (tests/fbxExport.test.ts) even when
 * nobody ran Blender (a hand-edited or stale export fails CI).
 *
 * Format: a 27-byte header ("Kaydara FBX Binary  \0\x1a\0", uint32 version), then a tree of
 * records: endOffset, propertyCount, propertyListLength (uint32 each before 7.5, uint64 from
 * 7500), a name length byte and the name, the properties, then nested records closed by a
 * null record. Property type codes: Y C I F D L (scalars), S R (string, raw), f d l i b c
 * (arrays: count, encoding 0 = raw / 1 = zlib, byte length). Arrays are decoded on demand.
 */
import { inflateSync } from 'node:zlib';

export type FbxProp = number | bigint | string | FbxArray;
export interface FbxArray {
  readonly type: string;
  readonly count: number;
  /** Decodes the array (numbers; 64-bit integers as Number). */
  values(): number[];
}
export interface FbxNode {
  readonly name: string;
  readonly props: FbxProp[];
  readonly children: FbxNode[];
}

const HEADER = 'Kaydara FBX Binary  \u0000';

function arrayProp(buf: Buffer, at: number, type: string): { prop: FbxArray; next: number } {
  const count = buf.readUInt32LE(at);
  const encoding = buf.readUInt32LE(at + 4);
  const len = buf.readUInt32LE(at + 8);
  const raw = buf.subarray(at + 12, at + 12 + len);
  const prop: FbxArray = {
    type,
    count,
    values() {
      const data = encoding === 1 ? inflateSync(raw) : raw;
      const out = new Array<number>(count);
      for (let i = 0; i < count; i++) {
        if (type === 'd') out[i] = data.readDoubleLE(i * 8);
        else if (type === 'f') out[i] = data.readFloatLE(i * 4);
        else if (type === 'i') out[i] = data.readInt32LE(i * 4);
        else if (type === 'l') out[i] = Number(data.readBigInt64LE(i * 8));
        else out[i] = data[i];
      }
      return out;
    },
  };
  return { prop, next: at + 12 + len };
}

function readProps(buf: Buffer, at: number, n: number): FbxProp[] {
  const props: FbxProp[] = [];
  let p = at;
  for (let i = 0; i < n; i++) {
    const t = String.fromCharCode(buf[p++]);
    switch (t) {
      case 'Y': props.push(buf.readInt16LE(p)); p += 2; break;
      case 'C': props.push(buf[p]); p += 1; break;
      case 'I': props.push(buf.readInt32LE(p)); p += 4; break;
      case 'F': props.push(buf.readFloatLE(p)); p += 4; break;
      case 'D': props.push(buf.readDoubleLE(p)); p += 8; break;
      case 'L': props.push(buf.readBigInt64LE(p)); p += 8; break;
      case 'S':
      case 'R': {
        const len = buf.readUInt32LE(p);
        p += 4;
        props.push(t === 'S' ? buf.toString('latin1', p, p + len) : '');
        p += len;
        break;
      }
      case 'f': case 'd': case 'l': case 'i': case 'b': case 'c': {
        const a = arrayProp(buf, p, t);
        props.push(a.prop);
        p = a.next;
        break;
      }
      default:
        throw new Error(`FBX: unknown property type '${t}' at byte ${p - 1}`);
    }
  }
  return props;
}

function readNodes(buf: Buffer, start: number, end: number, wide: boolean): FbxNode[] {
  const nodes: FbxNode[] = [];
  let off = start;
  const head = wide ? 25 : 13;
  while (off + head <= end) {
    const endOff = wide ? Number(buf.readBigUInt64LE(off)) : buf.readUInt32LE(off);
    const nProps = wide ? Number(buf.readBigUInt64LE(off + 8)) : buf.readUInt32LE(off + 4);
    const propLen = wide ? Number(buf.readBigUInt64LE(off + 16)) : buf.readUInt32LE(off + 8);
    const nameLen = buf[off + head - 1];
    if (endOff === 0) break; // null record: end of this list
    const nameAt = off + head;
    const name = buf.toString('latin1', nameAt, nameAt + nameLen);
    const propsAt = nameAt + nameLen;
    const props = readProps(buf, propsAt, nProps);
    const childAt = propsAt + propLen;
    const children = childAt < endOff ? readNodes(buf, childAt, endOff, wide) : [];
    nodes.push({ name, props, children });
    off = endOff;
  }
  return nodes;
}

/** Parses a binary FBX file's bytes into its top-level records. Throws on an ASCII FBX. */
export function parseFbx(buf: Buffer): { version: number; nodes: FbxNode[] } {
  if (buf.toString('latin1', 0, HEADER.length) !== HEADER) throw new Error('FBX: not a binary FBX (ASCII FBX is not exported)');
  const version = buf.readUInt32LE(23);
  return { version, nodes: readNodes(buf, 27, buf.length, version >= 7500) };
}

export const child = (n: { children: FbxNode[] } | undefined, name: string): FbxNode | undefined =>
  n?.children.find((c) => c.name === name);

/** A record's Properties70 as name -> values (the P record's props after the 4 type strings). */
export function props70(n: FbxNode | undefined): Map<string, FbxProp[]> {
  const out = new Map<string, FbxProp[]>();
  const p70 = child(n, 'Properties70');
  for (const p of p70?.children ?? []) out.set(String(p.props[0]), p.props.slice(4));
  return out;
}

/** An FBX object name ("Name\0\x01Class"): the part before the separator. */
const objName = (p: FbxProp): string => String(p).split('\u0000')[0];

export interface FbxModel {
  readonly type: string;
  /** The parent Model's name, null at the scene root. */
  readonly parent: string | null;
}

/** What charkit.fbx_unreal_facts reports, read without Blender. */
export interface FbxFacts {
  version: number;
  unitScaleFactor: number | null;
  upAxis: [number | null, number | null];
  frontAxis: [number | null, number | null];
  coordAxis: [number | null, number | null];
  /** Vertex Z range over every geometry, file units. */
  height: number;
  /** The largest axis-aligned size of any one geometry, file units. */
  extent: number;
  /** The "Armature" node's Lcl Scaling, null without one. */
  armatureScale: number[] | null;
  models: Map<string, FbxModel>;
  geometries: string[];
  /** AnimationStack names (one per take: Unreal imports each as an Anim Sequence), in file order. */
  animStacks: string[];
}

/** The animation names of a binary glTF (.glb): its JSON chunk's animations[].name, in file order. */
export function glbAnimations(buf: Buffer): string[] {
  if (buf.toString('latin1', 0, 4) !== 'glTF') throw new Error('GLB: bad magic');
  const len = buf.readUInt32LE(12);
  if (buf.toString('latin1', 16, 20) !== 'JSON') throw new Error('GLB: first chunk is not JSON');
  const json = JSON.parse(buf.toString('utf8', 20, 20 + len)) as { animations?: { name?: string }[] };
  return (json.animations ?? []).map((a, i) => a.name ?? `#${i}`);
}

/**
 * A character's takes against the Unreal contract (charkit finish(): takes named A_<Name>_<Take>,
 * the idle exactly A_<Name>_Idle) and against its GLB: the same set of names, so a take added to
 * the web build and missing from the Unreal export (or the reverse) fails CI. `name` is the file's
 * SK_ name; a variant suffix (SK_Citizen_A, or a word: SK_LeahArms_Home) shares the base's takes
 * (A_Citizen_*, A_LeahArms_*).
 */
export function takeErrors(f: FbxFacts, glbTakes: readonly string[], name: string): string[] {
  const errors: string[] = [];
  const fbx = new Set(f.animStacks);
  const glb = new Set(glbTakes);
  if (fbx.size !== f.animStacks.length) errors.push(`duplicate AnimationStack names: ${f.animStacks.join(', ')}`);
  for (const t of glb) if (!fbx.has(t)) errors.push(`take ${t} is in the GLB but not the FBX`);
  for (const t of fbx) if (!glb.has(t)) errors.push(`take ${t} is in the FBX but not the GLB`);
  const stem = name.replace(/^SK_/, '');
  const base = stem.replace(/_[A-Z][a-z]*$/, '');
  const idle = [`A_${stem}_Idle`, `A_${base}_Idle`].find((t) => fbx.has(t));
  if (!idle) errors.push(`no idle take A_${stem}_Idle`);
  else {
    const prefix = idle.slice(0, -'Idle'.length);
    for (const t of fbx) if (!t.startsWith(prefix) || !/^[A-Z][A-Za-z0-9]*$/.test(t.slice(prefix.length))) errors.push(`take ${t} is not named ${prefix}<Take>`);
  }
  return errors;
}

export function fbxFacts(buf: Buffer): FbxFacts {
  const { version, nodes } = parseFbx(buf);
  const root = { children: nodes };
  const gs = props70(child(root, 'GlobalSettings'));
  const one = (k: string): number | null => {
    const v = gs.get(k);
    return v && v.length ? Number(v[0]) : null;
  };
  let zmin = Infinity;
  let zmax = -Infinity;
  let extent = 0;
  let armatureScale: number[] | null = null;
  const geometries: string[] = [];
  const animStacks: string[] = [];
  const byId = new Map<bigint, { name: string; type: string }>();
  for (const e of child(root, 'Objects')?.children ?? []) {
    if (e.name === 'Geometry') {
      geometries.push(objName(e.props[1]));
      const v = child(e, 'Vertices')?.props[0];
      if (v && typeof v === 'object') {
        const xs = v.values();
        for (let axis = 0; axis < 3; axis++) {
          let lo = Infinity;
          let hi = -Infinity;
          for (let i = axis; i < xs.length; i += 3) {
            if (xs[i] < lo) lo = xs[i];
            if (xs[i] > hi) hi = xs[i];
          }
          if (hi >= lo) {
            extent = Math.max(extent, hi - lo);
            if (axis === 2) {
              zmin = Math.min(zmin, lo);
              zmax = Math.max(zmax, hi);
            }
          }
        }
      }
    } else if (e.name === 'AnimationStack') {
      animStacks.push(objName(e.props[1]));
    } else if (e.name === 'Model') {
      const name = objName(e.props[1]);
      byId.set(e.props[0] as bigint, { name, type: String(e.props[2]) });
      if (name === 'Armature') {
        const s = props70(e).get('Lcl Scaling');
        armatureScale = s ? s.map(Number) : [1, 1, 1];
      }
    }
  }
  const parents = new Map<bigint, string | null>();
  for (const c of child(root, 'Connections')?.children ?? []) {
    if (c.props[0] !== 'OO') continue;
    const id = c.props[1] as bigint;
    if (!byId.has(id)) continue;
    parents.set(id, byId.get(c.props[2] as bigint)?.name ?? null);
  }
  const models = new Map<string, FbxModel>();
  for (const [id, m] of byId) models.set(m.name, { type: m.type, parent: parents.get(id) ?? null });
  return {
    version,
    unitScaleFactor: one('UnitScaleFactor'),
    upAxis: [one('UpAxis'), one('UpAxisSign')],
    frontAxis: [one('FrontAxis'), one('FrontAxisSign')],
    coordAxis: [one('CoordAxis'), one('CoordAxisSign')],
    height: zmax >= zmin ? zmax - zmin : 0,
    extent,
    armatureScale,
    models,
    geometries,
    animStacks,
  };
}

/**
 * Every texture path an FBX writes: each Texture's FileName and RelativeFilename, each Video's
 * Filename, RelativeFilename and Properties70 Path (empty strings skipped), with where it came from.
 */
export function fbxTexturePaths(buf: Buffer): { where: string; path: string }[] {
  const { nodes } = parseFbx(buf);
  const out: { where: string; path: string }[] = [];
  for (const e of child({ children: nodes }, 'Objects')?.children ?? []) {
    if (e.name !== 'Texture' && e.name !== 'Video') continue;
    const name = objName(e.props[1]);
    const add = (field: string, v: FbxProp | undefined): void => {
      if (typeof v === 'string' && v) out.push({ where: `${e.name} ${name} ${field}`, path: v });
    };
    for (const field of ['FileName', 'Filename', 'RelativeFilename']) add(field, child(e, field)?.props[0]);
    add('Path', props70(e).get('Path')?.[0]);
  }
  return out;
}

/**
 * charkit.fbx_texture_paths' contract for one FBX at `fbxDir`: every texture path is relative
 * (no drive, no leading slash, no backslash), and resolves from the FBX's folder to an existing
 * file directly in `texturesDir` (art/textures). `exists` is injected so the rule is testable.
 */
export function texturePathErrors(refs: { where: string; path: string }[], fbxDir: string, texturesDir: string, exists: (p: string) => boolean): string[] {
  const errors: string[] = [];
  const norm = (p: string): string => {
    const parts: string[] = [];
    for (const seg of p.split('/')) {
      if (seg === '' || seg === '.') continue;
      if (seg === '..') parts.pop();
      else parts.push(seg);
    }
    return '/' + parts.join('/');
  };
  const dir = texturesDir.split('\\').join('/').replace(/\/+$/, '');
  for (const r of refs) {
    if (/^([A-Za-z]:)?[\\/]/.test(r.path) || r.path.includes('\\')) {
      errors.push(`${r.where}: absolute or non-POSIX texture path ${r.path}`);
      continue;
    }
    const abs = norm(fbxDir.split('\\').join('/') + '/' + r.path);
    const parent = abs.slice(0, abs.lastIndexOf('/'));
    if (parent !== norm(dir)) errors.push(`${r.where}: ${r.path} does not point into art/textures`);
    else if (!exists(abs)) errors.push(`${r.where}: ${r.path} does not resolve (no ${abs.slice(abs.lastIndexOf('/') + 1)} in art/textures)`);
  }
  return errors;
}

/** charkit.fbx_frame_errors: the units and axes every Unreal FBX shares. */
export function frameErrors(f: FbxFacts): string[] {
  const errors: string[] = [];
  if (f.unitScaleFactor === null || Math.abs(f.unitScaleFactor - 100) > 1e-6)
    errors.push(`UnitScaleFactor ${f.unitScaleFactor} (want 100: metres in the file, Unreal scales to cm)`);
  const eq = (a: [number | null, number | null], b: [number, number]) => a[0] === b[0] && a[1] === b[1];
  if (!eq(f.upAxis, [2, 1]) || !eq(f.frontAxis, [1, 1]) || !eq(f.coordAxis, [0, -1]))
    errors.push(`axes up ${f.upAxis} front ${f.frontAxis} coord ${f.coordAxis} (want Z up / -Y forward: 2,1 / 1,1 / 0,-1)`);
  return errors;
}

const SUFFIX = /\.\d{3}$/;
const SOCKET = /^SOCKET_[A-Za-z][A-Za-z0-9]*$/;
const EMIT = /^emit_[a-z][a-z0-9_]*$/;

/** charkit.assert_fbx_unreal_prop: the static mesh contract (mesh = SM_<Name>, the file's name). */
export function propErrors(f: FbxFacts, mesh: string): string[] {
  const errors = frameErrors(f);
  if (!(f.extent > 0 && f.extent <= 20)) errors.push(`largest part ${f.extent.toFixed(3)} file units (want metres: 0-20)`);
  const top = f.models.get(mesh);
  if (!top || top.type !== 'Mesh' || top.parent !== null) errors.push(`no root Mesh named ${mesh}`);
  const ucx = new RegExp(`^UCX_${mesh.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}_\\d\\d$`);
  for (const name of [...f.models.keys(), ...f.geometries])
    if (SUFFIX.test(name)) errors.push(`${name} carries a Blender name-collision suffix`);
  for (const [name, m] of f.models) {
    if (name === mesh) continue;
    if (name.startsWith('UCX_')) {
      if (!ucx.test(name)) errors.push(`collision ${name} is not named UCX_${mesh}_NN`);
      if (m.type !== 'Mesh' || m.parent !== null) errors.push(`collision ${name}: ${m.type} under ${m.parent} (want a Mesh at the root)`);
    } else if (name.startsWith('SOCKET_')) {
      if (m.type !== 'Null' || m.parent !== mesh) errors.push(`socket ${name}: ${m.type} under ${m.parent} (want an empty under ${mesh})`);
      if (!SOCKET.test(name)) errors.push(`socket ${name} is not named SOCKET_<Name>`);
    } else if (name.startsWith('emit_')) {
      if (m.type !== 'Mesh' || m.parent !== mesh) errors.push(`emissive part ${name}: ${m.type} under ${m.parent} (want a Mesh under ${mesh})`);
      if (!EMIT.test(name)) errors.push(`emissive part ${name} is not named emit_<part>`);
    } else errors.push(`unexpected node ${name} (${m.type}): a prop holds only ${mesh}, UCX_, SOCKET_ and emit_ nodes`);
  }
  return errors;
}

/** charkit.assert_fbx_unreal: a character (1-2.5 file units tall unless `range` says otherwise). */
export function characterErrors(f: FbxFacts, range: [number, number] = [1, 2.5]): string[] {
  const errors = frameErrors(f);
  if (!(f.height >= range[0] && f.height <= range[1])) errors.push(`figure ${f.height.toFixed(3)} file units tall (want ${range[0]}-${range[1]})`);
  if (f.armatureScale && f.armatureScale.some((x) => Math.abs(x - 1) > 1e-4)) errors.push(`armature scale ${f.armatureScale} (want 1)`);
  for (const name of f.models.keys()) if (SUFFIX.test(name)) errors.push(`${name} carries a Blender name-collision suffix`);
  return errors;
}

/** Triangles of a model's visible meshes and of its UCX_ collision hulls. */
export interface TriCounts {
  mesh: number;
  ucx: number;
}

/**
 * Triangles in a binary FBX, split into UCX_ hulls and the rest by the Model each Geometry is
 * connected to (a geometry shared by two models counts twice, as it is drawn twice). An n-gon
 * counts n - 2 (Unreal triangulates it on import the way Blender's glTF exporter does).
 */
export function fbxTriangles(buf: Buffer): TriCounts {
  const { nodes } = parseFbx(buf);
  const root = { children: nodes };
  const geoTris = new Map<bigint, number>();
  const modelName = new Map<bigint, string>();
  for (const e of child(root, 'Objects')?.children ?? []) {
    if (e.name === 'Geometry') {
      const pvi = child(e, 'PolygonVertexIndex')?.props[0];
      if (!pvi || typeof pvi !== 'object') continue;
      const idx = pvi.values();
      let n = 0;
      let tris = 0;
      for (let i = 0; i < idx.length; i++) {
        n++;
        if (idx[i] < 0) {
          tris += n - 2;
          n = 0;
        }
      }
      geoTris.set(e.props[0] as bigint, tris);
    } else if (e.name === 'Model') modelName.set(e.props[0] as bigint, objName(e.props[1]));
  }
  const out: TriCounts = { mesh: 0, ucx: 0 };
  for (const c of child(root, 'Connections')?.children ?? []) {
    if (c.props[0] !== 'OO') continue;
    const tris = geoTris.get(c.props[1] as bigint);
    const model = modelName.get(c.props[2] as bigint);
    if (tris === undefined || model === undefined) continue;
    if (/^UCX_/.test(model)) out.ucx += tris;
    else out.mesh += tris;
  }
  return out;
}

/** Triangles in a binary glTF, per node that draws a mesh (triangle primitives), UCX_ nodes apart. */
export function glbTriangles(buf: Buffer): TriCounts {
  if (buf.toString('latin1', 0, 4) !== 'glTF') throw new Error('GLB: bad magic');
  const len = buf.readUInt32LE(12);
  const json = JSON.parse(buf.toString('utf8', 20, 20 + len)) as {
    nodes?: { name?: string; mesh?: number }[];
    meshes?: { primitives: { indices?: number; mode?: number; attributes: Record<string, number> }[] }[];
    accessors?: { count: number }[];
  };
  const acc = json.accessors ?? [];
  const meshTris = (mi: number): number => {
    let t = 0;
    for (const p of json.meshes?.[mi]?.primitives ?? []) {
      if ((p.mode ?? 4) !== 4) continue;
      t += (p.indices !== undefined ? acc[p.indices].count : acc[p.attributes.POSITION].count) / 3;
    }
    return t;
  };
  const out: TriCounts = { mesh: 0, ucx: 0 };
  for (const n of json.nodes ?? []) {
    if (n.mesh === undefined) continue;
    if (/^UCX_/.test(n.name ?? '')) out.ucx += meshTris(n.mesh);
    else out.mesh += meshTris(n.mesh);
  }
  return out;
}
