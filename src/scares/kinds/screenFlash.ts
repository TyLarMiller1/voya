import * as THREE from 'three';
import type { ScreenFlashScare } from '../../data/schema';
import { SCARE_DEFAULTS, screenFlashHold } from '../scareLogic';
import type { ScareEnv, ScareRunner, ScreenTarget } from '../types';

/**
 * screenFlash: a screen shows a picture for a beat instead of its own. On the frame it is
 * called the picture (the target's `image`, a copy of the screen mesh with the picture on it,
 * made and warmed by the scene at load) is shown and the screen hidden; `hold` s later the
 * screen is back, between two frames (a cut both ways). REDUCE FLASHING (screenFlashHold):
 * held `calmHold` s at `calmLevel` of its brightness: one longer, dimmer cut, never a strobe.
 * `sound` (optional) plays at the target on the cut in, captioned as its asset is.
 * Act 2's dread beats: 2.1 Leah's face for a frame on the Rep's white screen, 2.2 the frozen
 * frame on Peter's suit as she turns it over. Unreal: a Level Sequence's material parameter
 * track (the screen's picture slot) and visibility track, or a timeline on the suit's BP.
 */
export function screenFlash(env: ScareEnv<ScreenFlashScare>): ScareRunner {
  const { ctx, def } = env;
  const D = SCARE_DEFAULTS.screenFlash;
  const target = env.target as ScreenTarget;
  const calm = !!ctx.settings.get('reduceFlashing');
  const { seconds, level } = screenFlashHold(def.hold ?? D.hold, def.calmHold ?? D.calmHold, def.calmLevel ?? D.calmLevel, calm);
  const mats = target.materials ?? [];
  const base = mats.map((m) => m.emissiveIntensity);
  for (let i = 0; i < mats.length; i++) mats[i].emissiveIntensity = base[i] * level;
  const hide = target.hide ?? [];
  const was = hide.map((o) => o.visible);
  target.image.visible = true;
  for (let i = 0; i < hide.length; i++) hide[i].visible = false;
  const sound = def.sound ?? D.sound;
  if (sound) {
    const at = target.at ? target.at.clone() : target.image.getWorldPosition(new THREE.Vector3());
    ctx.audio.play(sound, { position: at, refDistance: 1.5, volume: def.volume ?? D.volume });
  }
  let t = 0;
  let done = false;
  return {
    update(dt) {
      t += dt;
      return t >= seconds;
    },
    stop() {
      if (done) return;
      done = true;
      target.image.visible = false;
      for (let i = 0; i < hide.length; i++) hide[i].visible = was[i];
      for (let i = 0; i < mats.length; i++) mats[i].emissiveIntensity = base[i];
    },
  };
}
