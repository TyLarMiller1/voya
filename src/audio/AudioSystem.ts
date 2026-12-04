import * as THREE from 'three';
import type { Bus, Surface } from '../data/schema';
import type { GameContext } from '../core/Game';
import type { System } from '../core/types';
import { INHALE_FRACTION } from '../player/PlayerController';
import { createRoomTone, makeEdgeTick, makeFootstepBank, makeNoiseBuffer, rng, scheduleBreath, SURFACES, type FootstepBank, type RoomTone } from './placeholderAudio';

export interface PlayOptions {
  bus?: Bus;
  loop?: boolean;
  volume?: number;
  rate?: number;
  /** World position for 3D panning; omit for 2D. */
  position?: THREE.Vector3;
  /** Distance (m) at which a 3D sound is at full volume. Default 1.5. */
  refDistance?: number;
  /** How fast a 3D sound falls off past refDistance. Default 1. */
  rolloff?: number;
  /** Run through the phone-speaker filter. */
  phone?: boolean;
  /** Skip the caption from subtitles.json. */
  noCaption?: boolean;
  /** Fade in over this many seconds. */
  fadeIn?: number;
}

export interface AudioHandle {
  stop(fadeSec?: number): void;
  /** Ramp this sound's volume. */
  setVolume(v: number, fadeSec?: number): void;
  /** Move a 3D sound (no-op for 2D sounds). */
  setPosition(p: THREE.Vector3): void;
  readonly duration: number;
  readonly ended: Promise<void>;
}

const NULL_HANDLE: AudioHandle = { stop() {}, setVolume() {}, setPosition() {}, duration: 0, ended: Promise.resolve() };

/** Asset ids that, when present in assets.json with a real file, replace the procedural sounds. */
export const AUDIO_IDS = {
  footstep: (s: Surface) => `sfx.footstep.${s}`,
  breathIn: 'sfx.breath.in',
  breathOut: 'sfx.breath.out',
  roomTone: 'amb.roomtone',
  /** Caption id (subtitles.json) shown when Leah runs out of breath: the stamina cue is audio-only. */
  windedCaption: 'sfx.breath.winded',
} as const;

/** Numbered variants a real footstep set may add: sfx.footstep.wood, sfx.footstep.wood.2 ... .8 */
const MAX_STEP_VARIANTS = 8;

/** Room tone gain at level 1 (~-46 dBFS RMS: felt more than heard). */
const ROOM_TONE_GAIN = 1;
/** Footstep gain at intensity 1 (a run on concrete). */
const STEP_GAIN = 0.65;
/** Breath gain at intensity 1, before the effects volume. */
const BREATH_GAIN = 0.75;
/** Wet soles: seconds after leaving water that steps still carry a little water. */
const WET_SOLES_SEC = 6;
/** Level of the water layer under dry steps, relative to the step. */
const WET_SOLES_GAIN = 0.2;
/** The long "you can run again" exhale when Leah stops being winded. */
const RECOVERY_BREATH = { duration: 1.3, intensity: 0.45 };

interface Voice {
  bus: Bus;
  src: AudioBufferSourceNode;
  gain: GainNode;
  panner: PannerNode | null;
  air: BiquadFilterNode | null;
  stopped: boolean;
}

/**
 * WebAudio graph:
 *
 *   source -> (air lowpass -> HRTF panner) -> (phone chain) -> voice gain
 *          -> bus fade (ducks, stopBus) -> bus volume (settings) -> master -> limiter -> out
 *
 * Fades and ducks are scheduled on the audio clock (no setTimeout, no node
 * swapping), and settings volumes live on their own gain so a duck never
 * fights the volume slider. 3D sounds lose their highs with distance ("air"),
 * which makes far things feel far through fog.
 *
 * Procedural layers owned here, all on the effects bus:
 *  - footsteps: a bank of synthesised variants per surface (or real files),
 *    never the same variant twice in a row, per-step pitch/level/brightness
 *    jitter, slight left/right foot asymmetry, louder running, softer crouched,
 *    a double footfall on landing;
 *  - breathing: inhale/exhale synthesised in time with PlayerController.breath,
 *    louder and faster as stamina falls; silent when calm;
 *  - room tone: a barely-there bed, cut with setRoomTone(0) for real silence.
 */
