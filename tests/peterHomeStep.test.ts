import { describe, expect, it } from 'vitest';
import cutscenes from '../src/data/cutscenes.json';

/**
 * 1.4's back step is cut like film (ART r5 #6): every cut between two third-person set-ups
 * moves the camera's view at least 30 degrees (no jump cuts between near-identical angles),
 * and every cut lands on a line's start (the line within half a second after it).
 */
type V = [number, number, number];
interface Cam { t: number; name?: string; from: { pos: V; lookAt: V }; to?: { pos?: V; lookAt?: V } }

const events = (cutscenes as unknown as { cutscenes: Record<string, { events: Record<string, unknown>[] }> }).cutscenes['1_4_back_step'].events;
const cams = events.filter((e) => e.do === 'camera' && e.mode === 'third') as unknown as Cam[];
const lines = events.filter((e) => e.do === 'line') as unknown as { t: number; id: string }[];

const dir = (pos: V, at: V): V => {
  const d: V = [at[0] - pos[0], at[1] - pos[1], at[2] - pos[2]];
  const l = Math.hypot(...d);
  return [d[0] / l, d[1] / l, d[2] / l];
};
const angle = (a: V, b: V): number => (Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * 180) / Math.PI;

describe('1.4 back step edit', () => {
  it('has about five to seven set-ups', () => {
    expect(cams.length).toBeGreaterThanOrEqual(5);
    expect(cams.length).toBeLessThanOrEqual(7);
  });

  it('never cuts between two set-ups less than 30 degrees apart', () => {
    for (let i = 1; i < cams.length; i++) {
      const a = cams[i - 1];
      const endPos = a.to?.pos ?? a.from.pos;
      const endAt = a.to?.lookAt ?? a.from.lookAt;
      const b = cams[i];
      const deg = angle(dir(endPos, endAt), dir(b.from.pos, b.from.lookAt));
      expect(deg, `${a.name} -> ${b.name}`).toBeGreaterThanOrEqual(30);
    }
  });

  it('cuts on line starts (after the establishing shot, a line begins within 0.5 s of each cut)', () => {
    for (let i = 1; i < cams.length; i++) {
      const c = cams[i];
      const hit = lines.some((l) => l.t >= c.t && l.t - c.t <= 0.5);
      expect(hit, `${c.name} at ${c.t}`).toBe(true);
    }
  });
});
