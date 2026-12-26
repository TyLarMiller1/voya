import test from 'node:test'; import assert from 'node:assert/strict';
import { at, band, BARS } from '../web/js/music.js';
import { LEVELS, CHAPTERS, find, level, arrived } from '../web/js/levels.js'; import { weekOf, daysLeft } from '../web/js/weekly.js'; import { LOOK, RACER } from '../web/js/looks.js'; import { existsSync } from 'node:fs'; import { GUNS } from '../web/js/data.js'; import { Sim } from '../web/js/sim.js';
import { Match, roster, hostOf, COUNT } from '../web/js/match.js'; import { solo } from '../web/js/net.js'; import { pilot, run } from './pilot.js';

test('every booth can be won with every gun by a decent shot', () => { for (const L of LEVELS) for (const g of GUNS) { const s = run(L.id, g.id, 0.7, 11); assert.ok(s.p >= 1, `${L.id} with ${g.id} stuck at ${s.p.toFixed(2)}`); } });
test('better aim is always faster', () => { for (const L of LEVELS) { const f = (k) => [1, 2, 3, 4].reduce((a, i) => a + run(L.id, 'brass', k, i * 31).t, 0); assert.ok(f(0.85) < f(0.35), L.id); } });
test('the same seed gives everyone the same board, however they shoot and at any frame rate', () => {
  for (const L of LEVELS) { const a = new Sim({ lv: L.id, seed: 5 }), b = new Sim({ lv: L.id, seed: 5, gunId: 'hose' });
    for (let i = 0; i < 600; i++) a.step(1 / 60, { x: 9, y: 9, fire: false }); for (let i = 0; i < 300; i++) b.step(1 / 30, { x: -9, y: 9, fire: true });
    if (a.tg) assert.ok(Math.abs(a.tg.x - b.tg.x) < 0.06, L.id); assert.equal(a.ents.filter((e) => e.type === 'balloon')[0]?.kind, b.ents.filter((e) => e.type === 'balloon')[0]?.kind, L.id); }
});
test('no water, no win', () => { const s = new Sim({ lv: 'fair' }); for (let i = 0; i < 3600; i++) s.step(1 / 60, { x: 0, y: 1.2, fire: false }); assert.equal(s.p, 0); });
test('an umbrella blocks one attack', () => { const s = new Sim({ lv: 'fair' }); s.held = 'shield'; s.use(); assert.equal(s.suffer('soak'), false); assert.equal(s.suffer('soak'), true); });

test('the ladder is whole: every booth once, with its look, racer, pictures and poster', () => {
  assert.ok(LEVELS.length >= 25); assert.equal(new Set(LEVELS.map((l) => l.id)).size, LEVELS.length); assert.equal(CHAPTERS.flatMap((c) => c.ids).length, LEVELS.length);
  for (const l of LEVELS) { assert.ok(l.goal && l.tip && l.extra.text && (l.kind || l.knock), l.id); assert.ok(LOOK[l.id] && RACER[l.racer], l.id); for (const f of [`photo/booth-${l.id}.webp`, `photo/sign-${l.id}.webp`, `photo/racer-${l.racer}.webp`, `photo/racer-${l.racer}-mask.webp`, `photo/target-${LOOK[l.id].target || 'fair'}.webp`, `img/${l.id}.jpg`]) assert.ok(existsSync(new URL('../web/' + f, import.meta.url)), f); }
});
test('a new travelling booth arrives every week, stays, and is the same for everyone', () => {
  const t0 = Date.UTC(2026, 11, 26), wk = 7 * 86400000; assert.equal(weekOf(t0), 1); assert.equal(daysLeft(t0), 2); assert.equal(arrived(t0).length, 1); assert.equal(weekOf(Date.UTC(2026, 11, 28)), 2); assert.equal(arrived(t0 + 52 * wk).length, 53); assert.equal(arrived(0).length, 1);
  assert.deepEqual([1, 2, 24, 25, 60, 105].map((n) => find('w' + n).name), ['Gusty Colour Call', 'Floating Fire Drill', 'Double-Time Gull Alley', 'Midnight Colour Call', 'Wobbly Balance Act', 'Wobbly Clock Shot'], 'booths people have raced must never change');
  for (const bad of ['w0', 'w', 'w12345', 'wx', '__proto__', 'nope', null]) { assert.equal(find(bad), null); assert.equal(level(bad).id, 'fair'); }
  const names = arrived(t0 + 103 * wk).map((l) => l.name); assert.ok(new Set(names).size > 90, `${new Set(names).size} different names in two years`);
});
test('the travelling booths of the next two years can all be won, and good aim wins them', () => {
  for (const L of arrived(Date.UTC(2028, 11, 20))) { const a = [1, 2].map((i) => run(L.id, 'brass', 0.85, i * 31)), b = run(L.id, 'brass', 0.3, 31); assert.ok(a.every((s) => s.p >= 1), L.id); assert.ok(a[0].t + a[1].t < 2 * Math.max(b.t, 1) || L.rule === 'neon', `${L.id} ${L.name}`); assert.ok((a[0].t + a[1].t) / 2 < L.pace * 1.7, `${L.id} ${L.name} takes ${a[0].t}`); }
});
test('saves from the ten-booth game keep what they had opened', async () => {
  const store = await import('../web/js/save.js'); globalThis.localStorage = { getItem: () => JSON.stringify({ earned: 90, stars: { fair: [1, 1, 0], pond: [1, 0, 0], pier: [1, 0, 0], future: [1, 0, 0] } }), setItem() {} };
  store.load(); const open = (id) => store.unlocked(LEVELS.findIndex((l) => l.id === id)); for (const id of ['derby', 'fair', 'pond', 'cans', 'pier', 'cake', 'gopher', 'haunt']) assert.ok(open(id), id); assert.ok(!open('mill')); assert.ok(!open('grand')); assert.deepEqual(store.me.stars.future, [1, 0, 0]); Object.assign(store.me, { earned: 0, stars: {}, open: [], told: [] }); delete globalThis.localStorage;
});

