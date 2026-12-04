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
import { sceneRegistry } from '../scenes';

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
  /** Systems in update order. */
  systems: System[];
  setState(s: GameState): void;
  validate(): string[];
}

/** Composition root: builds every system, owns the loop and the game state. */
export class Game {
  readonly ctx: GameContext;
  private loop: Loop;
  private debug: Debug;

  constructor(canvas: HTMLCanvasElement, hudRoot: HTMLElement) {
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
    ctx.scenes = new SceneManager(ctx);
    ctx.systems = [ctx.triggers, ctx.interaction, ctx.dialogue, ctx.objectives, ctx.cutscenes, ctx.stealth, ctx.chase, ctx.menus, ctx.save];
    ctx.setState = (to) => {
      const from = ctx.state;
      if (from === to) return;
      ctx.state = to;
      events.emit('game:state', { from, to });
    };
    ctx.validate = () => validateData(data, Object.keys(sceneRegistry));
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

    ctx.input.onUnlock = () => {
      if (ctx.state === 'playing') this.pause();
    };

    if (import.meta.env.DEV || this.debug.enabled) (window as unknown as { __game: GameContext }).__game = ctx;
  }

  async start(): Promise<void> {
    const ctx = this.ctx;
    ctx.audio.init(ctx);
    for (const s of ctx.systems) await s.init?.(ctx);

    if (import.meta.env.DEV) {
      const problems = ctx.validate();
      if (problems.length) console.warn('[data] problems found:\n' + problems.join('\n'));
    }

    await ctx.assets.preload(['ui.logo']);
    ctx.setState('menu');
    this.loop.start();

    const params = new URLSearchParams(location.search);
    const first = params.get('scene') ?? ctx.data.scenes.startScene;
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

  pause(): void {
    const ctx = this.ctx;
    ctx.setState('paused');
    ctx.input.exitPointerLock();
    ctx.menus.showPause(() => this.resume());
  }

  resume(): void {
    const ctx = this.ctx;
    ctx.menus.hide();
    ctx.input.requestPointerLock();
    ctx.setState('playing');
  }

  private tick(dt: number, time: number): void {
    const ctx = this.ctx;
    ctx.input.poll();

    if (ctx.state === 'playing' && ctx.input.wasPressed('pause')) this.pause();

    if ((ctx.state === 'playing' || ctx.state === 'cutscene') && ctx.scenes.current) {
      ctx.scenes.update(dt);
      ctx.player.update(dt, ctx);
      for (const s of ctx.systems) s.update?.(dt, ctx);
    }
    ctx.audio.update(dt, ctx);

    const scene = ctx.scenes.current;
    if (scene) ctx.renderer.render(scene.scene, ctx.player.camera, time);
    this.debug.update(dt, this.loop.fps);
    ctx.input.endFrame();
  }
}
