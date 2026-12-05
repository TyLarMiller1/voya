/**
 * Loudness of an eater's static by distance (pure; unit-tested). The template
 * for every suited figure: the panner only places the sound (rolloff 0) and
 * this curve alone sets its level.
 *
 * Shape, in dB around the level at REF_DIST (2 m):
 *  - far: silent past ~11 m, then it surfaces gradually (a quadratic fall-off
 *    beyond `bend`, so the slope eases in: no step where it crosses the bed);
 *  - middle: a steady `slope` dB per metre from `bend` in to 2 m, so every
 *    step towards it is heard (round 7: the old curve rose +10 dB from 9 to
 *    8 m and only +3.9 dB from 6 to 3 m);
 *  - close: `slope + lift` dB per metre inside 2 m (the chest screen sits
 *    below Leah's ears, which costs a little through HRTF), flat inside
 *    `minDist`; `at2m` is set so even that closest level stays under Leah's
 *    soft ceiling (PlayOptions.threat) instead of saturating against it.
 */
export interface ThreatCurve {
  /** Linear gain at 2 m. */
  at2m: number;
  /** dB per metre from `bend` in to 2 m. */
  slope: number;
  /** Extra dB per metre inside 2 m. */
  lift: number;
  /** Distance (m) where the far fall-off starts. */
  bend: number;
  /** Quadratic fall-off past `bend` (dB per m^2). */
  fall: number;
  /** Closest distance the curve rises to (m). */
  minDist: number;
}

const REF_DIST = 2;

/** The figure's static (test room; every eater starts from this). */
export const THREAT_CURVE: Readonly<ThreatCurve> = {
  at2m: 0.34,
  // round 8: 3 -> 3.5 dB/m from 6.5 m in, and a steeper surfacing (bend 6 -> 6.5, fall
  // 0.7 -> 1): heard between Leah's walking steps the hiss rose only ~2.4 dB/m from 8 to
  // 2 m and barely at all from 8 to 7 m, where it surfaces from the room's bed; now +5.5 dB
  // from 8 to 7 m, then 3.5 dB/m (her steps also dip 2-6 kHz while it is near:
  // AudioSystem.setThreatDistance). Still silent past ~10.5 m.
  slope: 3.5,
  lift: 1.5,
  bend: 6.5,
  fall: 1,
  minDist: 0.8,
};

/** Level in dB relative to the 2 m level. */
export function threatDb(d: number, c: Readonly<ThreatCurve> = THREAT_CURVE): number {
  const x = Math.max(c.minDist, Number.isFinite(d) ? d : Infinity);
  const close = Math.max(0, REF_DIST - x);
  const far = Math.max(0, x - c.bend);
  return c.lift * close - c.slope * (x - REF_DIST) - c.fall * far * far;
}

/** Linear gain of the static at distance `d` (m). 0 past the point where it falls under -80 dB. */
export function threatGain(d: number, c: Readonly<ThreatCurve> = THREAT_CURVE): number {
  const db = threatDb(d, c);
  return db < -80 ? 0 : c.at2m * Math.pow(10, db / 20);
}
