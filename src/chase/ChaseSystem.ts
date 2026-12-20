import * as THREE from 'three';
import type { GameContext } from '../core/Game';
import type { GameScene } from '../core/BaseScene';
import type { BoxCollider, CollisionWorld } from '../core/Collision';
import type { System } from '../core/types';
import type { AudioHandle } from '../audio/AudioSystem';
import type { ChaseDef } from '../data/schema';
import { ThreatPresence } from '../scenes/shared/ThreatPresence';
import { CHASE_DEFAULTS, ChaseMind, ChasePath, chaseTuning, type ChasePhase, type ChaseRules, type ChaseTuning, type LungeAimer } from './chaseLogic';
import { BODY_RADIUS, GATHER_VEER, LAND_FORWARD_KEEP, LUNGE_DOWN, LUNGE_RISE, LUNGE_SLAM, LUNGE_START, LUNGE_STRIKE, lungeBlocks, type LungeAim, type LungeWorld } from './lungeLogic';
import { TRAVERSE_AUDIO, Traversal } from './Traversal';

/** Sounds and music the chase plays (assets.json; captions in subtitles.json). */
export const CHASE_AUDIO = {
  bed: 'music.chase',
  peak: 'music.chase.peak',
  caught: 'sfx.chase.caught',
  burst: 'sfx.chase.burst',
  static: 'sfx.static.suit',
  near: 'sfx.static.suit.near',
} as const;
/** Spread into the `assets` of a scene with a chase (and its traversal points). */
export const CHASE_ASSETS: readonly string[] = [CHASE_AUDIO.bed, CHASE_AUDIO.peak, CHASE_AUDIO.caught, CHASE_AUDIO.burst, CHASE_AUDIO.static, CHASE_AUDIO.near, TRAVERSE_AUDIO.vault, TRAVERSE_AUDIO.scrape];

/** ThreatPresence / setThreatDistance / setStatic owner of the eater. */
const OWNER = 'chase';
/** Input lock owner while caught. */
const CAUGHT_LOCK = 'chase:caught';
/** Its chest screen over its feet (m): the static's source and the sight line's far end on it. */
const CHEST = 1.35;
/** Caught: the screen static's crest. */
const CAUGHT_STATIC = 0.5;
/** Within this many metres it turns its face to her (else it faces along the path). */
const FACE_HER = 5;
/** Within this gap (m along the path) it steps off the line toward her (`reach`). */
const STEP_OFF_GAP = 1.5;

/** The lunge's body against the set: rays at these heights over the road (m: its knees and its chest). */
const SWEEP_LOW = 0.45;
const SWEEP_HIGH = 1.05;
/** The probes for what is ahead of her (and the room at her sides): rays at this height (m), her hip. */
const PROBE_HEIGHT = 0.8;
/**
 * The crash's probe (aim()): rays off her running line at these angles (deg, + left; nearest her
 * heading first) from where she will be when it comes down; a solid AIM_AHEAD_MIN..`chaseLungeReach`
 * m on is a candidate, aimed AIM_INTO m into its face, its line never nearer hers than AIM_WIDE_MIN.
 * Taken only if the first face on its own line (from where it springs) is met, in the air or
 * sliding the rest on the wet road, AIM_AHEAD_MIN..AIM_SEEN_MAX m ahead of her at that moment and
 * within AIM_VIEW_TAN of her line (never glancing off a hoarding beside her, out of her view).
 */
const AIM_FAN_DEG = [0, 6, -6, 12, -12, 18, -18, 22, -22];
const AIM_AHEAD_MIN = 2;
const AIM_INTO = 0.3;
const AIM_WIDE_MIN = 0.6;
const AIM_SEEN_MAX = 4.5;
/** A skid or a tear goes past her on a side with at least this much open ground (m) if it can. */
const AIM_SIDE_ROOM = 2.2;
/** Its real impact (the first face on its own line from where it springs) must be ahead of her within this angle of her line (tan 30 deg: inside her view, and her look kicked toward it). */
const AIM_VIEW_TAN = Math.tan((30 * Math.PI) / 180);

