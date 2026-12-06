import * as THREE from 'three';
import { rotateBoneWorld, type Person } from './family';

/**
 * 1.4's kids caught mid-action (ART r7 #12: the opening wide read stiff, two children stood
 * apart in a still room): Milo knelt on the rug among his toys, June running across the room
 * to the door when Leah comes in. Procedural layers on top of their authored takes (the kids'
 * kits have idles and talking beats, no kneel or run), allocation-free, run from the scene's
 * updateAnimations: `before()` ahead of the mixer, `after(dt)` after the family's look and
 * body turns.
 *
 * Blueprint spec (Unreal: two additive layers in the kids' Anim Blueprint, or authored
 * A_Milo_Kneel / A_June_Run takes replacing them one for one):
 *  - Kneel (weight `kneel`, eased at KNEEL_RATE/s): both shins swing back flat on the floor about
 *    the body's side axis (calf +90 deg), the feet point back, the pelvis drops by the knee's
 *    height so the knees rest on the rug, the spine leans in and the arms reach down to the toys.
 *  - Run (weight eased at RUN_BLEND/s): a 2.4 Hz cycle (RUN_HZ): thighs swing +-RUN.thigh, the
 *    knee folds on the back swing, arms counter-swing bent at the elbow, the spine leans into the
 *    run, the pelvis bobs twice a cycle; the root moves along a straight path at the given speed
 *    (eased in and out over its first and last RUN.ease m), the body facing along it.
 *  Rotations are about WORLD axes (the person's side axis from their body yaw), so they read the
 *  same whatever the bones' local frames; the bones touched are put back to their rest pose
 *  before the mixer each frame (a take that keys them overwrites it; one that does not would
 *  let the layers pile up).
 */

const KNEEL_RATE = 1.6;
const RUN_HZ = 2.4;
const RUN_BLEND = 5;
const RUN = { thigh: 0.62, knee: 0.85, kneeRest: 0.25, arm: 0.5, elbow: 0.95, lean: 0.2, bob: 0.028, ease: 0.35 };
const LEG_BONES = ['pelvis', 'spine_01', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'foot_l', 'foot_r', 'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r'] as const;
type Bone = (typeof LEG_BONES)[number];

interface Layer {
  p: Person;
  bones: Record<Bone, THREE.Object3D | null>;
  rest: { bone: THREE.Object3D; q: THREE.Quaternion; pos: THREE.Vector3 }[];
  kneel: number;
  kneelTarget: number;
  run: number;
  running: boolean;
  phase: number;
  /** The run's path (world x, z), its length, how far along. */
  ax: number;
  az: number;
  bx: number;
  bz: number;
  len: number;
  along: number;
  speed: number;
}

const _v = new THREE.Vector3();
const _rot = new THREE.Vector3();
/** This turn's rotation vector (the side axis times the angle) and this lift (y, metres). */
const _turn = new THREE.Vector3();
const _lift = new THREE.Vector3();

/**
 * Rotate a bone by `k` times the rotation vector `_rot` (the body's side axis, set per person),
 * on top of what the mixer set: family.ts rotateBoneWorld (quaternion chain, no matrix update).
 * The angle reaches it inside a vector, so no double crosses a call (no HeapNumber per turn).
 */
function turnSide(bone: THREE.Object3D | null): void {
  if (bone) rotateBoneWorld(bone, _turn);
}

/**
 * Move a bone by `_lift.y` metres in world Y (its parent's frame converted). getWorldPosition
 * updates the bone's ancestor chain (only that chain) from the values written this frame.
 */
function liftWorld(bone: THREE.Object3D | null): void {
  if (!bone || !bone.parent || _lift.y === 0) return;
  bone.getWorldPosition(_v);
  _v.y += _lift.y;
  bone.parent.worldToLocal(_v);
  bone.position.copy(_v);
}

export class KidStaging {
  private readonly layers: Layer[] = [];

  /** Add a person to stage (their bones found by name; missing bones are skipped). */
  add(p: Person): void {
    const bones = {} as Record<Bone, THREE.Object3D | null>;
    const rest: Layer['rest'] = [];
    for (const n of LEG_BONES) {
      const b = p.obj.getObjectByName(n) ?? null;
      bones[n] = b;
      if (b) rest.push({ bone: b, q: b.quaternion.clone(), pos: b.position.clone() });
    }
    this.layers.push({ p, bones, rest, kneel: 0, kneelTarget: 0, run: 0, running: false, phase: 0, ax: 0, az: 0, bx: 0, bz: 0, len: 0, along: 0, speed: 1 });
  }

  private layer(p: Person): Layer | null {
    for (let i = 0; i < this.layers.length; i++) if (this.layers[i].p === p) return this.layers[i];
    return null;
  }

  /** Kneel down (`on`) or get up; `now` skips the ease. */
  kneel(p: Person, on: boolean, now = false): void {
    const l = this.layer(p);
    if (!l) return;
    l.kneelTarget = on ? 1 : 0;
    if (now) l.kneel = l.kneelTarget;
  }

  kneeling(p: Person): boolean {
    const l = this.layer(p);
    return !!l && l.kneelTarget > 0;
  }

  /** Run from where they stand to (x, z) at `speed` m/s. */
  run(p: Person, x: number, z: number, speed: number): void {
    const l = this.layer(p);
    if (!l) return;
    l.ax = p.obj.position.x;
    l.az = p.obj.position.z;
    l.bx = x;
    l.bz = z;
    const dx = x - l.ax;
    const dz = z - l.az;
    l.len = Math.sqrt(dx * dx + dz * dz);
    l.along = 0;
    l.speed = speed;
    l.running = l.len > 0.01;
    p.baseYaw = p.yaw = Math.atan2(dx, dz);
  }

