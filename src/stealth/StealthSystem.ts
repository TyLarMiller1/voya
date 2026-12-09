import * as THREE from 'three';
import type { GameContext } from '../core/Game';
import type { GameScene } from '../core/BaseScene';
import type { CollisionWorld } from '../core/Collision';
import type { System } from '../core/types';
import type { AudioHandle } from '../audio/AudioSystem';
import type { DampenerDef, StealthDef, Vec3Tuple, WatcherDef, WatcherKind } from '../data/schema';
import { threatGain } from '../audio/threatCurve';
import { createPS1Material } from '../rendering/ps1Material';
import {
  DampenerCell,
  PatrolWalker,
  STEALTH_DEFAULTS,
  WatcherMind,
  dampenerLed,
  deltaDeg,
  fillRate,
  offCentreDeg,
  stealthTuning,
  suspicionGain,
  suspicionStatic,
  suspicionVignette,
  sweepOffset,
  yawToward,
  zoneLight,
  type MindChange,
  type Sighting,
  type StealthTuning,
  type WatcherState,
} from './stealthLogic';

/** Sounds the stealth system plays (assets.json; captions in subtitles.json). */
export const STEALTH_AUDIO = {
  step: 'sfx.stealth.guard.step',
  radio: 'sfx.stealth.guard.radio',
  stop: 'sfx.stealth.guard.stop',
  calm: 'sfx.stealth.guard.calm',
  suitStatic: 'sfx.static.suit',
  scannerHum: 'sfx.stealth.scanner.hum',
  scannerChirp: 'sfx.stealth.scanner.chirp',
  spotted: 'sfx.stealth.spotted',
  dampOn: 'sfx.dampener.on',
  dampOff: 'sfx.dampener.off',
  dampHum: 'sfx.dampener.hum',
  dampDie: 'sfx.dampener.die',
} as const;
/** The dampener's model (art/props/build_act2_kit.py SM_Dampener: its amber LED is `emit_led`). */
export const DAMPENER_MODEL = 'model.prop.dampener';
/** Spread into the `assets` of a scene with stealth (watchers' sounds). */
export const STEALTH_ASSETS: readonly string[] = [
  STEALTH_AUDIO.step,
  STEALTH_AUDIO.radio,
  STEALTH_AUDIO.stop,
  STEALTH_AUDIO.calm,
  STEALTH_AUDIO.suitStatic,
  STEALTH_AUDIO.scannerHum,
  STEALTH_AUDIO.scannerChirp,
  STEALTH_AUDIO.spotted,
];
/** Spread into the `assets` of a scene with a dampener (with the scene's adult arms, `model.arms.*`). */
export const DAMPENER_ASSETS: readonly string[] = [DAMPENER_MODEL, STEALTH_AUDIO.dampOn, STEALTH_AUDIO.dampOff, STEALTH_AUDIO.dampHum, STEALTH_AUDIO.dampDie];

/** A watcher's eye over its feet when its row gives no `height` (m; DT_StealthWatchers.EyeHeightCm's default). */
export const WATCHER_EYE: Record<WatcherKind, number> = { guard: 1.62, scanner: 2.1 };
/**
 * How the dampener is held: the right hand's loop grip and the socket the box rides on (the adult
 * arms' SOCKET_Jug: a small thing carried low in the right hand). A dedicated grip take for the box
 * is an art item (ART: A_LeahArms_GripDampener); without the socket it is not drawn in hand at all
 * (the LED, hum and HUD bar still tell its state).
 */
export const DAMPENER_HOLD = {
  take: 'A_LeahArms_GripJug',
  socket: 'SOCKET_Jug',
  /** The box's base in the socket's frame (metres): seated in the palm, not on the jug's base. */
  offset: [-0.015, 0.13, -0.045],
  raise: 0.35,
  lower: 0.3,
} as const;
/** The LED's colour (amber, like the build's emit_led) and its brightest. */
const LED_COLOR = 0xffa040;
const LED_MAX = 2.2;
/** A guard's footstep every this many metres walked. */
const STEP_EVERY = 0.72;
/** Levels (linear volume) of the watchers' beds. */
const RADIO_VOLUME = 0.22;
const SCANNER_HUM_VOLUME = 0.28;
const GUARD_STATIC_VOLUME = 1;
const DAMP_HUM_VOLUME = 0.24;
/** The dampener's hum plays the suit's hum low (an inverted hum: the same buzz pulled down). */
const DAMP_HUM_RATE = 0.62;
/** A suspicious watcher reads to her suit as nearer than it is: at meter 1 at its distance, at 0 from SUIT_FAR. */
const SUIT_FAR = 9;
/** The spotted beat's extra screen static at its crest. */
const SPOTTED_STATIC = 0.45;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const _dir = new THREE.Vector3();
const _her = new THREE.Vector3();

