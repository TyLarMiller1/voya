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
 * The scene drives `level` into what shows it each frame (no allocation): the bulb's emissive, the
 * under-door glow's opacity, the buzz's volume, and while the eye is at the peephole, the baked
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

export class LandingBulb {
  /** 0..1 now (what the scene shows). */
  level = 1;
  private flickering = false;
  private t = 0;
  /** Base levels of what it drives. */
  private readonly glowBase: number;
  private readonly bulbBase: number;

  constructor(
    /** The bulb's emit material (the scene's, handed to the set row's `bulb` slot). */
    private readonly bulb: THREE.MeshLambertMaterial,
    /** The apartment's under-door glow (sets.json apartment glow `door`), if found. */
    private readonly doorGlow: THREE.Material | null,
  ) {
    this.bulbBase = bulb.emissiveIntensity;
    this.glowBase = doorGlow ? doorGlow.opacity : 0;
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
    this.level = (this.flickering ? flickerLevel(this.t, 3, calm) : 1) * extra;
    this.bulb.emissiveIntensity = this.bulbBase * this.level;
    if (this.doorGlow) this.doorGlow.opacity = this.glowBase * (0.15 + 0.85 * this.level);
  }
}
