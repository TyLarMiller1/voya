// The fairground band: a bouncy tune over drums, bass and an off-beat organ. Two tunes, three grooves and four lead
// instruments make each booth sound its own. Everything is worked out from the tables below; sound.js keeps the clock.

// One bar a string, eight eighths. 1 to 7 are the notes of the scale, 8 is 1 an octave up. - holds, 0 rests.
const TUNES = {
  strut: {
    A: { ch: ['1', '1', '4', '5', '1', '6', '4 5', '1'], mel: ['5 3 5 8 - 5 3 5', '8 - 9 8 10 - 8 -', '6 4 6 8 - 6 8 9', '9 - 7 5 7 - 0 0', '5 3 5 8 - 5 3 5', '10 - 9 8 6 - 8 -', '4 6 8 6 5 7 9 7', '8 - 8 - 8 - 0 0'] },
    B: { ch: ['4', '1', '5', '1', '4', '1', '2 5', '5'], mel: ['11 - 10 8 6 - 8 -', '10 - 8 5 3 - 5 -', '9 - 7 9 - 7 5 7', '8 5 3 5 8 - 0 0', '11 - 10 8 6 - 8 -', '10 - 8 5 10 - 8 -', '9 9 0 9 9 0 7 9', '9 - 10 - 11 - 7 -'] },
    C: { ch: ['1', '4', '1', '5', '1', '4', '1 5', '1'], mel: ['0 8 0 8 0 0 5 8', '0 8 0 8 0 0 6 8', '0 8 0 8 0 0 5 8', '0 7 0 7 0 0 5 7', '0 8 0 10 0 0 8 10', '0 11 0 11 0 0 10 8', '10 0 8 0 9 0 7 0', '8 0 5 0 8 - 0 0'] },
  },
  skip: {
    A: { ch: ['1', '5', '6', '4', '1', '5', '4 5', '1'], mel: ['3 3 0 3 5 - 3 -', '2 2 0 2 5 - 2 -', '1 1 0 3 6 - 5 3', '4 - 4 5 6 - 8 -', '10 10 0 8 5 - 8 -', '9 9 0 7 5 - 7 -', '8 6 4 6 7 5 7 9', '8 - 5 - 8 - 0 0'] },
    B: { ch: ['6', '4', '1', '5', '6', '4', '5', '5'], mel: ['8 - 8 10 - 8 6 -', '8 - 8 11 - 10 8 -', '10 9 8 5 - 8 10 -', '9 - 7 - 5 - 0 0', '8 - 8 10 - 8 6 -', '8 - 8 11 - 10 8 -', '9 0 9 0 9 10 9 8', '7 - 8 - 9 - 5 -'] },
    C: { ch: ['4', '5', '1', '6', '4', '5', '1', '1'], mel: ['6 0 8 0 6 8 0 6', '7 0 9 0 7 9 0 7', '8 0 10 0 8 10 0 8', '8 0 10 0 8 6 0 0', '6 0 8 0 6 8 0 6', '7 0 9 0 7 9 0 7', '8 5 3 5 8 5 3 5', '8 - 0 0 8 - 0 0'] },
  },
};
const FORM = 'AABACBA', BARS = FORM.length * 8; // about a minute and a half before it comes round again

