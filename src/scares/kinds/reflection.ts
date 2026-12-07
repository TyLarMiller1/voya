import * as THREE from 'three';
import type { ReflectionScare } from '../../data/schema';
import { SCARE_DEFAULTS, looksAt } from '../scareLogic';
import type { ReflectionSlot } from '../reflectionSlot';
import type { ScareEnv, ScareRunner } from '../types';

const _eye = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _feet = new THREE.Vector3();
const _face = new THREE.Vector3();

/** Waiting for her to look at the glass at all: given up (the scare is spent unseen) after this long. */
const WAIT_MAX = 30;
/** Degrees past the cone before "she turned away" (no flicker at the cone's edge). */
const CONE_HYSTERESIS = 8;

/**
 * reflection: a figure appears in a registered pane of glass, standing `behind` m behind Leah,
 * facing her back, but only in the glass. It shows once she has looked at the glass (within
 * `cone` degrees, `range` m, from its front) for `delay` s; it follows her as a reflection would
 * while she keeps looking; the moment she turns away (past the cone) it is gone and the scare is
 * over: she turns, and nothing is there. At most `hold` s in view (then it is gone under a
 * flicker of her suit). While it shows her suit reacts as to a real eater at that distance
 * (ctx.suit.setThreat), so the static band tears and its hum climbs. `jump`: the sting as it
 * appears. The picture is a real model masked to the glass with the stencil (ReflectionSlot).
 * Unreal: see ReflectionSlot; the look test is a dot product against the camera's forward.
 */
export function reflection(env: ScareEnv<ReflectionScare>, slot: ReflectionSlot): ScareRunner {
  const { ctx, def } = env;
  const D = SCARE_DEFAULTS.reflection;
  const behind = def.behind ?? D.behind;
  const delay = def.delay ?? D.delay;
  const hold = def.hold ?? D.hold;
  const cone = def.cone ?? D.cone;
  const range = def.range ?? D.range;
  const owner = `scare:${env.id}`;
  let t = 0;
  let lookT = 0;
  let shownAt = -1;
  let over = false;
  let done = false;
  const hide = (): void => {
    slot.shown = false;
    ctx.suit.setThreat(owner, null);
  };
  return {
    update(dt) {
      t += dt;
      if (over) return true;
      const cam = ctx.player.camera;
      cam.getWorldPosition(_eye);
      cam.getWorldDirection(_fwd);
      const own = ctx.activeCamera === cam;
      const looking = own && looksAt(_eye, _fwd, slot.center, slot.normal, shownAt >= 0 ? cone + CONE_HYSTERESIS : cone, range);
      if (shownAt < 0) {
        lookT = looking ? lookT + dt : 0;
        if (lookT >= delay && looking) {
          shownAt = t;
          slot.shown = true;
          env.sting();
        } else if (t > WAIT_MAX) {
          over = true;
          return true;
        }
      }
      if (shownAt >= 0) {
        if (!looking || t - shownAt >= hold) {
          if (looking) ctx.suit.flicker();
          hide();
          over = true;
          return true;
        }
        // where it would stand: behind her, on her floor, facing her back
        _face.set(_fwd.x, 0, _fwd.z);
        if (_face.lengthSq() < 1e-6) _face.set(0, 0, -1);
        _face.normalize();
        const p = ctx.player.position;
        _feet.set(p.x - _face.x * behind, p.y, p.z - _face.z * behind);
        slot.pose(_feet, _face);
        ctx.suit.setThreat(owner, behind);
      }
      return false;
    },
    stop() {
      if (done) return;
      done = true;
      hide();
    },
  };
}
