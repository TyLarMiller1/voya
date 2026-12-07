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
  /** The enter actions ran on this visit (so onExit runs when it ends). */
  ranThisVisit: boolean;
}

const _p = new THREE.Vector3();

/**
 * Triggers from scenes.json:
 *  - "box": a volume tested against the player each frame; emits
 *    trigger:enter / trigger:exit, runs `actions` on enter and `onExit`
 *    when the player leaves (zones: reverb, room tone, a light state).
 *  - "timer": fires once, `after` seconds of game time into the scene
 *    (paused time does not count), as soon as its condition passes.
 * Actions run through run(), shared with interactables and cutscenes.
 *
 * Checkpoints: a "checkpoint" action saves firedIds() with the save; when the
 * scene is entered from that save (SceneEntry.restored), those triggers start
 * fired, so a chase restart never replays a once box or a timer that had
 * already gone off. (Non-once boxes still fire again on the next entry.)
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

  /** Before the scene's enter(): isInside / hasFired / firedIds answer for this scene there (a restore reads them). */
  prepareScene(scene: GameScene): void {
    this.sceneId = scene.id;
    this.sceneTime = 0;
    // restored from a checkpoint: what had fired then stays fired
    const entry = this.ctx?.scenes?.entry;
    const already = entry && entry.restored && entry.id === scene.id ? entry.fired : [];
    this.live = (scene.def.triggers ?? []).map((def) => {
      const fired = already.includes(def.id);
      if (def.shape !== 'box') return { def, box: null, inside: false, fired, ranThisVisit: false };
      const c = new THREE.Vector3(...def.pos);
      const s = new THREE.Vector3(...def.size);
      return { def, box: new THREE.Box3().setFromCenterAndSize(c, s), inside: false, fired, ranThisVisit: false };
    });
  }

  /** Ids of the current scene's triggers that have fired (saved with a checkpoint). */
  firedIds(): string[] {
    const out: string[] = [];
    for (const t of this.live) if (t.fired) out.push(t.def.id);
    return out;
  }

  onSceneExit(): void {
    this.live = [];
  }

  update(dt: number, ctx: GameContext): void {
    // A scene change is on its way: this scene is over, none of its triggers fire again.
    if (ctx.scenes.changePending) return;
    this.sceneTime += dt;
    // test a point at chest height so low/high volumes both work
    _p.copy(ctx.player.position);
    _p.y += 0.9;
    // indexed loops here and in isInside / hasFired: per-frame code allocates no iterator
    for (let i = 0; i < this.live.length; i++) {
      const t = this.live[i];
      // an action of the previous trigger asked for a scene change: stop here
      if (ctx.scenes.changePending) break;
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
        t.ranThisVisit = true;
        ctx.events.emit('trigger:enter', { id: t.def.id, scene: this.sceneId });
        this.run(t.def.actions);
      } else if (!inside && t.inside) {
        t.inside = false;
        ctx.events.emit('trigger:exit', { id: t.def.id, scene: this.sceneId });
        if (t.ranThisVisit && t.def.shape === 'box' && t.def.onExit) this.run(t.def.onExit);
        t.ranThisVisit = false;
      }
    }
  }

  /**
   * Shared action dispatcher (also used by interactables and cutscenes).
   * A "scene" action is the last one that runs: the change is deferred to the
   * end of the frame (SceneManager.request) and nothing after it in the list
   * runs (the validator rejects actions placed after it).
   */
  run(actions: TriggerAction[] | undefined): void {
    if (!actions) return;
    const ctx = this.ctx;
    for (const a of actions) {
      if (ctx.scenes.changePending) return;
      switch (a.do) {
        case 'emit':
          ctx.events.emit('custom', { event: a.event, payload: a.payload });
          break;
        case 'flag':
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
          // the player walked into the next scene: it is an auto-save point
          void ctx.scenes.request(a.id, { spawn: a.spawn, autosave: true, fadeOut: a.fadeOut, fadeIn: a.fadeIn });
          return;
        case 'checkpoint':
          // mid-scene restart point: this scene, at `spawn`, with the objective as it is now
          ctx.save.write({ scene: this.sceneId, spawn: a.spawn, checkpoint: a.id });
          break;
        case 'scare':
          // the scare library (ctx.scares, src/scares/ScareSystem) listens: plays scares.json instance `id` once per save
          ctx.events.emit('scare:play', { id: a.id, payload: a.payload });
          break;
        case 'suit':
          // Leah's suit screen on or off (ctx.suit; `auto`: switched for her, a stuttering start)
          if (a.on) ctx.suit.switchOn({ auto: a.auto });
          else ctx.suit.switchOff();
          break;
        default:
          console.warn(`[triggers] unknown action "${(a as { do: string }).do}"`);
      }
    }
  }

  /** True while the player is inside box trigger `id` of the current scene. */
  isInside(id: string): boolean {
    for (let i = 0; i < this.live.length; i++) if (this.live[i].def.id === id) return this.live[i].inside;
    return false;
  }

  /** True once trigger `id` of the current scene has fired (box entered with its condition met, or timer elapsed). */
  hasFired(id: string): boolean {
    for (let i = 0; i < this.live.length; i++) if (this.live[i].def.id === id) return this.live[i].fired;
    return false;
  }

  /** For debug drawing and tests. */
  list(): readonly TriggerDef[] {
    return this.live.map((l) => l.def);
  }
}
