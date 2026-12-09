import * as THREE from 'three';
import type { UnfoldScare } from '../../data/schema';
import { SCARE_DEFAULTS, unfoldPlace, unfoldTurn } from '../scareLogic';
import type { ScareEnv, ScareRunner, UnfoldTarget } from '../types';

const _eye = new THREE.Vector3();
const _at = new THREE.Vector3();
const _place = [0, 0, 0];
const DEG = Math.PI / 180;

/** Shortest signed angle a - b, radians (-PI..PI). */
function angDelta(a: number, b: number): number {
  let d = (a - b) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

/**
 * unfold (2.6's jump): something unfolds out of the dark directly behind her. On its start (the
 * frame it is called) the target's figure is put `behind` m behind her feet on her heading,
 * turned to face her, and shown, and the scene's `onShow` starts its take (A_SoulEater_Unfold);
 * her feet and look are held (owner `scare:<id>`) and her look is turned round to it over her
 * right shoulder in `turn` s (unfoldTurn: a startled turn), rising to its face (`face` m over its
 * feet). As it comes within `cone` degrees of the centre of her view, the sting (when `jump`),
 * `sound` at its chest and a tear of snow on the picture; `hold` s after that the run ends with
 * the figure still there: the scene, holding her itself, cuts to black over it (stop() lets its
 * own hold go and takes the snow down, never the figure). A run cut short (scene exit) is the same.
 * Unreal: a Level Sequence bound to the pawn (its control rotation keyed round) and the
 * creature's skeletal mesh (its Unfold take on the animation track, the sting on the audio track).
 */
export function unfold(env: ScareEnv<UnfoldScare>): ScareRunner {
  const { ctx, def } = env;
  const D = SCARE_DEFAULTS.unfold;
  const target = env.target as UnfoldTarget;
  const p = ctx.player;
  const owner = `scare:${env.id}`;
  const behind = def.behind ?? D.behind;
  const turn = def.turn ?? D.turn;
  const cone = (def.cone ?? D.cone) * DEG;
  const hold = def.hold ?? D.hold;
  const yaw0 = p.yaw;
  const pitch0 = p.pitch;
  const yaw1 = yaw0 - Math.PI;
  unfoldPlace(p.position.x, p.position.z, yaw0, behind, _place);
  const fig = target.figure;
  fig.position.set(_place[0], p.position.y, _place[1]);
  fig.rotation.set(0, _place[2], 0);
  fig.visible = true;
  fig.updateMatrixWorld(true);
  target.onShow?.();
  p.camera.getWorldPosition(_eye);
  const pitch1 = Math.atan2(p.position.y + target.face - _eye.y, behind);
  ctx.input.lock(owner, { move: true, look: true });
  let t = 0;
  let hitAt = -1;
  let done = false;
  return {
    update(dt) {
      t += dt;
      const k = unfoldTurn(t, turn);
      p.yaw = yaw0 + (yaw1 - yaw0) * k;
      p.pitch = pitch0 + (pitch1 - pitch0) * k;
      if (hitAt < 0 && Math.abs(angDelta(p.yaw, yaw1)) <= cone) {
        hitAt = t;
        env.sting();
        const s = def.sound ?? D.sound;
        if (s) ctx.audio.play(s, { position: _at.set(fig.position.x, fig.position.y + target.face * 0.75, fig.position.z), refDistance: 1.5, volume: def.volume ?? D.volume });
      }
      if (hitAt >= 0) {
        const calm = ctx.settings.get('reduceFlashing');
        const u = t - hitAt;
        ctx.renderer.setStatic(owner, (calm ? 0.1 : 0.28) * Math.exp(-u / 0.3));
      }
      return hitAt >= 0 && t - hitAt >= hold && k >= 1;
    },
    stop() {
      if (done) return;
      done = true;
      ctx.input.unlock(owner);
      ctx.renderer.setStatic(owner, 0);
    },
  };
}
