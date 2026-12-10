import * as THREE from 'three';
import type { GameContext } from '../core/Game';
import type { CollisionWorld } from '../core/Collision';
import type { Surface, System, Vec3Tuple } from '../core/types';
import type { ViewArms } from './ViewArms';
import { FallNet, FALL_NET_FADE_IN, FALL_NET_FADE_OUT } from './fallNet';

/**
 * Every number that shapes how Leah moves. Scenes may adjust it, e.g.
 * young Leah in P.1: `Object.assign(ctx.player.tuning, { walk: 1.2, eyeStand: 1.15 })`.
 * (Assign fields rather than replacing the object, so new fields keep defaults.)
 */
/** The fall net's console warning has been given this session. */
let fallWarned = false;

export const DEFAULT_TUNING = {
  // ---- speeds, m/s. Phase 8 (the owner's playtest: "the walking could be faster, perhaps a sprint"):
  // a purposeful adult walk (was 1.25, a wary trudge) and a real sprint on Run (was 3.4, a laboured jog).
  // Everything that races her is scaled with them: the chase rows (scenes.json `chase.speed`, min above this walk).
  walk: 1.7,
  /** A sprint: Shift / left stick click. ~8 s from fresh (staminaDrain), ~35 m. */
  run: 4.7,
  crouch: 1.05,
  /** Multipliers for walking backwards / sideways: bodies are built to go forward. */
  backpedal: 0.68,
  strafe: 0.82,
  /** Multiplier on walk speed while winded (stamina emptied, not yet recovered). */
  windedWalk: 0.78,
  /** Wading: speed multiplier on surface 'water', and extra head bob (legs lift through the water). */
  wadeSpeed: 0.8,
  wadeBob: 1.15,

  // ---- acceleration, m/s^2: linear ramps, so stops are crisp, never floaty. ----
  /** From rest to walk in ~0.2 s. */
  accel: 7,
  /** Walk to run in ~0.45 s: you feel her push off. */
  runAccel: 4.2,
  /** Walk to stop in ~0.17 s, run to stop in ~0.4 s: momentum, not ice. */
  decel: 8.5,

  // ---- body ----
  eyeStand: 1.6,
  eyeCrouch: 0.95,
  radius: 0.3,
  stepHeight: 0.32,
  /** Seconds to crouch / to stand back up (standing is the heavier move). */
  crouchDownTime: 0.28,
  standUpTime: 0.38,

  // ---- gait: one footstep per stride length; bob is locked to the same phase ----
  /** Phase 8: lengthened with the speeds so the cadence stays human (walk ~2.1 steps/s, sprint ~3.0, crouch ~1.9). */
  strideWalk: 0.8,
  strideRun: 1.55,
  strideCrouch: 0.56,
  /** Vertical bob at walking speed, m (scaled up when running, down when crouched). */
  bobAmount: 0.034,
  /** Side-to-side weight shift, m. */
  swayAmount: 0.016,
  /** Head roll with each step, degrees. */
  rollDeg: 0.5,
  /** Master scale for all camera motion (0 = steady camera); multiplied by the cameraMotion setting. */
  bobScale: 1,
  /** Idle drift: the head is never dead still. Degrees (peak) and Hz; scaled by camera motion. */
  driftDeg: 0.15,
  driftHz: 0.2,
  /** Screen darkening at full breath intensity (0..1): the stamina cue that needs neither sound nor camera motion. */
  exertionDarken: 0.15,
  /** Seconds for bob/sway/roll to glide to rest when she stops (no one-frame snap). */
  bobSettleTime: 0.15,
  /** A step up/down taller than this is heard (an edge 'land' footstep). */
  edgeStepSound: 0.1,
  /** FOV widening at full run, degrees. Small: the sprint is felt in the frame's edges, never a warp (Phase 8: 2 -> 4). */
  runFovKick: 4,

  // ---- stamina (no bar: her breathing tells you) ----
  /** Per second at full run: ~8 s from fresh to empty, ~35 m (the stagger taper stretches 1/drain a little; Phase 8: was 0.19, ~6 s). */
  staminaDrain: 0.15,
  /** Seconds after running before recovery starts. */
  staminaDelay: 0.8,
  /** Extra pause when fully emptied: she has to catch her breath. */
  staminaEmptyDelay: 1.6,
  /** Recovery per second standing still / walking / crouched. */
  regenIdle: 0.2,
  regenWalk: 0.11,
  regenCrouch: 0.24,
  /** Once emptied, Leah can't run again until stamina is back above this. */
  recoverAt: 0.45,
  /**
   * After a run that emptied her, recovery runs at this share of its rate until stamina is back
   * above regenSlowUntil (FEEL p4r8 #8: it refilled in ~5 s, so she could run again while still
   * gasping): able to run again ~4.8 s after the empty (was 3.85), full in ~7.7 s (was 6.6), the
   * body ready about as her breath settles (staminaRegen). FEEL p4r9 #9: 0.7 -> 0.65 (the breath tail test caps it), able to run
   * again ~5.0 s after the empty, full in ~8.0 s.
   */
  regenEmptiedScale: 0.65,
  regenSlowUntil: 0.5,
  /** Below this, run speed tapers towards a stagger. */
  runFadeBelow: 0.3,
};
export type PlayerTuning = typeof DEFAULT_TUNING;

const UP = new THREE.Vector3(0, 1, 0);
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _n = new THREE.Vector3();

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const damp = (cur: number, target: number, rate: number, dt: number): number => cur + (target - cur) * (1 - Math.exp(-rate * dt));

/**
 * Breath intensity follow rates (1/s): rises in ~0.5 s, settles with a ~1.25 s
 * time constant (round 5: 0.6 -> 0.25; round 7: -> 0.8). At 0.25 she was still
 * clearly panting (0.54) when stamina was full and took ~7 s more to go quiet;
 * now the body lags the meter by about a second: breath reaches 0.1 ~1 s
 * after stamina refills, however long the run.
 */
export const BREATH_ATTACK = 2.2;

