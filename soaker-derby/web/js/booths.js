// Fourteen more booths for the ladder in levels.js, written the same way. The pieces a booth invents (cans, gophers, a
// sleeping bear) are settled here too: wet(s, e, pw, a, x) says what water does to them. x.good counts a hit, x.run moves the
// racer like a bullseye does, x.step moves it n steps out of `need`, x.ev tells the sound and the drawing.
// want(s) picks out what to spray, as in levels.js. s.rnd is only for things that happen by the clock, so every board stays in step; s.r2 is for things your own shots cause.
// s.v.call is the word on the plate above the wall: { t: text, c: colour, i: sign }.

const S = Math.sin, C = Math.cos, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (k) => k * k * (3 - 2 * k);
const live = (s, t) => s.ents.filter((e) => e.type === t);
const near = (s, a) => a.reduce((b, e) => (!b || Math.hypot(e.x - s.aim.x, e.y - s.aim.y) < Math.hypot(b.x - s.aim.x, b.y - s.aim.y) ? e : b), null);
const WIND = { g: 9, comp: 1, vmul: 1 };

const PILE = [[-0.56, 0], [0, 0], [0.56, 0], [-0.28, 0.54], [0.28, 0.54], [0, 1.08]], OVER = [[3], [3, 4], [4], [5], [5], []], WEIGHT = [15, 15, 15, 9, 9, 5];
function stack(s) { const x = (s.r2() - 0.5) * 1.5; s.v.cx = x; s.v.cans = PILE.map(([px, py], i) => s.add({ type: 'can', i, px, x: x + px, y: 0.4 + py, z: 7.8, r: 0.28, hp: WEIGHT[i], up: 0 })); s.v.wait = 0; }
function topple(s, e, x, n = { k: 0 }) { if (e.down) return n.k; e.down = 0.001; e.fall = (s.r2() - 0.5) * 3; n.k++; for (const i of OVER[e.i]) topple(s, s.v.cans[i], x, n); return n.k; }

/** The cake: how wide, where its centre is, and where each flame burns. */
export const CAKE = { w: 2.7, y: 0.37, at: [[-0.95, 0.93], [-0.5, 0.75], [0.5, 0.75], [0.95, 0.93], [-0.45, 1.7], [0, 1.7], [0.45, 1.7]] }; // where the wicks are on the picture of the cake
export const HUES = [{ t: 'Red', c: '#ff4a3a', i: 'dot' }, { t: 'Blue', c: '#3f9bff', i: 'star' }, { t: 'Yellow', c: '#ffc928', i: 'diamond' }, { t: 'Green', c: '#43d07a', i: 'square' }];
const PADS = [[-0.78, 1.3], [0.78, 1.3], [-0.78, 0.4], [0.78, 0.4]];

