import type * as THREE from 'three';
import { PerspectiveCamera } from 'three';
import { Bench } from './Bench';
import { EventBus } from './EventBus';
import type { GameEvents } from './events';
import { Input } from './Input';
import { Loop } from './Loop';
import { Settings } from './Settings';
import { Flags } from './Flags';
import { SceneManager } from './SceneManager';
import { TriggerSystem } from './Triggers';
import { Debug } from './Debug';
import { Fade } from './Fade';
import { FrameStats } from './frameStats';
import { PauseController } from './PauseController';
import type { GameState, System } from './types';
import { makeStateSetter } from './stateSetter';
import { PS1Renderer } from '../rendering/Renderer';
import { AssetManager } from '../assets/AssetManager';
import { setStaticCalm } from '../assets/placeholderModels';
import { AudioSystem } from '../audio/AudioSystem';
import { ViewArms } from '../player/ViewArms';
import { PlayerController } from '../player/PlayerController';
import { Hud } from '../ui/Hud';
import { wireHush } from '../ui/hushDirector';
import { DialogueSystem } from '../dialogue/DialogueSystem';
import { InteractionSystem } from '../interaction/InteractionSystem';
import { ObjectiveSystem } from '../objectives/ObjectiveSystem';
import { CutsceneSystem } from '../cutscenes/CutsceneSystem';
import { StealthSystem } from '../stealth/StealthSystem';
import { ChaseSystem } from '../chase/ChaseSystem';
import { MenuSystem } from '../menus/MenuSystem';
import { SaveSystem } from '../save/SaveSystem';
import { SuitOverlay } from '../suit/SuitOverlay';
import { ScareSystem } from '../scares/ScareSystem';
import { HauntDirector } from '../haunt/HauntDirector';
import type { GameData } from '../data/validate';
import { sceneLoader, sceneModuleNames } from '../scenes';

import assetsJson from '../data/assets.json';
import dialogueJson from '../data/dialogue.json';
import subtitlesJson from '../data/subtitles.json';
import scenesJson from '../data/scenes.json';
import objectivesJson from '../data/objectives.json';
import cutscenesJson from '../data/cutscenes.json';
import linksJson from '../data/links.json';
import uiJson from '../data/ui.json';
import tuningJson from '../data/tuning.json';
import setsJson from '../data/sets.json';
import scaresJson from '../data/scares.json';
import hauntsJson from '../data/haunts.json';
import type { LinksData } from '../data/schema';

/**
 * Game flow for code outside the composition root (menus, the end screen,
 * scenes): `ctx.game.toTitle()`, `ctx.game.newGame()`.
 */
export interface GameFlow {
  /**
   * Back to the title card from anywhere (pause card QUIT TO TITLE, the end
   * screen's Main menu): stops dialogue and the phone, closes any card,
   * releases the mouse, cancels any scene change still on its way (a door
   * walked through a moment earlier never loads or saves), fades to the
   * title backdrop (scenes.json titleBackdrop, else startScene) and shows
   * the title (PRESS START, or CONTINUE / NEW GAME with a save). The save
   * is untouched: CONTINUE resumes where it was written. Resolves once the
   * title card is up.
   */
  toTitle(): Promise<void>;
  /**
   * Forget the save and the flags and play the first scene of the demo that
   * has a scene file (the end screen's Play again). Call it from a click or
   * key handler: it asks for pointer lock and the audio unlock, which need
   * a user gesture. Resolves once play has started.
   */
  newGame(): Promise<void>;
  /**
   * The demo is over (the end scene): the save is cleared (SaveSystem.complete: CONTINUE
   * must never drop a player who has seen the end back into the last scene; the title then
   * offers PRESS START, a new game), play stops (state menu, mouse free, no pause card), and
   * the end screen (MenuSystem.showEnd) stays up until the player picks PLAY AGAIN, MAIN
   * MENU or a link.
   */
  endScreen(): void;
}

