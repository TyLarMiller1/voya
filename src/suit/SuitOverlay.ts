import type { GameContext } from '../core/Game';
import type { GameScene } from '../core/BaseScene';
import type { System } from '../core/types';
import type { AudioHandle } from '../audio/AudioSystem';
import {
  FlickerClock,
  SUIT,
  SuitRandom,
  firstLightBoost,
  flickerShape,
  humThreatGain,
  powerOnCurve,
  powerOnLength,
  seedOf,
  shiftShape,
  suitLook,
  suitThreat,
} from './suitLogic';

/** Asset ids the overlay plays (assets.json; every scene with a suit lists them in its `assets`: SUIT_ASSETS). */
export const SUIT_AUDIO = {
  hum: 'sfx.suit.hum',
  on: 'sfx.suit.on',
  off: 'sfx.suit.off',
  flicker: 'sfx.suit.flicker',
} as const;
/** Spread into a scene's `assets` when it uses the suit: `readonly assets = [..., ...SUIT_ASSETS]`. */
export const SUIT_ASSETS: readonly string[] = [SUIT_AUDIO.hum, SUIT_AUDIO.on, SUIT_AUDIO.off, SUIT_AUDIO.flicker];

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * SuitOverlay (`ctx.suit`): Leah's own distortion suit, the screen of static strapped to her
 * chest: since Phase 8 (the demo from 1.1 on is 2017) a Halcyon flat panel, as every citizen's
 * (art/lib/peoplekit.py SUIT_ERA). When it is on she sees the top of it at the bottom of her
 * view and hears its hum.
 *
 * Picture (postShader suitBand, laid out on the 320x240 design grid and drawn in the one post
 * pass, so the film grain treats it like everything else she sees): the thin edge of the panel
 * (a straight-edged slab with tight corners: the satin top of its casing, a hairline gloss
 * bezel), flat glass with a 15 Hz static picture, a rolling sync bar and one straight glare
 * line (no tube curvature), its cold light spilling up onto the bottom of the world. Looking
 * down raises it into view, looking up drops it out. It is only drawn through her own eyes: a
 * cutscene's camera or a framed shot (any `ctx.activeCamera` other than the player's) slides it
 * away.
 *
 * Sound: `sfx.suit.hum` (a cheap screen's 60 Hz buzz, mostly low so an eater's static climbs out
 * over it; dry: no room send), its level the scene's strength (SUIT.humVolume at 1), its pitch
 * and level rising with the nearest eater.
 *
 * API:
 *  - `switchOn({ auto, instant })` / `switchOff()` / `isOn`: power (the backlight comes up behind the picture; `auto`:
 *    it switched itself on, two false starts first; `sfx.suit.on` / `sfx.suit.off`, captioned;
 *    `instant`: already on, for a restore: full power, silent, uncaptioned). After a real switch-on
 *    the picture's "first light": up at SUIT.firstLightLevel (or the strength, if higher) and eased
 *    down to the strength over SUIT.firstLight s, its cold spill on the ground with it (firstLightBoost).
 *    Trigger action / cutscene event `{ "do": "suit", "on": true, "auto": true }`.
 *  - `setStrength(x, seconds?)`: 0..1 over `seconds` (linear).
 *  - `setThreat(owner, d | null)`: the distance of an eater; the nearest of all owners counts
 *    (`suitThreat(d)`, on the eaters' own loudness curve). ThreatPresence feeds it for every
 *    figure; cleared on scene exit.
 *  - `flicker()`: one random-looking flicker (a picture stutter with a crackle). Also scheduled at
 *    random from the scene's `flicker` rate (flickers a minute, seeded by the scene id, never in
 *    the first SUIT.flickerGrace s). REDUCE FLASHING: a third of the jolt, no deep drop-outs.
 *  - `drop(seconds)`: dead silence and a black screen for `seconds` (the "silence before scares"),
 *    then back over SUIT.dropBack s with a stutter.
 *  - `forceShift(seconds)`: the pitch shifts up and the picture rolls as if an eater were near,
 *    for no reason (the lie the suit tells).
 *  - `setCut(k)`: the scare library's static cut-out (ScareSystem): picture and hum x k.
 * Q (pad X) toggles it only in a scene whose `suit.toggle` is true (Act 2), unless she carries the
 * dampener there (StealthSystem.claimsSuitKey: the key switches the dampener instead). Every scene starts
 * from its scenes.json `suit` (absent: off, strength 0), applied in `prepareScene` before the scene's
 * enter() (so a restore's switchOn there stands); scene exit turns it off silently.
 *
 * Unreal: a USuitScreenComponent on the player pawn: a post-process material (the band, its
 * parameters = PS1Renderer.setSuit's), an Audio Component for the hum (Sound Class SFX, no
 * reverb send; pitch and volume modulated from this logic), the scene's suit row (DT_Scenes
 * SuitOn / SuitStrength / SuitFlicker / SuitToggle) applied on level start.
 */