const play = (lv, skill, seed, diff = 'normal') => { const ch = solo({ n: 'Me', c: 0 }), m = new Match(ch, { id: 'a', lv, seed, diff, roster: roster(ch.peers(), { seed }) }), p = pilot(m.sim, { skill, seed }); for (let i = 0; i < 60 * 200 && m.ph !== 'done'; i++) { m.step(1 / 60, m.ph === 'race' ? p(1 / 60) : { x: 0, y: 1, fire: false }); if (m.sim.held) m.power(); m.sim.ev.length = 0; m.ev.length = 0; } return m; };
test('solo races end with a full ranking', () => { for (const L of LEVELS) { const m = play(L.id, 0.6, 21); assert.equal(m.ph, 'done', L.id); assert.equal(new Set(m.res).size, 5, L.id); assert.ok(m.rank() >= 1); } });
test('sharp shooters win and shaky ones do not, on every booth', () => { for (const L of LEVELS) { const r = (k) => [1, 2, 3, 4, 5, 6].reduce((a, i) => a + play(L.id, k, i * 7).rank(), 0) / 6; const hi = r(0.88), lo = r(0.3); assert.ok(hi < 1.7, `${L.id} sharp avg place ${hi}`); assert.ok(lo > hi, `${L.id} ${lo} vs ${hi}`); } });

/** Rooms in memory: n players on one table. */
function table(n) { const all = new Map(); return Array.from({ length: n }, (_, i) => { const id = 'p' + i, s = { n: 'P' + i, c: i, t: i + 1 }; all.set(id, s); return { id, set: (p) => { all.set(id, { ...all.get(id), ...JSON.parse(JSON.stringify(p)) }); }, peers: () => [...all].map(([k, v]) => ({ id: k, s: v })), leave: () => all.delete(id), up: () => true }; }); }
test('three friends and two bots agree on the result', () => {
  const chs = table(3), def = { id: 'x', lv: 'fair', seed: 9, diff: 'normal', roster: roster(chs[0].peers(), { seed: 9 }) }; assert.equal(def.roster.length, 5);
  const ms = chs.map((c) => new Match(c, def)), ps = ms.map((m, i) => pilot(m.sim, { skill: 0.5 + i * 0.17, seed: i + 1 }));
  for (let i = 0; i < 60 * 150; i++) ms.forEach((m, j) => m.step(1 / 60, m.ph === 'race' ? ps[j](1 / 60) : { x: 0, y: 1, fire: false }));
  assert.ok(ms.every((m) => m.ph === 'done')); assert.deepEqual(ms[1].res, ms[0].res); assert.deepEqual(ms[2].res, ms[0].res); assert.ok(JSON.stringify(chs[0].peers()[0].s).length < 4096, 'fits a presence object');
});
test('the race goes on when the host leaves', () => {
  const chs = table(3), def = { id: 'x', lv: 'fair', seed: 4, diff: 'normal', roster: roster(chs[0].peers(), { seed: 4 }) }, ms = chs.map((c) => new Match(c, def)), ps = ms.map((m, i) => pilot(m.sim, { skill: 0.6, seed: i + 1 }));
  for (let i = 0; i < 60 * 150; i++) { if (i === 900) chs[0].leave(); ms.forEach((m, j) => { if (j || i < 900) m.step(1 / 60, m.ph === 'race' ? ps[j](1 / 60) : { x: 0, y: 1, fire: false }); }); }
  assert.equal(hostOf(chs[1].peers()), 'p1'); assert.equal(ms[1].ph, 'done'); assert.deepEqual(ms[1].res, ms[2].res);
});
test('an attack reaches the right player once', () => {
  const chs = table(2), def = { id: 'x', lv: 'fair', seed: 4, diff: 'normal', roster: roster(chs[0].peers(), { seed: 4, bots: false }) }, [a, b] = chs.map((c) => new Match(c, def)), idle = { x: 0, y: 1, fire: false };
  const go = (n) => { for (let i = 0; i < n; i++) { a.step(1 / 60, idle); b.step(1 / 60, idle); } }; go(60 * (COUNT + 1)); a.sim.held = 'soak'; a.power(); go(30);
  assert.ok(b.sim.fx_.soak > 0); assert.equal(b.ev.filter((e) => e.k === 'ouch').length, 1); assert.equal(a.sim.fx_.soak, 0);
});
test('hostile presence cannot break a race', () => {
  const chs = table(2), def = { id: 'x', lv: 'fair', seed: 4, diff: 'normal', roster: roster(chs[0].peers(), { seed: 4 }) }, a = new Match(chs[0], def);
  chs[1].set({ mid: 'x', p: 'NaN', v: null, fin: -5, atk: { n: 'x', k: '__proto__', to: '*' }, r: { id: 'x', res: ['p1'] }, n: '<img onerror=1>', t: 5 }); for (let i = 0; i < 900; i++) a.step(1 / 60, { x: 0, y: 1, fire: true }); assert.equal(a.res, null); assert.ok(a.lanes.every((l) => isFinite(l.p)));
});

