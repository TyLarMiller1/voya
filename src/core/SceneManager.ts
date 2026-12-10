import type * as THREE from 'three';
import type { GameContext } from './Game';
import type { GameScene } from './BaseScene';
import { sceneLoader } from '../scenes';
import { DEFAULT_TUNING } from '../player/PlayerController';
import { ARMS_RIGS, type ArmsRig } from '../player/ViewArms';
import { ScenePrefetcher, planPrefetch } from '../assets/prefetch';

/** Seconds of the fade to black before a scene change, and of the fade in after it. */
export const SCENE_FADE = { out: 0.6, in: 0.8 };

export interface GoToOptions {
  /** Spawn id in scenes.json (default "default"). */
  spawn?: string;
  /**
   * Write the auto-save once the scene is up. Only player-started entries
   * pass it (a trigger's "scene" action, New Game, a cutscene's scene cut):
   * loading the page, the title backdrop, ?scene= and context restores never
   * touch the save.
   */
  autosave?: boolean;
  /** Checkpoint id being restarted from (a save's checkpoint); scenes read it from `entry`. */
  checkpoint?: string;
  /** Objective to restore (from a save) instead of the scene's own; null = none. */
  objective?: string | null;
  /** Entered from a save (Continue, restart at a checkpoint): SceneEntry.restored. */
  restored?: boolean;
  /**
   * Trigger ids that had already fired when the checkpoint was saved
   * (SaveData.fired). TriggerSystem marks them fired on entry, so a chase
   * restart never replays a once / timer trigger. Only with `restored`.
   */
  fired?: readonly string[];
  /**
   * Loaded as the title card's backdrop (Game: scenes.json titleBackdrop,
   * else startScene): SceneEntry.backdrop. A scene can keep its scripted
   * events quiet behind the menu. PRESS START never plays a backdrop: it
   * starts a new game.
   */
  backdrop?: boolean;
  /**
   * Seconds to fade out; 0 = hard cut. Default: the current scene's
   * scenes.json `fadeOut`, else SCENE_FADE.out (0 from an empty screen).
   */
  fadeOut?: number;
  /**
   * Seconds to fade in once the scene is up; 0 = hard cut in. Default: the
   * new scene's scenes.json `fadeIn`, else SCENE_FADE.in. Ignored when the
   * scene took the fade over in enter() (see SceneManager: starting black).
   */
  fadeIn?: number;
}

/** How the current scene was entered (scenes read it in enter(), e.g. a chase restarting at a checkpoint). */
export interface SceneEntry {
  id: string;
  spawn: string;
  checkpoint: string | null;
  /** True when entered from a save (Continue, restart at checkpoint). */
  restored: boolean;
  /** Triggers already fired at the checkpoint (empty unless restored from one). */
  fired: readonly string[];
  /** True when loaded as the title backdrop (behind the title card, not played). */
  backdrop: boolean;
}

type SceneModuleLike = { default: new (ctx: GameContext) => GameScene };

interface SceneRequest {
  id: string;
  opts: GoToOptions;
}

