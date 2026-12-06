/**
 * 1.1b walkers' side-step rule, pure (walkToWork.ts calls it every frame per walker; tested in
 * tests/walkerStep.test.ts). Unreal: the avoidance task's lateral move on the spline.
 *
 * Lane frame: a walker's line is its path; `off` is how far it stands off that line (along the
 * line's normal, metres), `offTo` the lane it is easing to. Leah is given in the same frame,
 * measured from the walker's point on its line: `herAhead` along the line, `herLat` along the
 * normal. The walker moves toward `offTo` at most `maxStep` metres this frame, but never
 * sideways into her: a move that would end nearer than `near` (centre to centre), and nearer
 * than she is now, waits. Returns the new offset (`off` unchanged when it waits). No allocation.
 */
export function sideStepOffset(off: number, offTo: number, maxStep: number, herAhead: number, herLat: number, near: number): number {
  if (off === offTo) return off;
  const d = offTo - off;
  const to = Math.abs(d) <= maxStep ? offTo : off + Math.sign(d) * maxStep;
  const a2 = herAhead * herAhead;
  const lt = herLat - to;
  const lo = herLat - off;
  const q2 = a2 + lt * lt;
  return q2 >= near * near || q2 >= a2 + lo * lo ? to : off;
}
