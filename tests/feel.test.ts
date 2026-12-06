import { describe, expect, it } from 'vitest';
import { DEFAULT_KEYS, FIXED_KEYS, RESERVED_KEYS, primaryKey, resolveKeyMap } from '../src/core/Settings';
import { synthFootstep, synthReverbIR } from '../src/audio/placeholderAudio';
import { Biquad, kLoudness } from '../src/audio/dsp';

describe('resolveKeyMap (key rebinding)', () => {
  it('defaults match the Controls table, arrows move, Esc/Tab fixed', () => {
    const m = resolveKeyMap({});
    expect(m.KeyW).toBe('forward');
    expect(m.ArrowUp).toBe('forward');
    expect(m.KeyS).toBe('back');
    expect(m.KeyA).toBe('left');
    expect(m.KeyD).toBe('right');
    expect(m.ShiftLeft).toBe('run');
    expect(m.ShiftRight).toBe('run');
    expect(m.KeyC).toBe('crouch');
    expect(m.KeyE).toBe('interact');
    expect(m.KeyF).toBe('phone');
    expect(m.KeyQ).toBe('suit');
    expect(m.Tab).toBe('objective');
    expect(m.Escape).toBe('pause');
    expect(resolveKeyMap(null)).toEqual(m);
  });

  it('an override replaces the primary key and keeps the alternates', () => {
    const m = resolveKeyMap({ forward: 'KeyZ', run: 'KeyR' });
    expect(m.KeyZ).toBe('forward');
    expect(m.KeyW).toBeUndefined();
    expect(m.ArrowUp).toBe('forward');
    expect(m.KeyR).toBe('run');
    expect(m.ShiftLeft).toBeUndefined();
    expect(m.ShiftRight).toBe('run');
  });

  it('the overriding key is taken from its default owner', () => {
    // AZERTY-ish: Q moves left, so the suit needs another key
    const m = resolveKeyMap({ left: 'KeyQ', suit: 'KeyG' });
    expect(m.KeyQ).toBe('left');
    expect(m.KeyA).toBeUndefined();
    expect(m.KeyG).toBe('suit');
    // binding interact to E's neighbour W steals W from forward (arrow still moves)
    const n = resolveKeyMap({ interact: 'KeyW' });
    expect(n.KeyW).toBe('interact');
    expect(n.KeyE).toBeUndefined();
    expect(n.ArrowUp).toBe('forward');
  });

  it('Escape and Tab can never be bound; junk is ignored', () => {
    const m = resolveKeyMap({ interact: 'Escape', forward: 'Tab', crouch: '', phone: 42 as unknown as string });
    expect(m.Escape).toBe('pause');
    expect(m.Tab).toBe('objective');
    expect(m.KeyE).toBe('interact');
    expect(m.KeyW).toBe('forward');
    expect(m.KeyC).toBe('crouch');
    expect(m.KeyF).toBe('phone');
  });

  it('an objective override is added beside Tab', () => {
    const m = resolveKeyMap({ objective: 'KeyO' });
    expect(m.KeyO).toBe('objective');
    expect(m.Tab).toBe('objective');
  });

  it('two overrides on one key: the first keeps it, the other falls back to its default', () => {
    const m = resolveKeyMap({ interact: 'KeyX', phone: 'KeyX' });
    expect(m.KeyX).toBe('interact');
    expect(m.KeyF).toBe('phone');
  });

  it('swapping two keys works both ways', () => {
    const m = resolveKeyMap({ interact: 'KeyF', phone: 'KeyE' });
    expect(m.KeyF).toBe('interact');
    expect(m.KeyE).toBe('phone');
  });

  it('primaryKey reports the key doing each job', () => {
    expect(primaryKey({}, 'crouch')).toBe('KeyC');
    expect(primaryKey({ crouch: 'ControlLeft' }, 'crouch')).toBe('ControlLeft');
    expect(primaryKey({ interact: 'KeyW' }, 'forward')).toBe('ArrowUp');
    for (const a of Object.keys(DEFAULT_KEYS) as (keyof typeof DEFAULT_KEYS)[]) expect(primaryKey(null, a)).toBe(DEFAULT_KEYS[a][0]);
  });

  it('fixed keys (Esc, Tab) are reserved: never bindable, always mapped to their action', () => {
    for (const code of Object.keys(FIXED_KEYS)) expect(RESERVED_KEYS.has(code)).toBe(true);
    const m = resolveKeyMap({ forward: 'Backquote', back: 'Escape' });
    expect(m.Backquote).toBeUndefined();
    expect(m.KeyW).toBe('forward');
    expect(m.Escape).toBe('pause');
    expect(m.Tab).toBe('objective');
  });
});

