import * as THREE from 'three';
import type { GameContext } from '../../core/Game';
import type { AudioHandle } from '../../audio/AudioSystem';
import type { CollisionWorld } from '../../core/Collision';
import { threatGain } from '../../audio/threatCurve';
import { setFigureGlow } from '../../assets/placeholderModels';

/**
 * ThreatPresence: everything an eater (a suited figure) does to the player's senses
 * by being near, owned per figure by the scene that places it. One instance per
 * figure; the scene decides where the figure is and whether it is there at all,
 * this component does the rest, every frame, allocation-free:
 *
 *  - Sound: its static loop (`sfx.static.suit`, 3D, rolloff 0) at the eaters'
 *    distance curve `threatGain(d)` (src/audio/threatCurve.ts) x `gain` (a scene's
 *    make-up for its reverb) x the cutscene trim (`cineDb`, eased over `cineGlide` s:
 *    under the score while the state is `cutscene`) x the scene's `volume` scale
 *    (the test room's staged silence). Optional pitch rise with nearness (`pitch`).
 *  - Occlusion: within `occlusionRange` m a ray from the listener (the camera in use)
 *    to the chest screen, stopping `occlusionStop` m short (its own collider); a hit
 *    glides the loop to AudioSystem's OCCLUSION_DB / low-pass (`blocked`, `occ`).
 *  - Leah's steps: `audio.setThreatDistance(owner, d)` (the step dip).
 *  - Her suit: `ctx.suit.setThreat(owner, d)` (its band tears and its hum climbs with the nearest eater).
 *  - Captions: "[Static roars]" (`sfx.static.suit.near`, threat priority) once inside
 *    `nearAt` m in clear view in play, re-armed past `nearRearm` m (`onNear` overrides
 *    how it is shown); the caption band drops low (`hud.setCaptionLow`) inside
 *    `lowIn` m and comes back past `lowOut` m (hysteresis).
 *  - Picture: the screen snow `renderer.setStatic(owner, snowMax * smoothstep(10, 1.2, d)^1.5
 *    * snowScale)`.
 *  - Its own glow: the figure's prelit light (screen under-glow, tube rim: the
 *    `_ps1baked` meshes, or the placeholder's baked cloth) follows smoothstep(glowFrom,
 *    glowTo, d) through setFigureGlow(model, k), per model: a figure near Leah never
 *    lights every other suit in the scene (the citizens in 1.1b).
 *
 * `release(ctx)` (the figure is not there: silent, no dip, no snow, no glow, captions
 * back up) is idempotent; `stop(ctx)` also stops the loop (scene exit).
 *
 * Unreal: an `UThreatPresenceComponent` on the eater actor. Tick: distance to the
 * player pawn (XZ) -> curve asset for the static's volume (Audio Component, Sound
 * Class "Threat", attenuation off), a line trace to the chest socket for the low-pass
 * occlusion, the step dip as a Submix effect parameter, a dynamic material parameter
 * `FigureGlow` on the figure's MID, the post-process `StaticAmount` blend weight per
 * owner, and the caption subsystem's low band. Every number here is a UPROPERTY.
 */
export interface ThreatPresenceOptions {
  /** setThreatDistance and setStatic owner (unique per figure). */
  owner: string;
  /** The chest screen (sound source, look-through point), world metres; read live. */
  pos: THREE.Vector3;
  /** The scene's colliders (the occlusion ray). */
  collision: CollisionWorld;
  /** Linear make-up over the curve (default 1). */
  gain?: number;
  /** Screen snow at arm's length (default 0.12). */
  snowMax?: number;
  /** Cutscene trim (dB, default -9) and its glide (s, default 0.8). */
  cineDb?: number;
  cineGlide?: number;
  /** Occlusion ray only within this many metres (default 12). */
  occlusionRange?: number;
  /** "[Static roars]" inside this many metres in clear view (default 3), re-armed past nearRearm (6). */
  nearAt?: number;
  nearRearm?: number;
  /** Low caption band in/out distances (default 2.2 / 2.8). */
  lowIn?: number;
  lowOut?: number;
  /** Its light shows from glowFrom m, all of it at glowTo m (default 3.2 / 1.5). */
  glowFrom?: number;
  glowTo?: number;
  /** Rate rise with nearness: rate = base + rise * smoothstep(12, 1.2, d)^1.6 (absent = rate left alone). */
  pitch?: { base: number; rise: number };
  /** Shows the near caption (default: audio.caption('sfx.static.suit.near', 'threat')). */
  onNear?: (ctx: GameContext) => void;
}