export interface GameContext {
  state: GameState;
  /** Title / new game flow (see GameFlow). */
  game: GameFlow;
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
  /** The scare library (src/scares/ScareSystem): scares.json instances, `ctx.scares.play(id)`, `target(name, t)`. */
  scares: ScareSystem;
  /** Small wrong things drawn per playthrough, and what the player noticed (src/haunt/HauntDirector, haunts.json). */
  haunts: HauntDirector;
  /** Leah's distortion suit seen from inside (src/suit/SuitOverlay): the static band, its hum, switchOn/Off. */
  suit: SuitOverlay;
  menus: MenuSystem;
  save: SaveSystem;
  /** The one screen fade, on game time (see Fade): `await ctx.fade.to(1, 0.6)`. */
  fade: Fade;
  /** Visible-frame timing since the scene's picture came up (FrameStats: load hitches; debug overlay, smoke). */
  frameStats: FrameStats;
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

/**
 * Composition root: builds every system, owns the loop and the game state.
 *
 * Frame order (tick): input.poll -> pause check -> [playing/cutscene, scene
 * up and no scene change pending: scene, player, systems | menu over the title
 * backdrop: the scene's updateBackdrop only] -> scenes.flush
 * (a scene change requested this frame starts here, never mid-update) ->
 * [not paused: hud timers, fade] -> audio -> menus.frame (a card's gamepad
 * poll) -> render(activeCamera) -> debug -> input.endFrame. Nothing that tells time advances while paused.
 * A throw in the update phase skips the rest of that phase only (scenes.flush onward still runs); the
 * Loop catches it, logs it once and keeps ticking (the fault card after ~2 s of throwing frames).
 *
 * Pause, hidden tab and WebGL context loss go through PauseController.
 */
export class Game {
  readonly ctx: GameContext;
  readonly pause: PauseController;
  private loop: Loop;
  private debug: Debug;
  private autostart: boolean;

  /**
   * @param boot the LOADING screen; it stays up until the first scene has
   *   loaded and start() hides it.
   */
  constructor(
    canvas: HTMLCanvasElement,
    hudRoot: HTMLElement,
    private boot: HTMLElement | null = null,
  ) {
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
      ui: uiJson,
      tuning: tuningJson,
      sets: setsJson,
      scares: scaresJson,
      haunts: hauntsJson,
    } as unknown as GameContext['data'];

    const renderer = new PS1Renderer(canvas, settings.get('graphics'));
    const hud = new Hud(hudRoot, settings);
    hud.setSubtitleConfig(data.subtitles);
    hud.setText(data.ui.hud);
    renderer.onResize = (r) => hud.fit(r);
    // AUTO stepped a tier down (frames stayed slow at the render scale's floor): say so once, for a bug report
    renderer.onTierStep = (tier) => console.info(`[graphics] AUTO stepped down to ${tier}`);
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
      scares: new ScareSystem(),
      haunts: new HauntDirector(),
      suit: new SuitOverlay(),
      menus: new MenuSystem(),
      save: new SaveSystem(),
      // starts black: the first scene fades in
      fade: new Fade(renderer, 1),
      frameStats: new FrameStats(),
      systems: [],
    } as unknown as GameContext;
    ctx.activeCamera = ctx.player.camera;
    ctx.player.arms = new ViewArms(ctx);
    // key bindings, run mode and pad sensitivity apply from the title screen on (idempotent)
    ctx.input.attachSettings(settings, events);
    ctx.scenes = new SceneManager(ctx);
    ctx.systems = [ctx.triggers, ctx.interaction, ctx.dialogue, ctx.objectives, ctx.cutscenes, ctx.stealth, ctx.chase, ctx.scares, ctx.haunts, ctx.suit, ctx.menus, ctx.save];
    // a game:state handler's own setState is queued until every listener has heard this one
    ctx.setState = makeStateSetter(ctx, events);
    // the data validator is loaded only under DEV or ?debug (start()): the production bundle
    // never carries it (vite.config.ts validates the data at build time)
    ctx.validate = () => ['[data] validator not loaded (DEV or ?debug only)'];
    ctx.game = {
      toTitle: () => this.toTitle(),
      newGame: () => new Promise<void>((resolve) => this.begin(() => this.newGame(), resolve)),
      endScreen: () => this.endScreen(),
    };
    this.ctx = ctx;

