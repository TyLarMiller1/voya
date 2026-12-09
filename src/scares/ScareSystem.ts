import * as THREE from 'three';
import type { GameContext } from '../core/Game';
import type { GameScene } from '../core/BaseScene';
import type { System } from '../core/types';
import type { ScareDef, ScareId, ScaresData } from '../data/schema';
import type { ReflectionTarget, PathTarget, ScareEnv, ScareRunner, ScareTarget } from './types';
import { ReflectionSlot } from './reflectionSlot';
import { staticCutout } from './kinds/staticCutout';
import { flicker } from './kinds/flicker';
import { windowSlam } from './kinds/windowSlam';
import { reflection } from './kinds/reflection';
import { footstepsStop } from './kinds/footstepsStop';
import { screenFlash } from './kinds/screenFlash';
import { unfold } from './kinds/unfold';
import { grab } from './kinds/grab';

/** After a jump scare ends, its captions stay in the low band this long (s, game time) before the band comes back up. */
export const JUMP_LOW_HOLD = 3;

/** The jump sting (the one sound played with `{ scare: true }`). */
export const SCARE_STING = 'sfx.scare.sting';
/** Audio a scene with scares lists in its `assets` (ScareSystem plays them). */
export const SCARE_ASSETS: readonly string[] = [
  SCARE_STING,
  'sfx.scare.arc',
  'sfx.scare.slam',
  'sfx.scare.step',
  'sfx.scare.cutout',
  'sfx.scare.steps',
  'sfx.scare.steps.stop',
];

/** The flag that remembers a scare instance has played (saved with the flags in every save). */
export function scareFlag(id: ScareId): string {
  return `scare.${id}`;
}

interface Running {
  id: ScareId;
  def: ScareDef;
  runner: ScareRunner;
  resolve: (completed: boolean) => void;
}

/**
 * The scare library (ctx.scares). Every scare is an instance in src/data/scares.json
 * (`scares.<id>: { kind, scene, jump?, once?, ...params }`, validated by checkScares, exported
 * as DT_Scares); its kind (ScareKind) is one of the runners in src/scares/kinds:
 *  - staticCutout: every static source (suit, eaters, screens, post) cut to silence for N s;
 *  - flicker: a registered light stutters through a pattern with its emissive and an arc buzz;
 *  - windowSlam: a figure hits a registered pane (shudder, slam, figure at its mark; a jump);
 *  - reflection: a figure behind Leah, seen only in a registered glass while she looks at it;
 *  - footstepsStop: steps behind her on a path, in time with hers, that stop a beat after hers;
 *  - screenFlash: a screen shows a picture for a beat (a cut in and out; dread, not a jump).
 *  - unfold: a figure unfolds directly behind her; her look is turned round to it (2.6's jump).
 *  - grab: something takes hold of her from behind on the run: the hit, a static jolt, the scene's yank (2.7's jump).
 * Played by a trigger action `{ "do": "scare", "id" }` (TriggerSystem emits `scare:play`), a
 * cutscene `emit`, or `ctx.scares.play(id)` (resolves true when it ran to its end, false when
 * refused or cut short). Scenes register what a scare acts on in enter():
 * `ctx.scares.target(name, t)` (types.ts says which shape each kind needs); cleared on exit.
 *
 * Once: a scare plays once per save (`once: "save"`, the default): the flag `scare.<id>` is set
 * when it starts, so it is in every save written after (autosave, checkpoint) and a checkpoint
 * restore or CONTINUE never replays it. `once: "visit"` (test-room demos) plays once per scene
 * visit. One scare runs at a time per id; different ids may overlap.
 * Jump scares (`jump: true`) play the sting with `{ scare: true }` audio (the scare bus: never
 * ducked, no make-up) at the moment the kind decides (the hit, the figure appearing). The demo
 * has exactly four (1.3 reflection, 1.7 windowSlam, 2.6 unfold, 2.7): validation fails over MAX_JUMP_SCARES.
 * A jump puts the caption band low (`hud.setCaptionLow`) from its start to JUMP_LOW_HOLD s after its
 * end, so its slam's caption never covers the hit (unless the band was low already: then it is the scene's).
 * Events: `scare:start { id, kind, jump }`, `scare:end { id, kind, completed }`.
 * Unreal: a ScareSubsystem (World Subsystem) reading DT_Scares; each kind a component or a
 * Level Sequence; the "played" set saved with the flags.
 */