export class SuitOverlay implements System {
  private ctx!: GameContext;
  private on = false;
  private toggleable = false;
  private strength = 0;
  private strengthFrom = 0;
  private strengthTo = 0;
  private strengthT = 0;
  private strengthDur = 0;
  /** Scene time (s, game time). */
  private t = 0;
  /** Power: since when switching (-1 none), which way, and the power now. */
  private powerAt = -1;
  private powerAuto = false;
  private powerOff = false;
  private powerFrom = 0;
  private power = 0;
  /** How far the box is in view (slides with the camera owner). */
  private view = 0;
  private readonly threats = new Map<string, number>();
  private nearest = Infinity;
  private threatK = 0;
  private readonly minThreat = (d: number): void => {
    if (d < this.nearest) this.nearest = d;
  };
  private readonly rand = new SuitRandom(1);
  private readonly clock = new FlickerClock(this.rand);
  private flickAt = -1;
  private flickLen = 0;
  private flickPulses = 3;
  private readonly flickOut = new Float32Array(1);
  private dropUntil = -1;
  private dropBackAt = -1;
  private shiftAt = -1;
  private shiftLen = 0;
  /** Scene time of the last real switch-on (first light runs from it; -1 none). */
  private firstAt = -1;
  private cutK = 1;
  private hum: AudioHandle | null = null;
  /** Live values, for scenes and the debug overlay. */
  private levelNow = 0;
  private flickNow = 0;

  init(ctx: GameContext): void {
    this.ctx = ctx;
  }

  /** On (powered or powering up). */
  get isOn(): boolean {
    return this.on;
  }
  /** Scene strength now (0..1). */
  get strengthNow(): number {
    return this.strength;
  }
  /** The tube's power now (0..1). */
  get powerNow(): number {
    return this.power;
  }
  /** Brightness of the static on the glass now (strength x power x drop x flicker x cut). */
  get level(): number {
    return this.levelNow;
  }
  /** The nearest eater's pull on it now, 0..1 (a forced shift counts). */
  get threat(): number {
    return this.threatK;
  }
  /** A flicker's jolt now (0 none .. 1 the picture torn), for smoke probes and a scene's own reaction. */
  get jolt(): number {
    return this.flickNow;
  }
  /** A drop (dead silence) is running. */
  get dropped(): boolean {
    return this.dropUntil > this.t;
  }
  /** Q toggles it in this scene (scenes.json suit.toggle). */
  get canToggle(): boolean {
    return this.toggleable;
  }

  /** The scene's suit row, before its enter() (a restore's `switchOn({ instant })` there then stands). */
  prepareScene(scene: GameScene): void {
    const def = scene.def.suit;
    this.t = 0;
    this.threats.clear();
    this.nearest = Infinity;
    this.threatK = 0;
    this.on = !!def?.on;
    this.toggleable = !!def?.toggle;
    this.strength = this.strengthTo = this.strengthFrom = def?.strength ?? 0;
    this.strengthDur = 0;
    this.power = this.on ? 1 : 0;
    this.powerAt = -1;
    this.view = 0;
    this.flickAt = this.dropUntil = this.dropBackAt = this.shiftAt = this.firstAt = -1;
    this.cutK = 1;
    this.hum = null;
    this.levelNow = this.flickNow = 0;
    this.rand.seed(seedOf(scene.id));
    this.clock.reset(0, def?.flicker ?? 0);
  }

