import * as THREE from 'three';
import type { GameContext } from '../core/Game';
import type { GameScene } from '../core/BaseScene';
import type { System } from '../core/types';
import type { AudioHandle } from '../audio/AudioSystem';
import type { CameraShot, CutsceneDef, CutsceneEvent, PostParam } from '../data/schema';
import { keyLabel, padGlyphGeneration, padLabel } from '../ui/keyLabel';
import { AFTER_HANDOVER_EVENTS } from '../data/schema';

/** Seconds Interact (or the pad's interact button) must be held to skip a skippable cutscene. */
export const SKIP_HOLD = 1;
/** Seconds the skip hint shows once a skippable cutscene's first picture is up (it comes back while the key is held). */
export const SKIP_HINT_SECONDS = 3;
/**
 * The skip hint waits for the first picture: the fade below this level or a
 * title card up. A film-cut opening never shows a UI element over its black
 * lead-in; the hint's SKIP_HINT_SECONDS count from there.
 */
export const SKIP_HINT_VISIBLE_FADE = 0.85;
/** Seconds the hint lingers after the key is let go before the hold completes. */
const SKIP_HINT_LINGER = 1.2;
/** Input lock owner prefix: `cutscene:<id>`. */
export const CUTSCENE_LOCK_PREFIX = 'cutscene:';
/** A skip fades to black over this many seconds of game time and applies the end state while black... */
export const SKIP_FADE_OUT = 0.3;
/** ...then fades back in over this many (unless the end state is black or changes the scene). */
export const SKIP_FADE_IN = 0.4;
/** A skip waits at most this long past SKIP_FADE_OUT for full black (another fade took the screen) before it cuts anyway. */
const SKIP_BLACK_GRACE = 0.5;
/** Seconds a stopped run's sounds take to fade out (stop(), another play()). */
const SOUND_STOP_FADE = 0.1;

export type CutsceneEase = 'linear' | 'in' | 'out' | 'inOut';

/** Easing curves for camera moves (quadratic: PS1 cameras glide, they never bounce). */
export function ease(kind: CutsceneEase | undefined, x: number): number {
  const u = x <= 0 ? 0 : x >= 1 ? 1 : x;
  switch (kind) {
    case 'in':
      return u * u;
    case 'out':
      return 1 - (1 - u) * (1 - u);
    case 'inOut':
      return u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
    default:
      return u;
  }
}

/** Every post parameter a cutscene may animate, in a fixed order (index = track). */
export const POST_PARAMS: readonly PostParam[] = ['desaturate', 'staticAmount', 'tapeDamage', 'grade', 'vignette', 'chromaBleed', 'scanlines'];
/** The renderer static share a cutscene's "staticAmount" track owns. */
export const CUTSCENE_STATIC_OWNER = 'cutscene';

/** Events in time order (stable: events at the same t keep their order in the file). Cached per definition. */
const sortedCache = new WeakMap<CutsceneDef, readonly CutsceneEvent[]>();
export function sortedEvents(def: CutsceneDef): readonly CutsceneEvent[] {
  let s = sortedCache.get(def);
  if (!s) {
    s = def.events
      .map((e, i) => ({ e, i }))
      .sort((a, b) => a.e.t - b.e.t || a.i - b.i)
      .map((x) => x.e);
    sortedCache.set(def, s);
  }
  return s;
}

export interface ActorOptions {
  /** Named poses: `{ "do": "actor", "action": "pose", "pose": "<name>" }` calls the function. */
  poses?: Record<string, (obj: THREE.Object3D) => void>;
  /**
   * A stand-in for Leah: "show" without `pos` puts it where she stands, facing
   * her way, and it is hidden again whenever the shot returns to first person
   * (a "camera" "first" event, the end, a skip), so her body never ends up in
   * front of the first-person camera.
   */
  atPlayer?: boolean;
  /**
   * Called every frame while the actor is visible during a cutscene, with
   * seconds of cutscene time: breathing, a shift of weight. Must not allocate.
   */
  idle?: (obj: THREE.Object3D, t: number) => void;
}

interface Actor {
  obj: THREE.Object3D;
  opts: ActorOptions;
}

interface PostTrack {
  active: boolean;
  from: number;
  to: number;
  dur: number;
  t: number;
}

/** One playing cutscene. A new play() never touches an old run (generation token). */
interface Run {
  id: string;
  gen: number;
  def: CutsceneDef;
  events: readonly CutsceneEvent[];
  /** Index of the next event to fire. */
  next: number;
  /** Game seconds into the cutscene. */
  t: number;
  owner: string;
  /** Line or sequence id this run started on a dialogue channel (stopped on skip / stop). */
  line: string | null;
  seq: string | null;
  sounds: AudioHandle[];
  /** Removers of the captions this run's sounds put up (taken down with the sounds on a skip / stop). */
  captions: (() => void)[];
  /** Per sound id, the run time its caption is up until: the same sound again inside it adds no caption call. */
  capUntil: Map<string, number>;
  /**
   * The first-person hand-over happened: the lock, the cinematic HUD and the
   * state 'cutscene' were given back; only state events (schema.ts AFTER_HANDOVER_EVENTS)
   * remain on the timeline, and it can no longer be skipped.
   */
  released: boolean;
  /** Seconds into a skip's fade to black (< 0: not skipping). */
  skipT: number;
  resolve: (completed: boolean) => void;
}

