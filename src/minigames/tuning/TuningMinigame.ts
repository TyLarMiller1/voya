import * as THREE from 'three';
import type { GameContext } from '../../core/Game';
import type { AudioHandle } from '../../audio/AudioSystem';
import { TuningState } from './tuningLogic';
import { TuningScope } from './TuningScope';
import { fill, keyLabel, padGlyphGeneration, padLabel } from '../../ui/keyLabel';

/**
 * Mix (linear volumes at the scope; measured in tests/tuning.test.ts against the CLAUDE.md loudness
 * table, momentary max at 1.5 m in play): the static at its worst ~-27 LUFS and the tone ~-31 (the UI
 * row, under a walk), a detent tick ~-32 (UI), the lock ~-24 (a reward, about a walking step).
 */
export const TUNING_MIX = {
  /** The static loop when the wave is far off (match 0); it falls as the square of (1 - match) to 0. */
  static: 0.095,
  /** The tone (the set's hum) at match 1; it rises with the match. */
  tone: 0.09,
  /** One detent click of the knob. */
  tick: 0.3,
  /** The lock: the hum steadies. */
  lock: 0.38,
};
/** The tone's playback rate at match 0 / 1: it wavers off pitch until the wave matches. */
const TONE_RATE_OFF = 0.84;
/** Knob turns (radians) for the full dial travel 0..1. */
const KNOB_TRAVEL = Math.PI * 1.6;
/** Interference on the tube per unit of the wander's speed (frequency units a second): the peak speed of 1.2's drift reads as a light snow. */
const INTERFERENCE_PER_RATE = 3;
/** The GAIN knob's travel (radians) for 0..1: a smaller knob, the same 288 degrees. */
const GAIN_KNOB_TRAVEL = Math.PI * 1.6;
/**
 * One device axis at a time (mouse, stick): the knob whose axis moved more this frame turns and
 * the other is ignored unless it moved at least this share as much, so a sideways sweep of the
 * mouse never creeps the gain and a diagonal still turns both.
 */
const AXIS_DOMINANCE = 0.6;
/** At most this many detent clicks a second (a fast spin is a purr, not a buzz). */
const TICK_HZ = 24;

export interface TuningMinigameOptions {
  /** World position of the scope (its sounds play here). */
  at: THREE.Vector3;
  /** The knob to turn with the dial (rotates about its local Z), optional. */
  knob?: THREE.Object3D | null;
  /** The GAIN knob (the puzzle's second control), turned the same way, optional. */
  gainKnob?: THREE.Object3D | null;
  /** Sound ids (assets.json); defaults are the shared tuning set. */
  sounds?: Partial<Record<'static' | 'tone' | 'tick' | 'lock', string>>;
}

/**
 * The tuning minigame, reusable (1.2: Mrs. Adeyemi's suit; 2.3 the layered
 * signal): TuningState (rules, tuningLogic.ts) + TuningScope (the picture) +
 * input and sound. A scene owns one per puzzle (src/data/tuning.json id):
 *   this.tuning = new TuningMinigame(ctx, '1_2_adeyemi', { at, knob });
 *   this.tuning.start();          // sounds up, hint on
 *   this.tuning.update(dt);       // from the scene's update(), while playing
 *   if (this.tuning.state.done) this.tuning.stop();
 * The scene frames the bench with its own camera and locks move/look (owner
 * `tuning:<scene>`); the dial reads `input.dialInput()` (mouse x / wheel / A-D /
 * right stick x / triggers, mapped by the puzzle's `dial`), which ignores locks.
 * Two controls (Phase 8, a puzzle with `gain`): FREQ on the horizontal axes (mouse x, A / D,
 * stick x, the triggers, the wheel) and GAIN on the vertical ones (mouse y, W / S, stick y),
 * one mouse / stick axis at a time (AXIS_DOMINANCE); both knobs turn on the scope (`knob`,
 * `gainKnob`), a layer locks only with both matched, and the hint names both
 * (ui.json hud.tuneKeys2 / hud.tunePad2).
 * Sound: `sfx.tuning.static` (captioned "[Static hisses from the scope]") falls
 * as (1 - match)^2, `sfx.tuning.tone` rises with the match and wavers in pitch
 * until it is matched, `sfx.tuning.tick` on detents (rate-limited), and
 * `sfx.tuning.lock` ("[The hum steadies]") when a layer locks. The hint
 * (ui.json hud.tuneHint, with hud.tuneKeys "MOUSE / A D" or hud.tunePad
 * "R STICK / LT RT" by the last device) sits in the prompt line.
 * Game time only: pause freezes it (the scene's update stops; the AudioContext
 * is suspended). No allocations per frame.
 */
