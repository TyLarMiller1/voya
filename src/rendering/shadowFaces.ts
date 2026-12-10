import * as THREE from 'three';

/**
 * A point light's shadow is a cube map: six passes, one per face. Three culls each pass by a
 * mesh's bounding sphere, and a static prop batch (placeProp's `batch:prop:<texture>`: every prop
 * of one texture merged, spanning the room) is around the light, so all of it was drawn six
 * times: P.1 drew 94.8k shadow triangles a frame for 21k of casters, 1.4 108.7k for 29k (the
 * owner's UHD 620 bench). Here each such batch's triangles are sorted once, when the scene
 * enters (its vertex attributes permuted in place: the batches are not indexed; an indexed one's
 * index instead), by the cube face they fall in as seen from the scene's casting point light:
 *
 *   [ face +X | -X | +Y | -Y | +Z | -Z | straddlers | out of reach ]
 *
 * and each cube pass draws only its own face's range and the straddlers (triangles that touch
 * more than one face's pyramid), through three's `onBeforeShadow` hook. Triangles farther from
 * the light than its range (the shadow camera's far plane: they could not be in the map) are in no
 * pass. The main pass draws the whole buffer as before (opaque: order is free), so nothing is
 * duplicated, added to the graph or allocated per frame.
 *
 * Safe by construction: the ranges are used only for the pass of the light they were sorted for,
 * while that light stands within `MOVE_TOLERANCE` of where it stood and reaches no farther; any
 * other casting light (a spot, the sun, a second point light) or a moved light gets the whole
 * buffer, as three would draw it. The face planes and the reach carry `SORT_MARGIN`, more than the
 * tolerance and the filter's radius.
 *
 * Pure part: `sortTrianglesByCubeFace` (tests/shadowFaces.test.ts).
 * Unreal: nothing to port (the engine culls per cube face itself).
 */

/** Slack on a face's bounding planes and on the light's reach (m). */
export const SORT_MARGIN = 0.15;
/** The light may stand this far from where the batch was sorted for it (m): a flame's flicker, not a move. */
export const MOVE_TOLERANCE = 0.05;
/** Ranges: start and count for the six faces (+X -X +Y -Y +Z -Z), the straddlers, the out-of-reach. */
export const RANGE_STRADDLE = 6;
export const RANGE_FAR = 7;

/** Squared distance from the origin to triangle (a, b, c) (Ericson, closest point on a triangle). */
function distSqToTriangle(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number): number {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  const d1 = -(abx * ax + aby * ay + abz * az);
  const d2 = -(acx * ax + acy * ay + acz * az);
  if (d1 <= 0 && d2 <= 0) return ax * ax + ay * ay + az * az;
  const d3 = -(abx * bx + aby * by + abz * bz);
  const d4 = -(acx * bx + acy * by + acz * bz);
  if (d3 >= 0 && d4 <= d3) return bx * bx + by * by + bz * bz;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    const x = ax + abx * v, y = ay + aby * v, z = az + abz * v;
    return x * x + y * y + z * z;
  }
  const d5 = -(abx * cx + aby * cy + abz * cz);
  const d6 = -(acx * cx + acy * cy + acz * cz);
  if (d6 >= 0 && d5 <= d6) return cx * cx + cy * cy + cz * cz;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    const x = ax + acx * w, y = ay + acy * w, z = az + acz * w;
    return x * x + y * y + z * z;
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    const x = bx + (cx - bx) * w, y = by + (cy - by) * w, z = bz + (cz - bz) * w;
    return x * x + y * y + z * z;
  }
  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  const x = ax + abx * v + acx * w, y = ay + aby * v + acy * w, z = az + abz * v + acz * w;
  return x * x + y * y + z * z;
}

/**
 * Sort the triangles of `pos` (xyz triples in world axes; `index` their corners, or null: three
 * vertices in a row each) into the eight ranges for a light at `light`. A triangle is in face F's
 * range when it can touch only F's pyramid (its three vertices are not all outside one of the
 * pyramid's four planes, by more than `margin`, for F alone); when it can touch several it is a
 * straddler; when its nearest point is farther than `range + margin` it is out of reach. Returns
 * `order` (the triangles' numbers in their new order) and `ranges` (start, count per range, in
 * corners: three per triangle). Stable within a range. Pure.
 */
