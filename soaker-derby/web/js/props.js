// The things on the wall of a booth, one picture each, by Sim entity. Pictures face the player; the order they are
// painted in stands in for depth: wall, boards (-10), pieces (-8 to -3), balloons (5), water (10), gun (12), night (15).
import * as T from '../vendor/three.module.min.js';
import { D } from './sim.js';
import { POWERS } from './data.js';
import { photo, flat, fireMat, iconTex, clamp } from './art.js';

const G1 = new T.PlaneGeometry(1, 1);
const pic = (map, w, h, ro, x = 0, y = 0, o = {}) => { const m = new T.Mesh(G1, flat({ map, side: T.DoubleSide, ...o })); m.scale.set(w, h, 1); m.position.set(x, y, 0); m.renderOrder = ro; m.frustumCulled = false; return m; };
const group = (...k) => { const g = new T.Group(); g.add(...k); return g; };
const shade = (kit, s, ro) => pic(kit.shade, s, s, ro, 0.07, -0.13, { opacity: 0.6 });

/** Pictures each booth's pieces need. */
export const NEEDS = { pond: ['duck', 'goose', 'waves'], pier: ['gull', 'sock'], haunt: ['window', 'ghost'], orbit: ['rock'], volcano: ['fire'], void: ['hole'], reef: ['puffer', 'jelly'], mirror: ['mirror', 'clown'] };

export const PIECE = { // radius 1; the booth scales them
  target: (e, b) => {
    if (e.puffer) { const f = pic(photo('p-puffer'), 2.75, 2.75, -7), t = pic(b.face, 0.95, 0.95, -6.9, 0, -0.5), g = group(shade(b.kit, 2.9, -7.1), f, t); g.userData.face = t; return g; }
    const pool = pic(b.kit.pool, 4.3, 4.1, -8.2, 0, 0.1, { blending: T.AdditiveBlending, opacity: 0.4 }), f = pic(b.face, 2.04, 2.04, -7), g = group(pool, shade(b.kit, 2.5, -7.1), f); g.userData.face = f; return g;
  },
  mirror: (e, b) => { const rim = pic(photo('p-mirror'), 2.75, 2.75, -7), f = pic(b.face, 1.5, 1.5, -6.9), c = pic(photo('p-clown'), 1.75, 1.75, -6.8), g = group(shade(b.kit, 3.1, -7.1), rim, f, c); Object.assign(g.userData, { face: f, clown: c }); return g; },
  duck: (e, b) => { const goose = e.kind === 'goose', ro = -4 - (e.row ?? 0) * 1.2, k = pic(photo(goose ? 'p-goose' : 'p-duck'), 2.5, 2.5, ro, 0, goose ? 0.22 : 0.05); if (e.kind === 'gold') { k.material.color.set('#fff'); const s = pic(b.kit.pool, 4.4, 4.4, ro - 0.05, 0, 0, { blending: T.AdditiveBlending, opacity: 0.9 }); const g = group(s, k); g.userData.flip = 1; g.userData.gold = k; return g; } const g = group(k); g.userData.flip = 1; return g; },
  ghost: () => { const k = pic(photo('p-ghost'), 2.7, 2.7, -6.5, 0, 0, { opacity: 0.94 }); const g = group(k); g.userData.sway = 1; return g; },
  fire: (e, b) => { const g = group(pic(b.kit.fireGlow, 5, 4.4, -5.2, 0, 0.3, { blending: T.AdditiveBlending, opacity: 0.7 }), new T.Mesh(G1, fireMat(photo('p-fire'), e.id * 1.7))), f = g.children[1]; f.scale.set(2.5, 3.1, 1); f.position.y = 0.55; f.renderOrder = -5; f.frustumCulled = false; g.userData.fire = g.children[0]; return g; },
  balloon: (e, b) => {
    const c = POWERS[e.kind].color, k = pic(photo('p-balloon'), 2.75, 2.75, 5, 0, -0.12, { color: c }), s = pic(null, 0.035, 1.9, 4.9, 0, -2.2, { color: '#f4efe6', opacity: 0.8 }), i = pic(iconTex(e.kind), 1.1, 1.1, 5.1, 0, 0.08, { opacity: 0.94 }), hi = pic(b.kit.puff, 0.55, 0.8, 5.05, -0.42, 0.5, { opacity: 0.55 }); hi.rotation.z = -0.5; return group(s, k, hi, i);
  },
  gull: () => { const g = group(pic(photo('p-gull'), 3.4, 3.4, -5)); g.userData.fly = 1; return g; },
  rock: (e, b) => { const g = group(pic(photo('p-rock'), 2.5, 2.5, -5)); g.userData.tumble = 1; return g; },
  jelly: () => { const g = group(pic(photo('p-jelly'), 3.3, 3.3, -5, 0, -0.35)); g.userData.pulse = 1; return g; },
};

/** Everything the rules move, drawn where the rules say. */
export class Pieces {
  constructor(b) { this.b = b; this.map = new Map(); this.seen = new Set(); this.dress(); }

