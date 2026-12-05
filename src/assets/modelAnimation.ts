import * as THREE from 'three';

/**
 * A model's idle clip on a loop (authored GLBs carry one, `A_<Name>_Idle`; see
 * art/README.md). Driven on game time by its scene (BaseScene.playIdle ->
 * SceneManager.update), so pause and hidden tabs freeze it. Bones the clip does
 * not key (the suited figure's head) stay free for scene code. update() does not
 * allocate: one mixer, one action, made once here.
 */
export class IdleAnimator {
  readonly mixer: THREE.AnimationMixer;
  readonly action: THREE.AnimationAction;

  constructor(
    readonly root: THREE.Object3D,
    clip: THREE.AnimationClip,
  ) {
    this.mixer = new THREE.AnimationMixer(root);
    this.action = this.mixer.clipAction(clip);
    this.action.setLoop(THREE.LoopRepeat, Infinity);
    this.action.play();
    // pose at once: a model must never show its bind (A-) pose for a frame
    this.mixer.update(0);
  }

  /** Advance (skipped while the model is hidden: an actor waiting for its shot). */
  update(dt: number): void {
    if (this.root.visible) this.mixer.update(dt);
  }

  /** Start the loop at `t` seconds (e.g. so two copies do not breathe in step). */
  setTime(t: number): void {
    this.mixer.setTime(t);
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
  }
}

/** The model's idle clip: the one named `*_Idle`, else its first clip; null for a model without animation (a placeholder). */
export function findIdleClip(root: THREE.Object3D, name?: string): THREE.AnimationClip | null {
  const clips = root.userData.animations as THREE.AnimationClip[] | undefined;
  if (!clips || clips.length === 0) return null;
  if (name) return clips.find((c) => c.name === name) ?? null;
  return clips.find((c) => /_Idle$/.test(c.name)) ?? clips[0];
}

/**
 * Leave a freshly loaded model standing in its idle's first frame instead of the bind
 * (A-) pose: clones copy the bones as posed, so a model placed without playIdle, and
 * the collider BaseScene.addModel measures from its bounds, match what is seen.
 */
export function poseAtIdle(root: THREE.Object3D): void {
  const clip = findIdleClip(root);
  if (!clip) return;
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(clip).play();
  // no stop/uncache: deactivating would restore the bind pose; the mixer is
  // simply dropped (nothing else holds it)
  mixer.update(0);
}

// ---------------------------------------------------------------------------
// Lip flap: the `jaw` bone authored characters carry (art/lib/charkit.py jaw_bone;
// Leah and the cast). The idles never key it, so it is free for this.
// ---------------------------------------------------------------------------

/** How far the jaw opens at talk(obj, 1) (charkit.JAW_OPEN_DEG). */
export const JAW_OPEN_RAD = (9 * Math.PI) / 180;

interface JawRig {
  bone: THREE.Bone;
  rest: THREE.Quaternion;
  /** The head's left-right axis in the jaw bone's own frame: turning about it opens the mouth. */
  axis: THREE.Vector3;
}

const jawRigs = new WeakMap<THREE.Object3D, JawRig | null>();
const _jawQ = new THREE.Quaternion();
const _jawM = new THREE.Matrix4();
const _jawP = new THREE.Vector3();
const _jawS = new THREE.Vector3();

function makeJawRig(root: THREE.Object3D): JawRig | null {
  let found: JawRig | null = null;
  root.traverse((o) => {
    const sk = (o as THREE.SkinnedMesh).isSkinnedMesh ? (o as THREE.SkinnedMesh).skeleton : null;
    if (found || !sk) return;
    const i = sk.bones.findIndex((b) => b.name === 'jaw');
    if (i < 0) return;
    const bone = sk.bones[i];
    // the jaw's bind orientation in the model's own space (+X = the character's left, the
    // frame the skinned mesh is bound in), from the skeleton's inverse bind matrix
    _jawM.copy(sk.boneInverses[i]).invert().decompose(_jawP, _jawQ, _jawS);
    const axis = new THREE.Vector3(1, 0, 0).applyQuaternion(_jawQ.invert());
    found = { bone, rest: bone.quaternion.clone(), axis };
  });
  return found;
}

/**
 * Open the character's jaw by `amount` (0 shut .. 1 open, JAW_OPEN_RAD): call it each
 * frame while one of its lines plays (`talk(peter, lipFlap(t))`) and `talk(obj, 0)` when
 * the line ends. A model without a `jaw` bone (a placeholder) is ignored. Sets the bone's
 * rotation absolutely (rest x opening), before or after the idle's mixer update alike: the
 * idles never key the jaw. Allocation-free after the first call per model.
 */
export function talk(obj: THREE.Object3D, amount: number): void {
  let rig = jawRigs.get(obj);
  if (rig === undefined) {
    rig = makeJawRig(obj);
    jawRigs.set(obj, rig);
  }
  if (!rig) return;
  const a = (amount <= 0 ? 0 : amount >= 1 ? 1 : amount) * JAW_OPEN_RAD;
  rig.bone.quaternion.copy(rig.rest).multiply(_jawQ.setFromAxisAngle(rig.axis, a));
}

/**
 * A speech-like jaw amount for `t` seconds into a line: syllables at ~3-5 Hz that close
 * fully between them, swelling and dropping over phrases; `seed` keeps two speakers out of
 * step. Pure; feed it to talk().
 */
export function lipFlap(t: number, seed = 0): number {
  const syl = Math.sin(t * 25.1 + seed) * 0.62 + Math.sin(t * 15.7 + seed * 1.7) * 0.38;
  const phrase = 0.6 + 0.4 * Math.sin(t * 1.9 + seed * 0.53);
  return syl > 0 ? syl * phrase : 0;
}