/**
 * One watcher (a guard or a scanner gate): its data row, its mind (meter and state), where it
 * stands and looks, and what the scene bound to it. Scenes read it through ctx.stealth.watcher(id)
 * (read-only by convention) to animate their models and lights.
 */
export class Watcher {
  readonly mind = new WatcherMind();
  /** Feet (world, m). */
  readonly pos = new THREE.Vector3();
  /** Eye (world, m): the cone's apex. */
  readonly eye = new THREE.Vector3();
  /** Where it last saw her (world, m). */
  readonly lastSeen = new THREE.Vector3();
  /** Body yaw (degrees, model turn: 0 faces +Z) and the cone's yaw (the body's plus its sweep). */
  yaw = 0;
  look = 0;
  /** Its rest yaw (a mark's, or the patrol's way). */
  restYaw = 0;
  /** This frame: she is in its cone with a clear line, the sighting's rate, her distance. */
  inView = false;
  rate = 0;
  distance = Infinity;
  /** The dampener hides her from it this frame. */
  dampened = false;
  /** Walking this frame (guards). */
  moving = false;
  /** Held by the scene (StealthSystem.hold): it stands, facing `holdYaw` (degrees), and still watches. */
  held = false;
  holdYaw = 0;
  /** A scene's model for it: placed at `pos`, turned to `yaw`, each frame. */
  body: THREE.Object3D | null = null;
  readonly walker: PatrolWalker | null;
  readonly eyeHeight: number;
  readonly half: number;
  stepLeft = STEP_EVERY;
  sweepT = 0;
  staticLoop: AudioHandle | null = null;
  radioLoop: AudioHandle | null = null;
  humLoop: AudioHandle | null = null;

  constructor(
    readonly id: string,
    readonly def: WatcherDef,
    points: readonly Vec3Tuple[] | null,
    speed: number,
    at: { pos: Vec3Tuple; yaw: number } | null,
  ) {
    this.walker = points && points.length > 1 ? new PatrolWalker(points, speed, def.pause ?? 0) : null;
    this.eyeHeight = def.height ?? WATCHER_EYE[def.kind];
    this.half = def.cone / 2;
    if (this.walker) {
      this.pos.set(this.walker.x, this.walker.y, this.walker.z);
      this.yaw = this.restYaw = this.walker.yaw;
    } else if (at) {
      this.pos.set(at.pos[0], at.pos[1], at.pos[2]);
      this.yaw = this.restYaw = at.yaw;
    }
    this.look = this.yaw;
    this.eye.set(this.pos.x, this.pos.y + this.eyeHeight, this.pos.z);
  }

  get kind(): WatcherKind {
    return this.def.kind;
  }
  get state(): WatcherState {
    return this.mind.state;
  }
  get meter(): number {
    return this.mind.meter;
  }
}