/**
 * Timeline player for cutscenes.json.
 *
 *   const done = await ctx.cutscenes.play('test_corridor'); // true: finished (or skipped to its end state)
 *
 * - Runs on game time from update(dt) only: pause, a hidden tab and a lost GL
 *   context freeze it with everything else. Events fire in t order (events
 *   at t = 0 fire inside play(), so the first frame is already the first
 *   shot); a long frame fires every event it passed, in order.
 * - Owns the game state 'cutscene': play() turns 'playing' into 'cutscene'
 *   and the end turns it back (a resume from the pause card lands in the
 *   right one, whatever the pause controller remembered).
 * - Takes the 'main' dialogue channel at start: play() stops whatever Leah
 *   was saying or examining there (its subtitle too); a phone call on the
 *   'phone' channel goes on, held quiet (Sequencer: stop the dialogue
 *   subsystem's main channel on the Sequence's first frame).
 * - `lockInput`: move and look locked as owner `cutscene:<id>`; only that
 *   owner is released (a lockInput dialogue keeps its own lock), at the
 *   first-person hand-over (a "first" cut, or the frame a "first" glide
 *   lands), or at the end if there is none. The hand-over also gives back
 *   the HUD (setCinematic) and the state 'playing'; only state events
 *   (flag, objective, emit, post, music: schema.ts AFTER_HANDOVER_EVENTS)
 *   may follow it, and they all fire AT the hand-over, before the HUD comes
 *   back (so the objective line returns already changed); a post tween or a
 *   music fade then runs its duration from there while Leah walks off. The
 *   run (and play()'s promise) still ends at `duration`.
 * - Cameras: "third" points ctx.activeCamera at this system's own camera
 *   (320x240 aspect), a hard cut to `from`, eased to `to` over `duration` if
 *   given; "first" goes back to ctx.player.camera: a hard cut, or with
 *   `duration` a glide from the shot into the player camera's live pose
 *   (position, orientation, fov), handing over on the frame they match.
 *   The end always comes back to first person, except after a "scene"
 *   event: the shot holds through the fade-out and the scene change resets
 *   the camera.
 * - Actors: objects a scene registers by id (registerActor). An `atPlayer`
 *   stand-in (Leah's body) is placed where she stands on "show" and hidden
 *   whenever the shot is back in her eyes; `idle` animates any visible
 *   actor every frame (breathing, weight shift).
 * - Event kinds: camera, line (one dialogue line on 'main'), sequence (a
 *   dialogue sequence on its own channel), sound, music (play / stop /
 *   fade, one music handle), post (tween a renderer post parameter; the
 *   value stays until the scene exits), fade (ctx.fade), card (Hud title
 *   card), actor (show / hide / move / pose), flag, objective, emit (the
 *   `custom` event, like a trigger's), scene (request, last event).
 * - Skip hint: shown for SKIP_HINT_SECONDS from the run's first picture
 *   (fade under SKIP_HINT_VISIBLE_FADE or a card up: never over the black
 *   lead-in) and while Interact is held (Hud.setSkipHint: ui.json hud.skipHold, the bound key or pad button).
 * - `skippable`: holding Interact for SKIP_HOLD s skips, until the hand-over.
 *   A skip never cuts: the run's lines, sequences and sounds stop at once
 *   (their captions with them), the picture fades to black over
 *   SKIP_FADE_OUT on game time, the end state of every event not yet fired
 *   is applied once the picture is fully black (flags, objectives, post `to`
 *   values, fades, actors, emits, music, the scene change), that frame is
 *   drawn at 100 % black, and from the next one it fades in over
 *   SKIP_FADE_IN (unless the end state is black or a scene change takes
 *   over). play() resolves true once the end state is applied.
 *   skip({ fade: false }) applies it at once.
 * - Captions: a "sound" event shows its subtitles.json caption itself and
 *   takes it down when the run stops or skips, never leaving it over a
 *   sound that has stopped.
 * - A "scene" event keeps the shot, the lock and the cinematic HUD until the
 *   scene exits (or the change is dropped).
 * - play() resolves false when the run is stopped (stop(), another play(),
 *   the scene exiting, QUIT TO TITLE); stop() also fades cutscene music out.
 *
 * Unreal (Level Sequencer) mapping, for the UE5 rebuild (cutscenes.json is
 * the source; coordinate frame and units in schema.ts):
 *   cutscene             -> a Level Sequence, `duration` = its playback range;
 *                           lockInput -> "Disable Movement/Look Input",
 *                           skippable -> a hold-to-skip that jumps to the end
 *                           frame with "Restore State" off (end state kept).
 *   camera "third"       -> a Camera Cut track to a CineCameraActor: `from` is
 *                           a key at `t` (constant interpolation = hard cut),
 *                           `to` a key at t + duration with the ease as the
 *                           curve (linear / ease in / ease out / ease in-out);
 *                           lookAt -> the camera's LookAt tracking target.
 *   camera "first"       -> cut (or blend over `duration`: Camera Cut blend)
 *                           back to the player camera.
 *   line / sequence      -> an event track calling the dialogue subsystem.
 *   sound / music        -> Audio tracks (music on the music Sound Class).
 *   post                 -> a float track on the post-process material
 *                           parameter of the same name.
 *   fade                 -> the Fade track (to = 0..1, colour).
 *   card                 -> an event track showing the title-card widget.
 *   actor                -> a possessable / spawnable binding by actor id:
 *                           visibility, transform and animation (pose) tracks.
 *   flag, objective,     -> event tracks setting game state; skip fires them.
 *   emit, scene
 */
