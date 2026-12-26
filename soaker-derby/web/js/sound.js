// All sound is made here: a little calliope, water, bells. Nothing is loaded.
let ac, out, mus, sfx, hiss, hissG, noise, timer, next = 0, beat = 0, tune = null, lastDing = 0;
export const vol = { music: true, sfx: true };
export function unlock() {
  if (ac) { if (ac.state !== 'running') ac.resume().catch(() => {}); return; }
  const A = window.AudioContext || window.webkitAudioContext; if (!A) return; ac = new A(); out = ac.createDynamicsCompressor(); out.connect(ac.destination);
  mus = ac.createGain(); sfx = ac.createGain(); mus.connect(out); sfx.connect(out); levels();
  noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  hiss = ac.createBufferSource(); hiss.buffer = noise; hiss.loop = true; const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = 0.6; hissG = ac.createGain(); hissG.gain.value = 0; hiss.connect(f).connect(hissG).connect(sfx); hiss.start(); timer = setInterval(pump, 60); next = ac.currentTime + 0.1; ac.resume?.().catch(() => {});
}
export function levels() { if (!ac) return; mus.gain.setTargetAtTime(vol.music ? 0.16 : 0, ac.currentTime, 0.05); sfx.gain.setTargetAtTime(vol.sfx ? 0.5 : 0, ac.currentTime, 0.05); }
export function hush(on) { if (ac) on ? ac.suspend() : ac.resume(); }
export function water(on, power = 1) { if (ac) hissG.gain.setTargetAtTime(on ? 0.1 * Math.min(1.8, power) : 0, ac.currentTime, on ? 0.03 : 0.07); }

function note(f, t, len, type = 'triangle', g = 0.3, bus = sfx, to = 0) { const o = ac.createOscillator(), e = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + 0.008); e.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(e).connect(bus); o.start(t); o.stop(t + len + 0.02); }
function puff(t, len, f0, f1, g = 0.4, q = 1) { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), e = ac.createGain(); s.buffer = noise; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len); e.gain.setValueAtTime(g, t); e.gain.exponentialRampToValueAtTime(0.001, t + len); s.connect(f).connect(e).connect(sfx); s.start(t, Math.random()); s.stop(t + len); }
const bell = (t, f, g = 0.25, len = 1.1) => { for (const [k, a] of [[1, 1], [2.76, 0.5], [5.4, 0.25]]) note(f * k, t, len / k ** 0.5, 'sine', g * a); };
const FX = {
  hit: (t, e) => { if (t - lastDing < 0.09) return; lastDing = t; note((e.a > 0.9 ? 1046 : e.a > 0.6 ? 784 : 587) * (1 + 0.5 * (e.heat || 0)), t, 0.12, 'sine', e.a > 0.9 ? 0.2 : 0.11); },
  tick: (t) => { if (t - lastDing < 0.07) return; lastDing = t; note(420, t, 0.06, 'triangle', 0.12); }, splat: (t) => { if (t - lastDing < 0.08) return; lastDing = t; puff(t, 0.08, 900, 400, 0.12); },
  burst: (t) => { puff(t, 0.3, 1800, 260, 0.6); note(150, t, 0.16, 'sine', 0.35, sfx, 60); }, blast: (t) => puff(t, 0.35, 3200, 700, 0.55), pop: (t) => { puff(t, 0.09, 2600, 900, 0.8); [784, 988, 1318].forEach((f, i) => note(f, t + 0.05 + i * 0.07, 0.2, 'triangle', 0.24)); },
  duck: (t, e) => { for (const k of [0, 0.1]) note(e.gold ? 620 : 430, t + k, 0.09, 'sawtooth', 0.15, sfx, 230); bell(t, e.gold ? 1568 : 1046, 0.2, 0.5); }, goose: (t) => { for (const k of [0, 0.16]) note(330, t + k, 0.16, 'sawtooth', 0.25, sfx, 190); }, steam: (t) => { if (t - lastDing < 0.1) return; lastDing = t; puff(t, 0.18, 5200, 7400, 0.16); }, out: (t) => { puff(t, 0.7, 6500, 1500, 0.4); bell(t, 880, 0.15, 0.5); },
  boo: (t) => { for (const f of [220, 233, 330]) note(f * 1.6, t, 1.1, 'sawtooth', 0.09, sfx, f * 0.7); }, laugh: (t) => { for (let i = 0; i < 6; i++) note(520 - i * 45, t + i * 0.09, 0.08, 'square', 0.12, sfx, 330 - i * 30); }, eaten: (t) => { if (t - lastDing < 0.12) return; lastDing = t; note(500, t, 0.14, 'sine', 0.08, sfx, 90); }, dry: (t) => { for (let i = 0; i < 3; i++) puff(t + i * 0.08, 0.05, 700, 300, 0.4); },
  attacked: (t) => { puff(t, 0.6, 1500, 200, 0.9); note(300, t, 0.5, 'sawtooth', 0.18, sfx, 90); }, blocked: (t) => bell(t, 660, 0.3, 0.5), use: (t) => [523, 659, 784, 1046].forEach((f, i) => note(f, t + i * 0.05, 0.16, 'square', 0.1)), sent: (t) => puff(t, 0.4, 500, 3500, 0.4),
  count: (t) => bell(t, 587, 0.35, 0.5), go: (t) => { for (let i = 0; i < 9; i++) bell(t + i * 0.07, 1174, 0.2, 0.35); }, gong: (t) => { for (const f of [98, 147, 233, 311]) note(f, t, 2.4, 'sine', 0.3); puff(t, 0.6, 700, 200, 0.3); }, win: (t) => [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => { note(f, t + i * 0.13, 0.32, 'square', 0.11); note(f / 2, t + i * 0.13, 0.32, 'triangle', 0.25); }), lose: (t) => [392, 370, 349, 294].forEach((f, i) => note(f, t + i * 0.22, 0.3, 'triangle', 0.25)), star: (t, e) => bell(t, [784, 988, 1318][e.i || 0], 0.35, 0.9), ui: (t) => note(660, t, 0.07, 'triangle', 0.18), buy: (t) => { bell(t, 1318, 0.25, 0.4); bell(t + 0.1, 1760, 0.25, 0.7); },
};
export function play(k, e = {}) { if (ac && ac.state === 'running' && FX[k]) FX[k](ac.currentTime, e); }