/**
 * StealthSystem (`ctx.stealth`): the watchers of a stealth scene (guards on patrol, scanner gates)
 * and Okoye's dampener. Everything is data: scenes.json `stealth` (StealthDef: watchers by id, the
 * dampener, the `flag` they watch by, the `restart` spawn) with the scene's `lightZones` and its
 * `tuning` rows `stealth*` over STEALTH_DEFAULTS (stealthLogic.ts says what each number does).
 *
 * Detection (stealthLogic.ts, pure): each watcher has a meter 0..1. Each frame she is in its view
 * (inside its cone and range, and the line from its eye to hers clear: `collision.raycast` with
 * `sight`, so chain-link and other `seeThrough` boxes never hide her) the meter gains fillRate():
 * faster lit (light zones, or inside a guard's torch: fully lit; a scanner reads her signal, not the
 * light: to it she is always lit), running, closer, centred; slower
 * crouched or standing still; and always leaks stealthLeak (a sighting under it never builds: dark
 * + crouched + in cover is near-invisible), plus stealthDrain out of view. States: unaware ->
 * suspicious at stealthSuspicious (a guard stops, turns to where it last saw her, its suit's static
 * rises, "[A guard stops. Its static rises]"; a scanner chirps) -> back to unaware after
 * stealthSearch s calm, or alerted at 1: she is spotted ("[Static roars. She has been seen]", a
 * static spike, her feet held), stealthSpottedHold s later the picture fades to black over
 * stealthFadeOut and she restarts at the last save if it is this scene's (save.restore, like the
 * chase), else at the scene's `restart` spawn. Watchers watch only while the state is `playing`
 * and the scene's `flag` (if any) is set; a cutscene holds them.
 *
 * Feedback is diegetic, no HUD eye: the most aware watcher's meter drives a share of screen static
 * (renderer.setStatic('stealth')) and a vignette pulse (renderer.setVignetteShare; REDUCE FLASHING:
 * steady, no pulse), her suit's threat if it is on (suit.setThreat, the meter pulling the watcher
 * "nearer"), each guard's suit static (threat curve by distance x suspicionGain; Leah's steps dip
 * under it: audio.setThreatDistance), its footsteps and radio murmur, a scanner's hum.
 *
 * The dampener (scenes.json `stealth.dampener`, DampenerCell): she has it while its `flag` is set;
 * the Suit key (Q / pad X) switches it here (SuitOverlay leaves the key to it: claimsSuitKey).
 * While on it drains (`charge` s of use), off it regains `recharge` s per s; flat, it switches
 * itself off (a dying whine, "[The dampener whines and dies]") and will not switch on under
 * `minOn`. On: scanners ignore her entirely; guards still see her within stealthDampenerNear. In
 * her right hand (DAMPENER_HOLD on the adult arms) its amber LED shows the charge (blinking when
 * low; REDUCE FLASHING: a slow breathe); a minimal battery bar (Hud.setDampener) shows while it is
 * on or low. A low hum (`sfx.dampener.hum`) while it runs.
 *
 * API: `bind(id, body)` (a scene's model on a watcher, in enter()); `hold(id, { yaw, at } | null)`;
 * `watcher(id)` / `watchers`; `setDampenerCharge(level)`;
 * `active` (watching now); `spotted`; `dampenerOn`, `dampenerLevel`, `hasDampener`,
 * `setDampener(on)`; `claimsSuitKey`. Events: `stealth:state { id, state }`, `stealth:spotted
 * { id }`, `dampener:power { on, empty, refused }`, `dampener:low { level }`.
 *
 * Unreal: a StealthSubsystem (World Subsystem) reading DT_StealthWatchers / DT_Dampener /
 * DT_LightZones / DT_SceneTuning; each watcher an actor with a patrol spline (guard) or a fixed
 * gate, its sight a cone test + a visibility trace on the camera channel; the meter and states the
 * rules of stealthLogic.ts; the feedback a post-process material parameter (static, vignette) and
 * Sound Cues; the dampener an inventory component on the pawn bound to the Suit input action.
 */
export class StealthSystem implements System {
  private ctx!: GameContext;
  private def: StealthDef | null = null;
  private sceneId = '';
  private zones: { pos: Vec3Tuple; radius: number }[] | undefined;
  private collision: CollisionWorld | null = null;
  private readonly T: StealthTuning = { ...STEALTH_DEFAULTS };
  private readonly list: Watcher[] = [];
  private readonly byId = new Map<string, Watcher>();
  private readonly sighting: Sighting = { d: 0, off: 0, half: 0, range: 0, lit: 0, crouched: false, running: false, moving: false };
  /** Scene time (s, game time). */
  private t = 0;
  /** Bumped on every scene change: a fade's continuation from an old scene does nothing. */
  private gen = 0;
  private spottedBy: string | null = null;
  private spottedT = 0;
  private fading = false;
  /** The most aware watcher's meter (this frame), for feedback and probes. */
  private topMeter = 0;
  // the dampener
  private dDef: DampenerDef | null = null;
  private cell: DampenerCell | null = null;
  private device: THREE.Object3D | null = null;
  private led: THREE.MeshLambertMaterial | null = null;
  private held = false;
  private dampHum: AudioHandle | null = null;
  /** Seconds left of a chase's burst (burnDampener): on, paid for up front, no drain. */
  private burstLeft = 0;
  // reused event payloads (EventBus emit is allocation-free when the payload is)
  private readonly evState = { id: '', state: 'unaware' as WatcherState };
  private readonly evSpotted = { id: '' };
  private readonly evPower = { on: false, empty: false, refused: false };
  private readonly evLow = { level: 0 };

  init(ctx: GameContext): void {
    this.ctx = ctx;
  }

  // ---------------------------------------------------------------- API

