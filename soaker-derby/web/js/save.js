// The player's tickets, prizes and stars. Kept in this browser, and on claude.ai also in the player's private
// document so the phone and the computer share one save. Everything only ever grows, so two saves merge safely.
import { GUNS, HATS } from './data.js';
import { LEVELS } from './levels.js';
const KEY = 'soaker-derby.v1';
const fresh = () => ({ name: '', color: Math.floor(Math.random() * 8), hat: 'none', gun: 'brass', earned: 0, own: ['brass', 'none'], stars: {}, open: [], v: 2, music: true, sfx: true, diff: 'normal', seen: false, told: [] });
export let me = fresh();
let cloud = null, last = '';
const ids = new Set([...GUNS, ...HATS].map((x) => x.id));
/** The ladder when there were ten booths. Saves from then keep every booth they had opened. */
const OLD = ['fair', 'pond', 'pier', 'haunt', 'orbit', 'volcano', 'void', 'reef', 'mirror', 'grand'];
function merge(a, b) {
  if (!b || typeof b !== 'object') return a;
  a.earned = Math.max(a.earned, Number(b.earned) || 0); a.own = [...new Set([...a.own, ...(Array.isArray(b.own) ? b.own : [])])].filter((i) => ids.has(i));
  // stars of booths this version does not know are kept too: the other device may already have them
  for (const id of Object.keys(b.stars || {}).filter((k) => /^[a-z][a-z0-9]{0,15}$/.test(k)).slice(0, 2500)) { const s = b.stars[id]; if (Array.isArray(s)) a.stars[id] = [0, 1, 2].map((i) => (a.stars[id]?.[i] || s[i] ? 1 : 0)); }
  a.open = [...new Set([...(a.open || []), ...(Array.isArray(b.open) ? b.open.map(String).slice(0, 200) : [])])];
  if (!(b.v >= 2)) OLD.forEach((id, i) => { if (i && a.stars[OLD[i - 1]]?.[0] && !a.open.includes(id)) a.open.push(id); });
  a.told = [...new Set([...a.told, ...(Array.isArray(b.told) ? b.told : [])])].filter((i) => ids.has(i));
  a.seen = a.seen || !!b.seen; return a;
}
export function load() { try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) { me = merge({ ...fresh(), ...s, own: ['brass', 'none'], stars: {}, told: [], open: [], v: 2 }, s); if (!me.own.includes(me.gun)) me.gun = 'brass'; if (!me.own.includes(me.hat)) me.hat = 'none'; } } catch { /* private window: play on without it */ } return me; }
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
/** Booth i of the ladder: opened by the booth before it, or by the one before that, so nobody gets stuck. */
export const unlocked = (i) => i < 1 || !!LEVELS[i].open || [LEVELS[i], LEVELS[i - 1], LEVELS[i - 2]].some((l) => me.stars[l?.id]?.[0]) || me.open.includes(LEVELS[i].id);
export const starCount = () => Object.values(me.stars).flat().filter(Boolean).length;