/**
 * Stamina recovery per second (pure; unit-tested): `base` (regenIdle / regenWalk / regenCrouch),
 * slowed to `regenEmptiedScale` after a run that emptied her (`emptied`) while stamina is under
 * `regenSlowUntil`, eased back to full rate over the last tenth below it (no step in the breath).
 */
export function staminaRegen(base: number, stamina: number, emptied: boolean, t: Pick<PlayerTuning, 'regenEmptiedScale' | 'regenSlowUntil'>): number {
  if (!emptied) return base;
  const k = smoothstep(t.regenSlowUntil - 0.1, t.regenSlowUntil, stamina);
  return base * (t.regenEmptiedScale + (1 - t.regenEmptiedScale) * k);
}
export const BREATH_RELEASE = 0.8;
/**
 * P2 round 2: the release depends on how deep the effort went (the
 * most stamina spent since she was last rested). A run that emptied her keeps
 * BREATH_RELEASE (stamina takes ~6.6 s to come back, the body lags it ~1 s);
 * a shallower one refills in 3-4 s and her breath died with it (stopped at 46 %:
 * 0.70 -> 0.12 in 4 s). Now the release eases down to BREATH_RELEASE_SHALLOW below
 * BREATH_DEPTH_FULL, so any run over ~4 s still leaves a 6-8 s tail.
 */
export const BREATH_RELEASE_SHALLOW = 0.3;
export const BREATH_DEPTH_SHALLOW = 0.5;
export const BREATH_DEPTH_FULL = 1;
/**
 * P2 round 3: after an all-out run (depth from BREATH_TAIL_DEPTH up) the
 * release has a second, slow stage: BREATH_RELEASE while she is still gasping, easing
 * to BREATH_TAIL_RELEASE as her breath falls under BREATH_TAIL_FROM. Breath went
 * 0.94 -> 0.22 in 3.6 s and was gone by ~7 s; now about 0.35 at 5 s, 0.1 at ~9 s and
 * audible (0.05) to ~12 s, each breath slower (breath.rate follows the intensity) and
 * quieter. Shallower runs (depth under BREATH_TAIL_DEPTH) keep their 6-8 s tails.
 */
export const BREATH_TAIL_RELEASE = 0.25;
export const BREATH_TAIL_FROM = 0.45;
export const BREATH_TAIL_DEPTH = 0.7;

/**
 * Breath release rate (1/s) after an effort that spent `depth` (0..1) of her stamina,
 * at breath intensity `intensity` (default 1: the first stage) (pure; unit-tested).
 */
export function breathRelease(depth: number, intensity = 1): number {
  const k = smoothstep(BREATH_DEPTH_SHALLOW, BREATH_DEPTH_FULL, depth);
  const first = BREATH_RELEASE_SHALLOW + (BREATH_RELEASE - BREATH_RELEASE_SHALLOW) * k;
  const tail = THREE.MathUtils.lerp(BREATH_TAIL_RELEASE, first, smoothstep(0.12, BREATH_TAIL_FROM, intensity));
  return THREE.MathUtils.lerp(first, tail, smoothstep(BREATH_TAIL_DEPTH, 0.95, depth));
}

/**
 * Edge landings (P2 round 3, FEEL 5): a ground change is heard only once it has held
 * this many frames (a corner clipped for a frame or two is not a step), and never
 * within LAND_MIN_GAP s of another landing (one bag corner gave four in 0.36 s).
 */
export const EDGE_CONFIRM_FRAMES = 2;
export const LAND_MIN_GAP = 0.25;
/**
 * A landing's loudness by how far she fell: [drop in metres, footstep intensity],
 * linear between points. It was 0.6 + 0.22 x speed, so walking off a 0.9 m stoop (4.2 m/s)
 * hit 1.52, near the top of STEP_LEVELS with the full thump and a double footfall: -14 dBFS
 * RMS, 10-13 dB over her walking steps. Now a drop just past the step height is a firm step,
 * 0.9 m about a heavy step (between a walk and a run step), and only a real fall (2 m and
 * more) is louder than a run. Still the footstep chain, so the body clipper holds it.
 */
export const LAND_INTENSITY: ReadonlyArray<readonly [number, number]> = [
  [0, 0.5],
  [0.4, 0.68],
  [0.9, 0.8],
  [2, 1.15],
  [4, 1.6],
];

/** Footstep intensity of a landing at `speed` m/s (fall height speed^2 / 2g; pure; unit-tested). */
export function landIntensity(speed: number): number {
  const h = (speed * speed) / (2 * 9.8);
  const T = LAND_INTENSITY;
  if (h <= T[0][0]) return T[0][1];
  for (let i = 1; i < T.length; i++) {
    if (h <= T[i][0]) {
      const k = (h - T[i - 1][0]) / (T[i][0] - T[i - 1][0]);
      return T[i - 1][1] + (T[i][1] - T[i - 1][1]) * k;
    }
  }
  return T[T.length - 1][1];
}

/** Seconds between two brushes against soft props (player:brush). */
const BRUSH_GAP = 0.7;

/** PlayerController.lookLimit: a cone the view is held in. */
export interface LookLimit {
  /** Centre yaw, radians (the player's yaw convention: 0 looks down -Z, positive turns left). */
  yaw: number;
  /** Half-width of the yaw cone, radians. */
  yawRange: number;
  pitchMin: number;
  pitchMax: number;
  /** Radians of soft resistance inside each edge (default 0.12). */
  soft?: number;
}