  /** The scene has stealth data and its flag (if any) is set: watchers watch. */
  get active(): boolean {
    const d = this.def;
    if (!d) return false;
    return !d.flag || !!this.ctx.flags.get(d.flag);
  }
  /** Every watcher of the scene (in data order). */
  get watchers(): readonly Watcher[] {
    return this.list;
  }
  watcher(id: string): Watcher | null {
    return this.byId.get(id) ?? null;
  }
  /** She has been seen this visit (the fade and the restart are on their way). */
  get spotted(): string | null {
    return this.spottedBy;
  }
  /** The most aware watcher's meter now (0..1). */
  get suspicion(): number {
    return this.topMeter;
  }
  /** The scene has a dampener and she has it (its flag set). */
  get hasDampener(): boolean {
    const d = this.dDef;
    if (!d || !this.cell) return false;
    return !d.flag || !!this.ctx.flags.get(d.flag);
  }
  /** The Suit key (Q / pad X) is the dampener's here: SuitOverlay stands aside. */
  get claimsSuitKey(): boolean {
    return this.hasDampener;
  }
  get dampenerOn(): boolean {
    return !!this.cell?.on;
  }
  /** Charge 0..1 (0 without a dampener). */
  get dampenerLevel(): number {
    return this.cell?.level ?? 0;
  }

  /** A scene's model on a watcher (in enter()): placed at its feet and turned with it each frame. */
  bind(id: string, body: THREE.Object3D | null): void {
    const w = this.byId.get(id);
    if (!w) {
      console.warn(`[stealth] bind: no watcher "${id}" in scene ${this.sceneId}`);
      return;
    }
    w.body = body;
    if (body) this.place(w);
  }

  /**
   * Hold a watcher where it stands (a guard stops walking), turned to `o.yaw` (degrees, model turn;
   * default its yaw now), optionally moved to `o.at` first (staging: a guard posted at a door, a
   * probe); it still watches. `null` lets it go: a guard picks its patrol up where it left it (one
   * moved with `at` steps back onto it). Unreal: the watcher's "hold" (a Sequencer or level script stop).
   */
  hold(id: string, o: { yaw?: number; at?: THREE.Vector3 | Vec3Tuple } | null): void {
    const w = this.byId.get(id);
    if (!w) return;
    if (!o) {
      w.held = false;
      if (w.walker) w.pos.set(w.walker.x, w.walker.y, w.walker.z);
      return;
    }
    w.held = true;
    if (o.at) {
      if (Array.isArray(o.at)) w.pos.set(o.at[0], o.at[1], o.at[2]);
      else w.pos.copy(o.at as THREE.Vector3);
    }
    w.holdYaw = o.yaw ?? w.yaw;
    if (o.yaw !== undefined) w.yaw = o.yaw;
    w.eye.set(w.pos.x, w.pos.y + w.eyeHeight, w.pos.z);
    this.place(w);
  }

  /** Set the dampener's charge (0..1 of full): a scene's own start (a restore) or a probe. */
  setDampenerCharge(level: number): void {
    const c = this.cell;
    if (!c) return;
    c.charge = c.capacity * clamp01(level);
  }

  /** Switch the dampener on or off (as the Suit key does). False when it cannot (none, or too flat). */
  setDampener(on: boolean): boolean {
    const cell = this.cell;
    if (!cell || (on && !this.hasDampener)) return false;
    if (on === cell.on) return true;
    const ctx = this.ctx;
    if (!on) {
      cell.switchOff();
      ctx.audio.play(STEALTH_AUDIO.dampOff, { volume: 0.5, reverb: 0.05 });
      this.stopHum(0.15);
      this.lowerDevice();
      this.power(false, false, false);
      return true;
    }
    if (!cell.switchOn()) {
      // too flat: a dead click, the bar says FLAT
      ctx.audio.play(STEALTH_AUDIO.dampOff, { volume: 0.3, reverb: 0.05 });
      this.power(false, false, true);
      return false;
    }
    ctx.audio.play(STEALTH_AUDIO.dampOn, { volume: 0.55, reverb: 0.05 });
    if (!this.dampHum) this.dampHum = ctx.audio.play(STEALTH_AUDIO.dampHum, { loop: true, volume: 0, reverb: 0, fadeIn: 0.25 });
    this.dampHum.setVolume(DAMP_HUM_VOLUME, 0.25);
    this.dampHum.setRate(DAMP_HUM_RATE, 0);
    this.raiseDevice();
    this.power(true, false, false);
    return true;
  }

  /**
   * Burn the dampener for a chase (ChaseSystem.burn): `cost` (a share of a full charge) spent at
   * once, then on for `seconds` with no further drain, off by itself after. False (a dead click,
   * `dampener:power { refused }`) without the dampener or with less than `cost` left.
   */
  burnDampener(cost: number, seconds: number): boolean {
    const cell = this.cell;
    const ctx = this.ctx;
    if (!cell || !this.hasDampener) return false;
    if (cell.level < cost || cost <= 0) {
      ctx.audio.play(STEALTH_AUDIO.dampOff, { volume: 0.3, reverb: 0.05 });
      this.power(false, false, true);
      return false;
    }
    cell.charge = Math.max(0, cell.charge - cost * cell.capacity);
    cell.on = true;
    this.burstLeft = seconds;
    ctx.audio.play(STEALTH_AUDIO.dampOn, { volume: 0.55, reverb: 0.05 });
    if (!this.dampHum) this.dampHum = ctx.audio.play(STEALTH_AUDIO.dampHum, { loop: true, volume: 0, reverb: 0, fadeIn: 0.1 });
    this.dampHum.setVolume(DAMP_HUM_VOLUME * 1.4, 0.1);
    this.dampHum.setRate(DAMP_HUM_RATE * 1.25, 0.1);
    this.raiseDevice();
    this.power(true, false, false);
    return true;
  }

