import * as THREE from 'three';
import type { FlickerScare } from '../../data/schema';
import type { AudioHandle } from '../../audio/AudioSystem';
import { SCARE_DEFAULTS, calmLevel, flickerLevel } from '../scareLogic';
import type { FlickerTarget, ScareEnv, ScareRunner } from '../types';

const _at = new THREE.Vector3();

/**
 * flicker: a registered light stutters through an authored pattern (light-style letters, one
 * per step at `rate` Hz: a dark, m normal, z a surge), its fixture's emissive with it, while a
 * failing contact arcs in the fitting (`sound`, at the light; louder while it is dark). `end`
 * "on" brings it back to normal; "off" leaves it dead for the rest of the visit
 * (`ctx.scares.levelOf(target)` stays 0). REDUCE FLASHING: the level is eased (at most 5 per
 * second) and kept between 0.4 and 1.25, so it dims and swells instead of strobing.
 * A light the scene animates itself registers `onLevel` and multiplies the level in.
 * Unreal: a Light Function / a curve on the light's intensity (the pattern as a float curve),
 * the arc as an attached Audio Component.
 */
export function flicker(env: ScareEnv<FlickerScare>): ScareRunner {
  const { ctx, def } = env;
  const D = SCARE_DEFAULTS.flicker;
  const target = env.target as FlickerTarget;
  const pattern = def.pattern ?? D.pattern;
  const rate = def.rate ?? D.rate;
  const endOff = (def.end ?? D.end) === 'off';
  const lights = target.lights ?? [];
  const mats = (target.materials ?? []) as THREE.MeshLambertMaterial[];
  const lightBase = lights.map((l) => l.intensity);
  const matBase = mats.map((m) => m.emissiveIntensity ?? 1);
  if (target.at) _at.copy(target.at);
  else if (lights[0]) lights[0].getWorldPosition(_at);
  let arc: AudioHandle | null = ctx.audio.play(def.sound ?? D.sound, { loop: true, volume: 0, position: _at.clone(), refDistance: 1.5, fadeIn: 0.02 });
  const vol = def.volume ?? D.volume;
  let t = 0;
  let k = 1;
  let done = false;
  const apply = (v: number): void => {
    for (let i = 0; i < lights.length; i++) lights[i].intensity = lightBase[i] * v;
    for (let i = 0; i < mats.length; i++) mats[i].emissiveIntensity = matBase[i] * v;
    target.onLevel?.(v);
    env.setLevel(def.target, v);
  };
  return {
    update(dt) {
      t += dt;
      const raw = flickerLevel(pattern, rate, t);
      const over = raw < 0;
      const want = over ? (endOff ? 0 : 1) : raw;
      k = ctx.settings.get('reduceFlashing') ? calmLevel(k, want, dt) : want;
      apply(k);
      // the arc buzzes hardest while the contact is open (the light dark)
      const dark = k < 1 ? 1 - k : 0;
      arc?.setVolume(over ? 0 : vol * (0.3 + 0.7 * dark), over ? 0.25 : 0.03);
      return over && (!ctx.settings.get('reduceFlashing') || Math.abs(k - want) < 0.02);
    },
    stop() {
      if (done) return;
      done = true;
      arc?.stop(0.25);
      arc = null;
      apply(endOff && t > 0 && flickerLevel(pattern, rate, t) < 0 ? 0 : 1);
    },
  };
}
