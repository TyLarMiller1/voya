import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import type { GameEvents } from '../src/core/events';
import type { GameContext } from '../src/core/Game';
import { synthBodyThump, synthFootstep, synthReverbIR } from '../src/audio/placeholderAudio';

/**
 * AudioSystem against a minimal fake WebAudio graph (node has no AudioContext):
 * enough to see which sources were started/stopped and what params were set.
 */
class FakeParam {
  value: number;
  constructor(v = 0) {
    this.value = v;
  }
  setValueAtTime(v: number) {
    this.value = v;
    return this;
  }
  linearRampToValueAtTime(v: number) {
    this.value = v;
    return this;
  }
  exponentialRampToValueAtTime(v: number) {
    this.value = v;
    return this;
  }
  setTargetAtTime(v: number) {
    this.value = v;
    return this;
  }
  cancelScheduledValues() {
    return this;
  }
  cancelAndHoldAtTime() {
    return this;
  }
}
class FakeNode {
  gain = new FakeParam(1);
  frequency = new FakeParam(350);
  Q = new FakeParam(1);
  delayTime = new FakeParam(0);
  pan = new FakeParam(0);
  playbackRate = new FakeParam(1);
  threshold = new FakeParam(0);
  knee = new FakeParam(0);
  ratio = new FakeParam(1);
  attack = new FakeParam(0);
  release = new FakeParam(0);
  positionX = new FakeParam(0);
  positionY = new FakeParam(0);
  positionZ = new FakeParam(0);
  type = '';
  buffer: unknown = null;
  loop = false;
  normalize = true;
  started = false;
  stoppedAt: number | null = null;
  onended: (() => void) | null = null;
  /** Nodes this one was connected to (routing tests). */
  outs: unknown[] = [];
  connect<T>(n: T): T {
    this.outs.push(n);
    return n;
  }
  disconnect() {}
  start() {
    this.started = true;
  }
  stop(t = 0) {
    this.stoppedAt = t;
  }
}
const sources: FakeNode[] = [];
let contextsMade = 0;
class FakeAudioContext {
  constructor() {
    contextsMade++;
  }
  sampleRate = 8000;
  currentTime = 0;
  state = 'running';
  destination = new FakeNode();
  listener = { positionX: new FakeParam(), positionY: new FakeParam(), positionZ: new FakeParam(), forwardX: new FakeParam(), forwardY: new FakeParam(), forwardZ: new FakeParam(), upX: new FakeParam(), upY: new FakeParam(), upZ: new FakeParam() };
  createGain = () => new FakeNode();
  createBiquadFilter = () => new FakeNode();
  createDelay = () => new FakeNode();
  createConvolver = () => new FakeNode();
  createDynamicsCompressor = () => new FakeNode();
  createStereoPanner = () => new FakeNode();
  createPanner = () => new FakeNode();
  createWaveShaper = () => new FakeNode();
  createOscillator = () => new FakeNode();
  createChannelMerger = () => new FakeNode();
  createBufferSource = () => {
    const n = new FakeNode();
    sources.push(n);
    return n;
  };
  createBuffer = (ch: number, length: number, sampleRate: number) => {
    const data = Array.from({ length: ch }, () => new Float32Array(length));
    return { length, sampleRate, numberOfChannels: ch, duration: length / sampleRate, getChannelData: (c: number) => data[c], copyToChannel: (src: Float32Array, c: number) => data[c].set(src) };
  };
  resume = () => Promise.resolve();
  suspend = () => Promise.resolve();
}

beforeEach(() => {
  sources.length = 0;
  contextsMade = 0;
  vi.stubGlobal('AudioContext', FakeAudioContext);
});
afterEach(() => vi.unstubAllGlobals());

const { AudioSystem, REVERB_PRESETS, stepLevel, stepClip } = await import('../src/audio/AudioSystem');