export class TuningMinigame {
  readonly state: TuningState;
  readonly scope = new TuningScope();
  private staticH: AudioHandle | null = null;
  private toneH: AudioHandle | null = null;
  private tickBudget = 0;
  /** The keys last frame (-1, 0, 1) and seconds the current one has been held (keyDelta's press and ramp). */
  private keysPrev = 0;
  private keysHeld = 0;
  private gainKeysPrev = 0;
  private gainKeysHeld = 0;
  private running = false;
  private hint = '';
  private hintKey = '';
  private hintPad = false;
  private hintL = '';
  private hintR = '';
  private hintU = '';
  private hintD = '';
  private hintLayout = '';
  private hintGen = -1;
  private readonly ids: Record<'static' | 'tone' | 'tick' | 'lock', string>;
  /** The knob turned with the dial (rotates about its local Z), or null. */
  knob: THREE.Object3D | null;
  /** The GAIN knob turned with the second control, or null. */
  gainKnob: THREE.Object3D | null;
  /** Overall level of the minigame's loops, 0..1 (a scripted hush); glided over ~0.2 s. */
  level = 1;
  private levelNow = 1;
  /** Called once per layer lock (index of the layer that locked). */
  onLock: ((layer: number) => void) | null = null;

  constructor(
    private readonly ctx: GameContext,
    readonly puzzleId: string,
    private readonly opts: TuningMinigameOptions,
  ) {
    const def = ctx.data.tuning?.puzzles[puzzleId];
    if (!def) throw new Error(`tuning puzzle "${puzzleId}" missing from tuning.json`);
    this.state = new TuningState(def);
    this.knob = opts.knob ?? null;
    this.gainKnob = opts.gainKnob ?? null;
    this.ids = { static: 'sfx.tuning.static', tone: 'sfx.tuning.tone', tick: 'sfx.tuning.tick', lock: 'sfx.tuning.lock', ...opts.sounds };
  }

  get active(): boolean {
    return this.running;
  }

  /** Bring the sounds and the hint up. */
  start(): void {
    if (this.running) return;
    this.running = true;
    this.level = this.levelNow = 1;
    this.keysPrev = this.keysHeld = 0;
    this.gainKeysPrev = this.gainKeysHeld = 0;
    const a = this.ctx.audio;
    const m = this.state.match;
    this.staticH = a.play(this.ids.static, { loop: true, volume: TUNING_MIX.static * (1 - m) * (1 - m), position: this.opts.at, refDistance: 1.5, fadeIn: 0.4 });
    this.toneH = a.play(this.ids.tone, { loop: true, volume: TUNING_MIX.tone * m, position: this.opts.at, refDistance: 1.5, noCaption: true, fadeIn: 0.4 });
    this.hint = this.ctx.data.ui.hud.tuneHint;
    this.hintKey = '';
    this.showHint();
    this.updateKnob();
  }

  /** Sounds down, hint off (the picture stays as it was). */
  stop(fade = 0.5): void {
    if (!this.running) return;
    this.running = false;
    this.staticH?.stop(fade);
    this.toneH?.stop(fade);
    this.staticH = this.toneH = null;
    this.ctx.hud.setPrompt(null, '');
  }

  /** Knock the dial off target (a surge through the set): snow on the tube, the hold drops. */
  knock(dv: number): void {
    this.state.knock(dv);
    this.scope.disturb(1);
    this.updateKnob();
  }

