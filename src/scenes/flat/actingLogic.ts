/**
 * Pure rules of the family's acting in P.1 (src/scenes/flat/acting.ts runs them on the bones):
 * the face each expression asks for, the startle (a damped spring kicked by a blow, a rattle,
 * a bang), the fear in the body (shoulders up, a quick shallow breath, hands that shake), a
 * sob's hitches, and the head's darts while it listens. No three.js here: numbers in, numbers
 * out (tests/p1Acting.test.ts).
 *
 * Unreal: an Anim Blueprint layer over the take (Transform (Modify) Bone on spine_03,
 * clavicles, neck, head, hands; the face bones brow_* / lip_corner_* / jaw as a facial pose
 * asset per expression) whose alphas are these curves; the per-line faces are DT_Acting rows.
 */

/** The expressions a line or cue can ask for (faceExpressions.ts FACE_EXPRESSIONS, the same names). */
export const ACTING_FACES = ['neutral', 'sad', 'smile', 'fear', 'rolled', 'terror', 'cry', 'shout'] as const;
export type ActingFace = (typeof ACTING_FACES)[number];

export function isActingFace(x: unknown): x is ActingFace {
  return typeof x === 'string' && (ACTING_FACES as readonly string[]).includes(x);
}

/**
 * The face bones' pose per expression, over the take's own (metres in the character's frame,
 * at an adult head's scale: x toward the nose (+) / away (-), y up; `jaw` the mouth's rest
 * opening while they are not speaking (talk() 0..1); `tense` how much fear it puts in the body
 * (0..1, eased in; a line's face sets it).
 */
export interface FacePose {
  browIn: number;
  browUp: number;
  cornerOut: number;
  cornerUp: number;
  jaw: number;
  tense: number;
}

export const FACE_POSES: Readonly<Record<ActingFace, FacePose>> = {
  neutral: { browIn: 0, browUp: 0, cornerOut: 0, cornerUp: 0, jaw: 0, tense: 0.25 },
  sad: { browIn: 0.0008, browUp: 0.0022, cornerOut: 0, cornerUp: -0.0022, jaw: 0, tense: 0.35 },
  smile: { browIn: 0, browUp: 0.0006, cornerOut: 0.001, cornerUp: 0.0018, jaw: 0, tense: 0.1 },
  fear: { browIn: 0.0006, browUp: 0.0032, cornerOut: 0.0012, cornerUp: -0.0008, jaw: 0.12, tense: 0.7 },
  rolled: { browIn: 0.0004, browUp: 0.002, cornerOut: 0, cornerUp: -0.001, jaw: 0.3, tense: 0.2 },
  terror: { browIn: 0.0008, browUp: 0.0046, cornerOut: 0.0022, cornerUp: -0.0016, jaw: 0.32, tense: 1 },
  cry: { browIn: 0.0014, browUp: 0.0036, cornerOut: 0.0006, cornerUp: -0.0034, jaw: 0.14, tense: 0.75 },
  shout: { browIn: 0.0016, browUp: -0.0022, cornerOut: 0.0022, cornerUp: -0.001, jaw: 0.2, tense: 0.9 },
};

/** Ease `cur` toward `to` at `rate` per second (a linear slew; no overshoot). */
export function slew(cur: number, to: number, rate: number, dt: number): number {
  const step = rate * dt;
  return cur < to ? Math.min(to, cur + step) : Math.max(to, cur - step);
}

/** Exponential approach of `cur` toward `to` with time constant `tau` s. */
export function approach(cur: number, to: number, tau: number, dt: number): number {
  if (tau <= 0) return to;
  return to + (cur - to) * Math.exp(-dt / tau);
}

/**
 * A startle: a damped spring (natural frequency `hz`, damping ratio `zeta`) kicked by
 * `kick(strength)`: the body snaps in (fast), overshoots a little and settles. `x` is the
 * flinch's depth (0 at rest, ~1 at a full startle's peak).
 */
export class Startle {
  x = 0;
  v = 0;
  constructor(public hz = 2.6, public zeta = 0.55) {}

