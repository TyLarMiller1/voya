/**
 * Where 1.3's call picks up after a checkpoint restore cut it short (pure; tests/nightFixes.test.ts).
 *
 * Every line of the call after its first answers the line before it, except her alley line
 * (`1_3_080_leah`, a new topic), so the only places a call can restart without a reply coming
 * back with no question are its first line and that alley line. A resumed call is a fresh ring, so
 * it always opens on his first line ("Lee Lee! Tell me you're inside."); if she had already
 * reached her alley line, it then plays as a late call (the `1_3_call_late` flag skips the middle
 * she has already heard) and goes on from the alley line. Script lines only, by line conditions.
 */
export interface CallResume {
  /** The line id the redial starts on (always the call's first line), or null: nothing to resume. */
  from: string | null;
  /** The call counts as heard (saved on one of its last `doneWithin` lines). */
  done: boolean;
  /** Play it as a late call (skip the middle): she had reached her alley line. */
  late: boolean;
  /** Open her alley line's gate (she had reached it). */
  alleyOpen: boolean;
}

/**
 * @param lines the call's line ids in order
 * @param at the index of the last line she started hearing (flag `1_3_call_line`), < 0 for none
 * @param doneWithin a save on one of the last this-many lines counts the call as heard
 * @param alleyLine the id of her alley line (the one line that opens a new exchange mid-call)
 */
export function callResume(lines: readonly string[], at: number, doneWithin: number, alleyLine: string): CallResume {
  const i = at >= 0 && at < lines.length ? at : -1;
  if (i >= 0 && i >= lines.length - doneWithin) return { from: null, done: true, late: false, alleyOpen: false };
  const alleyAt = lines.indexOf(alleyLine);
  const pastAlley = alleyAt >= 0 && i >= alleyAt;
  return { from: lines[0] ?? null, done: false, late: pastAlley, alleyOpen: pastAlley };
}