  /** A chase's burst is running (seconds left; 0: none). */
  get burst(): number {
    return this.burstLeft;
  }

  // ---------------------------------------------------------------- scene lifetime

  prepareScene(scene: GameScene): void {
    this.reset();
    const def = scene.def.stealth ?? null;
    this.sceneId = scene.id;
    if (!def) return;
    this.def = def;
    this.zones = scene.def.lightZones;
    this.collision = scene.collision;
    stealthTuning(scene.def.tuning as Record<string, number | { value: number }> | undefined, this.T);
    const marks = scene.def.marks ?? {};
    const paths = scene.def.paths ?? {};
    for (const [id, wd] of Object.entries(def.watchers ?? {})) {
      const pa = wd.path ? paths[wd.path] : undefined;
      const mk = wd.at ? marks[wd.at] : undefined;
      const at = mk ? { pos: mk.pos, yaw: mk.yaw ?? (mk.face ? yawToward(mk.pos[0], mk.pos[2], mk.face[0], mk.face[1]) : 0) } : null;
      const w = new Watcher(id, wd, pa ? pa.points : null, pa?.speed ?? 0, at);
      this.list.push(w);
      this.byId.set(id, w);
    }
    const dd = def.dampener;
    if (dd) {
      this.dDef = dd;
      this.cell = new DampenerCell(dd.charge, dd.recharge, dd.low, dd.minOn ?? 0.1, dd.start ?? 1);
      this.buildDevice(scene);
    }
  }

  onSceneExit(): void {
    const ctx = this.ctx;
    if (this.def) {
      ctx.renderer.setStatic('stealth', 0);
      ctx.renderer.setStatic('stealth:spotted', 0);
      ctx.renderer.setVignetteShare?.('stealth', 0);
      ctx.suit.setThreat('stealth', null);
      ctx.audio.setThreatDistance('stealth', null);
      ctx.input.unlock('stealth:spotted');
      ctx.hud.setDampener?.(0, '');
    }
    if (this.held) ctx.player.arms.hide();
    this.reset();
  }

  private reset(): void {
    this.gen++;
    this.def = null;
    this.zones = undefined;
    this.collision = null;
    this.list.length = 0;
    this.byId.clear();
    this.t = 0;
    this.spottedBy = null;
    this.spottedT = 0;
    this.fading = false;
    this.topMeter = 0;
    this.dDef = null;
    this.cell = null;
    this.device = null;
    this.led?.dispose();
    this.led = null;
    this.held = false;
    this.dampHum = null;
    this.burstLeft = 0;
  }

  // ---------------------------------------------------------------- frame