  /** A kick: an impulse that peaks near `strength`. */
  kick(strength: number): void {
    const w = 2 * Math.PI * this.hz;
    // an under-damped spring from rest with velocity v0 peaks near v0 / w * e^(-zeta * pi / 2)
    this.v += (strength * w) / Math.exp((-this.zeta * Math.PI) / 2) * 0.9;
  }

  step(dt: number): number {
    const w = 2 * Math.PI * this.hz;
    // semi-implicit Euler in small steps (dt is at most 1/20 s)
    const n = dt > 1 / 120 ? Math.ceil(dt * 120) : 1;
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += (-w * w * this.x - 2 * this.zeta * w * this.v) * h;
      this.x += this.v * h;
    }
    if (Math.abs(this.x) < 1e-5 && Math.abs(this.v) < 1e-4) this.x = this.v = 0;
    return this.x;
  }
}

/** A cheap deterministic hash of (seed, n) to 0..1. */
export function hash01(seed: number, n: number): number {
  const s = Math.sin(seed * 127.1 + n * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * The head's darts while it listens (eyes that cannot move of their own: the head does it):
 * every `gap` s (seeded, 0.5..1.7 s, quicker as fear rises) a new small offset, reached in a
 * quick 0.07 s snap. Returns yaw/pitch offsets (radians) into `out`. Pure: the same (seed, t,
 * fear) gives the same dart.
 */
export function dartAt(seed: number, t: number, fear: number, out: { yaw: number; pitch: number }): void {
  // walk the dart schedule to t (each gap is seeded by its index)
  let at = 0;
  let i = 0;
  const quick = 1 - 0.5 * Math.min(1, Math.max(0, fear));
  for (; i < 4096; i++) {
    const gap = (0.5 + 1.2 * hash01(seed, i)) * quick;
    if (at + gap > t) break;
    at += gap;
  }
  const into = Math.min(1, (t - at) / 0.07);
  const e = into * into * (3 - 2 * into);
  const amp = 0.035 + 0.05 * fear;
  const yawNow = (hash01(seed + 3.1, i) * 2 - 1) * amp;
  const pitchNow = (hash01(seed + 7.3, i) * 2 - 1) * amp * 0.45;
  const yawPrev = i > 0 ? (hash01(seed + 3.1, i - 1) * 2 - 1) * amp : 0;
  const pitchPrev = i > 0 ? (hash01(seed + 7.3, i - 1) * 2 - 1) * amp * 0.45 : 0;
  out.yaw = yawPrev + (yawNow - yawPrev) * e;
  out.pitch = pitchPrev + (pitchNow - pitchPrev) * e;
}

/**
 * A sob's hitches (0..1 over time): every ~1.4 s (seeded) a catch of breath, two short jerks
 * in quick succession, then a long shaking breath out. `t` seconds of crying.
 */
export function sobAt(seed: number, t: number): number {
  const period = 1.4 + 0.5 * hash01(seed, Math.floor(t / 1.6));
  const u = (t % period) / period;
  const j1 = Math.exp(-(((u - 0.08) / 0.035) ** 2));
  const j2 = 0.8 * Math.exp(-(((u - 0.2) / 0.035) ** 2));
  const out = 0.35 * Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, (u - 0.3) / 0.6))));
  return Math.min(1, j1 + j2 + out);
}

/** The fear tremor (radians-scale, -1..1): an uneven 8-13 Hz shake. */
export function tremor(seed: number, t: number): number {
  return 0.55 * Math.sin(t * 2 * Math.PI * 8.3 + seed) + 0.3 * Math.sin(t * 2 * Math.PI * 12.7 + seed * 1.9) + 0.15 * Math.sin(t * 2 * Math.PI * 3.1 + seed * 0.7);
}

/** The speaker of a line id (`<scene>_<nnn>_<speaker>`): the id's last part. */
export function lineSpeaker(id: string): string {
  const k = id.lastIndexOf('_');
  return k >= 0 ? id.slice(k + 1) : id;
}