    this.debug = new Debug(ctx);
    // A throwing frame is caught and logged by the Loop; ~2 s of frames in a row throwing shows the
    // fault card (ui.json hud.fault*) over the picture, and a good frame takes it away again.
    this.loop = new Loop((dt, t) => this.tick(dt, t), undefined, {
      maxFailures: 120,
      onFault: () => hud.setFault(true),
      onRecover: () => hud.setFault(false),
    });
    // ?bench (src/core/Bench.ts) runs like ?autostart: no title card, pointer lock or pause on a hidden tab
    this.autostart = params.has('autostart') || params.has('bench');

    // A scene that can't be shown: the dev server and ?debug fall back to the test room
    // (startScene); a production build never does. An unknown scene goes back to the title, a
    // chunk that fails to fetch twice (a new deploy under a player mid-session) or a scene that
    // throws while it is built shows the load-failure card with RELOAD (ui.json hud.loadFail*).
    ctx.scenes.devFallback = import.meta.env.DEV || this.debug.enabled;
    ctx.scenes.onMissing = () => void this.toTitle();
    ctx.scenes.onLoadFailed = () => this.loadFailed();
    // Vite reports a dynamic import's dependency that failed to preload; the import then
    // rejects and SceneManager retries it once before the card.
    window.addEventListener('vite:preloadError', (e) => console.warn('[game] a chunk failed to preload (a new deploy, or the connection dropped):', (e as Event & { payload?: unknown }).payload));

    this.pause = new PauseController({
      getState: () => ctx.state,
      setState: (s) => ctx.setState(s),
      onHold: (held, reason) => {
        if (held) ctx.audio.pause();
        else ctx.audio.resume();
        events.emit('game:paused', { paused: held, reason });
      },
      showPauseCard: (resume) => ctx.menus.showPause(resume),
      hideCard: () => ctx.menus.hide(),
      pointerLock: (on) => {
        if (on) ctx.input.requestPointerLock();
        else {
          ctx.input.exitPointerLock();
          hud.setLockHint(false);
        }
      },
      noSignal: (on) => hud.setNoSignal(on),
    });

    // settings -> renderer
    const applyVisual = () => {
      const s = settings.get('ps1Strength');
      renderer.strength = s;
      renderer.brightness = settings.get('brightness');
      renderer.calm = settings.get('reduceFlashing');
      // REDUCE FLASHING calms every screen's static too (its 15 Hz breathing, the tube surges)
      setStaticCalm(settings.get('reduceFlashing'));
    };
    applyVisual();
    // MONO AUDIO: setMono works before the AudioContext exists (it is created on the first unlock)
    ctx.audio.setMono(settings.get('monoAudio'));
    hud.setObjectivePinned(settings.get('objectiveShown'));
    events.on('settings:changed', ({ key }) => {
      if (key === 'monoAudio') ctx.audio.setMono(settings.get('monoAudio'));
      if (key === 'ps1Strength' || key === 'brightness') applyVisual();
      // GRAPHICS: the tier at once, the scene on screen re-synced under the menu (a recompile there, never in play)
      if (key === 'graphics') renderer.setGraphics(settings.get('graphics'), ctx.scenes.current?.scene ?? null, true);
      if (key === 'subtitleSize') hud.applySubtitleSize();
      if (key === 'reduceFlashing') {
        hud.applyAccessibility();
        applyVisual();
      }
      if (key === 'subtitleBackground') hud.applySubtitleBackground();
      // OBJECTIVE ON SCREEN (also the Objective key): the line pinned top-right, or shown only when it changes
      if (key === 'objectiveShown') hud.setObjectivePinned(settings.get('objectiveShown'));
      // SUBTITLES off takes every plate down now (DialogueSystem re-shows what still sounds when it comes back on)
      if (key === 'subtitles' && !settings.get('subtitles')) hud.clearSubtitles();
    });
    // A scene never leaves its compact caption band, its captions or its prompt behind in the next
    // one: a sound caption still running out at the cut (1.1's "[The door creaks open]") would
    // otherwise sit over the next scene's first sound. Lines are already down (DialogueSystem
    // stops both channels in onSceneExit); a text message on the phone stays (clearSubtitles).
    // Its post state (static, grade, ...) is reset by SceneManager.resetSceneState
    // (renderer.resetPost); the player's PS1 strength and brightness are re-applied here.
    // the dread hush (objective and non-essential hints faded, one caption at a time) in scares,
    // lunges and the chase; scene exit lets go of it (ui/hushDirector.ts)
    wireHush(events, hud);
    events.on('scene:exit', () => {
      hud.clearSubtitles();
      hud.setCaptionLow(false);
      hud.setPrompt(null);
      applyVisual();
    });

