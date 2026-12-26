// A race between up to five lanes. Every player runs their own board (Sim) and shares only what others need to
// see: progress, aim, trigger, attacks. The host (whoever has been at the booth longest) also runs the bots,
// the knock-outs and the finish. If the host leaves, the next one carries on from the last shared state.
// A solo race is the same thing in a room of one.
import { Sim, rng } from './sim.js';
import { level } from './levels.js';
import { BOTS, LANES, DIFFS, POWERS } from './data.js';

export const COUNT = 3.6;
const num = (v, a, b, d = 0) => (typeof v === 'number' && isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
export const cleanName = (s) => String(s ?? '').replace(/[^\p{L}\p{N} .'!_-]/gu, '').trim().slice(0, 14) || 'Someone';
/** Other people's lobby card, made safe to draw. */
export const card = (id, s) => ({ id, n: cleanName(s.n), c: num(s.c, 0, 7) | 0, h: String(s.h || 'none').slice(0, 8), t: num(s.t, 0, 9e15, 9e15), rd: !!s.rd });

/** Longest at the booth hosts. */
export function hostOf(peers) { let b = null; for (const p of peers) { const t = num(p.s.t, 1, 9e15, 9e15); if (!b || t < b.t || (t === b.t && p.id < b.id)) b = { id: p.id, t }; } return b && b.id; }

/** No two people race in the same colour: whoever sat down first keeps theirs. */
export function spread(cards) { const used = new Set(); return cards.map((q) => { let c = q.c; if (used.has(c)) { const free = [0, 1, 2, 3, 4, 5, 6, 7].find((k) => !used.has(k) && !cards.some((o) => o.c === k)); if (free !== undefined) c = free; } used.add(c); return { ...q, c }; }); }

/** Lanes for a race: people first, in order of arrival, then bots. */
export function roster(peers, { seed, bots = true }) {
  const r = rng(seed), out = spread(peers.map((p) => card(p.id, p.s)).sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1)).slice(0, LANES)).map(({ id, n, c, h }) => ({ id, n, c, h }));
  if (bots) {
    const names = [...BOTS], hats = ['none', 'party', 'top', 'prop'], sk = [1, 0.93, 0.86, 0.79].sort(() => r() - 0.5), used = new Set(out.map((o) => o.c));
    for (let i = 0; out.length < LANES; i++) {
      const free = [0, 1, 2, 3, 4, 5, 6, 7].filter((c) => !used.has(c)), c = free[Math.floor(r() * free.length)] ?? i; used.add(c);
      out.push({ id: 'bot' + i, n: names.splice(Math.floor(r() * names.length), 1)[0], c, h: hats[Math.floor(r() * 4)], bot: sk[i % 4] });
    }
  }
  return out;
}

export class Match {
  /** m: { id, lv, seed, diff, roster }, shared by the host. ch: a net.js channel. */
  constructor(ch, m, { gunId = 'brass' } = {}) {
    this.ch = ch; this.m = m; this.L = level(m.lv); this.me = ch.id; this.ev = [];
    this.lanes = m.roster.slice(0, LANES).map((r) => ({ id: String(r.id), n: cleanName(r.n), c: num(r.c, 0, 7) | 0, h: r.h, bot: r.bot ? num(r.bot, 0.3, 2, 1) : 0, p: 0, v: 0, f: 0, x: 0, y: 1.2, fin: 0, out: 0, shield: 0, slow: 0, rush: 0, gone: false, seen: 0 }));
    this.my = this.lanes.find((l) => l.id === this.me) || null; // null: watching
    this.sim = new Sim({ lv: m.lv, seed: m.seed, gunId }); if (!this.my) this.sim.done = true;
    this.count = COUNT; this.t = 0; this.ph = 'count'; this.res = null; this.outs = []; this.atk = null; this.atkN = 0; this.batk = null; this.batkSeen = 0;
    this.pub = 0; this.close = 0; this.solo = m.roster.filter((r) => !r.bot).length <= 1;
    this.r = rng(m.seed ^ 0x9e37); this.botT = 9; this.deadline = 0; this.lastCount = 9; this.saw = {};
  }
  /** Only people still in this race can host it. */
  hostId(peers = this.ch.peers()) { return hostOf(peers.filter((p) => p.id === this.me || p.s.mid === this.m.id)); }
  get isHost() { return this.hostId() === this.me; }
  /** Lanes from first to last. */
  standings() {
    if (this.res) return this.res.map((id) => this.lanes.find((l) => l.id === id)).filter(Boolean);
    return [...this.lanes].sort((a, b) => (a.out && b.out ? b.out - a.out : a.out ? 1 : b.out ? -1 : 0) || (a.fin && b.fin ? a.fin - b.fin : a.fin ? -1 : b.fin ? 1 : 0) || b.p - a.p);
  }
  rank(id = this.me) { return this.standings().findIndex((l) => l.id === id) + 1; }

  step(dt, inp) {
    dt = Math.min(dt, 0.25);
    this.listen();
    if (this.ph === 'count') {
      this.count -= dt; const c = Math.ceil(this.count - 0.6);
      if (c !== this.lastCount && c > 0 && c <= 3) this.ev.push({ k: 'count', n: c }); this.lastCount = c;
      if (this.count <= 0) { this.ph = 'race'; this.ev.push({ k: 'go' }); }
    } else if (this.ph === 'race') {
      this.t += dt; const my = this.my, s = this.sim;
      if (my && !my.out && !my.fin) {
        s.step(dt, inp); my.p = s.p; my.v = s.speed; my.f = s.firing ? 1 : 0; my.x = s.aimX; my.y = s.aimY;
        if (s.p >= 1) { my.fin = this.t; s.done = true; this.ev.push({ k: 'home' }); }
      } else s.step(dt, { x: s.aim.x, y: s.aim.y, fire: false });
      if (this.isHost) this.host(dt);
    }
    this.pub -= dt; if (this.pub <= 0) { this.pub = 1 / 12; this.publish(); }
  }

  /** Fire the prize in hand. */
  power() {
    if (!this.my || this.ph !== 'race' || this.my.fin || this.my.out) return;
    const k = this.sim.use(); if (!k) return;
    this.atk = { n: ++this.atkN, k, to: this.aimAttack(this.my, k) }; this.ev.push({ k: 'sent', kind: k, to: this.atk.to });
    if (this.isHost) this.onBots(this.me, this.atk);
    this.publish();
  }
  /** Soak hits whoever is just ahead (or second place when you lead); freeze hits everyone. */
  aimAttack(from, k) {
    if (k === 'freeze') return '*';
    const s = this.standings().filter((l) => !l.fin && !l.out && !l.gone), i = s.indexOf(from), v = s[i - 1] || s[i + 1]; return v ? v.id : '';
  }
  onBots(from, a) {
    for (const l of this.lanes) if (l.bot && l.id !== from && !l.fin && (a.to === '*' || a.to === l.id)) { if (l.shield > 0) l.shield = 0; else l.slow = a.k === 'soak' ? 3 : 2.4; }
  }
  onMe(from, a) {
    if (!this.my || this.my.fin || this.my.out || from === this.me || (a.to !== '*' && a.to !== this.me)) return;
    const l = this.lanes.find((q) => q.id === from); if (!l || !POWERS[a.k]?.attack) return;
    const hit = this.sim.suffer(a.k); this.ev.push({ k: hit ? 'ouch' : 'saved', kind: a.k, from: l.n });
  }

  publish() {
    const my = this.my, o = { mid: this.m.id };
    if (my) Object.assign(o, { p: +my.p.toFixed(4), v: +my.v.toFixed(4), f: my.f, x: +my.x.toFixed(2), y: +my.y.toFixed(2), fin: +my.fin.toFixed(3), atk: this.atk });
    if (this.isHost) { o.m = this.m; o.r = { id: this.m.id, t: +this.t.toFixed(2), b: this.lanes.filter((l) => l.bot).map((l) => [l.id, +l.p.toFixed(4), +l.v.toFixed(4), l.f, +l.fin.toFixed(2)]), out: this.outs, a: this.batk, res: this.res }; }
    this.ch.set(o);
  }

  listen() {
    const peers = this.ch.peers(), h = this.hostId(peers), here = new Set();
    for (const q of peers) {
      if (q.id === this.me) { here.add(q.id); continue; }
      const s = q.s; if (s.mid !== this.m.id) { if (!this.saw[q.id] && this.t < 4) here.add(q.id); continue; }
      here.add(q.id); const l = this.lanes.find((e) => e.id === q.id && !e.bot);
      if (l) { this.saw[l.id] = 1; l.p = num(s.p, 0, 1, l.p); l.v = num(s.v, -1, 1); l.f = s.f ? 1 : 0; l.x = num(s.x, -3, 3); l.y = num(s.y, -1, 4); l.fin = num(s.fin, 0, 999);
        if (s.atk && num(s.atk.n, 0, 1e6) > l.seen) { l.seen = s.atk.n; const a = { k: String(s.atk.k), to: String(s.atk.to) }; this.onMe(l.id, a); if (h === this.me) this.onBots(l.id, a); } }
      if (q.id === h && s.r && s.r.id === this.m.id) this.hear(s.r);
    }
    for (const l of this.lanes) if (!l.bot && l.id !== this.me) l.gone = !here.has(l.id);
  }
  hear(r) {
    if (Array.isArray(r.b)) for (const b of r.b) { const l = this.lanes.find((e) => e.bot && e.id === b[0]); if (l) { l.p = num(b[1], 0, 1); l.v = num(b[2], -1, 1); l.f = b[3] ? 1 : 0; l.fin = num(b[4], 0, 999); } }
    if (Array.isArray(r.out) && r.out.length > this.outs.length) for (const id of r.out.slice(this.outs.length)) this.knock(String(id));
    if (r.a && num(r.a.n, 0, 1e6) > this.batkSeen) { this.batkSeen = r.a.n; this.batk = r.a; this.onMe(String(r.a.from), { k: String(r.a.k), to: String(r.a.to) }); }
    if (Array.isArray(r.res) && !this.res && this.ph === 'race') this.finish(r.res.map(String));
  }
  knock(id) {
    const l = this.lanes.find((e) => e.id === id); if (!l || l.out) return;
    if (this.my && !this.my.out && this.rank() !== 1) this.close++;
    this.outs.push(id); l.out = this.outs.length; l.f = 0; this.ev.push({ k: 'out', id, n: l.n, me: id === this.me }); if (id === this.me) this.sim.done = true;
  }
  finish(res) { this.res = res; this.ph = 'done'; this.sim.done = true; this.ev.push({ k: 'done' }); }

  /** Host only: bots, knock-outs, the finish. */
  host(dt) {
    const L = this.L, people = this.lanes.filter((l) => !l.bot && !l.out && !l.gone), best = people.reduce((m, l) => Math.max(m, l.p), 0), k = DIFFS.find((d) => d.id === this.m.diff)?.k ?? 1;
    for (const l of this.lanes) {
      if (!l.bot || l.out || l.fin) continue;
      l.shield = Math.max(0, l.shield - dt); l.slow = Math.max(0, l.slow - dt); l.rush = Math.max(0, l.rush - dt);
      const i = this.lanes.indexOf(l) * 1.7, w = 0.5 + 0.5 * Math.sin(this.t * 0.55 + i * 3) * Math.sin(this.t * 0.23 + i), gap = l.p - best;
      const rub = gap > 0.12 ? 0.8 : gap < -0.18 ? 1.15 : 1;
      const v = (l.bot * k * (0.7 + 0.6 * w) * rub * (l.slow > 0 ? 0.3 : 1) * Math.min(1, this.t / 1.5)) / L.pace + (l.rush > 0 ? 0.04 : 0);
      l.v += (v - l.v) * Math.min(1, dt * 3); l.p = Math.min(1, l.p + l.v * dt); l.f = l.slow > 0 ? 0 : Math.sin(this.t * 1.9 + i * 5) > -0.86 ? 1 : 0;
      if (l.p >= 1) l.fin = this.t;
    }
    this.botT -= dt;
    if (this.botT <= 0) {
      this.botT = 9 + this.r() * 8; const b = this.lanes.filter((l) => l.bot && !l.out && !l.fin);
      if (b.length) { const l = b[Math.floor(this.r() * b.length)], q = this.r();
        if (q < 0.3) l.shield = 14; else if (q < 0.45) l.rush = 1.25; // about 5% of the track, run rather than jumped
        else { const kind = q < 0.75 ? 'soak' : 'freeze'; this.batk = { n: ++this.batkSeen, from: l.id, k: kind, to: this.aimAttack(l, kind) }; this.onBots(l.id, this.batk); this.onMe(l.id, this.batk); } }
    }
    const live = this.lanes.filter((l) => !l.out && !l.gone), fin = live.filter((l) => l.fin);
    if (L.knock) {
      if (this.t >= L.knock * (this.outs.length + 1) && live.length > 1) this.knock(live.reduce((a, b) => (b.p < a.p ? b : a)).id);
      if (this.lanes.filter((l) => !l.out && !l.gone).length <= 1 || fin.length) this.end();
    } else {
      if (fin.length && !this.deadline) this.deadline = this.t + 10;
      const racing = people.filter((l) => !l.fin).length;
      if (fin.length === live.length || (this.deadline && this.t > this.deadline) || (!racing && fin.length) || this.t > 150) this.end();
    }
  }
  end() { if (!this.res) { this.finish(this.standings().map((l) => l.id)); this.publish(); } }

  /** What the player did, for stars and tickets. */
  report() { const s = this.sim; return { rank: this.my ? this.rank() : 0, time: this.my?.fin || this.t, fin: !!this.my?.fin, acc: s.accuracy, close: this.close, ...s.stat }; }
}
