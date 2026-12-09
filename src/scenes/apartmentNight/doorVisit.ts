/**
 * 2.5's visit at her door (theLure.ts; script.md Scare map, 2.5: "Peter's lunch tin left outside
 * her door. Empty."), the pure rules (unit-tested in tests/doorVisit.test.ts):
 *
 *  - doorShadow(t, stay, calm): the landing's light under her front door (the apartment's `door`
 *    glow) as someone stands outside it: it darkens over SHADOW_IN s to SHADOW_DEPTH as the feet
 *    come into the gap, wavers while they stand there (a weight shifting), and comes back over
 *    SHADOW_OUT s after `stay`. 1 lit .. SHADOW_DEPTH. REDUCE FLASHING: no waver.
 *  - swingEase(u): the door pulled open, fast then slowing as it comes round (0..1).
 *  - leafBox(...): where the leaf's collider goes as the door turns about its hinge (centre and
 *    turn), so a ray or her body meets the leaf where it is drawn, not where it was.
 */

/** How dark the line under the door goes with someone standing in front of it (x its light). */
export const SHADOW_DEPTH = 0.3;
/** Seconds the feet take to come into the gap, and to leave it. */
export const SHADOW_IN = 0.5;
export const SHADOW_OUT = 0.7;

const smooth = (u: number): number => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

/** The line of light under the door at `t` s since the steps arrived (see the module comment). */
export function doorShadow(t: number, stay: number, calm: boolean): number {
  if (t <= 0) return 1;
  if (t < SHADOW_IN) return 1 - (1 - SHADOW_DEPTH) * smooth(t / SHADOW_IN);
  const held = t - SHADOW_IN;
  if (held < stay) return calm ? SHADOW_DEPTH : SHADOW_DEPTH + 0.06 * Math.sin(held * 5.3) * Math.sin(held * 1.7);
  const u = (held - stay) / SHADOW_OUT;
  if (u >= 1) return 1;
  return SHADOW_DEPTH + (1 - SHADOW_DEPTH) * smooth(u);
}

/** The door pulled open: fast at first, slowing as it comes round (u 0..1 of its swing). */
export function swingEase(u: number): number {
  const k = u <= 0 ? 0 : u >= 1 ? 1 : u;
  return 1 - (1 - k) * (1 - k);
}

/**
 * The leaf's collider turned `turn` rad about the hinge (hx, hz) from its rest centre (cx, cz):
 * its new centre into out[0], out[1] (the box keeps its size; its rotY is `turn`). Three's
 * rotation about +Y: x' = x cos + z sin, z' = -x sin + z cos.
 */
export function leafBox(cx: number, cz: number, hx: number, hz: number, turn: number, out: Float64Array): Float64Array {
  const dx = cx - hx;
  const dz = cz - hz;
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  out[0] = hx + dx * c + dz * s;
  out[1] = hz - dx * s + dz * c;
  return out;
}
