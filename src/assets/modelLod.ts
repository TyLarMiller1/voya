import * as THREE from 'three';

/**
 * Distance level of detail for characters.
 *
 * Every character GLB carries, per drawn primitive, a second index buffer over the same
 * vertices with about half the triangles (tools/glb-pack/pack.mjs `LOD`, the primitive's
 * `extras.lod1`). AssetManager registers it at load (`registerLod`): the coarse geometry
 * shares every attribute of the full one (positions, skin weights, the baked glow), so it
 * costs one small index buffer and no vertex memory, and skinning is unchanged.
 *
 * Each clone's mesh that has one gets `lodBeforeRender` as its `onBeforeRender` (`attachLod`,
 * from AssetManager's clone): three calls it for a mesh it is about to draw in a colour pass,
 * so a hidden or culled character costs nothing, and no system walks the scene. It compares
 * the mesh's distance from the camera drawing it, scaled by that camera's zoom (a cutscene's
 * long lens sees a far character large, so it keeps the full mesh), with `LOD_FAR` and swaps
 * `mesh.geometry`; the swap shows from the next frame. Back to the full mesh inside
 * `LOD_NEAR` (the gap is the hysteresis: no flicker on the line). No allocation: two WeakMap
 * lookups and a few multiplications per drawn character mesh.
 *
 * A mesh a scene gave a geometry of its own (bakeCharacterLight's baked copy for the close
 * cast, a live screen) is in neither map and is left alone: the cast seen up close never
 * swaps. First-person arms are always inside LOD_NEAR.
 *
 * Unreal: nothing to port. Import the FBX and let the skeletal mesh build its LODs
 * (LOD 1 at 50 % triangles, screen size ~0.12 matches 15 m at a 65° view).
 */

/** Past this many metres (at the player's 65° view) a character draws its coarse mesh. */
export const LOD_FAR = 15;
/** Inside this it draws the full mesh again. */
export const LOD_NEAR = 13;
/** The projection scale (1 / tan(fov / 2)) the distances are written for: the player's 65°. */
const REF_FOCAL = 1 / Math.tan((65 / 2) * (Math.PI / 180));

const fullToLod = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
const lodToFull = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

/** Give `full` a coarse twin drawing `index` over the same attributes (once per loaded geometry). */
export function registerLod(full: THREE.BufferGeometry, index: THREE.BufferAttribute): THREE.BufferGeometry | null {
  if (fullToLod.has(full)) return fullToLod.get(full) as THREE.BufferGeometry;
  // one draw range per material is the only layout the coarse index keeps
  if (full.groups.length > 0 || !full.index || index.count >= full.index.count) return null;
  const lod = new THREE.BufferGeometry();
  lod.name = full.name ? `${full.name}_lod1` : 'lod1';
  for (const name of Object.keys(full.attributes)) lod.setAttribute(name, full.attributes[name]);
  lod.setIndex(index);
  if (!full.boundingBox) full.computeBoundingBox();
  if (!full.boundingSphere) full.computeBoundingSphere();
  lod.boundingBox = full.boundingBox;
  lod.boundingSphere = full.boundingSphere;
  fullToLod.set(full, lod);
  lodToFull.set(lod, full);
  return lod;
}

/** The coarse twin of a full geometry, or the full one of a coarse twin (tests, AssetManager's release). */
export function lodTwin(geometry: THREE.BufferGeometry): THREE.BufferGeometry | undefined {
  return fullToLod.get(geometry) ?? lodToFull.get(geometry);
}

/** True when `geometry` is a coarse twin. */
export function isLod(geometry: THREE.BufferGeometry): boolean {
  return lodToFull.has(geometry);
}

/**
 * Which geometry a mesh should draw: `current` unless it crossed a threshold.
 * `d2` is the squared distance to the camera, `focal` the camera's projection scale
 * (projectionMatrix.elements[5]). Pure, for the unit test.
 */
export function pickLod(current: THREE.BufferGeometry, d2: number, focal: number): THREE.BufferGeometry {
  const k = focal / REF_FOCAL; // > 1: a longer lens, the same size on screen from k times as far
  const lod = fullToLod.get(current);
  if (lod !== undefined) return d2 > LOD_FAR * LOD_FAR * k * k ? lod : current;
  const full = lodToFull.get(current);
  if (full !== undefined) return d2 < LOD_NEAR * LOD_NEAR * k * k ? full : current;
  return current;
}

/** `onBeforeRender` of a mesh with a coarse twin (set by attachLod). */
export function lodBeforeRender(this: THREE.Object3D, _renderer: unknown, _scene: unknown, camera: THREE.Camera): void {
  const mesh = this as THREE.Mesh;
  const m = mesh.matrixWorld.elements;
  const c = camera.matrixWorld.elements;
  const dx = m[12] - c[12];
  const dy = m[13] - c[13];
  const dz = m[14] - c[14];
  const next = pickLod(mesh.geometry, dx * dx + dy * dy + dz * dz, camera.projectionMatrix.elements[5]);
  if (next !== mesh.geometry) mesh.geometry = next;
}

/** Hook every mesh under `root` whose geometry has a coarse twin (a fresh clone of a cached model). */
export function attachLod(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && fullToLod.has(mesh.geometry)) mesh.onBeforeRender = lodBeforeRender as THREE.Mesh['onBeforeRender'];
  });
}
