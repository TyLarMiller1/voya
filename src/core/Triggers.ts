import * as THREE from 'three';
import type { GameContext } from './Game';
import type { GameScene } from './BaseScene';
import type { System } from './types';
import type { TriggerAction, TriggerDef } from '../data/schema';

interface LiveTrigger {
  def: TriggerDef;
  box: THREE.Box3;
  inside: boolean;
  fired: boolean;
}

const _p = new THREE.Vector3();

/**
 * Box volumes from scenes.json. Tests the player each frame, emits
 * trigger:enter / trigger:exit, and runs the declared actions.
 */
export class TriggerSystem implements System {
  private live: LiveTrigger[] = [];
  private sceneId = '';
  private ctx!: GameContext;

  init(ctx: GameContext): void {
    this.ctx = ctx;
  }

  onSceneEnter(scene: GameScene): void {
    this.sceneId = scene.id;
    this.live = (scene.def.triggers ?? []).map((def) => {
      const c = new THREE.Vector3(...def.pos);
      const s = new THREE.Vector3(...def.size);
      return { def, box: new THREE.Box3().setFromCenterAndSize(c, s), inside: false, fired: false };
    });
  }

  onSceneExit(): void {
    this.live = [];
  }

  update(_dt: number, ctx: GameContext): void {
    // test a point at chest height so low/high volumes both work
    _p.copy(ctx.player.position);
    _p.y += 0.9;
    for (const t of this.live) {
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
      }
    }
  }

  /** For debug drawing and tests. */
  list(): readonly TriggerDef[] {
    return this.live.map((l) => l.def);
  }
}