test('friends who picked the same colour still race in different ones, first come first served', () => {
  const peers = [3, 1, 2, 5, 4].map((t) => ({ id: 'p' + t, s: { n: 'P' + t, c: 2, t } })), r = roster(peers, { seed: 5 });
  assert.equal(new Set(r.map((q) => q.c)).size, 5); assert.equal(r[0].id, 'p1'); assert.equal(r[0].c, 2);
  const two = roster(peers.slice(0, 2), { seed: 9 }); assert.equal(new Set(two.map((q) => q.c)).size, 5, 'bots too');
});

test('prizes become news once they can be afforded, and stop once the prize booth has been seen', async () => {
  const store = await import('../web/js/save.js'), me = store.load(), ids = () => store.newPrizes().map((x) => x.id);
  assert.deepEqual(ids(), []); assert.equal(store.nextPrize().id, 'party');
  me.earned = 55; assert.deepEqual(ids(), ['party', 'top']); assert.equal(store.nextPrize().id, 'triple');
  assert.deepEqual(store.tell(), ['party', 'top']); assert.deepEqual(ids(), []); me.earned = 62; assert.deepEqual(ids(), ['triple']);
});

test('every racer runs smoothly in every booth, at any frame rate, near or over the network', async () => {
  const { race, measure, GAITS } = await import('./motion.mjs');
  for (const L of LEVELS) for (const g of ['brass', 'hose']) { const tr = race(L.id, g); for (let l = 0; l < 5; l++) for (const o of [{ fps: 60 }, { fps: 30 }, { fps: 144 }, { fps: 60, msgs: 12 }]) {
    const r = measure(tr, l, GAITS[L.racer], o), at = `${L.id} ${g} lane ${l} ${JSON.stringify(o)}`; assert.ok(r.leg < 0.2, `${at}: legs jump ${r.leg}`); assert.ok(r.tilt < 0.06, `${at}: body jumps ${r.tilt}`); assert.ok(r.jerk < 0.25, `${at}: twitch ${r.jerk}`); } }
});
test('the band: every booth has a tune, no bar is short, and long notes sit on their chord', () => {
  for (const l of LEVELS) { assert.ok(band(l.id) !== band('nope') || l.id === 'fair', l.id); assert.ok(band(l.id)[0] >= 126, `${l.id} is upbeat`); let off = 0, long = 0;
    for (let k = 0; k < BARS * 8; k++) { const o = at(l.id, k); for (const q of [o.lead, o.bass, ...(o.chord || [])]) assert.ok(q === undefined || (Number.isFinite(q) && Math.abs(q) < 40), `${l.id} ${k}`);
      if (o.lead !== undefined && k % 2 === 0 && o.len > 1) { long++; let c; for (let j = 0; j < 4 && !c; j++) c = at(l.id, k - (k % 4) + j).chord; const pc = (x) => ((x % 12) + 12) % 12; if (!c.map(pc).includes(pc(o.lead))) off++; } }
    assert.ok(long > 40 && off / long < 0.08, `${l.id}: ${off} of ${long} long notes off the chord`); }
});
