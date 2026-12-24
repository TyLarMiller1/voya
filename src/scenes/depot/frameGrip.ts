import * as THREE from 'three';
import { reach } from '../shared/armReach';

/**
 * 2.6's jump: the eater takes hold of the picture's own frame. While the bars are in (Renderer.setBars)
 * and it is let out over them (setPopOut), one hand hooks up over the top bar's edge and the other plants down over the bottom one's, fingers laid on
 * the bars and the backs of its hands to her: it climbs out through the gap, its split face over both.
 * (One up, one down: two hands up read as a surrender.)
 * A two-bone reach on each arm (armReach.ts) to a point on the drawn frame at `depth` m from her eye,
 * then the hand turned flat to it, laid over the take each frame and taken off again before the mixer
 * (`release`, then `hold` after it). Allocation-free. Unreal: a Control Rig / Two Bone IK per arm, its effector deprojected from the
 * bar's edge on screen.
 */
const _eye = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _at = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _f = new THREE.Vector3();
const _i = new THREE.Vector3();
const _p = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _ml = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _pq = new THREE.Quaternion();
const _axis = new THREE.Vector3();

/** The fingers laid out over the bar, and each one's fan (degrees toward the index side). */
const FINGERS = ['index_01', 'middle_01', 'ring_01', 'pinky_01'] as const;
const FAN = [16, 5, -7, -20] as const;

interface Arm {
  upper: THREE.Object3D;
  lower: THREE.Object3D;
  hand: THREE.Object3D;
  /** The hand's own frame at rest: +X to its fingers, +Y to its index finger. */
  local: THREE.Quaternion;
  /** The bones it turns, and the take's pose of each. */
  bones: THREE.Object3D[];
  rest: THREE.Quaternion[];
  /** +1: the side of the picture at her right (its left hand). */
  side: number;
}

/** Orthonormal frame: x along `f`, y toward `i` off it. */
function frame(f: THREE.Vector3, i: THREE.Vector3, out: THREE.Matrix4): THREE.Matrix4 {
  f.normalize();
  i.addScaledVector(f, -i.dot(f)).normalize();
  _p.crossVectors(f, i);
  return out.makeBasis(f, i, _p);
}

export class FrameGrip {
  private readonly arms: Arm[] = [];
  /** The take's pose is known (hold() has run since the last start). */
  private known = false;

  constructor(root: THREE.Object3D) {
    root.updateMatrixWorld(true);
    for (const s of ['l', 'r'] as const) {
      const g = (n: string): THREE.Object3D | null => root.getObjectByName(`${n}_${s}`) ?? null;
      const upper = g('upperarm');
      const lower = g('lowerarm');
      const hand = g('hand');
      const middle = g('middle_01');
      const index = g('index_01');
      const pinky = g('pinky_01');
      if (!upper || !lower || !hand || !middle || !index || !pinky) continue;
      _f.copy(middle.position);
      _i.copy(index.position).sub(pinky.position);
      const local = new THREE.Quaternion().setFromRotationMatrix(frame(_f, _i, _ml)).invert();
      const bones = [upper, lower, hand];
      for (let k = 0; k < FINGERS.length; k++) {
        const b = g(FINGERS[k]);
        if (b) bones.push(b);
      }
      this.arms.push({ upper, lower, hand, local, bones, rest: bones.map((b) => b.quaternion.clone()), side: s === 'l' ? 1 : -1 });
    }
  }

  /** The take has been started over: nothing is laid over it yet. */
  start(): void {
    this.known = false;
  }

  /** Before the mixer: the take's own pose back on the bones (it leaves an unchanged channel alone). */
  release(): void {
    if (!this.known) return;
    for (let i = 0; i < this.arms.length; i++) {
      const a = this.arms[i];
      for (let k = 0; k < a.bones.length; k++) a.bones[k].quaternion.copy(a.rest[k]);
    }
  }

  /** After the mixer: remember the take, then lay the hold, `w` 0..1. `edge`: the top bar's edge, a share of the picture's half height. */
  hold(cam: THREE.PerspectiveCamera, edge: number, depth: number, w: number): void {
    for (let i = 0; i < this.arms.length; i++) {
      const a = this.arms[i];
      for (let k = 0; k < a.bones.length; k++) a.rest[k].copy(a.bones[k].quaternion);
    }
    this.known = true;
    if (w <= 0) return;
    cam.updateWorldMatrix(true, false);
    cam.matrixWorld.extractBasis(_right, _up, _fwd);
    _fwd.negate();
    _eye.setFromMatrixPosition(cam.matrixWorld);
    const half = (Math.tan((cam.fov * Math.PI) / 360) / cam.zoom) * depth;
    for (let i = 0; i < this.arms.length; i++) {
      const a = this.arms[i];
      // the hand on her right goes up over the top bar, the other down over the bottom one, wrists just inside
      const up = a.side > 0 ? 1 : -1;
      const y = up * (edge - 0.2);
      const x = up > 0 ? 0.98 : 1.16;
      _at.copy(_eye).addScaledVector(_fwd, depth).addScaledVector(_right, a.side * half * x).addScaledVector(_up, half * y);
      // elbows wide, and off the far side of the hand's reach: the forearm runs on into the hand
      _pole.copy(_at).addScaledVector(_right, a.side * 0.8).addScaledVector(_up, up * -0.9).addScaledVector(_fwd, 0.4);
      reach(a.upper, a.lower, a.hand, _at, _pole, w);
      // fingers over the bar, tilted out, its palm away from her (so the index side is inward above, outward below)
      _f.copy(_up).multiplyScalar(up).addScaledVector(_right, a.side * 0.55).addScaledVector(_fwd, -0.12);
      _i.copy(_right).multiplyScalar(-a.side * up);
      _q.setFromRotationMatrix(frame(_f, _i, _m)).multiply(a.local);
      if (a.hand.parent) _q.premultiply(a.hand.parent.getWorldQuaternion(_pq).invert());
      a.hand.quaternion.slerp(_q, w);
      a.hand.quaternion.normalize();
      // the fingers fanned over the bar (about the palm's own normal)
      _axis.set(0, 0, 1).applyQuaternion(_pq.copy(a.local).invert());
      for (let k = 3; k < a.bones.length; k++) {
        _q.setFromAxisAngle(_axis, (FAN[k - 3] * w * Math.PI) / 180);
        a.bones[k].quaternion.premultiply(_q);
      }
      a.hand.updateMatrixWorld(true);
    }
  }
}