/** An angle wrapped into (-PI, PI]. */
export function wrapAngle(a: number): number {
  a %= Math.PI * 2;
  if (a > Math.PI) a -= Math.PI * 2;
  else if (a <= -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Hold `v` inside [lo, hi] with a soft edge (pure; unit-tested): past the edge it is
 * clamped; within `soft` of an edge, a move toward it (`delta`, the move just applied,
 * as subtracted by the caller: v -= delta) is damped by how deep into the band it is,
 * so the view slows into the limit rather than stopping dead.
 */
export function softLimit(v: number, lo: number, hi: number, soft: number, delta = 0): number {
  if (soft > 0 && delta !== 0) {
    const prev = v + delta;
    if (v > hi - soft && v > prev) v = prev + (v - prev) * Math.max(0.15, (hi - prev) / soft);
    else if (v < lo + soft && v < prev) v = prev + (v - prev) * Math.max(0.15, (prev - lo) / soft);
  }
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * One frame of look input into `out` (yaw/pitch, radians; pure, allocation-free, unit-tested):
 * the mouse/stick deltas as Input gives them (`dx`, `dy`: subtracted, so +dy looks down), Invert Y
 * applied BEFORE the look limit, so the soft band always damps the move actually made
 * (the band was handed the un-inverted dy, so with Invert Y it damped moves away from the edge
 * and let moves into it run to a hard stop: the closet crack became a wall.)
 */
export function applyLook(out: { yaw: number; pitch: number }, dx: number, dy: number, invertY: boolean, limit: LookLimit | null): void {
  const dyS = invertY ? -dy : dy;
  out.yaw -= dx;
  out.pitch -= dyS;
  out.pitch = out.pitch < -1.45 ? -1.45 : out.pitch > 1.45 ? 1.45 : out.pitch;
  if (limit) {
    const soft = limit.soft ?? 0.12;
    out.yaw = limit.yaw + softLimit(wrapAngle(out.yaw - limit.yaw), -limit.yawRange, limit.yawRange, soft, dx);
    out.pitch = softLimit(out.pitch, limit.pitchMin, limit.pitchMax, soft, dyS);
  }
}

/** Fraction of each breath cycle spent inhaling. */
export const INHALE_FRACTION = 0.42;

/**
 * First-person controller. Leah is heavy and human:
 *  - linear accel/decel ramps (crisp, never floaty), slower backwards and sideways,
 *  - a short run that drains stamina; when it empties she is winded and slows,
 *  - head bob, sway, step roll and nod all locked to the footstep phase, so what
 *    you see and hear land together,
 *  - breathing drives a subtle camera rise/fall that matches the synthesised
 *    breaths in AudioSystem (both read `breath`),
 *  - landing dip on a spring, smoothed step-ups/downs, eased crouch,
 *  - collision is sub-stepped (no tunnelling at any speed) and velocity is
 *    projected along walls, so she slides instead of grinding.
 */
export class PlayerController implements System {
  readonly camera = new THREE.PerspectiveCamera(65, 4 / 3, 0.05, 60);
  /** Feet position. */
  readonly position = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  readonly velocity = new THREE.Vector3();
  readonly state = {
    running: false,
    crouched: false,
    moving: false,
    grounded: true,
    surface: 'concrete' as Surface,
    /** 0..1. Emitted as 'player:stamina' when it changes. */
    stamina: 1,
    /** Emptied stamina and not yet recovered past tuning.recoverAt: no running, slower walk. */
    winded: false,
  };

  /** Breathing model, read by AudioSystem to time inhales/exhales. */
  readonly breath = {
    /** 0..1 through the current breath; inhale is [0, INHALE_FRACTION). */
    phase: 0,
    /** Breaths per second. */
    rate: 0.23,
    /** 0 = calm (inaudible), 1 = gasping. */
    intensity: 0,
  };

  /** Details of the most recent footstep, read by AudioSystem when 'player:footstep' fires. */
  readonly lastStep = {
    /** 0..~1.6 loudness: crouch ~0.3, walk ~0.6, run ~1, landings more. */
    intensity: 0.6,
    /** Alternates 0/1 (left/right). */
    foot: 0,
    kind: 'step' as 'step' | 'land' | 'settle',
  };

  tuning: PlayerTuning = { ...DEFAULT_TUNING };
  /** Leah's first-person arms (ViewArms; Game constructs it, it rides on this camera). */
  arms!: ViewArms;

  /** Reused event payloads: footsteps and stamina fire many times a second and must not allocate (listeners read, never keep, them). */
  private readonly stepEvent = { surface: 'concrete' as Surface, running: false, crouched: false };
  private readonly staminaEvent = { value: 1 };

  /** When false the camera is driven by a cutscene. */
  controlsCamera = true;

  /**
   * A cone the view is held in (P.1: young Leah looking out through the crack of a
   * closet door), or null (free look, the default; SceneManager clears it on scene
   * exit). Yaw and pitch in radians: the view stays within `yawRange` of `yaw` and
   * between `pitchMin` and `pitchMax`, eased against the edge over the last `soft`
   * radians (the mouse meets resistance there, never a hard wall). Unreal: clamp the
   * control rotation (PlayerCameraManager ViewYawMin/Max, ViewPitchMin/Max).
   */
  lookLimit: LookLimit | null = null;

  /**
   * A scene's lens push (degrees of vertical FOV), or null for the player's own 65 (SceneManager
   * clears it on scene exit). The view eases to it at `fovRate` (1/s, exponential): a slow lean
   * in at a window, a push onto a photo; the run's FOV kick still adds on top. Unreal: the
   * PlayerCameraManager's FOV, interpolated (SetFOV over time).
   */
  fovTarget: number | null = null;
  fovRate = 4;

  /**
   * A scene's lean (metres), or null for none (SceneManager clears it on scene exit): the eye
   * moves this far forward along the view's heading and `leanDrop` of it down (a quarter by default), eased at
   * `leanRate` (1/s, exponential), while the body stays where it stands: Leah leaning over the
   * radiator to the glass (1.5's window). The scene keeps it short of any surface in front of
   * her eye (the camera has no collision of its own). Unreal: a camera offset on the
   * PlayerCameraManager (or the camera component's relative location), interpolated.
   */
  leanTarget: number | null = null;
  leanRate = 2;
  /** How far the eye drops per metre of lean (0.25: a quarter of it); a long lean over a sill drops less (1.5's window). Reset on scene exit. */
  leanDrop = 0.25;
  private leanAmt = 0;

  /**
   * True: the body is out of play (the end card, a held title shot): no movement, gravity,
   * look, footsteps, landings or breath; the camera stays where it is. SceneManager clears
   * it on scene exit. Unreal: DisableInput + the movement component's MOVE_None.
   */
  frozen = false;

  /**
   * A canned move (the chase's vault, src/chase/Traversal.ts): while set, her feet follow this
   * point (world metres) with no collision, gravity, steps or stamina; the look stays live (an
   * input lock decides). Null on scene exit (SceneManager). Unreal: a root-motion montage (or a
   * timeline driving the capsule with collision off) on the pawn.
   */
  carried: THREE.Vector3 | null = null;
  /**
   * A traversal's camera shaping (Traversal: a vault's tuck and roll, a squeeze's lean on the
   * wall): eye height added (m, negative = lower) and roll (radians), and `traverseSpeed` the
   * share of her speed she keeps (a squeeze's sidestep). Back to 0 / 0 / 1 on scene exit.
   */
  traverseLift = 0;
  traverseRoll = 0;
  traverseSpeed = 1;

  private world: CollisionWorld | null = null;
  private eye = DEFAULT_TUNING.eyeStand;
  /** 0 standing .. 1 crouched, eased with smoothstep. */
  private crouchT = 0;
  private standQueued = false;
  private bobPhase = 0;
  private stepIndex = 0;
  private bobAmp = 0;
  private runBlend = 0;
  private windedBlend = 0;
  private vy = 0;
  private dip = 0;
  private dipVel = 0;
  private stepOffset = 0;
  private regenTimer = 0;
  /** This bout of effort emptied her stamina (cleared once it is full again): staminaRegen slows the refill. */
  private emptied = false;
  /** Most stamina spent (0..1) since she was last rested: sets the breath's release (breathRelease). */
  private effortDepth = 0;
  private lastEmittedStamina = -1;
  private resting = true;
  /** Bob phase velocity (rad/s) on the last moving frame. */
  private phaseRate = 0;
  /** Stop glide: Hermite ease of bobPhase from glideFrom by glideD over bobSettleTime, starting at glideV0. */
  private gliding = false;
  private glideFrom = 0;
  private glideD = 0;
  private glideV0 = 0;
  private glideT = 0;
  private ctx: GameContext | null = null;
  private fovBase = 65;
  private fov = 65;
  private readonly before = new THREE.Vector3();
  /** 0..1: how much the breath is locked to the running stride. */
  private breathLock = 0;
  /** Game-time clock for the idle drift. */
  private driftT = 0;
  /** Edge landing waiting to be confirmed (EDGE_CONFIRM_FRAMES): frames it has held (0 = none), feet height before it. */
  private edgeFrames = 0;
  private edgeFromY = 0;
  /** Game time (driftT) of the last landing sound, and of the last brush against a soft prop. */
  private lastLandAt = -1e9;
  private lastBrushAt = -1e9;
  private readonly brushEvent = { intensity: 0 };
  /** A soft collider pushed her last frame (player:brush fires on a new contact). */
  private brushing = false;
  /** The fall safety net (fallNet.ts): the last solid ground she stood on. */
  readonly fallNet = new FallNet();
  /** Seconds left of the net's fade out before she is put back (< 0: not catching her). */
  private catchT = -1;

  /**
   * Gait phase, radians: a footfall every PI (bob low point), mid-stride at
   * PI/2 + k*PI. AudioSystem reads it to swell the wading drag between steps.
   */
  get gaitPhase(): number {
    return this.bobPhase;
  }

  setWorld(world: CollisionWorld): void {
    this.world = world;
  }

  teleport(pos: Vec3Tuple, yawDeg: number): void {
    this.position.set(pos[0], pos[1], pos[2]);
    this.yaw = THREE.MathUtils.degToRad(yawDeg);
    this.pitch = 0;
    this.velocity.set(0, 0, 0);
    this.vy = 0;
    this.dip = this.dipVel = this.stepOffset = 0;
    this.state.crouched = false;
    this.standQueued = false;
    this.crouchT = 0;
    this.eye = this.tuning.eyeStand;
    this.state.stamina = 1;
    this.state.winded = false;
    this.windedBlend = this.runBlend = this.bobAmp = 0;
    this.gliding = false;
    this.phaseRate = 0;
    this.breath.intensity = 0;
    this.effortDepth = 0;
    this.emptied = false;
    this.breathLock = 0;
    this.lastEmittedStamina = -1; // re-announce on the next update
    this.edgeFrames = 0;
    this.leanAmt = 0;
    this.resting = true;
    this.fallNet.reset(pos[0], pos[1], pos[2]);
    this.catchT = -1;
    this.syncCamera(0);
  }

  update(dt: number, ctx: GameContext): void {
    this.ctx = ctx;
    // colliders the scene moved this frame (a door, a walker) are refiled before she moves
    this.world?.sync();
    const input = ctx.input;
    const t = this.tuning;
    const st = this.state;
    if (this.frozen) {
      this.freeze(ctx);
      return;
    }
    if (this.carried) {
      // a canned move (a vault): the body follows the carry point, the look stays live
      const lk = input.getLook(dt, ctx.settings.get('sensitivity'));
      applyLook(this, lk.dx, lk.dy, ctx.settings.get('invertY'), this.lookLimit);
      this.position.copy(this.carried);
      this.velocity.set(0, 0, 0);
      this.vy = 0;
      st.grounded = true;
      st.moving = st.running = false;
      this.edgeFrames = 0;
      this.fallNet.reset(this.position.x, this.position.y, this.position.z);
      this.syncCamera(dt);
      return;
    }
    if (this.catchT >= 0) {
      // the net has her: held where she is under the fade, then put back on her last ground
      this.velocity.set(0, 0, 0);
      this.vy = 0;
      this.catchT -= dt;
      if (this.catchT < 0) this.putBack(ctx);
      this.syncCamera(dt);
      return;
    }

    // ----- look (raw mouse; stick curve lives in Input) -----
    const look = input.getLook(dt, ctx.settings.get('sensitivity'));
    applyLook(this, look.dx, look.dy, ctx.settings.get('invertY'), this.lookLimit);

    // ----- crouch (toggle or hold, per settings); standing is refused (and queued) under a low ceiling -----
    if (ctx.settings.get('crouchMode') === 'hold') {
      const held = input.isDown('crouch');
      if (held && !st.crouched) {
        st.crouched = true;
        this.standQueued = false;
      } else if (held) this.standQueued = false;
      else if (st.crouched && !this.standQueued) {
        if (this.canStand()) st.crouched = false;
        else this.standQueued = true;
      }
    } else {
      if (input.wasPressed('crouch')) {
        if (!st.crouched) {
          st.crouched = true;
          this.standQueued = false;
        } else if (this.standQueued) this.standQueued = false;
        else if (this.canStand()) st.crouched = false;
        else this.standQueued = true;
      }
      // Pressing run while crouched stands her up (if there's room).
      if (st.crouched && input.wasPressed('run') && this.canStand()) st.crouched = false;
    }
    if (st.crouched && this.standQueued && this.canStand()) {
      st.crouched = false;
      this.standQueued = false;
    }
    const crouchRate = st.crouched ? 1 / t.crouchDownTime : -1 / t.standUpTime;
    this.crouchT = Math.min(1, Math.max(0, this.crouchT + crouchRate * dt));
    this.eye = THREE.MathUtils.lerp(t.eyeStand, t.eyeCrouch, smoothstep(0, 1, this.crouchT));

    // ----- intent -----
    const m = input.getMove();
    const mag = Math.min(1, Math.hypot(m.x, m.y));
    st.moving = mag > 0.05;
    const wantsRun = input.isDown('run') && st.moving && !st.crouched && !st.winded && st.grounded && m.y > 0.3;
    this.runBlend = damp(this.runBlend, wantsRun ? 1 : 0, wantsRun ? 5 : 3, dt);
    this.windedBlend = damp(this.windedBlend, st.winded ? 1 : 0, st.winded ? 3 : 0.8, dt);

    // Running slows into a stagger as stamina runs out.
    const runSpeed = THREE.MathUtils.lerp(t.walk * 1.25, t.run, smoothstep(0, t.runFadeBelow, st.stamina));
    const walkSpeed = t.walk * THREE.MathUtils.lerp(1, t.windedWalk, this.windedBlend);
    const crouchMix = smoothstep(0, 1, this.crouchT);
    let speed = THREE.MathUtils.lerp(walkSpeed, runSpeed, this.runBlend);
    speed = THREE.MathUtils.lerp(speed, t.crouch, crouchMix);
    const wading = st.surface === 'water';
    if (wading) speed *= t.wadeSpeed; // the accel ramps smooth the change
    speed *= this.traverseSpeed; // a squeeze's sidestep (Traversal)

    _fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.crossVectors(_fwd, UP);
    const fwdAmt = m.y * (m.y < 0 ? t.backpedal : 1);
    const sideAmt = m.x * t.strafe;
    let tx = (_fwd.x * fwdAmt + _right.x * sideAmt) * speed;
    let tz = (_fwd.z * fwdAmt + _right.z * sideAmt) * speed;
    if (!st.grounded) {
      // no air control
      tx = this.velocity.x;
      tz = this.velocity.z;
    }

    // ----- heavy but responsive: linear ramps towards the target velocity -----
    const vx = this.velocity.x;
    const vz = this.velocity.z;
    const cur = Math.hypot(vx, vz);
    const tgt = Math.hypot(tx, tz);
    const reversing = vx * tx + vz * tz < 0;
    const rate = tgt > cur + 0.01 && !reversing ? (cur > walkSpeed * 1.02 ? t.runAccel : t.accel) : t.decel;
    const dx = tx - vx;
    const dz = tz - vz;
    const dl = Math.hypot(dx, dz);
    const stepV = rate * dt;
    if (dl <= stepV) {
      this.velocity.x = tx;
      this.velocity.z = tz;
    } else {
      this.velocity.x += (dx / dl) * stepV;
      this.velocity.z += (dz / dl) * stepV;
    }

    // ----- move with sub-steps (each shorter than half the radius: no tunnelling) -----
    this.before.copy(this.position);
    const wasGrounded = st.grounded;
    let landedSpeed = 0;
    let edgeDy = 0;
    let brushed = false;
    const travel = Math.hypot(this.velocity.x, this.velocity.z) * dt;
    const n = Math.min(8, Math.max(1, Math.ceil(travel / (t.radius * 0.5))));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.position.x += this.velocity.x * h;
      this.position.z += this.velocity.z * h;
      if (!this.world) continue;
      const height = this.eye + 0.15;
      if (this.world.resolveCircle(this.position, t.radius, this.position.y, this.position.y + height, t.stepHeight, _n)) {
        if (this.world.lastSoft) brushed = true;
        // slide: remove the velocity component going into the wall
        const nl = Math.hypot(_n.x, _n.z);
        if (nl > 1e-6) {
          const nx = _n.x / nl;
          const nz = _n.z / nl;
          const into = this.velocity.x * nx + this.velocity.z * nz;
          if (into < 0) {
            this.velocity.x -= nx * into;
            this.velocity.z -= nz * into;
          }
        }
      }
      const g = this.world.groundAt(this.position.x, this.position.z, this.position.y, t.stepHeight, t.radius);
      if (st.grounded && g && g.y >= this.position.y - t.stepHeight) {
        // walk up / down steps; the camera eases over the difference
        const dy = g.y - this.position.y;
        if (dy !== 0) {
          if (Math.abs(dy) > Math.abs(edgeDy)) edgeDy = dy;
          this.position.y = g.y;
          this.stepOffset = THREE.MathUtils.clamp(this.stepOffset - dy, -0.4, 0.4);
        }
        this.vy = 0;
        st.surface = g.surface;
        this.fallNet.noteGround(this.position.x, this.position.y, this.position.z);
      } else {
        // airborne: gravity, then land
        this.vy -= 9.8 * h;
        this.position.y += this.vy * h;
        const floor = g ? g.y : -50;
        if (this.position.y <= floor) {
          landedSpeed = Math.max(landedSpeed, -this.vy);
          this.position.y = floor;
          this.vy = 0;
          st.grounded = true;
          if (g) {
            st.surface = g.surface;
            this.fallNet.noteGround(this.position.x, this.position.y, this.position.z);
          }
        } else st.grounded = false;
      }
    }
    if (!this.world) st.grounded = true;
    else if (this.fallNet.caught(this.position.y)) this.catchFall(ctx);

    // ----- landing: spring dip, a double footfall, a thump on the pad -----
    let stepSounded = false;
    if (!wasGrounded && st.grounded && landedSpeed > 0.5) {
      stepSounded = true;
      this.lastLandAt = this.driftT;
      this.dipVel -= Math.min(1.6, landedSpeed * 0.35);
      this.lastStep.kind = 'land';
      this.lastStep.intensity = landIntensity(landedSpeed) * (st.crouched ? 0.8 : 1);
      this.emitStep(ctx, false);
      if (landedSpeed > 2.5) input.rumble(120, Math.min(1, landedSpeed / 6));
    }
    // under-damped spring (ratio 0.8: knees absorb, one soft rebound)
    const K = 80;
    const C = 2 * Math.sqrt(K) * 0.8;
    this.dipVel += (-K * this.dip - C * this.dipVel) * dt;
    this.dip += this.dipVel * dt;
    // ease the camera over steps: exponential, but never faster than 1 m/s
    const eased = damp(this.stepOffset, 0, 12, dt);
    const maxMove = 1.0 * dt;
    this.stepOffset = this.stepOffset - THREE.MathUtils.clamp(this.stepOffset - eased, -maxMove, maxMove);

    // ----- gait: footsteps + bob from distance actually travelled -----
    const moved = Math.hypot(this.position.x - this.before.x, this.position.z - this.before.z);
    const groundSpeed = dt > 0 ? moved / dt : 0;
    st.running = this.runBlend > 0.5 && groundSpeed > walkSpeed * 1.1;
    const runFrac = smoothstep(walkSpeed, t.run, groundSpeed);
    const stride = THREE.MathUtils.lerp(THREE.MathUtils.lerp(t.strideWalk, t.strideRun, runFrac), t.strideCrouch, crouchMix);
    if (st.grounded && groundSpeed > 0.12) {
      if (this.resting) {
        // first step comes after half a stride: the foot is already lifting
        // (unless she sets off again mid-settle: then carry on from where the head is)
        if (!this.gliding) this.bobPhase = this.stepIndex * Math.PI + Math.PI * 0.5;
        this.gliding = false;
        this.resting = false;
      }
      const dPhase = (moved / stride) * Math.PI;
      this.bobPhase += dPhase;
      this.phaseRate = dt > 0 ? dPhase / dt : 0;
      const idx = Math.floor(this.bobPhase / Math.PI);
      if (idx > this.stepIndex) {
        stepSounded = true;
        this.stepIndex = idx;
        this.lastStep.kind = 'step';
        this.lastStep.foot = idx & 1;
        this.lastStep.intensity = crouchMix > 0.5 ? 0.28 + 0.1 * (groundSpeed / t.crouch) : 0.45 + 0.55 * smoothstep(0, t.run, groundSpeed) + 0.05 * runFrac;
        this.emitStep(ctx, st.running);
      }
    } else if (!this.resting && st.grounded) {
      // coming to rest: the trailing foot comes alongside with a soft scuff
      const into = this.bobPhase / Math.PI - this.stepIndex;
      if (into > 0.35) {
        this.stepIndex++;
        this.lastStep.kind = 'settle';
        this.lastStep.foot = this.stepIndex & 1;
        // a soft scuff; softer still crouched (AudioSystem: ~-11 dB vs a walking step, ~-16 dB crouched)
        this.lastStep.intensity = st.crouched ? 0.18 : 0.25;
        stepSounded = true;
        this.emitStep(ctx, false);
      }
      // Glide (never snap) to the footfall pose: forward to the settle step, or
      // back to the step just taken, eased out to zero phase velocity.
      this.gliding = true;
      this.glideFrom = this.bobPhase;
      this.glideD = this.stepIndex * Math.PI - this.bobPhase;
      this.glideV0 = this.phaseRate;
      this.glideT = 0;
      this.resting = true;
    }
    if (this.gliding && this.resting) {
      this.glideT += dt;
      const T = Math.max(0.01, t.bobSettleTime);
      if (this.glideT >= T) {
        this.bobPhase = this.glideFrom + this.glideD;
        this.gliding = false;
      } else {
        // cubic Hermite: p(0)=0, p'(0)=v0, p(T)=D, p'(T)=0. v0 is clamped so it never overshoots.
        const D = this.glideD;
        const v0 = D >= 0 ? Math.min(this.glideV0, (3 * D) / T) : 0;
        const u = this.glideT;
        const a2 = (3 * D) / (T * T) - (2 * v0) / T;
        const a3 = v0 / (T * T) - (2 * D) / (T * T * T);
        this.bobPhase = this.glideFrom + v0 * u + a2 * u * u + a3 * u * u * u;
      }
    }
    // wading: amplitude measured against the slower wading walk, then lifted (knees come up through the water)
    const bobRef = t.walk * (wading ? t.wadeSpeed : 1);
    const ampTarget = st.grounded ? Math.min(1, groundSpeed / bobRef) * (1 + 0.85 * runFrac) * (1 - 0.55 * crouchMix) * (wading ? t.wadeBob : 1) : 0;
    this.bobAmp = damp(this.bobAmp, ampTarget, 8, dt);

    // ----- edges: a step up/down you can hear (kerb, platform, basin lip) -----
    // heard once the new height has held EDGE_CONFIRM_FRAMES frames (a change that reverts
    // in that time, a corner clipped in passing, is silent), at most one per LAND_MIN_GAP s
    if (this.edgeFrames === 0) {
      if (st.grounded && wasGrounded && Math.abs(edgeDy) > t.edgeStepSound) {
        this.edgeFrames = 1;
        this.edgeFromY = this.position.y - edgeDy;
      }
    } else if (!st.grounded || Math.abs(this.position.y - this.edgeFromY) <= t.edgeStepSound) {
      this.edgeFrames = 0; // reverted (or she left the ground): nothing to hear
    } else if (++this.edgeFrames > EDGE_CONFIRM_FRAMES) {
      this.edgeFrames = 0;
      // the driftT clock runs a frame behind here (syncCamera advances it): fine for a gap
      if (!stepSounded && this.driftT - this.lastLandAt >= LAND_MIN_GAP) {
        this.lastLandAt = this.driftT;
        this.lastStep.kind = 'land';
        // a kerb or platform lip: about as loud as a walking step (~-3 dB), quieter crouched
        this.lastStep.intensity = st.crouched ? 0.34 : 0.55;
        this.emitStep(ctx, st.running);
      }
    }

    // ----- soft props: a brush against a holdall or a mattress is cloth (player:brush) -----
    // once per contact (leaning on it or sliding along it is one rustle), at most one per BRUSH_GAP s
    const newContact = brushed && !this.brushing;
    this.brushing = brushed;
    if (newContact && tgt > 0.3 && this.driftT - this.lastBrushAt >= BRUSH_GAP) {
      this.lastBrushAt = this.driftT;
      this.brushEvent.intensity = Math.min(1, tgt / t.run + 0.35);
      ctx.events.emit('player:brush', this.brushEvent);
    }

    // ----- stamina -----
    this.updateStamina(dt, ctx, st.running ? groundSpeed / t.run : 0, groundSpeed);

    this.syncCamera(dt);
  }

  private updateStamina(dt: number, ctx: GameContext, effort: number, groundSpeed: number): void {
    const t = this.tuning;
    const st = this.state;
    if (effort > 0) {
      st.stamina -= t.staminaDrain * Math.min(1.2, effort) * dt;
      this.regenTimer = Math.max(this.regenTimer, t.staminaDelay); // never shortens the longer pause after emptying
      if (st.stamina <= 0) {
        st.stamina = 0;
        if (!st.winded) {
          st.winded = true;
          this.regenTimer = t.staminaEmptyDelay;
          this.emptied = true;
          ctx.input.rumble(200, 0.25, 0.1);
          ctx.input.cancelRun(); // a toggled run doesn't resume by itself once she has her breath back
        }
      }
    } else {
      this.regenTimer -= dt;
      if (this.regenTimer <= 0) {
        const base = groundSpeed < 0.1 ? (st.crouched ? t.regenCrouch : t.regenIdle) : t.regenWalk;
        st.stamina = Math.min(1, st.stamina + staminaRegen(base, st.stamina, this.emptied, t) * dt);
        if (st.stamina >= 1) this.emptied = false;
      }
    }
    if (st.winded && st.stamina >= t.recoverAt) st.winded = false;

    // Breathing: intensity follows how spent she is (rises fast, settles slowly),
    // plus a floor while actually running. Calm = 0 = silent: silence is a tool.
    // The body lags the meter: after a run that emptied her the release (BREATH_RELEASE,
    // time constant ~1.25 s) lets her breath settle about a second after stamina is back;
    // a shallower run releases slower (breathRelease), so its tail is as long (6-8 s).
    const spent = Math.pow(1 - st.stamina, 1.15);
    const target = Math.min(1, Math.max(spent, st.running ? 0.4 : 0) + (st.winded ? 0.12 : 0));
    const b = this.breath;
    // effort depth: the deepest the meter went this bout; forgotten once she is rested and quiet
    if (1 - st.stamina > this.effortDepth) this.effortDepth = 1 - st.stamina;
    else if (st.stamina >= 1 && b.intensity < 0.03) this.effortDepth = 0;
    b.intensity = damp(b.intensity, target, target > b.intensity ? BREATH_ATTACK : breathRelease(this.effortDepth, b.intensity), dt);
    const freeRate = THREE.MathUtils.lerp(0.23, 0.85, b.intensity);
    // Running: breath locks to the stride, one cycle per two steps, the exhale
    // landing on a footfall (a phase-locked loop: matches the gait's rate and
    // pulls the phase in over ~0.3 s, so it never jumps). Free-running otherwise.
    const gaitRate = this.phaseRate / (2 * Math.PI); // stride cycles (two steps) per second
    const locking = st.running && gaitRate > 0.3;
    this.breathLock = damp(this.breathLock, locking ? 1 : 0, locking ? 4 : 2, dt);
    let rate = freeRate;
    let pull = 0;
    if (this.breathLock > 0.001 && gaitRate > 0.3) {
      rate = THREE.MathUtils.lerp(freeRate, gaitRate, this.breathLock);
      // exhale starts (phase INHALE_FRACTION) at the footfall at bobPhase = PI (mod 2 PI)
      const phaseTarget = (((this.bobPhase / (2 * Math.PI) - 0.5 + INHALE_FRACTION) % 1) + 1) % 1;
      let err = phaseTarget - b.phase;
      err -= Math.round(err);
      pull = 3 * this.breathLock * err;
    }
    b.rate = rate;
    // never run the phase backwards: a breath can be stretched, not undone
    b.phase = (b.phase + Math.max(0.1 * rate, rate + pull) * dt) % 1;

    // Exertion darkens the picture a little (0..15 %), pulsing with the breath:
    // a stamina cue for players with sound and camera motion off.
    const ex = Math.pow(Math.min(1, Math.max(0, (b.intensity - 0.1) / 0.9)), 1.2);
    if (ctx.renderer) ctx.renderer.exertion = t.exertionDarken * ex * (0.88 + 0.12 * this.breathShape());

    const s = Math.round(st.stamina * 50) / 50;
    if (s !== this.lastEmittedStamina) {
      this.lastEmittedStamina = s;
      this.staminaEvent.value = st.stamina;
      ctx.events.emit('player:stamina', this.staminaEvent);
    }
  }

  /**
   * The fall safety net caught her (fallNet.ts): she is more than FALL_NET_DROP under the last
   * solid ground. Fade to black, hold her, then putBack. Warns once a session: a hole in a
   * scene's floor is a bug (smoke `walkableFloodFill` should have found it).
   */
  private catchFall(ctx: GameContext): void {
    if (!fallWarned) {
      fallWarned = true;
      console.warn(
        `[player] fell out of the world at (${this.position.x.toFixed(2)}, ${this.position.z.toFixed(2)}) in scene ${ctx.scenes?.current?.id ?? '?'}: put back on her last ground`,
      );
    }
    this.catchT = FALL_NET_FADE_OUT;
    this.velocity.set(0, 0, 0);
    this.vy = 0;
    ctx.fade?.to(1, FALL_NET_FADE_OUT);
  }

  /** Under the black: on her last solid ground again, at rest, then the fade in. */
  private putBack(ctx: GameContext): void {
    const n = this.fallNet;
    this.position.set(n.targetX, n.targetY, n.targetZ);
    n.reset(n.targetX, n.targetY, n.targetZ);
    this.velocity.set(0, 0, 0);
    this.vy = 0;
    this.dip = this.dipVel = this.stepOffset = 0;
    this.edgeFrames = 0;
    this.state.grounded = true;
    ctx.fade?.to(0, FALL_NET_FADE_IN);
  }

  /** A frozen frame: everything that moves or sounds is at rest (no step, landing or breath can start). */
  private freeze(ctx: GameContext): void {
    this.velocity.set(0, 0, 0);
    this.vy = 0;
    this.dip = this.dipVel = 0;
    this.edgeFrames = 0;
    this.bobAmp = this.runBlend = 0;
    this.gliding = false;
    this.phaseRate = 0;
    const st = this.state;
    st.moving = st.running = false;
    st.grounded = true;
    this.breath.intensity = 0;
    this.effortDepth = 0;
    this.breathLock = 0;
    if (ctx.renderer) ctx.renderer.exertion = 0;
  }

  /** 'player:footstep' with the reused payload (lastStep already describes the step). */
  private emitStep(ctx: GameContext, running: boolean): void {
    const e = this.stepEvent;
    e.surface = this.state.surface;
    e.running = running;
    e.crouched = this.state.crouched;
    ctx.events.emit('player:footstep', e);
  }

  private canStand(): boolean {
    if (!this.world) return true;
    const ceil = this.world.ceilingAt(this.position.x, this.position.z, this.position.y, this.tuning.radius);
    return ceil - this.position.y > this.tuning.eyeStand + 0.15;
  }

  /** Breath shape 0..1: chest rises through the inhale, falls through the exhale. */
  private breathShape(): number {
    const p = this.breath.phase;
    return p < INHALE_FRACTION ? smoothstep(0, INHALE_FRACTION, p) : 1 - smoothstep(INHALE_FRACTION, 1, p);
  }

  private syncCamera(dt: number): void {
    if (!this.controlsCamera) return;
    const t = this.tuning;
    // accessibility: Settings cameraMotion (0 | 0.5 | 1) scales every camera motion below
    const k = t.bobScale * (this.ctx ? this.ctx.settings.get('cameraMotion') : 1);
    const phi = this.bobPhase;
    const s = Math.sin(phi);
    const a = this.bobAmp * k;
    // Lowest at each footfall (|sin| = 0): a slight cusp reads as weight landing.
    const footfall = 1 - Math.abs(s);
    const bobY = -t.bobAmount * a * footfall;
    const sway = t.swayAmount * a * s;
    const roll = THREE.MathUtils.degToRad(t.rollDeg) * a * s;
    const nod = -0.006 * a * footfall;

    const b = this.breath;
    const shape = this.breathShape() - 0.5;
    const breathY = shape * (0.003 + 0.012 * b.intensity) * k;
    const breathPitch = shape * (0.002 + 0.01 * b.intensity) * k;
    const droop = -0.04 * this.windedBlend * k;
    // idle drift: two slow, unrelated sways, so the view is never a still photograph
    this.driftT += dt;
    const dr = THREE.MathUtils.degToRad(t.driftDeg) * k;
    const w = 2 * Math.PI * t.driftHz;
    const driftPitch = dr * Math.sin(w * this.driftT);
    const driftYaw = dr * 0.7 * Math.sin(w * 0.63 * this.driftT + 1.1);

    // lean a touch into strafes
    const lateral = this.velocity.x * Math.cos(this.yaw) - this.velocity.z * Math.sin(this.yaw);
    const lean = -lateral * 0.006 * k;

    const y = this.position.y + this.eye + bobY + breathY + this.dip * k + this.stepOffset + this.traverseLift;
    const cx = Math.cos(this.yaw);
    const sz = -Math.sin(this.yaw);
    this.leanAmt = dt > 0 ? damp(this.leanAmt, this.leanTarget ?? 0, this.leanRate, dt) : (this.leanTarget ?? 0);
    const ln = this.leanAmt;
    this.camera.position.set(this.position.x + cx * sway - Math.sin(this.yaw) * ln, y - ln * this.leanDrop, this.position.z + sz * sway - Math.cos(this.yaw) * ln);
    const pitch = THREE.MathUtils.clamp(this.pitch + nod + breathPitch + droop + driftPitch, -1.5, 1.5);
    this.camera.rotation.set(pitch, this.yaw + driftYaw, roll + lean + this.traverseRoll * k, 'YXZ');

    const fovTarget = (this.fovTarget ?? this.fovBase) + t.runFovKick * this.runBlend * k;
    this.fov = dt > 0 ? damp(this.fov, fovTarget, this.fovTarget === null ? 4 : this.fovRate, dt) : fovTarget;
    if (Math.abs(this.camera.fov - this.fov) > 0.01) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();
  }
}
