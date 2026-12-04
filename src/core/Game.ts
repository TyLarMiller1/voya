import type * as THREE from 'three';
import { EventBus } from './EventBus';
import type { GameEvents } from './events';
import { Input } from './Input';
import { Loop } from './Loop';
import { Settings } from './Settings';
import { Flags } from './Flags';
import { SceneManager } from './SceneManager';
import { TriggerSystem } from './Triggers';
import { Debug } from './Debug';
import type { GameState, System } from './types';
import { PS1Renderer } from '../rendering/Renderer';
import { setPS1Strength } from '../rendering/ps1Material';
import { AssetManager } from '../assets/AssetManager';
import { AudioSystem } from '../audio/AudioSystem';
import { PlayerController } from '../player/PlayerController';
import { Hud } from '../ui/Hud';
import { DialogueSystem } from '../dialogue/DialogueSystem';
import { InteractionSystem } from '../interaction/InteractionSystem';
import { ObjectiveSystem } from '../objectives/ObjectiveSystem';
import { CutsceneSystem } from '../cutscenes/CutsceneSystem';
import { StealthSystem } from '../stealth/StealthSystem';
import { ChaseSystem } from '../chase/ChaseSystem';
import { MenuSystem } from '../menus/MenuSystem';
import { SaveSystem } from '../save/SaveSystem';
import { validateData, type GameData } from '../data/validate';
import { sceneLoader, sceneModuleNames } from '../scenes';

import assetsJson from '../data/assets.json';
import dialogueJson from '../data/dialogue.json';
import subtitlesJson from '../data/subtitles.json';
import scenesJson from '../data/scenes.json';
import objectivesJson from '../data/objectives.json';
import cutscenesJson from '../data/cutscenes.json';
import linksJson from '../data/links.json';
import type { LinksData } from '../data/schema';

export interface GameContext {
  state: GameState;
  data: GameData & { links: LinksData };
  events: EventBus<GameEvents>;
  input: Input;
  settings: Settings;
  flags: Flags;
  renderer: PS1Renderer;
  assets: AssetManager;
  audio: AudioSystem;
  hud: Hud;
  scenes: SceneManager;
  player: PlayerController;
  triggers: TriggerSystem;
  dialogue: DialogueSystem;
  interaction: InteractionSystem;
  objectives: ObjectiveSystem;
  cutscenes: CutsceneSystem;
  stealth: StealthSystem;
  chase: ChaseSystem;
  menus: MenuSystem;
  save: SaveSystem;
  /**
   * The camera the frame is rendered with. Defaults to the player's
   * first-person camera; CutsceneSystem may point it at its own third-person
   * camera and must set it back to `player.camera` when the shot ends.
   */
  activeCamera: THREE.Camera;
  /** Systems in update order. */
  systems: System[];
  setState(s: GameState): void;
  validate(): string[];
}

/** Optional renderer hooks (added by the rendering module; read defensively). */
interface RendererContextHooks {
  contextLost?: boolean;
  onContextLost?: (() => void) | null;
  onContextRestored?: (() => void) | null;
}
/** Optional audio hooks (added by the audio module; read defensively). */
interface AudioPauseHooks {
  pause?: () => void;
  resume?: () => void;
}
type PauseReason = 'menu' | 'hidden' | 'context';

/**
 * Composition root: builds every system, owns the loop and the game state.
 *
 * Frame order (tick): input.poll -> pause check -> [playing/cutscene only:
 * scene, player, systems, hud timers] -> audio -> render(activeCamera) ->
 * debug -> input.endFrame. Nothing that tells time advances while paused.
 */
export class Game {
  readonly ctx: GameContext;
  private loop: Loop;
  private debug: Debug;
  /** State to return to when the pause card closes ('playing' or 'cutscene'). */
  private resumeTo: GameState = 'playing';
  /** Why audio is held (menu, hidden tab, lost GL context); resumes when empty. */
  private holds = new Set<PauseReason>();