const _eye = new THREE.Vector3();
const _dir = new THREE.Vector3();

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (e0: number, e1: number, x: number) => {
  const k = clamp01((x - e0) / (e1 - e0));
  return k * k * (3 - 2 * k);
};

export class ThreatPresence {
  readonly owner: string;
  readonly pos: THREE.Vector3;
  /** The static loop (null before start / after stop). */
  handle: AudioHandle | null = null;
  /** Horizontal distance to Leah at the last update (Infinity when released). */
  distance = Infinity;
  /** A collider between the listener and the chest at the last update. */
  blocked = false;
  /** Occlusion now: 1 blocked, 0 clear (for one-shots on the figure: `.setOcclusion(p.occ, 0)`). */
  occ = 0;
  /** The curve's level x gain x cutscene trim at the last update (before the scene's volume scale). */
  base = 0;

  private readonly o: Required<Omit<ThreatPresenceOptions, 'pitch' | 'onNear' | 'pos' | 'collision' | 'owner'>> & Pick<ThreatPresenceOptions, 'pitch' | 'onNear'>;
  private cineMix = 1;
  private lastT = -1;
  private nearCaptioned = false;
  private captionLow = false;
  private snow = 0;
  private glowK = 0;
  private released = true;
  /** The figure model whose glow follows (attach). */
  private model: THREE.Object3D | null = null;
  /** Where the loop was last placed (NaN: not yet): it follows `pos` when the scene moves the figure. */
  private readonly placed = new THREE.Vector3(Number.NaN, 0, 0);

  private readonly collision: CollisionWorld;

  constructor(o: ThreatPresenceOptions) {
    this.owner = o.owner;
    this.pos = o.pos;
    this.collision = o.collision;
    this.o = {
      gain: 1, snowMax: 0.12, cineDb: -9, cineGlide: 0.8, occlusionRange: 12, nearAt: 3, nearRearm: 6,
      lowIn: 2.2, lowOut: 2.8, glowFrom: 3.2, glowTo: 1.5, ...o,
    };
  }

  /**
   * The figure whose prelit light this presence drives (placeholderModels setFigureGlow,
   * per model: the first call gives it figure materials of its own, so a figure near Leah
   * never lights every other suit in the scene). Call once after the model is placed.
   */
  attach(figure: THREE.Object3D): void {
    this.model = figure;
    setFigureGlow(figure, 0);
  }

  /** Start the static loop (silent until the first update) and reset every state. Call in enter(). */
  start(ctx: GameContext): AudioHandle {
    this.handle?.stop(0.1);
    this.handle = ctx.audio.play('sfx.static.suit', { loop: true, volume: 0, position: this.pos, refDistance: 1, rolloff: 0, noCaption: true, threat: true, occlusion: true, offset: Math.random() * 6 });
    this.cineMix = 1;
    this.lastT = -1;
    this.nearCaptioned = this.captionLow = this.blocked = false;
    this.occ = this.snow = this.glowK = this.base = 0;
    if (this.model) setFigureGlow(this.model, 0);
    this.distance = Infinity;
    this.released = true;
    this.placed.set(this.pos.x, this.pos.y, this.pos.z);
    return this.handle;
  }

