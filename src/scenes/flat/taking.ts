import * as THREE from 'three';

/**
 * Motion helpers of P.1's taking (the hold-still set piece, src/scenes/p1.ts): the takes are
 * in place (art/build_parents.py, art/build_soul_eater.py: A_Father_GripFrame / Seized,
 * A_Mother_Taken / Reach / Dragged, A_SoulEater_Seize / DragLow), so the scene moves the
 * roots and keeps the things' hands on the people they hold.
 *
 *  - RootPath: a root hauled along a polyline (scenes.json `paths`: metres, world frame) on
 *    game time, slow off the mark then at its pace, facing back the way it came (a body
 *    dragged backward faces where it was taken from).
 *  - holdOn(): shifts a holder's root over the floor so one of its bones sits on a bone of the
 *    held (an eater's hand on an ankle), after both skeletons are posed.
 *  - Tumble: a small prop let go: thrown down in an arc, one bounce, at rest on its side.
 *
 * Nothing here allocates per frame. Unreal: the roots are Sequencer transform tracks along
 * the same paths (DT_Paths); the hand-hold is an attach (or a two-bone IK on the eater's arm
 * to the held bone's socket); the tumble a short physics-free transform track.
 */

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

/** Yaw (rad, three's rotation.y) of a body facing along (dx, dz). */
export function yawTo(dx: number, dz: number): number {
  return Math.atan2(dx, dz);
}

/** `a` turned toward `b` by the short way, by fraction k. */
export function lerpYaw(a: number, b: number, k: number): number {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * k;
}

export class RootPath {
  private pts: THREE.Vector3[] = [];
  private cum: number[] = [];
  private total = 0;
  private s = 0;
  private v = 0;
  private obj: THREE.Object3D | null = null;
  private speed = 1;
  private accel = 1;
  private turn = 4;
  /** Metres gone along the path. */
  get gone(): number {
    return this.s;
  }
  get length(): number {
    return this.total;
  }
  get running(): boolean {
    return this.obj !== null;
  }

  /**
   * Haul `obj` from where it is along `points` ([x, y, z] rows; the first is replaced by its
   * own place, so there is never a jump) up to `speed` m/s, gathering way at `accel` m/s2.
   */
  start(obj: THREE.Object3D, points: readonly (readonly [number, number, number])[], speed: number, accel: number, turn = 4): void {
    this.pts.length = 0;
    this.cum.length = 0;
    this.pts.push(obj.position.clone());
    for (let i = 1; i < points.length; i++) this.pts.push(new THREE.Vector3(points[i][0], points[i][1], points[i][2]));
    this.total = 0;
    this.cum.push(0);
    for (let i = 1; i < this.pts.length; i++) {
      this.total += this.pts[i].distanceTo(this.pts[i - 1]);
      this.cum.push(this.total);
    }
    this.obj = obj;
    this.s = 0;
    this.v = 0;
    this.speed = speed;
    this.accel = accel;
    this.turn = turn;
  }

  stop(): void {
    this.obj = null;
  }

  /** True on the frame it reaches the end. */
  update(dt: number): boolean {
    const o = this.obj;
    if (!o) return false;
    this.v = Math.min(this.speed, this.v + this.accel * dt);
    this.s = Math.min(this.total, this.s + this.v * dt);
    let i = 1;
    while (i < this.pts.length - 1 && this.cum[i] < this.s) i++;
    const seg = this.cum[i] - this.cum[i - 1];
    const u = seg > 1e-6 ? (this.s - this.cum[i - 1]) / seg : 1;
    const p0 = this.pts[i - 1];
    const p1 = this.pts[i];
    o.position.lerpVectors(p0, p1, u);
    // dragged backward: it faces back along the way it has come
    const want = yawTo(p0.x - p1.x, p0.z - p1.z);
    o.rotation.y = lerpYaw(o.rotation.y, want, 1 - Math.exp(-this.turn * dt));
    if (this.s >= this.total) {
      this.obj = null;
      return true;
    }
    return false;
  }
}

/**
 * Shift `holder` over the floor (x, z) so its `hand` comes onto `held` (both world poses must be
 * current: call after the takes are sampled, with updateMatrixWorld done), by weight `w` 0..1.
 */
export function holdOn(holder: THREE.Object3D, hand: THREE.Object3D, held: THREE.Object3D, w: number, withY = false): void {
  if (w <= 0) return;
  hand.getWorldPosition(_a);
  held.getWorldPosition(_b);
  holder.position.x += (_b.x - _a.x) * w;
  holder.position.z += (_b.z - _a.z) * w;
  // (withY: off the floor too, for a holder whose body is out of sight: the fingers round the front door)
  if (withY) holder.position.y += (_b.y - _a.y) * w;
}

export class Tumble {
  private obj: THREE.Object3D | null = null;
  private t = 0;
  private dur = 0.3;
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly q0 = new THREE.Quaternion();
  private readonly q1 = new THREE.Quaternion();
  private bounce = 0.05;
  get running(): boolean {
    return this.obj !== null;
  }

  /** Let `obj` (a child of the scene) go: down to `to` over `dur` s, landing turned to (rx, ry, rz), one small bounce. */
  start(obj: THREE.Object3D, to: THREE.Vector3, rx: number, ry: number, rz: number, dur: number, bounce = 0.05): void {
    this.obj = obj;
    this.t = 0;
    this.dur = dur;
    this.bounce = bounce;
    this.from.copy(obj.position);
    this.to.copy(to);
    this.q0.copy(obj.quaternion);
    this.q1.setFromEuler(_e.set(rx, ry, rz, 'YXZ'));
  }

  /** At rest at once (a skip). */
  finish(): void {
    const o = this.obj;
    if (!o) return;
    o.position.copy(this.to);
    o.quaternion.copy(this.q1);
    this.obj = null;
  }

  /** True on the frame it first hits the boards. */
  update(dt: number): boolean {
    const o = this.obj;
    if (!o) return false;
    const before = this.t;
    this.t += dt;
    const u = Math.min(1, this.t / this.dur);
    if (u < 1) {
      // the fall: sideways at an even pace, down with gravity's square
      o.position.lerpVectors(this.from, this.to, u);
      o.position.y = this.from.y + (this.to.y - this.from.y) * u * u;
      o.quaternion.copy(this.q0).slerp(this.q1, u * 0.7);
    } else {
      // one bounce and the roll onto its side
      const v = Math.min(1, (this.t - this.dur) / 0.28);
      o.position.copy(this.to);
      o.position.y = this.to.y + this.bounce * Math.sin(Math.PI * v) * (1 - v);
      o.quaternion.copy(_q.copy(this.q0).slerp(this.q1, 0.7)).slerp(this.q1, v);
      if (v >= 1) this.obj = null;
    }
    return before < this.dur && this.t >= this.dur;
  }
}