/**
 * Loads one scene at a time (each scene file is its own chunk), preloads the
 * scene's declared `assets`, runs enter/exit hooks on every system, fades
 * out and in on game time (ctx.fade), and auto-saves player-started entries.
 *
 * Two ways in:
 *  - goTo(id, opts): starts now. For code outside the frame's update phase
 *    (boot, menus, Continue / New Game).
 *  - request(id, opts): gameplay (trigger and cutscene "scene" actions, scene
 *    code). Deferred to the end of the frame (Game calls flush()): the scene
 *    is never exited in the middle of a trigger loop or a system update, and
 *    from the moment a change is pending no further trigger of the old scene
 *    fires and no system updates (changePending).
 *
 * - A goTo() that arrives while a scene is loading is not dropped: the latest
 *   one is kept and runs as soon as the current load finishes.
 * - A scene's chunk that fails to fetch is fetched once more (a network blip)
 *   before anything else happens (loadModule).
 * - A scene that is unknown, has no module yet, or fails to load never leaves
 *   a silent black screen. With `devFallback` (dev server or `?debug`) the
 *   error is logged, the fade is lifted and the game falls back to
 *   scenes.json `startScene` (the test room). In a production build the
 *   player never lands in the test room: an unknown scene / one without a
 *   file calls `onMissing` (Game: back to the title), a scene that fails to
 *   fetch or build calls `onLoadFailed` (Game: the load-failure card with
 *   RELOAD, over black). The usual cause is a new deploy replacing the hashed
 *   chunks under a player mid-session, so a failed fetch of a player-started
 *   entry (`autosave`) writes the save for the scene it was going to first:
 *   RELOAD, then CONTINUE, lands exactly there. A scene that loaded but threw
 *   while building is not saved (CONTINUE would only fail again).
 *
 * Fades: out over `fadeOut` (option > old scene's scenes.json `fadeOut` >
 * SCENE_FADE.out), in over `fadeIn` (option > new scene's `fadeIn` >
 * SCENE_FADE.in); 0 is a hard cut. Starting black: the fade-in only runs if
 * nothing touched ctx.fade during enter(), the systems' onSceneEnter and the
 * scene:enter handlers. A scene that calls `ctx.fade.cut(1)` there stays
 * black until it fades in itself (`ctx.fade.to(0, s)`); one that calls
 * `ctx.fade.to(0, 3)` gets its own slow fade-in.
 *
 * Scene-scoped engine state never leaks into the next scene: exitCurrent()
 * puts back ctx.activeCamera (player camera), player.controlsCamera,
 * player.tuning (DEFAULT_TUNING), every input lock released with move/look
 * scale 1, the renderer's post state (renderer.resetPost: static, grade,
 * desaturate, tape damage...), and the objective is cleared
 * (ObjectiveSystem). See resetSceneState().
 *
 * Scene lifetime: exitCurrent() retires the old scene (BaseScene.alive false,
 * BaseScene.signal aborted, pending BaseScene.wait() resolve false) and drops
 * every pending ctx.fade.hold (resolves false), so a scene script's async
 * continuation can tell its scene is gone. request() and flush() also drop
 * any change asked for outside play (state not playing / cutscene / paused).
 *
 * Asset release: once the new scene has entered (before its shaders compile),
 * releaseAssets() frees every cached file model/texture the old scene loaded that
 * the new scene neither declares nor references, nor the title backdrop declares
 * (AssetManager.release). A return visit loads them again, so GPU memory is flat
 * across scene changes instead of growing with every scene played.
 */
export class SceneManager {
  current: GameScene | null = null;
  /** How the current scene was entered. */
  entry: SceneEntry | null = null;
  private loading = false;
  private pending: SceneRequest | null = null;
  private requested: SceneRequest | null = null;
  private requestWaiters: (() => void)[] = [];
  private busy: Promise<void> = Promise.resolve();
  /** Bumped by cancel(): a load started under an older value stops before it enters its scene. */
  private cancelGen = 0;
  /**
   * True: a scene that can't be shown falls back to scenes.json `startScene` (the dev server,
   * `?debug`, unit tests). False (Game, production build): `onMissing` / `onLoadFailed`.
   */
  devFallback = true;
  /** Production: the scene asked for is unknown or has no file, and nothing is on screen. Fire-and-forget. */
  onMissing: ((id: string, why: string) => void) | null = null;
  /**
   * Production: the scene could not be fetched (twice: `fetchFailed`) or threw while it was
   * built. The screen is black and no scene is current. Fire-and-forget.
   */
  onLoadFailed: ((id: string, info: { fetchFailed: boolean; error: unknown }) => void) | null = null;
  /** Seconds between the failed fetch of a scene's chunk and the one retry. */
  static readonly RETRY_DELAY = 0.4;