const _her = new THREE.Vector3();
const _p = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _n = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _tan = new THREE.Vector3();
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** What a lunge's body struck, by its collider's name (the set's rows): metal, wire (chain-link), else brick (walls, concrete). */
export function surfaceOf(box: { name?: string; seeThrough?: boolean } | null): 'metal' | 'wire' | 'brick' {
  if (!box) return 'brick';
  const n = (box.name ?? '').toLowerCase();
  if (box.seeThrough || /fence|chain|wire|mesh/.test(n)) return 'wire';
  if (/car|van|bus|barrier|lamp|post|pole|rail|bollard|bin|skip|shutter|hoard|scaffold|sign|cone|box|kiosk|meter|hydrant|cabinet|door/.test(n)) return 'metal';
  return 'brick';
}

/**
 * ChaseSystem (`ctx.chase`): an eater running Leah down along a spline, and (Traversal) the vault
 * points and squeezes she escapes through. Everything is data: scenes.json `chase` (ChaseDef: the
 * path, speeds, catch distance, start gap, what losing sight buys, the dampener's burst, the
 * scripted catch point, the restart spawn), `traversal` (TraversalDef rows) and the scene's
 * `tuning` rows `chase*` / `vault*` / `squeeze*` over CHASE_DEFAULTS (chaseLogic.ts says what each
 * does; the rules there are pure and unit-tested).
 *
 * The run: the scene calls `start()` (a trigger's emit, its own beat); the eater appears
 * `startGap` m behind her along the path (a Catmull-Rom spline through the scene path's points)
 * and follows it, her progress being her position projected onto it. Its speed is a rubber band
 * on the gap (chaseSpeed: faster far behind, slower close, never over `max`, never under `min`, so
 * it always closes on a player who stops). Each frame a ray from its eye (`chaseEyeHeight`) to
 * hers (collision.raycast with `sight`: see-through boxes never hide her) tells whether it sees
 * her; blocked for `chaseSightLose` s it has lost her (`chase:lost { reason: 'sight' }`): it
 * hesitates `losBuy` s at `chaseHesitate` of its speed, then follows the path on at `chaseSearch`
 * until it sees her again (`chase:regained`). Burning the dampener (the Suit key, Q / pad X, while
 * she has it: StealthSystem hands the key over while a chase with a `burst` runs) spends `cost` of
 * a full charge at once for `seconds` of invisibility (`chase:lost { reason: 'burst' }`): it slows
 * the same way and cannot catch her. Close behind her and seeing her (within `chaseLungeRange`)
 * it lunges (`chase:lunge { cause, side }`): a body with momentum (LungeBody, lungeLogic.ts) that
 * gathers, leaps past her shoulder and comes down off its line: into a solid ahead of her, in her view (the
 * sweep: two rays at knee and chest height across its body's width, `SWEEP_LOW`/`SWEEP_HIGH`,
 * never through anything; `chase:slam { x, y, z, speed, surface }`, the surface read off the box
 * hit: `surfaceOf`), or skidding on the wet road, or snagging her coat on the way past (the cause
 * chosen at the gather by `aim()`: a fan of rays along her running line from where she will be,
 * a solid 2-4 m ahead of her within ~22 deg of her heading is what it crashes into, in her view); the strike (`chase:miss { cause, side, x, y, z }`: her shot of adrenaline,
 * `chaseAdrenaline` of a full stamina at once), down on the road scrabbling (`chase:down`), up
 * (`chase:rise`), then on from where its body lies, its speed building from a standstill; no
 * catch while its body is down; at most `chaseLungeMax` a run, `chaseLungeCooldown` from getting
 * up to the next: the scene plays the pounce, the crash, the skid, the tear. A start with `surge` (2.7's reveal) comes at `max` for `chaseSurge` s while further than
 * `chaseSurgeGap` behind her. Within `catchDistance` she is caught (`chase:caught`): her
 * feet held, the static surges ("[Static roars. It has her]"), `chaseCaughtHold` s later the
 * picture fades to black over `chaseFadeOut` and she restarts at the last save if it is this
 * scene's (save.restore through scenes.request, as stealth's spotted does), else at the chase's
 * `restart` spawn. Past `scriptedAt` m along the path the catch is the scene's: `chase:scripted`,
 * the eater stops where it is and the scene takes it over (`eaterPos`, its own model). At the
 * path's end with no scripted point she has escaped. Every end emits `chase:end { result }`.
 *
 * Feel: the eater's static on the eaters' distance curve through ThreatPresence (its static loop,
 * occlusion, her steps' dip, her suit's threat, "[Static roars]" up close, the low caption band,
 * screen snow, its own glow on the bound model); the chase bed (`music.chase`, music bus, a loop
 * at CHASE_BPM) from the start and its peak layer (`music.chase.peak`, locked to it) the scene
 * raises with `setPeak(k)`; her stamina drains at `chaseStamina` of its rate and comes back
 * `chaseRegen` times faster while it runs (fear keeps her going; player tuning, restored at the
 * end). ScreenBreath (screenBreath.ts) is the
 * scene's helper for the windows' suits breathing with the eater's passing.
 *
 * API: `start({ fromS?, surge? })`, `stop(fade?)`, `drive(feet, yaw)` (after `chase:scripted`), `bind(model)` (the scene's eater model: placed on its feet and turned
 * each frame), `burn()`, `scripted()` (the scene takes over now), `setPeak(k, seconds?)`;
 * `active` (running), `phase`, `gap`, `progress` (hers, m), `eaterProgress`, `length`, `lost`,
 * `bursting`, `distance`, `eaterPos` (its feet), `eaterChest`, `eaterSpeed`, `eaterYaw` (deg),
 * `claimsDampener`, `traversal` (vaulting / squeezing / vault(id)). Events: `chase:start`,
 * `chase:lost`, `chase:regained`, `chase:lunge`, `chase:slam`, `chase:miss`, `chase:down`, `chase:rise`, `chase:caught`, `chase:scripted`, `chase:end`,
 * `traverse:vault`, `traverse:squeeze`.
 *
 * Unreal: a ChaseSubsystem (World Subsystem) reading DT_Chase / DT_Traversal / DT_SceneTuning; the
 * eater an actor on a USplineComponent, moved each tick by these rules, its sight a visibility
 * trace on the camera channel; the threat feedback the eater's ThreatPresence component; the
 * music two synced Sound Waves on the Music Sound Class (the peak a volume parameter).
 */
export class ChaseSystem implements System {
  private ctx!: GameContext;
  private def: ChaseDef | null = null;
  private sceneId = '';
  private path: ChasePath | null = null;
  private collision: CollisionWorld | null = null;
  private readonly T: ChaseTuning = { ...CHASE_DEFAULTS };
  private readonly mind = new ChaseMind();
  private readonly R: ChaseRules = {
    base: 0, min: 0, max: 0, catchDistance: 1, startGap: 6, losBuy: 0, scriptedAt: -1, length: 0, T: CHASE_DEFAULTS,
  };
  /** Vault points and squeezes (any scene with `traversal`). */
  readonly traversal = new Traversal();
  private body: THREE.Object3D | null = null;
  private presence: ThreatPresence | null = null;
  private readonly feet = new THREE.Vector3();
  private readonly chest = new THREE.Vector3();
  private yaw = 0;
  private dist = Infinity;
  /** How far (m) it has stepped off its path toward her (her a pace off the line). */
  private reach = 0;
  private t = 0;
  private gen = 0;
  private caughtT = 0;
  private fading = false;
  private bed: AudioHandle | null = null;
  private peakLayer: AudioHandle | null = null;
  private peak = 0;
  private staminaDrain = -1;
  /** Her regen rates (walk, idle, crouch) before the chase scaled them (chaseRegen). */
  private readonly regen = [0, 0, 0];
  // reused event payloads
  private readonly evStart = { scene: '', path: '' };
  private readonly evLost = { reason: 'sight' as 'sight' | 'burst' };
  private readonly evEnd = { result: 'stopped' as 'caught' | 'scripted' | 'escaped' | 'stopped' };
  private readonly evNone: Record<string, never> = {};
  private readonly evLunge = { cause: 'skid' as 'slam' | 'skid' | 'tear', side: 1 };
  private readonly evMiss = { cause: 'skid' as 'slam' | 'skid' | 'tear', side: 1, x: 0, y: 0, z: 0 };
  private readonly evSlam = { x: 0, y: 0, z: 0, speed: 0, surface: 'brick' as 'metal' | 'wire' | 'brick' };
  /** The last solid the lunge's sweep met, and where (world). */
  private sweptBox: BoxCollider | null = null;
  private readonly sweptAt = new THREE.Vector3();
  /** The set's solids for the lunge's body, in the path's frame (allocation-free: scratch vectors). */
  private readonly world: LungeWorld = { sweep: (s0, w0, s1, w1) => this.sweep(s0, w0, s1, w1) };
  /** What it misses her on: a probe of the set beside where she will be. */
  private readonly aimer: LungeAimer = { aim: (es, ew, hs, hw, n, out) => this.aim(es, ew, hs, hw, n, out) };

  init(ctx: GameContext): void {
    this.ctx = ctx;
    this.traversal.init(ctx);
  }

  // ---------------------------------------------------------------- API

  /** The chase is running (the eater pursuing). */
  get active(): boolean {
    return this.mind.phase === 'running';
  }
  get phase(): ChasePhase {
    return this.mind.phase;
  }
  /** The scene has a chase row. */
  get hasChase(): boolean {
    return !!this.def && !!this.path;
  }
  /** The gap along the path (m; + = it is behind her). */
  get gap(): number {
    return this.mind.gap;
  }
  /** Her progress along the path (m), and its. */
  get progress(): number {
    return this.mind.herS;
  }
  get eaterProgress(): number {
    return this.mind.s;
  }
  get length(): number {
    return this.path?.length ?? 0;
  }
  /** It has lost her (no sight, or the burst). */
  get lost(): boolean {
    return this.mind.lost;
  }
  /** Seconds of the dampener's burst left (0: none). */
  get bursting(): number {
    return this.mind.burst;
  }
  /** Horizontal distance between them (m) at the last update. */
  get distance(): number {
    return this.dist;
  }
  /** The eater's feet and chest (world m; read-only by convention). */
  get eaterPos(): THREE.Vector3 {
    return this.feet;
  }
  get eaterChest(): THREE.Vector3 {
    return this.chest;
  }
  /** Its speed along the path this frame (m/s) and its facing (deg, model turn: 0 faces +Z). */
  get eaterSpeed(): number {
    return this.mind.speed;
  }
  get eaterYaw(): number {
    return this.yaw;
  }
  /** The Suit key burns the dampener (a chase with a burst runs and she has it): StealthSystem stands aside. */
  get claimsDampener(): boolean {
    return this.active && !!this.def?.burst && !!this.ctx.stealth?.hasDampener;
  }
  /** Lunges made this run, and whether its body is in one now (gathering, in the air, down or rising). */
  get lunges(): number {
    return this.mind.lunges;
  }
  get lunging(): boolean {
    return this.mind.lunging();
  }
  /** The lunge's body (read-only by convention): its phase, cause, side, height, heading and skid turn. */
  get lunge(): ChaseMind['body'] {
    return this.mind.body;
  }
  /** The scene's tuning as the chase reads it (for a scene's own helpers: ScreenBreath). */
  get tuning(): Readonly<ChaseTuning> {
    return this.T;
  }

  /** The scene's eater model (in enter()): placed at its feet and turned each frame while it runs. */
  bind(model: THREE.Object3D | null): void {
    this.body = model;
    if (model) this.presence?.attach(model);
  }

  /**
   * Start the chase (the scene's beat): the eater `startGap` m behind her along the path (or at
   * `fromS` m along it: where the scene showed it), the bed up, her stamina eased; `surge`: it
   * comes at full tilt first (chaseSurge). A running chase restarts from where she stands.
   */
  start(opts: { fromS?: number; surge?: boolean } = {}): boolean {
    const ctx = this.ctx;
    const def = this.def;
    const path = this.path;
    if (!def || !path) {
      console.warn(`[chase] start: scene ${this.sceneId} has no chase`);
      return false;
    }
    const p = ctx.player.position;
    const herS = path.project(p.x, p.z);
    const gap = opts.fromS !== undefined ? Math.max(0, herS - opts.fromS) : def.startGap;
    this.mind.start(herS, gap, opts.surge ? this.T.chaseSurge : 0);
    this.reach = 0;
    this.caughtT = 0;
    this.fading = false;
    this.place(ctx, 0);
    if (!this.presence && this.collision) {
      this.presence = new ThreatPresence({ owner: OWNER, pos: this.chest, collision: this.collision });
      if (this.body) this.presence.attach(this.body);
    }
    this.presence?.start(ctx);
    if (this.body) this.body.visible = true;
    // the bed and its peak layer, started together (locked: the peak is two of the bed's loops)
    this.bed?.stop(0.2);
    this.peakLayer?.stop(0.2);
    this.bed = ctx.audio.play(CHASE_AUDIO.bed, { loop: true, volume: 0, fadeIn: 0.5 });
    this.bed.setVolume(this.T.chaseMusicVolume, 0.5);
    this.peakLayer = ctx.audio.play(CHASE_AUDIO.peak, { loop: true, volume: 0 });
    this.peak = 0;
    // fear keeps her going: her stamina drains slower and comes back faster while it runs
    const pt = ctx.player.tuning;
    if (this.staminaDrain < 0) {
      this.staminaDrain = pt.staminaDrain;
      this.regen[0] = pt.regenWalk;
      this.regen[1] = pt.regenIdle;
      this.regen[2] = pt.regenCrouch;
    }
    pt.staminaDrain = this.staminaDrain * this.T.chaseStamina;
    pt.regenWalk = this.regen[0] * this.T.chaseRegen;
    pt.regenIdle = this.regen[1] * this.T.chaseRegen;
    pt.regenCrouch = this.regen[2] * this.T.chaseRegen;
    this.evStart.scene = this.sceneId;
    this.evStart.path = def.path;
    ctx.events.emit('chase:start', this.evStart);
    return true;
  }

  /**
   * End the chase here (the scene's own end): the eater stops, the music fades over `fade` s (a
   * cut at ~0.05: 2.7's grab), nothing restarts.
   */
  stop(fade = 1.2): void {
    if (this.mind.phase === 'idle') return;
    const was = this.mind.phase;
    this.mind.phase = 'idle';
    this.finish(was === 'running' ? 'stopped' : null, fade);
  }

  /**
   * After `chase:scripted` the scene moves the eater itself (2.7's last stretch): its feet
   * (world m) and facing (deg, model turn) each frame keep the static, her steps' dip, her suit
   * and the low caption band on it. Allocation-free; ignored unless the phase is `scripted`.
   */
  drive(feet: THREE.Vector3, yawDeg: number): void {
    if (this.mind.phase !== 'scripted') return;
    const ctx = this.ctx;
    this.feet.copy(feet);
    this.chest.set(feet.x, feet.y + CHEST, feet.z);
    this.yaw = yawDeg;
    const p = ctx.player.position;
    const dx = p.x - feet.x;
    const dz = p.z - feet.z;
    this.dist = Math.sqrt(dx * dx + dz * dz);
    const b = this.body;
    if (b) {
      b.position.copy(feet);
      b.rotation.y = (yawDeg * Math.PI) / 180;
    }
    this.presence?.update(ctx, this.t);
  }

  /** The scene takes the eater over now (its scripted catch): `chase:scripted`, the chase ends. */
  scripted(): void {
    if (this.mind.phase !== 'running') return;
    this.mind.phase = 'scripted';
    this.onScripted();
  }

  /**
   * Burn the dampener (the Suit key during a chase with a `burst`): `cost` of a full charge for
   * `seconds` invisible to it. False when it cannot (no chase, no dampener, not enough charge).
   */
  burn(): boolean {
    const b = this.def?.burst;
    if (!b || this.mind.phase !== 'running' || this.mind.burst > 0) return false;
    const st = this.ctx.stealth;
    if (!st?.burnDampener(b.cost, b.seconds)) return false;
    this.ctx.audio.play(CHASE_AUDIO.burst, { volume: 0.6, reverb: 0.1 });
    this.mind.burn(b.seconds);
    return true;
  }

  /** Raise the peak layer (0..1 of `chasePeakVolume`) over `seconds` (the final stretch). */
  setPeak(k: number, seconds = 1.5): void {
    this.peak = clamp01(k);
    this.peakLayer?.setVolume(this.T.chasePeakVolume * this.peak, seconds);
  }

  // ---------------------------------------------------------------- scene lifetime

  prepareScene(scene: GameScene): void {
    this.reset();
    this.sceneId = scene.id;
    chaseTuning(scene.def.tuning as Record<string, number | { value: number }> | undefined, this.T);
    this.traversal.setup(scene, this.T);
    const def = scene.def.chase ?? null;
    if (!def) return;
    const pa = scene.def.paths?.[def.path];
    if (!pa || pa.points.length < 2) {
      console.warn(`[chase] scene ${scene.id}: chase path "${def.path}" missing`);
      return;
    }
    this.def = def;
    this.path = new ChasePath(pa.points);
    this.collision = scene.collision;
    const R = this.R;
    R.base = def.speed.base;
    R.min = def.speed.min;
    R.max = def.speed.max;
    R.catchDistance = def.catchDistance;
    R.startGap = def.startGap;
    R.losBuy = def.losBuy;
    R.scriptedAt = def.scriptedAt ?? -1;
    R.length = this.path.length;
    R.T = this.T;
    // no lunge where the path leaves the road (its arcs over the lot wall and the heap)
    const ys: number[] = [];
    const ss: number[] = [];
    for (const q of pa.points) {
      ys.push(q[1]);
      ss.push(this.path.project(q[0], q[2]));
    }
    R.lungeBlocks = lungeBlocks(ys, ss);
    this.path.pointAt(0, this.feet);
  }

  onSceneExit(): void {
    const ctx = this.ctx;
    if (this.def) {
      ctx.renderer.setStatic('chase:caught', 0);
      ctx.input.unlock(CAUGHT_LOCK);
      this.presence?.stop(ctx);
      this.bed?.stop(0.3);
      this.peakLayer?.stop(0.3);
    }
    this.traversal.reset();
    this.reset();
  }

  private reset(): void {
    this.gen++;
    this.def = null;
    this.path = null;
    this.collision = null;
    this.mind.phase = 'idle';
    this.mind.s = this.mind.herS = this.mind.gap = this.mind.speed = 0;
    this.mind.lost = false;
    this.mind.burst = this.mind.hesitate = this.mind.blockedT = 0;
    this.mind.body.reset();
    this.mind.w = this.mind.y = 0;
    this.mind.lunges = this.mind.lungeWait = this.mind.surge = 0;
    this.mind.lungeEvents = 0;
    this.sweptBox = null;
    this.reach = 0;
    this.body = null;
    this.presence = null;
    this.bed = this.peakLayer = null;
    this.peak = 0;
    this.dist = Infinity;
    this.t = 0;
    this.caughtT = 0;
    this.fading = false;
    this.staminaDrain = -1; // SceneManager restores the player's tuning on exit
  }

  // ---------------------------------------------------------------- frame

  update(dt: number, ctx: GameContext): void {
    this.traversal.update(dt, ctx);
    const path = this.path;
    if (!this.def || !path) return;
    this.t += dt;
    const phase = this.mind.phase;
    if (phase === 'scripted') return; // the scene drives it (drive())
    if (phase === 'caught') {
      this.updateCaught(dt, ctx);
      return;
    }
    if (phase !== 'running') return;
    // the threat stays present in a cutscene (ThreatPresence trims it under the score); the pursuit waits for play
    if (ctx.state !== 'playing') {
      this.presence?.update(ctx, this.t);
      return;
    }
    const p = ctx.player;
    const herS = path.project(p.position.x, p.position.z, this.mind.herS, this.T.chaseProjectWindow);
    // sight: its eye to hers, see-through boxes never hiding her
    if (ctx.activeCamera === p.camera) _her.copy(p.camera.position);
    else _her.set(p.position.x, p.position.y + 1.5, p.position.z);
    let clear = true;
    if (this.collision) {
      _dir.set(this.feet.x, this.feet.y + this.T.chaseEyeHeight, this.feet.z);
      const ex = _dir.x;
      const ey = _dir.y;
      const ez = _dir.z;
      _dir.subVectors(_her, _dir);
      const d = _dir.length();
      if (d > 0.2) {
        _dir.multiplyScalar(1 / d);
        _tan.set(ex, ey, ez);
        clear = this.collision.raycast(_tan, _dir, Math.max(0, d - 0.15), true) === null;
      }
    }
    // her offset across the path (+ left of the way it runs): where a lunge throws itself
    path.pointAt(herS, _a);
    path.tangentAt(herS, _n);
    const herW = (p.position.x - _a.x) * _n.z - (p.position.z - _a.z) * _n.x;
    const change = this.mind.step(dt, herS, clear, this.R, herW, this.collision ? this.world : null, this.aimer);
    this.place(ctx, dt, clear);
    this.presence?.update(ctx, this.t);
    // the near miss: the gather, the strike (her shot of adrenaline), the slam, down, up
    const le = this.mind.lungeEvents;
    if (le) this.lungeEvents(ctx, le);
    if (change === 'lost') {
      this.evLost.reason = this.mind.burst > 0 ? 'burst' : 'sight';
      ctx.events.emit('chase:lost', this.evLost);
    } else if (change === 'regained') ctx.events.emit('chase:regained', this.evNone);
    else if (change === 'scripted') {
      this.onScripted();
      return;
    } else if (change === 'escaped') {
      this.finish('escaped', 2);
      return;
    }
    // the catch is feet to feet in 3D: over the heap or the wall on its arc it cannot take her under it
    if (this.mind.catchTest(Math.hypot(this.dist, this.feet.y - p.position.y), this.R)) this.caught(ctx);
  }

  /** The eater on the path at its progress, facing along it (toward her when close); its model with it. */
  private place(ctx: GameContext, dt: number, clear = false): void {
    const path = this.path!;
    const B = this.mind.body;
    // off the line (a lunge's body, or easing back onto the path after one) and up in its arc
    if (this.mind.w !== 0) this.frame(this.mind.s, this.mind.w, this.feet);
    else path.pointAt(this.mind.s, this.feet);
    this.feet.y += this.mind.y;
    const p = ctx.player.position;
    if (B.active) {
      // its body's own heading (the leap, the skid turned broadside, turning back to her as it rises)
      this.reach = 0;
      path.tangentAt(this.mind.s, _tan);
      const ch = Math.cos(B.heading);
      const sh = Math.sin(B.heading);
      const hx = _tan.x * ch + _tan.z * sh;
      const hz = _tan.z * ch - _tan.x * sh;
      this.yaw = ((Math.atan2(hx, hz) + B.spin * B.side) * 180) / Math.PI;
      const dx = p.x - this.feet.x;
      const dz = p.z - this.feet.z;
      this.dist = Math.sqrt(dx * dx + dz * dz);
      this.chest.set(this.feet.x, this.feet.y + CHEST * (B.grounded ? 0.35 : 1), this.feet.z);
      const b = this.body;
      if (b) {
        b.position.copy(this.feet);
        b.rotation.y = (this.yaw * Math.PI) / 180;
      }
      return;
    }
    let dx = p.x - this.feet.x;
    let dz = p.z - this.feet.z;
    let off = Math.sqrt(dx * dx + dz * dz);
    // at her place on the path with her off to its side (a doorway, a corner of the lot): it
    // steps off the line to her (in clear sight, nothing solid between at knee height), so
    // standing a pace off the path is never a stalemate
    let want = clear && this.mind.gap < STEP_OFF_GAP && !this.mind.lost && this.mind.burst <= 0 && off > 1e-3;
    if (want && this.collision) {
      _tan.set(this.feet.x, this.feet.y + 0.5, this.feet.z);
      _dir.set(dx / off, 0, dz / off);
      if (this.collision.raycast(_tan, _dir, off, false) !== null) want = false;
    }
    if (want) this.reach = Math.min(off, this.reach + Math.max(this.R.min, 0.5) * dt);
    else this.reach = Math.max(0, this.reach - 2 * dt);
    if (this.reach > 0 && off > 1e-3) {
      const k = Math.min(this.reach, off) / off;
      this.feet.x += dx * k;
      this.feet.z += dz * k;
      dx = p.x - this.feet.x;
      dz = p.z - this.feet.z;
      off = Math.sqrt(dx * dx + dz * dz);
    }
    this.chest.set(this.feet.x, this.feet.y + CHEST, this.feet.z);
    this.dist = off;
    if (this.dist < FACE_HER && this.dist > 1e-3) this.yaw = (Math.atan2(dx, dz) * 180) / Math.PI;
    else {
      path.tangentAt(this.mind.s, _tan);
      const sgn = this.mind.gap >= 0 ? 1 : -1;
      this.yaw = (Math.atan2(_tan.x * sgn, _tan.z * sgn) * 180) / Math.PI;
    }
    const b = this.body;
    if (b) {
      b.position.copy(this.feet);
      b.rotation.y = (this.yaw * Math.PI) / 180;
    }
  }

  /** The lunge's moments as events (several can fall in one frame: the slam is the strike). */
  private lungeEvents(ctx: GameContext, le: number): void {
    const B = this.mind.body;
    if (le & LUNGE_START) {
      this.evLunge.cause = B.cause;
      this.evLunge.side = B.side;
      ctx.events.emit('chase:lunge', this.evLunge);
    }
    if (le & LUNGE_SLAM) {
      const e = this.evSlam;
      if (this.sweptBox) {
        e.x = this.sweptAt.x;
        e.y = this.sweptAt.y;
        e.z = this.sweptAt.z;
      } else {
        e.x = this.chest.x;
        e.y = this.chest.y;
        e.z = this.chest.z;
      }
      e.speed = B.impact;
      e.surface = surfaceOf(this.sweptBox);
      ctx.events.emit('chase:slam', e);
    }
    if (le & LUNGE_STRIKE) {
      const st = ctx.player.state;
      st.stamina = Math.min(1, st.stamina + this.T.chaseAdrenaline);
      const m = this.evMiss;
      m.cause = B.slammed ? 'slam' : B.cause === 'slam' ? 'skid' : B.cause;
      m.side = B.side;
      m.x = this.chest.x;
      m.y = this.chest.y;
      m.z = this.chest.z;
      ctx.events.emit('chase:miss', m);
    }
    if (le & LUNGE_DOWN) ctx.events.emit('chase:down', this.evNone);
    if (le & LUNGE_RISE) ctx.events.emit('chase:rise', this.evNone);
  }

  /** (s, w) of the path frame to the world (x, z; y the path's ground) into `out`. */
  private frame(s: number, w: number, out: THREE.Vector3): THREE.Vector3 {
    const path = this.path!;
    path.pointAt(s, out);
    path.tangentAt(s, _n);
    out.x += _n.z * w;
    out.z -= _n.x * w;
    return out;
  }

  /**
   * LungeWorld.sweep: its body from (s0, w0) to (s1, w1) against the set (every solid, chain-link
   * too: a body is not a line of sight), rays at its knees and its chest; the share of the way it
   * gets before a face (BODY_RADIUS short of it), or -1.
   */
  private sweep(s0: number, w0: number, s1: number, w1: number): number {
    const col = this.collision;
    if (!col) return -1;
    this.frame(s0, w0, _a);
    this.frame(s1, w1, _b);
    const dx = _b.x - _a.x;
    const dz = _b.z - _a.z;
    const L = Math.sqrt(dx * dx + dz * dz);
    if (L < 1e-5) return -1;
    _dir.set(dx / L, 0, dz / L);
    let best = Infinity;
    let box: BoxCollider | null = null;
    for (let k = 0; k < 2; k++) {
      _tan.set(_a.x, _a.y + (k ? SWEEP_HIGH : SWEEP_LOW), _a.z);
      const hit = col.raycast(_tan, _dir, L + BODY_RADIUS, false);
      if (hit && hit.dist < best && !hit.box.soft) {
        best = hit.dist;
        box = hit.box;
      }
    }
    if (!box || best > L + BODY_RADIUS) return -1;
    this.sweptBox = box;
    this.sweptAt.set(_a.x + _dir.x * best, _a.y + SWEEP_HIGH, _a.z + _dir.z * best);
    return Math.max(0, Math.min(1, (best - BODY_RADIUS) / L));
  }

  /**
   * LungeAimer.aim: what it will miss her on. A fan of rays at her hip (AIM_FAN_DEG) from where she
   * will be when it comes down (her lead speed over the gather and the leap), along her running
   * line: of the solids that qualify (above), the one it would hit furthest ahead of her, nearest
   * her line, is what it is thrown into (`slam`, the aim's `past` and `wide`): it crashes ahead of
   * her, near the middle of her view. Nothing qualifying: it skids past her (the odd lunges, to her
   * left) or tears at her coat (the even, to her right), on the other side if that one is tighter
   * than AIM_SIDE_ROOM (`room()`).
   */
  private aim(es: number, _ew: number, hs: number, hw: number, n: number, out: LungeAim): void {
    const T = this.T;
    const col = this.collision;
    const path = this.path;
    out.wide = T.chaseLungeWide;
    out.side = n % 2 ? 1 : -1;
    out.cause = n % 2 ? 'skid' : 'tear';
    out.past = -1;
    if (!col || !path) return;
    const v = Math.max(0, this.mind.lead);
    const A = Math.max(0.1, T.chaseLungeAir);
    const sO = Math.min(hs + v * (T.chaseLungeGather + A), path.length);
    this.frame(sO, hw, _a);
    path.tangentAt(sO, _n);
    // where it springs from (it comes on through the gather at about her speed)
    const sSpring = es + v * T.chaseLungeGather;
    // the best crash: the one furthest ahead of her (the longest she sees it lie there), then the
    // nearest the middle of her view
    let bestA = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < AIM_FAN_DEG.length; i++) {
      const th = (AIM_FAN_DEG[i] * Math.PI) / 180;
      const c = Math.cos(th);
      const sn = Math.sin(th);
      // along her line (the tangent) turned th toward +w (left)
      _dir.set(_n.x * c + _n.z * sn, 0, _n.z * c - _n.x * sn);
      _tan.set(_a.x, _a.y + PROBE_HEIGHT, _a.z);
      const hit = col.raycast(_tan, _dir, T.chaseLungeReach / c, false);
      if (!hit || hit.box.soft) continue;
      const along = hit.dist * c;
      if (along < AIM_AHEAD_MIN || along > T.chaseLungeReach) continue;
      // the target: just into the face, on the path frame
      const d = hit.dist + AIM_INTO;
      _b.set(_a.x + _dir.x * d, _a.y, _a.z + _dir.z * d);
      const sT = path.project(_b.x, _b.z, sO, 8);
      path.pointAt(sT, _p);
      path.tangentAt(sT, _tan);
      const wT = (_b.x - _p.x) * _tan.z - (_b.z - _p.z) * _tan.x;
      const dw = wT - hw;
      const side = dw > 0 ? 1 : dw < 0 ? -1 : th >= 0 ? 1 : -1;
      const wide = Math.max(AIM_WIDE_MIN, Math.abs(dw));
      // its own line, from where it springs (veered to that side) to the target: the first face on
      // it is where it really hits; where will she be then? It must be ahead of her and in her view
      this.frame(sSpring, _ew + side * GATHER_VEER, _p);
      const tx = _a.x + _dir.x * d - _p.x;
      const tz = _a.z + _dir.z * d - _p.z;
      const L = Math.hypot(tx, tz);
      if (L < 0.5) continue;
      _b.set(tx / L, 0, tz / L);
      let first = L;
      for (let k = 0; k < 2; k++) {
        _tan.set(_p.x, _p.y + (k ? SWEEP_HIGH : SWEEP_LOW), _p.z);
        const h = col.raycast(_tan, _b, L + BODY_RADIUS, false);
        if (h && !h.box.soft && h.dist < first) first = h.dist;
      }
      // when it gets there: in the air (at most `chaseLungeSpeed`), or, a leap short of it, sliding
      // the rest on the wet road (LAND_FORWARD_KEEP of its speed, `chaseLungeGrip` x g off it)
      const D = Math.max(0, first - BODY_RADIUS);
      const vAir = Math.min(T.chaseLungeSpeed, L / A);
      let tI: number;
      if (D <= vAir * A) tI = D / Math.max(0.1, vAir);
      else {
        const v0 = vAir * LAND_FORWARD_KEEP;
        const dec = Math.max(0.1, T.chaseLungeGrip * 9.81);
        const q = v0 * v0 - 2 * dec * (D - vAir * A);
        if (q <= 0) continue;
        tI = A + (v0 - Math.sqrt(q)) / dec;
      }
      const ix = _p.x + _b.x * D;
      const iz = _p.z + _b.z * D;
      const herAt = hs + v * (T.chaseLungeGather + tI);
      const sI = path.project(ix, iz, herAt, 8);
      path.pointAt(sI, _tan);
      path.tangentAt(sI, _p);
      const wI = (ix - _tan.x) * _p.z - (iz - _tan.z) * _p.x;
      const aI = sI - herAt;
      if (aI < AIM_AHEAD_MIN || aI > AIM_SEEN_MAX || Math.abs(wI - hw) > aI * AIM_VIEW_TAN) continue;
      const score = aI - Math.abs(wI - hw) * 0.5;
      if (score <= bestScore) continue;
      bestScore = score;
      bestA = aI;
      out.cause = 'slam';
      out.side = side;
      out.wide = wide;
      out.past = Math.max(0, sT - sO);
    }
    if (bestA >= 0) return;
    // nothing to crash into ahead: it skids or tears past her on the side with room (so it never
    // glances off a hoarding beside her, unseen): the odd/even side unless that side is the tighter
    const want = out.side;
    const here = Math.min(this.room(hs, hw, want), this.room(sO, hw, want));
    if (here < AIM_SIDE_ROOM) {
      const other = Math.min(this.room(hs, hw, -want), this.room(sO, hw, -want));
      if (other > here) out.side = -want;
    }
  }

  /** Open ground (m, up to AIM_SIDE_ROOM) from her line at `s` toward `sign` (+1 left), at her hip. */
  private room(s: number, w: number, sign: number): number {
    const col = this.collision!;
    const path = this.path!;
    this.frame(s, w, _p);
    path.tangentAt(s, _tan);
    _b.set(_tan.z * sign, 0, -_tan.x * sign);
    _p.y += PROBE_HEIGHT;
    const h = col.raycast(_p, _b, AIM_SIDE_ROOM, false);
    return h && !h.box.soft ? h.dist : AIM_SIDE_ROOM;
  }

  private onScripted(): void {
    this.ctx.events.emit('chase:scripted', this.evNone);
    this.finish('scripted', -1);
  }

  /** An end: the event, the music down (`fade` s; < 0 leaves it to the scene), her stamina back. */
  private finish(result: 'caught' | 'scripted' | 'escaped' | 'stopped' | null, fade: number): void {
    const ctx = this.ctx;
    if (fade >= 0) {
      this.bed?.stop(fade);
      this.peakLayer?.stop(fade);
      this.bed = this.peakLayer = null;
      if (result !== 'caught') this.presence?.release(ctx);
    }
    if (this.staminaDrain >= 0) {
      const pt = ctx.player.tuning;
      pt.staminaDrain = this.staminaDrain;
      pt.regenWalk = this.regen[0];
      pt.regenIdle = this.regen[1];
      pt.regenCrouch = this.regen[2];
      this.staminaDrain = -1;
    }
    if (result) {
      this.evEnd.result = result;
      ctx.events.emit('chase:end', this.evEnd);
    }
  }

  // ---------------------------------------------------------------- caught

  private caught(ctx: GameContext): void {
    this.caughtT = 0;
    this.fading = false;
    ctx.input.lock(CAUGHT_LOCK, { move: true });
    ctx.audio.play(CHASE_AUDIO.caught, { volume: 0.8, position: this.chest, refDistance: 2.5 });
    if (ctx.stealth?.dampenerOn) ctx.stealth.setDampener(false);
    ctx.events.emit('chase:caught', this.evNone);
    this.finish('caught', 0.8);
  }

  private updateCaught(dt: number, ctx: GameContext): void {
    this.caughtT += dt;
    const k = clamp01(this.caughtT / 0.3);
    ctx.renderer.setStatic('chase:caught', CAUGHT_STATIC * k * (ctx.settings.get('reduceFlashing') ? 0.6 : 1));
    this.presence?.update(ctx, this.t);
    if (this.fading || this.caughtT < this.T.chaseCaughtHold || ctx.state !== 'playing') return;
    this.fading = true;
    const gen = this.gen;
    void ctx.fade.to(1, this.T.chaseFadeOut).then((ok) => {
      if (!ok || gen !== this.gen) return;
      this.restart();
    });
  }

  /** Back to the last save if it is this scene's (save.restore during play: scenes.request), else the chase's restart spawn. */
  private restart(): void {
    const ctx = this.ctx;
    const save = ctx.save.load();
    if (save && save.scene === this.sceneId) {
      void ctx.save.restore(save);
      return;
    }
    void ctx.scenes.request(this.sceneId, { spawn: this.def?.restart ?? 'default', fadeOut: 0 });
  }
}