export class AudioSystem implements System {
  readonly ctx: AudioContext;
  private master: GainNode;
  /** Between master and limiter: pause() fades it out before suspending the context (click-free). */
  private pauseGain: GainNode;
  private pausedByGame = false;
  private pausedByHidden = false;
  private pauseToken = 0;
  private limiter: DynamicsCompressorNode;
  private busVol: Record<Bus, GainNode>;
  private busFade: Record<Bus, GainNode>;
  private voices = new Set<Voice>();
  private positional: Voice[] = [];
  private ctx_!: GameContext;
  private captionedThisScene = new Set<string>();
  private captionUntil = new Map<string, number>();

  // procedural layers
  private steps: FootstepBank;
  private lastVariant: Record<Surface, number> = { concrete: -1, wood: -1, water: -1 };
  private breathNoise: AudioBuffer;
  private breathOut: GainNode;
  private lastBreathPhase = 0;
  private wasWinded = false;
  /** No regular breaths before this audio time (the recovery exhale is playing). */
  private breathHoldUntil = 0;
  private room: RoomTone | null = null;
  private roomAsset: AudioHandle | null = null;
  private roomLevel = 1;
  private rand = rng(0x5eed);
  private edgeTick: AudioBuffer;
  /** Surface of the previous footstep (for edge ticks). */
  private prevSurface: Surface = 'concrete';
  /** Audio-clock time of the last step in water (wet soles). */
  private lastWaterStep = -Infinity;