  /**
   * Seconds of quiet (the scene up, its fade-in done, no change pending) before the next scene
   * is fetched ahead (assets/prefetch.ts: its chunk and its files' bytes into the HTTP cache).
   */
  static readonly PREFETCH_IDLE = 4;
  /** Quiet time counted toward PREFETCH_IDLE (game time; reset on every scene change). */
  private prefetchClock = 0;
  /** The scene the prefetch was started for from this scene (or the title), so it runs once. */
  private prefetchedFrom: string | null = null;
  private prefetcher: ScenePrefetcher | null = null;
  /** Bound once (idle() is called every frame: no closure per frame). */
  private readonly nextOfCurrent = (): string | null => (this.current ? this.nextInOrder(this.current.id) : null);

  constructor(private ctx: GameContext) {}

  /**
   * Count quiet time and, once there has been PREFETCH_IDLE of it, prefetch the scene `target()`
   * names (once per scene entered). update() calls it while playing with the next scene in
   * order; Game calls it on the title with the scene PRESS START / CONTINUE would load.
   * Allocation-free until it fires.
   */
  idle(dt: number, target: () => string | null = this.nextOfCurrent): void {
    const cur = this.current;
    if (!cur || this.changePending || this.prefetchedFrom === cur.id) return;
    if (!this.ctx.fade || this.ctx.fade.level > 0) {
      this.prefetchClock = 0;
      return;
    }
    this.prefetchClock += dt;
    if (this.prefetchClock < SceneManager.PREFETCH_IDLE) return;
    this.prefetchedFrom = cur.id;
    const next = target();
    if (next && next !== cur.id) void this.prefetch(next);
  }

  /** The prefetch in flight or done (tests, the smoke check): its scene and its counters. */
  get prefetchState(): { scene: string | null; fetched: number; bytes: number; idle: boolean } | null {
    const p = this.prefetcher;
    return p ? { scene: p.scene, fetched: p.fetched, bytes: p.bytes, idle: p.idle } : null;
  }

  /**
   * Fetch scene `id` ahead: import its chunk (the browser keeps the module: the real load's
   * import() resolves at once), build the scene object only to read its `assets` list (a scene's
   * constructor makes no GPU resource and starts nothing; it is dropped unentered), then the
   * planned files' bytes (planPrefetch / ScenePrefetcher: one scene at a time, low priority,
   * nothing decoded or uploaded). Never throws.
   */
  async prefetch(id: string): Promise<void> {
    const ctx = this.ctx;
    const assets = ctx.assets;
    const loader = sceneLoader(ctx.data.scenes, id);
    if (!loader || typeof fetch !== 'function' || !assets?.manifest || this.prefetcher?.scene === id) return;
    try {
      const mod = await loader();
      if (this.loading) return; // a scene is loading now: its own requests go first
      const probe = new mod.default(ctx);
      const ids = probe.assets ?? [];
      const items = planPrefetch(ids, assets.manifest, (src) => assets.url(src), (a) => assets.isLoaded(a));
      this.prefetcher ??= new ScenePrefetcher((u, init) => fetch(u, init), 2, (u) => assets.hasSharedTexture(u));
      this.prefetcher.start(id, items);
      if (import.meta.env?.DEV) console.debug(`[scenes] prefetching "${id}": ${items.length} files`);
    } catch (e) {
      console.warn(`[scenes] prefetch of "${id}" failed (the scene loads as usual):`, e);
    }
  }

  /** True if the id is in scenes.json and has a scene file. */
  has(id: string): boolean {
    return !!sceneLoader(this.ctx.data.scenes, id);
  }

  /**
   * The scene after `id` in scenes.json "order" that has a file (scenes not built yet are
   * skipped, e.g. 1_2 -> 1_4 until 1_3 exists); null at the end of the order or for an id
   * not in it. Scenes advance with `this.requestScene(this.ctx.scenes.nextInOrder(this.id) ?? 'end')`.
   */
  nextInOrder(id: string): string | null {
    const order = this.ctx.data.scenes.order;
    const i = order.indexOf(id);
    if (i < 0) return null;
    for (let k = i + 1; k < order.length; k++) if (this.has(order[k])) return order[k];
    return null;
  }