  /** What belongs to the booth and not to the rules: wave boards, windows, the windsock, black holes. */
  dress() {
    const b = this.b, v = b.v, s = v.s, id = b.id, sim = b.m.sim, P = new T.Vector3(); this.waves = []; this.wells = []; this.sock = null;
    if (id === 'pond') for (let i = 0; i < 3; i++) { const w = b.l.W + 1.5, h = 0.52, m = new T.Mesh(new T.PlaneGeometry(w, h), flat({ map: photo('p-waves') })), q = m.geometry.attributes.uv; for (let j = 0; j < 4; j++) q.setX(j, 0.5 + (q.getX(j) - 0.5) * (w / 2.6)); v.M(0, 0.35 + i * 0.72, 7.4 + i * 0.3, P); m.position.set(0, P.y - 0.33, v.zt); m.material.color.setScalar(1 - i * 0.1); m.renderOrder = -3.9 - i * 1.2; m.frustumCulled = false; s.add(m); this.waves.push(m); }
    if (id === 'haunt') for (const [x, y] of sim.v.win) { v.M(x, y, D, P); const m = pic(photo('p-window'), 1.32, 1.32, -8, P.x, P.y); m.position.z = v.zt; s.add(m); }
    if (id === 'pier') { const x = -Math.min(2.12, v.wide - 0.35), g = new T.Group(), pole = pic(null, 0.05, 1.75, -8.6, x, 0.72, { color: '#b9b4a8' }), k = pic(photo('p-sock'), 1, 1, -8.5, 0.5, 0); g.add(k); g.position.set(x, 1.52, v.zt); pole.position.z = v.zt; s.add(pole, g); this.sock = g; }
    if (sim.wells) for (const w of sim.wells) { const k = pic(photo('p-hole'), 1.75, 1.75, 6), g = group(k); s.add(g); this.wells.push([w, g, k]); }
  }

  draw(sim, t, dt) {
    const b = this.b, v = b.v, s = v.s, seen = this.seen; seen.clear();
    for (const e of sim.ents) {
      seen.add(e.id); if (e.type === 'target' && b.id === 'derby') continue; // its bullseyes are fixed to the wall and lit in turn
      let g = this.map.get(e.id); if (!g) { g = PIECE[e.type](e, b); this.map.set(e.id, g); s.add(g); }
      const u = g.userData, d = e.down || 0; v.M(e.x, e.y, e.z, g.position); let r = sim.reach(e), k = 1, sx = 1, sy = 1; if (e.up !== undefined) { k = Math.max(0.001, e.up); g.position.y -= (1 - k) * 0.35; } g.visible = k > 0.02 && Math.abs(e.x) < 5;
      if (e.type === 'target') { const h = Math.max(0, 1 - (sim.t - (e.hit ?? -9)) * 5); u.face.material.color.setScalar(1 + h * 0.18); r *= 1 + h * 0.03 * Math.sin(t * 50); if (e.puffer) g.rotation.z = Math.sin(t * 1.3) * 0.08; }
      if (e.type === 'mirror') { u.face.visible = !!e.real && !!e.show; u.clown.visible = !!e.laugh && sim.v.ph === 'shoot'; g.rotation.z = u.clown.visible ? Math.sin(t * 16) * 0.12 : 0; }
      if (u.flip) { sx = e.vx < 0 ? -1 : 1; g.position.y += Math.sin(t * 4 + e.id) * 0.02; if (d) { sy = Math.max(0.12, Math.cos(Math.min(1.45, d * 9))); g.position.y -= r * (1 - sy) * 0.8; } if (d > 0.35) g.position.y -= (d - 0.35) * 1.6; if (u.gold) u.gold.material.color.setRGB(1.12, 0.92 + 0.12 * Math.sin(t * 6), 0.5); } else if (d) k *= Math.max(0.001, 1 - d * (e.type === 'balloon' ? 12 : 3));
      if (u.fire) u.fire.material.opacity = 0.55 + 0.2 * Math.sin(t * 13 + e.id) * Math.sin(t * 7.3); if (u.fly) { sx = Math.sign(e.vx) || 1; sy = 1 + 0.22 * Math.sin(t * 9); g.rotation.z = 0.06 * Math.sin(t * 3); } if (u.tumble) g.rotation.z = t * 0.35 * (e.id % 2 ? 1 : -1) + e.id; if (u.pulse) { const q = Math.sin(t * 4 + e.id); sy = 1 + q * 0.1; sx = 1 - q * 0.07; } if (u.sway) { g.position.x += Math.sin(t * 2.3 + e.id) * 0.03; g.rotation.z = Math.sin(t * 1.7 + e.id) * 0.07; } if (e.type === 'balloon') g.rotation.z = Math.sin(t * 2 + e.id) * 0.1;
      g.scale.set(r * k * sx, r * k * sy, 1);
    }
    for (const [id, g] of this.map) if (!seen.has(id)) { s.remove(g); g.traverse((o) => o.material?.dispose()); this.map.delete(id); }
    for (const [w, g, k] of this.wells) { v.M(w.x, w.y, w.z, g.position); g.scale.setScalar(0.5 + w.m * 0.032); k.rotation.z = t * 0.5; }
    this.waves.forEach((w, i) => { w.position.x = Math.sin(t * 1.2 + i * 2) * 0.12; });
    if (this.sock) { const w = clamp(sim.wind / 7, -1, 1), a = Math.min(1, Math.abs(w) * 1.6); this.sock.scale.set(w < 0 ? -1 : 1, 1, 1); this.sock.rotation.z = (w < 0 ? 1 : -1) * 1.2 * (1 - a) + Math.sin(t * 11) * 0.05 * (0.3 + a); }
  }
}