  onSceneExit(): void {
    // the hum is a scene loop: AudioSystem stops it with the scene's other loops
    this.hum = null;
    this.on = false;
    this.power = 0;
    this.threats.clear();
    this.ctx.renderer.setSuit(0, 0, 0, 0, 0, 0, 0);
  }

  // ---------------------------------------------------------------- API

  /**
   * Power on. `auto`: it switched itself on (two false starts). `instant`: already on (a checkpoint
   * restore or CONTINUE): full power at once, no power-on sound or caption, no false starts.
   */
  switchOn(o: { auto?: boolean; instant?: boolean } = {}): void {
    if (this.on) return;
    this.on = true;
    if (this.strengthTo <= 0) this.strength = this.strengthTo = this.strengthFrom = 1;
    this.powerOff = false;
    if (o.instant) {
      this.powerAuto = false;
      this.powerAt = -1;
      this.power = 1;
      this.ctx.events.emit('suit:power', { on: true, auto: false });
      return;
    }
    this.powerAuto = !!o.auto;
    this.powerFrom = this.power;
    this.powerAt = this.t;
    this.firstAt = this.t;
    this.ctx.audio.play(SUIT_AUDIO.on, { volume: 0.9, reverb: 0 });
    this.ctx.events.emit('suit:power', { on: true, auto: this.powerAuto });
  }

  switchOff(): void {
    if (!this.on) return;
    this.on = false;
    this.powerOff = true;
    this.powerFrom = this.power;
    this.powerAt = this.t;
    this.ctx.audio.play(SUIT_AUDIO.off, { volume: 0.7, reverb: 0 });
    this.ctx.events.emit('suit:power', { on: false, auto: false });
  }

  toggle(): void {
    if (this.on) this.switchOff();
    else this.switchOn();
  }

  setStrength(x: number, seconds = 0): void {
    this.strengthFrom = this.strength;
    this.strengthTo = clamp01(x);
    this.strengthT = 0;
    this.strengthDur = seconds > 0 ? seconds : 0;
    if (!this.strengthDur) this.strength = this.strengthTo;
  }

  setThreat(owner: string, d: number | null): void {
    if (d === null || !(d < Infinity)) this.threats.delete(owner);
    else this.threats.set(owner, d < 0 ? 0 : d);
  }

  flicker(): void {
    this.flickAt = this.t;
    this.flickLen = SUIT.flickerLen[0] + (SUIT.flickerLen[1] - SUIT.flickerLen[0]) * this.rand.next();
    this.flickPulses = 2 + Math.floor(this.rand.next() * 3);
    if (this.on && this.power > 0.5 && this.cutK > 0.5 && !this.dropped) {
      this.ctx.audio.play(SUIT_AUDIO.flicker, { volume: 0.18 * (0.4 + this.strength), reverb: 0, noCaption: true });
    }
  }

  drop(seconds: number): void {
    this.dropUntil = this.t + Math.max(0, seconds);
    this.dropBackAt = this.dropUntil;
    // a cut, not a fade: the absence is the point
    this.hum?.setVolume(0, 0.005);
  }

  forceShift(seconds: number): void {
    this.shiftAt = this.t;
    this.shiftLen = Math.max(0.5, seconds);
  }

  /** The scare library's static cut-out: picture and hum x k (1 normal, 0 dead). */
  setCut(k: number): void {
    this.cutK = clamp01(k);
    if (k <= 0) this.hum?.setVolume(0, 0.005);
  }

  // ---------------------------------------------------------------- frame