  get isLoading(): boolean {
    return this.loading;
  }

  /**
   * True from the moment a scene change is requested until the next scene is
   * up (fade-out and loading included): the old scene is finished, so Game
   * stops updating it and TriggerSystem stops firing its triggers.
   */
  get changePending(): boolean {
    return this.requested !== null || this.loading;
  }

  /**
   * True while gameplay owns the scene (state playing, cutscene or paused):
   * the only states in which request() / flush() accept a change. On the
   * title card (state 'menu'), while booting or during QUIT TO TITLE the
   * title flow owns the scene, and a request can only be a stale
   * continuation of a scene that already ended (a `fade.hold(...).then`, a
   * `dialogue.play(...).then` resolved by the quit's stop()).
   */
  private get acceptsRequests(): boolean {
    const s = this.ctx.state;
    return s === 'playing' || s === 'cutscene' || s === 'paused';
  }

  /**
   * Queue a scene change for the end of this frame (gameplay code). Resolves
   * once that scene is up, or at once if the request is dropped: outside
   * play (see acceptsRequests) it is ignored with a warning, so a scene
   * script's late continuation can never load (or auto-save) a scene behind
   * the title card. Scene code should prefer BaseScene.requestScene, which
   * also drops requests from a scene that has already exited.
   */
  request(id: string, opts: GoToOptions = {}): Promise<void> {
    if (!this.acceptsRequests) {
      console.warn(`[scenes] request for "${id}" ignored in state "${this.ctx.state}" (a stale continuation of an ended scene?)`);
      return Promise.resolve();
    }
    if (this.requested && this.requested.id !== id) console.warn(`[scenes] "${this.requested.id}" replaced by "${id}" in the same frame`);
    this.requested = { id, opts };
    return new Promise((r) => this.requestWaiters.push(r));
  }

  /**
   * Drop every scene change not yet entered: the request waiting for the end
   * of the frame (its promise resolves), the goTo queued behind a load, and
   * the load in flight, which stops before its scene enters (no enter hooks,
   * no auto-save). The screen stays as it is (possibly black); call goTo next.
   * QUIT TO TITLE uses it so a door walked through a moment earlier never
   * loads (and saves) before the title backdrop.
   */
  cancel(): void {
    this.cancelGen++;
    this.pending = null;
    if (this.requested) {
      this.requested = null;
      const waiters = this.requestWaiters;
      this.requestWaiters = [];
      waiters.forEach((w) => w());
    }
  }

  /** Start the requested change, if any. Game calls this once per frame, after the update phase. */
  flush(): void {
    const r = this.requested;
    if (!r) return;
    this.requested = null;
    const waiters = this.requestWaiters;
    this.requestWaiters = [];
    if (!this.acceptsRequests) {
      // play ended between the request and the end of the frame (the title flow took over)
      console.warn(`[scenes] request for "${r.id}" dropped: state is "${this.ctx.state}"`);
      waiters.forEach((w) => w());
      return;
    }
    void this.goTo(r.id, r.opts)
      .catch((e) => console.error(`[scenes] change to "${r.id}" failed:`, e))
      .then(() => waiters.forEach((w) => w()));
  }

  /**
   * Go to a scene now. Resolves when the queue of requested scenes has
   * settled (so `await goTo(a)` during another load waits for `a` too).
   * The fade-in continues after it resolves.
   */
  goTo(id: string, opts: GoToOptions | string = {}): Promise<void> {
    const o = typeof opts === 'string' ? { spawn: opts } : opts;
    if (this.loading) {
      if (this.pending) console.warn(`[scenes] "${this.pending.id}" replaced by "${id}" before it loaded`);
      this.pending = { id, opts: o };
      return this.busy;
    }
    this.loading = true;
    this.busy = this.drain({ id, opts: o });
    return this.busy;
  }

