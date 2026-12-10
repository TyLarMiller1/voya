import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BoxCollider } from './Collision';
import type { Surface, Vec3Tuple } from './types';
import { createPS1Material } from '../rendering/ps1Material';

/**
 * Authored static props (art/props/*.py -> SM_<Name>.glb / .fbx) placed in a
 * scene: the helpers behind BaseScene.placeProp / flushProps. A prop's file
 * holds, by node name (the Unreal static mesh conventions):
 *  - visible meshes: baked into world space with the scene's prelight
 *    (ps1Baked) and the authored AO (vertex colour), then merged into one draw
 *    call per texture (PropBatches);
 *  - `UCX_<mesh>_NN` boxes: the collision, never drawn. Each becomes a
 *    collider (propColliders) that hugs the visible mesh at the prop's
 *    position, Y rotation AND scale, so no prop is ever an invisible wall;
 *  - `emit_*` parts: the light source itself (a bulb, a diffuser, a lens),
 *    drawn with the material the scene gives (an unlit, unsnapped emissive) or
 *    left out;
 *  - `SOCKET_<Name>` empties: where the scene hangs its light, halo or flame
 *    (world positions in PropParts.sockets).
 * Unreal: the same SM_ with Combine Meshes, Import Collision (UCX_), sockets
 * from the SOCKET_ empties; the emissive slot gets MI_*_Emit (docs/UNREAL_HANDOFF.md).
 */

/** Light baked into a prop's vertices (ps1Baked: linear, fraction of albedo added on top of the real lights). */
export type Prelight = (x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3) => THREE.Vector3;

export interface PlacePropOptions {
  /** Yaw in degrees about the pivot (positive turns left, as BaseScene.addModel). */
  rotY?: number;
  /** Scale about the pivot (base centre). Colliders scale with it. */
  scale?: Vec3Tuple;
  /** UCX_ boxes become colliders (default true). */
  collide?: boolean;
  /** Soft colliders (BoxCollider.soft: walked round, brushed, never a step): a holdall, a mattress. */
  soft?: boolean;
  /** Footstep surface of its colliders. */
  surface?: Surface;
  /** Material for the `emit_*` parts (its emissiveMap is taken from the part's texture if unset); absent = not drawn. */
  emitMaterial?: THREE.MeshLambertMaterial;
  /**
   * Build the prop mirrored in the plane y = mirrorY (a PS1-style reflection under
   * water): geometry only, into `mirror:` batches; no colliders, no emits.
   */
  mirrorY?: number;
  /**
   * false: it throws no shadow (a `:noshadow` batch of its own, `userData.noShadow`): what lies
   * flat on a wall or floor, or stands where no casting light reaches. A shadow pass draws every
   * caster once per map face (six for a point light), so this is where a set's shadow budget goes.
   */
  shadow?: boolean;
}

/** What placeProp hands back. */
export interface PropParts {
  /** The emissive meshes it added (empty without `emitMaterial`). */
  emits: THREE.Mesh[];
  /** SOCKET_<Name> empties by <Name>, world positions. */
  sockets: Map<string, THREE.Vector3>;
  /** The colliders it registered (from its UCX_ boxes). */
  colliders: BoxCollider[];
}

const _inv = new THREE.Matrix4();
const _rel = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _one = new THREE.Vector3(1, 1, 1);
const _up = new THREE.Vector3(0, 1, 0);
const _p = new THREE.Vector3();

/**
 * Collider boxes from a placed prop's UCX_ meshes. `root` must already carry
 * its placement (position `pos`, rotation Y `rotY` radians, any scale) with its
 * world matrices updated. Each box is measured in a frame with the translation
 * and the yaw removed but the scale kept, so a prop scaled to 0.7 gets a 0.7
 * collider, then placed like BaseScene.addModel's (Collision rotates a box
 * about its own centre, the prop about its pivot: the centre is moved by the
 * same rotation so they agree). Pure: registers nothing.
 */
export function propColliders(root: THREE.Object3D, pos: Vec3Tuple, rotY: number, opts: { soft?: boolean; surface?: Surface } = {}): BoxCollider[] {
  _inv.compose(_p.set(pos[0], pos[1], pos[2]), _q.setFromAxisAngle(_up, rotY), _one).invert();
  const out: BoxCollider[] = [];
  const c = Math.cos(rotY);
  const sn = Math.sin(rotY);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.name.startsWith('UCX_')) return;
    const g = mesh.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    const bb = g.boundingBox!.clone().applyMatrix4(_rel.multiplyMatrices(_inv, mesh.matrixWorld));
    const cx = (bb.min.x + bb.max.x) / 2;
    const cz = (bb.min.z + bb.max.z) / 2;
    const hx = (bb.max.x - bb.min.x) / 2;
    const hz = (bb.max.z - bb.min.z) / 2;
    const wx = pos[0] + cx * c + cz * sn;
    const wz = pos[2] - cx * sn + cz * c;
    out.push({
      min: new THREE.Vector3(wx - hx, pos[1] + bb.min.y, wz - hz),
      max: new THREE.Vector3(wx + hx, pos[1] + bb.max.y, wz + hz),
      rotY: rotY || undefined,
      name: mesh.name,
      surface: opts.surface,
      soft: opts.soft || undefined,
    });
  });
  return out;
}

/**
 * Mirror geometry in the plane y = planeY in place (positions and normals),
 * swapping each triangle's winding so the faces still face out. Non-indexed only.
 */