export const MORE = {
  cans: {
    name: 'Milk Can Alley', kind: 'Can Topple', place: 'The dairy barn', racer: 'cow',
    goal: 'Topple the milk cans to moo-ve ahead',
    tip: 'Every can that falls is a step. Low cans are heavy, but they bring down everything stacked on top of them.',
    extra: { text: 'Win with 65% accuracy', ok: (r) => r.rank === 1 && r.acc >= 0.65 }, ...WIND, len: 20, pace: 36, need: 38,
    setup(s) { stack(s); },
    tick(s, dt, tt) {
      const v = s.v, sway = 0.5 * clamp(s.t / 12, 0, 1) * S(tt * 0.8);
      for (const e of v.cans) if (!e.down) { e.x = v.cx + sway + e.px; e.up = Math.min(1, e.up + dt * 4); e.off = e.up < 0.7; }
      if (v.cans.every((e) => e.down) && (v.wait += dt * s.rate) > 0.55) stack(s);
    },
    wet(s, e, pw, a, x) { e.hp -= pw; x.good(a); x.ev('tick', { a }); if (e.hp <= 0) { const n = topple(s, e, x); x.step(n); x.ev('can', { n }); } return true; },
    piece: 'can',
    want: (s) => s.v.cans.filter((e) => !e.down && !e.off).sort((a, b) => a.hp + a.i * 2 - b.hp - b.i * 2)[0],
  },
  cake: {
    name: 'Birthday Blowout', kind: 'Candle Blowout', keep: ['night'], place: 'Cake tent, forty candles over the limit', racer: 'candy',
    goal: 'Put out the candles before they relight',
    tip: 'They are trick candles, so they catch fire again. Put out all seven at once for a big jump forward.',
    extra: { text: 'Win and clear the whole cake 3 times', ok: (r) => r.rank === 1 && r.cakes >= 3 }, ...WIND, len: 20, pace: 33, need: 40,
    setup(s) { s.stat.cakes = 0; s.v.c = CAKE.at.map(([x, y], i) => s.add({ type: 'candle', i, x, y, z: 7.8, r: 0.24, hp: 5, lit: 1 })); s.v.all = 0; },
    tick(s, dt) {
      const v = s.v, st = dt * s.rate;
      if (v.all > 0) { v.all -= st; if (v.all <= 0) for (const e of v.c) Object.assign(e, { lit: 1, hp: 5, off: false }); return; }
      for (const e of v.c) if (!e.lit && (e.left -= st) <= 0) Object.assign(e, { lit: 1, hp: 5, off: false });
    },
    wet(s, e, pw, a, x) {
      e.hp -= pw; x.good(a); x.ev('steam'); if (e.hp > 0) return true;
      Object.assign(e, { lit: 0, off: true, left: Math.max(4.4, 7 - s.stat.cakes * 0.4) }); x.step(1); x.ev('out');
      if (s.v.c.every((q) => !q.lit)) { s.v.all = 0.9; s.stat.cakes++; x.step(4); x.ev('cheer', { say: 'Whole cake! Big jump!' }); }
      return true;
    },
    piece: 'candle',
    want: (s) => near(s, s.v.c.filter((e) => e.lit)),
  },
  gopher: {
    name: 'Gopher Gulch', kind: 'Gopher Soak', keep: ['floaty'], place: 'Three miles past the last saloon', racer: 'hare',
    goal: 'Soak every gopher that pops up',
    tip: 'They duck fast, so be quick. Black and white with a stripe is a skunk. Leave it be.',
    extra: { text: 'Win without spraying a skunk', ok: (r) => r.rank === 1 && r.goose === 0 }, ...WIND, len: 20, pace: 37, need: 20,
    setup(s) { s.v.next = 0.6; s.v.h = [[-1.5, 0.5], [-0.75, 1.3], [0, 0.5], [0.75, 1.3], [1.5, 0.5]].map(([x, y]) => s.add({ type: 'gopher', kind: 'gopher', x, y, z: 7.8, r: 0.31, up: 0, off: true, hp: 0, till: 0 })); },
    tick(s, dt) {
      const v = s.v, st = dt * s.rate; v.now = (v.now || 0) + st; v.next -= st;
      if (v.next <= 0) { // by the clock only: a soaked gopher's hole stays shut until it would have ducked anyway
        const f = v.h.filter((e) => v.now > e.till + 0.35), q = s.rnd(), hold = Math.max(1.15, 1.8 - s.t * 0.012) + 0.3 * s.rnd();
        if (f.length) { const e = f[Math.floor(q * f.length)]; e.kind = s.rnd() < 0.22 ? 'skunk' : 'gopher'; e.till = v.now + hold; e.hp = 5; e.id = s.nid++; }
        v.next = 0.62 + s.rnd() * 0.3;
      }
      for (const e of v.h) { e.up = clamp(e.up + (e.hp > 0 && v.now < e.till ? st * 8 : -st * 8), 0, 1); e.off = e.up < 0.55; }
    },
    wet(s, e, pw, a, x) {
      if (e.hp <= 0) { x.ev('splat'); return false; } const bad = e.kind === 'skunk'; e.hp -= pw * (bad ? 0.6 : 1); x.good(a); x.ev('tick', { a });
      if (e.hp <= 0) { x.step(bad ? -1.5 : 1); if (bad) { s.stat.goose++; s.heat = 0; s.fx_.boo = 1; x.ev('goose', { say: 'That was a skunk!' }); } else x.ev('duck'); } return true;
    },
    piece: 'gopher',
    want: (s) => near(s, s.v.h.filter((e) => e.hp > 0 && !e.off && e.kind === 'gopher')),
  },
  bear: {
    name: 'Sleeping Bear', kind: 'Bear Watch', keep: ['fast', 'floaty'], place: 'Campsite nine, lights low', racer: 'moose',
    goal: 'Race while the bear is asleep',
    tip: 'When the bear stirs, let go of the trigger. If it opens its eyes and you are still spraying, your moose freezes in fear.',
    extra: { text: 'Win without waking the bear', ok: (r) => r.rank === 1 && r.woke === 0 }, ...WIND, len: 14, pace: 42,
    setup(s) { s.stat.woke = 0; s.v.ph = 'sleep'; s.v.left = 4; s.target({ x: 0.5, y: 1.2, r: 0.48 }); s.v.b = s.add({ type: 'bear', x: -1.35, y: 1.2, z: 7.9, r: 0.62, off: true, mood: 0 }); },
    tick(s, dt, tt) {
      const v = s.v; v.left -= dt * s.rate; v.b.mood = v.ph === 'wake' ? 2 : v.ph === 'stir' ? 1 : 0;
      if (v.left <= 0) { if (v.ph === 'sleep') { v.ph = 'stir'; v.left = Math.max(0.65, 0.95 - s.t * 0.006); s.ev.push({ k: 'stir' }); } else if (v.ph === 'stir') { v.ph = 'wake'; v.left = 1.35 + s.rnd() * 0.5; v.caught = false; s.ev.push({ k: 'growl' }); } else { v.ph = 'sleep'; v.left = 2.8 + s.rnd() * 2.8; } }
      if (v.ph === 'wake' && s.firing && !v.caught) { v.caught = true; s.stat.woke++; s.heat = 0; s.fx_.boo = 1.9; s.ev.push({ k: 'roar', x: v.b.x, y: v.b.y, z: v.b.z, say: 'The bear saw you!' }); }
      s.tg.x = 0.62 + 0.85 * S(tt * 0.75); s.tg.y = 1.15 + 0.38 * S(tt * 1.1 + 1);
      v.call = v.ph === 'sleep' ? { t: 'Zzz… spray!', c: '#43d07a' } : v.ph === 'stir' ? { t: 'Let go!', c: '#ffc928' } : { t: 'Shhh! Hold still', c: '#ff4a3a' };
    },
    want: (s) => (s.v.ph === 'sleep' ? s.tg : null),
  },
  mill: {
    name: 'Windmill Links', kind: 'Windmill', keep: ['floaty'], place: 'Mini golf, the unfair hole', racer: 'ram',
    goal: 'Shoot between the turning sails',
    tip: 'The sails knock your water away. Fire through the gaps, and shift to the open side when the wheel turns back.',
    extra: { text: 'Win with 65% accuracy', ok: (r) => r.rank === 1 && r.acc >= 0.65 }, ...WIND, len: 13, pace: 42,
    setup(s) { s.target({ x: 0, y: 1.1, r: 0.5 }); s.v.a = 0.4; s.v.w = 0; s.add({ type: 'mill', x: 0, y: 1.1, z: 7.4, r: 1.05, off: true }); s.v.bl = Array.from({ length: 12 }, (_, i) => s.add({ type: 'blade', hide: true, block: true, x: 0, y: 0, z: 7.4, r: 0.15, q: Math.floor(i / 3), d: 0.38 + (i % 3) * 0.28 })); s.add({ type: 'blade', hide: true, block: true, x: 0, y: 1.1, z: 7.4, r: 0.14, d: 0, q: 0 }); },
    tick(s, dt, tt) {
      const v = s.v, w = (0.75 + 0.35 * clamp(s.t / 25, 0, 1)) * clamp(1.6 * C(tt * 0.33), -1, 1); v.w = w; v.a += w * dt * s.rate;
      for (const e of v.bl) { const a = v.a + (e.q * Math.PI) / 2; e.x = C(a) * e.d; e.y = 1.1 + S(a) * e.d; }
      s.tg.x = 0.85 * S(tt * 0.55) * clamp(tt / 3, 0, 1); s.tg.y = 1.12 + 0.3 * S(tt * 0.9);
    },
  },
  ice: {
    name: 'Frostbite Falls', kind: 'Ice Breaker', place: 'The frozen end of the midway', racer: 'bear',
    goal: 'Crack the ice, then chase the bullseye',
    tip: 'Water only melts the block at first. Once it cracks, the bullseye skates away, and soon it freezes solid again.',
    extra: { text: 'Win and crack 4 ice blocks', ok: (r) => r.rank === 1 && r.ice >= 4 }, ...WIND, len: 12, pace: 38,
    setup(s) { s.stat.ice = 0; s.target({ x: 0, y: 1.2, r: 0.5, ice: 14 }); s.v.a = 0; s.v.open = 0; },
    tick(s, dt) {
      const v = s.v, e = s.tg, st = dt * s.rate; v.a += st * (e.ice > 0 ? 0.22 : 1.15); e.x = 1.4 * S(v.a); e.y = 1.15 + 0.42 * S(v.a * 1.7 + 0.4);
      if (e.ice <= 0 && (v.open -= st) <= 0) { e.ice = Math.min(24, 14 + s.stat.ice * 2); s.ev.push({ k: 'freeze' }); }
    },
    wet(s, e, pw, a, x) {
      x.good(a); if (e.ice <= 0) { x.run(a); e.hit = s.t; x.ev('hit', { a }); return true; }
      e.ice -= pw * (0.4 + 0.6 * a); x.run(a * 0.12); x.ev('tick', { a }); if (e.ice <= 0) { s.v.open = 4.6; s.stat.ice++; x.ev('crack'); } return true;
    },
    piece: 'target',
  },
  jungle: {
    name: 'Monkey Business', kind: 'Monkey Chase', place: 'Temple of the lost bullseye', racer: 'tiger',
    goal: 'Hit the bullseye the monkey stole',
    tip: 'It swings on one vine, then leaps to another. Follow the arc and be waiting where it lands.',
    extra: { text: 'Win with 65% accuracy', ok: (r) => r.rank === 1 && r.acc >= 0.65 }, ...WIND, len: 15, pace: 42,
    setup(s) { s.v.at = 1; s.v.left = 3; s.v.jump = 0; s.v.ax = -0.5; s.target({ x: 0, y: 1.1, r: 0.46, monkey: true }); },
    tick(s, dt, tt) {
      const v = s.v, X = [-1.45, -0.5, 0.5, 1.45], st = dt * s.rate; v.left -= st;
      if (v.left <= 0) { if (v.jump) { v.jump = 0; v.at = v.to; v.left = Math.max(1.5, 3 - s.t * 0.025) + s.rnd() * 0.8; } else { const f = [0, 1, 2, 3].filter((i) => i !== v.at); v.to = f[Math.floor(s.rnd() * 3)]; v.jump = 1; v.left = 0.62; } }
      const k = v.jump ? ease(clamp(1 - v.left / 0.62, 0, 1)) : 0; v.ax = X[v.at] + (v.jump ? (X[v.to] - X[v.at]) * k : 0); const th = 0.42 * S(tt * 2.4) * (v.jump ? 1 - k * (1 - k) * 3 : 1);
      s.tg.x = v.ax + S(th) * 0.95; s.tg.y = 1.95 - C(th) * 0.95 + (v.jump ? S(k * Math.PI) * 0.4 : 0); s.tg.th = th; v.vine = v.jump ? 0 : 1;
    },
  },
  pirate: {
    name: 'Broadside Bay', kind: 'Cannon Dodge', keep: ['wobbly'], place: 'Aboard the Soggy Dog', racer: 'shark',
    goal: 'Outrace the crew while the ship rolls',
    tip: 'The swell drags your aim around, so keep correcting. Spray cannonballs before they reach you, or you get soaked.',
    extra: { text: 'Win and never get hit', ok: (r) => r.rank === 1 && r.ouch === 0 }, ...WIND, len: 14, pace: 42,
    setup(s) { s.stat.ouch = 0; s.target({ x: 0, y: 1.2, r: 0.5 }); s.v.next = 5; },
    tick(s, dt, tt) {
      const k = clamp(tt / 6, 0, 1); s.rollY = k * (0.34 * S(tt * 0.95) + 0.14 * S(tt * 1.7 + 1)); s.rollX = k * 0.3 * S(tt * 0.6 + s.k0); s.tg.x = 0.95 * S(tt * 0.5); s.tg.y = 1.15 + 0.25 * S(tt * 0.95 + 0.6);
      s.v.next -= dt * s.rate; if (s.v.next <= 0) { const x = -1.4 + s.rnd() * 2.8; s.add({ type: 'ball', x, y: 0.55 + s.rnd() * 0.9, z: 7, r: 0.12, hp: 5, k: 0 }); s.v.next = 4 + s.rnd() * 2.5; s.ev.push({ k: 'boom' }); }
      for (const e of live(s, 'ball')) if (!e.down) { e.k += (dt * s.rate) / 2.7; e.r = 0.13 + 0.34 * e.k * e.k; e.y += (0.5 - e.k) * dt * 0.6; if (e.k >= 1) { e.gone = true; if (s.fx_.shield > 0) { s.fx_.shield = 0; s.ev.push({ k: 'blocked' }); } else { s.stat.ouch++; s.heat *= 0.4; s.fx_.soak = 2.6; s.ev.push({ k: 'attacked', say: 'Cannonball! Spray them sooner.' }); } } }
    },
    wet(s, e, pw, a, x) { e.hp -= pw; x.good(a); x.ev('steam'); if (e.hp <= 0) { e.down = 0.001; x.run(6); x.ev('out'); } return true; },
    piece: 'ball',
    want: (s) => live(s, 'ball').find((e) => !e.down && e.k > 0.25) || s.tg,
  },
  train: {
    name: 'Midnight Express', kind: 'Wagon Fill', keep: ['fast'], place: 'Platform thirteen', racer: 'iron',
    goal: 'Fill every wagon as the train goes by',
    tip: 'Follow a wagon until its bullseye is full, then jump to the next. Later, trains run on both tracks.',
    extra: { text: 'Win and fill 12 wagons', ok: (r) => r.rank === 1 && r.wagons >= 12 }, ...WIND, len: 14, pace: 40,
    setup(s) { s.stat.wagons = 0; s.v.tr = [{ next: 0, y: 1.42, n: 0 }, { next: 16, y: 0.5, n: 1 }]; },
    tick(s, dt) {
      const st = dt * s.rate; for (const q of s.v.tr) { q.next -= st; if (q.next <= 0) { const d = q.n++ % 2 ? -1 : 1, n = 4 + Math.floor(s.rnd() * 2), v = 0.95 + 0.3 * s.rnd(); for (let i = 0; i < n; i++) s.add({ type: 'wagon', x: -d * (2.6 + i * 1.22), y: q.y, z: 7.8, r: 0.41, hp: 16, vx: d * v }); q.next = (5 + n * 1.22) / v - 1.6 + s.rnd(); } }
      for (const e of live(s, 'wagon')) { e.x += e.vx * st; if (e.x * e.vx > 0 && Math.abs(e.x) > 3) e.gone = true; }
    },
    wet(s, e, pw, a, x) { x.good(a); x.run(a); e.hit = s.t; x.ev('hit', { a }); e.hp -= pw; if (e.hp <= 0) { e.off = true; e.full = true; s.stat.wagons++; x.run(4); x.ev('can', { n: 1 }); } return true; },
    piece: 'wagon',
    want: (s) => near(s, live(s, 'wagon').filter((e) => !e.full && Math.abs(e.x + e.vx * 0.5) < 1.9)),
  },
  fiesta: {
    name: 'Balloon Fiesta', kind: 'Colour Call', keep: ['fast'], place: 'A field at five in the morning', racer: 'zebra',
    goal: 'Hit only the colour on the plate',
    tip: 'The plate above the wall and the ring of your aim show which balloons count. The colour changes, so keep an eye on it.',
    extra: { text: 'Win without hitting a wrong colour', ok: (r) => r.rank === 1 && r.wrong === 0 }, ...WIND, len: 20, pace: 36, need: 23,
    setup(s) { s.v.want = 0; s.v.left = 8; s.v.next = 0; s.v.col = 0; for (let i = 0; i < 5; i++) this.rise(s, -0.2 + i * 0.4); },
    rise(s, y = -0.55) { let c = s.rnd() < 0.5 ? s.v.want : Math.floor(s.rnd() * 3); s.v.run = c === s.v.last ? (s.v.run || 0) + 1 : 0; if (s.v.run > 1) { c = (c + 1) % 3; s.v.run = 0; } s.v.last = c; const x = [-1.55, 0.35, -0.75, 1.5, -0.2, 0.95][s.v.col++ % 6] + (s.rnd() - 0.5) * 0.3; s.add({ type: 'air', c, x, y, z: 7.4 + (s.v.col % 3) * 0.2, r: 0.3, hp: 5, vy: 0.36 + s.rnd() * 0.22 }); },
    tick(s, dt) {
      const v = s.v, st = dt * s.rate; v.left -= st; v.next -= st; if (v.left <= 0) { v.want = (v.want + 1 + Math.floor(s.rnd() * 2)) % 3; v.left = 6 + s.rnd() * 3; s.ev.push({ k: 'turn' }); } if (v.next <= 0) { this.rise(s); v.next = 0.5 + s.rnd() * 0.2; }
      for (const e of live(s, 'air')) if (!e.down) { e.y += e.vy * st; e.x += S(s.tt * 0.8 + e.id) * st * 0.18; if (e.y > 2.4) e.gone = true; else e.off = e.y > 1.75; }
      v.call = HUES[v.want];
    },
    wet(s, e, pw, a, x) { const ok = e.c === s.v.want; e.hp -= pw * (ok ? 1 : 0.55); x.good(a); x.ev('tick', { a }); if (e.hp <= 0) { e.down = 0.001; x.step(ok ? 1 : -1); if (ok) x.ev('puff'); else { s.stat.wrong++; s.heat = 0; s.fx_.boo = 0.8; x.ev('buzz', { say: `Only ${HUES[s.v.want].t.toLowerCase()}!` }); } } return true; },
    piece: 'air',
    want: (s) => near(s, live(s, 'air').filter((e) => !e.down && !e.off && e.c === s.v.want && e.y > -0.1 && !live(s, 'air').some((q) => q !== e && q.c !== e.c && !q.down && q.z < e.z && Math.hypot(q.x - e.x, q.y - e.y) < 0.3))),
  },
  pharaoh: {
    name: 'Scales of the Pharaoh', kind: 'Balance Act', place: 'Tomb of the thirsty king', racer: 'camel',
    goal: 'Keep the golden scales level',
    tip: 'Water makes a bowl sink, and a sunken bowl barely moves your camel. Keep swapping to the higher one.',
    extra: { text: 'Win with 75% accuracy', ok: (r) => r.rank === 1 && r.acc >= 0.75 }, ...WIND, len: 14, pace: 42,
    setup(s) { s.v.b = 0; s.v.p = [-1, 1].map((d) => s.add({ type: 'pan', d, x: d, y: 1, z: 7.9, r: 0.44 })); },
    tick(s, dt, tt) { const v = s.v; v.b -= v.b * dt * 0.12; const cx = 0.3 * S(tt * 0.6) * clamp(tt / 5, 0, 1); v.cx = cx; for (const e of v.p) { e.x = cx + e.d * 1.02; e.y = 0.98 - e.d * v.b * 0.5; } },
    wet(s, e, pw, a, x) { const k = clamp(1 - e.d * s.v.b * 1.5, 0.1, 1); x.good(a); x.run(a * k); s.v.b = clamp(s.v.b + e.d * pw * 0.013, -1, 1); e.hit = s.t; x.ev('hit', { a: a * k }); return true; },
    piece: 'pan',
    want: (s) => { const k = s.v.b; if (Math.abs(k) > 0.16) s.v.go = k > 0 ? 0 : 1; return s.v.p[s.v.go ?? 0]; },
  },
  clock: {
    name: 'Clockwork Tower', kind: 'Clock Shot', keep: ['floaty', 'fast'], place: 'Behind the big dial', racer: 'brass',
    goal: 'Hit the bullseye on the ticking hand',
    tip: 'The hand jumps on every tick. Aim where it will be, not where it is, and listen for the chime that turns it back.',
    extra: { text: 'Win with 60% accuracy', ok: (r) => r.rank === 1 && r.acc >= 0.6 }, ...WIND, len: 13, pace: 44,
    setup(s) { s.v.a = 0; s.v.to = 0; s.v.left = 1; s.v.d = 1; s.v.n = 9; s.add({ type: 'clock', x: 0, y: 1.02, z: 7.95, r: 1.12, off: true }); s.target({ x: 0, y: 1.8, r: 0.4 }); },
    tick(s, dt) {
      const v = s.v; v.left -= dt * s.rate; if (v.left <= 0) { v.to += (v.d * Math.PI) / 6; v.left += Math.max(0.5, 0.8 - s.t * 0.006); s.ev.push({ k: 'tock' }); if (--v.n <= 0) { v.d = -v.d; v.n = 5 + Math.floor(s.rnd() * 8); s.ev.push({ k: 'turn' }); } }
      v.a += (v.to - v.a) * (1 - Math.exp(-dt * 16)); s.tg.x = S(v.a) * 0.74; s.tg.y = 1.02 + C(v.a) * 0.74;
    },
  },
  neon: {
    name: 'Neon Arcade', kind: 'Light Show', keep: ['night', 'fast', 'floaty'], place: 'One more coin', racer: 'cyber',
    goal: 'Watch the lights, then repeat them',
    tip: 'The buttons flash in order. Soak them in the same order. Each round adds one more flash.',
    extra: { text: 'Win without a wrong button', ok: (r) => r.rank === 1 && r.wrong === 0 }, ...WIND, len: 20, pace: 42, need: 26,
    setup(s) { s.v.pad = PADS.map(([x, y], i) => s.add({ type: 'pad', i, x, y, z: 7.95, r: 0.42, hp: 6, glow: 0, rest: 0 })); s.v.len = 2; this.deal(s); },
    deal(s) { const v = s.v; v.seq = []; for (let i = 0; i < v.len; i++) { let k; do k = Math.floor(s.r2() * 4); while (i > 0 && k === v.seq[i - 1]); v.seq.push(k); } this.show(s); },
    show(s) { const v = s.v; v.ph = 'show'; v.k = -1; v.left = 0.5; for (const p of v.pad) p.hp = 6; },
    tick(s, dt) {
      const v = s.v, st = dt * s.hustle; for (const p of v.pad) p.glow = Math.max(0, p.glow - st * 2.6);
      if (v.ph === 'show') { v.left -= st; if (v.left <= 0) { if (++v.k < v.seq.length) { const p = v.pad[v.seq[v.k]]; p.glow = 1.15; s.ev.push({ k: 'pad', i: p.i }); v.left = 0.46; } else { v.ph = 'shoot'; v.k = 0; } } v.call = { t: 'Watch…', c: '#ffc928' }; } else { v.call = { t: `Your turn: ${v.k + 1} of ${v.seq.length}`, c: '#43d07a' }; for (const p of v.pad) p.hp = Math.min(6, p.hp + st * 4); }
    },
    wet(s, e, pw, a, x) {
      // a button just pressed rests while the water in the air lands
      const v = s.v; if (v.ph !== 'shoot' || s.t < e.rest) { x.ev('splat'); return false; } e.hp -= pw * (e.i === v.seq[v.k] ? 1 : 0.4); e.glow = Math.max(e.glow, 0.45); x.good(a); if (e.hp > 0) { x.ev('tick', { a }); return true; } e.hp = 6; e.glow = 1.2; e.rest = s.t + 0.8;
      if (e.i === v.seq[v.k]) { x.step(1); x.ev('pad', { i: e.i }); for (const p of v.pad) p.hp = 6; if (++v.k >= v.seq.length) { x.step(v.len * 0.5); x.ev('cheer'); v.len = Math.min(6, v.len + 1); this.deal(s); } }
      else { s.stat.wrong++; s.heat = 0; s.fx_.boo = 0.8; x.ev('buzz', { say: 'Wrong button! Watch again.' }); this.show(s); } return true;
    },
    piece: 'pad',
    want: (s) => (s.v.ph === 'shoot' ? s.v.pad[s.v.seq[s.v.k]] : null),
  },
  ufo: {
    name: 'Cosmic Cornfield', kind: 'Cow Rescue', keep: ['floaty', 'fast'], place: 'Farmer Dell does not want to talk about it', racer: 'pig',
    goal: 'Hold the cow down while you race',
    tip: 'The saucer is pulling up the cow with your bullseye on it. Every hit pushes it back down. If it reaches the top, it is gone for a while.',
    extra: { text: 'Win without losing the cow', ok: (r) => r.rank === 1 && r.lost === 0 }, ...WIND, len: 15, pace: 40,
    setup(s) { s.stat.lost = 0; s.v.ux = 0; s.v.h = 0.45; s.v.away = 0; s.target({ x: 0, y: 0.5, r: 0.44, cow: true }); s.v.u = s.add({ type: 'ufo', x: 0, y: 1.92, z: 7.9, r: 0.55, off: true }); },
    tick(s, dt, tt) {
      const v = s.v, e = s.tg, st = dt * s.rate; v.ux = 1.25 * S(tt * 0.62) * clamp(tt / 4, 0, 1); v.u.x = v.ux; v.u.y = 1.9 + 0.05 * S(tt * 2.1);
      if (v.away > 0) { v.away -= st; e.off = true; e.up = Math.max(0, (e.up ?? 1) - dt * 5); if (v.away <= 0) { v.h = 0.45; e.off = false; } }
      else { e.up = Math.min(1, (e.up ?? 1) + dt * 4); v.h += st * (0.32 + 0.2 * clamp(s.t / 30, 0, 1)) * (0.6 + 0.7 * Math.max(0, S(tt * 0.9))); if (v.h > 1.62) { v.away = 2.2; s.stat.lost++; s.heat = 0; s.ev.push({ k: 'lost', x: e.x, y: e.y, z: e.z, say: 'The saucer took the cow!' }); } }
      e.x = v.ux + 0.1 * S(tt * 2.6); e.y = v.h; v.pull = v.away <= 0;
    },
    wet(s, e, pw, a, x) { x.good(a); x.run(a); e.hit = s.t; s.v.h = Math.max(0.42, s.v.h - pw * 0.021 * (0.5 + 0.5 * a)); x.ev('hit', { a }); return true; },
    piece: 'target',
  },
};
for (const [id, l] of Object.entries(MORE)) l.id = id;
