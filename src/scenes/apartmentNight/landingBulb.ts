import * as THREE from 'three';
import { stepNoise } from './screenBleed';

/**
 * The landing's bare bulb outside Leah's door (1.7, "the hallway light flickers"; sets.json
 * `apartment_landing` row `landing_bulb`, SM_PendantBulb at the landing's ceiling). From inside the
 * flat it is felt, not seen: the line of its light under the front door (the apartment's `door`
 * glow) stutters and its buzz behind the door catches; through the peephole the bulb itself and the
 * whole landing go with it.
 *
 * `flickerLevel(t, seed, calm)` is the bulb's light 0..1 at time t: mostly steady (a faint 100 Hz
 * mains waver read as 0.96..1), broken by stutters: every 0.9 s window has a 45 % chance of one,
 * 0.08-0.35 s long, in which the filament catches and drops at ~30 Hz (on 1, off ~0.06). A hash of
 * the window and step (no state), so the same night flickers the same way. REDUCE FLASHING: no
 * hard drops, a slow sag to 0.7 and back.
 *
 * While the eye is at the peephole (`deep`) the stutter adds a dark beat every 1-2 s (deepBeat),
 * so through the lens the landing and the thing at its end go lit, unlit, lit.
 *
 * The scene drives `level` into what shows it each frame (no allocation): the bulb's emissive, the
 * under-door glows' opacity (the line in the gap and its fan on the boards), the buzz's volume, and while the eye is at the peephole, the baked
 * landing (the prop batches' colour: the room behind the lens is out of its view, so tinting the
 * batches tints only the landing). `flicker(false)` holds it lit.
 *
 * The scare library's flicker (scares.json `1_7_landing_flicker`, target `1_7_landing_bulb`, registered
 * with `onLevel`) is multiplied in while it runs: its burst and arc start the stutter.
 * Unreal: BP_LandingBulb (a point light + the bulb's emissive, a flicker curve as a float track or
 * a "Flicker" Light Function).
 */

const WINDOW = 0.9;
const CHANCE = 0.45;

/** The bulb's light at time `t` (s): 1 lit, down to ~0.06 in a stutter. */
export function flickerLevel(t: number, seed: number, calm: boolean): number {
  if (calm) return 0.85 + 0.15 * Math.cos(t * 0.8 + seed);
  const w = Math.floor(t / WINDOW);
  const hum = 0.96 + 0.04 * stepNoise(Math.floor(t * 50), seed + 7);
  if (stepNoise(w, seed) > CHANCE) return hum;
  const start = w * WINDOW + stepNoise(w, seed + 1) * 0.5;
  const len = 0.08 + 0.27 * stepNoise(w, seed + 2);
  if (t < start || t > start + len) return hum;
  return stepNoise(Math.floor(t * 30), seed + 3) > 0.45 ? 1 : 0.06;
}

/**
 * The dark beats the bulb drops into while the eye is at the peephole (the lens shows the bulb and
 * the landing, so the stutter must read there): one in every 1.1-2 s, 0.18-0.4 s long, down to
 * ~0.05 with a catch or two of the filament inside it. REDUCE FLASHING: a slow sag to ~0.55 instead.
 */
export function deepBeat(t: number, seed: number, calm: boolean): number {
  if (calm) return 0.78 + 0.22 * Math.cos(t * 2.1 + seed);
  const w = Math.floor(t / DEEP_WINDOW);
  const start = w * DEEP_WINDOW + stepNoise(w, seed + 11) * 0.9;
  const len = 0.18 + 0.22 * stepNoise(w, seed + 12);
  if (t < start || t > start + len) return 1;
  return stepNoise(Math.floor(t * 24), seed + 13) > 0.8 ? 0.7 : 0.05;
}

const DEEP_WINDOW = 1.1;

export class LandingBulb {
  /** 0..1 now (what the scene shows). */
  level = 1;
  /** The peephole's dark beats (deepBeat) multiplied in while the stutter runs. */
  deep = false;
  private flickering = false;
  private t = 0;
  /** Base levels of what it drives. */
  private readonly glowBase: number[];
  private readonly bulbBase: number;

  constructor(
    /** The bulb's emit material (the scene's, handed to the set row's `bulb` slot). */
    private readonly bulb: THREE.MeshLambertMaterial,
    /** The apartment's under-door glows (sets.json apartment glows `door`, the line, and `door_spill`, its fan). */
    private readonly doorGlows: readonly THREE.Material[],
  ) {
    this.bulbBase = bulb.emissiveIntensity;
    this.glowBase = doorGlows.map((m) => m.opacity);
  }

  /** Start (or stop) the stutter. */
  flicker(on: boolean): void {
    this.flickering = on;
  }

  get isFlickering(): boolean {
    return this.flickering;
  }

  /** `extra`: another flicker multiplied in (the scare library's, ctx.scares onLevel; 1 = none). */
  update(dt: number, calm: boolean, extra = 1): void {
    this.t += dt;
    this.level = (this.flickering ? flickerLevel(this.t, 3, calm) * (this.deep ? deepBeat(this.t, 5, calm) : 1) : 1) * extra;
    this.bulb.emissiveIntensity = this.bulbBase * this.level;
    for (let i = 0; i < this.doorGlows.length; i++) this.doorGlows[i].opacity = this.glowBase[i] * (0.08 + 0.92 * this.level);
  }
}
