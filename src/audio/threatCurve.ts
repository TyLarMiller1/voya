/**
 * Loudness of an eater's static by distance (pure; unit-tested). The template
 * for every suited figure: the panner only places the sound (rolloff 0) and
 * this curve alone sets its level.
 *
 * Shape, in dB around the level at REF_DIST (2 m):
 *  - far: silent past ~13 m (-58 dB at 12 m), then it surfaces gradually (a
 *    quadratic fall-off beyond `bend`, so the slope eases in: no step where it
 *    crosses the bed), already over Leah's walking floor at 8 m;
 *  - middle: a steady `slope` dB per metre from `bend` in to 2 m, so every
 *    step towards it is heard (round 7: the old curve rose +10 dB from 9 to
 *    8 m and only +3.9 dB from 6 to 3 m);
 *  - close: `slope + lift` dB per metre inside 2 m, flat inside `minDist`: the
 *    last metres keep climbing (P2 round 3, FEEL 6: with `lift` -1.2 the static
 *    plateaued from 2.4 to 1 m, +1 dB a half metre). The suit static's own crest
 *    is ~7 dB (sfx.static.suit is pre-clipped), so even at `minDist` its peaks
 *    stay under the gameplay ceiling's knee instead of saturating against it.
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
  at2m: 0.53,
  // round 8: 3 -> 3.5 dB/m from 6.5 m in, and a steeper surfacing (bend 6 -> 6.5, fall
  // 0.7 -> 1): heard between Leah's walking steps the hiss rose only ~2.4 dB/m from 8 to
  // 2 m and barely at all from 8 to 7 m, where it surfaces from the room's bed; now +5.5 dB
  // from 8 to 7 m, then 3.5 dB/m (her steps also dip 2-6 kHz while it is near:
  // AudioSystem.setThreatDistance). Still silent past ~10.5 m.
  // P2 round 2 (FEEL 3): measured between her steps (1.5-7 kHz) it was still flat from 9 to
  // 5.5 m, buried at ~-40 dBFS, then ~5.3 dB/m. Now +3.9 dB at 2 m (0.34 -> 0.53 with lift
  // 1.5 -> -1.2: the closest level about the same), 3.3 dB/m in the middle, the surfacing
  // moved out (bend 6.2, fall 0.75): +6 dB at 8 m. With the quieter floor (rain low-passed out
  // of the band, a deeper dip on her steps' reverb send) every metre from 8 to 2 m rises
  // 2.9-4.0 dB between her walking steps (corridor walks: 8 m -44, 7 m -40.6, 6 m -37.5,
  // 5 m -34.1, 4 m -28 (with the swell), 3 m -25, 2 m -21.2 dBFS, 1.5-7 kHz).
  // P2 round 3 (FEEL 6): lift -1.2 -> +0.5, so the static keeps growing 3.65 dB/m inside 2 m; slope 3.3 -> 3.15
  // with the new sfx.static.suit (crest ~7 dB, 1 dB hotter than the old hiss in loudness): the far
  // levels over the room bed stay where they were, the closest peaks stay under the gameplay knee.
  slope: 3.15,
  lift: 0.5,
  bend: 6.2,
  fall: 0.75,
  minDist: 0.95,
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