export class CutsceneSystem implements System {
  /** Id of the cutscene playing, or null. */
  playing: string | null = null;
  /** The camera "third" shots render through (ctx.activeCamera while one is on). */
  readonly camera = new THREE.PerspectiveCamera(55, 4 / 3, 0.05, 60);

  private ctx!: GameContext;
  private run: Run | null = null;
  private gen = 0;
  private actors = new Map<string, Actor>();
  /** The same actors as a list: per-frame loops never allocate an iterator. */
  private actorList: Actor[] = [];
  private warned = new Set<string>();
  private music: AudioHandle | null = null;
  /** The input lock of a run that ended on a "scene" event: held until the scene changes. */
  private heldOwner: string | null = null;
  /** A run ended on a "scene" event: the cinematic HUD stays until the scene changes. */
  private heldCinematic = false;
  /** A skip's end state: the fade level to come back to (null: no "fade" event was skipped). */
  private skipFadeTo: number | null = null;
  private skipFadeColor: string | undefined = undefined;
  /** A skip's fade back in, started on the frame after the end state was drawn at full black. */
  private fadeInPending = false;
  private fadeInTo = 0;
  private fadeInColor: string | undefined = undefined;
  /** applyEnd is running: the hand-over it causes leaves the tail to it (applied as end state). */
  private applyingEnd = false;

  // camera move (preallocated: update() allocates nothing)
  private moving = false;
  private camT = 0;
  private camDur = 0;
  private camEase: CutsceneEase = 'linear';
  private readonly posFrom = new THREE.Vector3();
  private readonly posTo = new THREE.Vector3();
  private readonly lookFrom = new THREE.Vector3();
  private readonly lookTo = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly quatFrom = new THREE.Quaternion();
  private readonly quatTo = new THREE.Quaternion();
  private returning = false;
  private actorTime = 0;
  private fovFrom = 55;
  private fovTo = 55;

  private readonly tracks: PostTrack[] = POST_PARAMS.map(() => ({ active: false, from: 0, to: 0, dur: 0, t: 0 }));

  // skip hold
  private skipArmed = false;
  private holdT = 0;
  private hintLinger = 0;
  private hintShown = false;
  private hintKey = '';
  private hintPad = false;
  /** padGlyphGeneration() the skip hint's key was labelled at. */
  private hintGen = 0;
  private hintStep = -1;
  /** Run time the first picture (or card) of the run showed at (< 0: still black). */
  private hintFrom = -1;

  init(ctx: GameContext): void {
    this.ctx = ctx;
    const size = ctx.renderer?.internalSize;
    if (size) {
      this.camera.aspect = size.w / size.h;
      this.camera.updateProjectionMatrix();
    }
    // 'cutscene' belongs to this system: a resume to 'playing' while a run is on is a cutscene,
    // and a 'cutscene' with nothing playing (the run was stopped while paused) is play.
    ctx.events.on('game:state', ({ to }) => {
      if (to === 'playing' && this.holdsScreen) ctx.setState('cutscene');
      else if (to === 'cutscene' && !this.holdsScreen) ctx.setState('playing');
    });
  }

  /** True while a cutscene plays. */
  get isPlaying(): boolean {
    return this.run !== null;
  }

  /**
   * True while a cutscene holds the screen: playing and not yet handed back
   * to first person (state 'cutscene').
   */
  get holdsScreen(): boolean {
    return this.run !== null && !this.run.released;
  }

  /**
   * True while the player is not in charge: a cutscene holds the screen, or
   * one ended on a "scene" event and its shot holds until the scene changes.
   * Systems waiting on the player (a ringing phone) hold while this is true.
   */
  get holdsPlayer(): boolean {
    return this.holdsScreen || this.heldOwner !== null || this.heldCinematic;
  }

  /** Seconds into the cutscene playing (0 when none). */
  get time(): number {
    return this.run?.t ?? 0;
  }

