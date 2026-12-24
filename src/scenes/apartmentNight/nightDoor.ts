import * as THREE from 'three';
import type { ApartmentSet } from '../../sets/apartment';
import type { BoxCollider, CollisionWorld } from '../../core/Collision';
import { leafBox } from './doorVisit';
import type { DoorState, LockId } from './watchLogic';

/**
 * The front door through 1.7's watch (watchLogic.ts DoorLocks says what it does, this shows it):
 * the two thumb turns, the chain, and the leaf on its hinge with its collider.
 *
 *  - A lock undone turns over by itself (`turn` s) and stays turned; done up, it turns back. The
 *    chain off drops and swings on its anchor.
 *  - `ajar`: the leaf swings in `ajarDeg`, held by the chain drawn tight from its anchor to the
 *    leaf's track; `wide`: `wideDeg` (the gap stays narrower than she is: the leaf itself closes
 *    the way, no invisible wall). The leaf never swings into her: it stops against her and goes on
 *    when she has stepped away.
 *  - A push that is held (`held()`): the leaf goes most of the way to, stops on something, and
 *    comes back.
 *
 * Unreal: BP_FrontDoor's timelines (lock components, a hinge), the chain a two-point cable mesh.
 */
export interface DoorRigTuning { ajarDeg: number; wideDeg: number; openRate: number; shutRate: number }

/** The chain's knob in the leaf's track, from the hinge along the leaf and out of its face (m), and the links' rest length. */
const TRACK_R = 0.76;
const CHAIN_LEN = 0.19;
/** Her body's half width, with a hand's breadth (m): the leaf stops this far from her. */
const CLEAR = 0.36;
/** A held push: to this share of the opening, back after this long (s). */
const HELD_TO = 0.22;
const HELD_FOR = 0.42;
const _box = new Float64Array(2);

export class NightDoor {
  /** The leaf's swing now (radians into the room, 0 shut). */
  swing = 0;
  private target = 0;
  private heldT = -1;
  private readonly lockK: Record<LockId, number> = { bolt: 0, latch: 0, chain: 0 };
  private readonly off: Record<LockId, boolean> = { bolt: false, latch: false, chain: false };
  private chainT = -1;
  private leaf: BoxCollider | null = null;
  private readonly rest = { cx: 0, cz: 0, hx: 0, hz: 0, rot: 0 };
  private readonly chainYaw: number;
  private readonly hingeX: number;
  private readonly hingeZ: number;

  constructor(private readonly set: ApartmentSet, world: CollisionWorld, hinge: readonly number[], private readonly n: DoorRigTuning) {
    this.hingeX = hinge[0];
    this.hingeZ = hinge[2];
    this.chainYaw = set.chain.rotation.y;
    // the leaf's collider (addModel's box, named by its asset)
    for (let i = 0; i < world.boxes.length; i++) if (world.boxes[i].name === 'model.apt.front_door') this.leaf = world.boxes[i];
    const b = this.leaf;
    if (b) {
      const r = this.rest;
      r.cx = (b.min.x + b.max.x) / 2;
      r.cz = (b.min.z + b.max.z) / 2;
      r.hx = (b.max.x - b.min.x) / 2;
      r.hz = (b.max.z - b.min.z) / 2;
      r.rot = b.rotY ?? 0;
    }
  }

  /** Shut and fast at once (scene entry, under a time cut's black). */
  reset(): void {
    this.swing = this.target = 0;
    this.heldT = this.chainT = -1;
    for (const k of ['bolt', 'latch', 'chain'] as const) {
      this.off[k] = false;
      this.lockK[k] = 0;
    }
    this.pose();
  }

  isOn(id: LockId): boolean {
    return !this.off[id];
  }

  lock(id: LockId, on: boolean): void {
    if (this.off[id] === !on) return;
    this.off[id] = !on;
    if (id === 'chain') this.chainT = on ? -1 : 0;
  }

  state(s: DoorState): void {
    this.heldT = -1;
    this.target = s === 'shut' ? 0 : THREE.MathUtils.degToRad(s === 'ajar' ? this.n.ajarDeg : this.n.wideDeg);
  }

