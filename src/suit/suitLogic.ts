import { threatDb } from '../audio/threatCurve';

/**
 * The suit overlay's rules, pure and allocation-free (unit-tested in tests/suit.test.ts);
 * SuitOverlay applies them to the renderer and the mixer every frame.
 *
 * Unreal: these are the UPROPERTY defaults of the suit component (USuitScreenComponent):
 * the post-process material's parameters and the hum's Sound Cue modulation.
 */
export const SUIT = {
  /** The hum's volume at strength 1, no threat (linear; levelled against the loudness table: ~6 LU under the test room's bed at strength 0.6). */
  humVolume: 0.2,
  /** Extra hum (dB) with an eater at full threat (~1 m). */
  humThreatDb: 7,
  /** Pitch (playback rate) rise of the hum at full threat: x1.08. */
  rateRise: 0.08,
  /** forceShift's rise at its crest: x1.06, with a slow wobble. */
  shiftRise: 0.06,
  /** No random flicker in a scene's first seconds. */
  flickerGrace: 8,
  /** Shortest gap between two random flickers (s). */
  flickerMinGap: 2.5,
  /** One flicker's length (s): min .. max. */
  flickerLen: [0.14, 0.42] as const,
  /** REDUCE FLASHING: a flicker's jolt at this share, and no picture drop-out deeper than calmDrop. */
  calmJolt: 0.3,
  calmDrop: 0.35,
  /** Power on / off (s). An `auto` switch-on stutters first (autoStutter s). */
  powerOn: 0.32,
  powerOff: 0.2,
  autoStutter: 0.55,
  /** drop(): back over this long once the silence ends (s). */
  dropBack: 0.6,
  /** The box slides in and out of view at this rate (per s): cutscene cuts, framed shots. */
  viewRate: 5,
  /** Camera pitch (rad) at which the box is fully raised (looking down) or gone (looking up). */
  lookPitch: 0.9,
  /**
   * First light: after a switch-on (not an instant restore) the picture comes up bright, at least
   * firstLightLevel, and eases down to the scene's strength over firstLight s (its cold spill on
   * the ground with it), so the suit is a presence the player notices without a caption.
   */
  firstLight: 2.6,
  firstLightLevel: 0.8,
} as const;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Nearness of an eater at `d` m, 0 (none, past ~9 m) .. 1 (at 1 m), on the eaters' own loudness curve. */
export function suitThreat(d: number): number {
  if (!(d < Infinity)) return 0;
  const top = threatDb(1) + 30;
  return clamp01((threatDb(d) + 30) / top);
}

/** The hum's gain multiplier for a threat level 0..1 (dB rise humThreatDb at 1). */
export function humThreatGain(k: number): number {
  return Math.pow(10, (SUIT.humThreatDb * k * k) / 20);
}

/** The camera pitch (radians, positive up) as the overlay's look: -1 up .. +1 down. */
export function suitLook(pitch: number): number {
  const v = -pitch / SUIT.lookPitch;
  return v < -1 ? -1 : v > 1 ? 1 : v;
}

/** A seeded generator (mulberry32) in a typed array: no boxed state per call. */
export class SuitRandom {
  private readonly s = new Uint32Array(1);
  constructor(seed: number) {
    this.seed(seed);
  }
  seed(seed: number): void {
    this.s[0] = seed >>> 0 || 0x9e3779b9;
  }
  next(): number {
    this.s[0] = (this.s[0] + 0x6d2b79f5) >>> 0;
    let t = this.s[0];
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}

/** A stable seed from a scene id (the same scene flickers the same way on every visit). */
export function seedOf(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * When the random flickers fall: a Poisson process at `perMinute`, seeded, never inside the
 * grace period and never closer than flickerMinGap. `due(t)` is true once per flicker.
 */
export class FlickerClock {
  private nextAt = Infinity;
  private rate = 0;
  constructor(private readonly rand: SuitRandom) {}

  /** Restart at scene time `t` with a rate (flickers a minute; 0 = none). */
  reset(t: number, perMinute: number): void {
    this.rate = perMinute > 0 ? perMinute : 0;
    this.nextAt = this.rate > 0 ? Math.max(SUIT.flickerGrace, t) + this.gap() : Infinity;
  }

  private gap(): number {
    const mean = 60 / this.rate;
    // exponential intervals (memoryless: the player can never learn the rhythm), floored
    return Math.max(SUIT.flickerMinGap, -Math.log(1 - this.rand.next() * 0.999) * mean);
  }

  /** True once when a flicker is due at scene time `t`. */
  due(t: number): boolean {
    if (t < this.nextAt) return false;
    this.nextAt = t + this.gap();
    return true;
  }

  /** Scene time of the next flicker (Infinity: none). */
  get next(): number {
    return this.nextAt;
  }
}

/**
 * One flicker's shape at `u` (0..1 of its length): `pulses` sharp stutters, each a drop-out of the
 * picture with a bright kick on its return, dying away. Returns the jolt 0..1 (the shader's
 * uSuitFlick) and writes the picture's level multiplier into out[0] (1 untouched .. 0 out).
 */
export function flickerShape(u: number, pulses: number, calm: boolean, out: Float32Array): number {
  if (u <= 0 || u >= 1) {
    out[0] = 1;
    return 0;
  }
  const decay = 1 - u;
  const p = Math.abs(Math.sin(Math.PI * u * pulses));
  const sharp = p * p * p;
  const jolt = sharp * decay * (calm ? SUIT.calmJolt : 1);
  const drop = (1 - p) * decay * (calm ? SUIT.calmDrop : 0.85);
  out[0] = 1 - drop;
  return jolt;
}

/**
 * The tube's power while it switches on (t s since the switch): a plain power-on opens the
 * picture from a line over powerOn s; an `auto` one stutters first (two false starts, as if
 * something else had thrown the switch), then opens.
 */
export function powerOnCurve(t: number, auto: boolean): number {
  if (t <= 0) return 0;
  if (auto) {
    if (t < 0.07) return 0.25;
    if (t < 0.2) return 0;
    if (t < 0.26) return 0.4;
    if (t < SUIT.autoStutter) return 0.02;
    t -= SUIT.autoStutter;
  }
  const u = clamp01(t / SUIT.powerOn);
  return 1 - (1 - u) * (1 - u);
}

/** Total time of a switch-on (s). */
export function powerOnLength(auto: boolean): number {
  return SUIT.powerOn + (auto ? SUIT.autoStutter : 0);
}

/**
 * The first-light boost at `t` s after the picture has opened (0 before, 1 at its brightest): held
 * a beat, then eased out (smoothstep) over SUIT.firstLight. The picture's strength is
 * strength + (max(firstLightLevel, strength) - strength) * firstLightBoost(t).
 */
export function firstLightBoost(t: number): number {
  if (t < 0) return 1;
  const u = t / SUIT.firstLight;
  if (u >= 1) return 0;
  const k = clamp01((u - 0.15) / 0.85);
  return 1 - k * k * (3 - 2 * k);
}

/** forceShift's envelope at `u` (0..1 of its length): eases in, holds, eases out. */
export function shiftShape(u: number): number {
  if (u <= 0 || u >= 1) return 0;
  const a = clamp01(u / 0.2);
  const b = clamp01((1 - u) / 0.25);
  return a * a * (3 - 2 * a) * b * b * (3 - 2 * b);
}