  /**
   * The figure is there: one frame of presence. `t` is the scene's clock (s, game time),
   * `volume` scales the loop (a scene's staged silence), `snowScale` the snow (reduce flashing).
   */
  update(ctx: GameContext, t: number, volume = 1, snowScale = 1): void {
    this.released = false;
    const o = this.o;
    const audio = ctx.audio;
    const p = ctx.player.position;
    const dx = p.x - this.pos.x;
    const dz = p.z - this.pos.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    this.distance = d;

    // the curve, under the score in a cutscene
    const cineTo = ctx.state === 'cutscene' ? 10 ** (o.cineDb / 20) : 1;
    const step = this.lastT < 0 ? 1 : Math.min(1, Math.max(0, t - this.lastT) / o.cineGlide);
    this.lastT = t;
    this.cineMix += (cineTo - this.cineMix) * step;
    this.base = o.gain * threatGain(d) * this.cineMix;
    this.handle?.setVolume(this.base * volume, 0.1);
    // the loop sits on the chest screen: a figure the scene has moved (1.3's alley -> next street)
    // takes its sound with it (else it plays from where it stood at start(): the wrong side and,
    // through the air absorption, low-passed by that distance)
    if (this.placed.distanceToSquared(this.pos) > 1e-4 || Number.isNaN(this.placed.x)) {
      this.placed.copy(this.pos);
      this.handle?.setPosition(this.pos);
    }

    // a wall between the listener and the chest screen
    this.blocked = d < o.occlusionRange && this.rayBlocked(ctx);
    this.occ = this.blocked ? 1 : 0;
    this.handle?.setOcclusion(this.occ);

    // closing in: the loudest thing in play from ~3 m; a deaf player gets it too
    if (!this.nearCaptioned && d < o.nearAt && !this.blocked && ctx.state === 'playing') {
      this.nearCaptioned = true;
      if (o.onNear) o.onNear(ctx);
      else audio.caption('sfx.static.suit.near', 'threat');
    } else if (this.nearCaptioned && d > o.nearRearm) this.nearCaptioned = false;

    audio.setThreatDistance(this.owner, d);
    ctx.suit.setThreat(this.owner, d);
    if (o.pitch) this.handle?.setRate(o.pitch.base + o.pitch.rise * Math.pow(smoothstep(12, 1.2, d), 1.6), 0.15);

    // its screen lights its wearer only up close (the far image stays a cut-out)
    this.glowK = smoothstep(o.glowFrom, o.glowTo, d);
    if (this.model) setFigureGlow(this.model, this.glowK);

    // up close the chest screen fills the lower frame: captions drop to the low band
    const low = this.captionLow ? d < o.lowOut : d < o.lowIn;
    if (low !== this.captionLow) {
      this.captionLow = low;
      ctx.hud.setCaptionLow(low);
    }
    const snow = o.snowMax * Math.pow(smoothstep(10, 1.2, d), 1.5) * snowScale;
    if (Math.abs(snow - this.snow) > 0.0005 || (snow === 0) !== (this.snow === 0)) {
      this.snow = snow;
      ctx.renderer.setStatic(this.owner, snow);
    }
  }

  /** The figure is not there: silent, no step dip, no snow, no glow, captions back up. Idempotent. */
  release(ctx: GameContext): void {
    this.handle?.setVolume(0, 0.3);
    if (this.released) return;
    this.released = true;
    this.distance = Infinity;
    this.blocked = false;
    this.occ = this.base = this.glowK = 0;
    if (this.model) setFigureGlow(this.model, 0);
    this.nearCaptioned = false;
    ctx.audio.setThreatDistance(this.owner, null);
    ctx.suit.setThreat(this.owner, null);
    if (this.snow !== 0) {
      this.snow = 0;
      ctx.renderer.setStatic(this.owner, 0);
    }
    if (this.captionLow) {
      this.captionLow = false;
      ctx.hud.setCaptionLow(false);
    }
  }

  /** Scene exit: release and stop the loop. */
  stop(ctx: GameContext, fade = 0.3): void {
    this.released = false;
    this.release(ctx);
    this.handle?.stop(fade);
    this.handle = null;
  }

  /** Drop the figure (scene dispose; its glow materials go with the scene's). */
  dispose(): void {
    this.model = null;
  }

  /** True if a collider stands between the listener (the camera in use) and the chest. Allocation-free. */
  private rayBlocked(ctx: GameContext): boolean {
    const cam = ctx.activeCamera ?? ctx.player.camera;
    cam.getWorldPosition(_eye);
    _dir.subVectors(this.pos, _eye);
    const dist = _dir.length();
    const clear = dist - 0.45;
    if (clear <= 0.05) return false;
    _dir.divideScalar(dist);
    return this.collision.raycast(_eye, _dir, clear, true) !== null;
  }
}