  /**
   * A scene's object a cutscene can show, hide, move and pose by id
   * ("actor" events). Scene-scoped: forgotten when the scene exits.
   */
  registerActor(id: string, obj: THREE.Object3D, opts: ActorOptions = {}): void {
    const old = this.actors.get(id);
    const a: Actor = { obj, opts };
    this.actors.set(id, a);
    if (old) this.actorList[this.actorList.indexOf(old)] = a;
    else this.actorList.push(a);
  }

  /**
   * Play cutscene `id`, preempting the one playing (it resolves false).
   * Resolves true when it reaches its end (played through, or skipped: the
   * end state is applied either way), false if stopped before that.
   */
  play(id: string): Promise<boolean> {
    const def = this.ctx.data.cutscenes.cutscenes[id];
    if (!def) {
      console.warn(`[cutscenes] unknown cutscene "${id}"`);
      return Promise.resolve(false);
    }
    if (this.run) this.stop();
    this.releaseHeld();
    // the shot takes the 'main' channel at once: an examine or a line Leah was speaking
    // stops (its subtitle with it) rather than running on under the opening shots until
    // the cutscene's first "line"; a phone call ('phone' channel) carries on, held quiet
    // by the cutscene as before
    this.ctx.dialogue.stop('main');
    this.fadeInPending = false;
    let resolve!: (b: boolean) => void;
    const done = new Promise<boolean>((r) => (resolve = r));
    const run: Run = { id, gen: ++this.gen, def, events: sortedEvents(def), next: 0, t: 0, owner: CUTSCENE_LOCK_PREFIX + id, line: null, seq: null, sounds: [], captions: [], capUntil: new Map(), released: false, skipT: -1, resolve };
    this.run = run;
    this.playing = id;
    this.moving = false;
    this.returning = false;
    this.actorTime = 0;
    this.skipArmed = false;
    this.hintFrom = -1;
    this.holdT = 0;
    this.hintLinger = 0;
    for (const a of def.actors ?? []) if (!this.actors.has(a)) this.warnOnce(`actor:${a}`, `[cutscenes] ${id}: actor "${a}" is not registered by this scene`);
    if (def.lockInput) this.ctx.input.lock(run.owner);
    this.ctx.hud.setCinematic?.(true);
    if (this.ctx.state === 'playing') this.ctx.setState('cutscene');
    this.ctx.events.emit('cutscene:start', { id });
    // events at t = 0: the first frame drawn is already the first shot
    this.fireDue(run);
    return done;
  }

  /** Stop the cutscene playing (play() resolves false). Its lines, sounds and music stop; the camera comes back to Leah. */
  stop(): void {
    const run = this.run;
    if (!run) return;
    this.silence(run);
    this.snapTracks();
    this.musicEvent('fade', undefined, 0.5);
    if (run.skipT >= 0) this.ctx.fade?.cut(0); // a skip's fade to black never outlives its run
    this.end(run, false, false, true);
  }

  /**
   * Skip to the end state (see the class comment): by default through a
   * fade to black on game time (the end state lands SKIP_FADE_OUT s later,
   * in update()); `{ fade: false }` applies it now. No-op if nothing plays,
   * a skip is already fading, or the run is past its first-person hand-over.
   */
  skip(opts: { fade?: boolean } = {}): void {
    const run = this.run;
    if (!run || run.released || run.skipT >= 0) return;
    this.silence(run, SKIP_FADE_OUT);
    this.setHint(false);
    if (opts.fade !== false && this.ctx.fade) {
      run.skipT = 0;
      void this.ctx.fade.to(1, SKIP_FADE_OUT);
      return;
    }
    this.applyEnd(run, false);
  }

  /** A skip's end state, applied at once (while black, after the fade, when `fading`). */
  private applyEnd(run: Run, fading: boolean): void {
    this.applyingEnd = true;
    try {
      this.applyEndState(run, fading);
    } finally {
      this.applyingEnd = false;
    }
  }

  private applyEndState(run: Run, fading: boolean): void {
    if (this.moving) this.finishMove();
    if (this.returning) this.toFirstPerson();
    this.snapTracks();
    this.skipFadeTo = null;
    this.skipFadeColor = undefined;
    let sceneChange = false;
    while (this.run === run && run.next < run.events.length) {
      const e = run.events[run.next++];
      if (e.do === 'scene') sceneChange = true;
      this.apply(run, e, true);
    }
    if (this.run === run) this.end(run, true, true, true);
    // back from black, to the level the skipped fades ended on (clear if none), unless the scene changes.
    // Not on this frame: the frame that shows the end state's camera is drawn at 100 %
    // black, and the fade in starts on the next one (started now, this frame's fade step would
    // already have lifted it to ~92 % under the new shot).
    if (fading && !sceneChange) {
      const to = this.skipFadeTo ?? 0;
      if (to < 1) {
        this.fadeInPending = true;
        this.fadeInTo = to;
        this.fadeInColor = this.skipFadeColor;
      }
    }
  }