/** bpm, key (semitones from C), minor, tune, groove (swing | stomp | disco), lead (pipe | brass | bell | chip) */
const BAND = {
  fair: [138, 0, 0, 'strut', 'swing', 'pipe'], derby: [144, 2, 0, 'strut', 'stomp', 'brass'], pond: [132, 5, 0, 'skip', 'swing', 'bell'], cans: [140, -3, 0, 'skip', 'stomp', 'pipe'], pier: [146, 2, 1, 'strut', 'stomp', 'brass'], cake: [150, 5, 0, 'skip', 'disco', 'bell'], gopher: [148, -5, 0, 'strut', 'stomp', 'pipe'],
  haunt: [134, -3, 1, 'skip', 'swing', 'pipe'], bear: [130, 0, 0, 'strut', 'swing', 'bell'], mill: [140, 4, 0, 'skip', 'swing', 'pipe'], ice: [136, 5, 0, 'strut', 'disco', 'bell'], fiesta: [146, 0, 0, 'skip', 'stomp', 'brass'], jungle: [142, -3, 1, 'skip', 'stomp', 'bell'],
  orbit: [128, 3, 0, 'skip', 'disco', 'chip'], pirate: [150, 2, 1, 'strut', 'swing', 'brass'], train: [156, -5, 0, 'strut', 'stomp', 'pipe'], pharaoh: [134, -1, 1, 'strut', 'disco', 'brass'], reef: [134, 3, 0, 'skip', 'swing', 'bell'], volcano: [154, -3, 1, 'strut', 'disco', 'brass'],
  clock: [140, 0, 1, 'skip', 'stomp', 'bell'], ufo: [136, 5, 1, 'strut', 'disco', 'chip'], neon: [150, 2, 0, 'skip', 'disco', 'chip'], mirror: [146, -3, 0, 'strut', 'swing', 'pipe'], void: [130, 2, 1, 'skip', 'disco', 'chip'], grand: [152, 5, 0, 'strut', 'disco', 'brass'],
};
export const band = (id) => BAND[id] || BAND.fair;

const MAJ = [0, 2, 4, 5, 7, 9, 11], MIN = [0, 2, 3, 5, 7, 8, 10], mod = (a, n) => ((a % n) + n) % n;
/** Scale note (1 = home) to semitones. In a minor key the 7 is sharpened over the 5 chord, as a band would. */
export function semis(n, minor, dom) { const i = n - 1, k = mod(i, 7); return (minor ? MIN : MAJ)[k] + 12 * Math.floor(i / 7) + (minor && dom && k === 6 ? 1 : 0); }

/** Everything that starts on one eighth: { lead, len, third, chord, bass, kick, snare, hat, clap, crash, shake }. Pure, so it can be tested. */
export function at(id, step) {
  const [, , minor, tune, groove] = band(id), bar = Math.floor(step / 8) % BARS, e = step % 8, sec = Math.floor(bar / 8), S = TUNES[tune][FORM[sec]], b = bar % 8, chs = S.ch[b].split(' '), c = +chs[chs.length > 1 && e >= 4 ? 1 : 0], dom = c === 5, m = S.mel[b].split(' '), o = {};
  if (m[e] !== '-' && m[e] !== '0') { let n = 1; while (m[e + n] === '-') n++; o.len = n; o.lead = semis(+m[e], minor, dom); if (FORM[sec] === 'B' || sec === 1 || sec === 6) o.third = semis(+m[e] - 2, minor, dom); }
  const tri = [c, c + 2, c + 4].map((k) => semis(k > 5 ? k - 7 : k, minor, dom)), root = semis(c, minor, dom) - 24, fifth = semis(c + 4, minor, dom) - 24 - (c > 3 ? 12 : 0), fill = b === 7, soft = FORM[sec] === 'C';
  if (groove === 'swing') { if (e % 4 === 2) o.chord = tri; if (e === 7 && !soft) o.chord = tri; if (e === 0) o.bass = root; if (e === 4) o.bass = chs.length > 1 ? root : fifth; if (e === 6 && fill) o.bass = root + 2; o.kick = e === 0 || e === 4; o.snare = e === 2 || e === 6; o.hat = e % 2 ? 0.5 : 1; }
  else if (groove === 'stomp') { if (e % 2) o.chord = tri; if (e % 2 === 0) o.bass = e === 4 && chs.length < 2 ? fifth : root; o.kick = e === 0 || e === 4 || e === 5; o.snare = e === 2 || e === 6; o.hat = e % 2 ? 1 : 0.4; }
  else { if (e === 1 || e === 3 || e === 6) o.chord = tri; o.bass = e % 2 ? root + 12 : root; o.kick = e % 2 === 0; o.snare = e === 2 || e === 6; o.hat = e % 2 ? 1 : 0.3; }
  if (soft) { o.clap = e === 2 || e === 6; o.shake = 1; if (b < 4 && e !== 0) o.kick = false; }
  if (fill && e >= 5) { o.snare = 1; o.kick = false; } // a roll into the next part
  if (b === 0 && e === 0 && sec > 0) o.crash = 1;
  return o;
}
export { BARS };
