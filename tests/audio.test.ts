import { SYNTH_RENDER_TIMEOUT } from './timeouts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import type { GameEvents } from '../src/core/events';
import type { GameContext } from '../src/core/Game';
import { CINE_BED_SEC, CINE_DRONE_ATTACK, CINE_TONE_CREST, maxWindowRms, MURMUR_SEC, RING_BURST, SCARE_HOLD, SCARE_SEC, SUIT_STATIC_SEC, synthBodyThump, synthFootstep, synthNamed, synthReverbIR, SYNTH_LEVELS } from '../src/audio/placeholderAudio';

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
  /** setTargetAtTime calls, in order: ['target', value, start time]. */
  events: Array<[string, number, number]> = [];
  setTargetAtTime(v: number, t = 0) {
    this.value = v;
    this.events.push(['target', v, t]);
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

const { AudioSystem, REVERB_PRESETS, stepLevel, stepClip, makeSafetyCurve, GAMEPLAY_MAKEUP_DB, SAFETY_CEIL_DB, SAFETY_KNEE_DB, VOICE_DUCK_DB, THREAT_DUCK_DB, STEP_DIP_DB, STEP_DIP_WET_SCALE, STEP_DIP_FAR, STEP_DIP_FULL, stepDipDb, SCARE_DUCK_DB, SCARE_DUCK_HOLD, OCCLUSION_DB, OCCLUSION_LP_HZ, TITLE_BED_DB, waterStepGain, WATER_STEP_DB } = await import('../src/audio/AudioSystem');
const { threatDb, threatGain, THREAT_CURVE } = await import('../src/audio/threatCurve');

/** An AudioSystem wired to fakes; `unlock: false` leaves it as it boots (no AudioContext until a gesture). */
function rig({ unlock = true } = {}) {
  const events = new EventBus<GameEvents>();
  const caps: Array<[string, unknown]> = [];
  const removed: string[] = [];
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
          'sfx.giggle': { text: '[June giggles]', seconds: 2, cooldown: 20 },
        },
      },
    },
    hud: {
      showCaption: (text: string, _s: number, o: unknown) => {
        caps.push([text, o]);
        return () => removed.push(text);
      },
    },
  } as unknown as GameContext;
  const a = new AudioSystem();
  a.init(ctx);
  if (unlock) void a.unlock();
  return { a, events, caps, removed, buf, get actx() {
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

  it('resetSceneAudio (SceneManager.resetSceneState) returns to the default room, footstep send and room tone (ENG r3 #5)', () => {
    const { a } = rig();
    a.setReverb('street');
    a.setRoomTone(0.25);
    a.resetSceneAudio();
    expect(a.reverb).toEqual({ rt60: 0.9, wet: 1, early: 'room' });
    expect((a as unknown as { stepSend: FakeNode }).stepSend.gain.value).toBeCloseTo(REVERB_PRESETS.room.steps, 6);
    expect(a.roomToneLevel).toBe(1);
  });

  it("enterSceneAudio applies the scene's scenes.json roomTone / reverb (defaults: 1, the default room); scene:enter no longer overrides it", () => {
    const { a, events } = rig();
    a.enterSceneAudio({ roomTone: 0.35, reverb: 'street' });
    events.emit('scene:enter', { id: 'x' });
    expect(a.roomToneLevel).toBe(0.35);
    expect(a.reverb).toEqual({ rt60: REVERB_PRESETS.street.rt60, wet: REVERB_PRESETS.street.wet, early: 'none' });
    a.enterSceneAudio({});
    expect(a.roomToneLevel).toBe(1);
    expect(a.reverb).toEqual({ rt60: 0.9, wet: 1, early: 'room' });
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

  it('a caption with a cooldown shows again only after that much game time (paused time does not count), and fresh per scene', () => {
    const { a, events, caps } = rig({ unlock: false }); // no AudioContext: update() only keeps the caption clock
    const g = { state: 'playing' } as unknown as GameContext;
    a.caption('sfx.giggle');
    a.update(12, g);
    a.caption('sfx.giggle');
    expect(caps.length).toBe(1);
    a.update(30, { state: 'paused' } as unknown as GameContext);
    a.caption('sfx.giggle');
    expect(caps.length).toBe(1);
    a.update(9, g);
    a.caption('sfx.giggle');
    expect(caps.length).toBe(2);
    events.emit('scene:enter', { id: 'y' });
    a.caption('sfx.giggle');
    expect(caps.length).toBe(3);
  });

  it("stop() takes the sound's caption down at once (a skipped cutscene, an answered ring), unless asked not to or another holder still plays", () => {
    const { a, removed } = rig();
    const h = a.play('sfx.hiss', { loop: true });
    h.stop({ fade: 0.2 });
    expect(removed).toEqual(['[Static hisses]']);
    expect(sources.at(-1)!.stoppedAt).toBeCloseTo(0.21, 6); // the fade still applies
    const k = a.play('sfx.hiss', { loop: true });
    k.stop({ fade: 0.1, keepCaption: true });
    expect(removed.length).toBe(1);
    // two sounds share one caption: the first stopped leaves it to the other
    const x = a.play('sfx.hiss', { loop: true });
    const y = a.play('sfx.hiss', { loop: true });
    x.stop(0.05);
    expect(removed.length).toBe(1);
    y.stop();
    expect(removed.length).toBe(2);
    // a number still works as the fade; a sound without a caption removes nothing
    a.play('sfx.other', { noCaption: true }).stop(0.3);
    expect(removed.length).toBe(2);
    // no buffer, still a caption: stop() takes it down
    a.play('missing.hiss').stop();
    expect(removed.length).toBe(2); // missing.hiss has no caption entry
  });
});

describe('placeholder synths (round 4 targets)', { timeout: SYNTH_RENDER_TIMEOUT }, () => {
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
  it('concrete is a heel click + grit with a little heel weight (W-AUDIO4: 5-35 % of energy below 250 Hz), centroid >= 2x wood', () => {
    let cc = 0, cw = 0, lo = 0;
    for (const k of [1, 2, 3]) {
      const c = spectrum(synthFootstep('concrete', sr, k));
      const w = spectrum(synthFootstep('wood', sr, k));
      const cen = (s: Array<[number, number]>) => s.reduce((a, [f, p]) => a + f * p, 0) / s.reduce((a, [, p]) => a + p, 0);
      cc += cen(c) / 3;
      cw += cen(w) / 3;
      lo += c.filter(([f]) => f < 250).reduce((a, [, p]) => a + p, 0) / c.reduce((a, [, p]) => a + p, 0) / 3;
    }
    expect(lo).toBeGreaterThan(0.05);
    expect(lo).toBeLessThan(0.35);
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
    // P2 round 3 (FEEL 1): the gameplay make-up sits there, after every body/threat clipper, ahead of the ceiling
    const makeup = n.gameplayIn as unknown as FakeNode & { gain: { value: number } };
    expect(20 * Math.log10(makeup.gain.value)).toBeCloseTo(GAMEPLAY_MAKEUP_DB, 3);
    expect(GAMEPLAY_MAKEUP_DB).toBeGreaterThanOrEqual(4.5);
    expect(GAMEPLAY_MAKEUP_DB).toBeLessThanOrEqual(6);
    const ws = (makeup.outs[0] as FakeNode).outs[0] as FakeNode & { curve?: Float32Array };
    expect(ws.curve).toBeInstanceOf(Float32Array); // make-up -> pre-gain -> curve: the ceiling comes after it
    expect(n.scareVol.outs).not.toContain(n.gameplayIn);
  });

  it('a threat voice has its own copy of the body soft ceiling (threatIn -> clipper -> threatPost -> effects bus); a scare goes around the gameplay ceiling; others use their bus', () => {
    const { a } = rig();
    const n = a as unknown as Routes & { threatIn: FakeNode; threatPost: FakeNode; threatScare: FakeNode; threatWet: FakeNode; threatScareWet: FakeNode; threatCut: FakeNode; threatCutWet: FakeNode; sfxBed: FakeNode };
    a.play('sfx.hiss', { threat: true, noCaption: true });
    expect(voiceGain().outs).toContain(n.threatIn);
    expect(n.threatIn.outs).not.toContain(n.bodyDry);
    // threatIn -> pre-gain -> curve -> post-gain -> threatPost (make-up AFTER the clipper) -> busFade.sfx
    const ws = (n.threatIn.outs[0] as FakeNode).outs[0] as FakeNode & { curve?: Float32Array };
    expect(ws.curve).toBeInstanceOf(Float32Array);
    expect((ws.outs[0] as FakeNode).outs).toContain(n.threatPost);
    // then the scare duck (W-AUDIO4), the static cut-out (staticCutout scare), then the effects bus
    expect(n.threatPost.outs).toContain(n.threatScare);
    expect(n.threatScare.outs).toContain(n.threatCut);
    expect(n.threatCut.outs).toContain(n.busFade.sfx);
    expect(n.threatWet.outs).toContain(n.threatScareWet);
    expect(n.threatScareWet.outs).toContain(n.threatCutWet);
    a.play('sfx.boom', { scare: true, noCaption: true });
    expect(voiceGain().outs).toContain(n.scareVol);
    expect(n.scareVol.outs).toContain(n.master);
    // a scare pulls the threats down SCARE_DUCK_DB at once and lets them back after SCARE_DUCK_HOLD
    const target = (g: FakeNode) => (g.gain as unknown as { events: Array<[string, number, number]> }).events;
    for (const g of [n.threatScare, n.threatScareWet]) {
      const ev = target(g).filter((e) => e[0] === 'target');
      expect(ev.length).toBe(2);
      expect(20 * Math.log10(ev[0][1])).toBeCloseTo(SCARE_DUCK_DB, 3);
      expect(ev[1][1]).toBe(1);
      expect(ev[1][2] - ev[0][2]).toBeCloseTo(SCARE_DUCK_HOLD, 3);
    }
    expect(SCARE_DUCK_DB).toBeLessThanOrEqual(-6);
    // any other effects sound goes through the bed cut (staticCutout's room drop), then the bus
    a.play('sfx.drip', { noCaption: true });
    expect(voiceGain().outs).toContain(n.sfxBed);
    expect(n.sfxBed.outs).toContain(n.busFade.sfx);
  });
});

describe('AudioSystem: output safety ceiling (round 7)', () => {
  const db = (x: number) => 20 * Math.log10(x);
  /** The node's transfer: x -> pre-gain 1/4 -> curve (linear interpolation, ends clamp) -> post-gain 4. */
  const transfer = (curve: Float32Array, x: number) => {
    const u = Math.min(1, Math.max(-1, x / 4));
    const pos = ((u + 1) / 2) * (curve.length - 1);
    const i = Math.min(curve.length - 2, Math.floor(pos));
    return 4 * (curve[i] + (curve[i + 1] - curve[i]) * (pos - i));
  };

  it('the curve is transparent below the knee, monotonic, and never passes -1 dBFS for any input (stacked scares at volume 4 included)', () => {
    const curve = makeSafetyCurve();
    const ceil = 10 ** (SAFETY_CEIL_DB / 20);
    expect(SAFETY_CEIL_DB).toBeLessThanOrEqual(-1);
    let prev = -Infinity;
    for (let x = -40; x <= 40; x += 0.0007) {
      const y = transfer(curve, x);
      expect(Math.abs(y)).toBeLessThan(ceil);
      expect(y).toBeGreaterThanOrEqual(prev - 1e-7);
      prev = y;
    }
    for (const v of curve) expect(Math.abs(v) * 4).toBeLessThan(10 ** (-0.5 / 20) * 0.95);
    // play (the gameplay ceiling stops at -4.5 dBFS, P2 round 3) is untouched; a scare at default volume (-3 dBFS) loses a fraction of a dB
    expect(Math.abs(db(transfer(curve, 10 ** (-4.6 / 20))) + 4.6)).toBeLessThan(0.01);
    expect(Math.abs(db(transfer(curve, 10 ** (SAFETY_KNEE_DB / 20))) - SAFETY_KNEE_DB)).toBeLessThan(0.01);
    expect(db(transfer(curve, 10 ** (-3 / 20)))).toBeGreaterThan(-3.5);
    // a scare's peaks still land above the gameplay ceiling (-4.5 dBFS)
    expect(db(transfer(curve, 10 ** (-3 / 20)))).toBeGreaterThan(-4.5 + 1);
    // 114,000 samples x two expects: over vitest's 5 s on a loaded machine (several builds and browsers on 4 cores)
  }, 60_000);

  it('is the last node: compressor -> safety clipper (no oversampling) -> destination', () => {
    const { a, actx } = rig();
    const n = a as unknown as { limiter: FakeNode; outputNode: FakeNode };
    expect(n.outputNode.outs).toContain(actx.destination);
    expect(n.limiter.outs).not.toContain(actx.destination);
    const pre = n.limiter.outs[0] as FakeNode;
    const ws = pre.outs[0] as FakeNode & { oversample?: string; curve?: Float32Array };
    expect(ws.oversample).toBe('none');
    expect(ws.curve).toBeInstanceOf(Float32Array);
  });
});

describe('AudioSystem: speech ducking (round 7)', () => {
  type Duck = { busFade: Record<string, FakeNode>; wetFade: Record<string, FakeNode>; busVol: Record<string, FakeNode>; wetVol: Record<string, FakeNode>; duckDry: FakeNode; duckWet: FakeNode };
  const lvl = 10 ** (VOICE_DUCK_DB / 20);

  it('ducks the effects bus and its reverb sends 6-8 dB while any owner holds it; music and voice stay put', () => {
    const { a } = rig();
    const n = a as unknown as Duck;
    expect(VOICE_DUCK_DB).toBeLessThanOrEqual(-6);
    expect(VOICE_DUCK_DB).toBeGreaterThanOrEqual(-8);
    expect(n.busFade.sfx.outs).toContain(n.duckDry);
    expect(n.duckDry.outs).toContain(n.busVol.sfx);
    expect(n.wetFade.sfx.outs).toContain(n.duckWet);
    expect(n.duckWet.outs).toContain(n.wetVol.sfx);
    expect(n.busFade.voice.outs).not.toContain(n.duckDry);
    expect(n.busFade.music.outs).not.toContain(n.duckDry);
    a.duck('dialogue:main', true);
    a.duck('dialogue:phone', true);
    expect(n.duckDry.gain.value).toBeCloseTo(lvl, 6);
    expect(n.duckWet.gain.value).toBeCloseTo(lvl, 6);
    a.duck('dialogue:main', false);
    expect(a.ducked).toBe(true); // the phone line still talks
    expect(n.duckDry.gain.value).toBeCloseTo(lvl, 6);
    a.duck('dialogue:phone', false);
    expect(n.duckDry.gain.value).toBe(1);
    expect(n.busFade.voice.gain.value).toBe(1);
  });

  it('threat voices duck only THREAT_DUCK_DB (~3-4 dB, FEEL 7): a make-up gain AFTER their clipper (threatPost), the input stays at unity; scares never duck', () => {
    const { a } = rig();
    const n = a as unknown as Duck & { bodyDry: FakeNode; scareVol: FakeNode; threatIn: FakeNode; threatPost: FakeNode; threatWet: FakeNode };
    // bodyDry -> soft clipper -> busFade.sfx -> duckDry
    const clipIn = n.bodyDry.outs[0] as FakeNode;
    const clipOut = (clipIn.outs[0] as FakeNode).outs[0] as FakeNode;
    expect(clipOut.outs).toContain(n.busFade.sfx);
    expect(n.scareVol.outs).not.toContain(n.duckDry);
    expect(THREAT_DUCK_DB).toBeGreaterThanOrEqual(-4);
    expect(THREAT_DUCK_DB).toBeLessThanOrEqual(-3);
    const db = (x: number) => 20 * Math.log10(x);
    a.duck('dialogue:main', true);
    expect(db(n.threatPost.gain.value * n.duckDry.gain.value)).toBeCloseTo(THREAT_DUCK_DB, 6);
    expect(db(n.threatWet.gain.value * n.duckWet.gain.value)).toBeCloseTo(THREAT_DUCK_DB, 6);
    // speech never drives the threat harder into its clipper (ENG r2 #2: 0.9 m static sat at the ceiling ducked)
    expect(n.threatIn.gain.value).toBe(1);
    a.duck('dialogue:main', false);
    expect(n.threatPost.gain.value).toBe(1);
    expect(n.threatIn.gain.value).toBe(1);
    expect(n.threatWet.gain.value).toBe(1);
    // a threat's reverb send goes through its own make-up gain too
    a.play('sfx.hiss', { threat: true, noCaption: true });
    const send = (sources.at(-1)!.outs[0] as FakeNode).outs.find((o) => o !== n.threatIn) as FakeNode;
    expect(send.outs).toContain(n.threatWet);
  });

  it('a close figure under speech: the threat ducks exactly THREAT_DUCK_DB at every level, never pushed into its clipper (ENG r2 #2)', () => {
    const db = (x: number) => 20 * Math.log10(x);
    const makeup = 10 ** ((THREAT_DUCK_DB - VOICE_DUCK_DB) / 20);
    const duck = 10 ** (VOICE_DUCK_DB / 20);
    for (const inDb of [-14, -11, -9, -7, -5, -3]) {
      const x = 10 ** (inDb / 20);
      const plain = stepClip(x);
      // now: clipper -> make-up -> duck
      expect(db(stepClip(x) * makeup * duck) - db(plain)).toBeCloseTo(THREAT_DUCK_DB, 6);
      // the old order (make-up -> clipper -> duck) ducked a close figure by up to ~7 dB and clipped it harder
      if (inDb >= -7) expect(db(stepClip(x * makeup) * duck) - db(plain)).toBeLessThan(THREAT_DUCK_DB - 2.5);
    }
  });

  it('remembered before the context: a duck held before unlock starts threats at their make-up gain', () => {
    const { a } = rig({ unlock: false });
    a.duck('dialogue:phone', true);
    void a.unlock();
    const n = a as unknown as Duck & { threatPost: FakeNode };
    expect(20 * Math.log10(n.threatPost.gain.value * n.duckDry.gain.value)).toBeCloseTo(THREAT_DUCK_DB, 6);
  });

  it('remembered before the context exists; released on scene exit', () => {
    const { a, events } = rig({ unlock: false });
    a.duck('dialogue:main', true);
    void a.unlock();
    const n = a as unknown as Duck;
    expect(n.duckDry.gain.value).toBeCloseTo(lvl, 6);
    events.emit('scene:exit', { id: 'x' });
    expect(a.ducked).toBe(false);
    expect(n.duckDry.gain.value).toBe(1);
  });
});

describe('threat curve: the eaters\' static by distance (round 7)', () => {
  it('surfaces smoothly from far away, 3-4 dB per metre from 6 to 2 m, >= 5 dB from 8 to 7 m, keeps rising close, never saturates', () => {
    expect(threatGain(12)).toBeLessThan(threatGain(2) * 10 ** (-40 / 20)); // silent far away
    expect(threatGain(Infinity)).toBe(0);
    // slope per metre: never a step (old curve: +13 dB from 9 to 8 m), steady in the middle
    const slope = (d: number) => threatDb(d - 0.5) - threatDb(d + 0.5);
    for (let d = 2.5; d <= 5.5; d += 0.5) {
      expect(slope(d)).toBeGreaterThan(3);
      expect(slope(d)).toBeLessThan(4);
    }
    // round 8 (FEEL 3): where it surfaces from the room's bed it must climb fast, or steps hide it
    // (P2 round 2: from a higher start: measured +3.3..+3.5 dB between her steps from 8 to 7 m)
    expect(threatDb(7) - threatDb(8)).toBeGreaterThanOrEqual(5);
    // P2 round 2 (FEEL 3): already over the walking floor at 8 m: no more than ~23 dB under the 2 m level
    expect(threatDb(8)).toBeGreaterThan(-23);
    for (let d = 2; d < 8; d += 0.5) expect(threatDb(d) - threatDb(d + 1)).toBeGreaterThanOrEqual(3);
    for (let d = 6; d <= 11; d += 0.25) if (threatDb(d) > -30) expect(slope(d)).toBeLessThan(10); // where it is audible over the bed
    // the slope grows smoothly with distance (no plateau, no kink)
    for (let d = 2.5; d <= 11; d += 0.25) expect(slope(d + 0.25)).toBeGreaterThanOrEqual(slope(d) - 1e-9);
    // 6 -> 3 m: at least +6 dB (old: +3.9 measured)
    expect(threatDb(3) - threatDb(6)).toBeGreaterThan(6);
    // P2 round 3 (FEEL 6): keeps rising inside 2 m (it plateaued: +1 dB per half metre), flat only past minDist
    expect(threatDb(1) - threatDb(2)).toBeGreaterThan(3.3);
    expect(threatDb(1.5) - threatDb(2)).toBeGreaterThan(1.6);
    expect(threatGain(1)).toBeGreaterThan(threatGain(1.5));
    expect(threatGain(0.2)).toBe(threatGain(THREAT_CURVE.minDist));
    // the closest level: sfx.static.suit's peaks (crest ~7.5 dB) x this gain stay under the threats' copy of the
    // body clipper's knee (STEP_KNEE_DB -10 at threatIn, unity); after the effects volume and the make-up only its
    // crackle peaks reach the gameplay ceiling's knee (-7.5 dBFS), by under 1.5 dB
    const suit = synthNamed('suitStatic', 48000)!;
    const pk = suit.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    expect(20 * Math.log10(pk * threatGain(0.2))).toBeLessThan(-10);
    expect(20 * Math.log10(pk * threatGain(0.2) * 0.9) + GAMEPLAY_MAKEUP_DB).toBeLessThan(-6);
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

describe('footstep loudness range (round 5 FEEL 2)', { timeout: SYNTH_RENDER_TIMEOUT }, () => {
  const db = (x: number) => 20 * Math.log10(x);
  it('round 8 (FEEL 5): crouch -7.5 dB (~-10.3 at 5 ms with the low-pass, ~5.4 dB over the room bed), walk 0 dB, run +7.5 dB (~+5.8 heard), the curve rises monotonically', () => {
    expect(db(stepLevel(0.62))).toBeCloseTo(0, 6);
    expect(db(stepLevel(0.38))).toBeCloseTo(-7.5, 6); // full-speed crouch
    expect(db(stepLevel(0.28))).toBeCloseTo(-10, 6); // slowest crouch
    expect(db(stepLevel(0.25))).toBeCloseTo(-11, 6); // the trailing-foot scuff (settle): ~-13.5 dB heard
    expect(db(stepLevel(0.55))).toBeGreaterThan(-2); // a landing's double footfall still lands over a walk
    expect(db(stepLevel(1.05))).toBeCloseTo(7.5, 6);
    let prev = -Infinity;
    for (let I = 0; I <= 1.8; I += 0.01) {
      const v = db(stepLevel(I));
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });

  it('body soft clipper (round 6 headroom): identity below the knee, smooth, monotonic, never past the ceiling', () => {
    const knee = 10 ** (-10 / 20);
    const ceil = 10 ** (-7.2 / 20);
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
    expect(walk.layers).toBe(2); // W-AUDIO4 (FEEL r4 #10): a walk carries a little of the body thump too (heel weight)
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

describe('step dip while a threat is near (round 8, FEEL 3)', () => {
  it('0 dB from STEP_DIP_FAR out, full STEP_DIP_DB from STEP_DIP_FULL in, smooth and monotonic between', () => {
    expect(stepDipDb(Infinity)).toBe(0);
    expect(stepDipDb(STEP_DIP_FAR + 1)).toBe(0);
    expect(stepDipDb(STEP_DIP_FULL)).toBeCloseTo(STEP_DIP_DB, 9);
    expect(stepDipDb(0.5)).toBeCloseTo(STEP_DIP_DB, 9);
    expect(STEP_DIP_DB).toBeGreaterThanOrEqual(-6); // gentle
    expect(STEP_DIP_DB).toBeLessThanOrEqual(-3);
    let prev = 1;
    for (let d = STEP_DIP_FAR + 0.5; d >= 0; d -= 0.05) {
      const v = stepDipDb(d);
      expect(v).toBeLessThanOrEqual(prev + 1e-12);
      prev = v;
    }
  });

  it("dips only Leah's steps (dry and send), nearest owner wins, cleared on scene exit", () => {
    const { a, events } = rig();
    const n = a as unknown as { stepDip: FakeNode & { type: string }; stepDipWet: FakeNode; bodyDry: FakeNode; stepWet: FakeNode; threatIn: FakeNode };
    expect(n.stepDip.type).toBe('peaking');
    expect(n.stepDip.outs).toContain(n.bodyDry);
    expect(n.stepDipWet.outs).toContain(n.stepWet);
    expect(n.threatIn.outs).not.toContain(n.stepDip); // the static itself is never dipped
    a.setThreatDistance('fig1', 20);
    expect(n.stepDip.gain.value).toBe(0);
    a.setThreatDistance('fig1', 7.5);
    a.setThreatDistance('fig2', 3);
    expect(n.stepDip.gain.value).toBeCloseTo(STEP_DIP_DB, 6);
    // P2 round 2: the send's twin cuts deeper (the corridor tail between her steps buried the static)
    expect(STEP_DIP_WET_SCALE).toBeGreaterThan(1);
    expect(n.stepDipWet.gain.value).toBeCloseTo(STEP_DIP_DB * STEP_DIP_WET_SCALE, 6);
    expect(STEP_DIP_DB * STEP_DIP_WET_SCALE).toBeGreaterThanOrEqual(-12);
    a.setThreatDistance('fig2', null);
    expect(a.stepDipDb).toBeCloseTo(stepDipDb(7.5), 1);
    events.emit('scene:exit', { id: 'x' });
    expect(a.stepDipDb).toBe(0);
    expect(n.stepDip.gain.value).toBe(0);
  });
});

describe('named placeholder sounds (round 8)', { timeout: SYNTH_RENDER_TIMEOUT }, () => {
  const sr = 48000;
  const db = (x: number) => 20 * Math.log10(x);
  const peak = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const rmsOf = (x: Float32Array, a = 0, b = x.length) => {
    let e = 0;
    for (let i = a; i < b; i++) e += x[i] * x[i];
    return Math.sqrt(e / Math.max(1, b - a));
  };

  /** BS.1770 K-weighting (pre-filter + RLB high-pass, 48 kHz coefficients): momentary (400 ms) max in LUFS, mono in both ears. */
  const momentaryMax = (x: Float32Array, gain = 1) => {
    const biq = (b: number[], a: number[]) => {
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      return (v: number) => {
        const y = b[0] * v + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2;
        x2 = x1;
        x1 = v;
        y2 = y1;
        y1 = y;
        return y;
      };
    };
    const pre = biq([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585]);
    const rlb = biq([1, -2, 1], [1, -1.99004745483398, 0.99007225036621]);
    const w = Math.round(0.4 * sr);
    const p = new Float64Array(x.length + 1);
    for (let i = 0; i < x.length; i++) {
      const y = rlb(pre(x[i] * gain));
      p[i + 1] = p[i] + 2 * y * y;
    }
    let best = 0;
    for (let i = w; i <= x.length; i++) best = Math.max(best, (p[i] - p[i - w]) / w);
    return -0.691 + 10 * Math.log10(best);
  };

  it('scare (W-AUDIO4, FEEL r4 #4): a held body, then a tail; levelled by its loudest 400 ms with its peaks set by the design, not the safety clipper', () => {
    const x = synthNamed('scare', sr)!;
    expect(db(maxWindowRms(x, sr, 0.4))).toBeLessThanOrEqual(db(SYNTH_LEVELS.scareRms400) + 0.05);
    expect(peak(x)).toBeLessThanOrEqual(SYNTH_LEVELS.scarePeak + 1e-6);
    // at the default effects volume its peaks stay under the -3 dBFS limiter threshold and well under the safety knee
    expect(db(peak(x) * 0.9)).toBeLessThan(-3);
    expect(x.length / sr).toBeCloseTo(SCARE_SEC, 2);
    // loudness of the buffer at the default effects volume (this metric: one channel counted in both
    // ears, no master volume) ~-6.5 LUFS; at the output (master 0.8, its small room send) it measured
    // -5.6 LUFS momentary alone and peaks -5.0 dBFS (under the -4.5 safety knee), -5.3 at 1 m from the
    // figure: 6.5 LU over the static at 1 m (-11.8) and 7.9 over a run through water (-13.2)
    const m = momentaryMax(x, 0.9);
    expect(m).toBeGreaterThan(-7);
    expect(m).toBeLessThan(-4.5);
    // the shape: a held body (SCARE_HOLD ~0.45 s, so it wins on short-term loudness), -11 dB (or more) 0.55 s after it, gone by 1.9 s
    expect(SCARE_HOLD).toBeGreaterThanOrEqual(0.35);
    const seg = (a: number, b: number) => db(rmsOf(x, Math.floor(a * sr), Math.floor(b * sr)));
    const hit = seg(0, SCARE_HOLD);
    expect(seg(SCARE_HOLD - 0.1, SCARE_HOLD)).toBeGreaterThan(hit - 3);
    expect(seg(SCARE_HOLD + 0.5, SCARE_HOLD + 0.6)).toBeLessThan(hit - 11);
    expect(seg(1.85, 1.95)).toBeLessThan(hit - 30);
  });

  it('scare (P2 round 3, FEEL 1): an impact layer under the hit: 40-120 Hz about level with the 1-3 kHz body', () => {
    const x = synthNamed('scare', sr)!;
    // band energy over the hit (first 0.3 s) by a plain DFT of the bins in each band
    const n = Math.floor(0.3 * sr);
    const band = (f0: number, f1: number) => {
      let e = 0;
      for (let k = Math.ceil((f0 * n) / sr); k < (f1 * n) / sr; k++) {
        let re = 0, im = 0;
        const w = (2 * Math.PI * k) / n;
        for (let i = 0; i < n; i++) {
          re += x[i] * Math.cos(w * i);
          im -= x[i] * Math.sin(w * i);
        }
        e += re * re + im * im;
      }
      return e;
    };
    const bodyOverLow = 10 * Math.log10(band(1000, 3000) / band(40, 120));
    expect(bodyOverLow).toBeGreaterThan(-4);
    expect(bodyOverLow).toBeLessThan(4);
  });

  it('phone ring: one burst (the pattern in data makes the double ring) at ~-19 dBFS over 300 ms; the bells ring down inside it', () => {
    const x = synthNamed('phoneRing', sr)!;
    expect(x.length / sr).toBeCloseTo(RING_BURST, 2);
    const seg = (a: number, b: number) => rmsOf(x, Math.floor(a * sr), Math.floor(b * sr));
    const body = seg(0.05, 0.3);
    expect(db(seg(0.37, 0.4))).toBeLessThan(db(body) - 10); // decayed before the 0.4 s stop: no cut bell
    expect(db(maxWindowRms(x, sr, 0.3))).toBeCloseTo(db(SYNTH_LEVELS.ringRms400), 1);
    expect(db(SYNTH_LEVELS.ringRms400)).toBeLessThanOrEqual(-24); // under the gameplay make-up: momentary max ~-18 LUFS in play, under a run (~-15)
    // the 20 Hz clapper is heard as a trill: 10 ms RMS swings several dB within the burst
    let lo = Infinity, hi = 0;
    for (let t = 0.1; t < 0.28; t += 0.002) {
      const v = seg(t, t + 0.006);
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    expect(db(hi) - db(lo)).toBeGreaterThan(2);
  });

  it('cutscene bed (amb.cine.bed) is a seamless 10 s loop at -27 dBFS that small speakers still carry; the tone (sfx.cine.tone) swells, never hits (P2 round 2)', () => {
    const bed = synthNamed('cineBed', sr)!;
    expect(bed.length / sr).toBeCloseTo(CINE_BED_SEC, 3);
    expect(db(rmsOf(bed))).toBeCloseTo(db(SYNTH_LEVELS.cineBedRms), 1);
    let maxStep = 0;
    for (let i = 1; i < bed.length; i++) maxStep = Math.max(maxStep, Math.abs(bed[i] - bed[i - 1]));
    expect(Math.abs(bed[0] - bed[bed.length - 1])).toBeLessThan(maxStep); // no click at the loop point
    // its level drifts slowly but never drops out or surges: 1 s RMS within +-4 dB of the whole
    for (let t = 0; t + 1 <= CINE_BED_SEC; t += 0.5) expect(Math.abs(db(rmsOf(bed, t * sr, (t + 1) * sr)) - db(rmsOf(bed)))).toBeLessThan(4);
    const tone = synthNamed('cineTone', sr)!;
    expect(tone.length / sr).toBeCloseTo(3, 2);
    expect(db(maxWindowRms(tone, sr, 0.3))).toBeCloseTo(db(SYNTH_LEVELS.cineToneRms300), 1);
    expect(db(peak(tone))).toBeLessThanOrEqual(-9 + 0.01);
    // a swell: quiet at the start, loudest around its crest, rung down by the end
    const seg = (a: number, b: number) => db(rmsOf(tone, Math.floor(a * sr), Math.floor(b * sr)));
    expect(seg(0, 0.1)).toBeLessThan(seg(CINE_TONE_CREST - 0.1, CINE_TONE_CREST + 0.2) - 12);
    expect(seg(2.7, 3)).toBeLessThan(seg(CINE_TONE_CREST - 0.1, CINE_TONE_CREST + 0.2) - 10);
  });

  const seamless = (x: Float32Array) => {
    let maxStep = 0;
    for (let i = 1; i < x.length; i++) maxStep = Math.max(maxStep, Math.abs(x[i] - x[i - 1]));
    return Math.abs(x[0] - x[x.length - 1]) <= maxStep;
  };
  /** Energy share (dB) of a signal in [f0, f1) Hz, by a plain DFT over `n` samples from `at`. */
  const bandShare = (x: Float32Array, f0: number, f1: number, at = 0, n = 4800) => {
    let e = 0, all = 0;
    for (let k = 1; k < n / 2; k++) {
      let re = 0, im = 0;
      const w = (2 * Math.PI * k) / n;
      for (let i = 0; i < n; i++) {
        re += x[at + i] * Math.cos(w * i);
        im -= x[at + i] * Math.sin(w * i);
      }
      const p = re * re + im * im;
      all += p;
      const f = (k * sr) / n;
      if (f >= f0 && f < f1) e += p;
    }
    return 10 * Math.log10(e / all);
  };

  it("suit static (FEEL r3 #7): its own sound, not the TV's hiss: a seamless 6 s loop, crest ~7 dB, crackle, a 60 Hz rasp and a buzz under it", () => {
    const x = synthNamed('suitStatic', sr)!;
    expect(x.length / sr).toBeCloseTo(SUIT_STATIC_SEC, 3);
    expect(db(rmsOf(x))).toBeCloseTo(db(SYNTH_LEVELS.suitRms), 1);
    expect(seamless(x)).toBe(true);
    expect(db(peak(x)) - db(rmsOf(x))).toBeLessThan(8); // dense: it can grow near Leah without spiking
    // crackle: pops over twice the hiss's RMS (which, pre-clipped, almost never gets there), several a second
    const rms = rmsOf(x);
    let pops = 0;
    let last = -1e9;
    for (let i = 0; i < x.length; i++) {
      if (Math.abs(x[i]) > 2 * rms) {
        if (i - last > sr * 0.005) pops++;
        last = i;
      }
    }
    expect(pops / SUIT_STATIC_SEC).toBeGreaterThan(5);
    // the rasp: the signal's power swings at 60 Hz (vs its neighbours)
    const at = (f: number) => {
      let re = 0, im = 0;
      for (let i = 0; i < sr; i++) {
        const p = x[i] * x[i];
        re += p * Math.cos((2 * Math.PI * f * i) / sr);
        im += p * Math.sin((2 * Math.PI * f * i) / sr);
      }
      return Math.hypot(re, im);
    };
    expect(at(60)).toBeGreaterThan((4 * (at(47) + at(73))) / 2);
    // a little body under 600 Hz (it reads on small speakers), most of it 1-8 kHz
    expect(bandShare(x, 150, 600)).toBeGreaterThan(-30);
    expect(bandShare(x, 1000, 8000)).toBeGreaterThan(-3);
  });

  it('murmur (FEEL r3 #3): a soft, band-limited, syllabic stand-in voice; seamless; loudest 0.5 s at -24 dBFS', () => {
    const x = synthNamed('murmur', sr)!;
    expect(x.length / sr).toBeCloseTo(MURMUR_SEC, 3);
    expect(db(maxWindowRms(x, sr, 0.5))).toBeCloseTo(db(SYNTH_LEVELS.murmurRms500), 1);
    expect(seamless(x)).toBe(true);
    // syllables and pauses: the 25 ms level swings by 6 dB and more several times a second
    let swings = 0;
    let prev = NaN;
    for (let t = 0; t + 0.025 < MURMUR_SEC; t += 0.025) {
      const v = db(rmsOf(x, Math.floor(t * sr), Math.floor((t + 0.025) * sr)) + 1e-4);
      if (!Number.isNaN(prev) && Math.abs(v - prev) > 6) swings++;
      prev = v;
    }
    expect(swings / MURMUR_SEC).toBeGreaterThan(2);
    // speech band: almost nothing under 120 Hz or over 4 kHz
    const from = Math.floor(sr * 0.2);
    expect(bandShare(x, 0, 120, from, 9600)).toBeLessThan(-25);
    expect(bandShare(x, 4000, 24000, from, 9600)).toBeLessThan(-25);
  });

  it('ring-back (FEEL r3 #4): a quiet 400 + 450 Hz dual tone, one RING_BURST with soft edges', () => {
    const x = synthNamed('ringBack', sr)!;
    expect(x.length / sr).toBeCloseTo(RING_BURST, 2);
    expect(db(maxWindowRms(x, sr, 0.3))).toBeCloseTo(db(SYNTH_LEVELS.ringBackRms300), 1);
    expect(bandShare(x, 380, 470, 2400, 4800)).toBeGreaterThan(-1);
    expect(Math.abs(x[0])).toBeLessThan(1e-4);
    expect(Math.abs(x[x.length - 1])).toBeLessThan(peak(x) * 0.05);
  });

  it('cutscene drone (FEEL r3 #2, W-AUDIO4 r4 #2): carries through a 180 Hz high-pass (laptop speakers), swells in over ~0.8 s', () => {
    const x = synthNamed('cineDrone', sr)!;
    const a = Math.floor(CINE_DRONE_ATTACK * sr);
    expect(db(rmsOf(x, a, a + sr))).toBeCloseTo(db(SYNTH_LEVELS.droneRms), 1);
    // after the swell: most of its energy above 180 Hz (the air band +10 dB), the sub well down
    expect(bandShare(x, 180, 24000, a, 4800)).toBeGreaterThan(-3);
    expect(bandShare(x, 0, 80, a, 4800)).toBeLessThan(-8);
    // the swell: "[A low drone swells]" is what is heard (it was a +8 dB step in 0.15 s)
    const seg = (p: number, q: number) => db(rmsOf(x, Math.floor(p * sr), Math.floor(q * sr)));
    expect(CINE_DRONE_ATTACK).toBeGreaterThanOrEqual(0.6);
    expect(CINE_DRONE_ATTACK).toBeLessThanOrEqual(1);
    const full = seg(CINE_DRONE_ATTACK, CINE_DRONE_ATTACK + 0.2);
    expect(seg(0, 0.1)).toBeLessThan(full - 15);
    expect(seg(0.15, 0.25)).toBeLessThan(full - 6);
  });

  it('cut tone (W-AUDIO4, FEEL r4 #1): a 250-900 Hz layer, so it loses <= 3 LU through a 180 Hz high-pass; a cut lands ~-13 LUFS momentary in play', () => {
    const x = synthNamed('cineTone', sr)!;
    // 4th-order Butterworth high-pass at 180 Hz (two biquads, Q 0.541 and 1.307)
    const hp = (y: Float32Array, q: number) => {
      const w = (2 * Math.PI * 180) / sr, cw = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
      const b0 = (1 + cw) / 2 / a0, b1 = -(1 + cw) / a0, b2 = b0, a1 = (-2 * cw) / a0, a2 = (1 - al) / a0;
      const o = new Float32Array(y.length);
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      for (let i = 0; i < y.length; i++) {
        const v = b0 * y[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        x2 = x1; x1 = y[i]; y2 = y1; y1 = v; o[i] = v;
      }
      return o;
    };
    const full = momentaryMax(x, 1);
    const laptop = momentaryMax(hp(hp(x, 0.5412), 1.3066), 1);
    expect(full - laptop).toBeLessThanOrEqual(3);
    expect(bandShare(x, 250, 900, Math.floor(0.4 * sr), 9600)).toBeGreaterThan(-6);
    // in play (effects 0.9, +5 dB make-up) the tone alone crests ~-20.5 LUFS: over the shot's drone and bed a cut measured -13..-14 M at the output
    const inPlay = momentaryMax(x, 0.9 * 10 ** (GAMEPLAY_MAKEUP_DB / 20));
    expect(inPlay).toBeGreaterThan(-22);
    expect(inPlay).toBeLessThan(-18);
  });

  it('UI and interaction sounds (W-AUDIO4, FEEL r4 #6): short, at their peak levels; the locked-door rattle a step loud', () => {
    const cases: Array<[string, number, number]> = [
      ['uiMove', SYNTH_LEVELS.uiMovePeak, 0.1],
      ['uiTick', SYNTH_LEVELS.uiTickPeak, 0.05],
      ['uiSelect', SYNTH_LEVELS.uiSelectPeak, 0.2],
      ['uiBack', SYNTH_LEVELS.uiBackPeak, 0.2],
      ['uiInteract', SYNTH_LEVELS.uiInteractPeak, 0.35],
      ['doorRattle', SYNTH_LEVELS.doorRattlePeak, 0.8],
    ];
    for (const [name, pk, len] of cases) {
      const x = synthNamed(name, sr)!;
      expect(db(peak(x))).toBeCloseTo(db(pk), 1);
      expect(x.length / sr).toBeLessThanOrEqual(len);
      expect(Math.abs(x[x.length - 1])).toBeLessThan(pk * 0.05); // no click at the end
    }
    const o = synthNamed('uiObjective', sr)!;
    expect(db(maxWindowRms(o, sr, 0.3))).toBeCloseTo(db(SYNTH_LEVELS.uiObjectiveRms300), 1);
    // menu sounds sit far under play: a move's momentary max (master x effects 0.9) ~-31 LUFS, select ~-28
    expect(momentaryMax(synthNamed('uiMove', sr)!, 0.9)).toBeLessThan(-28);
    expect(momentaryMax(synthNamed('uiSelect', sr)!, 0.9)).toBeLessThan(-25);
    // the rattle has metal in it (1-4 kHz) over a wooden thud, not a boom
    expect(bandShare(synthNamed('doorRattle', sr)!, 0, 180, 0, 9600)).toBeLessThan(-3);
  });

  it('P.1 synths: the wet stairwell steps and the off-screen scream, at their levels, no click at the end', () => {
    const w = synthNamed('wetStairs', sr)!;
    expect(w.length / sr).toBeCloseTo(6, 1);
    expect(db(maxWindowRms(w, sr, 0.4))).toBeCloseTo(db(SYNTH_LEVELS.wetStairsRms400), 0);
    expect(peak(w)).toBeLessThanOrEqual(0.7 + 1e-6);
    // slow and wet: weight under 180 Hz (the thuds) and a squelch in the mids, not a click track
    expect(bandShare(w, 0, 180, 0, 9600)).toBeGreaterThan(-15);
    expect(bandShare(w, 400, 2000, 0, 9600)).toBeGreaterThan(-12);
    const s = synthNamed('scream', sr)!;
    expect(s.length / sr).toBeLessThanOrEqual(1.7);
    expect(db(maxWindowRms(s, sr, 0.4))).toBeCloseTo(db(SYNTH_LEVELS.screamRms400), 0);
    expect(Math.abs(s[s.length - 1])).toBeLessThan(SYNTH_LEVELS.screamRms400 * 0.05);
    // a voice: most of its energy in the 300 Hz-3 kHz formant range
    expect(bandShare(s, 300, 3000, 0, 9600)).toBeGreaterThan(-3);
  });

  it('fabric brush: a short cloth rustle, mid band, soft attack', () => {
    const x = synthNamed('fabric', sr)!;
    expect(x.length / sr).toBeLessThan(0.5);
    expect(db(peak(x))).toBeCloseTo(db(SYNTH_LEVELS.fabricPeak), 1);
    expect(bandShare(x, 500, 4500, 0, 9600)).toBeGreaterThan(-2);
  });

  it('pickup click is short and softer than a step; line hiss is a seamless, earpiece-band loop well under speech', () => {
    const c = synthNamed('phoneClick', sr)!;
    expect(db(peak(c))).toBeCloseTo(db(SYNTH_LEVELS.clickPeak), 1);
    expect(c.length / sr).toBeLessThan(0.4);
    const h = synthNamed('lineHiss', sr)!;
    expect(db(rmsOf(h))).toBeCloseTo(-31, 1); // x 0.07 through the phone chain (~+10 dB): ~-44 dBFS in play
    // the loop point: the jump from the last sample to the first is like any other step
    let maxStep = 0;
    for (let i = 1; i < h.length; i++) maxStep = Math.max(maxStep, Math.abs(h[i] - h[i - 1]));
    expect(Math.abs(h[0] - h[h.length - 1])).toBeLessThan(maxStep);
    expect(synthNamed('nope', sr)).toBeNull();
  });
});

describe('AudioParam ramps (round 8, FEEL 3)', () => {
  it('never use cancelAndHoldAtTime (Chromium restarts a per-frame linear ramp from near zero: the static sawtoothed)', () => {
    const { a } = rig();
    const spy = vi.spyOn(FakeParam.prototype, 'cancelAndHoldAtTime');
    const h = a.play('sfx.hiss', { loop: true, noCaption: true, position: { x: 0, y: 0, z: 0 } as never });
    for (let i = 0; i < 10; i++) {
      h.setVolume(0.1 * i, 0.1);
      h.setRate(1 + 0.01 * i, 0.15);
    }
    a.fadeBus('sfx', 0.5, 0.2);
    h.stop(0.05);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe('AudioSystem: W-AUDIO4 mix structure', () => {
  it('occlusion (FEEL r4 #5): an occludable 3D voice gets a low-pass + gain that setOcclusion glides to OCCLUSION_DB / OCCLUSION_LP_HZ; others ignore it', () => {
    const { a } = rig();
    const filters: FakeNode[] = [];
    const actx = a.ctx as unknown as FakeAudioContext;
    actx.createBiquadFilter = () => {
      const f = new FakeNode();
      filters.push(f);
      return f;
    };
    const h = a.play('sfx.hiss', { loop: true, position: { x: 0, y: 1, z: -5 } as never, threat: true, occlusion: true, noCaption: true });
    const [air, occ] = filters;
    expect(air.outs).toContain(occ);
    const occG = occ.outs[0] as FakeNode;
    h.setOcclusion(1);
    expect(occ.frequency.value).toBeCloseTo(OCCLUSION_LP_HZ, 3);
    expect(20 * Math.log10(occG.gain.value)).toBeCloseTo(OCCLUSION_DB, 3);
    h.setOcclusion(0);
    expect(occ.frequency.value).toBeCloseTo(20000, 3);
    expect(occG.gain.value).toBeCloseTo(1, 6);
    // a plain 3D voice has no occlusion pair: setOcclusion is a no-op
    filters.length = 0;
    a.play('sfx.drip', { position: { x: 0, y: 0, z: 0 } as never, noCaption: true }).setOcclusion(1);
    expect(filters.length).toBe(1);
  });

  it('the title card (FEEL r4 #7): the world plays TITLE_BED_DB under it, back to the make-up in play', () => {
    const { a, events } = rig();
    const g = (a as unknown as { gameplayIn: FakeNode }).gameplayIn;
    events.emit('game:state', { from: 'boot', to: 'menu' } as never);
    expect(20 * Math.log10(g.gain.value)).toBeCloseTo(GAMEPLAY_MAKEUP_DB + TITLE_BED_DB, 3);
    events.emit('game:state', { from: 'menu', to: 'playing' } as never);
    expect(20 * Math.log10(g.gain.value)).toBeCloseTo(GAMEPLAY_MAKEUP_DB, 3);
    // a context made while the title is up starts quiet
    const b = rig({ unlock: false });
    b.events.emit('game:state', { from: 'boot', to: 'menu' } as never);
    void b.a.unlock();
    const g2 = (b.a as unknown as { gameplayIn: FakeNode }).gameplayIn;
    expect(20 * Math.log10(g2.gain.value)).toBeCloseTo(GAMEPLAY_MAKEUP_DB + TITLE_BED_DB, 3);
  });

  it('water steps (FEEL r4 #3): WATER_STEP_DB at a walk, more off at a run', () => {
    expect(20 * Math.log10(waterStepGain(0.62))).toBeCloseTo(WATER_STEP_DB.walk, 3);
    expect(20 * Math.log10(waterStepGain(1.05))).toBeCloseTo(WATER_STEP_DB.run, 3);
    expect(waterStepGain(1.3)).toBeCloseTo(waterStepGain(1.05), 6);
    expect(WATER_STEP_DB.run).toBeLessThan(WATER_STEP_DB.walk);
  });

  it('menu sounds (FEEL r4 #6) play on a context of their own (not suspended with the game), at master x effects', () => {
    const { a } = rig();
    const ctx = (a as unknown as { ctx_: { assets: { has: (id: string) => boolean } } }).ctx_;
    ctx.assets.has = (id: string) => id.startsWith('ui.');
    const n0 = contextsMade;
    a.ui('move');
    a.ui('select');
    expect(contextsMade).toBe(n0 + 1);
    const ui = a as unknown as { uiCtx: unknown; ac: unknown };
    expect(ui.uiCtx).not.toBe(ui.ac);
    a.pause();
    a.ui('back'); // still plays: the game's context is the one that suspends
    expect(sources.at(-1)!.started).toBe(true);
  });
});