  update(dt: number, ctx: GameContext): void {
    if (this.fadeInPending) {
      // a skip's end state was drawn at full black last frame: now the picture comes back
      this.fadeInPending = false;
      void ctx.fade.to(this.fadeInTo, SKIP_FADE_IN, this.fadeInColor);
    }
    const run = this.run;
    if (!run) return;
    if (run.skipT >= 0) {
      // fading to black: the shot keeps moving, no new event fires; the end state (the cut) lands
      // only once the picture drawn is fully black (or, if another fade took over, after a grace)
      run.skipT += dt;
      this.updateCamera(dt);
      this.updateActors(dt);
      if (run.skipT >= SKIP_FADE_OUT && ((ctx.fade?.level ?? 1) >= 1 || run.skipT >= SKIP_FADE_OUT + SKIP_BLACK_GRACE)) this.applyEnd(run, true);
      return;
    }
    if (run.def.skippable && !run.released && this.updateSkip(dt, ctx)) return;
    run.t += dt;
    this.fireDue(run);
    if (this.run !== run) return;
    this.updateCamera(dt);
    this.updateActors(dt);
    this.updateTracks(dt);
    if (run.t >= run.def.duration && run.next >= run.events.length) {
      this.snapTracks();
      this.end(run, true, false, true);
    }
  }

  private updateCamera(dt: number): void {
    if (this.moving) {
      this.camT += dt;
      this.poseCamera(this.camDur > 0 ? this.camT / this.camDur : 1);
      if (this.camT >= this.camDur) this.moving = false;
    } else if (this.returning) this.updateReturn(dt);
  }

  onSceneExit(_scene: GameScene, ctx: GameContext): void {
    if (this.run) this.stop();
    this.fadeInPending = false;
    this.releaseHeld();
    this.actors.clear();
    this.actorList.length = 0;
    this.warned.clear();
    this.music = null;
    this.moving = false;
    this.returning = false;
    for (const t of this.tracks) t.active = false;
    if (ctx.activeCamera === this.camera) ctx.activeCamera = ctx.player.camera;
  }

  // ------------------------------------------------------------------ timeline

  private fireDue(run: Run): void {
    while (this.run === run && run.next < run.events.length && run.events[run.next].t <= run.t) this.apply(run, run.events[run.next++], false);
  }

  /** Fire one event; `skipping`: apply its end state only (no lines, sounds, cards; moves and fades jump to the end). */
  private apply(run: Run, e: CutsceneEvent, skipping: boolean): void {
    const ctx = this.ctx;
    switch (e.do) {
      case 'camera':
        if (e.mode === 'first') {
          if (!skipping && (e.duration ?? 0) > 0 && ctx.activeCamera === this.camera) this.startReturn(e.duration!, e.ease);
          else this.toFirstPerson();
        }
        else this.shot(e.from, e.to, skipping ? 0 : (e.duration ?? 0), e.ease);
        break;
      case 'line':
        if (skipping) break;
        run.line = e.id;
        void ctx.dialogue.playLine(e.id);
        break;
      case 'sequence':
        if (skipping) break;
        run.seq = e.id;
        void ctx.dialogue.play(e.id);
        break;
      case 'sound':
        if (skipping) break;
        // captioned here, not by AudioSystem, so a skip / stop takes the caption down with the sound
        run.sounds.push(ctx.audio.play(e.asset, { noCaption: true, volume: e.volume }));
        this.caption(run, e.asset, e.t);
        break;
      case 'music':
        this.musicEvent(e.action, e.asset, skipping ? 0.3 : e.duration);
        break;
      case 'post': {
        const i = POST_PARAMS.indexOf(e.param);
        if (i < 0) {
          this.warnOnce(`post:${e.param}`, `[cutscenes] "post" param "${e.param}" can't be animated`);
          break;
        }
        const tr = this.tracks[i];
        const dur = skipping ? 0 : (e.duration ?? 0);
        if (dur <= 0) {
          tr.active = false;
          this.setPost(e.param, e.to);
        } else {
          tr.active = true;
          tr.from = this.getPost(e.param);
          tr.to = e.to;
          tr.dur = dur;
          tr.t = 0;
        }
        break;
      }
      case 'fade':
        if (skipping && run.skipT >= 0) {
          // already black: remember where the skipped fades end; the fade back in goes there
          this.skipFadeTo = e.to ?? 1;
          this.skipFadeColor = e.color;
        } else if (skipping || e.duration <= 0) ctx.fade.cut(e.to ?? 1, e.color);
        else void ctx.fade.to(e.to ?? 1, e.duration, e.color);
        break;
      case 'card':
        if (!skipping) ctx.hud.showCard(e.text, e.duration, e.image && ctx.assets.has(e.image) && !ctx.assets.isPlaceholder(e.image) ? ctx.assets.getImage(e.image) : null);
        break;
      case 'actor':
        this.actorEvent(e.id, e.action, e.pos, e.pose);
        break;
      case 'flag':
        ctx.flags.set(e.key, e.value);
        break;
      case 'objective':
        ctx.objectives.set(e.id);
        break;
      case 'emit':
        ctx.events.emit('custom', { event: e.event, payload: e.payload });
        break;
      case 'suit':
        // Leah's suit screen on/off (ctx.suit); a state event: a skip still applies it
        if (e.on) ctx.suit.switchOn({ auto: e.auto });
        else ctx.suit.switchOff();
        break;
      case 'scene': {
        // The last event (the validator rejects any after it). The shot and the lock hold
        // through the fade-out; the scene change puts the camera and input back.
        // The HUD stays cinematic too: the objective line and prompt must not come back during the fade-out.
        const from = ctx.scenes.current;
        this.heldOwner = run.def.lockInput && !run.released ? run.owner : null;
        this.heldCinematic = !run.released;
        this.end(run, true, skipping, false);
        void ctx.scenes.request(e.id, { spawn: e.spawn, autosave: true, fadeOut: e.fadeOut, fadeIn: e.fadeIn }).then(() => {
          // the change was dropped (no such scene file: "staying"): don't leave Leah frozen behind a cutscene camera
          if (ctx.scenes.current === from && from && this.run === null) {
            this.releaseHeld();
            if (ctx.activeCamera === this.camera) this.toFirstPerson();
          }
        });
        break;
      }
      default:
        this.warnOnce(`do:${(e as { do: string }).do}`, `[cutscenes] unknown event "${(e as { do: string }).do}"`);
    }
  }

