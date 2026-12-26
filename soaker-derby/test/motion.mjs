// node test/motion.mjs [old] : how smooth every racer's run is, in each booth, at every pace and frame rate.
// Reports the worst change of leg swing between two frames, and the worst change of that change (what the eye reads as a twitch).
import { LEVELS } from '../web/js/levels.js'; import { GUNS } from '../web/js/data.js'; import { Match, roster } from '../web/js/match.js'; import { solo } from '../web/js/net.js'; import { pilot } from './pilot.js'; import { Stride, pose, blank } from '../web/js/motion.js';
export const GAITS = { horse: 'run', thoroughbred: 'run', gold: 'run', bones: 'run', unicorn: 'run', astro: 'run', dragon: 'run', duck: 'waddle', seahorse: 'swim', saucer: 'hover' };
/** One real race: p and v of every lane, once per tick. */
export function race(lv, gunId = 'brass', seed = 5) {
  const c = solo({ n: 'You', c: 0, h: 'none' }), m = new Match(c, { id: 'x', lv, seed, diff: 'normal', roster: roster(c.peers(), { seed }) }, { gunId }), fly = pilot(m.sim, { skill: 0.8, seed: 9 }), out = [];
  for (let i = 0; i < 60 * 170 && m.ph !== 'done'; i++) { m.step(1 / 60, fly(1 / 60)); if (m.sim.held) m.power(); m.sim.ev.length = m.ev.length = 0; if (m.ph === 'race') out.push(m.lanes.map((l) => [l.p, l.v, !!(l.fin || l.out)])); } return out;
}
const OLD = () => { let p = 0; return (dt, P, v, t, seed) => { p += (P - p) * Math.min(1, dt * 9); const run = Math.min(1, Math.abs(v) * 45), w = t * (5 + run * 11) + seed; return { p, a: [Math.sin(w) * 0.75 * run, Math.sin(w) * 0.1 * run, Math.abs(Math.sin(w)) * 0.1 * run] }; }; };
const NEW = (gait) => { const s = new Stride(), o = blank(); return (dt, P, v, t, seed) => { s.step(dt, P, v); pose(gait, s, t, seed, o); return { p: s.p, a: [gait === 'run' ? Math.max(...o.legs.map(Math.abs)) && o.legs[0] : o.lean * 4, o.lean, o.y] }; }; };
/** every: frames per second drawn; msgs: how often the position arrives (12 = a friend's racer). */
export function measure(track, lane, gait, { fps = 60, msgs = 60, old = false } = {}) {
  const f = (old ? OLD : NEW)(gait), dt = 1 / fps, r = { leg: 0, jerk: 0, tilt: 0, back: 0, slip: 0 }; let q = null, dq = null;
  for (let t = 0; t < track.length / 60; t += dt) {
    const i = Math.min(track.length - 1, Math.floor(Math.floor(t * msgs) * (60 / msgs))), [P, v, end] = track[i][lane]; if (end) break; const s = f(dt, P, v, t + 20, lane * 1.7);
    if (q) { const d = s.a.map((x, k) => (x - q.a[k]) / dt / 60), vel = (s.p - q.p) / dt; r.leg = Math.max(r.leg, Math.abs(d[0])); r.tilt = Math.max(r.tilt, Math.abs(d[1])); if (dq) { r.jerk = Math.max(r.jerk, (Math.abs(d[0] - dq.d[0]) / dt) / 60); r.slip = Math.max(r.slip, Math.abs(vel - dq.vel) / dt); } dq = { d, vel }; }
    q = { p: s.p, a: [...s.a] };
  }
  return r;
}
if (process.argv[1]?.endsWith('motion.mjs')) {
  const old = process.argv[2] === 'old', D = (x) => ((x * 180) / Math.PI).toFixed(1).padStart(6);
  console.log(`${old ? 'OLD' : 'NEW'}  worst over 5 lanes: leg swing per 1/60 s (deg), change of it (deg), surge (tracks/s2)`);
  for (const L of LEVELS) { const row = []; let vmax = 0; for (const g of [GUNS[0], GUNS[2], GUNS[4]]) { const tr = race(L.id, g.id); for (const f of tr) for (const l of f) if (!l[2]) vmax = Math.max(vmax, Math.abs(l[1])); for (const o of [{ fps: 60 }, { fps: 30 }, { fps: 144 }, { fps: 60, msgs: 12 }]) row.push(...[0, 1, 2, 3, 4].map((l) => measure(tr, l, GAITS[L.racer], { ...o, old }))); }
    const w = (k) => Math.max(...row.map((r) => r[k])); console.log(L.id.padEnd(8), L.racer.padEnd(9), 'leg', D(w('leg')), ' jerk', D(w('jerk')), ' surge', w('slip').toFixed(2).padStart(6), ' top speed', vmax.toFixed(3)); }
}