/** An AudioSystem wired to fakes; `unlock: false` leaves it as it boots (no AudioContext until a gesture). */
function rig({ unlock = true } = {}) {
  const events = new EventBus<GameEvents>();
  const caps: Array<[string, unknown]> = [];
  const buf = { duration: 2, length: 16000, sampleRate: 8000, numberOfChannels: 1, getChannelData: () => new Float32Array(16000) };
  const ctx = {
    events,
    settings: { get: () => 1 },
    assets: {
      setAudioContext() {},
      preload: () => Promise.resolve(),
      has: () => false,
      getAudio: (id: string) => (id.startsWith('missing') ? null : buf),
      entry: (id: string) => (id === 'amb.loop' ? { type: 'audio', bus: 'sfx', loop: true } : { type: 'audio', bus: 'sfx', loop: false }),
      isPlaceholder: () => true,
    },
    data: {
      subtitles: {
        captions: {
          'sfx.hiss': { text: '[Static hisses]', seconds: 3, priority: 'threat' },
          'sfx.drip': { text: '[Water drips]', seconds: 2, oncePerScene: true, priority: 'ambience' },
        },
      },
    },
    hud: { showCaption: (text: string, _s: number, o: unknown) => caps.push([text, o]) },
  } as unknown as GameContext;
  const a = new AudioSystem();
  a.init(ctx);
  if (unlock) void a.unlock();
  return { a, events, caps, buf, get actx() {
    return a.ctx as unknown as FakeAudioContext;
  } };
}

describe('AudioSystem: scene-owned loops (ENG 6)', () => {
  it('loops stop with a short fade on scene:exit; persist loops and one-shots carry on', () => {
    const { a, events } = rig();
    const n0 = sources.length;
    a.play('amb.loop'); // a manifest loop, e.g. from a trigger's 'sound' action
    a.play('sfx.bed', { loop: true, noCaption: true });
    a.play('music.bridge', { loop: true, persist: true });
    a.play('sfx.once');
    const [manifestLoop, sceneLoop, persistent, oneShot] = sources.slice(n0);
    expect(manifestLoop.loop && sceneLoop.loop && persistent.loop).toBe(true);
    events.emit('scene:exit', { id: 'test_room' });
    expect(manifestLoop.stoppedAt).not.toBeNull();
    expect(sceneLoop.stoppedAt).not.toBeNull();
    expect(sceneLoop.stoppedAt!).toBeGreaterThan(0.1); // faded, not cut
    expect(sceneLoop.stoppedAt!).toBeLessThan(0.5);
    expect(persistent.stoppedAt).toBeNull();
    expect(oneShot.stoppedAt).toBeNull();
  });

  it('a loop the scene already stopped is left alone; stopSceneLoops can be called directly', () => {
    const { a } = rig();
    const n0 = sources.length;
    const h = a.play('sfx.bed', { loop: true });
    h.stop(2);
    const src = sources[n0];
    const t = src.stoppedAt;
    a.stopSceneLoops();
    expect(src.stoppedAt).toBe(t); // the scene's own 2 s fade wins
  });
});