  /** Finish a run: state, lock, HUD, camera (unless the scene is about to change), promise. */
  private end(run: Run, completed: boolean, skipped: boolean, restoreCamera: boolean): void {
    if (this.run !== run) return;
    const ctx = this.ctx;
    this.run = null;
    this.playing = null;
    this.moving = false;
    if (restoreCamera) {
      this.toFirstPerson();
      ctx.input.unlock(run.owner);
    }
    ctx.hud.hideCard?.();
    this.setHint(false);
    if (!this.heldCinematic && !run.released) ctx.hud.setCinematic?.(false);
    if (ctx.state === 'cutscene') ctx.setState('playing');
    ctx.events.emit('cutscene:end', { id: run.id, completed, skipped });
    run.resolve(completed);
  }

  /**
   * The first-person hand-over (a "first" cut, or the glide landing): Leah
   * gets her input and the HUD back and the state returns to 'playing' now,
   * not when the timeline's last (state-only) events have fired.
   */
  private release(run: Run): void {
    if (run.released || this.run !== run) return;
    run.released = true;
    const ctx = this.ctx;
    // The state-only tail fires NOW, while the HUD is still cinematic, so the objective
    // line that comes back is already the new one (a tail objective at its own t let the old one
    // flash up for a moment). Post tweens and music fades start here with their own durations.
    // A skip applies the tail itself, as end state (applyEnd).
    if (!this.applyingEnd) {
      while (this.run === run && run.next < run.events.length && AFTER_HANDOVER_EVENTS.has(run.events[run.next].do)) this.apply(run, run.events[run.next++], false);
      if (this.run !== run) return;
    }
    ctx.input.unlock(run.owner);
    this.setHint(false);
    ctx.hud.setCinematic?.(false);
    if (ctx.state === 'cutscene') ctx.setState('playing');
  }

  /**
   * Stop what this run started: its line / sequence (only if still the one
   * playing), its sounds (over `fade` s) and their captions (at once).
   */
  private silence(run: Run, fade = SOUND_STOP_FADE): void {
    const d = this.ctx.dialogue;
    if (run.line && d.currentOn('main') === run.line) d.stop('main');
    if (run.seq) {
      for (const ch of ['main', 'phone'] as const) if (d.currentOn(ch) === run.seq) d.stop(ch);
    }
    for (const s of run.sounds) s.stop(fade);
    run.sounds.length = 0;
    for (const off of run.captions) off();
    run.captions.length = 0;
    this.ctx.hud.hideCard?.();
  }

  /**
   * Caption a cutscene sound (subtitles.json "captions"), keeping the remover on the run. A
   * sound repeated while its caption is still up (footsteps, a second lock, clock ticks) is
   * captioned once, at its first play ("[Slow footsteps]" was asked for three
   * times in 1.6 s, each call re-extending it).
   */
  private caption(run: Run, id: string, t: number): void {
    const cap = this.ctx.data.subtitles?.captions?.[id];
    if (!cap || !this.ctx.hud.showCaption) return;
    const until = run.capUntil.get(id);
    if (until !== undefined && t < until) return;
    run.capUntil.set(id, t + cap.seconds);
    run.captions.push(this.ctx.hud.showCaption(cap.text, cap.seconds, { priority: cap.priority }));
  }

  private releaseHeld(): void {
    if (this.heldOwner) this.ctx.input.unlock(this.heldOwner);
    this.heldOwner = null;
    if (this.heldCinematic) this.ctx.hud.setCinematic?.(false);
    this.heldCinematic = false;
  }

  // ------------------------------------------------------------------- cameras