    // Title backdrop: a still key-art frame (scenes.json titleView) while the scene sits behind the
    // title card. Scene exit puts ctx.activeCamera back on the player (SceneManager.resetSceneState).
    events.on('scene:enter', () => this.showTitleView());
    // load hitches are measured per scene, from the frame its picture comes up (FrameStats)
    events.on('scene:enter', ({ id }) => ctx.frameStats.reset(id));
    document.addEventListener('visibilitychange', () => ctx.frameStats.interrupt());

    // Losing the pointer (Esc, alt-tab) pauses, in play and in cutscenes alike.
    ctx.input.onUnlock = () => this.pause.pause();

    // Hidden tab (Game is the one owner of this): hold audio and come back to
    // the pause card rather than mid-action (not under ?autostart, for tests).
    document.addEventListener('visibilitychange', () => this.pause.onHidden(document.hidden, !this.autostart));

    // WebGL context loss (driver reset, GPU switch): the game pauses where it
    // is behind NO SIGNAL, audio held. On restore it carries on from the same
    // frame: nothing is reloaded (Three re-uploads its resources itself), so
    // the player, triggers, dialogue and objective are exactly as they were.
    // The loop keeps running (menus, the HUD and the restore stay live); only
    // drawing stops while the context is gone.
    renderer.onContextLost = () => {
      console.warn('[game] WebGL context lost: paused behind NO SIGNAL until the browser restores it');
      this.pause.onContextLost();
      // the frames across the loss never count as visible hitches (FrameStats)
      ctx.frameStats.interrupt();
    };
    renderer.onContextRestored = () => {
      console.warn('[game] WebGL context restored: carrying on');
      this.pause.onContextRestored();
      // nor does the first frame back, which re-uploads every resource (like a scene's first fade-in frame)
      ctx.frameStats.interrupt();
    };

