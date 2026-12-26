// One player's board: water, targets, prizes, racer progress. No drawing, no DOM, no clock of its own,
// so it runs the same on every phone and computer and in the tests.
// Space: x across, y up, z from the muzzle (0) to the board (8). Metres and seconds.
import { gun, POWER_IDS } from './data.js';
import { level } from './levels.js';

export const D = 8, MX = 0, MY = -1.1, H = 1 / 60;
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export class Sim {
  constructor({ lv, seed = 1, gunId = 'brass' }) {
    this.L = level(lv); this.G = gun(gunId);
    this.rnd = rng(seed); this.fx = rng(seed ^ 0x55aa); // fx never touches the board, so every board stays in step
    this.r2 = rng(seed ^ 0x7711); // chance that hangs on this player's own shots
    this.k0 = this.rnd() * 6.28; this.hustle = 1; this.rollX = this.rollY = 0;
    this.t = 0; this.tt = 0; this.acc = 0; this.rate = 1; this.p = 0; this.push = 0; this.flow = 0; this.speed = 0;
    this.heat = 0; this.tank = 1; this.dry = false; this.pump = 0; this.burst = 0; this.shot = 0;
    this.kick = { x: 0, y: 0 }; this.aim = { x: 0, y: 1.2 }; this.firing = false;
    this.drops = []; this.ents = []; this.ev = []; this.v = {}; this.nid = 1; this.trig = 0; this.dropId = 0;
    this.g = this.L.g; this.vmul = this.L.vmul; this.wind = 0; this.wells = null; this.drag = 1; this.blobs = !!this.L.blobs; this.dark = !!this.L.dark;
    this.chill = 0; this.held = null; this.fx_ = { turbo: 0, big: 0, over: 0, shield: 0, soak: 0, freeze: 0, boo: 0 };
    this.nextBalloon = 5; this.lastHit = 0; this.done = false;
    this.stat = { hit: 0, all: 0, pops: 0, goose: 0, boo: 0, wrong: 0, fires: 0, ducks: 0, maxHeat: 0 };
    this.L.setup(this);
  }
  add(e) { e.id = this.nid++; e.age = 0; this.ents.push(e); return e; }
  target(o) { this.tg = this.add({ type: 'target', z: D, ...o }); }
  get accuracy() { return this.stat.all ? this.stat.hit / this.stat.all : 0; }
  get big() { return this.fx_.big > 0 ? 1.6 : 1; }
  /** Where the barrel really points: the player's aim plus the hose's kick. */
  get aimX() { return this.aim.x + this.kick.x + this.rollX; }
  get aimY() { return this.aim.y + this.kick.y + this.rollY; }

  /** inp: { x, y, fire }. Fixed 60 Hz steps inside, so the frame rate never changes the game. */
  step(dt, inp) {
    this.acc = Math.min(this.acc + dt, 0.25);
    while (this.acc >= H) { this.acc -= H; this.tick(H, inp); }
  }

  tick(dt, inp) {
    const f = this.fx_, G = this.G;
    this.t += dt; for (const k in f) f[k] = Math.max(0, f[k] - dt);
    this.chill = Math.max(0, this.chill - dt * 0.35); this.rate = (1 - 0.55 * this.chill) * this.hustle; this.tt += dt * this.rate;
    const k = 1 - Math.exp(-dt * 26);
    this.aim.x += (inp.x - this.aim.x) * k; this.aim.y += (inp.y - this.aim.y) * k;
    this.L.tick(this, dt, this.tt);
    this.balloons(dt);
    this.trigger(dt, !!inp.fire && !this.done, G);
    this.fly(dt);
    for (const e of this.ents) { e.age += dt; if (e.down) { e.down += dt; if (e.down > 0.7) e.gone = true; } }
    if (this.ents.some((e) => e.gone)) this.ents = this.ents.filter((e) => !e.gone);
    // progress: hits land in `push` and drain into the race smoothly, so a racer runs instead of ticking
    const slow = (f.freeze > 0 ? 0.3 : 1) * (f.boo > 0 ? 0.15 : 1) * this.drag;
    if (this.L.leak && this.t - this.lastHit > 0.5 && this.t > 3) this.p = Math.max(0, this.p - this.L.leak * dt);
    if (f.turbo > 0) this.push += 0.04 * dt;
    this.flow += (this.push / 0.3 - this.flow) * (1 - Math.exp(-dt / 0.075)); // two easings in a row, so even a stack of cans at once is a surge and not a jolt
    let go = this.flow * dt; if (Math.abs(go) > Math.abs(this.push)) go = this.push; this.push -= go; if (this.push < 0 && this.p <= 0) this.push = 0;
    const was = this.p; this.p = Math.max(0, Math.min(1, this.p + go * (go > 0 ? slow : 1)));
    this.speed += ((this.p - was) / dt - this.speed) * 0.12;
    this.stat.maxHeat = Math.max(this.stat.maxHeat, this.heat);
  }

  balloons(dt) {
    this.nextBalloon -= dt;
    if (this.nextBalloon <= 0) {
      this.nextBalloon = 6.5 + this.rnd() * 3;
      this.add({ type: 'balloon', kind: POWER_IDS[Math.floor(this.rnd() * POWER_IDS.length)], x: -1.7 + this.rnd() * 3.4, y: -0.7, z: 6.9, r: 0.26, hp: 4, vy: 0.42 + this.rnd() * 0.2 });
    }
    for (const e of this.ents) if (e.type === 'balloon' && !e.down) { e.y += e.vy * dt * this.rate; e.x += Math.sin(this.t * 1.7 + e.id) * dt * 0.25; if (e.y > 3) e.gone = true; }
  }

  trigger(dt, want, G) {
    const over = this.fx_.over > 0;
    let on = want;
    if (G.pump) {
      if (want) { this.pump = Math.min(1, this.pump + dt / G.pump); on = false; }
      else if (this.pump > 0.15) { this.burst = G.burst * this.pump; this.bpow = 0.4 + 0.6 * this.pump; this.pump = 0; this.ev.push({ k: 'blast' }); }
      else this.pump = 0;
      if (this.burst > 0) { this.burst -= dt; on = true; }
    } else {
      if (this.tank <= 0) { this.dry = true; this.ev.push({ k: 'dry' }); this.tank = 0.001; }
      if (this.dry && this.tank > 0.3) this.dry = false;
      if (this.dry) on = false;
      this.tank = on && !over ? this.tank - G.drain * dt : Math.min(1, this.tank + dt * 0.42);
    }
    if (on && !this.firing) this.trig++;
    this.firing = on;
    if (G.kick) {
      if (on) { this.kick.y = Math.min(0.75, this.kick.y + dt * 0.5); this.kick.x += (Math.sin(this.t * 2.3) * 0.34 - this.kick.x) * dt * 2; }
      else { this.kick.x *= 1 - dt * 5; this.kick.y *= 1 - dt * 5; }
    }
    if (!on) { this.shot = Math.max(0, this.shot - dt * G.rate); if (!G.arc) this.shot = Math.min(this.shot, 0); return; }
    this.shot -= dt * G.rate;
    while (this.shot <= 0) { this.shot += 1; this.emit(G, over); }
  }

  emit(G, over) {
    const v = G.speed * this.vmul * (this.blobs && G.arc ? 1.25 : 1), T = D / v, grav = this.g + (G.arc && this.g > 0 ? G.arc : 0);
    const s = G.spread + (this.fx_.soak > 0 ? 0.1 : 0) + (this.blobs ? 0.03 : 0), n = G.fan ? 3 : 1;
    const pw = G.power * (over ? 2 : 1) * (G.pump ? this.bpow : 1);
    for (let i = 0; i < n; i++) {
      const ax = this.aimX + (i - (n - 1) / 2) * (G.fan || 0) + (this.fx() - 0.5) * 2 * s, ay = this.aimY + (this.fx() - 0.5) * 2 * s;
      this.drops.push({ id: this.dropId++, s: i, tr: this.trig, x: MX, y: MY, z: 0, vx: (ax - MX) / T, vy: (ay - MY) / T + 0.5 * grav * T * this.L.comp, vz: v, g: grav, r: G.r, pw, age: 0, w: this.fx() * 6.28 });
    }
    this.ev.push({ k: 'shot' });
  }

  fly(dt) {
    const L = this.drops; let n = 0;
    for (let i = 0; i < L.length; i++) {
      const d = L[i]; let ax = this.wind, ay = -d.g;
      if (this.wells) for (const w of this.wells) { const x = w.x - d.x, y = w.y - d.y, z = w.z - d.z, q = x * x + y * y + z * z + 0.35, m = w.m / (q * Math.sqrt(q)); ax += x * m; ay += y * m; if (q < 0.42) d.eaten = true; }
      d.vx += ax * dt; d.vy += ay * dt; d.age += dt;
      const z0 = d.z, x0 = d.x, y0 = d.y; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      if (this.land(d, x0, y0, z0)) continue;
      L[n++] = d;
    }
    L.length = n;
  }

  /** True once the droplet is spent. */
  land(d, x0, y0, z0) {
    if (d.eaten) { this.miss(d); this.ev.push({ k: 'eaten', x: d.x, y: d.y, z: d.z }); return true; }
    let best = null, bq = 9;
    for (const e of this.ents) {
      if (e.down || e.off || !(e.z > z0 && e.z <= d.z)) continue;
      const q = (e.z - z0) / (d.z - z0), x = x0 + (d.x - x0) * q, y = y0 + (d.y - y0) * q;
      const R = this.reach(e) + d.r * 0.5, dd = Math.hypot(x - e.x, y - e.y);
      if (dd < R && q < bq) { bq = q; best = { e, x, y, dd }; }
    }
    const wall = d.z >= D;
    if (!best && !wall) return false;
    const x = best ? best.x : d.x, y = best ? best.y : d.y, z = best ? best.e.z : D;
    if (this.G.splash) {
      const R = this.G.splash; let any = false;
      this.ev.push({ k: 'burst', x, y, z });
      for (const e of [...this.ents]) {
        if (e.down || e.off || e.block || Math.abs(e.z - z) > 1.6) continue;
        const dd = Math.hypot(x - e.x, y - e.y), r = this.reach(e);
        if (dd > R + r) continue;
        const fall = Math.min(1, 1.25 - dd / (R + r)); any = this.wet(e, d.pw * Math.max(0.2, fall), dd * 0.55, x, y) || any;
      }
      if (!any) this.miss(d);
    } else if (best) { if (!this.wet(best.e, d.pw, best.dd, x, y)) this.miss(d); }
    else { this.miss(d); this.ev.push({ k: 'splat', x, y, z }); }
    return true;
  }
  reach(e) { return e.r * (e.block ? 1 : this.L.size || 1) * (e.block || e.type === 'balloon' || e.type === 'ghost' || e.kind === 'goose' ? 1 : this.big); }
  miss(d) { this.stat.all += d.pw; this.heat = Math.max(0, this.heat - d.pw * 0.012); }

  /** Water of strength pw reaches e, dd from its centre. False if it did you no good. */
  wet(e, pw, dd, x, y) {
    const R = this.reach(e), q = dd / R, a = q < 0.4 ? 1 : q < 0.72 ? 0.68 : 0.38, ev = (k, o) => this.ev.push({ k, x, y, z: e.z, ...o });
    const good = (acc) => { this.stat.hit += pw; this.stat.all += pw; this.lastHit = this.t; this.heat = Math.min(1, this.heat + pw * 0.0085 * acc * acc); if (this.G.chill) this.chill = Math.min(1, this.chill + this.G.chill); };
    const run = (acc) => { this.push += (pw * acc * (1 + 0.5 * this.heat)) / (36 * this.L.len); };
    if (e.type === this.L.piece) {
      const need = this.L.need, step = (n) => { this.push += (n * (n > 0 ? 1 + 0.25 * this.heat : 1)) / need; };
      return this.L.wet(this, e, pw, a, { good, run, step, ev });
    }
    switch (e.type) {
      case 'target': good(a); run(a); e.hit = this.t; ev('hit', { a }); return true;
      case 'mirror':
        if (this.v.ph !== 'shoot') { ev('splat'); return false; }
        if (e.real) { good(a); run(a); e.found = true; e.hit = this.t; ev('hit', { a }); return true; }
        if (!e.laugh) { e.laugh = 1; this.fx_.boo = Math.max(this.fx_.boo, 1.1); this.stat.wrong++; ev('laugh'); } else ev('splat');
        return false;
      case 'duck':
        e.hp -= pw; good(a); ev('tick', { a });
        if (e.hp <= 0) { e.down = 0.001; const n = e.kind === 'gold' ? 3 : e.kind === 'goose' ? -1.5 : 1; this.push += (n * (n > 0 ? 1 + 0.25 * this.heat : 1)) / this.L.need;
          if (n < 0) { this.stat.goose++; this.heat = 0; this.fx_.boo = 0.8; ev('goose'); } else { this.stat.ducks++; ev('duck', { gold: n > 1 }); } }
        return true;
      case 'ghost':
        e.hp -= pw; ev('tick', { a: 0.4 });
        if (e.hp <= 0) { this.stat.boo++; this.heat = 0; this.fx_.boo = 1.7; ev('boo'); }
        return false;
      case 'fire': e.hp -= pw; good(0.8); ev('steam'); if (e.hp <= 0) { e.down = 0.001; this.stat.fires++; this.push += 0.012; ev('out'); } return true;
      case 'balloon': e.hp -= pw; good(0.8); if (e.hp <= 0) { e.down = 0.001; this.stat.pops++; this.held = e.kind; ev('pop', { kind: e.kind }); } else ev('tick', { a }); return true;
      default: ev('splat'); return false;
    }
  }

  /** Spend the held prize. Returns its id when it is an attack the match must deliver. */
  use() {
    const k = this.held; if (!k) return null; this.held = null;
    this.ev.push({ k: 'use', kind: k });
    if (k === 'turbo') this.fx_.turbo = 2.2; else if (k === 'big') this.fx_.big = 7; else if (k === 'over') { this.fx_.over = 5; this.tank = 1; this.dry = false; } else if (k === 'shield') this.fx_.shield = 14; else return k;
    return null;
  }
  /** An attack lands on this player. False when the umbrella took it. */
  suffer(kind) {
    if (this.fx_.shield > 0) { this.fx_.shield = 0; this.ev.push({ k: 'blocked' }); return false; }
    this.fx_[kind] = kind === 'soak' ? 4 : 3; this.ev.push({ k: 'attacked', kind }); return true;
  }
}