  update(dt: number, ctx: GameContext): void {
    if (!this.def) return;
    this.t += dt;
    const playing = ctx.state === 'playing';
    this.updateDampener(dt, ctx, playing);
    if (this.spottedBy) {
      this.updateSpotted(dt, ctx);
      return;
    }
    const watching = playing && this.active;
    const T = this.T;
    // her eye: the camera through her own eyes (else her feet + the eye height)
    const p = ctx.player;
    if (ctx.activeCamera === p.camera) _her.copy(p.camera.position);
    else _her.set(p.position.x, p.position.y + (p.state.crouched ? 0.9 : 1.5), p.position.z);
    const zoneLit = zoneLight(_her.x, _her.z, this.zones, T.stealthAmbient);
    const s = this.sighting;
    s.crouched = p.state.crouched;
    s.running = p.state.running;
    s.moving = p.state.moving;
    const dampOn = !!this.cell?.on;
    let top = 0;
    let nearestGuard = Infinity;
    let topGuardD = Infinity;
    let topGuardM = 0;
    let alerted: Watcher | null = null;
    for (let i = 0; i < this.list.length; i++) {
      const w = this.list[i];
      if (watching) this.move(w, dt, T);
      w.sweepT += watching ? dt : 0;
      const sw = w.def.sweep;
      w.look = w.yaw + (sw && w.mind.state === 'unaware' ? sweepOffset(w.sweepT, sw.deg, sw.period) : 0);
      w.eye.set(w.pos.x, w.pos.y + w.eyeHeight, w.pos.z);
      const d = w.eye.distanceTo(_her);
      w.distance = d;
      // in view: cone, range, a clear line (see-through boxes never hide her)
      let inView = false;
      let off = 180;
      if (watching && d <= w.def.range) {
        off = offCentreDeg(w.eye.x, w.eye.z, w.look, _her.x, _her.z);
        if (off <= w.half && d > 1e-3) {
          _dir.subVectors(_her, w.eye).multiplyScalar(1 / d);
          inView = !this.collision || this.collision.raycast(w.eye, _dir, Math.max(0, d - 0.15), true) === null;
        }
      }
      w.dampened = dampOn && (w.def.kind === 'scanner' || d > T.stealthDampenerNear);
      w.inView = inView && !w.dampened;
      // a guard's torch: inside it she is in full light
      const torch = w.def.torch;
      s.lit = w.def.kind === 'scanner' || (torch && d <= torch.range && off <= torch.cone / 2) ? 1 : zoneLit;
      s.d = d;
      s.off = off;
      s.half = w.half;
      s.range = w.def.range;
      w.rate = w.inView ? fillRate(s, T) : 0;
      if (w.inView) w.lastSeen.copy(_her);
      const change = watching ? w.mind.step(w.rate, w.inView, dt, T) : this.calmStep(w, dt, T);
      if (change) this.onChange(w, change);
      if (w.mind.state === 'alerted' && !alerted) alerted = w;
      if (w.mind.meter > top) top = w.mind.meter;
      if (w.def.kind === 'guard') {
        if (d < nearestGuard) nearestGuard = d;
        if (w.mind.meter >= topGuardM) {
          topGuardM = w.mind.meter;
          topGuardD = d;
        }
      }
      this.place(w);
      this.sounds(w, ctx, watching);
    }
    this.topMeter = top;
    this.feedback(ctx, top, topGuardD, topGuardM, nearestGuard, watching);
    if (alerted) this.spot(alerted, ctx);
  }

  /** Out of play (a cutscene, the flag not set): meters run down, nothing new is seen. */
  private calmStep(w: Watcher, dt: number, T: StealthTuning): MindChange {
    if (w.mind.meter <= 0 && w.mind.state === 'unaware') return '';
    return w.mind.step(0, false, dt, T);
  }

  /** A guard walks its patrol while unaware; suspicious it stops and turns to what it saw. */
  private move(w: Watcher, dt: number, T: StealthTuning): void {
    const st = w.mind.state;
    let want = w.restYaw;
    w.moving = false;
    if (w.held && st === 'unaware') {
      want = w.holdYaw;
    } else if (w.def.kind === 'guard' && st === 'unaware' && w.walker && !w.held) {
      const walked = w.walker.step(dt);
      w.pos.set(w.walker.x, w.walker.y, w.walker.z);
      w.moving = w.walker.moving;
      want = w.walker.yaw;
      w.stepLeft -= walked;
    } else if (st !== 'unaware' && w.def.kind === 'guard') {
      want = yawToward(w.pos.x, w.pos.z, w.lastSeen.x, w.lastSeen.z);
    }
    if (w.def.kind === 'scanner') want = w.held ? w.holdYaw : w.restYaw;
    const dy = deltaDeg(w.yaw, want);
    const stepDeg = T.stealthTurnRate * dt;
    w.yaw += Math.abs(dy) <= stepDeg ? dy : Math.sign(dy) * stepDeg;
  }

  private place(w: Watcher): void {
    const b = w.body;
    if (!b) return;
    b.position.copy(w.pos);
    b.rotation.y = (w.yaw * Math.PI) / 180;
  }

  private onChange(w: Watcher, change: MindChange): void {
    const ctx = this.ctx;
    const guard = w.def.kind === 'guard';
    if (change === 'suspicious') {
      ctx.audio.play(guard ? STEALTH_AUDIO.stop : STEALTH_AUDIO.scannerChirp, { volume: guard ? 0.7 : 0.55, position: w.eye, refDistance: 2 });
    } else if (change === 'unaware' && guard) {
      ctx.audio.play(STEALTH_AUDIO.calm, { position: w.eye, refDistance: 2 });
      w.stepLeft = STEP_EVERY * 0.5;
    }
    this.evState.id = w.id;
    this.evState.state = w.mind.state;
    ctx.events.emit('stealth:state', this.evState);
  }

