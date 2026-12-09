import * as THREE from 'three';

/**
 * Several authored takes on one character (A_Mother_Idle, A_Mother_HoldTV,
 * A_Mother_Kneel...), one mixer, cross-faded on game time. BaseScene.playIdle loops
 * one clip per animator; a character that changes take mid-scene uses this instead.
 * update() does not allocate. Unreal: the character's Anim Blueprint state (or a
 * Sequencer animation track per take with a blend-in of `fade`).
 */
export class Takes {
  readonly mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  currentName = '';

  constructor(readonly root: THREE.Object3D) {
    this.mixer = new THREE.AnimationMixer(root);
    const clips = (root.userData.animations as THREE.AnimationClip[] | undefined) ?? [];
    for (const c of clips) this.actions.set(c.name, this.mixer.clipAction(c));
  }

  has(name: string): boolean {
    return this.actions.has(name);
  }

  /**
   * Loop `name`, cross-faded from the current take over `fade` s (0 = at once, posed this frame);
   * `once`: play it through one time and hold its last frame (a shout, a peel).
   */
  play(name: string, fade = 0.5, startAt = 0, once = false): void {
    const a = this.actions.get(name);
    if (!a || a === this.current) return;
    a.reset();
    if (once) {
      a.setLoop(THREE.LoopOnce, 1);
      a.clampWhenFinished = true;
    } else {
      a.setLoop(THREE.LoopRepeat, Infinity);
      a.clampWhenFinished = false;
    }
    a.time = startAt;
    a.play();
    const old = this.current;
    if (old && fade > 0) old.crossFadeTo(a, fade, false);
    else {
      old?.stop();
      a.setEffectiveWeight(1);
      this.mixer.update(0);
    }
    this.current = a;
    this.currentName = name;
  }

  update(dt: number): void {
    if (this.root.visible && this.current) this.mixer.update(dt);
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
  }
}

/** First mesh named `name` under `root` (a model's screen_front, a prop's emit_screen). */
export function findMesh(root: THREE.Object3D, name: string): THREE.Mesh | null {
  let found: THREE.Mesh | null = null;
  root.traverse((o) => {
    if (!found && (o as THREE.Mesh).isMesh && o.name === name) found = o as THREE.Mesh;
  });
  return found;
}

/** A bone (or any node) by name. */
export function findNode(root: THREE.Object3D, name: string): THREE.Object3D | null {
  return root.getObjectByName(name) ?? null;
}
