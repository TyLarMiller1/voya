import * as THREE from 'three';

/**
 * A held glance: a cast member's head (and a little of the neck) turns toward a point for a
 * beat and back, layered over whatever take the body plays. P.1 uses it so the room answers
 * the child's free time: she turns the CRT up and her mother's eyes go to her; she pushes the
 * barricade and her father looks round from his belts (FEEL r10 #8: the opening's ~40 s of
 * listening acknowledges what the player does, with no new words).
 *
 * The turn is a yaw about world up (plus a small pitch toward the point), clamped to `maxYaw`,
 * eased in over `in` s, held, eased out over `out` s; applied after the mixer each frame
 * (call apply() from updateAnimations, after the takes), so the take keeps the rest of the
 * body. Allocation-free per frame. Unreal: a Look At / Transform (Modify) Bone node on head
 * and neck_01 in the character's Anim Blueprint, its alpha curve driven the same way.
 */
export interface GlanceTiming {
  /** Seconds to turn in, to hold, to turn back. */
  in: number;
  hold: number;
  out: number;
  /** The most the head turns off the body's facing (radians). */
  maxYaw: number;
}

const _q = new THREE.Quaternion();
const _pq = new THREE.Quaternion();
const _r = new THREE.Quaternion();
const _hp = new THREE.Vector3();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
/** Of the turn, the neck takes this share and the head the rest. */
const NECK_SHARE = 0.35;

export class Glance {
  private t = -1;
  private readonly target = new THREE.Vector3();
  private readonly head: THREE.Object3D | null;
  private readonly neck: THREE.Object3D | null;

  constructor(readonly body: THREE.Object3D, private readonly timing: GlanceTiming) {
    this.head = body.getObjectByName('head') ?? null;
    this.neck = body.getObjectByName('neck_01') ?? null;
  }

  /** Whether a glance is running. */
  get active(): boolean {
    return this.t >= 0;
  }

  /** Look toward world point (x, y, z) for one beat (a glance already running starts over from where it is). */
  start(x: number, y: number, z: number): void {
    if (!this.head) return;
    this.target.set(x, y, z);
    // already turned: keep the turn (no snap back to the start of the ease)
    this.t = this.t >= 0 ? Math.min(this.t, this.timing.in) : 0;
  }

  stop(): void {
    this.t = -1;
  }

  /** Advance and lay the turn over the posed head; call after the takes have posed the body. */
  apply(dt: number): void {
    if (this.t < 0 || !this.head) return;
    const tm = this.timing;
    this.t += dt;
    const end = tm.in + tm.hold + tm.out;
    if (this.t >= end || !this.body.visible) {
      this.t = -1;
      return;
    }
    let w = this.t < tm.in ? this.t / tm.in : this.t < tm.in + tm.hold ? 1 : 1 - (this.t - tm.in - tm.hold) / tm.out;
    w = w * w * (3 - 2 * w);
    // the turn wanted: from the body's facing (+z at its yaw) to the point, clamped
    const b = this.body;
    this.head.getWorldPosition(_hp);
    const dx = this.target.x - _hp.x;
    const dz = this.target.z - _hp.z;
    let yaw = Math.atan2(dx, dz) - b.rotation.y;
    yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    yaw = Math.max(-tm.maxYaw, Math.min(tm.maxYaw, yaw));
    const pitch = Math.max(-0.35, Math.min(0.25, Math.atan2(_hp.y - this.target.y, Math.hypot(dx, dz)))) * 0.5;
    if (this.neck) this.turn(this.neck, yaw * w * NECK_SHARE, pitch * w * NECK_SHARE);
    this.turn(this.head, yaw * w * (this.neck ? 1 - NECK_SHARE : 1), pitch * w * (this.neck ? 1 - NECK_SHARE : 1));
  }

  /** Turn bone `o` by `yaw` about world up and `pitch` about the body's right (premultiplied in world space). */
  private turn(o: THREE.Object3D, yaw: number, pitch: number): void {
    const parent = o.parent;
    if (!parent) return;
    parent.updateWorldMatrix(true, false);
    parent.getWorldQuaternion(_pq);
    // the rotation in world space: yaw about up, then pitch about the body's own right axis
    _e.set(pitch, this.body.rotation.y + yaw, 0, 'YXZ');
    _r.setFromEuler(_e);
    _e.set(0, this.body.rotation.y, 0, 'YXZ');
    _q.setFromEuler(_e).invert();
    _r.multiply(_q);
    // local' = parent^-1 * R * parent * local
    _q.copy(_pq).invert().multiply(_r).multiply(_pq);
    o.quaternion.premultiply(_q);
    o.updateMatrixWorld(true);
  }
}