  /** A watcher's sounds: a guard's steps, radio and suit static; a scanner's hum. Started on the first frame they are wanted. */
  private sounds(w: Watcher, ctx: GameContext, watching: boolean): void {
    const audio = ctx.audio;
    if (!watching) {
      w.staticLoop?.setVolume(0, 0.3);
      w.radioLoop?.setVolume(0, 0.3);
      w.humLoop?.setVolume(0, 0.3);
      return;
    }
    if (w.def.kind === 'guard') {
      if (w.stepLeft <= 0) {
        w.stepLeft += STEP_EVERY;
        audio.play(STEALTH_AUDIO.step, { volume: 0.75, position: w.pos, refDistance: 1.5 });
      }
      if (!w.radioLoop) w.radioLoop = audio.play(STEALTH_AUDIO.radio, { loop: true, volume: 0, position: w.eye, refDistance: 1.5, offset: (w.id.length * 1.37) % 5 });
      w.radioLoop.setPosition(w.eye);
      w.radioLoop.setVolume(RADIO_VOLUME, 0.2);
      if (!w.staticLoop) w.staticLoop = audio.play(STEALTH_AUDIO.suitStatic, { loop: true, volume: 0, position: w.eye, refDistance: 1, rolloff: 0, threat: true, noCaption: true, offset: (w.id.length * 0.71) % 3 });
      w.staticLoop.setPosition(w.eye);
      w.staticLoop.setVolume(GUARD_STATIC_VOLUME * threatGain(w.distance) * suspicionGain(w.mind.meter), 0.1);
    } else {
      if (!w.humLoop) w.humLoop = audio.play(STEALTH_AUDIO.scannerHum, { loop: true, volume: 0, position: w.eye, refDistance: 1.5, offset: (w.id.length * 0.9) % 4 });
      w.humLoop.setVolume(SCANNER_HUM_VOLUME * (w.dampened ? 0.55 : 1) * (1 + 0.6 * w.mind.meter), 0.15);
      w.humLoop.setRate(w.dampened ? 0.94 : 1 + 0.06 * w.mind.meter, 0.2);
    }
  }

  /** The most aware watcher's meter on the picture and her suit; the nearest guard on her steps. */
  private feedback(ctx: GameContext, top: number, guardD: number, guardM: number, nearestGuard: number, watching: boolean): void {
    const calm = ctx.settings.get('reduceFlashing');
    ctx.renderer.setStatic('stealth', suspicionStatic(top));
    ctx.renderer.setVignetteShare?.('stealth', suspicionVignette(top, this.t, calm));
    if (guardM > 0 && guardD < SUIT_FAR) ctx.suit.setThreat('stealth', guardD + (SUIT_FAR - guardD) * (1 - guardM));
    else ctx.suit.setThreat('stealth', null);
    ctx.audio.setThreatDistance('stealth', watching && nearestGuard < Infinity ? nearestGuard : null);
  }

  // ---------------------------------------------------------------- spotted

  private spot(w: Watcher, ctx: GameContext): void {
    if (this.spottedBy) return;
    this.spottedBy = w.id;
    this.spottedT = 0;
    this.fading = false;
    ctx.input.lock('stealth:spotted', { move: true });
    ctx.audio.play(STEALTH_AUDIO.spotted, { volume: 0.8, position: w.eye, refDistance: 2.5 });
    if (this.cell?.on) this.setDampener(false);
    this.evSpotted.id = w.id;
    ctx.events.emit('stealth:spotted', this.evSpotted);
  }

  private updateSpotted(dt: number, ctx: GameContext): void {
    const T = this.T;
    this.spottedT += dt;
    // the static surges, then holds under the fade
    const k = clamp01(this.spottedT / 0.35);
    ctx.renderer.setStatic('stealth:spotted', SPOTTED_STATIC * k * (ctx.settings.get('reduceFlashing') ? 0.6 : 1));
    ctx.renderer.setVignetteShare?.('stealth', suspicionVignette(1, this.t, true));
    // the one who saw her turns to her
    const w = this.byId.get(this.spottedBy!);
    if (w) {
      const want = yawToward(w.pos.x, w.pos.z, ctx.player.position.x, ctx.player.position.z);
      const dy = deltaDeg(w.yaw, want);
      const stepDeg = T.stealthTurnRate * dt;
      w.yaw += Math.abs(dy) <= stepDeg ? dy : Math.sign(dy) * stepDeg;
      this.place(w);
    }
    if (this.fading || this.spottedT < T.stealthSpottedHold || ctx.state !== 'playing') return;
    this.fading = true;
    const gen = this.gen;
    void ctx.fade.to(1, T.stealthFadeOut).then((ok) => {
      if (!ok || gen !== this.gen) return;
      this.restart();
    });
  }

