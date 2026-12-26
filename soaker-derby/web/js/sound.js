import { at, band } from './music.js';
// All sound is made here: a little fairground band, water, bells. Nothing is loaded.
let ac, out, mus, sfx, hiss, hissG, noise, timer, next = 0, beat = 0, tune = null, lastDing = 0;
export const vol = { music: true, sfx: true };
export function unlock() {
  if (ac) { if (ac.state !== 'running') ac.resume().catch(() => {}); return; }
  const A = window.AudioContext || window.webkitAudioContext; if (!A) return; ac = new A(); out = ac.createDynamicsCompressor(); out.connect(ac.destination);
  mus = ac.createGain(); sfx = ac.createGain(); mus.gain.value = 0; mus.connect(out); sfx.connect(out); levels();
  noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  hiss = ac.createBufferSource(); hiss.buffer = noise; hiss.loop = true; const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = 0.6; hissG = ac.createGain(); hissG.gain.value = 0; hiss.connect(f).connect(hissG).connect(sfx); hiss.start(); timer = setInterval(pump, 60); next = ac.currentTime + 0.1; ac.resume?.().catch(() => {});
}
export function levels() { if (!ac) return; mus.gain.setTargetAtTime(vol.music ? 0.095 : 0, ac.currentTime, 0.05); sfx.gain.setTargetAtTime(vol.sfx ? 0.5 : 0, ac.currentTime, 0.05); }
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
  can: (t) => { bell(t, 392, 0.2, 0.25); note(196, t, 0.12, 'square', 0.12, sfx, 120); puff(t, 0.1, 2400, 900, 0.3); }, cheer: (t) => [784, 988, 1175, 1568].forEach((f, i) => note(f, t + i * 0.06, 0.2, 'triangle', 0.22)), puff: (t) => { puff(t, 0.12, 2200, 700, 0.6); note(880, t + 0.03, 0.14, 'triangle', 0.2); },
  stir: (t) => { note(110, t, 0.35, 'sawtooth', 0.16, sfx, 150); bell(t, 880, 0.18, 0.3); }, growl: (t) => note(82, t, 0.7, 'sawtooth', 0.3, sfx, 58), roar: (t) => { note(120, t, 0.9, 'sawtooth', 0.4, sfx, 55); puff(t, 0.8, 500, 160, 0.7); },
  freeze: (t) => { for (const [i, f] of [1568, 1318, 1046].entries()) bell(t + i * 0.05, f, 0.12, 0.5); }, crack: (t) => { puff(t, 0.12, 4200, 1400, 0.7); for (const [i, f] of [1046, 1568, 2093].entries()) bell(t + 0.03 + i * 0.04, f, 0.16, 0.4); }, boom: (t) => { note(90, t, 0.4, 'sine', 0.4, sfx, 40); puff(t, 0.35, 500, 120, 0.6); },
  turn: (t) => { bell(t, 988, 0.22, 0.5); bell(t + 0.12, 784, 0.22, 0.6); }, tock: (t) => note(1400, t, 0.03, 'square', 0.1, sfx, 900), pad: (t, e) => note([330, 440, 554, 659][e.i] || 440, t, 0.3, 'triangle', 0.35), buzz: (t) => note(140, t, 0.35, 'sawtooth', 0.25, sfx, 110), lost: (t) => note(300, t, 0.9, 'sine', 0.3, sfx, 1400),
  attacked: (t) => { puff(t, 0.6, 1500, 200, 0.9); note(300, t, 0.5, 'sawtooth', 0.18, sfx, 90); }, blocked: (t) => bell(t, 660, 0.3, 0.5), use: (t) => [523, 659, 784, 1046].forEach((f, i) => note(f, t + i * 0.05, 0.16, 'square', 0.1)), sent: (t) => puff(t, 0.4, 500, 3500, 0.4),
  count: (t) => bell(t, 587, 0.35, 0.5), go: (t) => { for (let i = 0; i < 9; i++) bell(t + i * 0.07, 1174, 0.2, 0.35); }, gong: (t) => { for (const f of [98, 147, 233, 311]) note(f, t, 2.4, 'sine', 0.3); puff(t, 0.6, 700, 200, 0.3); }, win: (t) => [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => { note(f, t + i * 0.13, 0.32, 'square', 0.11); note(f / 2, t + i * 0.13, 0.32, 'triangle', 0.25); }), lose: (t) => [392, 370, 349, 294].forEach((f, i) => note(f, t + i * 0.22, 0.3, 'triangle', 0.25)), star: (t, e) => bell(t, [784, 988, 1318][e.i || 0], 0.35, 0.9), ui: (t) => note(660, t, 0.07, 'triangle', 0.18), buy: (t) => { bell(t, 1318, 0.25, 0.4); bell(t + 0.1, 1760, 0.25, 0.7); },
};
export function play(k, e = {}) { if (ac && ac.state === 'running' && FX[k]) FX[k](ac.currentTime, e); }

