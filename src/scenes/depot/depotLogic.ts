/**
 * 2.6 Depot Nine's pure rules (no three.js scene, no DOM), unit-tested in tests/depotScene.test.ts.
 *
 *  - quadUVs: the set's screens (`emit_screen` of SM_Depot_SuitRail*) carry no UVs; each glass is
 *    four vertices of its own, two triangles. Every glass gets the whole of the one static texture
 *    (u 0..1 across, v 0..1 up), so every screen in the hall shows the same picture at the same
 *    moment: the rows in sync (script.md 2.6).
 *  - syncPulse: the slow swell every screen takes together (REDUCE FLASHING: a third as deep).
 *  - inSight: a point within range and a view cone of an eye (the rows first seen: her whisper).
 *  - ringOn: whether Peter's ringtone is sounding at a time into its cycle (the phone's buzz).
 *  - swingTurn: a hinged leaf's turn (radians) at a share of its swing (eased, signed).
 * Unreal: the screens a material instance whose UVs the mesh carries; the rest Blueprint math.
 */

/** UVs (u, v per vertex) for `count` vertices laid out as quads of four, in order (0,0) (1,0) (1,1) (0,1). */
export function quadUVs(count: number): Float32Array {
  const out = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const k = i & 3;
    out[i * 2] = k === 1 || k === 2 ? 1 : 0;
    out[i * 2 + 1] = k >= 2 ? 1 : 0;
  }
  return out;
}

/** The rows' common swell at time t (s): 1 - depth .. 1 over `period` s (a third as deep when calm). */
export function syncPulse(t: number, period: number, depth: number, calm: boolean): number {
  const d = calm ? depth / 3 : depth;
  const p = period > 0 ? period : 1;
  return 1 - d * (0.5 - 0.5 * Math.cos((2 * Math.PI * t) / p));
}

/**
 * True when (px, py, pz) is within `range` m of the eye (ex, ey, ez) and within `deg` degrees of
 * its unit view direction (fx, fy, fz). Line of sight is the caller's.
 */
export function inSight(ex: number, ey: number, ez: number, fx: number, fy: number, fz: number, px: number, py: number, pz: number, range: number, deg: number): boolean {
  const dx = px - ex;
  const dy = py - ey;
  const dz = pz - ez;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (d > range) return false;
  if (d < 1e-6) return true;
  return (dx * fx + dy * fy + dz * fz) / d >= Math.cos((deg * Math.PI) / 180);
}

/** Peter's ringtone at `t` s into a ring: sounding for `on` s of every `cycle` s. */
export function ringOn(t: number, on: number, cycle: number): boolean {
  if (!(cycle > 0) || t < 0) return false;
  return t % cycle < on;
}

/** A hinged leaf's turn (radians) at share `u` (0 shut .. 1 open) of a swing of `deg` degrees (eased out; negative deg swings the other way). */
export function swingTurn(u: number, deg: number): number {
  const k = u <= 0 ? 0 : u >= 1 ? 1 : u;
  return (1 - (1 - k) * (1 - k)) * ((deg * Math.PI) / 180);
}