  private async drain(first: SceneRequest): Promise<void> {
    try {
      let next: SceneRequest | null = first;
      while (next) {
        this.pending = null;
        try {
          await this.load(next.id, next.opts, true);
        } catch (e) {
          console.error(`[scenes] could not change to "${next.id}":`, e);
          if (!this.current) this.ctx.fade.cut(0);
        }
        next = this.pending;
      }
    } finally {
      this.loading = false;
    }
  }

  private async load(id: string, opts: GoToOptions, allowFallback: boolean): Promise<void> {
    const ctx = this.ctx;
    // the prefetch: this scene's requests in flight finish (the load wants them), the rest is
    // the load's own now; another scene's prefetch is dropped (at most one scene ahead)
    if (this.prefetcher?.scene === id) this.prefetcher.stopQueue();
    else this.prefetcher?.cancel();
    this.prefetchClock = 0;
    this.prefetchedFrom = null;
    const start = ctx.data.scenes.startScene;
    const fallback = async (why: string, failure?: { fetchFailed: boolean; error: unknown }): Promise<void> => {
      if (this.devFallback) {
        if (allowFallback && id !== start) {
          console.warn(`[scenes] ${why}; going to "${start}" instead`);
          return this.load(start, {}, false);
        }
        console.warn(`[scenes] ${why}`);
        ctx.fade.cut(0);
        return;
      }
      // production: never the test room
      if (failure && this.onLoadFailed) {
        console.warn(`[scenes] ${why}; showing the load-failure card`);
        if (failure.fetchFailed && opts.autosave) ctx.save.write({ scene: id, spawn: opts.spawn });
        ctx.fade.cut(1);
        this.onLoadFailed(id, failure);
        return;
      }
      if (!failure && this.onMissing) {
        console.warn(`[scenes] ${why}; back to the title`);
        this.onMissing(id, why);
        return;
      }
      console.warn(`[scenes] ${why}`);
      ctx.fade.cut(0);
    };

    const loader = sceneLoader(ctx.data.scenes, id);
    if (!loader) {
      const why = ctx.data.scenes.scenes[id] ? `scene "${id}" has no scene file yet` : `unknown scene "${id}"`;
      // keep playing the current scene if there is one being played; an empty screen, or the
      // title backdrop (CONTINUE / a request from the title flow: Game.begin is about to start
      // play in it, and the title street is not a place to play: no floor), takes
      // the fallback (production: onMissing, back to the title)
      if (this.current && !this.entry?.backdrop) {
        console.warn(`[scenes] ${why}; staying in "${this.current.id}"`);
        return;
      }
      return fallback(why);
    }

    const gen = this.cancelGen;
    const fadeOut = opts.fadeOut ?? (this.current ? (this.current.def.fadeOut ?? SCENE_FADE.out) : 0);
    if (this.current && fadeOut > 0) await ctx.fade.to(1, fadeOut);
    else ctx.fade.cut(1);
    if (gen !== this.cancelGen) return; // cancelled during the fade-out: the next goTo takes it from here
    this.exitCurrent();
    // solid for the new scene's entry, even if something cut into the fade-out
    if (ctx.fade.level !== 1) ctx.fade.cut(1);
    const fadeMark = ctx.fade.changes;
    let scene: GameScene | null = null;
    let fetched = false;
    try {
      const mod = await this.loadModule(id, loader);
      fetched = true;
      scene = new mod.default(ctx);
      this.declared.set(id, scene.assets ?? []);
      if (scene.assets?.length) await ctx.assets.preload([...scene.assets]);
      // what the systems need decoded before the scene's first frame (DialogueSystem: its voice lines)
      for (const s of ctx.systems) {
        const extra = s.sceneAssets?.(id, ctx);
        if (extra?.length) await ctx.assets.preload(extra).catch((e) => console.warn(`[scenes] ${id}: a system's assets failed to load:`, e));
      }
      await scene.load(ctx);
      if (gen !== this.cancelGen) {
        // cancelled while loading: never entered, never saved
        scene.dispose();
        return;
      }
      const spawn = opts.spawn ?? 'default';
      this.current = scene;
      this.entry = {
        id,
        spawn,
        checkpoint: opts.checkpoint ?? null,
        restored: !!opts.restored,
        fired: opts.restored && opts.fired ? opts.fired : [],
        backdrop: !!opts.backdrop,
      };
      // the scene's room (scenes.json roomTone / reverb) before its enter(), which may override it
      ctx.audio?.enterSceneAudio(scene.def);
      // systems take the scene's row (its suit, its triggers, its scare scope) before enter(), so a
      // restore that sets their state in enter() (the suit already on at a checkpoint) is not reset after it
      // the adult arms the scene wears (scenes.json armsRig): before enter() and the warm-up
      ctx.player?.arms?.wear?.(scene.def?.armsRig);
      for (const s of ctx.systems) s.prepareScene?.(scene, ctx);
      scene.enter(ctx, spawn);
      for (const s of ctx.systems) s.onSceneEnter?.(scene, ctx);
      if (opts.objective !== undefined) ctx.objectives.restore(opts.objective);
      ctx.events.emit('scene:enter', { id });
      if (opts.autosave) ctx.save.write({ scene: id, spawn: opts.spawn });
      // the old scene's file assets go, unless this scene or the title backdrop lists them or
      // anything in this scene still uses them (the cache grew with the demo)
      this.releaseAssets(scene);
      // the scene's sky lift (its environment's ambient) and who casts / receives shadows, before the warm-up
      ctx.renderer?.enterScene?.(scene.scene, scene.def?.environment ?? null);
      // warm the GPU while the screen is still black: programs, textures, buffers (Renderer.warm)
      this.warm(scene);
      // Fade in only if nobody took the fade over on entry (a scene that starts black, or fades in its own way).
      if (ctx.fade.changes === fadeMark) void ctx.fade.to(0, opts.fadeIn ?? scene.def.fadeIn ?? SCENE_FADE.in);
    } catch (e) {
      console.error(`[scenes] could not load "${id}":`, e);
      if (scene) {
        try {
          if (this.current === scene) this.exitCurrent();
          else scene.dispose();
        } catch {
          /* half-built scene */
        }
      }
      this.current = null;
      this.entry = null;
      return fallback(`scene "${id}" failed to load`, { fetchFailed: !fetched, error: e });
    }
  }