export function sortTrianglesByCubeFace(pos: ArrayLike<number>, index: ArrayLike<number> | null, light: readonly [number, number, number], range: number, margin = SORT_MARGIN): { order: Uint32Array; ranges: Int32Array } {
  const tris = Math.floor((index ? index.length : pos.length / 3) / 3);
  const bucket = new Uint8Array(tris);
  const counts = new Int32Array(8);
  const m = margin * Math.SQRT2;
  const reach = range > 0 && Number.isFinite(range) ? (range + margin) * (range + margin) : Infinity;
  const v = new Float64Array(9);
  for (let t = 0; t < tris; t++) {
    for (let k = 0; k < 3; k++) {
      const i = (index ? index[t * 3 + k] : t * 3 + k) * 3;
      v[k * 3] = pos[i] - light[0];
      v[k * 3 + 1] = pos[i + 1] - light[1];
      v[k * 3 + 2] = pos[i + 2] - light[2];
    }
    let b = RANGE_STRADDLE;
    if (distSqToTriangle(v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8]) > reach) b = RANGE_FAR;
    else {
      let touched = 0;
      let face = -1;
      for (let f = 0; f < 6; f++) {
        // the face's axis a (signed) and the two others: inside where a >= |b| and a >= |c|
        const ai = f >> 1;
        const sign = f & 1 ? -1 : 1;
        const bi = (ai + 1) % 3;
        const ci = (ai + 2) % 3;
        let out = false;
        for (let p = 0; p < 4 && !out; p++) {
          const oi = p < 2 ? bi : ci;
          const os = p & 1 ? -1 : 1;
          // plane: a - os * o >= -m; outside it when all three vertices are below
          if (sign * v[ai] - os * v[oi] < -m && sign * v[3 + ai] - os * v[3 + oi] < -m && sign * v[6 + ai] - os * v[6 + oi] < -m) out = true;
        }
        if (!out) {
          touched++;
          face = f;
        }
      }
      if (touched === 1) b = face;
    }
    bucket[t] = b;
    counts[b] += 3;
  }
  const ranges = new Int32Array(16);
  let at = 0;
  for (let b = 0; b < 8; b++) {
    ranges[b * 2] = at;
    ranges[b * 2 + 1] = counts[b];
    at += counts[b];
  }
  const order = new Uint32Array(tris);
  const fill = new Int32Array(8);
  for (let t = 0; t < tris; t++) {
    const b = bucket[t];
    order[(ranges[b * 2] + fill[b]) / 3] = t;
    fill[b] += 3;
  }
  return { order, ranges };
}

/** `array` (`size` numbers per corner, three corners per triangle) with its triangles in `order`. In place. */
export function permuteTriangles(array: { [i: number]: number; length: number; slice(): ArrayLike<number> }, size: number, order: Uint32Array): void {
  const src = array.slice();
  const n = size * 3;
  for (let t = 0; t < order.length; t++) {
    const from = order[t] * n;
    const to = t * n;
    for (let k = 0; k < n; k++) array[to + k] = src[from + k];
  }
}

interface FaceSort {
  camera: THREE.Camera;
  light: THREE.PointLight;
  x: number;
  y: number;
  z: number;
  range: number;
  ranges: Int32Array;
}

/** The cube face (0..5: +X -X +Y -Y +Z -Z) a shadow camera looks down. */
function faceOf(e: ArrayLike<number>): number {
  // the camera looks down its -Z: the third column of its world matrix, negated
  const x = -e[8], y = -e[9], z = -e[10];
  const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
  if (ax >= ay && ax >= az) return x >= 0 ? 0 : 1;
  if (ay >= az) return y >= 0 ? 2 : 3;
  return z >= 0 ? 4 : 5;
}