  private shot(from: CameraShot | undefined, to: Partial<CameraShot> | undefined, duration: number, e: CutsceneEase | undefined): void {
    const ctx = this.ctx;
    if (from) {
      this.posFrom.fromArray(from.pos);
      this.lookFrom.fromArray(from.lookAt);
      this.fovFrom = from.fov ?? this.camera.fov;
    } else {
      // no "from": the shot starts where the cutscene camera is (or Leah's eye, on the first shot)
      const src = ctx.activeCamera === this.camera ? this.camera : ctx.player.camera;
      this.posFrom.copy(src.position);
      src.getWorldDirection(this.lookFrom).add(src.position);
      this.fovFrom = this.camera.fov;
    }
    if (to) {
      this.posTo.copy(this.posFrom);
      this.lookTo.copy(this.lookFrom);
      if (to.pos) this.posTo.fromArray(to.pos);
      if (to.lookAt) this.lookTo.fromArray(to.lookAt);
      this.fovTo = to.fov ?? this.fovFrom;
    } else {
      this.posTo.copy(this.posFrom);
      this.lookTo.copy(this.lookFrom);
      this.fovTo = this.fovFrom;
    }
    this.returning = false;
    this.camEase = e ?? 'linear';
    this.camT = 0;
    this.camDur = duration;
    const moves = !!to && duration > 0;
    this.moving = moves;
    this.poseCamera(moves ? 0 : 1);
    ctx.activeCamera = this.camera;
  }

  private finishMove(): void {
    this.moving = false;
    this.poseCamera(1);
  }

  private poseCamera(u: number): void {
    const k = ease(this.camEase, u);
    const c = this.camera;
    c.position.lerpVectors(this.posFrom, this.posTo, k);
    this.look.lerpVectors(this.lookFrom, this.lookTo, k);
    c.lookAt(this.look);
    const fov = this.fovFrom + (this.fovTo - this.fovFrom) * k;
    if (Math.abs(c.fov - fov) > 1e-4) {
      c.fov = fov;
      c.updateProjectionMatrix();
    }
    c.updateMatrixWorld();
  }

  /**
   * A deliberate way back to Leah's eyes: the cutscene camera glides from
   * where it is into the player camera's live pose (position, orientation,
   * fov) over `duration`, then the player camera takes over on the exact
   * frame they match: no pop. Stand-ins hide once the lens is inside her.
   */
  private startReturn(duration: number, e: CutsceneEase | undefined): void {
    this.moving = false;
    this.returning = true;
    this.camT = 0;
    this.camDur = duration;
    this.camEase = e ?? 'inOut';
    this.posFrom.copy(this.camera.position);
    this.quatFrom.copy(this.camera.quaternion);
    this.fovFrom = this.camera.fov;
  }

  private updateReturn(dt: number): void {
    const eye = this.ctx.player.camera;
    this.camT += dt;
    const k = ease(this.camEase, this.camDur > 0 ? this.camT / this.camDur : 1);
    eye.getWorldPosition(this.posTo);
    eye.getWorldQuaternion(this.quatTo);
    const c = this.camera;
    c.position.lerpVectors(this.posFrom, this.posTo, k);
    c.quaternion.slerpQuaternions(this.quatFrom, this.quatTo, k);
    const fov = this.fovFrom + (eye.fov - this.fovFrom) * k;
    if (Math.abs(c.fov - fov) > 1e-4) {
      c.fov = fov;
      c.updateProjectionMatrix();
    }
    c.updateMatrixWorld();
    if (c.position.distanceToSquared(this.posTo) < 0.8 * 0.8) this.hideStandIns();
    if (this.camT >= this.camDur) this.toFirstPerson();
  }

  private hideStandIns(): void {
    const list = this.actorList;
    for (let i = 0; i < list.length; i++) if (list[i].opts.atPlayer) list[i].obj.visible = false;
  }