  /**
   * The scene's chunk, fetched once more after a failure (RETRY_DELAY later; a dropped
   * connection or a CDN hiccup). A second failure throws: the caller shows the failure. The
   * delay is real time on purpose: the screen is black and nothing plays while a scene loads.
   */
  private async loadModule(id: string, loader: () => Promise<SceneModuleLike>): Promise<SceneModuleLike> {
    try {
      return await loader();
    } catch (e) {
      console.warn(`[scenes] fetching "${id}" failed; trying once more:`, e);
      await new Promise((r) => setTimeout(r, SceneManager.RETRY_DELAY * 1000));
      return loader();
    }
  }

  /**
   * Pre-compile and upload the entered scene while the picture is fully black (fade level 1:
   * load() cut it there before exitCurrent), so the fade-in never stalls on GL work. The
   * scene-change fade-in starts only after this returns; a scene that starts its own fade
   * in enter() has had no frame yet (this runs in the same task as enter()), and the long
   * frame that follows is clamped by the Loop to 50 ms of game time, at full black or
   * within the first 6 % of a fade. Never throws: a failed warm-up only costs the hitch.
   * Unreal: the level's loading screen holds until PSO precaching and texture streaming
   * report ready.
   */
  private warm(scene: GameScene): void {
    const r = this.ctx.renderer;
    if (typeof r?.warm !== 'function') return; // a stand-in renderer (unit tests)
    try {
      const ms = r.warm(scene.scene, this.ctx.activeCamera);
      if (import.meta.env?.DEV) console.debug(`[scenes] warmed "${scene.id}" in ${ms.toFixed(0)} ms`);
    } catch (e) {
      console.error(`[scenes] warm-up of "${scene.id}" failed:`, e);
    }
    this.warmArms(scene);
    // the scene's own render targets (an extra pass: a mirror, a lens): allocated now, never on the beat
    const targets = scene.renderTargets?.() ?? [];
    if (targets.length && typeof r.warmTargets === 'function') {
      try {
        r.warmTargets(targets);
      } catch (e) {
        console.error(`[scenes] render-target warm-up of "${scene.id}" failed:`, e);
      }
    }
  }

