import * as THREE from 'three';

/**
 * A two-bone reach laid over a take (P.1: the mother's hand riding the closet leaf's edge as she
 * shuts it, so the leaf never passes through her arm or her). After the mixer has sampled the
 * pose (a scene's updateAnimations), `reach(upper, lower, end, target, pole, w)` turns the upper
 * arm and the forearm so the end bone (the wrist) lands on `target` (world), the elbow bent
 * toward `pole` (world), blended `w` (0 the take, 1 the reach). The hand keeps its pose relative
 * to the forearm. Allocation-free (module scratch).
 *
 * Unreal: an AnimBP Two Bone IK node on the arm (effector the target in world space, joint target
 * the pole), its alpha the blend.
 */

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _t = new THREE.Vector3();
const _e = new THREE.Vector3();
const _n = new THREE.Vector3();
const _d1 = new THREE.Vector3();
const _d2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qw = new THREE.Quaternion();
const _qp = new THREE.Quaternion();
const _id = new THREE.Quaternion();

/** Rotate `bone` (about its own head) in world space by the rotation taking dir `from` to dir `to`, blended `w`. */
function turnBone(bone: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, w: number): void {
  _q.setFromUnitVectors(from, to);
  if (w < 1) _q.slerp(_id.identity(), 1 - w);
  // world' = q * world; local' = parentWorld^-1 * q * parentWorld * local
  bone.getWorldQuaternion(_qw);
  _qw.premultiply(_q);
  if (bone.parent) {
    bone.parent.getWorldQuaternion(_qp);
    _qw.premultiply(_qp.invert());
  }
  bone.quaternion.copy(_qw);
  bone.updateMatrixWorld(true);
}

/**
 * Lay the reach: `upper` (e.g. upperarm_l), `lower` (lowerarm_l), `end` (hand_l: its head is the
 * wrist) onto `target`, the elbow toward `pole`. Out of reach, the arm points straight at it.
 */
export function reach(upper: THREE.Object3D, lower: THREE.Object3D, end: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3, w: number): void {
  if (w <= 0) return;
  upper.updateMatrixWorld(true);
  upper.getWorldPosition(_a);
  lower.getWorldPosition(_b);
  end.getWorldPosition(_c);
  const l1 = _a.distanceTo(_b);
  const l2 = _b.distanceTo(_c);
  _t.copy(target).sub(_a);
  let d = _t.length();
  if (d < 1e-4 || l1 < 1e-4 || l2 < 1e-4) return;
  const max = (l1 + l2) * 0.999;
  const min = Math.abs(l1 - l2) * 1.001 + 1e-4;
  d = Math.min(max, Math.max(min, d));
  _t.normalize();
  // the elbow: along the shoulder-target line by x, off it toward the pole by h
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  _n.copy(pole).sub(_a);
  _n.addScaledVector(_t, -_n.dot(_t));
  if (_n.lengthSq() < 1e-8) {
    // the pole on the line: keep the take's own bend plane
    _n.copy(_b).sub(_a);
    _n.addScaledVector(_t, -_n.dot(_t));
    if (_n.lengthSq() < 1e-8) _n.set(0, -1, 0);
  }
  _n.normalize();
  _e.copy(_a).addScaledVector(_t, x).addScaledVector(_n, h);
  // the upper arm to the elbow
  _d1.copy(_b).sub(_a).normalize();
  _d2.copy(_e).sub(_a).normalize();
  turnBone(upper, _d1, _d2, w);
  // the forearm to the target (from where the turned elbow now is)
  lower.getWorldPosition(_b);
  end.getWorldPosition(_c);
  _d1.copy(_c).sub(_b).normalize();
  _d2.copy(_a).addScaledVector(_t, d).sub(_b).normalize();
  turnBone(lower, _d1, _d2, w);
}