export class ScareSystem implements System {
  private ctx!: GameContext;
  private readonly targets = new Map<string, ScareTarget>();
  private readonly slots = new Map<string, ReflectionSlot>();
  private readonly levels = new Map<string, number>();
  private readonly playedVisit = new Set<ScareId>();
  private readonly running: Running[] = [];
  private sceneId: string | null = null;
  /** A jump scare put the caption band low (it was not already): held while it runs and JUMP_LOW_HOLD s after. */
  private lowSet = false;
  private lowHold = -1;

  init(ctx: GameContext): void {
    this.ctx = ctx;
    ctx.events.on('scare:play', ({ id }) => void this.play(id));
  }

  private get data(): ScaresData | undefined {
    return this.ctx.data.scares;
  }

  /**
   * Register what scares act on, by name (scares.json `target`), in the scene's enter(). A
   * ReflectionTarget builds its stencil mask now (in the scene graph, so the warm-up compiles it).
   */
  target(name: string, t: ScareTarget): void {
    this.slots.get(name)?.dispose();
    this.slots.delete(name);
    this.targets.set(name, t);
    // a reflection, or a window whose wall is solid: the figure is masked to the glass (stencil)
    const masked: ReflectionTarget | null = 'glass' in t ? t : 'pane' in t && t.opening ? { glass: t.opening, figure: t.figure } : null;
    if (masked) {
      const parent = masked.figure.parent ?? this.ctx.scenes.current?.scene;
      if (parent) this.slots.set(name, new ReflectionSlot(masked, parent));
    }
  }

  /** Has this scare instance played (this save, or this visit for `once: "visit"`)? */
  played(id: ScareId): boolean {
    return this.playedVisit.has(id) || !!this.ctx.flags.get(scareFlag(id));
  }

  /** Is a scare (this id, or any) running now? */
  isRunning(id?: ScareId): boolean {
    if (id === undefined) return this.running.length > 0;
    for (let i = 0; i < this.running.length; i++) if (this.running[i].id === id) return true;
    return false;
  }

  /** A flicker target's level now (1 when no flicker drives it): for a light the scene animates itself. */
  levelOf(name: string): number {
    return this.levels.get(name) ?? 1;
  }

  /**
   * Play a scare instance. Resolves true when it ran to its end, false when it was refused
   * (unknown id, another scene's, already played, its target not registered) or cut short
   * (stop(), scene exit).
   */
  play(id: ScareId): Promise<boolean> {
    const ctx = this.ctx;
    const def = this.data?.scares[id];
    if (!def) {
      console.warn(`[scares] unknown scare "${id}"`);
      return Promise.resolve(false);
    }
    const scene = ctx.scenes.current;
    if (!scene || scene.id !== def.scene) {
      console.warn(`[scares] "${id}" belongs to scene ${def.scene}, not ${scene?.id ?? '(none)'}`);
      return Promise.resolve(false);
    }
    if (this.played(id) || this.isRunning(id)) return Promise.resolve(false);
    const runner = this.build(id, def);
    if (!runner) return Promise.resolve(false);
    if ((def.once ?? 'save') === 'visit') this.playedVisit.add(id);
    else ctx.flags.set(scareFlag(id), true);
    // a jump's captions (its slam, the scene's own) go to the low band: nothing over the hit's frame
    if (def.jump) {
      if (!ctx.hud.captionLow) {
        ctx.hud.setCaptionLow(true);
        this.lowSet = true;
      }
      this.lowHold = Infinity;
    }
    return new Promise<boolean>((resolve) => {
      this.running.push({ id, def, runner, resolve });
      ctx.events.emit('scare:start', { id, kind: def.kind, jump: !!def.jump });
    });
  }

  /** Stop one scare (or every one): put back what it changed; play() resolves false. */
  stop(id?: ScareId): void {
    for (let i = this.running.length - 1; i >= 0; i--) {
      if (id === undefined || this.running[i].id === id) this.finish(i, false);
    }
  }

