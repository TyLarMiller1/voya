import * as THREE from 'three';
import type { UnfoldScare } from '../../data/schema';
import type { CollisionWorld } from '../../core/Collision';
import { SCARE_DEFAULTS, unfoldHeading, unfoldPlace, unfoldTurn } from '../scareLogic';
import type { ScareEnv, ScareRunner, UnfoldTarget } from '../types';

const _eye = new THREE.Vector3();
const _at = new THREE.Vector3();
const _place = [0, 0, 0];
const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
const DEG = Math.PI / 180;
/** Room the figure needs past its feet (m): its body and arms, beyond `behind`. */
const UNFOLD_ROOM = 0.6;
/** Heights (m over her feet) the room is tested at: its knees and its chest. */
const UNFOLD_RAY_Y = [0.4, 1.3] as const;
/** Its body's reach round its own feet (m), tested at chest height in eight directions. */
const UNFOLD_BODY = 0.4;
const UNFOLD_BODY_Y = 1.0;
/** Steps (degrees) round from straight behind when that is blocked. */
export const UNFOLD_STEP_DEG = 30;

/**
 * True when a figure `behind` m from her feet on `heading` has room: nothing solid within
 * `behind` + UNFOLD_ROOM along that line at knee and chest height, nothing within UNFOLD_BODY
 * of its chest all round, and a floor under its feet within a step of hers (no wall, no drop).
 */
export function roomAt(world: CollisionWorld, x: number, y: number, z: number, heading: number, behind: number): boolean {
  _d.set(Math.sin(heading), 0, Math.cos(heading));
  for (let i = 0; i < UNFOLD_RAY_Y.length; i++) {
    _o.set(x, y + UNFOLD_RAY_Y[i], z);
    if (world.raycast(_o, _d, behind + UNFOLD_ROOM) !== null) return false;
  }
  const fx = x + _d.x * behind;
  const fz = z + _d.z * behind;
  // its body clear all round (a wall at its side or back would cut through its arms and screen)
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    _o.set(fx, y + UNFOLD_BODY_Y, fz);
    _d.set(Math.sin(a), 0, Math.cos(a));
    if (world.raycast(_o, _d, UNFOLD_BODY) !== null) return false;
  }
  const g = world.groundAt(fx, fz, y, 0.35);
  return g !== null && g.y > y - 0.35;
}

/** The longest a target's own moment (UnfoldTarget.strike) is waited for (s). */
const STRIKE_MAX = 3;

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
 * turned to face her, and shown (when a wall or a drop is there, the nearest heading round from
 * it with room, in UNFOLD_STEP_DEG steps: unfoldHeading; her turn then ends on it), and the scene's `onShow` poses it (2.6: standing, A_SoulEater_Unfold's end);
 * her feet and look are held (owner `scare:<id>`) and her look is turned round to it over her
 * right shoulder in `turn` s (unfoldTurn: a startled turn), rising to its face (`face` m over its
 * feet). As it comes within `cone` degrees of the centre of her view, `sound` at its chest;
 * then, or on the target's own `strike` (its face in hers), the sting (when `jump`) and a tear of snow
 * on the picture; a target's `aim` keeps her look on its face as it moves; `hold` s after that the run ends with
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
  // straight behind her, or the nearest heading round from it with room for it (never in a wall)
  const world = ctx.scenes.current?.collision;
  const px = p.position.x;
  const py = p.position.y;
  const pz = p.position.z;
  const heading = world ? unfoldHeading(yaw0, (h) => roomAt(world, px, py, pz, h, behind), UNFOLD_STEP_DEG) : yaw0;
  // her look ends facing it: over her right shoulder when it is straight behind, else the short way round
  const yaw1 = yaw0 + angDelta(heading - yaw0 - Math.PI, 0);
  unfoldPlace(px, pz, heading, behind, _place);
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
  let heard = false;
  let hitAt = -1;
  let done = false;
  return {
    update(dt) {
      t += dt;
      const k = unfoldTurn(t, turn);
      p.yaw = yaw0 + (yaw1 - yaw0) * k;
      let pitch = pitch1;
      let yaw = yaw1;
      if (target.aim) {
        // its face, live: the turn lands on it and stays on it
        p.camera.getWorldPosition(_eye);
        target.aim(_at);
        const dx = _at.x - _eye.x;
        const dz = _at.z - _eye.z;
        pitch = Math.atan2(_at.y - _eye.y, Math.max(0.05, Math.sqrt(dx * dx + dz * dz)));
        yaw = yaw1 + angDelta(Math.atan2(-dx, -dz), yaw1);
      }
      p.yaw = yaw0 + (yaw - yaw0) * k;
      p.pitch = pitch0 + (pitch - pitch0) * k;
      if (!heard && Math.abs(angDelta(p.yaw, yaw1)) <= cone) {
        heard = true;
        const s = def.sound ?? D.sound;
        if (s) ctx.audio.play(s, { position: _at.set(fig.position.x, fig.position.y + target.face * 0.75, fig.position.z), refDistance: 1.5, volume: def.volume ?? D.volume });
      }
      // the sting: as she is turned to it, or on the scene's own moment (never waited for longer than STRIKE_MAX)
      if (heard && hitAt < 0 && (!target.strike || target.strike() || t > STRIKE_MAX)) {
        hitAt = t;
        env.sting();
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
