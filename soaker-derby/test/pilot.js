// A stand-in for a person: sees the board late, leads the target roughly, and their hand wanders.
import { Sim, D } from '../web/js/sim.js';
export function pilot(sim, { skill = 0.7, seed = 7 } = {}) {
  let sx = 0, sy = 0, hist = [], n = seed; const r = () => { n = (n * 16807) % 2147483647; return n / 2147483647 - 0.5; };
  const err = 0.75 * (1 - skill) + 0.04, lag = 0.1 + 0.25 * (1 - skill);
  let focus = null, hold = 0, wrongs = new Set();
  return (dt) => {
    sx += (-sx * 2.2 * dt) + r() * err * Math.sqrt(dt) * 7; sy += (-sy * 2.2 * dt) + r() * err * Math.sqrt(dt) * 7;
    const live = (t) => sim.ents.filter((e) => e.type === t && !e.down && !e.off);
    let e = null; const T = D / (sim.G.speed * sim.vmul);
    const b = live('balloon')[0];
    const L = sim.L, id = L.rule, pick = L.want(sim);
    if (b && b.y > 0 && b.y < 2.2 && skill > 0.5 && !sim.held && id !== 'volcano' && !(id === 'bear' && !pick)) e = b;
    else if (id === 'mirror') { if (sim.v.ph !== 'shoot') wrongs.clear(); const m = live('mirror'); if (sim.v.ph === 'shoot' && (sim.v.guess ??= Math.random() < skill)) e = m.find((q) => q.real); else { for (const q of m) if (q.laugh) wrongs.add(q); e = m.find((q) => !wrongs.has(q)); } if (sim.v.ph === 'show') sim.v.guess = undefined; }
    else if (id === 'fair' || !pick || pick.type === 'target') e = pick; // one thing to follow
    else { if (!focus || focus.down || focus.off || focus.gone || focus.full || focus.hp <= 0 || sim.t > hold || (id !== 'cans' && id !== 'cake' && id !== 'gopher' && id !== 'pond' && id !== 'train' && pick !== focus)) { focus = pick; hold = sim.t + 1.4; } e = focus; } // many: stick with one a moment
    hist.push({ t: sim.t, id: e?.id, x: e?.x, y: e?.y }); while (hist.length > 2 && hist[1].t < sim.t - lag) hist.shift();
    const h = hist[0], now = hist[hist.length - 1];
    if (!e || h.id !== e.id || h.x == null) return { x: sim.aim.x, y: sim.aim.y, fire: false };
    const vx = (now.x - h.x) / Math.max(0.05, now.t - h.t), vy = (now.y - h.y) / Math.max(0.05, now.t - h.t), lead = (T + lag) * (0.5 + 0.5 * skill);
    let ax = h.x + vx * lead, ay = h.y + vy * lead;
    ax -= 0.5 * sim.wind * T * T * (0.4 + 0.6 * skill); if (sim.L.comp < 1) ay += 0.5 * sim.g * T * T * (1 - sim.L.comp) * (0.6 + 0.4 * skill);
    if (sim.wells) { const w = sim.wells[0]; const dx = w.x - ax * 0.7, dy = w.y - (-1.1 + (ay + 1.1) * 0.7), q = Math.hypot(dx, dy) + 0.35; ax -= skill * 0.75 * dx / q / q * 0.55; ay -= skill * 0.75 * dy / q / q * 0.55; }
    ax -= (sim.kick.x + sim.rollX) * skill; ay -= (sim.kick.y + sim.rollY) * skill;
    const lined = Math.hypot(sim.aim.x - ax, sim.aim.y - ay) < 0.35, pump = sim.G.pump ? (sim.pump < 0.95 || !lined) && sim.burst <= 0 : sim.tank > 0.05 && !sim.dry;
    return { x: ax + sx, y: ay + sy, fire: ['show', 'swap', 'stir', 'wake'].includes(sim.v.ph) ? false : pump };
  };
}
export function run(lv, gunId, skill, seed, max = 150) {
  const s = new Sim({ lv, seed, gunId }), p = pilot(s, { skill, seed: seed + 3 });
  while (s.p < 1 && s.t < max) { s.step(1 / 60, p(1 / 60)); if (s.held) s.use(); s.ev.length = 0; }
  return s;
}