function beforeShadow(this: THREE.Object3D, renderer: THREE.WebGLRenderer, object: THREE.Object3D, _camera: THREE.Camera, shadowCamera: THREE.Camera, geometry: THREE.BufferGeometry, depthMaterial: THREE.Material): void {
  const sf = object.userData.shadowFaces as FaceSort | undefined;
  if (!sf || shadowCamera !== sf.camera) return;
  const e = shadowCamera.matrixWorld.elements;
  const l = sf.light;
  // moved, or reaching farther than when it was sorted: the whole buffer, as three draws it
  if (Math.abs(e[12] - sf.x) > MOVE_TOLERANCE || Math.abs(e[13] - sf.y) > MOVE_TOLERANCE || Math.abs(e[14] - sf.z) > MOVE_TOLERANCE) return;
  if (l.distance <= 0 ? Number.isFinite(sf.range) : l.distance > sf.range + 1e-3) return;
  const r = sf.ranges;
  const f = faceOf(e) * 2;
  const sc = r[RANGE_STRADDLE * 2 + 1];
  if (sc > 0 && r[f + 1] > 0) {
    // the straddlers first, as a draw of their own; three's own draw follows with the face's range
    geometry.setDrawRange(r[RANGE_STRADDLE * 2], sc);
    renderer.renderBufferDirect(shadowCamera, null as unknown as THREE.Scene, geometry, depthMaterial, object, null as unknown as THREE.GeometryGroup);
    geometry.setDrawRange(r[f], r[f + 1]);
  } else if (sc > 0) geometry.setDrawRange(r[RANGE_STRADDLE * 2], sc);
  else geometry.setDrawRange(r[f], r[f + 1]);
}

function afterShadow(this: THREE.Object3D, _renderer: THREE.WebGLRenderer, _object: THREE.Object3D, _camera: THREE.Camera, _shadowCamera: THREE.Camera, geometry: THREE.BufferGeometry): void {
  geometry.setDrawRange(0, Infinity);
}

const _v = new THREE.Vector3();

/**
 * Sort a scene's static prop batches for its casting point light (called when the scene has
 * entered, after the shadow flags are set: lighting.ts prepareShadows). The light: the brightest
 * top-level point light that casts (a scene has at most two casting lights). Batches: plain meshes
 * named `batch:` that cast, with one opaque material, plain (not interleaved) attributes and
 * world-space geometry of their own. Load time only. Returns how many batches were sorted.
 */
export function sortShadowFaces(root: THREE.Object3D): number {
  let light: THREE.PointLight | null = null;
  const kids = root.children;
  for (let i = 0; i < kids.length; i++) {
    const l = kids[i] as THREE.PointLight;
    if (!l.isPointLight || !l.castShadow || !l.shadow) continue;
    if (!light || l.intensity > light.intensity) light = l;
  }
  if (!light) return 0;
  light.updateWorldMatrix(true, false);
  const lp = _v.setFromMatrixPosition(light.matrixWorld);
  const at: [number, number, number] = [lp.x, lp.y, lp.z];
  const range = light.distance > 0 ? light.distance : Infinity;
  let n = 0;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.castShadow || !o.name.startsWith('batch:')) return;
    if ((o as THREE.SkinnedMesh).isSkinnedMesh || (o as THREE.InstancedMesh).isInstancedMesh || (o as THREE.BatchedMesh).isBatchedMesh) return;
    const geo = mesh.geometry;
    const mat = mesh.material as THREE.Material;
    if (Array.isArray(mat) || mat.alphaTest > 0 || geo.groups.length > 0 || o.userData.shared || geo.morphAttributes.position) return;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    if (!pos || pos.itemSize !== 3) return;
    for (const k in geo.attributes) if ((geo.attributes[k] as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) return;
    // the batch's vertices are world space under an identity matrix; anything else is left alone
    mesh.updateWorldMatrix(true, false);
    const me = mesh.matrixWorld.elements;
    let identity = true;
    for (let i = 0; i < 16; i++) if (Math.abs(me[i] - (i % 5 === 0 ? 1 : 0)) > 1e-6) identity = false;
    if (!identity) return;
    const sorted = sortTrianglesByCubeFace(pos.array as ArrayLike<number>, geo.index ? (geo.index.array as ArrayLike<number>) : null, at, range);
    if (geo.index) {
      permuteTriangles(geo.index.array as Uint32Array, 1, sorted.order);
      geo.index.needsUpdate = true;
    } else {
      for (const k in geo.attributes) {
        const a = geo.attributes[k] as THREE.BufferAttribute;
        permuteTriangles(a.array as Float32Array, a.itemSize, sorted.order);
        a.needsUpdate = true;
      }
    }
    const sf: FaceSort = { camera: light!.shadow.camera, light: light!, x: at[0], y: at[1], z: at[2], range, ranges: sorted.ranges };
    o.userData.shadowFaces = sf;
    o.onBeforeShadow = beforeShadow as unknown as THREE.Object3D['onBeforeShadow'];
    o.onAfterShadow = afterShadow as unknown as THREE.Object3D['onAfterShadow'];
    n++;
  });
  return n;
}