  private build(id: ScareId, def: ScareDef): ScareRunner | null {
    const ctx = this.ctx;
    const name = 'target' in def ? def.target : null;
    const target = name ? this.targets.get(name) ?? null : null;
    if (name && !target) {
      console.warn(`[scares] "${id}": target "${name}" is not registered (ctx.scares.target in the scene's enter())`);
      return null;
    }
    const env: ScareEnv = {
      ctx,
      id,
      def,
      target,
      sting: () => {
        if (def.jump) ctx.audio.play(SCARE_STING, { scare: true });
      },
      setLevel: (n, k) => this.levels.set(n, k),
    };
    switch (def.kind) {
      case 'staticCutout':
        return staticCutout(env as ScareEnv<typeof def>);
      case 'flicker':
        return flicker(env as ScareEnv<typeof def>);
      case 'windowSlam':
        if (!target || !('pane' in target)) return this.wrongTarget(id, name);
        return windowSlam(env as ScareEnv<typeof def>, name ? this.slots.get(name) : undefined);
      case 'reflection': {
        const slot = name ? this.slots.get(name) : undefined;
        if (!slot) return this.wrongTarget(id, name);
        return reflection(env as ScareEnv<typeof def>, slot);
      }
      case 'footstepsStop': {
        const pts = this.pathPoints(def.path);
        if (!pts || pts.length < 2) {
          console.warn(`[scares] "${id}": path "${def.path}" not found (scenes.json paths or a registered target)`);
          return null;
        }
        return footstepsStop(env as ScareEnv<typeof def>, pts);
      }
      case 'screenFlash':
        if (!target || !('image' in target)) return this.wrongTarget(id, name);
        return screenFlash(env as ScareEnv<typeof def>);
      case 'unfold':
        if (!target || !('face' in target)) return this.wrongTarget(id, name);
        return unfold(env as ScareEnv<typeof def>);
      case 'grab':
        if (!target || !('onHit' in target)) return this.wrongTarget(id, name);
        return grab(env as ScareEnv<typeof def>);
    }
    return null;
  }

  private wrongTarget(id: string, name: string | null): null {
    console.warn(`[scares] "${id}": target "${name}" is not the shape this kind needs (src/scares/types.ts)`);
    return null;
  }

  private pathPoints(name: string): THREE.Vector3[] | null {
    const t = this.targets.get(name) as PathTarget | undefined;
    if (t && 'points' in t) return t.points;
    const def = this.sceneId ? this.ctx.data.scenes.scenes[this.sceneId]?.paths?.[name] : undefined;
    return def ? def.points.map((p) => new THREE.Vector3(p[0], p[1], p[2])) : null;
  }

  private finish(i: number, completed: boolean): void {
    const r = this.running[i];
    this.running.splice(i, 1);
    r.runner.stop();
    if (r.def.jump && !this.running.some((o) => o.def.jump)) this.lowHold = JUMP_LOW_HOLD;
    this.ctx.events.emit('scare:end', { id: r.id, kind: r.def.kind, completed });
    r.resolve(completed);
  }

  update(dt: number): void {
    if (this.lowHold > 0 && this.lowHold !== Infinity) {
      this.lowHold -= dt;
      if (this.lowHold <= 0 && this.lowSet) {
        this.lowSet = false;
        this.ctx.hud.setCaptionLow(false);
      }
    }
    for (let i = this.running.length - 1; i >= 0; i--) {
      const r = this.running[i];
      if (r.runner.update(dt)) this.finish(i, true);
    }
  }

  /** Before the scene's enter(): its scares are in scope there (a scene may play or check one in enter()). */
  prepareScene(scene: GameScene): void {
    this.sceneId = scene.id;
    this.playedVisit.clear();
  }

  onSceneExit(): void {
    this.stop();
    this.lowSet = false;
    this.lowHold = -1;
    this.slots.forEach((s) => s.dispose());
    this.slots.clear();
    this.targets.clear();
    this.levels.clear();
    this.playedVisit.clear();
    this.sceneId = null;
  }
}
