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
  /**
   * A soft prop (a holdall, a mattress): never stepped onto, however low (Leah
   * walks round it: a bag is not a stair), and a brush against it is cloth, not
   * a footfall (PlayerController emits player:brush). Its top is not ground.
   */
  soft?: boolean;
}

const _local = new THREE.Vector3();
const _ray = new THREE.Ray();
const _box = new THREE.Box3();
const _hit = new THREE.Vector3();
const _wd = { x: 0, z: 0 };
/** A soft box blocks anything whose feet are less than this (m) above its top. */
const SOFT_CLEAR = 0.02;

/** Result of groundAt. */
export interface GroundHit {
  y: number;
  surface: Surface;
}
/** Result of raycast. */
export interface RayHit {
  dist: number;
  box: BoxCollider;
}

export class CollisionWorld {
  readonly boxes: BoxCollider[] = [];

  /**
   * Add a collider; returns the one stored (keep that reference to move or remove it). Every
   * stored box has the same shape (all fields, one order, rotY a number): the per-frame loops
   * over `boxes` stay monomorphic, so reading `b.rotY` or `b.min.y` never boxes a double (ENG
   * r4 #7: the varied literal shapes made those loads megamorphic, ~0.3 KB of garbage a frame).
   */
  addBox(c: BoxCollider): BoxCollider {
    const b: BoxCollider = { min: c.min, max: c.max, rotY: c.rotY ?? 0, surface: c.surface, name: c.name ?? '', soft: !!c.soft };
    this.boxes.push(b);
    return b;
  }

  clear(): void {
    this.boxes.length = 0;
  }

  /**
   * Transform a world XZ point into the box's local (unrotated) frame.
   * Same convention as THREE's `mesh.rotation.y` (world = Ry(rotY) * local),
   * so a collider always matches the visible, rotated mesh.
   */
  private toLocal(b: BoxCollider, x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    if (!b.rotY) return out.set(x, 0, z);
    const cx = (b.min.x + b.max.x) / 2;
    const cz = (b.min.z + b.max.z) / 2;
    const s = Math.sin(b.rotY);
    const c = Math.cos(b.rotY);
    const dx = x - cx;
    const dz = z - cz;
    return out.set(cx + dx * c - dz * s, 0, cz + dx * s + dz * c);
  }

  /** Rotate a local-frame XZ direction back into world space (into _wd). */
  private toWorldDelta(b: BoxCollider, dx: number, dz: number): { x: number; z: number } {
    if (!b.rotY) {
      _wd.x = dx;
      _wd.z = dz;
      return _wd;
    }
    const s = Math.sin(b.rotY);
    const c = Math.cos(b.rotY);
    _wd.x = dx * c + dz * s;
    _wd.z = -dx * s + dz * c;
    return _wd;
  }

  /**
   * Push a vertical cylinder (pos = feet) out of every box that overlaps its
   * Y span [feetY + stepHeight, headY]. Boxes below the step height are walked onto,
   * except soft ones (BoxCollider.soft), which block from just above the feet.
   * `lastSoft` is set to a soft box that pushed (null when none did).
   *
   * Callers must keep each move shorter than ~radius (PlayerController
   * sub-steps), so a thin wall can never be skipped. Several passes settle
   * concave corners, where pushing out of one wall pushes into the other.
   * If `normal` is given it receives the sum of push directions (unnormalised,
   * zero when nothing was hit), used to cancel velocity into the wall so the
   * player slides instead of grinding.
   * Returns true when anything pushed.
   */
  resolveCircle(pos: THREE.Vector3, radius: number, feetY: number, headY: number, stepHeight: number, normal?: THREE.Vector3): boolean {
    let any = false;
    normal?.set(0, 0, 0);
    this.lastSoft = null;
    for (let iter = 0; iter < 4; iter++) {
      let moved = false;
      for (let bi = 0; bi < this.boxes.length; bi++) {
        const b = this.boxes[bi];
        if (b.max.y <= feetY + (b.soft ? SOFT_CLEAR : stepHeight) || b.min.y >= headY) continue;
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
        const w = this.toWorldDelta(b, dx, dz);
        pos.x += w.x * push;
        pos.z += w.z * push;
        if (normal) {
          normal.x += w.x;
          normal.z += w.z;
        }
        moved = true;
        any = true;
        if (b.soft) this.lastSoft = b;
      }
      if (!moved) break;
    }
    return any;
  }

