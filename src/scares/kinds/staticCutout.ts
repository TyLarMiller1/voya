import type { StaticCutoutScare } from '../../data/schema';
import { setStaticMaster } from '../../assets/placeholderModels';
import { SCARE_DEFAULTS, cutoutLevel } from '../scareLogic';
import type { ScareEnv, ScareRunner } from '../types';

/**
 * staticCutout: every static source cuts to digital silence at once, holds `seconds`, then
 * comes back over `back` s (a blip, nothing, then a swell: cutoutLevel). What goes:
 *  - Leah's suit: picture and hum (ctx.suit.setCut);
 *  - every eater's static, dry and its room send (audio.setStaticCut: the threat bus);
 *  - every screen's picture and the figures' glow (placeholderModels setStaticMaster), and the
 *    post static (renderer.setStaticCut);
 *  - the rest of the effects bus drops `bedDb` (audio.setBedCut): only her own steps and breath
 *    are left in the room. Music and voice are untouched.
 * Captioned "[The static cuts out. Silence]" (threat priority). The cut is a cut (5 ms), never
 * a fade: the absence is the point. Unreal: a Sound Class mix modifier (Threat + Beds to 0) and
 * a Material Parameter Collection scalar `StaticMaster`, timed by a Level Sequence or a timer.
 */
export function staticCutout(env: ScareEnv<StaticCutoutScare>): ScareRunner {
  const { ctx, def } = env;
  const D = SCARE_DEFAULTS.staticCutout;
  const seconds = def.seconds ?? D.seconds;
  const back = def.back ?? D.back;
  const bed = Math.pow(10, (def.bedDb ?? D.bedDb) / 20);
  let t = 0;
  let last = -1;
  let done = false;
  const apply = (k: number): void => {
    if (k === last) return;
    const fade = last < 0 || k === 0 ? 0 : 0.06;
    last = k;
    ctx.suit.setCut(k);
    ctx.audio.setStaticCut(k, fade);
    ctx.audio.setBedCut(bed + (1 - bed) * k, fade);
    ctx.renderer.setStaticCut(k);
    setStaticMaster(k);
  };
  apply(0);
  const removeCaption = ctx.audio.caption('sfx.scare.cutout', 'threat');
  return {
    update(dt) {
      t += dt;
      const k = cutoutLevel(t, seconds, back);
      apply(k);
      return t >= seconds + back;
    },
    stop() {
      if (done) return;
      done = true;
      if (t < seconds) removeCaption?.();
      apply(1);
    },
  };
}
