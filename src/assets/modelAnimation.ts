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