    // A refused pointer lock (Chrome refuses a re-lock within ~1 s of Esc, and
    // a key press that resumes is not a click): play goes on, and a hint says
    // a click brings the mouse back. Input retries the lock on that click.
    document.addEventListener('pointerlockerror', () => {
      if ((ctx.state === 'playing' || ctx.state === 'cutscene') && !this.autostart) hud.setLockHint(true);
    });
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement) hud.setLockHint(false);
    });

    if (import.meta.env.DEV || this.debug.enabled) (window as unknown as { __game: GameContext }).__game = ctx;
  }

  async start(): Promise<void> {
    const ctx = this.ctx;
    ctx.audio.init(ctx);
    for (const s of ctx.systems) await s.init?.(ctx);

    if (import.meta.env.DEV || this.debug.enabled) {
      try {
        const { validateData } = await import('../data/validate');
        const data = ctx.data;
        ctx.validate = () => validateData(data, sceneModuleNames());
      } catch (e) {
        console.warn('[data] the validator failed to load', e);
      }
      const problems = ctx.validate();
      if (problems.length) console.warn('[data] problems found:\n' + problems.join('\n'));
    }

    await ctx.assets.preload(['ui.logo']);
    ctx.setState('menu');
    this.loop.start();

    // Behind the title card: ?scene=<id> (a dev jump: PRESS START plays it
    // where it is), else under ?autostart the start scene (tests), else the
    // title backdrop (scenes.json titleBackdrop, else startScene), loaded as
    // a backdrop: PRESS START then starts a new game. An unknown id or one
    // without a scene file yet (e.g. ?scene=p1 before Phase 3) falls back to
    // the start scene. Never an auto-save: opening the page must not
    // overwrite the player's save.
    const params = new URLSearchParams(location.search);
    const start = ctx.data.scenes.startScene;
    const jump = params.get('scene');
    let first = jump ?? (this.autostart ? start : this.backdropId());
    // a production build never opens the test room by accident: a bad ?scene= shows the title
    let toTitle = false;
    if (!sceneLoader(ctx.data.scenes, first)) {
      const why = ctx.data.scenes.scenes[first] ? 'has no scene file yet' : 'is not in scenes.json';
      toTitle = !ctx.scenes.devFallback;
      if (toTitle) first = this.backdropId();
      else first = start;
      console.warn(`[game] ${jump ? `?scene=${jump}` : `"${jump ?? first}"`} ${why}; ${toTitle ? 'showing the title' : `starting in "${start}"`}`);
    }
    await ctx.scenes.goTo(first, { backdrop: toTitle || (!jump && !this.autostart) });
    // The first scene is up: LOADING… gives way to the title card.
    if (this.boot) this.boot.hidden = true;
    if (ctx.hud.loadFailed) return; // the first scene could not load: its card is up

    if (this.autostart && !toTitle) {
      // Used by automated tests: no click, no pointer lock.
      this.pause.startPlay('playing');
      // ?bench: the performance pass over every built scene (docs/perf-log.md)
      if (params.has('bench')) ctx.systems.push(new Bench(ctx));
    } else this.showTitle();
  }

  /** Title card: PRESS START, or CONTINUE / NEW GAME when there is a save. */
  /** Bumped whenever the title card takes over: a begin() still loading when it does never starts play. */
  private flowGen = 0;

  private showTitle(): void {
    this.flowGen++;
    this.ctx.setState('menu');
    const ctx = this.ctx;
    const save = ctx.save.load();
    ctx.menus.showStart({
      hasSave: !!save,
      // PRESS START starts the game (the first scene of the demo; the start scene until one
      // has a file). Only a ?scene= dev jump, which is not a backdrop, is played where it is.
      onStart: () => (ctx.scenes.entry?.backdrop === false ? this.begin() : this.begin(() => this.newGame())),
      onContinue: () => this.begin(() => ctx.save.restore(save)),
      onNewGame: () => this.begin(() => this.newGame()),
    });
  }

  /** The still camera of the title backdrop (scenes.json titleView). */
  private readonly titleCamera = new PerspectiveCamera(50, 4 / 3, 0.05, 60);

  /**
   * A scene entered as the title backdrop with a titleView: its still camera
   * frames the shot. Only the scene's own updateBackdrop runs behind the card
   * (rain, a flicker): the figure stands too still under its tube.
   */
  private showTitleView(): void {
    const ctx = this.ctx;
    const view = ctx.scenes.entry?.backdrop ? ctx.scenes.current?.def.titleView : undefined;
    if (!view) return;
    const cam = this.titleCamera;
    cam.fov = view.fov ?? 50;
    cam.updateProjectionMatrix();
    cam.position.set(view.pos[0], view.pos[1], view.pos[2]);
    cam.lookAt(view.look[0], view.look[1], view.look[2]);
    cam.updateMatrixWorld(true);
    ctx.activeCamera = cam;
  }

  /** The title backdrop scene: scenes.json titleBackdrop if it has a file, else startScene. */
  private backdropId(): string {
    const s = this.ctx.data.scenes;
    return s.titleBackdrop && this.ctx.scenes.has(s.titleBackdrop) ? s.titleBackdrop : s.startScene;
  }

  /** The scene the title's CONTINUE (the save's) or PRESS START (the first) would load: SceneManager.idle's prefetch. */
  private readonly titleNext = (): string | null => this.ctx.save.load()?.scene ?? this.firstSceneId();

  /** First scene of the demo: the first of scenes.json "order" that has a file, else startScene. */
  firstSceneId(): string {
    const ctx = this.ctx;
    return ctx.data.scenes.order.find((id) => ctx.scenes.has(id)) ?? ctx.data.scenes.startScene;
  }

  /** Forget the save and the flags; go to the first scene of the demo (a fresh entry, never the backdrop). */
  private async newGame(): Promise<void> {
    const ctx = this.ctx;
    ctx.save.clear();
    ctx.flags.clear();
    await ctx.scenes.goTo(this.firstSceneId(), { autosave: true });
  }

  /**
   * SceneManager.onLoadFailed (production): a scene could not be fetched or built. Play stops
   * (state menu, mouse free, no pause card, every line and the phone down), the screen stays
   * black and the load-failure card offers RELOAD (click, Enter / Space on the focused button,
   * or the pad's A / Start: endOfFrame). The save is the scene's own when the fetch failed on
   * a player-started entry (SceneManager), so RELOAD then CONTINUE lands where the player was going.
   */
  private loadFailed(): void {
    const ctx = this.ctx;
    this.flowGen++; // a begin() still loading must not start play
    ctx.menus.hide();
    ctx.dialogue.stop();
    ctx.hud.hidePhone();
    ctx.hud.clearSubtitles();
    ctx.hud.setPrompt(null);
    ctx.hud.setLockHint(false);
    this.pause.toMenu();
    if (this.boot) this.boot.hidden = true;
    ctx.hud.setLoadFailed(true, () => location.reload());
  }

  /** GameFlow.endScreen: see GameFlow. */
  private endScreen(): void {
    const ctx = this.ctx;
    this.flowGen++;
    ctx.save.complete();
    ctx.dialogue.stop();
    ctx.hud.hidePhone();
    ctx.hud.setPrompt(null);
    this.pause.toMenu();
    ctx.menus.showEnd({
      links: ctx.data.links,
      noticed: ctx.haunts.tally(),
      onPlayAgain: () => void ctx.game.newGame(),
      onMainMenu: () => void ctx.game.toTitle(),
    });
  }

  /** In flight: a second QUIT TO TITLE while the first is fading is ignored. */
  private quitting: Promise<void> | null = null;

  /** GameFlow.toTitle: see GameFlow. */
  private toTitle(): Promise<void> {
    if (this.quitting) return this.quitting;
    const ctx = this.ctx;
    const run = async () => {
      this.flowGen++; // a begin() still loading must not start play behind the title
      ctx.menus.hide();
      ctx.dialogue.stop();
      ctx.hud.hidePhone();
      ctx.hud.clearSubtitles();
      ctx.hud.setPrompt(null);
      // out of play: no pause card, audio released, mouse free; state 'menu' (nothing updates)
      this.pause.toMenu();
      // a change still on its way (a door walked through, a load in flight) never enters or saves
      ctx.scenes.cancel();
      try {
        await ctx.scenes.goTo(this.backdropId(), { backdrop: true });
      } catch (e) {
        console.error('[game] could not load the title backdrop:', e);
      }
      ctx.hud.clearObjective();
      this.showTitle();
    };
    this.quitting = run().finally(() => (this.quitting = null));
    return this.quitting;
  }

  /**
   * Leave the title card for play. The audio unlock and the pointer lock are
   * asked for in the same click / key press (browsers require a gesture);
   * `load` (Continue, New Game) runs before play starts; `started` is called
   * once play has started.
   */
  private begin(load?: () => Promise<unknown>, started?: () => void): void {
    const ctx = this.ctx;
    void ctx.audio.unlock();
    ctx.menus.hide();
    ctx.input.requestPointerLock();
    const gen = ++this.flowGen;
    const play = () => {
      if (gen !== this.flowGen) return void started?.(); // the title took over while loading (QUIT TO TITLE): settle, don't play
      this.pause.startPlay('playing');
      // The lock asked for with the click may be gone by now (Esc or alt-tab while
      // CONTINUE / NEW GAME loaded: onUnlock's pause does nothing on the title, and a
      // refusal then fell in state menu): play starts with the hint, a click re-locks.
      if (!this.autostart && ctx.input.lockMissing) ctx.hud.setLockHint(true);
      ctx.objectives.show();
      started?.();
    };
    if (load) void load().then(play, (e) => {
      console.error('[game] could not start:', e);
      play();
    });
    else play();
  }

  private tick(dt: number, time: number): void {
    const ctx = this.ctx;
    const scenes = ctx.scenes;
    ctx.input.poll();

    if ((ctx.state === 'playing' || ctx.state === 'cutscene') && ctx.input.wasPressed('pause') && !this.pause.swallowPause) this.pause.pause();
    this.pause.swallowPause = false;

    const live = ctx.state === 'playing' || ctx.state === 'cutscene';
    // A scene change in flight (requested, fading out, loading): the old scene is over and nothing updates it.
    // try/finally: a throwing scene or system skips the rest of the update phase only; the frame still
    // flushes, fades, mixes, draws and ends (the Loop catches and logs the error once and keeps going).
    try {
      if (live && scenes.current && !scenes.changePending) {
        scenes.update(dt);
        ctx.player.update(dt, ctx);
        ctx.player.arms.update(dt);
        const systems = ctx.systems;
        for (let i = 0; i < systems.length && !scenes.changePending; i++) systems[i].update?.(dt, ctx);
      } else if (ctx.state === 'menu' && scenes.current && scenes.entry?.backdrop && !scenes.changePending) {
        // the title card's key art keeps a little life (rain, a tube's flicker): the scene only, no player or systems
        scenes.current.updateBackdrop?.(dt, ctx);
        // the title is quiet time too: fetch ahead what CONTINUE / PRESS START would load
        scenes.idle(dt, this.titleNext);
      }
    } finally {
      this.endOfFrame(dt, time);
    }
  }

  /** Everything after the update phase (see tick): runs even if the update phase threw. */
  private endOfFrame(dt: number, time: number): void {
    const ctx = this.ctx;
    try {
      // a scene change requested during the update phase starts now, between frames' work
      ctx.scenes.flush();
      // subtitles / objective / call timer / fades run on game time: frozen while paused
      if (ctx.state !== 'paused') {
        ctx.hud.update(dt);
        ctx.fade.update(dt);
        // the bars: on the cut into a cutscene's shot, eased open once she has her eyes back; closing
        // slowly as a call at home connects, open when the line goes
        ctx.renderer.setBars('cutscene', ctx.activeCamera === ctx.cutscenes.camera, ctx.activeCamera === ctx.cutscenes.camera ? 0 : 0.9);
        ctx.renderer.setBars('call', ctx.scenes.current?.def?.framedCalls === true && ctx.hud.phone === 'connected', 1.4);
        ctx.renderer.stepBars(dt);
      }
      ctx.audio.update(dt, ctx);

      // menu cards poll the gamepad here (the loop runs in every state: one rAF chain)
      ctx.menus.frame();
      // the load-failure card's RELOAD from the pad (A) or the interact key; the button takes clicks, Enter and Space
      if (ctx.hud.loadFailed && ctx.input.wasPressed('interact')) location.reload();

      const scene = ctx.scenes.current;
      if (scene && !ctx.renderer.contextLost) {
        // the frame's draw count starts here: a scene's extra passes in beforeRender count with the scene's own
        ctx.renderer.beginFrame();
        // both cameras take the picture's shape first: culling and "is it in view" read their frustums
        ctx.renderer.fitCamera(ctx.player.camera);
        ctx.renderer.fitCamera(ctx.activeCamera);
        // view-dependent work on the camera pose this frame draws (the player and cutscenes have moved it)
        scene.beforeRender?.(ctx);
        ctx.player.arms.beforeRender();
        ctx.renderer.render(scene.scene, ctx.activeCamera, time);
      }
      // a frame counts as visible only with a live picture on screen (FrameStats: hitches after the fade-in)
      const st = ctx.state;
      ctx.frameStats.sample(
        this.loop.rawDt,
        (st === 'playing' || st === 'cutscene') && !!scene && !ctx.renderer.contextLost && ctx.fade.level < 1 && !document.hidden,
      );
      this.debug.update(dt, this.loop.fps, this.loop.rawDt);
    } finally {
      // this frame's presses never leak into the next, whatever threw
      ctx.input.endFrame();
    }
  }
}
