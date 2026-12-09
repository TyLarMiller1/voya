import * as THREE from 'three';
import { isStaticMaterial, setStaticGain, staticGainOf } from '../assets/placeholderModels';
import { SCREEN_CALM_RATE } from '../core/BaseScene';
import { CHASE_DEFAULTS, windowBreath, type ChaseTuning } from './chaseLogic';

/** One registered screen or glow. */
interface BreathEntry {
  mat: THREE.MeshLambertMaterial;
  pos: THREE.Vector3;
  /** Its gain (a live screen's userData.staticGain) or emissive intensity (a glow) at full breath. */
  base: number;
  phase: number;
  isStatic: boolean;
}

/**
 * ScreenBreath: "behind her, the static of every suit in every window rises and falls as the eater
 * passes, like something breathing" (script 2.7). A scene registers the window screens (live
 * screens: liveScreen materials, whose `userData.staticGain` the shared 15 Hz refresh multiplies)
 * and glow decals (plain emissive materials) with `add(mat, pos)`; each frame `update(eater, t, dt,
 * calm)` sets every one to its own level times windowBreath(its distance to the eater): resting
 * low far away, rising as it nears, swelling and sinking on a slow breath (each window a little
 * out of step with the next), back down once it has passed. `eater` null (no chase running) eases
 * them to rest. REDUCE FLASHING (`calm`): no breath, and a live screen's gain moves at most
 * SCREEN_CALM_RATE a second. Allocation-free per frame. Scene-owned: build it in enter(), drop it
 * on exit (the materials are the scene's own: never the asset cache's shared ones).
 *
 * Unreal: a component on the chase manager holding the window screens' dynamic material
 * instances; each tick sets their Gain parameter from the same curve (DT_SceneTuning
 * `chaseBreath*`).
 */
export class ScreenBreath {
  private readonly list: BreathEntry[] = [];
  /** Every window settled at its resting level with no eater (update skips until one comes). */
  private rested = false;
  private readonly T: ChaseTuning;

  constructor(tuning?: ChaseTuning) {
    this.T = tuning ?? { ...CHASE_DEFAULTS };
  }

  /** Register a window's screen (or glow) at `pos` (world m); `base` its level at full breath (default its level now). */
  add(mat: THREE.MeshLambertMaterial, pos: THREE.Vector3 | readonly [number, number, number], base?: number): void {
    const isStatic = isStaticMaterial(mat as THREE.Material);
    const p = Array.isArray(pos) ? new THREE.Vector3(pos[0], pos[1], pos[2]) : (pos as THREE.Vector3).clone();
    const b = base ?? (isStatic ? staticGainOf(mat) : (mat as THREE.MeshLambertMaterial).emissiveIntensity);
    // each window breathes a little out of step with its neighbours (a hash of where it is)
    const h = Math.sin(p.x * 12.9898 + p.z * 78.233) * 43758.5453;
    this.rested = false;
    this.list.push({ mat, pos: p, base: b, phase: (h - Math.floor(h)) * this.T.chaseBreathPeriod, isStatic });
  }

  get count(): number {
    return this.list.length;
  }

  /** The level (0..1 of its own) the `i`th registered window shows now. */
  level(i: number): number {
    const e = this.list[i];
    if (!e) return 0;
    const now = e.isStatic ? staticGainOf(e.mat) : e.mat.emissiveIntensity;
    return e.base > 0 ? now / e.base : 0;
  }

  /** One frame: `eater` the eater's chest (world m) or null when there is none. */
  update(eater: THREE.Vector3 | null, t: number, dt: number, calm: boolean): void {
    // no eater and every window already at rest: nothing to do (most of a scene's frames)
    if (!eater && this.rested) return;
    const T = this.T;
    let changed = false;
    for (let i = 0; i < this.list.length; i++) {
      const e = this.list[i];
      const d = eater ? e.pos.distanceTo(eater) : Infinity;
      const want = e.base * windowBreath(d, t, e.phase, T, calm);
      if (e.isStatic) {
        let g = want;
        const cur = staticGainOf(e.mat);
        if (calm && dt > 0) {
          const step = SCREEN_CALM_RATE * dt;
          g = g > cur + step ? cur + step : g < cur - step ? cur - step : g;
        }
        if (g !== cur) {
          changed = true;
          setStaticGain(e.mat, g);
        }
      } else if (e.mat.emissiveIntensity !== want) {
        changed = true;
        e.mat.emissiveIntensity = want;
      }
    }
    this.rested = !eater && !changed;
  }

  clear(): void {
    this.list.length = 0;
    this.rested = false;
  }
}