// A sixteen-bar waltz. Minor booths bend the thirds and sixths; space plays it slow and high.
const MEL = [[7, 4, 7], [12, 0, 7], [5, 2, 5], [11, 0, 7], [4, 5, 7], [9, 12, 9], [7, 11, 14], [12, 0, 0], [16, 14, 12], [9, 0, 12], [14, 12, 11], [7, 0, 11], [12, 7, 4], [9, 5, 9], [7, 5, 2], [0.01, 0, 0]], BASS = [0, 0, 7, 7, 0, 5, 7, 0, 0, 5, 7, 7, 0, 5, 7, 0], MODE = { fair: [150, 0, 0], pond: [138, 5, 0], pier: [156, -2, 1], haunt: [118, -5, 1], orbit: [104, 7, 0], volcano: [172, -3, 1], void: [96, 2, 1], reef: [120, 3, 0], mirror: [180, 0, 0], grand: [164, 2, 0] };
let mode = MODE.fair, hurry = 1;
export function music(id) { mode = MODE[id] || MODE.fair; hurry = 1; tune = id; beat = 0; if (ac) next = Math.max(next, ac.currentTime + 0.05); }
export function rush(k) { hurry = k; }
function pump() {
  if (!tune || ac.state !== 'running') return; if (next < ac.currentTime - 0.5) next = ac.currentTime + 0.05; const [bpm, key, minor] = mode, len = 60 / (bpm * hurry), hz = (n) => 261.63 * 2 ** ((n + key) / 12), bend = (n) => (minor && [4, 9, 16].includes(n) ? n - 1 : n);
  while (next < ac.currentTime + 0.2) { const bar = Math.floor(beat / 3) % 16, b = beat % 3, m = MEL[bar][b], r = BASS[bar]; if (m) { note(hz(bend(Math.round(m)) + 12), next, len * 0.95, 'square', 0.16, mus); note(hz(bend(Math.round(m)) + 24), next, len * 0.7, 'sine', 0.22, mus); } if (b === 0) note(hz(r - 24), next, len * 0.9, 'triangle', 0.6, mus); else for (const n of [0, minor && r !== 7 ? 3 : 4, 7]) note(hz(r + n - 12), next, len * 0.4, 'triangle', 0.2, mus); beat++; next += len; }
}