  /** A push that something on the other side holds: most of the way to, and back. */
  held(): void {
    this.heldT = 0;
  }

  /** Shoved from the other side while it is unlocked: a jump in its frame, `a` radians, and back. */
  jolt(a: number): void {
    if (this.target === 0 && this.swing < a) this.swing = a;
  }

  /** Is the leaf standing open at all? */
  get open(): boolean {
    return this.swing > 0.01;
  }

  /** `x`, `z`: her feet. Allocation-free. */
  update(dt: number, x: number, z: number): void {
    for (let i = 0; i < 2; i++) {
      const k = i === 0 ? 'bolt' : 'latch';
      const to = this.off[k] ? 1 : 0;
      const step = dt / 0.32;
      this.lockK[k] = this.lockK[k] < to ? Math.min(to, this.lockK[k] + step) : Math.max(to, this.lockK[k] - step);
    }
    if (this.chainT >= 0) this.chainT += dt;
    let to = this.target;
    let rate = to < this.swing ? this.n.shutRate : this.n.openRate;
    if (this.heldT >= 0) {
      this.heldT += dt;
      if (this.heldT < HELD_FOR) {
        to = this.target * HELD_TO;
        rate = this.n.shutRate;
      } else {
        rate = this.n.shutRate * 0.6;
        if (this.swing >= this.target - 0.005) this.heldT = -1;
      }
    }
    if (to !== this.swing) {
      const was = this.swing;
      // slow out of the frame, a pushed door fast and hard onto its stop
      const next = to > was ? Math.min(to, was + Math.max(0.04, (to - was) * rate) * dt) : Math.max(to, was - Math.max(0.6, rate) * dt);
      if (next < was || this.clearOf(next, x, z)) this.swing = next;
    }
    this.pose();
  }

  /** Does the leaf at `a` stay clear of her (her body's circle against the leaf's line)? */
  private clearOf(a: number, x: number, z: number): boolean {
    const ex = -Math.cos(a);
    const ez = -Math.sin(a);
    const px = x - this.hingeX;
    const pz = z - this.hingeZ;
    const u = THREE.MathUtils.clamp(px * ex + pz * ez, 0, 0.88);
    const dx = px - ex * u;
    const dz = pz - ez * u;
    return dx * dx + dz * dz > CLEAR * CLEAR;
  }

  private pose(): void {
    const s = this.set;
    const e = (k: number): number => k * k * (3 - 2 * k);
    s.thumbUpper.rotation.z = 1.5 * e(this.lockK.bolt);
    s.thumbLower.rotation.z = -1.5 * e(this.lockK.latch);
    s.door.rotation.y = s.doorYaw - this.swing;
    const c = s.chain;
    if (this.chainT >= 0) {
      const a = this.chainT;
      c.rotation.set(0, this.chainYaw, -1.35 * Math.min(1, a / 0.25) + Math.sin(a * 6.5) * 0.25 * Math.exp(-a * 2.2));
      c.scale.x = -1;
    } else if (this.swing > 0) {
      // drawn tight from the frame's anchor to the knob in the leaf's track
      const kx = this.hingeX - Math.cos(this.swing) * TRACK_R - c.position.x;
      const kz = this.hingeZ - 0.05 - Math.sin(this.swing) * TRACK_R - c.position.z;
      c.rotation.set(0, this.chainYaw + Math.atan2(-kz, kx), 0);
      c.scale.x = -Math.max(1, Math.hypot(kx, kz) / CHAIN_LEN);
    } else {
      c.rotation.set(0, this.chainYaw, 0);
      c.scale.x = -1;
    }
    const b = this.leaf;
    if (!b) return;
    const r = this.rest;
    leafBox(r.cx, r.cz, this.hingeX, this.hingeZ, -this.swing, _box);
    b.min.x = _box[0] - r.hx;
    b.max.x = _box[0] + r.hx;
    b.min.z = _box[1] - r.hz;
    b.max.z = _box[1] + r.hz;
    b.rotY = r.rot - this.swing;
  }
}