describe('AudioSystem: reverb spaces (FEEL 4)', () => {
  it('presets set tail, return, early reflections and the footstep send; legacy {rt60, wet} still works', () => {
    const { a } = rig();
    expect(a.reverb).toEqual({ rt60: 0.9, wet: 1, early: 'room' });
    a.setReverb('corridor');
    expect(a.reverb).toEqual({ rt60: 1.6, wet: 1, early: 'corridor' });
    const send = (a as unknown as { stepSend: FakeNode }).stepSend.gain.value;
    expect(send).toBeCloseTo(REVERB_PRESETS.corridor.steps, 6);
    a.setReverb({ rt60: 0.9, wet: 0.85 }); // what scenes passed before round 4
    expect(a.reverb).toEqual({ rt60: 0.9, wet: 0.85, early: 'room' });
    expect((a as unknown as { stepSend: FakeNode }).stepSend.gain.value).toBeCloseTo(REVERB_PRESETS.corridor.steps, 6); // unchanged
    a.setFootstepReverb(0.4);
    expect((a as unknown as { stepSend: FakeNode }).stepSend.gain.value).toBeCloseTo(0.4, 6);
    a.setReverb({ rt60: 1.6, wet: 1, early: 'none', steps: 0.1 });
    expect(a.reverb.early).toBe('none');
    expect((a as unknown as { stepSend: FakeNode }).stepSend.gain.value).toBeCloseTo(0.1, 6);
  });

  it('every preset room is prebuilt shortly after boot (switching never builds an IR)', async () => {
    const { a } = rig();
    for (let i = 0; i < 100 && a.builtRooms.length < 5; i++) await new Promise((r) => setTimeout(r, 10));
    const built = new Set(a.builtRooms);
    for (const p of Object.values(REVERB_PRESETS)) expect(built.has(`${p.rt60}|${p.early}`)).toBe(true);
    const before = a.builtRooms.length;
    for (const name of Object.keys(REVERB_PRESETS) as (keyof typeof REVERB_PRESETS)[]) a.setReverb(name);
    expect(a.builtRooms.length).toBe(before);
  });

  it('scene:exit returns to the default room and footstep send', () => {
    const { a, events } = rig();
    a.setReverb('corridor');
    events.emit('scene:exit', { id: 'x' });
    expect(a.reverb).toEqual({ rt60: 0.9, wet: 1, early: 'room' });
    expect((a as unknown as { stepSend: FakeNode }).stepSend.gain.value).toBeCloseTo(REVERB_PRESETS.room.steps, 6);
  });
});

describe('AudioSystem: captions', () => {
  it('pass their priority to the HUD (threat vs ambience), oncePerScene holds until the next scene', () => {
    const { a, events, caps } = rig();
    a.play('sfx.hiss');
    a.play('sfx.drip');
    a.play('sfx.drip');
    expect(caps).toEqual([
      ['[Static hisses]', { priority: 'threat' }],
      ['[Water drips]', { priority: 'ambience' }],
    ]);
    a.caption('sfx.drip');
    expect(caps.length).toBe(2);
    events.emit('scene:enter', { id: 'y' });
    a.caption('sfx.drip', 'threat'); // a scene may promote a sound
    expect(caps[2]).toEqual(['[Water drips]', { priority: 'threat' }]);
    // a missing file still captions (deaf players are told) and never throws
    expect(() => a.play('missing.sound')).not.toThrow();
  });
});

describe('placeholder synths (round 4 targets)', () => {
  const sr = 44100;
  const spectrum = (x: Float32Array) => {
    // band energy by DFT probes, 50 Hz apart up to 8 kHz
    const out: Array<[number, number]> = [];
    for (let f = 50; f <= 8000; f += 50) {
      let re = 0, im = 0;
      for (let i = 0; i < x.length; i++) {
        re += x[i] * Math.cos((2 * Math.PI * f * i) / sr);
        im += x[i] * Math.sin((2 * Math.PI * f * i) / sr);
      }
      out.push([f, re * re + im * im]);
    }
    return out;
  };
  it('concrete is a bright heel click + grit: <= 15 % of energy below 250 Hz, centroid >= 2x wood', () => {
    let cc = 0, cw = 0, lo = 0;
    for (const k of [1, 2, 3]) {
      const c = spectrum(synthFootstep('concrete', sr, k));
      const w = spectrum(synthFootstep('wood', sr, k));
      const cen = (s: Array<[number, number]>) => s.reduce((a, [f, p]) => a + f * p, 0) / s.reduce((a, [, p]) => a + p, 0);
      cc += cen(c) / 3;
      cw += cen(w) / 3;
      lo += c.filter(([f]) => f < 250).reduce((a, [, p]) => a + p, 0) / c.reduce((a, [, p]) => a + p, 0) / 3;
    }
    expect(lo).toBeLessThan(0.15);
    expect(cc).toBeGreaterThan(1200);
    expect(cc).toBeGreaterThan(2 * cw);
  });

  it('corridor IR: a flutter at the 2 m width (a reflection every ~5.8 ms, alternating sides)', () => {
    const [l, r] = synthReverbIR(sr, { rt60: 1.6, early: 'corridor' });
    // autocorrelation of the first 60 ms of L: a strong peak at the 2-bounce period (11.7 ms)
    const n = Math.floor(0.06 * sr);
    const ac = (lag: number) => {
      let s = 0;
      for (let i = 0; i + lag < n; i++) s += l[i] * l[i + lag];
      return s;
    };
    const period = Math.round((2 / 343) * 2 * sr);
    const peak = Math.max(ac(period - 2), ac(period - 1), ac(period), ac(period + 1), ac(period + 2));
    const off = Math.max(ac(Math.round(period * 0.7)), ac(Math.round(period * 1.3)));
    expect(peak).toBeGreaterThan(3 * Math.abs(off));
    // the room IR has no such regularity, and both stay unit energy
    let e = 0;
    for (const v of r) e += v * v;
    expect(e).toBeCloseTo(1, 3);
    const [none] = synthReverbIR(sr, { rt60: 0.6, early: 'none' });
    let early = 0;
    for (let i = 0; i < Math.floor(0.004 * sr); i++) early += none[i] * none[i];
    expect(early).toBeLessThan(0.01); // no discrete reflections, the tail just builds
  });
});

