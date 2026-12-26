// The things on the wall of a booth, one picture each, by Sim entity. Pictures face the player; the order they are
// painted in stands in for depth: wall, boards (-10), pieces (-8 to -3), balloons (5), water (10), gun (12), night (15).
import * as T from '../vendor/three.module.min.js';
import { D } from './sim.js';
import { POWERS } from './data.js';
import { photo, flat, fireMat, iconTex, clamp, tex } from './art.js';
import { canvas } from './paint.js';
import { CAKE, HUES } from './booths.js';

const V = new T.Vector3(), G1 = new T.PlaneGeometry(1, 1);
const pic = (map, w, h, ro, x = 0, y = 0, o = {}) => { const m = new T.Mesh(G1, flat({ map, side: T.DoubleSide, ...o })); m.scale.set(w, h, 1); m.position.set(x, y, 0); m.renderOrder = ro; m.frustumCulled = false; return m; };
const group = (...k) => { const g = new T.Group(); g.add(...k); return g; };
const shade = (kit, s, ro) => pic(kit.shade, s, s, ro, 0.07, -0.13, { opacity: 0.6 });

/** Pictures each booth's pieces need. */
export const NEEDS = { pond: ['duck', 'goose', 'waves'], pier: ['gull', 'sock'], haunt: ['window', 'ghost'], orbit: ['rock'], volcano: ['fire'], void: ['hole'], reef: ['puffer', 'jelly'], mirror: ['mirror', 'clown'],
  cans: ['can'], cake: ['cake', 'candle', 'fire'], gopher: ['gopher', 'skunk', 'burrow'], bear: ['bear0', 'bear1'], mill: ['blades'], ice: ['ice'], jungle: ['monkey'], pirate: ['ball'], train: ['wagon'], fiesta: ['hotair'], pharaoh: ['pan'], clock: ['clock'], neon: ['pad'], ufo: ['ufo', 'cow'] };
const drawn = {}, once = (k, w, h, f) => (drawn[k] ??= tex(canvas(w, h, f))); // the few shapes that need no photograph
const metal = (a, b, c) => once('metal' + a, 8, 64, (g) => { const G = g.createLinearGradient(0, 0, 0, 64); G.addColorStop(0, a); G.addColorStop(0.35, b); G.addColorStop(1, c); g.fillStyle = G; g.fillRect(0, 0, 8, 64); });

/** Every colour has a shape of its own, so nobody has to tell red from green. */
const sign = (k) => once('sign' + k, 64, 64, (g) => mark(g, k, 32, 32, 22, '#fff'));
function mark(g, k, x, y, r, c) { g.fillStyle = c; g.beginPath(); if (k === 'dot') g.arc(x, y, r * 0.9, 0, 7); else if (k === 'square') g.rect(x - r * 0.8, y - r * 0.8, r * 1.6, r * 1.6); else { const n = k === 'star' ? 10 : 4; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 - Math.PI / 2, q = k === 'star' && i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } } g.fill(); }

const flame = () => once('flame', 64, 128, (g) => { for (const [k, c, y] of [[1, '#ff7a14', 0], [0.78, '#ffb52a', 4], [0.52, '#ffe88a', 8], [0.3, '#fffdf0', 10]]) { const w = 21 * k, b = 118 - y, h = 104 * k; g.filter = `blur(${k > 0.9 ? 3 : 2}px)`; g.fillStyle = c; g.beginPath(); g.moveTo(32, b - h); g.bezierCurveTo(32 + w * 0.5, b - h * 0.62, 32 + w, b - h * 0.42, 32 + w * 0.9, b - h * 0.2); g.bezierCurveTo(32 + w * 0.8, b + 2, 32 - w * 0.8, b + 2, 32 - w * 0.9, b - h * 0.2); g.bezierCurveTo(32 - w, b - h * 0.42, 32 - w * 0.5, b - h * 0.62, 32, b - h); g.fill(); } g.filter = 'none'; });

