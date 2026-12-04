import * as THREE from 'three';
import type { GameContext } from './Game';
import type { GameScene } from './BaseScene';
import type { System } from './types';
import type { TriggerAction, TriggerDef } from '../data/schema';

interface LiveTrigger {
  def: TriggerDef;
  /** null for timer triggers. */
  box: THREE.Box3 | null;
  inside: boolean;
  fired: boolean;
}

const _p = new THREE.Vector3();

/**
 * Triggers from scenes.json:
 *  - "box": a volume tested against the player each frame; emits
 *    trigger:enter / trigger:exit and runs its actions on enter.
 *  - "timer": fires once, `after` seconds of game time into the scene
 *    (paused time does not count), as soon as its condition passes.
 * Actions run through run(), shared with interactables and cutscenes.
 */
export class TriggerSystem implements System {
  private live: LiveTrigger[] = [];
  private sceneId = '';
  /** Game seconds since the current scene started. */
  private sceneTime = 0;
  private ctx!: GameContext;

  init(ctx: GameContext): void {
    this.ctx = ctx;
  }

  onSceneEnter(scene: GameScene): void {
    this.sceneId = scene.id;
    this.sceneTime = 0;
    this.live = (scene.def.triggers ?? []).map((def) => {
      if (def.shape !== 'box') return { def, box: null, inside: false, fired: false };
      const c = new THREE.Vector3(...def.pos);
      const s = new THREE.Vector3(...def.size);
      return { def, box: new THREE.Box3().setFromCenterAndSize(c, s), inside: false, fired: false };
    });
  }

  onSceneExit(): void {
    this.live = [];
  }

  update(dt: number, ctx: GameContext): void {
    this.sceneTime += dt;
    // test a point at chest height so low/high volumes both work
    _p.copy(ctx.player.position);
    _p.y += 0.9;
    for (const t of this.live) {
      if (!t.box) {
        const def = t.def;
        if (t.fired || def.shape !== 'timer' || this.sceneTime < def.after || !ctx.flags.test(def.if)) continue;
        t.fired = true;
        ctx.events.emit('trigger:enter', { id: def.id, scene: this.sceneId });
        this.run(def.actions);
        continue;
      }
      const inside = t.box.containsPoint(_p);
      if (inside && !t.inside) {
        t.inside = true;
        if (t.def.once && t.fired) continue;
        if (!ctx.flags.test(t.def.if)) continue;
        t.fired = true;
        ctx.events.emit('trigger:enter', { id: t.def.id, scene: this.sceneId });
        this.run(t.def.actions);
      } else if (!inside && t.inside) {
        t.inside = false;
        ctx.events.emit('trigger:exit', { id: t.def.id, scene: this.sceneId });
      }
    }
  }

  /** Shared action dispatcher (also used by interactables and cutscenes). */
  run(actions: TriggerAction[] | undefined): void {
    if (!actions) return;
    const ctx = this.ctx;
    for (const a of actions) {
      switch (a.do) {
        case 'emit':
          ctx.events.emit('custom', { event: a.event, payload: a.payload });
          break;
        case 'setFlag':
          ctx.flags.set(a.key, a.value);
          break;
        case 'objective':
          ctx.objectives.set(a.id);
          break;
        case 'dialogue':
          void ctx.dialogue.play(a.sequence);
          break;
        case 'cutscene':
          void ctx.cutscenes.play(a.id);
          break;
        case 'sound':
          ctx.audio.play(a.asset);
          break;
        case 'scene':
          void ctx.scenes.goTo(a.id, a.spawn);
          break;
        case 'checkpoint':
          ctx.save.write(this.sceneId);
          break;
        case 'scare':
          // PHASE 4: the scare library listens to scare:play. Until then, log it.
          if (!ctx.events.count('scare:play')) console.info(`[scare] (stub) ${a.id}`);
          ctx.events.emit('scare:play', { id: a.id, payload: a.payload });
          break;
        default:
          console.warn(`[triggers] unknown action "${(a as { do: string }).do}"`);
      }
    }
  }

  /** True while the player is inside box trigger `id` of the current scene. */
  isInside(id: string): boolean {
    for (const t of this.live) if (t.def.id === id) return t.inside;
    return false;
  }

  /** True once trigger `id` of the current scene has fired (box entered with its condition met, or timer elapsed). */
  hasFired(id: string): boolean {
    for (const t of this.live) if (t.def.id === id) return t.fired;
    return false;
  }

  /** For debug drawing and tests. */
  list(): readonly TriggerDef[] {
    return this.live.map((l) => l.def);
  }
}