  /** Back to the last save if it is this scene's (save.restore, like the chase), else this scene's restart spawn. */
  private restart(): void {
    const ctx = this.ctx;
    const save = ctx.save.load();
    if (save && save.scene === this.sceneId) {
      void ctx.save.restore(save);
      return;
    }
    void ctx.scenes.request(this.sceneId, { spawn: this.def?.restart ?? 'default', fadeOut: 0 });
  }

  // ---------------------------------------------------------------- the dampener

  private updateDampener(dt: number, ctx: GameContext, playing: boolean): void {
    const cell = this.cell;
    if (!cell) return;
    const has = this.hasDampener;
    if (!has) {
      if (cell.on) this.setDampener(false);
      ctx.hud.setDampener?.(0, '');
      return;
    }
    if (playing && !this.spottedBy && ctx.input.wasPressed('suit')) {
      // in a chase with a burst the key burns it (ChaseSystem), else it switches it
      if (ctx.chase?.claimsDampener) {
        if (this.burstLeft <= 0) ctx.chase.burn();
      } else if (this.burstLeft <= 0) this.setDampener(!cell.on);
    }
    if (playing && this.burstLeft > 0) {
      // a burst: paid for up front, no drain; off by itself when it runs out
      this.burstLeft -= dt;
      if (this.burstLeft <= 0) {
        this.burstLeft = 0;
        this.setDampener(false);
      }
    } else if (playing) {
      const change = cell.step(dt);
      if (change === 'empty') {
        ctx.audio.play(STEALTH_AUDIO.dampDie, { volume: 0.6, reverb: 0.1 });
        this.stopHum(0.6);
        this.lowerDevice();
        this.power(false, true, false);
      } else if (change === 'low') {
        this.evLow.level = cell.level;
        ctx.events.emit('dampener:low', this.evLow);
      }
    }
    // the hum sags as the charge runs down
    if (cell.on && this.dampHum) this.dampHum.setRate(DAMP_HUM_RATE * (0.92 + 0.08 * cell.level), 0.2);
    const calm = ctx.settings.get('reduceFlashing');
    if (this.led) this.led.emissiveIntensity = LED_MAX * dampenerLed(cell.on, cell.level, cell.isLow, this.t, calm);
    const mode = cell.on ? (cell.isLow ? 'low' : 'on') : !cell.canSwitchOn ? 'flat' : cell.isLow ? 'low' : '';
    ctx.hud.setDampener?.(cell.level, mode);
  }

  private power(on: boolean, empty: boolean, refused: boolean): void {
    this.evPower.on = on;
    this.evPower.empty = empty;
    this.evPower.refused = refused;
    this.ctx.events.emit('dampener:power', this.evPower);
  }

  private stopHum(fade: number): void {
    this.dampHum?.stop(fade);
    this.dampHum = null;
  }

  /** The device for her hand: a clone of SM_Dampener in the scene's graph, hidden (the load's warm-up compiles it), its LED on a material of ours. */
  private buildDevice(scene: GameScene): void {
    const ctx = this.ctx;
    const box = ctx.assets.getModel(DAMPENER_MODEL);
    // The socket is the jug's base; the box rides a little up and to her left of it, in the palm
    // between the curled fingers and the thumb (socket frame: +X toward her eye, +Y up, +Z her right).
    box.position.set(DAMPENER_HOLD.offset[0], DAMPENER_HOLD.offset[1], DAMPENER_HOLD.offset[2]);
    const dev = new THREE.Group();
    dev.name = 'stealth_dampener';
    dev.add(box);
    dev.visible = false;
    let led: THREE.Mesh | null = null;
    dev.traverse((o) => {
      if (!led && (o as THREE.Mesh).isMesh && o.name === 'emit_led') led = o as THREE.Mesh;
    });
    if (led) {
      const m = createPS1Material({ color: 0x000000, emissive: LED_COLOR });
      m.emissiveIntensity = 0;
      (led as THREE.Mesh).material = m;
      this.led = m;
    }
    scene.scene.add(dev);
    this.device = dev;
  }

  private raiseDevice(): void {
    const dev = this.device;
    const arms = this.ctx.player.arms;
    if (!dev || this.ctx.activeCamera !== this.ctx.player.camera) return;
    if (!arms.ready(DAMPENER_HOLD.take) && !this.held) return;
    arms.show('leah', { raise: DAMPENER_HOLD.raise });
    void arms.play(DAMPENER_HOLD.take);
    if (!this.held && arms.attach(dev, DAMPENER_HOLD.socket, { blend: 0, release: 'hide' })) this.held = true;
  }

  private lowerDevice(): void {
    if (!this.held) return;
    this.ctx.player.arms.lower(DAMPENER_HOLD.lower);
    this.held = false;
  }
}
