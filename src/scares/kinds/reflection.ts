import * as THREE from 'three';
import type { ReflectionScare } from '../../data/schema';
import { SCARE_DEFAULTS, looksAt } from '../scareLogic';
import type { ReflectionSlot } from '../reflectionSlot';
import type { ScareEnv, ScareRunner } from '../types';

const _eye = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _feet = new THREE.Vector3();
const _face = new THREE.Vector3();
const _right = new THREE.Vector3();
const _t = new THREE.Vector3();
const _d = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

/** Waiting for her to look at the glass at all: given up (the scare is spent unseen) after this long. */
const WAIT_MAX = 30;
/** Degrees past the cone before "she turned away" (no flicker at the cone's edge). */
const CONE_HYSTERESIS = 8;

/**
 * reflection: a figure appears in a registered pane of glass, standing `behind` m behind Leah,
 * facing the glass as she does (its screen square-on in the pane), but only in the glass. Its head lands where `aim` puts it in the glass as she
 * sees it (default over her right shoulder, upper half: never hidden behind her own reflection).
 * It shows once she has looked at the glass (within `cone` degrees, `range` m, from its front)
 * for `delay` s; it follows her as a reflection would while she keeps looking; the moment she turns away (past the cone) it is gone and the scare is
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
  const aimX = def.aim?.[0] ?? D.aim[0];
  const aimY = def.aim?.[1] ?? D.aim[1];
  // where it stands relative to her (her frame: back along her facing, to her right, up), fixed when it appears
  let back = behind;
  let side = 0;
  let rise = 0;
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
  /** Her horizontal facing and right (from _fwd). */
  const frame = (): void => {
    _face.set(_fwd.x, 0, _fwd.z);
    if (_face.lengthSq() < 1e-6) _face.set(0, 0, -1);
    _face.normalize();
    _right.set(-_face.z, 0, _face.x);
  };
  /**
   * The moment it appears: put its head where `aim` says on the glass as she sees it. The ray from
   * her eye to that point, reflected off the glass, runs back past her; its head stands on that
   * ray `behind` m further from the glass than she is, its feet headHeight under it. Kept as an
   * offset in her frame, so it then follows her as a reflection would.
   */
  const place = (): void => {
    frame();
    const n = slot.normal;
    // the glass's right as she sees it (her right, in the glass's plane) and its up
    _d.copy(_right).addScaledVector(n, -_right.dot(n));
    if (_d.lengthSq() < 1e-6) _d.set(1, 0, 0);
    _d.normalize();
    _t.copy(slot.center).addScaledVector(_d, (aimX * slot.width) / 2).addScaledVector(_up, (aimY * slot.height) / 2);
    _d.subVectors(_t, _eye);
    const a = _d.length();
    _d.divideScalar(a);
    // reflected: back toward her side of the glass
    _d.addScaledVector(n, -2 * _d.dot(n));
    _feet.copy(_t).addScaledVector(_d, a + behind);
    _feet.y -= slot.headHeight;
    const p = ctx.player.position;
    const rx = _feet.x - p.x;
    const rz = _feet.z - p.z;
    back = -(rx * _face.x + rz * _face.z);
    side = rx * _right.x + rz * _right.z;
    rise = _feet.y - p.y;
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
          place();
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
        // where it stands: its place behind her (fixed when it appeared)
        frame();
        const p = ctx.player.position;
        _feet.set(p.x - _face.x * back + _right.x * side, p.y + rise, p.z - _face.z * back + _right.z * side);
        // it faces the way she does, into the glass: its chest screen and its head read square-on in
        // the pane over her shoulder (turned to her back it showed edge-on, a dim slab beside her)
        slot.pose(_feet, _face);
        ctx.suit.setThreat(owner, Math.hypot(back, side));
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