  /**
   * The first-person arms the scene lists (`model.arms.*` in its `assets`, loaded from a real
   * file) are drawn in the overlay pass (ViewArms), a scene of their own with its own light
   * set: warm them there too (Renderer.warmOverlay), on throwaway clones whose skeletons are
   * freed right after, so the first reach (P.1's TV, 1.1's locks, 1.2's phone) never hitches;
   * then the scene's own graph for the same pass (Renderer.warmHeld), so the props the hands
   * take (P.1's TV, 1.1's suit, 1.2's screen) don't compile when they reach them.
   */
  private warmArms(scene: GameScene): void {
    const ctx = this.ctx;
    const r = ctx.renderer;
    const arms = ctx.player?.arms;
    const assets = ctx.assets;
    if (typeof r?.warmOverlay !== 'function' || !arms?.overlay || typeof assets?.getModel !== 'function') return;
    const ids = (scene.assets ?? []).filter((id) => id.startsWith('model.arms.') && assets.isLoaded(id) && !assets.isPlaceholder(id));
    if (!ids.length) return;
    const models = ids.map((id) => assets.getModel(id));
    try {
      const ms = r.warmOverlay(models, arms.overlay, scene.scene.fog, ctx.player.camera);
      if (import.meta.env?.DEV) console.debug(`[scenes] warmed the arms (${ids.join(', ')}) in ${ms.toFixed(0)} ms`);
    } catch (e) {
      console.error(`[scenes] arms warm-up of "${scene.id}" failed:`, e);
    } finally {
      for (let i = 0; i < models.length; i++) {
        models[i].traverse((o) => {
          const sk = o as THREE.SkinnedMesh;
          if (sk.isSkinnedMesh) sk.skeleton?.dispose();
        });
      }
    }
    // what the hands will hold (ViewArms.attach moves a prop into the overlay with its
    // materials): the scene's heldProps(), else its whole graph, drawn once in the overlay's
    // light set too (Renderer.warmHeld)
    if (typeof r.warmHeld !== 'function') return;
    // the rig itself (ViewArms.prepare: the model the first show() uses, so its skeleton's bone
    // texture is uploaded now), wearing for the pass any material the scene puts on its parts later
    const rigId = (Object.keys(ARMS_RIGS) as ArmsRig[]).find((k) => ids.includes(ARMS_RIGS[k].asset));
    const rig = rigId && typeof arms.prepare === 'function' ? arms.prepare(rigId) : null;
    const swapped: { mesh: THREE.Mesh; was: THREE.Material | THREE.Material[] }[] = [];
    try {
      if (rig) {
        const extra = scene.armsMaterials?.() ?? [];
        for (let i = 0; i < extra.length; i++) {
          const mesh = rig.getObjectByName(extra[i].part) as THREE.Mesh | undefined;
          if (!mesh?.isMesh) continue;
          swapped.push({ mesh, was: mesh.material });
          mesh.material = extra[i].material;
        }
      }
      const roots = [...(scene.heldProps?.() ?? [scene.scene])];
      if (rig) roots.push(rig);
      const ms = r.warmHeld(roots, arms.overlay, scene.scene.fog, ctx.player.camera);
      if (import.meta.env?.DEV) console.debug(`[scenes] warmed "${scene.id}" for the arms' overlay in ${ms.toFixed(0)} ms`);
    } catch (e) {
      console.error(`[scenes] held-prop warm-up of "${scene.id}" failed:`, e);
    } finally {
      for (let i = 0; i < swapped.length; i++) swapped[i].mesh.material = swapped[i].was;
    }
  }

  /** Assets each scene declared when it was last built (by scene id): the title backdrop's are kept on release. */
  private declared = new Map<string, readonly string[]>();

