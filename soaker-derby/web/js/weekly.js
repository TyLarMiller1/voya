// A new travelling booth rolls in every Monday and stays. Nobody has to make it: the week's number picks a place, a rule
// from another booth and a twist, so everyone everywhere gets the same one, and friends can race it together.

const DAY = 86400000, START = Date.UTC(2026, 11, 14); // the Monday before the first one
export const WEEKLY = /^w[1-9]\d{0,3}$/;
/** How many have arrived. Week 1 began on 21 December 2026. */
export const weekOf = (now) => Math.max(1, Math.min(2000, Math.floor((now - START) / (7 * DAY))));
/** Days until the next one, never less than 1. */
export const daysLeft = (now) => Math.max(1, Math.ceil((START + (weekOf(now) + 1) * 7 * DAY - now) / DAY));

const S = Math.sin, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** What a twist changes. pace: how much longer the bots take. */
const TWISTS = [
  { id: 'gusty', word: 'Gusty', tip: 'Wind pushes your water, so watch the windsock.', pace: 1.1, over: { sock: true }, tick: (s, tt) => { s.wind = clamp(tt / 4, 0, 1) * 4.6 * (S(tt * 0.5 + s.k0) + 0.4 * S(tt * 1.3)); } },
  { id: 'night', word: 'Midnight', tip: 'The lights are out, and your aim is your flashlight.', pace: 1.08, over: { dark: true } },
  { id: 'floaty', word: 'Floating', tip: 'No gravity: water drifts, so aim ahead of whatever moves.', pace: 1.25, over: { g: 0, vmul: 0.55, blobs: true } },
  { id: 'fast', word: 'Double-Time', tip: 'Everything here moves faster.', pace: 1.08, over: {}, setup: (s) => { s.hustle = 1.4; } },
  { id: 'tiny', word: 'Pint-Size', tip: 'Everything you aim at is smaller.', pace: 1.12, over: { size: 0.84 } },
  { id: 'wobbly', word: 'Wobbly', tip: 'The counter rocks, and your aim rocks with it.', pace: 1.1, over: {}, tick: (s, tt) => { const k = clamp(tt / 5, 0, 1); s.rollX = k * 0.26 * S(tt * 0.8); s.rollY = k * 0.16 * S(tt * 1.25 + 1); } },
];

/**
 * The booths the mix draws from. Never change a line that is in use: the booths people already raced would turn into
 * others. To bring new booths into the mix, add a line with a later first week and the longer list.
 */
const MIX = [
  [1, 'derby fair pond cans pier cake gopher haunt bear mill ice fiesta jungle orbit pirate train pharaoh reef volcano clock ufo neon mirror void grand'],
];

const made = {}, weeks = []; // weeks: which rule and twist each week got
const rulesOf = (n, all) => MIX.filter((m) => m[0] <= n).pop()[1].split(' ').map((id) => all.find((l) => l.id === id));
/** The twist this rule has worn least, and of those the one nobody has seen for longest. */
function twist(n, all) {
  for (let w = weeks.length + 1; w <= n; w++) {
    const rules = rulesOf(w, all).filter((l) => !l.knock), base = rules[(w * 7 + 4) % rules.length], worn = (t) => weeks.filter((q) => q.base === base && q.tw === t).length, last = (t) => weeks.map((q) => q.tw).lastIndexOf(t);
    weeks.push({ base, tw: TWISTS.filter((t) => !(base.keep || []).includes(t.id)).sort((a, b) => worn(a) - worn(b) || last(a) - last(b))[0] });
  }
  return weeks[n - 1];
}
export function weekly(n, all) {
  if (made[n]) return made[n];
  const pool = rulesOf(n, all), { base, tw } = twist(n, all); let at = (n * 11 + 3) % pool.length; if (pool[at] === base) at = (at + 1) % pool.length;
  const look = pool[at];
  return (made[n] = {
    ...base, ...tw.over, id: 'w' + n, rule: base.id, look: look.id, week: n, open: true, racer: look.racer, name: `${tw.word} ${base.kind}`, place: `Travelling booth ${n}, parked at ${look.name}`, tip: `${base.tip} ${tw.tip}`,
    pace: base.pace * tw.pace,
    setup(s) { base.setup.call(base, s); tw.setup?.(s); }, tick(s, dt, tt) { base.tick.call(base, s, dt, tt); tw.tick?.(s, tt); },
  });
}
