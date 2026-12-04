import * as THREE from 'three';
import type { Surface } from './types';

/**
 * Axis-aligned boxes (optionally rotated about Y). No physics library.
 * Every collider is created from a visible mesh (see BaseScene.addBox), so
 * there are never invisible walls.
 */
export interface BoxCollider {
  min: THREE.Vector3;
  max: THREE.Vector3;
  /** Rotation about Y around the box centre, radians. */
  rotY?: number;
  surface?: Surface;
  name?: string;
}

const _local = new THREE.Vector3();
const _ray = new THREE.Ray();
const _box = new THREE.Box3();
const _hit = new THREE.Vector3();

export class CollisionWorld {
  readonly boxes: BoxCollider[] = [];

  addBox(c: BoxCollider): BoxCollider {
    this.boxes.push(c);
    return c;
  }

  clear(): void {
    this.boxes.length = 0;
  }

  /** Transform a world XZ point into the box's local (unrotated) frame. */
  private toLocal(b: BoxCollider, x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    if (!b.rotY) return out.set(x, 0, z);
    const cx = (b.min.x + b.max.x) / 2;
    const cz = (b.min.z + b.max.z) / 2;
    const s = Math.sin(-b.rotY);
    const c = Math.cos(-b.rotY);
    const dx = x - cx;
    const dz = z - cz;
    return out.set(cx + dx * c - dz * s, 0, cz + dx * s + dz * c);
  }

  private toWorldDelta(b: BoxCollider, dx: number, dz: number): [number, number] {
    if (!b.rotY) return [dx, dz];
    const s = Math.sin(b.rotY);
    const c = Math.cos(b.rotY);
    return [dx * c - dz * s, dx * s + dz * c];
  }

  /**
   * Push a vertical cylinder (pos = feet) out of every box that overlaps its
   * Y span [feetY + stepHeight, headY]. Boxes below the step height are walked onto.
   */
  resolveCircle(pos: THREE.Vector3, radius: number, feetY: number, headY: number, stepHeight: number): void {
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      for (const b of this.boxes) {
        if (b.max.y <= feetY + stepHeight || b.min.y >= headY) continue;
        const p = this.toLocal(b, pos.x, pos.z, _local);
        const qx = Math.max(b.min.x, Math.min(p.x, b.max.x));
        const qz = Math.max(b.min.z, Math.min(p.z, b.max.z));
        let dx = p.x - qx;
        let dz = p.z - qz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= radius * radius) continue;
        let push: number;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          push = radius - d;
          dx /= d;
          dz /= d;
        } else {
          // Centre is inside the box: push out along the shortest axis.
          const left = p.x - b.min.x;
          const right = b.max.x - p.x;
          const back = p.z - b.min.z;
          const front = b.max.z - p.z;
          const m = Math.min(left, right, back, front);
          dx = m === left ? -1 : m === right ? 1 : 0;
          dz = m === back ? -1 : m === front ? 1 : 0;
          if (dx && dz) dz = 0;
          push = m + radius;
        }
        const [wx, wz] = this.toWorldDelta(b, dx * push, dz * push);
        pos.x += wx;
        pos.z += wz;
        moved = true;
      }
      if (!moved) break;
    }
  }

  /** Highest walkable top under (x,z) that is at most stepHeight above feetY. */
  groundAt(x: number, z: number, feetY: number, stepHeight: number, radius = 0): { y: number; surface: Surface } | null {
    let best: { y: number; surface: Surface } | null = null;
    for (const b of this.boxes) {
      const top = b.max.y;
      if (top > feetY + stepHeight) continue;
      if (best && top <= best.y) continue;
      const p = this.toLocal(b, x, z, _local);
      const r = radius * 0.5;
      if (p.x < b.min.x - r || p.x > b.max.x + r || p.z < b.min.z - r || p.z > b.max.z + r) continue;
      best = { y: top, surface: b.surface ?? 'concrete' };
    }
    return best;
  }

  /** Lowest ceiling above (x,z) starting at feetY (for "can I stand up?"). */
  ceilingAt(x: number, z: number, feetY: number, radius: number): number {
    let best = Infinity;
    for (const b of this.boxes) {
      if (b.min.y <= feetY + 0.05) continue;
      const p = this.toLocal(b, x, z, _local);
      if (p.x < b.min.x - radius || p.x > b.max.x + radius || p.z < b.min.z - radius || p.z > b.max.z + radius) continue;
      best = Math.min(best, b.min.y);
    }
    return best;
  }

  /** Ray against unrotated boxes (rotated ones use their AABB). Used for interaction and view cones. */
  raycast(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): { dist: number; box: BoxCollider } | null {
    _ray.set(origin, dir);
    let best: { dist: number; box: BoxCollider } | null = null;
    for (const b of this.boxes) {
      _box.min.copy(b.min);
      _box.max.copy(b.max);
      if (!_ray.intersectBox(_box, _hit)) continue;
      const d = _hit.distanceTo(origin);
      if (d <= maxDist && (!best || d < best.dist)) best = { dist: d, box: b };
    }
    return best;
  }
}
