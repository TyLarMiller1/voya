// The player's tickets, prizes and stars. Kept in this browser, and on claude.ai also in the player's private
// document so the phone and the computer share one save. Everything only ever grows, so two saves merge safely.
import { GUNS, HATS } from './data.js';
import { LEVELS } from './levels.js';
const KEY = 'soaker-derby.v1';
const fresh = () => ({ name: '', color: Math.floor(Math.random() * 8), hat: 'none', gun: 'brass', earned: 0, own: ['brass', 'none'], stars: {}, music: true, sfx: true, diff: 'normal', seen: false, told: [] });
export let me = fresh();
let cloud = null, last = '';
const ids = new Set([...GUNS, ...HATS].map((x) => x.id));
function merge(a, b) {
  if (!b || typeof b !== 'object') return a;
  a.earned = Math.max(a.earned, Number(b.earned) || 0); a.own = [...new Set([...a.own, ...(Array.isArray(b.own) ? b.own : [])])].filter((i) => ids.has(i));
  for (const l of LEVELS) { const s = b.stars?.[l.id]; if (Array.isArray(s)) a.stars[l.id] = [0, 1, 2].map((i) => (a.stars[l.id]?.[i] || s[i] ? 1 : 0)); }
  a.told = [...new Set([...a.told, ...(Array.isArray(b.told) ? b.told : [])])].filter((i) => ids.has(i));
  a.seen = a.seen || !!b.seen; return a;
}
export function load() { try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) { me = merge({ ...fresh(), ...s, own: ['brass', 'none'], stars: {}, told: [] }, s); if (!me.own.includes(me.gun)) me.gun = 'brass'; if (!me.own.includes(me.hat)) me.hat = 'none'; } } catch { /* private window: play on without it */ } return me; }
export function save() { const t = JSON.stringify(me); try { localStorage.setItem(KEY, t); } catch { /* same */ } if (cloud && t !== last) { last = t; cloud.set(JSON.parse(t)).catch(() => {}); } }
export async function sync(changed) {
  try {
    const [db, user] = await Promise.all([window.claude?.use?.('db'), window.claude?.use?.('user')]); if (!db || !user) return;
    const doc = db.doc(`data/users/${await user.id()}/save`), s = await doc.get(); if (s.metadata?.fromCache) return;
    const first = !me.seen && !me.name, d = s.exists ? s.data() : null; if (d) { merge(me, d); if (first) for (const k of ['name', 'color', 'hat', 'gun']) if (d[k] !== undefined && (k === 'name' || k === 'color' || me.own.includes(d[k]))) me[k] = d[k]; }
    cloud = doc; save(); changed();
  } catch { /* no cloud save for this viewer */ }
}
export const cost = (id) => [...GUNS, ...HATS].find((x) => x.id === id)?.cost || 0;
export const tickets = () => me.earned - me.own.reduce((a, i) => a + cost(i), 0);
const wanted = () => [...GUNS, ...HATS].filter((x) => !me.own.includes(x.id)).sort((a, b) => a.cost - b.cost);
/** Prizes the player can afford and has not been shown in the prize booth yet. */
export const newPrizes = () => wanted().filter((x) => x.cost <= tickets() && !me.told.includes(x.id));
/** The cheapest prize still out of reach. */
export const nextPrize = () => wanted().find((x) => x.cost > tickets());
/** The player has seen the prize booth: what they can afford now is no longer news. */
export const tell = () => { const n = newPrizes().map((x) => x.id); if (n.length) { me.told.push(...n); save(); } return n; };
export const unlocked = (i) => i === 0 || !!LEVELS[i].open || !!me.stars[LEVELS[i - 1].id]?.[0];
export const starCount = () => Object.values(me.stars).flat().filter(Boolean).length;