  /** The soft box (BoxCollider.soft) that pushed in the last resolveCircle, or null. */
  lastSoft: BoxCollider | null = null;

  private readonly groundOut: GroundHit = { y: 0, surface: 'concrete' };
  private readonly rayOut: RayHit = { dist: 0, box: null as unknown as BoxCollider };

  /**
   * Highest walkable top under (x,z) that is at most stepHeight above feetY.
   * Allocation-free: the returned object is reused by the next call, so read
   * it (or copy it) before calling again.
   */
  groundAt(x: number, z: number, feetY: number, stepHeight: number, radius = 0): Readonly<GroundHit> | null {
    let found = false;
    let bestY = -Infinity;
    let surface: Surface = 'concrete';
    const r = radius * 0.5;
    for (let bi = 0; bi < this.boxes.length; bi++) {
      const b = this.boxes[bi];
      const top = b.max.y;
      if (top > feetY + stepHeight || b.soft) continue;
      if (found && top <= bestY) continue;
      const p = this.toLocal(b, x, z, _local);
      if (p.x < b.min.x - r || p.x > b.max.x + r || p.z < b.min.z - r || p.z > b.max.z + r) continue;
      found = true;
      bestY = top;
      surface = b.surface ?? 'concrete';
    }
    if (!found) return null;
    this.groundOut.y = bestY;
    this.groundOut.surface = surface;
    return this.groundOut;
  }

  /** Lowest ceiling above (x,z) starting at feetY (for "can I stand up?"). */
  ceilingAt(x: number, z: number, feetY: number, radius: number): number {
    let best = Infinity;
    for (let bi = 0; bi < this.boxes.length; bi++) {
      const b = this.boxes[bi];
      if (b.min.y <= feetY + 0.05) continue;
      const p = this.toLocal(b, x, z, _local);
      if (p.x < b.min.x - radius || p.x > b.max.x + radius || p.z < b.min.z - radius || p.z > b.max.z + radius) continue;
      best = Math.min(best, b.min.y);
    }
    return best;
  }

  /**
   * Ray against the boxes (rotated boxes are tested in their own frame). Used for
   * interaction and view cones. Allocation-free: the returned object is reused.
   */
  raycast(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): Readonly<RayHit> | null {
    let bestDist = Infinity;
    let bestBox: BoxCollider | null = null;
    for (let bi = 0; bi < this.boxes.length; bi++) {
      const b = this.boxes[bi];
      _box.min.copy(b.min);
      _box.max.copy(b.max);
      if (b.rotY) {
        // move the ray (not the box) into the box's local frame
        const cx = (b.min.x + b.max.x) / 2;
        const cz = (b.min.z + b.max.z) / 2;
        const s = Math.sin(b.rotY);
        const c = Math.cos(b.rotY);
        const ox = origin.x - cx;
        const oz = origin.z - cz;
        _ray.origin.set(cx + ox * c - oz * s, origin.y, cz + ox * s + oz * c);
        _ray.direction.set(dir.x * c - dir.z * s, dir.y, dir.x * s + dir.z * c);
      } else _ray.set(origin, dir);
      if (!_ray.intersectBox(_box, _hit)) continue;
      const d = _hit.distanceTo(_ray.origin);
      if (d <= maxDist && d < bestDist) {
        bestDist = d;
        bestBox = b;
      }
    }
    if (!bestBox) return null;
    this.rayOut.dist = bestDist;
    this.rayOut.box = bestBox;
    return this.rayOut;
  }
}