  update(dt: number, ctx: GameContext): void {
    this.t += dt;
    const t = this.t;
    // Q (pad X) in Act 2
    // (a scene where she carries the dampener gives the key to it: StealthSystem.claimsSuitKey)
    if (this.toggleable && ctx.state === 'playing' && !ctx.stealth?.claimsSuitKey && ctx.input.wasPressed('suit')) this.toggle();

    if (this.strengthDur > 0 && this.strength !== this.strengthTo) {
      this.strengthT += dt;
      const u = clamp01(this.strengthT / this.strengthDur);
      this.strength = this.strengthFrom + (this.strengthTo - this.strengthFrom) * u;
    }

    // power
    if (this.powerAt >= 0) {
      const st = t - this.powerAt;
      if (this.powerOff) {
        this.power = this.powerFrom * clamp01(1 - st / SUIT.powerOff);
        if (st >= SUIT.powerOff) this.powerAt = -1;
      } else {
        this.power = Math.max(this.powerFrom * (st < 0.05 ? 1 : 0), powerOnCurve(st, this.powerAuto));
        if (st >= powerOnLength(this.powerAuto)) {
          this.power = 1;
          this.powerAt = -1;
        }
      }
    }

    // the nearest eater (or the lie of one)
    this.nearest = Infinity;
    this.threats.forEach(this.minThreat);
    let shift = 0;
    if (this.shiftAt >= 0) {
      const u = (t - this.shiftAt) / this.shiftLen;
      if (u >= 1) this.shiftAt = -1;
      else shift = shiftShape(u);
    }
    const real = suitThreat(this.nearest);
    this.threatK = Math.max(real, shift * 0.7);

    // random flickers (only while it shows a picture)
    if (this.on && this.power >= 1 && this.clock.due(t) && !this.dropped) this.flicker();
    let flickMul = 1;
    let jolt = 0;
    if (this.flickAt >= 0) {
      const u = (t - this.flickAt) / this.flickLen;
      if (u >= 1) this.flickAt = -1;
      else {
        jolt = flickerShape(u, this.flickPulses, ctx.settings.get('reduceFlashing'), this.flickOut);
        flickMul = this.flickOut[0];
      }
    }

    // drop: dead, then back with a stutter
    let dropK = 1;
    if (this.dropUntil > t) dropK = 0;
    else if (this.dropBackAt >= 0) {
      const u = (t - this.dropBackAt) / SUIT.dropBack;
      if (u >= 1) this.dropBackAt = -1;
      else dropK = u < 0.15 ? 0.6 : u < 0.3 ? 0.05 : u * u;
    }

    // the box in view only through her own eyes
    const own = ctx.activeCamera === ctx.player.camera;
    const viewTo = own && (this.on || this.power > 0) ? 1 : 0;
    const step = SUIT.viewRate * dt;
    this.view += viewTo > this.view ? Math.min(step, viewTo - this.view) : -Math.min(step, this.view - viewTo);

    // first light: the picture comes up bright after a switch-on and settles to the scene's strength
    let shownStrength = this.strength;
    if (this.firstAt >= 0) {
      const b = this.on ? firstLightBoost(t - this.firstAt - powerOnLength(this.powerAuto)) : 0;
      if (b <= 0 && t - this.firstAt > powerOnLength(this.powerAuto)) this.firstAt = -1;
      shownStrength += (Math.max(SUIT.firstLightLevel, this.strength) - this.strength) * b;
    }
    const level = shownStrength * dropK * this.cutK * flickMul * (0.85 + 0.35 * this.threatK);
    this.levelNow = level * this.power;
    this.flickNow = jolt;
    const shown = this.view * (this.power > 0 || this.on ? 1 : 0);
    ctx.renderer.setSuit(shown, this.power, level, this.threatK, suitLook(ctx.player.pitch), jolt, t);

    // the hum
    const humOn = this.on || this.power > 0;
    if (humOn && !this.hum) this.hum = ctx.audio.play(SUIT_AUDIO.hum, { loop: true, volume: 0, reverb: 0, noCaption: true, offset: this.rand.next() * 5 });
    if (this.hum) {
      const vol = SUIT.humVolume * this.strength * this.power * dropK * this.cutK * flickMul * humThreatGain(this.threatK);
      this.hum.setVolume(vol, 0.05);
      this.hum.setRate(1 + SUIT.rateRise * real + SUIT.shiftRise * shift * (1 + 0.15 * Math.sin(t * 5.3)), 0.12);
      if (!humOn) {
        this.hum.stop(0.1);
        this.hum = null;
      }
    }
  }
}