type Internals = {
  busFade: Record<string, FakeNode>;
  wetFade: Record<string, FakeNode>;
  stereoTap: FakeNode;
  monoTap: FakeNode;
  stepSend: FakeNode;
};

describe('AudioSystem: gameplay headroom routing (round 6)', () => {
  type Routes = { busVol: Record<string, FakeNode>; reverbReturn: FakeNode; gameplayIn: FakeNode; master: FakeNode; bodyDry: FakeNode; scareVol: FakeNode; busFade: Record<string, FakeNode> };
  const voiceGain = () => sources.at(-1)!.outs[0] as FakeNode;

  it('the effects bus and the reverb return pass the gameplay ceiling; voice and music go straight to the master', () => {
    const { a } = rig();
    const n = a as unknown as Routes;
    expect(n.busVol.sfx.outs).toContain(n.gameplayIn);
    expect(n.reverbReturn.outs).toContain(n.gameplayIn);
    expect(n.busVol.voice.outs).toContain(n.master);
    expect(n.busVol.music.outs).toContain(n.master);
    expect(n.busVol.music.outs).not.toContain(n.gameplayIn);
  });

  it("a threat voice shares Leah's soft ceiling (bodyDry); a scare goes around the gameplay ceiling; others use their bus", () => {
    const { a } = rig();
    const n = a as unknown as Routes;
    a.play('sfx.hiss', { threat: true, noCaption: true });
    expect(voiceGain().outs).toContain(n.bodyDry);
    a.play('sfx.boom', { scare: true, noCaption: true });
    expect(voiceGain().outs).toContain(n.scareVol);
    expect(n.scareVol.outs).toContain(n.master);
    a.play('sfx.drip', { noCaption: true });
    expect(voiceGain().outs).toContain(n.busFade.sfx);
  });
});

describe('AudioSystem: scene exit restores bus fades (ENG 1)', () => {
  it('a scene that faded sfx (and music) to silence cannot leave the next scene silent', () => {
    const { a, events } = rig();
    const n = a as unknown as Internals;
    a.fadeBus('sfx', 0, 0.05);
    a.fadeBus('music', 0.2, 0.05);
    expect(n.busFade.sfx.gain.value).toBe(0);
    expect(n.wetFade.sfx.gain.value).toBe(0);
    events.emit('scene:exit', { id: 'scare_scene' });
    for (const b of ['sfx', 'music', 'voice']) {
      expect(n.busFade[b].gain.value).toBe(1);
      expect(n.wetFade[b].gain.value).toBe(1);
    }
  });
});