  /** Is anyone still on their way? */
  isRunning(p: Person): boolean {
    const l = this.layer(p);
    return !!l && (l.running || l.run > 0.01);
  }

  /** Every run arrives at once (a skipped cutscene); the run layer off. */
  finish(): void {
    for (let i = 0; i < this.layers.length; i++) {
      const l = this.layers[i];
      if (l.running) {
        l.along = l.len;
        l.p.obj.position.x = l.bx;
        l.p.obj.position.z = l.bz;
      }
      l.running = false;
      l.run = 0;
    }
  }

  /** The touched bones back to rest before the mixer. */
  before(): void {
    for (let i = 0; i < this.layers.length; i++) {
      const r = this.layers[i].rest;
      for (let j = 0; j < r.length; j++) {
        r[j].bone.quaternion.copy(r[j].q);
        r[j].bone.position.copy(r[j].pos);
      }
    }
  }

  /** The layers on top of the takes and the family's turns. */
  after(dt: number): void {
    for (let i = 0; i < this.layers.length; i++) {
      const l = this.layers[i];
      const p = l.p;
      // ---- ease the weights, move the runner
      const kd = l.kneelTarget - l.kneel;
      const ks = KNEEL_RATE * dt;
      l.kneel += kd > ks ? ks : kd < -ks ? -ks : kd;
      if (l.running) {
        const left = l.len - l.along;
        const e = RUN.ease;
        let f = l.along < e ? 0.35 + 0.65 * (l.along / e) : 1;
        if (left < e) f = Math.min(f, 0.3 + 0.7 * (left / e));
        l.along += l.speed * f * dt;
        if (l.along >= l.len) {
          l.along = l.len;
          l.running = false;
        }
        const u = l.along / l.len;
        p.obj.position.x = l.ax + (l.bx - l.ax) * u;
        p.obj.position.z = l.az + (l.bz - l.az) * u;
        p.yaw = p.baseYaw = Math.atan2(l.bx - l.ax, l.bz - l.az);
        p.yawVel = 0;
        p.obj.rotation.y = p.yaw;
        l.phase += RUN_HZ * 6.283185307179586 * dt * (0.5 + 0.5 * f);
      }
      const rt = l.running ? 1 : 0;
      const rd = rt - l.run;
      const rs = RUN_BLEND * dt;
      l.run += rd > rs ? rs : rd < -rs ? -rs : rd;
      const k = l.kneel;
      const w = l.run;
      if (k < 0.001 && w < 0.001) continue;
      const b = l.bones;
      // the body's side axis (its local +X in the world): + rotates a hanging limb backward
      const yaw = p.obj.rotation.y;
      _rot.set(Math.cos(yaw), 0, -Math.sin(yaw));
      if (k > 0.001) {
        // the knee's height above the feet's floor, before anything bends: the pelvis drops by it
        let drop = 0;
        if (b.calf_l) {
          b.calf_l.getWorldPosition(_v);
          drop = (_v.y - p.obj.position.y - 0.05) * k;
        }
        _lift.y = -drop;
        liftWorld(b.pelvis);
        _turn.copy(_rot).multiplyScalar(0.14 * k);
        turnSide(b.spine_01);
        _turn.copy(_rot).multiplyScalar(1.57 * k);
        turnSide(b.calf_l);
        turnSide(b.calf_r);
        _turn.copy(_rot).multiplyScalar(0.8 * k);
        turnSide(b.foot_l);
        turnSide(b.foot_r);
        _turn.copy(_rot).multiplyScalar(-0.45 * k);
        turnSide(b.upperarm_l);
        _turn.copy(_rot).multiplyScalar(-0.6 * k);
        turnSide(b.upperarm_r);
        _turn.copy(_rot).multiplyScalar(-0.5 * k);
        turnSide(b.lowerarm_l);
        _turn.copy(_rot).multiplyScalar(-0.7 * k);
        turnSide(b.lowerarm_r);
      }
      if (w > 0.001) {
        const s = Math.sin(l.phase);
        const c = Math.cos(l.phase);
        _lift.y = RUN.bob * w * (Math.abs(c) - 0.5);
        liftWorld(b.pelvis);
        _turn.copy(_rot).multiplyScalar(RUN.lean * w);
        turnSide(b.spine_01);
        _turn.copy(_rot).multiplyScalar(-RUN.thigh * s * w);
        turnSide(b.thigh_l);
        _turn.copy(_rot).multiplyScalar(RUN.thigh * s * w);
        turnSide(b.thigh_r);
        const kl = Math.sin(l.phase - 0.6);
        _turn.copy(_rot).multiplyScalar((RUN.kneeRest + RUN.knee * (kl < 0 ? -kl : 0)) * w);
        turnSide(b.calf_l);
        _turn.copy(_rot).multiplyScalar((RUN.kneeRest + RUN.knee * (kl > 0 ? kl : 0)) * w);
        turnSide(b.calf_r);
        _turn.copy(_rot).multiplyScalar(RUN.arm * s * w);
        turnSide(b.upperarm_l);
        _turn.copy(_rot).multiplyScalar(-RUN.arm * s * w);
        turnSide(b.upperarm_r);
        _turn.copy(_rot).multiplyScalar(-RUN.elbow * w);
        turnSide(b.lowerarm_l);
        turnSide(b.lowerarm_r);
      }
    }
  }
}