export function mirrorGeometryY(geo: THREE.BufferGeometry, planeY: number): void {
  const W2 = 2 * planeY;
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, W2 - pos.getY(i));
    if (nrm) nrm.setY(i, -nrm.getY(i));
  }
  for (const name of Object.keys(geo.attributes)) {
    const a = geo.getAttribute(name) as THREE.BufferAttribute;
    const k = a.itemSize;
    const arr = a.array as Float32Array;
    for (let t = 0; t + 2 < a.count; t += 3) {
      for (let ch = 0; ch < k; ch++) {
        const i1 = (t + 1) * k + ch;
        const i2 = (t + 2) * k + ch;
        const v = arr[i1];
        arr[i1] = arr[i2];
        arr[i2] = v;
      }
    }
  }
}

const _c = new THREE.Color();
const _pl = new THREE.Vector3();

/**
 * One visible prop mesh baked into world space: non-indexed position / normal /
 * uv, `color` = the material colour (white when textured) x the authored AO
 * (glTF stores vertex colour linear: re-encoded so it reads as authored), and
 * `ps1Baked` from `prelight` at each world vertex.
 */
export function bakePropMesh(mesh: THREE.Mesh, prelight: Prelight): THREE.BufferGeometry {
  const src = mesh.material as THREE.MeshLambertMaterial;
  const g0 = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
  g0.applyMatrix4(mesh.matrixWorld);
  const pa = g0.getAttribute('position');
  const na = g0.getAttribute('normal');
  const ua = g0.getAttribute('uv');
  const ca = g0.getAttribute('color');
  const n = pa.count;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pa.array as ArrayLike<number>), 3));
  geo.setAttribute('normal', na ? new THREE.BufferAttribute(new Float32Array(na.array as ArrayLike<number>), 3) : new THREE.BufferAttribute(new Float32Array(n * 3).fill(0), 3));
  if (!na) geo.computeVertexNormals();
  geo.setAttribute('uv', ua ? new THREE.BufferAttribute(new Float32Array(ua.array as ArrayLike<number>), 2) : new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  const col = new Float32Array(n * 3);
  const lit = new Float32Array(n * 3);
  const base = src.map ? _c.set(1, 1, 1) : _c.copy(src.color);
  const nrm = geo.getAttribute('normal');
  for (let i = 0; i < n; i++) {
    const ao = ca ? Math.pow(ca.getX(i), 1 / 2.2) : 1;
    col[i * 3] = base.r * ao;
    col[i * 3 + 1] = base.g * ao;
    col[i * 3 + 2] = base.b * ao;
    prelight(pa.getX(i), pa.getY(i), pa.getZ(i), nrm.getX(i), nrm.getY(i), nrm.getZ(i), _pl);
    lit[i * 3] = _pl.x;
    lit[i * 3 + 1] = _pl.y;
    lit[i * 3 + 2] = _pl.z;
  }
  g0.dispose();
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('ps1Baked', new THREE.BufferAttribute(lit, 3));
  return geo;
}

/**
 * Baked prop geometry waiting to be merged: one batch (one draw call) per
 * texture, `mirror:` batches apart. Owns the batch materials (prelit, vertex
 * coloured, double-sided PS1 materials) and frees them in dispose().
 */
export class PropBatches {
  private batches = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[]; noShadow: boolean }>();
  private materials: THREE.Material[] = [];

  /** Geometry baked but not merged yet. */
  get pending(): boolean {
    for (const b of this.batches.values()) if (b.geos.length) return true;
    return false;
  }

  /**
   * `alphaTest` > 0 (a glTF alphaMode MASK material: chain-link, netting, puddles,
   * chalk) gets a batch of its own, alpha-tested at that cutoff: the city kit's
   * M_CityCutout, Masked in Unreal. `noShadow` (a placement's `shadow: false`) batches apart
   * too (`:noshadow`), a mesh the shadow passes skip (Unreal: Cast Shadow off).
   */
  add(geo: THREE.BufferGeometry, map: THREE.Texture | null, mirror = false, alphaTest = 0, noShadow = false): void {
    const key = `${mirror ? 'mirror:' : ''}prop:${map ? map.name || map.uuid : 'plain'}${noShadow ? ':noshadow' : ''}${alphaTest > 0 ? ':cut' : ''}`;
    let bt = this.batches.get(key);
    if (!bt) {
      const mat = createPS1Material({ map, vertexColors: true, baked: true, side: THREE.DoubleSide, alphaTest });
      this.materials.push(mat);
      bt = { mat, geos: [], noShadow };
      this.batches.set(key, bt);
    }
    bt.geos.push(geo);
  }

  /** Merge every pending batch into one static mesh (named `batch:<key>`), add it to `scene`, return the new meshes. */
  flush(scene: THREE.Object3D): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const [key, bt] of this.batches) {
      if (!bt.geos.length) continue;
      const geo = mergeGeometries(bt.geos, false);
      for (const g of bt.geos) g.dispose();
      bt.geos = [];
      if (!geo) {
        console.warn(`[props] could not merge batch ${key}`);
        continue;
      }
      const mesh = new THREE.Mesh(geo, bt.mat);
      mesh.name = `batch:${key}`;
      if (bt.noShadow) mesh.userData.noShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      scene.add(mesh);
      out.push(mesh);
    }
    return out;
  }

  dispose(): void {
    for (const b of this.batches.values()) for (const g of b.geos) g.dispose();
    this.batches.clear();
    for (const m of this.materials) m.dispose();
    this.materials = [];
  }
}
