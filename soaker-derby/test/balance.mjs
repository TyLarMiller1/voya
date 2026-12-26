// node test/balance.mjs [booth...] : seconds to win for a shaky, a decent and a sharp shooter on every booth with every gun.
import { LEVELS as ALL, find } from '../web/js/levels.js'; import { GUNS } from '../web/js/data.js'; import { run } from './pilot.js';
const LEVELS = process.argv.length > 2 ? process.argv.slice(2).map(find) : ALL;
const avg = (f) => { let a = 0, n = 5; for (let i = 1; i <= n; i++) a += f(i * 101); return a / n; };
console.log('booth'.padEnd(9), 'bot', ...['0.35', '0.6', '0.85'].map((s) => ('brass ' + s).padStart(11)), 'acc.6', ...GUNS.slice(1).map((g) => (g.id + ' .6').padStart(10)));
for (const L of LEVELS) console.log(L.id.padEnd(9), L.pace, ...[0.35, 0.6, 0.85].map((k) => avg((s) => run(L.id, 'brass', k, s).t).toFixed(0).padStart(11)), avg((s) => run(L.id, 'brass', 0.6, s).accuracy).toFixed(2), ...GUNS.slice(1).map((g) => avg((s) => run(L.id, g.id, 0.6, s).t).toFixed(0).padStart(10)));
