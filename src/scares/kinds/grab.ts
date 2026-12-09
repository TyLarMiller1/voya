import type { GrabScare } from '../../data/schema';
import { SCARE_DEFAULTS } from '../scareLogic';
import type { GrabTarget, ScareEnv, ScareRunner } from '../types';

/** renderer.setStatic owner of the grab's jolt. */
const OWNER = 'scare:grab';
/** REDUCE FLASHING: the jolt at this share. */
const CALM_JOLT = 0.33;

/**
 * grab: something takes hold of her from behind (2.7's jump, the eater's yank at the end of the
 * run). On the frame it starts: the sting (when `jump`) and `sound` (2D: it is on her), her
 * picture jolted with static (`jolt`, falling off over `hold` on a quick curve; REDUCE FLASHING a
 * third of it, never a strobe) and the target's `onHit` (the scene's own grab: her arms thrown
 * up, the camera dropping to the ground). `hold` s later it ends; the scene carries on from there.
 * Unreal: the sting and the jolt on a Level Sequence's first frame (an audio track and the
 * post-process static parameter), the yank montage fired from its event track.
 */
export function grab(env: ScareEnv<GrabScare>): ScareRunner {
  const { ctx, def } = env;
  const D = SCARE_DEFAULTS.grab;
  const target = env.target as GrabTarget;
  const hold = def.hold ?? D.hold;
  const jolt = (def.jolt ?? D.jolt) * (ctx.settings.get('reduceFlashing') ? CALM_JOLT : 1);
  env.sting();
  const sound = def.sound ?? D.sound;
  if (sound) ctx.audio.play(sound, { volume: def.volume ?? D.volume });
  ctx.renderer.setStatic(OWNER, jolt);
  target.onHit();
  let t = 0;
  let done = false;
  return {
    update(dt) {
      t += dt;
      const k = t >= hold ? 0 : 1 - t / hold;
      ctx.renderer.setStatic(OWNER, jolt * k * k);
      return t >= hold;
    },
    stop() {
      if (done) return;
      done = true;
      ctx.renderer.setStatic(OWNER, 0);
    },
  };
}
