import * as THREE from 'three';
import type { WindowSlamScare } from '../../data/schema';
import { SCARE_DEFAULTS } from '../scareLogic';
import type { PaneTarget, ScareEnv, ScareRunner } from '../types';
import type { ReflectionSlot } from '../reflectionSlot';

const _at = new THREE.Vector3();
const _n = new THREE.Vector3();

/**
 * windowSlam: something hits the registered pane from outside. On the hit (t = 0, the frame it
 * is called): the figure the scene posed outside at its mark is there, pressed to the glass; the
 * pane shudders along its normal (`shudder` m, ~17 Hz, gone in ~0.6 s) with a rattle; the slam
 * (`sound`, at the pane, captioned) and, when `jump`, the sting; Leah's suit flickers and a burst
 * of snow tears the picture (renderer static share `scare`). The figure leans into the glass for
 * `hold` s (`lean` m into it; 0 for a figure whose own take presses it to the glass, 1.7's
 * A_SuitedFigure_SlamHit), then is gone between two frames, under a second flicker. Over when the pane is still.
 * A pane on a solid wall registers its `opening`: the figure is masked to it (ReflectionSlot).
 * Unreal: a Level Sequence on the window actor (pane transform track, figure visibility track,
 * the slam and sting on its audio track, the post-process static as a float track).
 */
export function windowSlam(env: ScareEnv<WindowSlamScare>, slot?: ReflectionSlot): ScareRunner {
  const { ctx, def } = env;
  const D = SCARE_DEFAULTS.windowSlam;
  const target = env.target as PaneTarget;
  const pane = target.pane;
  const fig = target.figure;
  const hold = def.hold ?? D.hold;
  const shudder = def.shudder ?? D.shudder;
  const leanIn = def.lean ?? D.lean;
  const rest = pane.position.clone();
  const figRest = fig.position.clone();
  // the pane's normal in its parent's space (its local z)
  _n.set(0, 0, 1).applyQuaternion(pane.quaternion).normalize();
  const n = _n.clone();
  if (target.at) _at.copy(target.at);
  else pane.getWorldPosition(_at);
  // the figure leans toward the glass (world XZ; figures sit in the scene root)
  const toward = new THREE.Vector3();
  fig.getWorldPosition(toward);
  toward.subVectors(_at, toward).setY(0);
  if (toward.lengthSq() > 1e-6) toward.normalize();
  const owner = `scare:${env.id}`;
  const touch = (o: THREE.Object3D) => {
    if (!o.matrixAutoUpdate) o.updateMatrix();
  };
  // through a solid wall's pane: the figure (and its stencil mask) only inside the opening
  const show = (v: boolean) => {
    if (slot) slot.shown = v;
    else fig.visible = v;
  };

  show(true);
  const slam = ctx.audio.play(def.sound ?? D.sound, { position: _at.clone(), refDistance: 2, volume: def.volume ?? D.volume });
  env.sting();
  ctx.suit.flicker();
  let t = 0;
  let gone = false;
  let done = false;
  return {
    update(dt) {
      t += dt;
      const calm = ctx.settings.get('reduceFlashing');
      // the pane: a hard knock that rings down, a little rattle in its putty
      const a = shudder * Math.exp(-t / 0.18) * (Math.sin(t * 2 * Math.PI * 17) + 0.35 * Math.sin(t * 2 * Math.PI * 41 + 1.3));
      pane.position.copy(rest).addScaledVector(n, a);
      touch(pane);
      // the figure leans its weight into the glass, then is gone
      if (!gone) {
        const lean = leanIn * (Math.min(1, t / 0.12) + 0.27 * Math.sin(t * 1.7));
        fig.position.copy(figRest).addScaledVector(toward, lean);
        touch(fig);
        if (t >= hold) {
          gone = true;
          show(false);
          fig.position.copy(figRest);
          touch(fig);
          ctx.suit.flicker();
        }
      }
      // snow tears the picture on the hit and dies away
      const snow = (calm ? 0.12 : 0.32) * Math.exp(-t / 0.35) + (gone && t < hold + 0.2 ? 0.1 : 0);
      ctx.renderer.setStatic(owner, snow);
      return gone && t >= hold + 0.6;
    },
    stop() {
      if (done) return;
      done = true;
      // cut short (a scene exit, ctx.scares.stop): the slam and its caption go with it
      if (!gone) slam?.stop({ fade: 0.08 });
      pane.position.copy(rest);
      touch(pane);
      show(false);
      fig.position.copy(figRest);
      touch(fig);
      ctx.renderer.setStatic(owner, 0);
    },
  };
}
