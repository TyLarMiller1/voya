import * as THREE from 'three';
import type { GameContext } from '../core/Game';
import type { GameScene } from '../core/BaseScene';
import type { System } from '../core/types';
import type { InteractableDef } from '../data/schema';

/** Farthest an interactable can be (metres, eye to its centre) and still offer a prompt. */
export const INTERACT_RANGE = 2;
/** Minimum cosine between the view direction and the direction to the item (about 14 degrees). */
export const INTERACT_LOOK_DOT = 0.97;

const _eye = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _to = new THREE.Vector3();

/**
 * Look-at interaction: while playing, the interactable Leah is looking
 * straight at (view cone dot > 0.97) within 2 m shows its prompt ("[E] Examine");
 * Interact plays its examine sequence and runs its actions. The prompt is set
 * only when the target changes, so the HUD is not rewritten every frame.
 */
export class InteractionSystem implements System {
  readonly items = new Map<string, InteractableDef>();
  /** Same defs as an array: iterated every frame without an iterator allocation. */
  private list: InteractableDef[] = [];
  /** The interactable under the player's gaze, or null. */
  target: InteractableDef | null = null;
  private shown: InteractableDef | null = null;

  onSceneEnter(scene: GameScene): void {
    this.clear();
    for (const def of scene.def.interactables ?? []) this.register(def);
  }

  onSceneExit(_scene: GameScene, ctx: GameContext): void {
    this.clear();
    this.show(ctx, null);
  }

  register(def: InteractableDef): void {
    this.items.set(def.id, def);
    this.list = [...this.items.values()];
  }

  clear(): void {
    this.items.clear();
    this.list = [];
    this.target = null;
  }

  /** The best interactable for an eye position and a unit view direction (pure: used by tests too). */
  static pick(items: readonly InteractableDef[], eye: THREE.Vector3, fwd: THREE.Vector3, flags?: { test(c: InteractableDef['if']): boolean }): InteractableDef | null {
    let best: InteractableDef | null = null;
    let bestDot = INTERACT_LOOK_DOT;
    for (let i = 0; i < items.length; i++) {
      const def = items[i];
      _to.set(def.pos[0] - eye.x, def.pos[1] - eye.y, def.pos[2] - eye.z);
      const d = _to.length();
      if (d > INTERACT_RANGE || d < 1e-4) continue;
      const dot = _to.dot(fwd) / d;
      if (dot <= bestDot || (flags && !flags.test(def.if))) continue;
      bestDot = dot;
      best = def;
    }
    return best;
  }

  update(_dt: number, ctx: GameContext): void {
    if (ctx.state !== 'playing' || !ctx.player.controlsCamera) {
      this.target = null;
      this.show(ctx, null);
      return;
    }
    const cam = ctx.player.camera;
    cam.getWorldPosition(_eye);
    cam.getWorldDirection(_fwd);
    this.target = InteractionSystem.pick(this.list, _eye, _fwd, ctx.flags);
    this.show(ctx, this.target);
    if (this.target && ctx.input.wasPressed('interact')) {
      const def = this.target;
      if (def.examine) void ctx.dialogue.play(def.examine);
      ctx.triggers.run(def.actions);
    }
  }

  private show(ctx: GameContext, def: InteractableDef | null): void {
    if (def === this.shown) return;
    this.shown = def;
    ctx.hud.setPrompt(def ? def.prompt : null);
  }
}