export const PIECE = { // radius 1; the booth scales them
  target: (e, b) => {
    if (e.puffer) { const f = pic(photo('p-puffer'), 2.75, 2.75, -7), t = pic(b.face, 0.95, 0.95, -6.9, 0, -0.5), g = group(shade(b.kit, 2.9, -7.1), f, t); g.userData.face = t; return g; }
    if (e.monkey) { const vine = pic(metal('#2f4a1c', '#6f8f3a', '#33501f'), 0.09, 2.2, -7.4, 0, 3.7), k = pic(photo('p-monkey'), 3.5, 3.5, -7.2, 0, 1.1), f = pic(b.face, 2, 2, -6.9), bar = pic(metal('#c9a878', '#8a5f30', '#4b2f14'), 1.9, 0.11, -7.1, 0, 2.62), g = group(vine, shade(b.kit, 2.6, -7.3), k, bar, f); Object.assign(g.userData, { face: f, vine }); return g; }
    if (e.cow) { const k = pic(photo('p-cow'), 3.6, 3.6, -7, 0, 0.05), f = pic(b.face, 1.75, 1.75, -6.9), g = group(shade(b.kit, 3, -7.1), k, f); Object.assign(g.userData, { face: f, kick: k }); return g; }
    const pool = pic(b.kit.pool, 4.3, 4.1, -8.2, 0, 0.1, { blending: T.AdditiveBlending, opacity: 0.4 }), f = pic(b.face, 2.04, 2.04, -7), g = group(pool, shade(b.kit, 2.5, -7.1), f); g.userData.face = f; if (e.ice) { const k = pic(photo('p-ice'), 2.75, 2.75, -6.8, 0, 0, { opacity: 0.9 }); g.add(k); g.userData.ice = k; } return g;
  },
  mirror: (e, b) => { const rim = pic(photo('p-mirror'), 2.75, 2.75, -7), f = pic(b.face, 1.5, 1.5, -6.9), c = pic(photo('p-clown'), 1.75, 1.75, -6.8), g = group(shade(b.kit, 3.1, -7.1), rim, f, c); Object.assign(g.userData, { face: f, clown: c }); return g; },
  duck: (e, b) => { const goose = e.kind === 'goose', ro = -4 - (e.row ?? 0) * 1.2, k = pic(photo(goose ? 'p-goose' : 'p-duck'), 2.5, 2.5, ro, 0, goose ? 0.22 : 0.05); if (e.kind === 'gold') { k.material.color.set('#fff'); const s = pic(b.kit.pool, 4.4, 4.4, ro - 0.05, 0, 0, { blending: T.AdditiveBlending, opacity: 0.9 }); const g = group(s, k); g.userData.flip = 1; g.userData.gold = k; return g; } const g = group(k); g.userData.flip = 1; return g; },
  ghost: () => { const k = pic(photo('p-ghost'), 2.7, 2.7, -6.5, 0, 0, { opacity: 0.94 }); const g = group(k); g.userData.sway = 1; return g; },
  fire: (e, b) => { const g = group(pic(b.kit.fireGlow, 5, 4.4, -5.2, 0, 0.3, { blending: T.AdditiveBlending, opacity: 0.7 }), new T.Mesh(G1, fireMat(photo('p-fire'), e.id * 1.7))), f = g.children[1]; f.scale.set(2.5, 3.1, 1); f.position.y = 0.55; f.renderOrder = -5; f.frustumCulled = false; g.userData.fire = g.children[0]; return g; },
  balloon: (e, b) => {
    const c = POWERS[e.kind].color, k = pic(photo('p-balloon'), 2.75, 2.75, 5, 0, -0.12, { color: c }), s = pic(null, 0.035, 1.9, 4.9, 0, -2.2, { color: '#f4efe6', opacity: 0.8 }), i = pic(iconTex(e.kind), 1.1, 1.1, 5.1, 0, 0.08, { opacity: 0.94 }), hi = pic(b.kit.puff, 0.55, 0.8, 5.05, -0.42, 0.5, { opacity: 0.55 }); hi.rotation.z = -0.5; return group(s, k, hi, i);
  },
  can: (e, b) => { const g = group(shade(b.kit, 2.4, -6.6 + e.i * 0.1), pic(photo('p-can'), 2.1, 2.1, -6 + e.i * 0.1)); g.userData.fall = 1; return g; },
  candle: (e, b) => { const w = pic(b.kit.pool, 5, 5, -5.2, 0, 0.3, { blending: T.AdditiveBlending, opacity: 0.08 }), f = new T.Mesh(G1, fireMat(flame(), e.id * 1.7, true)); f.scale.set(1.15, 2.1, 1); f.position.y = 0.46; f.renderOrder = -5; f.frustumCulled = false; const smoke = pic(b.kit.puff, 0.9, 2, -4.9, 0, 1, { opacity: 0 }), g = group(w, f, smoke); Object.assign(g.userData, { lit: [w, f], smoke }); return g; },
  gopher: () => { const a = pic(photo('p-gopher'), 3.1, 3.1, -6, 0, 0.1), k = pic(photo('p-skunk'), 3.3, 3.3, -6, 0, 0.2), g = group(a, k); g.userData.pop = [a, k]; return g; },
  bear: (e, b) => { const a = pic(photo('p-bear0'), 2.5, 2.5, -7), k = pic(photo('p-bear1'), 2.5, 2.5, -6.9), g = group(shade(b.kit, 2.8, -7.1), a, k); g.userData.bear = [a, k]; return g; },
  mill: (e, b) => { const s = pic(photo('p-blades'), 2.1, 2.1, -4.6, 0.05, -0.08, { color: '#000', opacity: 0.3 }), k = pic(photo('p-blades'), 2.1, 2.1, -4.5), g = group(s, k); g.userData.mill = [s, k]; return g; },
  ball: (e, b) => { const w = pic(b.kit.fireGlow, 4.2, 4.2, -2.9, 0, 0, { blending: T.AdditiveBlending, opacity: 0.8 }), g = group(w, pic(photo('p-ball'), 2.15, 2.15, -2.8)); g.userData.spin = 1; return g; },
  wagon: (e, b) => { const f = pic(b.face, 1.5, 1.5, -5.8), fill = pic(b.kit.puff, 2.2, 0.6, -5.7, 0, 0.85, { color: '#aee4ff', opacity: 0 }), g = group(shade(b.kit, 3, -6.1), pic(metal('#1d1a18', '#6d6660', '#1a1715'), 1.2, 0.1, -6.2, e.vx > 0 ? -1.5 : 1.5, -0.55), pic(photo('p-wagon'), 3, 3, -6, 0, -0.05), f, fill); Object.assign(g.userData, { face: f, wag: fill }); return g; },
  air: (e, b) => { const g = group(pic(photo('p-hotair'), 2.9, 2.9, -6 + (e.id % 9) * 0.1, 0, -0.28, { color: HUES[e.c].c })); g.userData.sway = 1; return g; },
  pan: (e, b) => { const f = pic(b.face, 1.5, 1.5, -6.5, 0, -0.05), g = group(shade(b.kit, 2.6, -7), pic(photo('p-pan'), 3.4, 3.4, -6.8, 0, 0.75), f); g.userData.face = f; return g; },
  clock: (e, b) => { const hand = new T.Group(), k = pic(metal('#3b2a12', '#1b130a', '#3b2a12'), 0.07, 0.72, -7.5, 0, 0.36); hand.add(k); const g = group(shade(b.kit, 2.4, -8), pic(photo('p-clock'), 2.08, 2.08, -7.8), hand, pic(once('hub', 32, 32, (g) => { const G = g.createRadialGradient(12, 11, 1, 16, 16, 15); G.addColorStop(0, '#ffe9ae'); G.addColorStop(0.5, '#a8782f'); G.addColorStop(1, '#3c260c'); g.fillStyle = G; g.beginPath(); g.arc(16, 16, 15, 0, 7); g.fill(); }), 0.2, 0.2, -7.4)); g.userData.hand = hand; return g; },
  pad: (e, b) => { const c = HUES[e.i].c, w = pic(b.kit.puff, 5, 5, -7, 0, 0, { color: c, blending: T.AdditiveBlending, opacity: 0 }), k = pic(photo('p-pad'), 2.15, 2.15, -6.8, 0, 0, { color: c }), i = pic(sign(HUES[e.i].i), 0.8, 0.8, -6.7, 0, 0, { opacity: 0.75 }), g = group(shade(b.kit, 2.5, -7.1), w, k, i); g.userData.pad = [w, k, new T.Color(c)]; return g; },
  ufo: (e, b) => { const beam = pic(once('beam', 128, 128, (g) => { const G = g.createLinearGradient(0, 0, 0, 128); G.addColorStop(0, '#d8ffb0e0'); G.addColorStop(1, '#8dff5a18'); g.fillStyle = G; g.beginPath(); g.moveTo(46, 0); g.lineTo(82, 0); g.lineTo(124, 128); g.lineTo(4, 128); g.fill(); }), 2.6, 3, -7.6, 0, -1.75, { blending: T.AdditiveBlending, opacity: 0.5 }), g = group(beam, pic(photo('p-ufo'), 2.6, 2.6, -6.2, 0, 0.05)); g.userData.beam = beam; return g; },
  gull: () => { const g = group(pic(photo('p-gull'), 3.4, 3.4, -5)); g.userData.fly = 1; return g; },
  rock: (e, b) => { const g = group(pic(photo('p-rock'), 2.5, 2.5, -5)); g.userData.tumble = 1; return g; },
  jelly: () => { const g = group(pic(photo('p-jelly'), 3.3, 3.3, -5, 0, -0.35)); g.userData.pulse = 1; return g; },
};

