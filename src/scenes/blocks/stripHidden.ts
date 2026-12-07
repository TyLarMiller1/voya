import * as THREE from 'three';
import type { BoxCollider } from '../../core/Collision';

/**
 * Hidden-face stripping for the city kit's street blocks (load time only): the faces of a
 * batch that press into a building's mass (party walls, a side wall against the next front,
 * faces inside overlapping corner blocks) are never seen from anywhere Leah can stand, so they
 * are dropped. About a fifth of a block's triangles.
 *
 * The same pass 1.1b runs (walkToWork.ts keeps its own copy for now; this is the shared one:
 * 1.3's curfew route uses it, and 1.1b can import it instead of its copy).
 *
 * Unreal: not needed (the level's meshes are merged and the hidden faces removed by HLOD /
 * the merge tool's "remove hidden faces"), documented here for the rebuild.
 */

/** How far off a triangle's centre (m, along its normal) the probe for "inside a mass" goes. */
export const HIDDEN_PROBE = 0.1;
/** Faces this close inside a building box's side are its facade's recesses (sash windows 0.14 m, shop glass and doorways up to ~1.2 m): never stripped (m). */
export const RECESS_KEEP = 1.5;

/**
 * A batch's geometry without the triangles that face into a building's mass: a point just
 * off the triangle's centre along its normal (HIDDEN_PROBE m) inside a building volume (a
 * UCX box over 8 m tall) means the face is pressed against or inside that building. A face set
 * into a building's OWN front (a window's recess back, a shop's glass behind its pilasters)
 * lies just inside that building's box too, facing the street: it is kept. A face is dropped
 * only if the box also holds the point just behind it (the face is inside the mass) and it lies
 * deeper than RECESS_KEEP from every side of the box, or if the point behind it is outside the
 * box (the face is pressed against the box from outside: a party wall). Non-indexed batches
 * (props.ts); returns the input when nothing is dropped.
 */
export function stripHidden(geo: THREE.BufferGeometry, volumes: readonly BoxCollider[]): THREE.BufferGeometry {
  if (geo.index) return geo;
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  const tris = pos.count / 3;
  const keep = new Uint8Array(tris);
  let kept = 0;
  for (let t = 0; t < tris; t++) {
    const a = t * 3;
    const cx = (pos.getX(a) + pos.getX(a + 1) + pos.getX(a + 2)) / 3;
    const cy = (pos.getY(a) + pos.getY(a + 1) + pos.getY(a + 2)) / 3;
    const cz = (pos.getZ(a) + pos.getZ(a + 1) + pos.getZ(a + 2)) / 3;
    let nx = nrm.getX(a) + nrm.getX(a + 1) + nrm.getX(a + 2);
    let ny = nrm.getY(a) + nrm.getY(a + 1) + nrm.getY(a + 2);
    let nz = nrm.getZ(a) + nrm.getZ(a + 1) + nrm.getZ(a + 2);
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    const qx = cx + nx * HIDDEN_PROBE;
    const qy = cy + ny * HIDDEN_PROBE;
    const qz = cz + nz * HIDDEN_PROBE;
    let hidden = false;
    for (let i = 0; i < volumes.length && !hidden; i++) {
      const b = volumes[i];
      if (qy <= b.min.y || qy >= b.max.y) continue;
      if (!insideBox(b, qx, qz)) continue;
      hidden = !insideBox(b, cx - nx * HIDDEN_PROBE, cz - nz * HIDDEN_PROBE) || depthInBox(b, qx, qz) > RECESS_KEEP;
    }
    if (!hidden) {
      keep[t] = 1;
      kept++;
    }
  }
  if (kept === tris) return geo;
  const out = new THREE.BufferGeometry();
  for (const name of Object.keys(geo.attributes)) {
    const src = geo.getAttribute(name) as THREE.BufferAttribute;
    const n = src.itemSize;
    const arr = new Float32Array(kept * 3 * n);
    let o = 0;
    for (let t = 0; t < tris; t++) {
      if (!keep[t]) continue;
      for (let k = 0; k < 3 * n; k++) arr[o++] = src.array[t * 3 * n + k] as number;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, n));
  }
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/** The building volumes of a collision world: UCX boxes over 8 m tall and 20 m² of footprint. */
export function buildingVolumes(boxes: readonly BoxCollider[]): BoxCollider[] {
  return boxes.filter((b) => b.max.y - b.min.y > 8 && (b.max.x - b.min.x) * (b.max.z - b.min.z) > 20);
}

/** How far (x, z) lies inside a collider's XZ footprint: the distance to its nearest side (negative outside). */
function depthInBox(b: BoxCollider, x: number, z: number): number {
  let lx = x;
  let lz = z;
  if (b.rotY) {
    const cx = (b.min.x + b.max.x) / 2;
    const cz = (b.min.z + b.max.z) / 2;
    const s = Math.sin(b.rotY);
    const c = Math.cos(b.rotY);
    lx = cx + (x - cx) * c - (z - cz) * s;
    lz = cz + (x - cx) * s + (z - cz) * c;
  }
  return Math.min(lx - b.min.x, b.max.x - lx, lz - b.min.z, b.max.z - lz);
}

/** Is (x, z) strictly inside a collider's XZ footprint (rotated about its centre)? */
function insideBox(b: BoxCollider, x: number, z: number): boolean {
  let lx = x;
  let lz = z;
  if (b.rotY) {
    const cx = (b.min.x + b.max.x) / 2;
    const cz = (b.min.z + b.max.z) / 2;
    const s = Math.sin(b.rotY);
    const c = Math.cos(b.rotY);
    const dx = x - cx;
    const dz = z - cz;
    lx = cx + dx * c - dz * s;
    lz = cz + dx * s + dz * c;
  }
  return lx > b.min.x && lx < b.max.x && lz > b.min.z && lz < b.max.z;
}