  /** One frame: input -> dial -> hold/lock -> sound and picture. */
  update(dt: number): void {
    const st = this.state;
    if (this.running) {
      const inp = this.ctx.input.dialInput();
      // the keys: a press is one click, a hold eases up from a slow creep (TuningState.keyDelta)
      const k = inp.keys;
      const pressed = k !== 0 && k !== this.keysPrev;
      this.keysHeld = pressed || k === 0 ? 0 : this.keysHeld + dt;
      this.keysPrev = k;
      // one mouse / stick axis at a time when the puzzle has the second knob
      let mx = inp.mouse;
      let my = inp.mouseY;
      let sx = inp.stick;
      let sy = inp.stickY;
      if (st.hasGain) {
        if (Math.abs(my) < Math.abs(mx) * AXIS_DOMINANCE) my = 0;
        else if (Math.abs(mx) < Math.abs(my) * AXIS_DOMINANCE) mx = 0;
        if (Math.abs(sy) < Math.abs(sx) * AXIS_DOMINANCE) sy = 0;
        else if (Math.abs(sx) < Math.abs(sy) * AXIS_DOMINANCE) sx = 0;
      }
      const dv = TuningState.dialDelta(st.def, mx, inp.wheel, 0, sx, inp.triggers, dt) + TuningState.keyDelta(st.def, k, this.keysHeld, pressed, dt);
      st.turn(dv * st.turnScale);
      let ticks = st.ticks;
      if (st.hasGain) {
        const gk = inp.keysY;
        const gPressed = gk !== 0 && gk !== this.gainKeysPrev;
        this.gainKeysHeld = gPressed || gk === 0 ? 0 : this.gainKeysHeld + dt;
        this.gainKeysPrev = gk;
        const gv = TuningState.gainDelta(st.def, my, sy, dt) + TuningState.gainKeyDelta(st.def, gk, this.gainKeysHeld, gPressed, dt);
        st.turnGain(gv * st.gainTurnScale);
        ticks += st.gainTicks;
      }
      this.tickBudget = Math.min(1, this.tickBudget + dt * TICK_HZ);
      if (ticks > 0 && this.tickBudget >= 1) {
        this.tickBudget -= 1;
        this.ctx.audio.play(this.ids.tick, { volume: TUNING_MIX.tick, position: this.opts.at, refDistance: 1.5, rate: 0.9 + st.value * 0.25, noCaption: true });
      }
      const layer = st.layer;
      const drift0 = st.driftOffset;
      st.update(dt);
      // the wander shows as interference on the tube (its speed, frequency units a second)
      this.scope.interference(dt > 0 ? Math.min(1, (Math.abs(st.driftOffset - drift0) / dt) * INTERFERENCE_PER_RATE) : 0);
      if (st.justLocked) {
        this.scope.locked();
        this.ctx.audio.play(this.ids.lock, { volume: TUNING_MIX.lock, position: this.opts.at, refDistance: 1.5 });
        this.onLock?.(layer);
      }
      const m = st.match;
      const off = 1 - m;
      this.levelNow += (this.level - this.levelNow) * Math.min(1, dt * 5);
      const lv = this.levelNow;
      this.staticH?.setVolume(lv * TUNING_MIX.static * off * off, 0.08);
      this.toneH?.setVolume(lv * TUNING_MIX.tone * (0.15 + 0.85 * m), 0.08);
      this.toneH?.setRate(TONE_RATE_OFF + (1 - TONE_RATE_OFF) * m + (st.done ? 0 : 0.02 * Math.sin(st.value * 40) * off), 0.08);
      this.updateKnob();
      // the hint stays off while a scripted interruption holds the dial
      if (st.frozen) {
        if (this.hintKey) this.ctx.hud.setPrompt(null, '');
        this.hintKey = '';
      } else this.showHint();
    }
    this.scope.update(dt, st);
  }

  private updateKnob(): void {
    const k = this.knob;
    if (k) k.rotation.z = -(this.state.value - 0.5) * KNOB_TRAVEL;
    const g = this.gainKnob;
    if (g) g.rotation.z = -(this.state.gainValue - 0.5) * GAIN_KNOB_TRAVEL;
  }

  /**
   * "TUNE" with every way the dial turns on the device in use (it follows the last
   * device): the mouse and the bound left / right keys (ui.json hud.tuneKeys,
   * "MOUSE / A D"), or the look stick and the triggers on a pad (hud.tunePad,
   * "R STICK / LT RT", the stick by pad layout). Rebuilt only when the device, a
   * binding or the layout changes.
   */
  private showHint(): void {
    const ctx = this.ctx;
    const pad = ctx.input.lastDevice === 'gamepad';
    const l = ctx.settings.binding('left');
    const r = ctx.settings.binding('right');
    const layout = ctx.settings.get('padLayout');
    const gen = padGlyphGeneration();
    const two = this.state.hasGain;
    const u = two ? ctx.settings.binding('forward') : '';
    const d = two ? ctx.settings.binding('back') : '';
    if (pad === this.hintPad && l === this.hintL && r === this.hintR && u === this.hintU && d === this.hintD && layout === this.hintLayout && gen === this.hintGen && this.hintKey) return;
    this.hintU = u;
    this.hintD = d;
    this.hintGen = gen;
    this.hintPad = pad;
    this.hintL = l;
    this.hintR = r;
    this.hintLayout = layout;
    const c = ctx.data.ui.controls;
    const hud = ctx.data.ui.hud;
    const stick = c.sticks[layout]?.look ?? c.sticks.standard.look;
    if (two) {
      this.hintKey = pad
        ? fill(hud.tunePad2, { stick, lt: padLabel(c, 6), rt: padLabel(c, 7) })
        : fill(hud.tuneKeys2, { left: keyLabel(l), right: keyLabel(r), up: keyLabel(u), down: keyLabel(d) });
    } else {
      this.hintKey = pad ? fill(hud.tunePad, { stick, lt: padLabel(c, 6), rt: padLabel(c, 7) }) : fill(hud.tuneKeys, { left: keyLabel(l), right: keyLabel(r) });
    }
    ctx.hud.setPrompt(this.hint, this.hintKey);
  }

  dispose(): void {
    this.stop(0);
    this.scope.dispose();
  }
}