  constructor(canvas: HTMLCanvasElement, hudRoot: HTMLElement) {
    const params = new URLSearchParams(location.search);
    const events = new EventBus<GameEvents>();
    const settings = new Settings(events);
    const data = {
      assets: assetsJson,
      dialogue: dialogueJson,
      subtitles: subtitlesJson,
      scenes: scenesJson,
      objectives: objectivesJson,
      cutscenes: cutscenesJson,
      links: linksJson,
    } as unknown as GameContext['data'];

    const renderer = new PS1Renderer(canvas);
    const hud = new Hud(hudRoot, settings);
    renderer.onResize = (r) => hud.fit(r);
    hud.fit(renderer.viewRect);

    const ctx = {
      state: 'boot',
      data,
      events,
      settings,
      input: new Input(canvas),
      flags: new Flags(events),
      renderer,
      assets: new AssetManager(data.assets, import.meta.env.BASE_URL),
      audio: new AudioSystem(),
      hud,
      player: new PlayerController(),
      triggers: new TriggerSystem(),
      dialogue: new DialogueSystem(),
      interaction: new InteractionSystem(),
      objectives: new ObjectiveSystem(),
      cutscenes: new CutsceneSystem(),
      stealth: new StealthSystem(),
      chase: new ChaseSystem(),
      menus: new MenuSystem(),
      save: new SaveSystem(),
      systems: [],
    } as unknown as GameContext;
    ctx.activeCamera = ctx.player.camera;
    ctx.scenes = new SceneManager(ctx);
    ctx.systems = [ctx.triggers, ctx.interaction, ctx.dialogue, ctx.objectives, ctx.cutscenes, ctx.stealth, ctx.chase, ctx.menus, ctx.save];
    ctx.setState = (to) => {
      const from = ctx.state;
      if (from === to) return;
      ctx.state = to;
      events.emit('game:state', { from, to });
    };
    ctx.validate = () => validateData(data, sceneModuleNames());
    this.ctx = ctx;

    this.debug = new Debug(ctx);
    this.loop = new Loop((dt, t) => this.tick(dt, t));

    // settings -> renderer
    const applyVisual = () => {
      const s = settings.get('ps1Strength');
      renderer.strength = s;
      setPS1Strength(s);
      renderer.brightness = settings.get('brightness');
    };
    applyVisual();
    events.on('settings:changed', ({ key }) => {
      if (key === 'ps1Strength' || key === 'brightness') applyVisual();
      if (key === 'subtitleSize') hud.applySubtitleSize(data.subtitles.sizes);
    });

    // Losing the pointer (Esc, alt-tab) pauses, in play and in cutscenes alike.
    ctx.input.onUnlock = () => {
      if (ctx.state === 'playing' || ctx.state === 'cutscene') this.pause();
    };

    // Hidden tab: hold audio (dialogue and HUD timers already freeze because
    // the loop stops), and come back to the pause card rather than mid-action.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.hold('hidden', true);
        if ((ctx.state === 'playing' || ctx.state === 'cutscene') && !params.has('autostart')) this.pause();
      } else this.hold('hidden', false);
    });

    // WebGL context loss (driver reset, GPU switch): stop drawing, hold audio;
    // on restore, rebuild the current scene's GPU resources by reloading it.
    const r = renderer as unknown as RendererContextHooks;
    const lost = () => {
      if (this.holds.has('context')) return;
      console.warn('[game] WebGL context lost: paused until the browser restores it');
      this.loop.stop();
      this.hold('context', true);
      hud.setFade(1);
    };
    const restored = () => {
      if (!this.holds.has('context')) return;
      console.warn('[game] WebGL context restored: reloading the scene');
      this.hold('context', false);
      this.loop.start();
      const cur = ctx.scenes.current;
      if (cur) void ctx.scenes.goTo(cur.id);
      else hud.setFade(0);
    };
    if ('onContextLost' in r || 'onContextRestored' in r) {
      r.onContextLost = lost;
      r.onContextRestored = restored;
    } else {
      // renderer without the hooks: listen on the canvas directly
      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault(); // allow a restore
        lost();
      });
      canvas.addEventListener('webglcontextrestored', restored);
    }

    if (import.meta.env.DEV || this.debug.enabled) (window as unknown as { __game: GameContext }).__game = ctx;
  }

  async start(): Promise<void> {
    const ctx = this.ctx;
    ctx.audio.init(ctx);
    for (const s of ctx.systems) await s.init?.(ctx);

    if (import.meta.env.DEV || this.debug.enabled) {
      const problems = ctx.validate();
      if (problems.length) console.warn('[data] problems found:\n' + problems.join('\n'));
    }

    await ctx.assets.preload(['ui.logo']);
    ctx.setState('menu');
    this.loop.start();

    // ?scene=<id> jumps to a scene; an unknown id or one without a scene file
    // yet (e.g. ?scene=p1 before Phase 3) falls back to the start scene.
    const params = new URLSearchParams(location.search);
    const start = ctx.data.scenes.startScene;
    let first = params.get('scene') ?? start;
    if (!sceneLoader(ctx.data.scenes, first)) {
      const why = ctx.data.scenes.scenes[first] ? 'has no scene file yet' : 'is not in scenes.json';
      console.warn(`[game] ?scene=${first} ${why}; starting in "${start}"`);
      first = start;
    }
    await ctx.scenes.goTo(first);

    if (params.has('autostart')) {
      // Used by automated tests: no click, no pointer lock.
      ctx.setState('playing');
    } else {
      ctx.menus.showStart(() => this.begin());
    }
  }

  private begin(): void {
    const ctx = this.ctx;
    void ctx.audio.unlock();
    ctx.menus.hide();
    ctx.input.requestPointerLock();
    ctx.setState('playing');
    ctx.objectives.show();
  }

  /** Pause from play or a cutscene: freeze game time, hold audio, show the pause card. */
  pause(): void {
    const ctx = this.ctx;
    if (ctx.state !== 'playing' && ctx.state !== 'cutscene') return;
    this.resumeTo = ctx.state;
    ctx.setState('paused');
    ctx.input.exitPointerLock();
    this.hold('menu', true);
    ctx.menus.showPause(() => this.resume());
  }

  resume(): void {
    const ctx = this.ctx;
    if (ctx.state !== 'paused') return;
    ctx.menus.hide();
    ctx.input.requestPointerLock();
    ctx.setState(this.resumeTo);
    this.hold('menu', false);
  }

  /** Audio is held while any reason holds it (menu, hidden tab, lost context). */
  private hold(reason: PauseReason, on: boolean): void {
    const had = this.holds.size > 0;
    if (on) this.holds.add(reason);
    else this.holds.delete(reason);
    const has = this.holds.size > 0;
    if (had === has) return;
    const audio = this.ctx.audio as unknown as AudioPauseHooks;
    if (has) audio.pause?.();
    else audio.resume?.();
    this.ctx.events.emit('game:paused', { paused: has, reason });
  }

  private tick(dt: number, time: number): void {
    const ctx = this.ctx;
    ctx.input.poll();

    if ((ctx.state === 'playing' || ctx.state === 'cutscene') && ctx.input.wasPressed('pause')) this.pause();

    const live = ctx.state === 'playing' || ctx.state === 'cutscene';
    if (live && ctx.scenes.current) {
      ctx.scenes.update(dt);
      ctx.player.update(dt, ctx);
      for (const s of ctx.systems) s.update?.(dt, ctx);
    }
    // subtitles / objective / call timer run on game time: frozen while paused
    if (ctx.state !== 'paused') ctx.hud.update(dt);
    ctx.audio.update(dt, ctx);

    const scene = ctx.scenes.current;
    if (scene && !(ctx.renderer as unknown as RendererContextHooks).contextLost) ctx.renderer.render(scene.scene, ctx.activeCamera, time);
    const rawDt = (this.loop as unknown as { rawDt?: number }).rawDt ?? dt;
    this.debug.update(dt, this.loop.fps, rawDt);
    ctx.input.endFrame();
  }
}
