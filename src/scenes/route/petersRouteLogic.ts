import type * as THREE from 'three';
import type { SetPlacement } from '../../data/schema';

/**
 * 2.2's pure rules (tests/petersRoute.test.ts).
 *
 * routeKeep: which curfew_route rows 2.2 lays down by day. Her walk is Cutler Street from her
 * street's south end east to Fifth; the rows south of `ROUTE_MIN_Z` (Main Street, the
 * checkpoint, the far end past it) are past the fog and closed off, and the far end's two
 * facades and three barriers on x > `UNDERPASS_X` stand where the underpass's portal is now
 * (sets.json peter_route `underpass`).
 *
 * suitPose: Peter's suit turned over in the water (cutscene 2_2_suit): `roll` 0 screen up ..
 * 1 on its front (half a turn about its long axis, through its middle), `lift` 0..1 the arc
 * the hands give it on the way over (a few centimetres), `pull` the module drawn out.
 */
export const ROUTE_MIN_Z = -36;
export const UNDERPASS_X = 60;
/** How high the hands lift the suit at the top of the turn (m). */
export const SUIT_LIFT = 0.05;

/**
 * How far north of `ROUTE_MIN_Z` a `curfew_life` row must be to be laid in 2.2 (m): a dressing row
 * hangs off a facade up to half its width (4 m) from the facade's pivot, so anything nearer the
 * line may belong to a front that routeKeep left out.
 */
export const LIFE_MARGIN = 4;

/** Which curfew_life rows (the lived-in layer over curfew_route) 2.2 lays: those whose front is certainly there. */
export function lifeKeep(p: SetPlacement): boolean {
  return p.pos[2] >= ROUTE_MIN_Z + LIFE_MARGIN;
}

export function routeKeep(p: SetPlacement): boolean {
  if (p.pos[2] < ROUTE_MIN_Z) return false;
  if (p.tag === 'cutler_far' && p.pos[0] > UNDERPASS_X) return false;
  return true;
}

export interface SuitPose {
  lift: number;
  roll: number;
  pull: number;
}

/** Pose the flip pivot (at the suit's middle, `height` m tall) for a SuitPose. */
export function suitPose(pose: SuitPose, pivot: THREE.Object3D, height: number): void {
  pivot.rotation.x = Math.PI * Math.min(1, Math.max(0, pose.roll));
  pivot.position.y = height / 2 + SUIT_LIFT * Math.max(0, pose.lift);
}