describe('AudioSystem: lazy AudioContext (ENG 10)', () => {
  it('makes no AudioContext until unlock(); loops asked for meanwhile start then, with their latest volume', () => {
    const { a, buf } = rig({ unlock: false });
    expect(contextsMade).toBe(0);
    expect(a.ctx).toBeNull();
    expect(a.started).toBe(false);
    // a scene enters behind the title card: beds, a reverb, a faded bus, room tone
    const bed = a.play('sfx.bed', { loop: true, volume: 0.3, noCaption: true });
    const gone = a.play('sfx.gone', { loop: true, noCaption: true });
    const once = a.play('sfx.once', { noCaption: true });
    a.setReverb('corridor');
    a.fadeBus('music', 0.5, 0);
    a.setRoomTone(0.4);
    bed.setVolume(0.6);
    gone.stop();
    let goneEnded = false;
    void gone.ended.then(() => (goneEnded = true));
    a.update(1 / 60, {} as GameContext); // no context: a no-op, never throws
    expect(sources.length).toBe(0);
    expect(once.duration).toBe(0); // one-shots before the context are dropped
    // the first gesture
    void a.unlock();
    expect(contextsMade).toBe(1);
    expect(a.started).toBe(true);
    const loops = sources.filter((s) => s.loop && s.buffer === buf);
    expect(loops.length).toBe(1); // the bed; the stopped loop never starts
    expect(a.reverb).toEqual({ rt60: 1.6, wet: 1, early: 'corridor' });
    const n = a as unknown as Internals;
    expect(n.stepSend.gain.value).toBeCloseTo(REVERB_PRESETS.corridor.steps, 6);
    expect(n.busFade.music.gain.value).toBe(0.5);
    // the handle now drives the real voice
    bed.stop(0.5);
    expect(loops[0].stoppedAt).not.toBeNull();
    void a.unlock();
    expect(contextsMade).toBe(1); // once
    return Promise.resolve().then(() => expect(goneEnded).toBe(true));
  });

  it('scene loops still pending when the scene exits never start', () => {
    const { a, events, buf } = rig({ unlock: false });
    a.play('sfx.bed', { loop: true, noCaption: true });
    a.play('music.bridge', { loop: true, persist: true, noCaption: true });
    events.emit('scene:exit', { id: 'title' });
    void a.unlock();
    expect(sources.filter((s) => s.loop && s.buffer === buf).length).toBe(1); // only the persistent one
  });

  it('play starting without a gesture (?autostart) brings the context up; a paused game waits', () => {
    const { a, events } = rig({ unlock: false });
    a.pause();
    events.emit('game:state', { from: 'menu', to: 'playing' });
    expect(a.ctx).toBeNull();
    a.resume();
    events.emit('game:state', { from: 'paused', to: 'playing' });
    expect(a.ctx).not.toBeNull();
  });

  it('pad-only start: an unlock that leaves the context suspended arms one gesture listener; a key press resumes, running disarms', () => {
    const target = new EventTarget();
    vi.stubGlobal('window', target);
    try {
      const { a, actx } = rig();
      const c = actx as unknown as { state: string; resume: () => Promise<void>; onstatechange: (() => void) | null };
      c.state = 'suspended'; // the browser refused: a gamepad poll is not a user gesture
      const resume = vi.fn(() => Promise.resolve());
      c.resume = resume;
      void a.unlock();
      expect(a.awaitingGesture).toBe(true);
      resume.mockClear();
      target.dispatchEvent(new Event('keydown'));
      expect(resume).toHaveBeenCalledTimes(1);
      c.state = 'running';
      c.onstatechange?.();
      expect(a.awaitingGesture).toBe(false);
      target.dispatchEvent(new Event('pointerdown'));
      expect(resume).toHaveBeenCalledTimes(1); // listener removed
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('AudioSystem: mono option', () => {
  it('setMono crossfades the master between stereo and a one-channel downmix; works before the context', () => {
    const { a } = rig({ unlock: false });
    expect(a.mono).toBe(false);
    a.setMono(true);
    void a.unlock();
    const n = a as unknown as Internals & { monoTap: FakeNode & { channelCount?: number; channelCountMode?: string } };
    expect(n.monoTap.channelCount).toBe(1);
    expect(n.monoTap.channelCountMode).toBe('explicit');
    expect(n.monoTap.gain.value).toBe(1);
    expect(n.stereoTap.gain.value).toBe(0);
    a.setMono(false);
    expect(n.monoTap.gain.value).toBe(0);
    expect(n.stereoTap.gain.value).toBe(1);
    expect(a.mono).toBe(false);
  });
});

describe('footstep loudness range (round 5 FEEL 2)', () => {
  const db = (x: number) => 20 * Math.log10(x);
  it('crouch -9 dB (+ low-pass: ~-10 dB measured), walk 0 dB, run +6 dB before its thump layer, the curve rises monotonically', () => {
    expect(db(stepLevel(0.62))).toBeCloseTo(0, 6);
    expect(db(stepLevel(0.38))).toBeCloseTo(-9, 6); // -10 dB measured once the 2 kHz low-pass takes its share
    expect(db(stepLevel(1.05))).toBeCloseTo(6, 6);
    let prev = -Infinity;
    for (let I = 0; I <= 1.8; I += 0.01) {
      const v = db(stepLevel(I));
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });

  it('body soft clipper (round 6 headroom): identity below the knee, smooth, monotonic, never past the ceiling', () => {
    const knee = 10 ** (-11.5 / 20);
    const ceil = 10 ** (-8.5 / 20);
    expect(stepClip(0.1)).toBe(0.1);
    expect(stepClip(-knee)).toBeCloseTo(-knee, 9);
    expect(db(stepClip(10 ** (-10.5 / 20)))).toBeGreaterThan(-10.7); // a walking step's top peak: ~untouched
    let prev = -Infinity;
    for (let x = -2; x <= 2; x += 0.001) {
      const y = stepClip(x);
      expect(y).toBeGreaterThanOrEqual(prev);
      expect(Math.abs(y)).toBeLessThanOrEqual(ceil + 1e-12);
      prev = y;
    }
    expect(stepClip(2)).toBeGreaterThan(ceil * 0.999);
  });

  it('crouched steps are low-passed to ~2 kHz, walking concrete stays open; runs add a low thump', () => {
    const { a, events } = rig();
    const step = { intensity: 0.38, foot: 0, kind: 'step' };
    (a as unknown as { ctx_: { player: unknown } }).ctx_.player = { lastStep: step };
    const filters: FakeNode[] = [];
    const actx = a.ctx as unknown as FakeAudioContext;
    actx.createBiquadFilter = () => {
      const f = new FakeNode();
      filters.push(f);
      return f;
    };
    const fire = (I: number) => {
      step.intensity = I;
      filters.length = 0;
      const n0 = sources.length;
      events.emit('player:footstep', { surface: 'concrete', running: false, crouched: false });
      return { lp: filters[0].frequency.value, layers: sources.length - n0 };
    };
    // the bank fills over a few macrotasks; the manifest buffer stands in meanwhile
    const crouch = fire(0.38);
    expect(crouch.lp).toBeGreaterThan(1600);
    expect(crouch.lp).toBeLessThan(2400);
    expect(crouch.layers).toBe(1);
    const walk = fire(0.62);
    expect(walk.lp).toBeGreaterThan(6000);
    expect(walk.layers).toBe(1);
    const run = fire(1.05);
    expect(run.layers).toBe(2); // step + body thump
  });

  it('the body thump lives in 30-150 Hz', () => {
    const sr = 8000;
    const x = synthBodyThump(sr, 1);
    const band = (lo: number, hi: number) => {
      let e = 0;
      for (let f = lo; f < hi; f += 5) {
        let re = 0, im = 0;
        for (let i = 0; i < x.length; i++) {
          re += x[i] * Math.cos((2 * Math.PI * f * i) / sr);
          im += x[i] * Math.sin((2 * Math.PI * f * i) / sr);
        }
        e += re * re + im * im;
      }
      return e;
    };
    const low = band(30, 150);
    expect(low / (low + band(150, 1000))).toBeGreaterThan(0.75);
  });
});