// The band. What to play on each eighth comes from music.js; here are its instruments and its clock.
let now = band('fair'), hurry = 1, echo, organ, pipe;
export function music(id) { if (id === tune) { hurry = 1; return; } now = band(id); hurry = 1; tune = id; beat = 0; if (ac) next = Math.max(next, ac.currentTime + 0.05); }
export function rush(k) { hurry = k; }
function kit() {
  echo = ac.createDelay(1); const fb = ac.createGain(), w = ac.createGain(); echo.delayTime.value = 0.21; fb.gain.value = 0.28; w.gain.value = 0.3; echo.connect(fb).connect(echo); echo.connect(w).connect(mus);
  const wave = (a) => ac.createPeriodicWave(new Float32Array(a.length), new Float32Array(a)); organ = wave([0, 1, 0.55, 0.3, 0.32, 0, 0.12, 0, 0.14]); pipe = wave([0, 1, 0.32, 0.22, 0.07, 0.05]);
}
function voice(f, t, len, { wave, type, g, a = 0.006, cut = 0, open = 0, q = 0.7, hold = 0.6, vib = 0, wet = 0 }) {
  const o = ac.createOscillator(), e = ac.createGain(), end = t + len; if (wave) o.setPeriodicWave(wave); else o.type = type; o.frequency.setValueAtTime(f, t); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.setTargetAtTime(g * hold, t + a, 0.09); e.gain.setTargetAtTime(0, Math.max(t + a, end - 0.03), 0.022);
  if (vib && len > 0.25) { const l = ac.createOscillator(), d = ac.createGain(); l.frequency.value = 5.8; d.gain.setValueAtTime(0, t); d.gain.linearRampToValueAtTime(f * vib, t + 0.25); l.connect(d).connect(o.frequency); l.start(t); l.stop(end + 0.15); }
  let s = o; if (cut) { const c = ac.createBiquadFilter(); c.type = 'lowpass'; c.Q.value = q; c.frequency.setValueAtTime(cut + open, t); c.frequency.setTargetAtTime(cut, t, 0.08); o.connect(c); s = c; } s.connect(e).connect(mus); if (wet) e.connect(echo); o.start(t); o.stop(end + 0.15);
}
function tap(t, len, type, f, g, q = 0.8) { const s = ac.createBufferSource(), c = ac.createBiquadFilter(), e = ac.createGain(); s.buffer = noise; c.type = type; c.frequency.value = f; c.Q.value = q; e.gain.setValueAtTime(g, t); e.gain.exponentialRampToValueAtTime(0.001, t + len); s.connect(c).connect(e).connect(mus); s.start(t, Math.random() * 1.5); s.stop(t + len + 0.01); }
const LEAD = {
  pipe: (f, t, l) => { voice(f, t, l * 0.92, { wave: pipe, g: 0.5, a: 0.014, hold: 0.8, vib: 0.007, wet: 1 }); voice(f * 2, t, l * 0.8, { type: 'sine', g: 0.13, hold: 0.5 }); tap(t, 0.04, 'bandpass', 3200, 0.1); },
  brass: (f, t, l) => { for (const d of [0.997, 1.003]) voice(f * d, t, l * 0.88, { type: 'sawtooth', g: 0.2, a: 0.016, cut: 1500, open: 2600, hold: 0.75, vib: 0.005, wet: 1 }); },
  bell: (f, t) => { voice(f, t, 0.34, { type: 'sine', g: 0.62, a: 0.003, hold: 0.12, wet: 1 }); voice(f * 4, t, 0.1, { type: 'sine', g: 0.2, a: 0.002, hold: 0.05 }); voice(f * 2, t, 0.2, { type: 'triangle', g: 0.13, a: 0.003, hold: 0.1 }); },
  chip: (f, t, l) => { voice(f, t, l * 0.85, { type: 'square', g: 0.2, a: 0.004, cut: 3400, hold: 0.6, vib: 0.008, wet: 1 }); voice(f * 1.005, t, l * 0.85, { type: 'triangle', g: 0.3, hold: 0.6 }); },
};
function strike(o, t, eighth) {
  const [, key, , , groove, lead] = now, hz = (n) => 261.63 * 2 ** ((n + key) / 12), up = lead === 'bell' || lead === 'pipe' ? 12 : 0;
  if (o.lead !== undefined) { LEAD[lead](hz(o.lead + up), t, eighth * o.len); if (o.third !== undefined) voice(hz(o.third + up), t, eighth * o.len * 0.85, { wave: pipe, g: 0.17, hold: 0.7 }); }
  if (o.chord) for (const n of o.chord) voice(hz(n), t, eighth * 0.55, { wave: organ, g: 0.125, hold: 0.7, cut: 2600 });
  if (o.bass !== undefined) { voice(hz(o.bass), t, eighth * (groove === 'swing' ? 1.5 : 0.8), { type: 'triangle', g: 0.72, a: 0.005, hold: 0.55 }); voice(hz(o.bass), t, eighth * 0.7, { type: 'sawtooth', g: 0.2, cut: 420, open: 700, hold: 0.4 }); }
  if (o.kick) { note(150, t, 0.17, 'sine', 0.85, mus, 48); tap(t, 0.012, 'highpass', 2000, 0.16); }
  if (o.snare) { tap(t, 0.13, 'bandpass', 2100, 0.6, 0.6); note(210, t, 0.08, 'triangle', 0.26, mus, 150); }
  if (o.clap) for (const d of [0, 0.012, 0.026]) tap(t + d, d ? 0.1 : 0.02, 'bandpass', 1500, 0.42, 1.3);
  if (o.hat) tap(t, o.hat === 1 && groove === 'disco' ? 0.09 : 0.035, 'highpass', 8200, 0.2 * o.hat);
  if (o.shake) for (const d of [0, 0.5]) tap(t + d * eighth, 0.03, 'highpass', 6500, d ? 0.07 : 0.11);
  if (o.crash) tap(t, 0.9, 'highpass', 5200, 0.24);
}
function pump() {
  if (!tune || ac.state !== 'running') return; if (!echo) kit(); if (next < ac.currentTime - 0.5) next = ac.currentTime + 0.05; const eighth = 30 / (now[0] * hurry), late = now[4] === 'swing' ? 0.24 : now[4] === 'stomp' ? 0.08 : 0;
  while (next < ac.currentTime + 0.2) { strike(at(tune, beat), next + (beat % 2 ? eighth * late : 0), eighth); beat++; next += eighth; }
}