  /** Per-frame life of the visible actors (breathing, weight shift): ActorOptions.idle. */
  private updateActors(dt: number): void {
    this.actorTime += dt;
    const list = this.actorList;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.opts.idle && a.obj.visible) a.opts.idle(a.obj, this.actorTime);
    }
  }

  /** Back in Leah's eyes; with a run on, that is its hand-over (release()). */
  private toFirstPerson(): void {
    const ctx = this.ctx;
    this.moving = false;
    this.returning = false;
    if (ctx.activeCamera === this.camera) ctx.activeCamera = ctx.player.camera;
    this.hideStandIns();
    if (this.run) this.release(this.run);
  }

  // -------------------------------------------------------------------- actors

  private actorEvent(id: string, action: 'show' | 'hide' | 'move' | 'pose', pos?: [number, number, number], pose?: string): void {
    const a = this.actors.get(id);
    if (!a) {
      this.warnOnce(`actor:${id}`, `[cutscenes] unknown actor "${id}" (a scene registers it with cutscenes.registerActor)`);
      return;
    }
    const o = a.obj;
    switch (action) {
      case 'show':
        if (pos) o.position.fromArray(pos);
        else if (a.opts.atPlayer) {
          const p = this.ctx.player;
          o.position.set(p.position.x, p.position.y, p.position.z);
          // the model faces +z; Leah looks down -z at yaw 0
          o.rotation.set(0, p.yaw + Math.PI, 0);
        }
        o.visible = true;
        break;
      case 'hide':
        o.visible = false;
        break;
      case 'move':
        if (pos) o.position.fromArray(pos);
        break;
      case 'pose': {
        const fn = pose ? a.opts.poses?.[pose] : undefined;
        if (fn) fn(o);
        else this.warnOnce(`pose:${id}:${pose}`, `[cutscenes] actor "${id}" has no pose "${pose}"`);
        break;
      }
    }
  }

  // ---------------------------------------------------------------- post, music

  private getPost(p: PostParam): number {
    const r = this.ctx.renderer;
    if (p === 'staticAmount') return r.staticShare(CUTSCENE_STATIC_OWNER);
    return (r as unknown as Record<PostParam, number>)[p];
  }

  private setPost(p: PostParam, v: number): void {
    const r = this.ctx.renderer;
    if (p === 'staticAmount') r.setStatic(CUTSCENE_STATIC_OWNER, v);
    else (r as unknown as Record<PostParam, number>)[p] = v;
  }

  private updateTracks(dt: number): void {
    for (let i = 0; i < this.tracks.length; i++) {
      const tr = this.tracks[i];
      if (!tr.active) continue;
      tr.t += dt;
      const u = tr.t >= tr.dur ? 1 : tr.t / tr.dur;
      this.setPost(POST_PARAMS[i], tr.from + (tr.to - tr.from) * u);
      if (u >= 1) tr.active = false;
    }
  }

  /** Every post track still moving jumps to its `to` (end, skip, stop). */
  private snapTracks(): void {
    for (let i = 0; i < this.tracks.length; i++) {
      const tr = this.tracks[i];
      if (!tr.active) continue;
      tr.active = false;
      this.setPost(POST_PARAMS[i], tr.to);
    }
  }

  private musicEvent(action: 'play' | 'stop' | 'fade', asset: string | undefined, duration: number | undefined): void {
    const audio = this.ctx.audio;
    if (action === 'play') {
      if (!asset) return;
      this.music?.stop(1);
      const fadeIn = duration ?? 0;
      this.music = audio.play(asset, { bus: 'music', volume: fadeIn > 0 ? 0 : 1 });
      if (fadeIn > 0) this.music.setVolume(1, fadeIn);
    } else {
      // "stop": now (or over `duration`); "fade": out over `duration` (default 2 s)
      this.music?.stop(action === 'fade' ? (duration ?? 2) : (duration ?? 0.05));
      this.music = null;
    }
  }

  // ---------------------------------------------------------------------- skip

  /** Hold-to-skip. Returns true if it skipped (the run is over). */
  private updateSkip(dt: number, ctx: GameContext): boolean {
    const down = ctx.input.isDown('interact');
    // a key already held when the cutscene started (the press that examined something) must be let go first
    if (!down) {
      if (this.holdT > 0) this.hintLinger = SKIP_HINT_LINGER;
      this.skipArmed = true;
      this.holdT = 0;
    } else if (this.skipArmed) this.holdT += dt;
    if (this.hintLinger > 0) this.hintLinger -= dt;
    if (this.holdT >= SKIP_HOLD) {
      this.skip();
      return true;
    }
    const run = this.run!;
    if (this.hintFrom < 0 && ((ctx.fade?.level ?? 0) < SKIP_HINT_VISIBLE_FADE || (ctx.hud.card ?? null) !== null)) this.hintFrom = run.t;
    const early = this.hintFrom >= 0 && run.t - this.hintFrom < SKIP_HINT_SECONDS;
    this.setHint(early || this.holdT > 0 || this.hintLinger > 0, this.holdT / SKIP_HOLD);
    return false;
  }

  /** Show / hide the skip hint; touches the HUD only when something it shows changes. */
  private setHint(on: boolean, progress = 0): void {
    const hud = this.ctx.hud;
    if (!on) {
      if (this.hintShown) hud.setSkipHint?.(null, 0);
      this.hintShown = false;
      this.hintStep = -1;
      return;
    }
    const ctx = this.ctx;
    const pad = ctx.input.lastDevice === 'gamepad';
    // 12 steps: the bar fills a whole HUD pixel at a time
    const step = Math.min(12, Math.floor(progress * 12));
    const gen = padGlyphGeneration();
    if (this.hintShown && pad === this.hintPad && step === this.hintStep && gen === this.hintGen) return;
    // the key's name is looked up only when the hint appears or the device changes (no per-frame strings)
    if (!this.hintShown || pad !== this.hintPad || gen !== this.hintGen) this.hintKey = pad ? padLabel(ctx.data.ui.controls, ctx.settings.padButton('interact')) : keyLabel(ctx.settings.binding('interact'));
    this.hintShown = true;
    this.hintPad = pad;
    this.hintGen = gen;
    this.hintStep = step;
    hud.setSkipHint?.(this.hintKey, step / 12);
  }

  private warnOnce(key: string, msg: string): void {
    if (this.warned.has(key)) return;
    this.warned.add(key);
    console.warn(msg);
  }
}
