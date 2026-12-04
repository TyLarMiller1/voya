import * as THREE from 'three';
import type { Bus } from '../data/schema';
import type { GameContext } from '../core/Game';
import type { System } from '../core/types';

export interface PlayOptions {
  bus?: Bus;
  loop?: boolean;
  volume?: number;
  rate?: number;
  /** World position for 3D panning; omit for 2D. */
  position?: THREE.Vector3;
  /** Run through the phone-speaker filter. */
  phone?: boolean;
  /** Skip the caption from subtitles.json. */
  noCaption?: boolean;
}

export interface AudioHandle {
  stop(fadeSec?: number): void;
  readonly duration: number;
  readonly ended: Promise<void>;
}

const NULL_HANDLE: AudioHandle = { stop() {}, duration: 0, ended: Promise.resolve() };

/**
 * WebAudio graph: source -> (panner) -> (phone filter) -> bus gain -> master -> out.
 * Bus volumes follow Settings. Sounds with a caption in subtitles.json show it.
 */
export class AudioSystem implements System {
  readonly ctx: AudioContext;
  private master: GainNode;
  private buses: Record<Bus, GainNode>;
  private ctx_!: GameContext;
  private captionedThisScene = new Set<string>();

  constructor() {
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.buses = {
      music: this.ctx.createGain(),
      voice: this.ctx.createGain(),
      sfx: this.ctx.createGain(),
    };
    for (const b of Object.values(this.buses)) b.connect(this.master);
  }

  init(ctx: GameContext): void {
    this.ctx_ = ctx;
    ctx.assets.setAudioContext(this.ctx);
    this.applyVolumes();
    ctx.events.on('settings:changed', ({ key }) => {
      if (key === 'master' || key === 'music' || key === 'voice' || key === 'effects') this.applyVolumes();
    });
    ctx.events.on('player:footstep', ({ surface, running, crouched }) => {
      this.play(`sfx.footstep.${surface}`, { volume: crouched ? 0.35 : running ? 1 : 0.65, rate: 0.92 + Math.random() * 0.16, noCaption: true });
    });
    ctx.events.on('scene:enter', () => this.captionedThisScene.clear());
  }

  private applyVolumes(): void {
    const s = this.ctx_.settings;
    this.master.gain.value = s.get('master');
    this.buses.music.gain.value = s.get('music');
    this.buses.voice.gain.value = s.get('voice');
    this.buses.sfx.gain.value = s.get('effects');
  }

  /** Browsers only allow audio after a user gesture. */
  async unlock(): Promise<void> {
    if (this.ctx.state !== 'running') await this.ctx.resume().catch(() => {});
  }

  update(_dt: number, ctx: GameContext): void {
    const l = this.ctx.listener;
    const cam = ctx.player.camera;
    cam.updateMatrixWorld();
    const p = cam.getWorldPosition(_v);
    const f = cam.getWorldDirection(_f);
    if (l.positionX) {
      const t = this.ctx.currentTime;
      l.positionX.setValueAtTime(p.x, t);
      l.positionY.setValueAtTime(p.y, t);
      l.positionZ.setValueAtTime(p.z, t);
      l.forwardX.setValueAtTime(f.x, t);
      l.forwardY.setValueAtTime(f.y, t);
      l.forwardZ.setValueAtTime(f.z, t);
      l.upX.setValueAtTime(0, t);
      l.upY.setValueAtTime(1, t);
      l.upZ.setValueAtTime(0, t);
    }
  }

  play(id: string, o: PlayOptions = {}): AudioHandle {
    if (!o.noCaption) this.caption(id);
    const buf = this.ctx_.assets.getAudio(id);
    if (!buf) return NULL_HANDLE;
    const entry = this.ctx_.assets.entry(id);
    const bus: Bus = o.bus ?? (entry?.type === 'audio' ? entry.bus : undefined) ?? 'sfx';
    const loop = o.loop ?? (entry?.type === 'audio' ? entry.loop : undefined) ?? false;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = loop;
    src.playbackRate.value = o.rate ?? 1;
    const gain = this.ctx.createGain();
    gain.gain.value = o.volume ?? 1;

    let node: AudioNode = src;
    if (o.position) {
      const pan = this.ctx.createPanner();
      pan.panningModel = 'HRTF';
      pan.distanceModel = 'inverse';
      pan.refDistance = 1.5;
      pan.positionX.value = o.position.x;
      pan.positionY.value = o.position.y;
      pan.positionZ.value = o.position.z;
      node.connect(pan);
      node = pan;
    }
    if (o.phone) {
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1700;
      bp.Q.value = 0.9;
      node.connect(bp);
      node = bp;
    }
    node.connect(gain);
    gain.connect(this.buses[bus]);

    let resolve!: () => void;
    const ended = new Promise<void>((r) => (resolve = r));
    src.onended = () => {
      gain.disconnect();
      resolve();
    };
    src.start();
    return {
      duration: buf.duration / (o.rate ?? 1),
      ended,
      stop: (fadeSec = 0) => {
        const t = this.ctx.currentTime;
        gain.gain.setTargetAtTime(0, t, Math.max(0.001, fadeSec / 3));
        try {
          src.stop(t + fadeSec + 0.05);
        } catch {
          /* already stopped */
        }
      },
    };
  }

  private caption(id: string): void {
    const cap = this.ctx_.data.subtitles.captions[id];
    if (!cap) return;
    if (cap.oncePerScene) {
      if (this.captionedThisScene.has(id)) return;
      this.captionedThisScene.add(id);
    }
    this.ctx_.hud.showCaption(cap.text, cap.seconds);
  }

  stopBus(bus: Bus, fadeSec = 0.5): void {
    const g = this.buses[bus];
    const t = this.ctx.currentTime;
    const v = g.gain.value;
    g.gain.setTargetAtTime(0, t, Math.max(0.001, fadeSec / 3));
    // Restore the level for future sounds once faded.
    setTimeout(() => {
      g.disconnect();
      const fresh = this.ctx.createGain();
      fresh.gain.value = v;
      fresh.connect(this.master);
      this.buses[bus] = fresh;
    }, fadeSec * 1000 + 100);
  }
}

const _v = new THREE.Vector3();
const _f = new THREE.Vector3();