  constructor() {
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    // Safety limiter: stacked scares or a hot asset can never clip the output.
    this.limiter = this.ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -3;
    this.limiter.knee.value = 3;
    this.limiter.ratio.value = 12;
    this.limiter.attack.value = 0.002;
    this.limiter.release.value = 0.2;
    this.limiter.connect(this.ctx.destination);
    this.pauseGain = this.ctx.createGain();
    this.pauseGain.connect(this.limiter);
    this.master = this.ctx.createGain();
    this.master.connect(this.pauseGain);
    const mk = () => this.ctx.createGain();
    this.busVol = { music: mk(), voice: mk(), sfx: mk() };
    this.busFade = { music: mk(), voice: mk(), sfx: mk() };
    for (const b of ['music', 'voice', 'sfx'] as Bus[]) {
      this.busFade[b].connect(this.busVol[b]);
      this.busVol[b].connect(this.master);
    }
    this.steps = makeFootstepBank(this.ctx, 8);
    this.breathNoise = makeNoiseBuffer(this.ctx, 3, 'white', 7);
    // breath sits "inside the head": a touch of low-pass warmth, centred
    this.breathOut = this.ctx.createGain();
    this.breathOut.gain.value = BREATH_GAIN;
    this.breathOut.connect(this.busFade.sfx);
    this.edgeTick = makeEdgeTick(this.ctx);
    // a hidden tab never keeps playing
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        this.pausedByHidden = document.hidden;
        this.applyPause();
      });
    }
  }

  init(ctx: GameContext): void {
    this.ctx_ = ctx;
    ctx.assets.setAudioContext(this.ctx);
    this.applyVolumes(true);
    ctx.events.on('settings:changed', ({ key }) => {
      if (key === 'master' || key === 'music' || key === 'voice' || key === 'effects') this.applyVolumes(false);
    });
    ctx.events.on('player:footstep', ({ surface }) => this.footstep(surface));
    ctx.events.on('scene:enter', () => {
      this.captionedThisScene.clear();
      this.setRoomTone(1, 2.5);
    });
    // Optional real files: load them if the manifest lists them (missing ids are fine).
    const optional: string[] = [AUDIO_IDS.breathIn, AUDIO_IDS.breathOut, AUDIO_IDS.roomTone];
    for (const s of SURFACES) {
      optional.push(AUDIO_IDS.footstep(s));
      for (let i = 2; i <= MAX_STEP_VARIANTS; i++) optional.push(`${AUDIO_IDS.footstep(s)}.${i}`);
    }
    void ctx.assets.preload(optional.filter((id) => ctx.assets.has(id)));
  }

  private applyVolumes(immediate: boolean): void {
    const s = this.ctx_.settings;
    const set = (g: GainNode, v: number) => {
      if (immediate) g.gain.value = v;
      else g.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03); // no zipper noise while dragging a slider
    };
    set(this.master, s.get('master'));
    set(this.busVol.music, s.get('music'));
    set(this.busVol.voice, s.get('voice'));
    set(this.busVol.sfx, s.get('effects'));
  }

  /** Browsers only allow audio after a user gesture. (Never overrides pause().) */
  async unlock(): Promise<void> {
    if (this.isPaused) return;
    if (this.ctx.state !== 'running') await this.ctx.resume().catch(() => {});
  }

  // ------------------------------------------------------------------ pause

  /**
   * Freeze all audio (pause menu): a 40 ms fade, then the AudioContext is
   * suspended, so every sound, loop and scheduled breath stops exactly where
   * it is and carries on from there on resume(). The same happens on its own
   * while the tab is hidden.
   */
  pause(): void {
    this.pausedByGame = true;
    this.applyPause();
  }

  /** Undo pause(): resume the context and fade back in (stays silent while the tab is hidden). */
  resume(): void {
    this.pausedByGame = false;
    this.applyPause();
  }

  get isPaused(): boolean {
    return this.pausedByGame || this.pausedByHidden;
  }

  private applyPause(): void {
    const c = this.ctx;
    const g = this.pauseGain.gain;
    const token = ++this.pauseToken;
    if (this.isPaused) {
      if (c.state !== 'running') return;
      ramp(g, 0, c.currentTime, 0.04);
      setTimeout(() => {
        if (token === this.pauseToken) void c.suspend().catch(() => {});
      }, 60);
    } else {
      void c
        .resume()
        .then(() => {
          if (token === this.pauseToken) ramp(g, 1, c.currentTime, 0.08);
        })
        .catch(() => {});
    }
  }

  update(_dt: number, ctx: GameContext): void {
    const l = this.ctx.listener;
    const cam = ctx.player.camera;
    cam.updateMatrixWorld();
    const p = cam.getWorldPosition(_v);
    const f = cam.getWorldDirection(_f);
    if (l.positionX) {
      l.positionX.value = p.x;
      l.positionY.value = p.y;
      l.positionZ.value = p.z;
      l.forwardX.value = f.x;
      l.forwardY.value = f.y;
      l.forwardZ.value = f.z;
      l.upX.value = 0;
      l.upY.value = 1;
      l.upZ.value = 0;
    } else {
      // Firefox: AudioListener has no AudioParams, only the older setters.
      const legacy = l as unknown as { setPosition(x: number, y: number, z: number): void; setOrientation(a: number, b: number, c: number, d: number, e: number, f: number): void };
      legacy.setPosition(p.x, p.y, p.z);
      legacy.setOrientation(f.x, f.y, f.z, 0, 1, 0);
    }

    // Air absorption: distant 3D sounds lose their top end.
    const now = this.ctx.currentTime;
    for (let i = this.positional.length - 1; i >= 0; i--) {
      const v = this.positional[i];
      if (v.stopped) {
        this.positional.splice(i, 1);
        continue;
      }
      const pn = v.panner!;
      const d = Math.hypot(pn.positionX.value - p.x, pn.positionY.value - p.y, pn.positionZ.value - p.z);
      v.air!.frequency.setTargetAtTime(Math.max(650, 18000 * Math.exp(-d / 7)), now, 0.08);
    }

    if (ctx.state === 'playing' || ctx.state === 'cutscene') this.updateBreathing(ctx);
  }

  // ------------------------------------------------------------------ playback

  play(id: string, o: PlayOptions = {}): AudioHandle {
    const buf = this.ctx_.assets.getAudio(id);
    if (!o.noCaption) this.caption(id);
    if (!buf) return NULL_HANDLE;
    const entry = this.ctx_.assets.entry(id);
    const bus: Bus = o.bus ?? (entry?.type === 'audio' ? entry.bus : undefined) ?? 'sfx';
    const loop = o.loop ?? (entry?.type === 'audio' ? entry.loop : undefined) ?? false;
    return this.playBuffer(buf, bus, loop, o);
  }

  private playBuffer(buf: AudioBuffer, bus: Bus, loop: boolean, o: PlayOptions, dest?: AudioNode): AudioHandle {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = loop;
    src.playbackRate.value = o.rate ?? 1;
    const gain = c.createGain();
    const vol = o.volume ?? 1;
    const t0 = c.currentTime;
    if (o.fadeIn) {
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(vol, t0 + o.fadeIn);
    } else gain.gain.value = vol;

    let node: AudioNode = src;
    let panner: PannerNode | null = null;
    let air: BiquadFilterNode | null = null;
    if (o.position) {
      air = c.createBiquadFilter();
      air.type = 'lowpass';
      air.frequency.value = 18000;
      panner = c.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = o.refDistance ?? 1.5;
      panner.rolloffFactor = o.rolloff ?? 1;
      panner.maxDistance = 100;
      panner.positionX.value = o.position.x;
      panner.positionY.value = o.position.y;
      panner.positionZ.value = o.position.z;
      node.connect(air);
      air.connect(panner);
      node = panner;
    }
    if (o.phone) node = this.phoneChain(node);
    node.connect(gain);
    gain.connect(dest ?? this.busFade[bus]);

    const voice: Voice = { bus, src, gain, panner, air, stopped: false };
    this.voices.add(voice);
    if (panner) this.positional.push(voice);

    let resolve!: () => void;
    const ended = new Promise<void>((r) => (resolve = r));
    src.onended = () => {
      voice.stopped = true;
      this.voices.delete(voice);
      gain.disconnect();
      resolve();
    };
    src.start();
    const rate = o.rate ?? 1;
    return {
      duration: buf.duration / rate,
      ended,
      stop: (fadeSec = 0) => this.stopVoice(voice, fadeSec),
      setVolume: (v: number, fadeSec = 0.1) => {
        if (voice.stopped) return;
        const t = c.currentTime;
        ramp(gain.gain, v, t, Math.max(0.01, fadeSec));
      },
      setPosition: (p: THREE.Vector3) => {
        if (!panner) return;
        panner.positionX.value = p.x;
        panner.positionY.value = p.y;
        panner.positionZ.value = p.z;
      },
    };
  }

  private stopVoice(v: Voice, fadeSec: number): void {
    if (v.stopped) return;
    v.stopped = true;
    const t = this.ctx.currentTime;
    const f = Math.max(0.015, fadeSec); // never a hard cut: that clicks
    ramp(v.gain.gain, 0, t, f);
    try {
      v.src.stop(t + f + 0.01);
    } catch {
      /* already stopped */
    }
  }

  /**
   * Telephone speaker: band-limit to ~300-3400 Hz, a presence bump, and a
   * little soft clipping from a cheap earpiece.
   */
  private phoneChain(input: AudioNode): AudioNode {
    const c = this.ctx;
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 320;
    hp.Q.value = 0.7;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3400;
    lp.Q.value = 1.1;
    const peak = c.createBiquadFilter();
    peak.type = 'peaking';
    peak.frequency.value = 1900;
    peak.Q.value = 1;
    peak.gain.value = 5;
    const shaper = c.createWaveShaper();
    shaper.curve = PHONE_CURVE;
    shaper.oversample = '2x';
    const makeup = c.createGain();
    makeup.gain.value = 0.85;
    input.connect(hp);
    hp.connect(lp);
    lp.connect(peak);
    peak.connect(shaper);
    shaper.connect(makeup);
    return makeup;
  }

  // ------------------------------------------------------------------ buses

  /** Fade out and stop every sound on a bus. New sounds on the bus play normally. */
  stopBus(bus: Bus, fadeSec = 0.5): void {
    for (const v of this.voices) if (v.bus === bus) this.stopVoice(v, fadeSec);
  }

  /**
   * Duck or restore a whole bus (1 = normal, 0 = silent) without stopping its
   * sounds, e.g. "static cuts out to silence" scares: fadeBus('sfx', 0, 0.05).
   */
  fadeBus(bus: Bus, level: number, fadeSec = 0.5): void {
    ramp(this.busFade[bus].gain, level, this.ctx.currentTime, Math.max(0.01, fadeSec));
  }

  // ------------------------------------------------------------------ room tone

  /** Room tone level 0..1 (default 1 on every scene enter). 0 = truly dead air. */
  setRoomTone(level: number, fadeSec = 1): void {
    this.roomLevel = level;
    const assetBuf = this.ctx_?.assets.isPlaceholder(AUDIO_IDS.roomTone) ? null : this.ctx_?.assets.getAudio(AUDIO_IDS.roomTone);
    if (assetBuf) {
      if (!this.roomAsset && level > 0) this.roomAsset = this.playBuffer(assetBuf, 'sfx', true, { volume: 0, noCaption: true });
      this.roomAsset?.setVolume(level * 0.5, fadeSec);
      return;
    }
    if (!this.room) {
      if (level <= 0) return;
      this.room = createRoomTone(this.ctx);
      this.room.output.connect(this.busFade.sfx);
    }
    ramp(this.room.output.gain, level * ROOM_TONE_GAIN, this.ctx.currentTime, Math.max(0.01, fadeSec));
  }

  get roomToneLevel(): number {
    return this.roomLevel;
  }

  // ------------------------------------------------------------------ footsteps

  private footstep(surface: Surface): void {
    const ctx = this.ctx_;
    const step = ctx.player.lastStep;
    const I = step.intensity;
    const prevSurface = this.prevSurface;
    this.prevSurface = surface;
    const now = this.ctx.currentTime;
    if (surface === 'water') this.lastWaterStep = now;
    const buf = this.stepBuffer(surface);
    if (!buf) return;
    const c = this.ctx;
    const t = c.currentTime;
    // left/right feet differ a hair; every step is jittered in pitch, level and brightness
    const footBias = step.foot ? 1.015 : 0.985;
    const rate = footBias * (1 + (this.rand() * 2 - 1) * 0.05) * (step.kind === 'land' ? 0.92 : 1);
    const gain = STEP_GAIN * Math.pow(I, 1.15) * (1 + (this.rand() * 2 - 1) * 0.12);
    // crouched steps are muffled (rolled heel), running steps are bright
    const bright = Math.min(12000, 1400 + 6500 * I * I) * (1 + (this.rand() * 2 - 1) * 0.15);
    const pan = (step.foot ? 0.07 : -0.07) * (step.kind === 'land' ? 0 : 1);

    const play = (when: number, g: number, b: AudioBuffer = buf, r = rate) => {
      const src = c.createBufferSource();
      src.buffer = b;
      src.playbackRate.value = r;
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = bright;
      const gn = c.createGain();
      gn.gain.value = g;
      const sp = c.createStereoPanner();
      sp.pan.value = pan;
      src.connect(lp).connect(gn).connect(sp).connect(this.busFade.sfx);
      src.onended = () => sp.disconnect();
      src.start(when);
    };
    play(t, gain);
    // landing: both feet, a beat apart
    if (step.kind === 'land') play(t + 0.045 + this.rand() * 0.02, gain * 0.7);
    // wet soles: for a few seconds out of the water, dry steps still squelch a little
    const sinceWater = now - this.lastWaterStep;
    if (surface !== 'water' && sinceWater < WET_SOLES_SEC) {
      const wet = this.stepBuffer('water');
      // full layer for the first 4 s, then it dries off over the last 2
      const fade = Math.min(1, (WET_SOLES_SEC - sinceWater) / 2);
      if (wet) play(t + 0.004, gain * WET_SOLES_GAIN * fade, wet, rate * 1.08);
    }
    // stepping over an edge onto a different surface (kerb, platform nosing): a small metal tick
    if (step.kind === 'land' && prevSurface !== surface && surface !== 'water') {
      const src = c.createBufferSource();
      src.buffer = this.edgeTick;
      src.playbackRate.value = 1 + (this.rand() * 2 - 1) * 0.06;
      const gn = c.createGain();
      gn.gain.value = STEP_GAIN * 0.5 * (0.8 + this.rand() * 0.4);
      src.connect(gn).connect(this.busFade.sfx);
      src.onended = () => gn.disconnect();
      src.start(t + 0.006);
    }
  }

  /** A footstep buffer for a surface: real files win (sfx.footstep.<surface>[.2 ... .8]), else the synth bank. */
  private stepBuffer(surface: Surface): AudioBuffer | null {
    const assets = this.ctx_.assets;
    const base = AUDIO_IDS.footstep(surface);
    if (!assets.isPlaceholder(base) && assets.getAudio(base)) {
      let n = 1;
      while (n < MAX_STEP_VARIANTS && assets.getAudio(`${base}.${n + 1}`)) n++;
      const k = this.pickVariant(surface, n);
      const b = assets.getAudio(k === 0 ? base : `${base}.${k + 1}`);
      if (b) return b;
    }
    const bank = this.steps[surface];
    // the bank fills over the first few frames; the manifest placeholder covers that gap
    return bank.length ? bank[this.pickVariant(surface, bank.length)] : assets.getAudio(base);
  }

  /** Random variant, never the one just played. */
  private pickVariant(surface: Surface, n: number): number {
    if (n <= 1) return 0;
    let k = Math.floor(this.rand() * (n - 1));
    if (k >= this.lastVariant[surface]) k++;
    this.lastVariant[surface] = k;
    return k;
  }

  // ------------------------------------------------------------------ breathing

  /** Follows PlayerController.breath: an inhale at each cycle start, an exhale at INHALE_FRACTION. */
  private updateBreathing(ctx: GameContext): void {
    const b = ctx.player.breath;
    const prev = this.lastBreathPhase;
    const ph = b.phase;
    this.lastBreathPhase = ph;

    const winded = ctx.player.state.winded;
    if (winded && !this.wasWinded) this.caption(AUDIO_IDS.windedCaption);
    // she has her breath back: one long, audible recovery exhale says "you can run again"
    // (it replaces the regular breaths it overlaps, so it never smears into a double exhale)
    if (!winded && this.wasWinded) {
      const t = this.ctx.currentTime + 0.02;
      this.breathe(ctx, 'out', RECOVERY_BREATH.duration, RECOVERY_BREATH.intensity, t);
      this.breathHoldUntil = t + RECOVERY_BREATH.duration * 0.85;
    }
    this.wasWinded = winded;

    if (b.intensity < 0.05) return; // calm: no audible breath. Silence is a tool.
    if (this.ctx.currentTime < this.breathHoldUntil) return;
    const inhaleStart = ph < prev; // wrapped
    const exhaleStart = prev < INHALE_FRACTION && ph >= INHALE_FRACTION;
    if (!inhaleStart && !exhaleStart) return;
    const period = 1 / b.rate;
    const kind = inhaleStart ? 'in' : 'out';
    const dur = inhaleStart ? INHALE_FRACTION * period * 0.95 : (1 - INHALE_FRACTION) * period * 0.8;
    this.breathe(ctx, kind, dur, b.intensity, this.ctx.currentTime + 0.005);
  }

  /** One breath: a real recording if supplied (fitted to the length within a natural range), else the synth. */
  private breathe(ctx: GameContext, kind: 'in' | 'out', dur: number, intensity: number, when: number): void {
    const assetId = kind === 'in' ? AUDIO_IDS.breathIn : AUDIO_IDS.breathOut;
    const asset = ctx.assets.isPlaceholder(assetId) ? null : ctx.assets.getAudio(assetId);
    if (asset) {
      const rate = THREE.MathUtils.clamp(asset.duration / dur, 0.8, 1.25);
      this.playBuffer(asset, 'sfx', false, { volume: 0.12 + 0.88 * Math.pow(intensity, 1.1), rate, noCaption: true }, this.breathOut);
      return;
    }
    scheduleBreath(this.ctx, this.breathOut, this.breathNoise, when, { kind, duration: dur, intensity, random: this.rand });
  }

  // ------------------------------------------------------------------ captions

  /**
   * Show the caption for a sound id (subtitles.json "captions"), honouring
   * oncePerScene and never stacking the same caption. play() calls this itself
   * unless noCaption; scenes call it directly to caption a sound on demand.
   */
  caption(id: string): void {
    const cap = this.ctx_.data.subtitles.captions[id];
    if (!cap) return;
    if (cap.oncePerScene) {
      if (this.captionedThisScene.has(id)) return;
      this.captionedThisScene.add(id);
    }
    // the same caption is never stacked while it is still on screen
    const now = performance.now();
    if ((this.captionUntil.get(id) ?? 0) > now) return;
    this.captionUntil.set(id, now + cap.seconds * 1000);
    this.ctx_.hud.showCaption(cap.text, cap.seconds);
  }
}

/** Cancel pending automation and ramp linearly from the current value (click-free, interruptible). */
function ramp(p: AudioParam, to: number, t: number, sec: number): void {
  const cur = p.value;
  if (typeof p.cancelAndHoldAtTime === 'function') p.cancelAndHoldAtTime(t);
  else {
    p.cancelScheduledValues(t);
    p.setValueAtTime(cur, t);
  }
  p.linearRampToValueAtTime(to, t + sec);
}

/** Soft clip for the phone earpiece. */
const PHONE_CURVE = (() => {
  const n = 1024;
  const c = new Float32Array(n);
  const drive = 2.2;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(x * drive) / Math.tanh(drive);
  }
  return c;
})();

const _v = new THREE.Vector3();
const _f = new THREE.Vector3();