  /**
   * Free the cached file assets nobody needs now (AssetManager.release): kept are the
   * entered scene's declared assets, the title backdrop's (QUIT TO TITLE comes back to it
   * without a reload) and anything the entered scene's graph still references.
   */
  private releaseAssets(scene: GameScene): void {
    const assets = this.ctx.assets;
    if (typeof assets?.release !== 'function') return; // a stand-in (unit tests)
    try {
      const data = this.ctx.data.scenes;
      const keep = new Set<string>(scene.assets ?? []);
      for (const id of this.declared.get(data.titleBackdrop ?? data.startScene) ?? []) keep.add(id);
      const gone = assets.release(keep, scene.scene);
      if (gone.length && import.meta.env?.DEV) console.debug(`[scenes] released ${gone.length} assets: ${gone.join(', ')}`);
    } catch (e) {
      console.error('[scenes] asset release failed:', e);
    }
  }

  private exitCurrent(): void {
    const ctx = this.ctx;
    const old = this.current;
    if (!old) return;
    this.current = null;
    this.entry = null;
    // scene lifetime: old.alive turns false, its signal aborts, its wait()s and every fade.hold resolve false
    // Every step runs even if an earlier one throws (a scene's exit() or a system's onSceneExit):
    // a throw here must never leave the game black with no scene.
    const step = (what: string, fn: () => void): void => {
      try {
        fn();
      } catch (e) {
        console.error(`[scenes] ${what} threw while leaving "${old.id}":`, e);
      }
    };
    step('retire', () => old.retire?.());
    step('fade.dropHolds', () => ctx.fade.dropHolds());
    for (const s of ctx.systems) step('onSceneExit', () => s.onSceneExit?.(old, ctx));
    step('exit()', () => old.exit(ctx));
    step('scene:exit', () => ctx.events.emit('scene:exit', { id: old.id }));
    step('dispose()', () => old.dispose());
    step('resetSceneState', () => this.resetSceneState());
  }

  /**
   * Engine state a scene may change for itself, back to the defaults before
   * the next scene enters: the render camera (a cutscene camera), who drives
   * the player camera, Leah's tuning (young Leah in P.1), every owner's input
   * lock and the slow-down (scene 1.6), and the post-effect parameters a
   * scene or cutscene animated (renderer.resetPost; the player's PS1 strength
   * and brightness are settings and never change here), and the room's audio (room tone 1,
   * the default reverb: AudioSystem.resetSceneAudio; the next scene's own come from scenes.json
   * as it enters). Systems reset their own state in onSceneExit (objective, dialogue,
   * interaction, triggers); AudioSystem restores its bus fades on scene:exit.
   */
  resetSceneState(): void {
    const ctx = this.ctx;
    const p = ctx.player;
    ctx.activeCamera = p.camera;
    p.controlsCamera = true;
    p.lookLimit = null;
    p.fovTarget = null;
    p.fovRate = 4;
    p.leanTarget = null;
    p.leanRate = 2;
    p.leanDrop = 0.25;
    p.frozen = false;
    p.carried = null;
    p.traverseLift = p.traverseRoll = 0;
    p.traverseSpeed = 1;
    // assign, don't replace: code holding the object keeps seeing the live one
    Object.assign(p.tuning, DEFAULT_TUNING);
    ctx.input.clearLocks();
    ctx.input.moveScale = 1;
    ctx.input.lookScale = 1;
    ctx.renderer.resetPost();
    // room tone 1, the default reverb (a scene that went outdoors never leaves the next one wet)
    ctx.audio?.resetSceneAudio();
  }

  update(dt: number): void {
    const cur = this.current;
    if (!cur) return;
    // the collision broadphase notices colliders moved since last frame (CollisionWorld.sync)
    cur.collision?.sync?.();
    cur.update(dt, this.ctx);
    // a change requested in update() does not stop the old scene's last pose
    cur.updateAnimations?.(dt);
    this.idle(dt);
  }
}