/** Everything the rules move, drawn where the rules say. */
export class Pieces {
  constructor(b) { this.b = b; this.map = new Map(); this.seen = new Set(); this.dress(); }

  /** What belongs to the booth and not to the rules: wave boards, windows, the windsock, black holes. */
  dress() {
    const b = this.b, v = b.v, s = v.s, id = b.rule, sim = b.m.sim, P = new T.Vector3(); this.waves = []; this.wells = []; this.sock = null;
    const put = (m, x, y, z = D) => { v.M(x, y, z, P); m.position.set(P.x, P.y, v.zt); s.add(m); return m; };
    if (id === 'pond') for (let i = 0; i < 3; i++) { const w = b.l.W + 1.5, h = 0.52, m = new T.Mesh(new T.PlaneGeometry(w, h), flat({ map: photo('p-waves') })), q = m.geometry.attributes.uv; for (let j = 0; j < 4; j++) q.setX(j, 0.5 + (q.getX(j) - 0.5) * (w / 2.6)); v.M(0, 0.35 + i * 0.72, 7.4 + i * 0.3, P); m.position.set(0, P.y - 0.33, v.zt); m.material.color.setScalar(1 - i * 0.1); m.renderOrder = -3.9 - i * 1.2; m.frustumCulled = false; s.add(m); this.waves.push(m); }
    if (id === 'haunt') for (const [x, y] of sim.v.win) { v.M(x, y, D, P); const m = pic(photo('p-window'), 1.32, 1.32, -8, P.x, P.y); m.position.z = v.zt; s.add(m); }
    if (id === 'cake') { put(pic(photo('p-cake'), CAKE.w, CAKE.w, -7, 0, 0), 0, CAKE.y); for (const [x, y] of CAKE.at) put(pic(photo('p-candle'), 0.5, 0.5, -6), x, y - 0.27); }
    if (id === 'gopher') for (const e of sim.v.h) { put(pic(photo('p-burrow'), 1.15, 1.15, -7), e.x, e.y - 0.34); const f = put(pic(photo('p-burrow'), 1.15, 1.15, -5), e.x, e.y - 0.34), q = (f.geometry = G1.clone()).attributes; for (const i of [0, 1]) { q.position.setY(i, 0.02); q.uv.setY(i, 0.52); } }
    if (id === 'train') for (const q of sim.v.tr) put(pic(metal('#a49a8c', '#5a4f45', '#241d18'), b.l.W + 1, 0.07, -6.6), 0, q.y - 0.36);
    if (id === 'pharaoh') { this.beam = put(pic(metal('#ffe08a', '#d79a2c', '#6d430e'), 2.3, 0.09, -7.4), 0, 1.72); this.post = put(pic(metal('#ffe08a', '#b87f22', '#6d430e'), 0.09, 1.7, -7.5), 0, 0.9); }
    if (['bear', 'fiesta', 'neon'].includes(id)) { this.word = ''; const c = canvas(512, 84, () => {}), t = tex(c); t.userData.own = 1; this.plate = pic(t, 2.3, 0.377, 6); this.plate.position.set(0, b.l.steel - 0.03, v.zt); s.add(this.plate); }
    if (id === 'pier' || b.m.L.sock) { const x = -Math.min(2.12, v.wide - 0.35), g = new T.Group(), pole = pic(null, 0.05, 1.75, -8.6, x, 0.72, { color: '#b9b4a8' }), k = pic(photo('p-sock'), 1, 1, -8.5, 0.5, 0); g.add(k); g.position.set(x, 1.52, v.zt); pole.position.z = v.zt; s.add(pole, g); this.sock = g; }
    if (sim.wells) for (const w of sim.wells) { const k = pic(photo('p-hole'), 1.75, 1.75, 6), g = group(k); s.add(g); this.wells.push([w, g, k]); }
  }

