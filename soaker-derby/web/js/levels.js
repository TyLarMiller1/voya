// Ten painted booths and one photographic one. Each is the same carnival game with one rule of the world changed.
// setup(s) lays out the board, tick(s, dt, tt) moves it. tt is board time: it runs slow while chilled.
// g: gravity (down is positive), comp: how much of it the gun corrects for you, vmul: water speed.
// len: seconds of perfect brass-pistol shooting to win. pace: seconds a bot at full skill takes.

const S = Math.sin, C = Math.cos, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const LEVELS = [
  {
    id: 'fair', name: 'Opening Night', place: 'County fair midway', racer: 'horse',
    goal: 'First horse home wins',
    tip: 'Hold to spray. Keep the water on the bullseye: the closer to the centre, the faster your horse.',
    extra: { text: 'Win with 80% accuracy', ok: (r) => r.rank === 1 && r.acc >= 0.8 },
    g: 9, comp: 1, vmul: 1, len: 20, pace: 42,
    setup(s) { s.target({ x: 0, y: 1.2, r: 0.5 }); },
    tick(s, dt, tt) {
      const a = clamp((tt - 4) / 14, 0, 1);
      s.tg.x = a * 1.25 * S(tt * 0.95); s.tg.y = 1.2 + a * 0.35 * S(tt * 0.6);
    },
  },
  {
    id: 'pond', name: 'Duck Pond', place: 'Behind the ferris wheel', racer: 'duck',
    goal: 'Knock down ducks to waddle home',
    tip: 'Every duck you topple is one hop forward. Gold ducks are worth three. Leave the geese alone.',
    extra: { text: 'Win without upsetting a goose', ok: (r) => r.rank === 1 && r.goose === 0 },
    g: 9, comp: 1, vmul: 1, len: 20, pace: 31, need: 17,
    setup(s) { s.v.rows = [0, 0.5, 1]; },
    tick(s, dt, tt) {
      const step = dt * s.rate;
      for (let i = 0; i < 3; i++) {
        s.v.rows[i] -= step;
        if (s.v.rows[i] <= 0) {
          const q = s.rnd(), gold = q > 0.9, goose = q < 0.2, dir = i % 2 ? -1 : 1;
          s.add({ type: 'duck', kind: gold ? 'gold' : goose ? 'goose' : 'duck', row: i, x: -2.35 * dir, y: 0.35 + i * 0.72, z: 7.4 + i * 0.3,
            r: goose ? 0.31 : 0.27, hp: gold ? 5 : goose ? 7 : 7, vx: dir * (gold ? 1.35 : 0.62 + 0.2 * i + 0.12 * s.rnd()) });
          s.v.rows[i] = 1.25 + s.rnd() * 0.75;
        }
      }
      for (const e of s.ents) if (e.type === 'duck' && !e.down) { e.x += e.vx * step; if (Math.abs(e.x) > 2.5) e.gone = true; }
    },
  },
  {
    id: 'pier', name: 'Stormy Pier', place: 'End of the boardwalk', racer: 'seahorse',
    goal: 'Race home through the gale',
    tip: 'Gusts push your stream sideways. Watch the windsock and aim into the wind.',
    extra: { text: 'Win and pop 3 prize balloons', ok: (r) => r.rank === 1 && r.pops >= 3 },
    g: 9, comp: 1, vmul: 1, len: 18, pace: 39,
    setup(s) { s.target({ x: 0, y: 1.2, r: 0.52 }); s.v.gull = 7; },
    tick(s, dt, tt) {
      const w = S(tt * 0.42 + s.k0) * 0.75 + S(tt * 1.07 + s.k0 * 2) * 0.45;
      s.wind = clamp(tt / 4, 0, 1) * 7.5 * w;
      s.tg.x = 1.05 * S(tt * 0.5); s.tg.y = 1.15 + 0.42 * S(tt * 1.15);
      s.v.gull -= dt;
      if (s.v.gull <= 0) { const d = s.rnd() < 0.5 ? 1 : -1; s.add({ type: 'gull', x: -2.8 * d, y: 0.8 + s.rnd() * 0.9, z: 7, r: 0.3, vx: d * 1.1, block: true }); s.v.gull = 6 + s.rnd() * 4; }
      for (const e of s.ents) if (e.type === 'gull') { e.x += e.vx * dt * s.rate; e.y += S(s.t * 5) * dt * 0.4; if (Math.abs(e.x) > 3) e.gone = true; }
    },
  },
  {
    id: 'haunt', name: 'Lights Out', place: 'The haunted shooting gallery', racer: 'bones',
    goal: 'Find the bullseye in the dark',
    tip: 'Your aim is your flashlight. The bullseye peeks from a different window each time. Soak a ghost and your racer freezes with fright.',
    extra: { text: 'Win without waking a ghost', ok: (r) => r.rank === 1 && r.boo === 0 },
    g: 9, comp: 1, vmul: 1, len: 13, pace: 50, dark: true,
    setup(s) {
      s.v.win = [[-1.4, 1.85], [0, 2.0], [1.4, 1.85], [-0.8, 0.65], [0.8, 0.65]];
      s.target({ x: 0, y: 2.0, r: 0.4 }); s.v.at = 1; s.v.left = 3; s.v.up = 0;
      s.v.gh = [0, 1].map(() => s.add({ type: 'ghost', x: 9, y: 0, z: 8, r: 0.32, up: 0, hp: 5 }));
    },
    tick(s, dt) {
      const v = s.v, st = dt * s.rate; v.left -= st;
      if (v.left <= 0) {
        const f = [0, 1, 2, 3, 4].filter((i) => i !== v.at); v.at = f.splice(Math.floor(s.rnd() * f.length), 1)[0];
        [s.tg.x, s.tg.y] = v.win[v.at]; v.up = 0; v.left = Math.max(2.1, 3.3 - s.t * 0.025);
        v.gh.forEach((g, i) => { const on = i === 0 ? s.t > 6 : s.t > 18; g.hp = 5; g.up = 0; g.on = on; if (on) [g.x, g.y] = v.win[f.splice(Math.floor(s.rnd() * f.length), 1)[0]]; else g.x = 9; });
      }
      v.up = Math.min(1, v.up + st * 4); const u = v.left < 0.22 ? v.left / 0.22 : v.up;
      s.tg.up = u; s.tg.off = u < 0.6;
      for (const g of v.gh) { g.up = g.on && g.hp > 0 ? u : Math.max(0, g.up - dt * 5); g.off = g.up < 0.6; }
    },
  },
  {
    id: 'orbit', name: 'Low Orbit', place: 'Midway Station, 400 km up', racer: 'astro',
    goal: 'First horse through the airlock',
    tip: 'No gravity up here. Water leaves the gun as slow floating blobs, so shoot where the target is going to be.',
    extra: { text: 'Win with 60% accuracy', ok: (r) => r.rank === 1 && r.acc >= 0.6 },
    g: 0, comp: 1, vmul: 0.36, len: 13, pace: 42, blobs: true,
    setup(s) { s.target({ x: 0, y: 1.2, r: 0.54 }); s.v.rock = [0, 1].map((i) => s.add({ type: 'rock', x: 0, y: 1, z: 6.6 + i * 0.4, r: 0.24, block: true })); },
    tick(s, dt, tt) {
      const a = clamp(tt / 6, 0.15, 1);
      s.tg.x = a * 1.3 * C(tt * 0.62); s.tg.y = 1.2 + a * 0.68 * S(tt * 0.62);
      s.v.rock.forEach((r, i) => { r.x = 1.75 * S(tt * 0.31 + i * 2.6); r.y = 1.2 + 0.85 * C(tt * 0.23 + i * 1.7); });
    },
  },
  {
    id: 'volcano', name: 'Mount Funnel', place: 'Crater-side snack bar', racer: 'dragon',
    goal: 'Race home and keep the fires out',
    tip: 'Embers set your lane alight. Each fire slows your dragon, and three stop it dead. Soak them, then get back on target.',
    extra: { text: 'Win and put out 6 fires', ok: (r) => r.rank === 1 && r.fires >= 6 },
    g: 9, comp: 1, vmul: 1, len: 14, pace: 46,
    setup(s) { s.target({ x: 0, y: 1.35, r: 0.48 }); s.v.next = 4; },
    tick(s, dt, tt) {
      s.tg.x = 0.8 * S(tt * 0.8); s.tg.y = 1.45 + 0.25 * S(tt * 1.3);
      const f = s.ents.filter((e) => e.type === 'fire' && !e.down);
      s.v.next -= dt * s.rate;
      if (s.v.next <= 0 && f.length < 3) {
        const free = [-1.6, -0.55, 0.55, 1.6].filter((x) => !f.some((e) => Math.abs(e.x - x) < 0.3));
        s.add({ type: 'fire', x: free[Math.floor(s.rnd() * free.length)], y: 0.35, z: 7.6, r: 0.36, hp: 13 }); s.v.next = 3.2 + s.rnd() * 1.8;
      }
      s.drag = 1 - f.length / 3;
    },
  },
  {
    id: 'void', name: 'Event Horizon', place: 'The last booth before the black hole', racer: 'saucer',
    goal: 'Bend your water around the black hole',
    tip: 'The black hole pulls your stream toward it. Aim wide and let it curve onto the target.',
    extra: { text: 'Win inside 40 seconds', ok: (r) => r.rank === 1 && r.time <= 40 },
    g: 0, comp: 1, vmul: 0.62, len: 18, pace: 37,
    setup(s) { s.target({ x: 0, y: 1.2, r: 0.56 }); s.wells = [{ x: 0.9, y: 1.2, z: 5.6, m: 13 }]; },
    tick(s, dt, tt) {
      const w = s.wells[0]; w.x = 1.15 * C(tt * 0.36); w.y = 1.2 + 0.7 * S(tt * 0.53); w.m = 13 * clamp(tt / 5, 0.2, 1);
      s.tg.x = 0.75 * S(tt * 0.44 + 2); s.tg.y = 1.2 + 0.35 * C(tt * 0.6);
    },
  },
  {
    id: 'reef', name: 'Pufferfish Reef', place: 'Twenty fathoms down', racer: 'seahorse',
    goal: 'Inflate your pufferfish until it pops over the line',
    tip: 'Water floats up down here, and your puffer leaks air whenever you miss. Aim low and stay on it.',
    extra: { text: 'Win with a full heat meter', ok: (r) => r.rank === 1 && r.maxHeat >= 0.98 },
    g: -8, comp: 0.25, vmul: 0.85, len: 15, pace: 37, leak: 0.013,
    setup(s) { s.target({ x: 0, y: 1.3, r: 0.46, puffer: true }); s.v.next = 5; },
    tick(s, dt, tt) {
      s.tg.x = 1.1 * S(tt * 0.55) * clamp(tt / 5, 0, 1); s.tg.y = 1.35 + 0.35 * S(tt * 0.9); s.tg.r = 0.44 + 0.2 * s.p;
      s.v.next -= dt * s.rate;
      if (s.v.next <= 0) { s.add({ type: 'jelly', x: -1.5 + s.rnd() * 3, y: -0.6, z: 7, r: 0.3, block: true }); s.v.next = 4.5 + s.rnd() * 3; }
      for (const e of s.ents) if (e.type === 'jelly') { e.y += (0.35 + 0.25 * S(s.t * 3 + e.id)) * dt * s.rate; if (e.y > 3) e.gone = true; }
    },
  },
  {
    id: 'mirror', name: 'Three-Mirror Monte', place: 'The funhouse', racer: 'unicorn',
    goal: 'Follow the real reflection',
    tip: 'One mirror holds the bullseye. Watch it, follow the shuffle, then soak that mirror. The wrong one laughs at you.',
    extra: { text: 'Win and never soak a wrong mirror', ok: (r) => r.rank === 1 && r.wrong === 0 },
    g: 9, comp: 1, vmul: 1, len: 13, pace: 50,
    setup(s) {
      s.v.slot = [0, 1, 2]; s.v.ph = 'show'; s.v.left = 1.6; s.v.n = 0;
      s.v.m = [-1.35, 0, 1.35].map((x, i) => s.add({ type: 'mirror', x, y: 1.2, z: 8, r: 0.5, real: i === 1 }));
    },
    tick(s, dt) {
      const v = s.v, X = [-1.35, 0, 1.35]; v.left -= dt * s.rate;
      if (v.ph === 'swap') {
        const [a, b] = v.pair, k = clamp(1 - v.left / v.dur, 0, 1), e = k * k * (3 - 2 * k);
        a.x = a.x0 + (b.x0 - a.x0) * e; b.x = b.x0 + (a.x0 - b.x0) * e; a.y = 1.2 + 0.42 * S(k * Math.PI); b.y = 1.2 - 0.42 * S(k * Math.PI);
      }
      if (v.left <= 0) {
        const swap = () => { const i = Math.floor(s.rnd() * 3), m = [...v.m].sort((a, b) => a.x - b.x), a = m[i], b = m[(i + 1 + Math.floor(s.rnd() * 2)) % 3]; a.x0 = a.x; b.x0 = b.x; v.pair = [a, b]; v.dur = v.left = Math.max(0.42, 0.75 - s.t * 0.006); v.ph = 'swap'; };
        if (v.ph === 'show') { v.todo = Math.min(5, 2 + Math.floor(v.n / 2)); swap(); }
        else if (v.ph === 'swap') { for (const m of v.m) { m.x = X.reduce((p, x) => (Math.abs(x - m.x) < Math.abs(p - m.x) ? x : p), 9); m.y = 1.2; } if (--v.todo > 0) swap(); else { v.ph = 'shoot'; v.left = 6; for (const m of v.m) m.laugh = 0; } }
        else { v.ph = 'show'; v.left = 1.3; v.n++; }
      }
      for (const m of v.m) m.show = v.ph === 'show' || (v.ph === 'shoot' && m.found);
      if (v.ph !== 'shoot') for (const m of v.m) m.found = false;
    },
  },
  {
    id: 'grand', name: 'The Grand Soak-Off', place: 'Centre ring', racer: 'gold',
    goal: 'Last place is knocked out every 13 seconds',
    tip: 'Calm, then wind, then weightless, then dark. Whoever is last when the gong sounds is out. Be the one left standing.',
    extra: { text: 'Win and lead at every gong', ok: (r) => r.rank === 1 && r.close === 0 },
    g: 9, comp: 1, vmul: 1, len: 30, pace: 66, knock: 13,
    setup(s) { s.target({ x: 0, y: 1.2, r: 0.5 }); },
    tick(s, dt, tt) {
      const ph = Math.min(3, Math.floor(s.t / 13)), k = clamp((s.t % 13) / 2, 0, 1); s.ph = ph;
      s.wind = ph === 1 ? k * 6 * S(tt * 0.8 + s.k0) : 0; s.g = ph === 2 ? 0 : 9; s.vmul = ph === 2 ? 0.42 : 1; s.blobs = ph === 2; s.dark = ph === 3;
      const sp = 0.7 + 0.12 * ph; s.tg.x = clamp(tt / 5, 0, 1) * 1.3 * S(tt * sp); s.tg.y = 1.2 + 0.5 * S(tt * sp * 0.71 + 1);
    },
  },
  {
    // The photographic look (photoview.js). Open from the start, so anyone can compare the two styles.
    id: 'derby', name: 'Water Derby', place: 'The real midway, just before dark', racer: 'thoroughbred', photo: true, open: true, tier: 1,
    goal: 'Follow the light, bullseye to bullseye',
    tip: 'Only the bullseye with its lamp lit moves your horse. The next lamp blinks before the light jumps, so be ready to swing across.',
    extra: { text: 'Win with 70% accuracy', ok: (r) => r.rank === 1 && r.acc >= 0.7 },
    g: 9, comp: 1, vmul: 1, len: 19, pace: 46,
    setup(s) { s.v.X = [-1.5, 0, 1.5]; s.v.at = 1; s.v.next = 1; s.v.left = 6; s.target({ x: 0, y: 1.45, r: 0.5 }); },
    tick(s, dt) {
      const v = s.v; v.left -= dt * s.rate;
      if (v.left < 0.9 && v.next === v.at) v.next = (v.at + 1 + Math.floor(s.rnd() * 2)) % 3; // the blink that warns you
      if (v.left <= 0) { v.at = v.next; s.tg.x = v.X[v.at]; v.left = Math.max(2.4, 4.6 - s.t * 0.05); }
    },
  },
];
export const level = (id) => LEVELS.find((l) => l.id === id) || LEVELS[0];