describe('synthReverbIR', () => {
  const sr = 44100;
  const schroederRT60 = (x: Float32Array): number => {
    const e = new Float64Array(x.length);
    let acc = 0;
    for (let i = x.length - 1; i >= 0; i--) e[i] = acc += x[i] * x[i];
    const at = (db: number): number => {
      for (let i = 0; i < x.length; i++) if (10 * Math.log10(e[i] / e[0]) <= db) return i / sr;
      return x.length / sr;
    };
    return (at(-25) - at(-5)) * 3; // T20 extrapolated to 60 dB
  };

  for (const rt60 of [0.6, 0.9, 1.6]) {
    it(`unit energy per channel, decorrelated, decays to -60 dB in ~${rt60} s`, () => {
      const [l, r] = synthReverbIR(sr, { rt60 });
      let el = 0, er = 0, lr = 0;
      for (let i = 0; i < l.length; i++) {
        el += l[i] * l[i];
        er += r[i] * r[i];
        lr += l[i] * r[i];
      }
      expect(el).toBeCloseTo(1, 3);
      expect(er).toBeCloseTo(1, 3);
      expect(Math.abs(lr)).toBeLessThan(0.2);
      const est = schroederRT60(l);
      expect(est).toBeGreaterThan(rt60 * 0.75);
      expect(est).toBeLessThan(rt60 * 1.2);
    });
  }

  it('is rolled off above ~4 kHz and has no pre-delay baked in', () => {
    const [l] = synthReverbIR(sr, { rt60: 0.9 });
    // band energy by Goertzel-free DFT probes over the first 0.2 s
    const band = (f: number): number => {
      let re = 0, im = 0;
      const n = Math.floor(0.2 * sr);
      for (let i = 0; i < n; i++) {
        re += l[i] * Math.cos((2 * Math.PI * f * i) / sr);
        im += l[i] * Math.sin((2 * Math.PI * f * i) / sr);
      }
      return re * re + im * im;
    };
    const avg = (fs: number[]): number => fs.reduce((s, f) => s + band(f), 0) / fs.length;
    const mid = avg([800, 1000, 1300, 1700, 2100]);
    const high = avg([8000, 9000, 10000, 11000, 12000]);
    expect(10 * Math.log10(high / mid)).toBeLessThan(-12);
    // something within the first 10 ms (the caller's DelayNode adds the 12 ms pre-delay)
    let early = 0;
    for (let i = 0; i < Math.floor(0.01 * sr); i++) early += l[i] * l[i];
    expect(early).toBeGreaterThan(0);
  });
});

describe('footstep synth (round 3 levels)', () => {
  const sr = 44100;
  const crest = (x: Float32Array): number => {
    let pk = 0, e = 0;
    for (const v of x) {
      pk = Math.max(pk, Math.abs(v));
      e += v * v;
    }
    return 20 * Math.log10(pk) - 10 * Math.log10(e / (0.1 * sr));
  };
  it('concrete is no longer all click: crest under 14 dB, still distinct from wood', () => {
    let c = 0;
    for (let k = 1; k <= 8; k++) c += crest(synthFootstep('concrete', sr, k)) / 8;
    expect(c).toBeLessThan(14);
    expect(synthFootstep('concrete', sr, 1).length).not.toBe(synthFootstep('wood', sr, 1).length);
  });
  it('tile: as loud as a concrete walk, brighter, with less heel under it, and every tile a little different', () => {
    const meanM = (s: 'concrete' | 'tile') => {
      let m = 0;
      for (let k = 1; k <= 8; k++) m += kLoudness(synthFootstep(s, sr, k), sr).M / 8;
      return m;
    };
    expect(Math.abs(meanM('tile') - meanM('concrete'))).toBeLessThan(0.3);
    const bandDb = (x: Float32Array, kind: 'lowpass' | 'highpass', f: number) => {
      const a = new Biquad(kind, sr, f, 0.7), b = new Biquad(kind, sr, f, 0.7);
      let e = 0, all = 0;
      for (const v of x) {
        const y = b.run(a.run(v));
        e += y * y;
        all += v * v;
      }
      return 10 * Math.log10(e / all);
    };
    let hiT = 0, hiC = 0, loT = 0, loC = 0;
    for (let k = 1; k <= 8; k++) {
      const t = synthFootstep('tile', sr, k), c = synthFootstep('concrete', sr, k);
      hiT += bandDb(t, 'highpass', 3000) / 8;
      hiC += bandDb(c, 'highpass', 3000) / 8;
      loT += bandDb(t, 'lowpass', 250) / 8;
      loC += bandDb(c, 'lowpass', 250) / 8;
    }
    expect(hiT).toBeGreaterThan(hiC + 1); // a hard, bright click
    expect(loT).toBeLessThan(loC - 3); // little heel thud
    expect(synthFootstep('tile', sr, 1)[400]).not.toBe(synthFootstep('tile', sr, 2)[400]);
  });
  it('water variants differ in level by more than 2 dB across the bank', () => {
    const lv: number[] = [];
    for (let k = 1; k <= 8; k++) {
      const x = synthFootstep('water', sr, k);
      let e = 0;
      for (const v of x) e += v * v;
      lv.push(10 * Math.log10(e));
    }
    expect(Math.max(...lv) - Math.min(...lv)).toBeGreaterThan(2);
  });
});