  draw(sim, t, dt) {
    const b = this.b, v = b.v, s = v.s, seen = this.seen; seen.clear();
    for (const e of sim.ents) {
      if (e.hide) continue; seen.add(e.id); if (e.type === 'target' && b.rule === 'derby') continue; // its bullseyes are fixed to the wall and lit in turn
      let g = this.map.get(e.id); if (!g) { g = PIECE[e.type](e, b); this.map.set(e.id, g); s.add(g); }
      const u = g.userData, d = e.down || 0; v.M(e.x, e.y, e.z, g.position); let r = sim.reach(e), k = 1, sx = 1, sy = 1; if (e.up !== undefined && !u.pop) { k = Math.max(0.001, e.up); g.position.y -= (1 - k) * 0.35; } g.visible = k > 0.02 && Math.abs(e.x) < 5;
      if (e.type === 'target') { const h = Math.max(0, 1 - (sim.t - (e.hit ?? -9)) * 5); u.face.material.color.setScalar(1 + h * 0.18); r *= 1 + h * 0.03 * Math.sin(t * 50); if (e.puffer) g.rotation.z = Math.sin(t * 1.3) * 0.08; }
      if (e.type === 'mirror') { u.face.visible = !!e.real && !!e.show; u.clown.visible = !!e.laugh && sim.v.ph === 'shoot'; g.rotation.z = u.clown.visible ? Math.sin(t * 16) * 0.12 : 0; }
      if (u.ice) { u.ice.visible = e.ice > 0; if (e.ice > 0) { const q = clamp(e.ice / 14, 0, 1); u.ice.material.opacity = 0.35 + 0.6 * q; u.ice.scale.setScalar(2.35 + 0.4 * q); } }
      if (u.vine) { g.rotation.z = e.th || 0; u.vine.visible = !!sim.v.vine; } if (u.kick) { u.kick.rotation.z = 0.1 * Math.sin(t * 7) * (sim.v.pull ? 1 : 0); }
      if (e.type === 'pan' || e.type === 'wagon') u.face.material.color.setScalar(1 + Math.max(0, 1 - (sim.t - (e.hit ?? -9)) * 5) * 0.18);
      if (u.fall && d) { g.rotation.z = e.fall * d * 3; g.position.y -= d * d * 5; g.position.x += e.fall * d * 0.4; }
      if (u.lit) { for (const q of u.lit) q.visible = !!e.lit; const q = e.lit ? 0 : clamp((e.left ?? 0) / 5, 0, 1); u.smoke.material.opacity = 0.4 * q; u.smoke.position.y = 1 + (1 - q) * 1.5; if (e.lit) u.lit[0].material.opacity = 0.1 + 0.03 * Math.sin(t * 11 + e.id * 2); }
      if (u.pop) { const bad = e.kind === 'skunk'; u.pop[0].visible = !bad; u.pop[1].visible = bad; g.position.y -= (1 - e.up) * r * 1.5; sy = 0.5 + 0.5 * e.up; g.visible = e.up > 0.03; g.rotation.z = 0.05 * Math.sin(t * 5 + e.x * 3); }
      if (u.bear) { const w = e.mood === 2; u.bear[0].visible = !w; u.bear[1].visible = w; const q = e.mood === 1 ? Math.sin(t * 34) * 0.035 : w ? 0.03 * Math.sin(t * 20) : 0; g.rotation.z = q; sy = 1 + (e.mood ? 0 : 0.025 * Math.sin(t * 1.8)); if (w) r *= 1.08; }
      if (u.mill) for (const q of u.mill) q.rotation.z = sim.v.a + Math.PI / 4; if (u.spin) g.children[1].rotation.z = t * 2.5;
      if (u.wag) u.wag.material.opacity = e.full ? 0.9 : 0.7 * (1 - e.hp / 16); if (u.hand) u.hand.rotation.z = -sim.v.a;
      if (u.pad) { const q = Math.min(1, e.glow); u.pad[0].material.opacity = q * 0.8; u.pad[1].material.color.copy(u.pad[2]).multiplyScalar(0.5 + 0.9 * q); r *= 1 + 0.05 * q; }
      if (u.beam) { u.beam.visible = !!sim.v.pull; u.beam.material.opacity = 0.4 + 0.12 * Math.sin(t * 9); g.rotation.z = 0.06 * Math.sin(t * 1.9); }
      if (u.flip) { sx = e.vx < 0 ? -1 : 1; g.position.y += Math.sin(t * 4 + e.id) * 0.02; if (d) { sy = Math.max(0.12, Math.cos(Math.min(1.45, d * 9))); g.position.y -= r * (1 - sy) * 0.8; } if (d > 0.35) g.position.y -= (d - 0.35) * 1.6; if (u.gold) u.gold.material.color.setRGB(1.12, 0.92 + 0.12 * Math.sin(t * 6), 0.5); } else if (d && !u.fall) k *= Math.max(0.001, 1 - d * (e.type === 'balloon' ? 12 : 3));
      if (u.fire) u.fire.material.opacity = 0.55 + 0.2 * Math.sin(t * 13 + e.id) * Math.sin(t * 7.3); if (u.fly) { sx = Math.sign(e.vx) || 1; sy = 1 + 0.22 * Math.sin(t * 9); g.rotation.z = 0.06 * Math.sin(t * 3); } if (u.tumble) g.rotation.z = t * 0.35 * (e.id % 2 ? 1 : -1) + e.id; if (u.pulse) { const q = Math.sin(t * 4 + e.id); sy = 1 + q * 0.1; sx = 1 - q * 0.07; } if (u.sway) { g.position.x += Math.sin(t * 2.3 + e.id) * 0.03; g.rotation.z = Math.sin(t * 1.7 + e.id) * 0.07; } if (e.type === 'balloon') g.rotation.z = Math.sin(t * 2 + e.id) * 0.1;
      g.scale.set(r * k * sx, r * k * sy, 1);
    }
    for (const [id, g] of this.map) if (!seen.has(id)) { s.remove(g); g.traverse((o) => o.material?.dispose()); this.map.delete(id); }
    for (const [w, g, k] of this.wells) { v.M(w.x, w.y, w.z, g.position); g.scale.setScalar(0.5 + w.m * 0.032); k.rotation.z = t * 0.5; }
    if (this.beam) { const q = sim.v, a = -q.b * 0.5; v.M(q.cx || 0, 1.72, D, V); this.beam.position.set(V.x, V.y, v.zt); this.beam.rotation.z = Math.atan2(a, 1.02); this.post.position.x = V.x; }
    if (this.plate && sim.v.call && sim.v.call.t !== this.word) { const q = sim.v.call, m = this.plate.material.map, c = m.image, g = c.getContext('2d'); this.word = q.t; g.clearRect(0, 0, 512, 84); g.fillStyle = '#1d0d33'; g.beginPath(); g.roundRect(2, 2, 508, 80, 26); g.fill(); g.strokeStyle = q.c; g.lineWidth = 7; g.beginPath(); g.roundRect(7, 7, 498, 70, 22); g.stroke(); g.font = '36px "Bowlby One", "Arial Black", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(q.t, q.i ? 278 : 256, 45); if (q.i) mark(g, q.i, 278 - g.measureText(q.t).width / 2 - 34, 43, 21, q.c); m.needsUpdate = true; }
    this.waves.forEach((w, i) => { w.position.x = Math.sin(t * 1.2 + i * 2) * 0.12; });
    if (this.sock) { const w = clamp(sim.wind / 7, -1, 1), a = Math.min(1, Math.abs(w) * 1.6); this.sock.scale.set(w < 0 ? -1 : 1, 1, 1); this.sock.rotation.z = (w < 0 ? 1 : -1) * 1.2 * (1 - a) + Math.sin(t * 11) * 0.05 * (0.3 + a); }
  }
}
