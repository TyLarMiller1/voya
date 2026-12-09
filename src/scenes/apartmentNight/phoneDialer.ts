import type { GameContext } from '../../core/Game';
import type { AudioHandle } from '../../audio/AudioSystem';
import { RING_SOUND, RINGBACK_SOUND, PICKUP_SOUND, DEFAULT_RING_PATTERN } from '../../dialogue/DialogueSystem';
import { CallScreen } from './callScreen';
import { keyLabel, padLabel, padGlyphGeneration } from '../../ui/keyLabel';

/**
 * Leah's own phone through the long night (1.7) and at dawn (1.8): the calls that are not
 * dialogue. DialogueSystem plays a call that connects (its lines, the open line, the hang-up);
 * this plays the two kinds of call that never get that far, or that the scene stages itself:
 *
 *  - `dial(name, spec)`: a call she makes that rings out. The phone comes up in her hand (ViewArms
 *    A_LeahArms_PhoneRead, the CallScreen on its `phone_screen`: the name, CALLING), the HUD panel
 *    shows the name and CALLING, the number goes through (DIAL_LEAD), then the ring-back sounds
 *    through the phone's little speaker (`sfx.phone.ringback`, the phone band, in the double-ring
 *    pattern), captioned "[Ringing on the line]" while it rings. After `spec.rings` cycles nobody
 *    has picked up: the line clicks dead, NO ANSWER on the panel and the LCD (NO_ANSWER_HOLD), the
 *    phone goes down. Resolves 'noAnswer', or 'stopped' (the scene
 *    exits, stop()); the Phone key does nothing while it rings (a second press is not a hang-up,
 *    as in DialogueSystem's redial). 1.7's redials of Peter and its call to Dana: "it rings out every time".
 *  - `incoming(name, spec)`: a call that rings in, staged by the scene (1.8's DANA): the phone in her
 *    hand rings (`sfx.phone.ring` bursts in the pattern, "[Phone ringing]"), the panel INCOMING
 *    with the ANSWER hint, the LCD's bell. The Phone key answers; after `spec.rings` cycles she
 *    answers on her own (a cinematic scene must not stall). Resolves 'answered' or 'stopped'; the
 *    scene then plays the call's lines (a phoneCall sequence without `ring`, so no second ring).
 *
 * Timing is game time from update(dt) (a pause freezes the ring with the game; the AudioContext
 * is suspended with it, so a burst in flight holds too); a burst is cut at the end of its "on"
 * step (`until` on the audio clock when it runs, else stopped on the next step). Nothing per
 * frame allocates. The ring's pattern and the ring-back's are the game's double ring
 * (DEFAULT_RING_PATTERN), as DialogueSystem rings.
 *
 * Unreal: BP_LeahPhone (a component on the player): DialOut / RingIn with a ring-cycle count, the
 * phone-in-hand montage, the LCD widget; the panel on the HUD subsystem.
 */

/** How a call rings (ring-back or bell). */
export interface DialSpec {
  /** Whole ring cycles before it rings out (dial) or she answers on her own (incoming). */
  rings: number;
  /** Per-burst volume (linear; the asset sets the level in the mix). */
  volume?: number;
  /** On/off seconds, alternating, starting with a burst (default: the double ring). */
  pattern?: readonly number[];
  /**
   * incoming() only: after `rings` cycles nobody answers: the call rings out (MISSED on the panel,
   * the LCD back to idle, the phone stays up) and resolves 'missed' (2.4: she may let PETA ring).
   */
  ringOut?: boolean;
}

export type DialResult = 'noAnswer' | 'stopped';
export type IncomingResult = 'answered' | 'missed' | 'stopped';

/** The number going through before the first ring-back burst (s). */
export const DIAL_LEAD = 0.9;
/** NO ANSWER held on the panel and the LCD after the ring-out, before the phone goes down (s). */
export const NO_ANSWER_HOLD = 2.6;
/** The ring-back through the phone's speaker held at arm's length (it is the earpiece's level x this). */
export const RINGBACK_SPEAKER = 0.55;
/** The click of the line going dead at the ring-out (the pickup sound, softer). */
const DEAD_LINE_CLICK = 0.35;
/** deadLine(): NO SIGNAL held on the panel after a press that cannot call (s). */
export const NO_SIGNAL_HOLD = 1.6;
/** deadLine()'s click: softer still than the ring-out's (the press reaches nothing). */
const NO_SIGNAL_CLICK = 0.22;

// ---- the phone in her hand (ViewArms A_LeahArms_PhoneRead: up by 0.68 s, held, lowered from 3.45, gone by 4.4) ----
// the take's own timings (art/build_fp_arms.py), as 1.2 holds it (okoyeShop.ts): pure animation constants
/** While held past the take's hold, it is re-entered at HOLD_FROM on reaching HOLD_LOOP (the two poses are a millimetre apart). */
const HOLD_LOOP = 3.3;
const HOLD_FROM = 1.0;
/** Put away: the take is entered here, where the hand starts down. */
const LOWER_FROM = 3.45;
const PHONE_TAKE = 'A_LeahArms_PhoneRead';

type Phase = 'idle' | 'lead' | 'ringback' | 'noAnswer' | 'incoming';

export class PhoneDialer {
  readonly screen: CallScreen;
  private phase: Phase = 'idle';
  private spec: Required<DialSpec> = { rings: 1, volume: 1, pattern: DEFAULT_RING_PATTERN, ringOut: false };
  private name = '';
  /** Seconds left in the phase's current step. */
  private t = 0;
  /** The pattern's step sounding (even = a burst, odd = quiet; -1 = before the first). */
  private step = -1;
  private rings = 0;
  private burst: AudioHandle | null = null;
  private caption: (() => void) | null = null;
  private resolveDial: ((r: DialResult) => void) | null = null;
  private resolveIn: ((r: IncomingResult) => void) | null = null;
  /** The phone take's clock while it is up (-1: not in hand). */
  private handT = -1;
  private handUp = false;
  /** The device and pad-glyph generation the ANSWER hint was labelled for (null: no hint up). */
  private hintDevice: 'kbm' | 'gamepad' | null = null;
  private hintGen = -1;
  /** Seconds left of deadLine()'s NO SIGNAL on the panel (0: none up). */
  private deadT = 0;

  constructor(private readonly ctx: GameContext) {
    const hud = ctx.data.ui.hud;
    this.screen = new CallScreen({ calling: hud.phoneDialing, incoming: hud.phoneIncoming, noAnswer: hud.phoneNoAnswer ?? 'NO ANSWER' });
  }

  /** A call (or its NO ANSWER) is up: the Phone key belongs to it. */
  get busy(): boolean {
    return this.phase !== 'idle';
  }

  /** The phase, for tests and the scene ('idle' | 'lead' | 'ringback' | 'noAnswer' | 'incoming'). */
  get state(): Phase {
    return this.phase;
  }

  /** Ring cycles heard in the call now up. */
  get ringCount(): number {
    return this.rings;
  }

  /** Call `name` (the panel's and the LCD's name): it rings out after `spec.rings` cycles. */
  dial(name: string, spec: DialSpec): Promise<DialResult> {
    this.stop();
    this.begin(name, spec);
    this.phase = 'lead';
    this.t = DIAL_LEAD;
    this.ctx.hud.showPhone(name, 'dialing');
    this.screen.show('calling', name);
    this.raise();
    return new Promise((res) => (this.resolveDial = res));
  }

  /** A call from `name` rings in; the Phone key answers (or she does, after `spec.rings` cycles). */
  incoming(name: string, spec: DialSpec): Promise<IncomingResult> {
    this.stop();
    this.begin(name, spec);
    this.phase = 'incoming';
    this.t = 0;
    this.ctx.hud.showPhone(name, 'incoming');
    this.showHint();
    this.screen.show('incoming', name);
    const cap = this.ctx.data.subtitles.captions[RING_SOUND];
    this.caption = cap ? this.ctx.hud.showCaption(cap.text, 3600, { priority: cap.priority }) : null;
    return new Promise((res) => (this.resolveIn = res));
  }

  /**
   * The Phone key pressed when no call can go out (1.7 once the night has closed in: FEEL p4r6 #7,
   * the press used to vanish): a dead click in the earpiece band and NO SIGNAL on the panel for
   * NO_SIGNAL_HOLD s, the phone staying down. No words. A press while it is up holds it again.
   * Ignored while a call is up (that call owns the key).
   */
  deadLine(name: string): void {
    if (this.phase !== 'idle') return;
    this.deadT = NO_SIGNAL_HOLD;
    this.ctx.hud.showPhone(name, 'noSignal');
    if (this.ctx.assets.has(PICKUP_SOUND)) this.ctx.audio.play(PICKUP_SOUND, { noCaption: true, phone: true, bus: 'voice', volume: NO_SIGNAL_CLICK });
  }

  /** True while deadLine()'s NO SIGNAL is on the panel. */
  get noSignalShown(): boolean {
    return this.deadT > 0;
  }

  private begin(name: string, spec: DialSpec): void {
    this.deadT = 0;
    this.name = name;
    this.spec = { rings: Math.max(1, spec.rings), volume: spec.volume ?? 1, pattern: spec.pattern && spec.pattern.length >= 2 ? spec.pattern : DEFAULT_RING_PATTERN, ringOut: !!spec.ringOut };
    this.step = -1;
    this.rings = 0;
  }

  /** Hang up / drop whatever is up: the ring, its caption, the panel; the phone goes down. Resolves 'stopped'. */
  stop(): void {
    if (this.phase === 'idle') return;
    this.end();
    this.lower();
    const d = this.resolveDial;
    const i = this.resolveIn;
    this.resolveDial = this.resolveIn = null;
    d?.('stopped');
    i?.('stopped');
  }

  /** The ring and its trappings go (the phone stays where it is). */
  private end(): void {
    this.phase = 'idle';
    this.burst?.stop(0.03);
    this.burst = null;
    this.caption?.();
    this.caption = null;
    this.hintDevice = null;
    this.ctx.hud.setPhoneHint(null);
    this.ctx.hud.hidePhone();
  }

  /** The phone comes up into her hand with the LCD on it. */
  raise(): void {
    const arms = this.ctx.player.arms;
    if (!arms.has(PHONE_TAKE) && !arms.rig) {
      // the rig loads on its first show: show it, then the take is there
      arms.show('leah');
    }
    if (!arms.has(PHONE_TAKE)) return;
    this.handUp = true;
    this.screen.attach(arms.part('phone_screen'));
    this.playHand(this.handT >= 0 && this.handT < LOWER_FROM ? Math.min(this.handT, HOLD_FROM) : 0);
  }

  /** The phone goes down out of the frame (the take's lowering), the LCD comes off the rig at its end. */
  lower(): void {
    if (!this.handUp) return;
    this.handUp = false;
    if (this.handT >= 0 && this.handT < LOWER_FROM) this.playHand(LOWER_FROM);
  }

  /** True while the phone is up in her hand. */
  get inHand(): boolean {
    return this.handUp;
  }

  private playHand(from: number): void {
    const arms = this.ctx.player.arms;
    arms.show('leah');
    this.handT = from;
    void arms.play(PHONE_TAKE, { then: 'hide', from }).then((done) => {
      // re-entered (the hold, the lowering) resolves false: only the take's real end takes the screen off
      if (!done) return;
      this.handT = -1;
      this.handUp = false;
      this.screen.detach();
    });
  }

  /** The ANSWER hint with the Phone key of the device in use (remembered, so a device change relabels it). */
  private showHint(): void {
    this.hintDevice = this.ctx.input.lastDevice === 'gamepad' ? 'gamepad' : 'kbm';
    this.hintGen = padGlyphGeneration();
    this.ctx.hud.setPhoneHint(this.phoneKey());
  }

  private phoneKey(): string {
    const ctx = this.ctx;
    return ctx.input.lastDevice === 'gamepad' ? padLabel(ctx.data.ui.controls, ctx.settings.padButton('phone')) : keyLabel(ctx.settings.binding('phone'));
  }

  /** Per frame (the scene's update): the ring pattern, the Phone key, the hand's hold, the LCD. */
  update(dt: number): void {
    const ctx = this.ctx;
    if (this.handT >= 0) {
      this.handT += dt;
      if (this.handUp && this.handT >= HOLD_LOOP) this.playHand(HOLD_FROM);
    }
    if (this.handT >= 0) this.screen.update(dt);
    if (this.deadT > 0) {
      this.deadT -= dt;
      if (this.deadT <= 0) {
        this.deadT = 0;
        if (this.phase === 'idle') ctx.hud.hidePhone();
      }
    }
    switch (this.phase) {
      case 'idle':
        return;
      case 'lead':
        // the Phone key is ignored while the call goes through and rings (FEEL p4r5 #3: a second
        // press silently hung up), as a redial in DialogueSystem ('dialing') ignores it
        this.t -= dt;
        if (this.t > 0) return;
        this.phase = 'ringback';
        this.step = -1;
        this.t = 0;
        {
          const cap = ctx.data.subtitles.captions[RINGBACK_SOUND];
          this.caption = cap ? ctx.hud.showCaption(cap.text, 3600, { priority: cap.priority }) : null;
        }
        return;
      case 'ringback':
        if (this.stepRing(dt, true)) {
          this.rings++;
          if (this.rings >= this.spec.rings) {
            // nobody: the line clicks dead, NO ANSWER, then the phone goes down
            this.end();
            this.phase = 'noAnswer';
            this.t = NO_ANSWER_HOLD;
            ctx.hud.showPhone(this.name, 'noAnswer');
            this.screen.show('noAnswer', this.name);
            if (ctx.assets.has(PICKUP_SOUND)) ctx.audio.play(PICKUP_SOUND, { noCaption: true, phone: true, bus: 'voice', volume: DEAD_LINE_CLICK });
          }
        }
        return;
      case 'noAnswer':
        this.t -= dt;
        if (this.t > 0) return;
        this.end();
        this.lower();
        {
          const d = this.resolveDial;
          this.resolveDial = null;
          d?.('noAnswer');
        }
        return;
      case 'incoming': {
        // the player picked up the pad (or put it down), or the glyph family changed: relabel the hint
        if (this.hintDevice !== null && ((ctx.input.lastDevice === 'gamepad' ? 'gamepad' : 'kbm') !== this.hintDevice || this.hintGen !== padGlyphGeneration())) this.showHint();
        const answer = ctx.input.wasPressed('phone');
        const rang = !answer && this.stepRing(dt, false) && ++this.rings >= this.spec.rings;
        if (!answer && !rang) return;
        this.end();
        const r = this.resolveIn;
        this.resolveIn = null;
        if (!answer && this.spec.ringOut) {
          // rung out: MISSED on the panel, the LCD back to its idle face; the phone stays in her hand
          ctx.hud.showPhone(this.name, 'missed');
          this.screen.show('idle');
          r?.('missed');
          return;
        }
        if (ctx.assets.has(PICKUP_SOUND)) ctx.audio.play(PICKUP_SOUND, { noCaption: true });
        r?.('answered');
        return;
      }
    }
  }

  /**
   * Step the on/off pattern on game time: a burst at the start of every even step (the ring-back
   * in the phone band at RINGBACK_SPEAKER, or the bell), cut at its end. True on the frame a whole
   * cycle has been heard.
   */
  private stepRing(dt: number, ringBack: boolean): boolean {
    const pattern = this.spec.pattern;
    this.t -= dt;
    let cycled = false;
    for (let guard = 0; guard <= pattern.length && this.t <= 0; guard++) {
      this.step++;
      if (this.step >= pattern.length) {
        // the last quiet step has passed: a whole cycle heard
        this.step = 0;
        cycled = true;
        // the cycle that ends the call (rings out / she answers): nothing more rings after it
        if (this.rings + 1 >= this.spec.rings) {
          this.burst?.stop(0.02);
          this.burst = null;
          break;
        }
      }
      const len = pattern[this.step];
      this.burst?.stop(0.02);
      this.burst = null;
      if (this.step % 2 === 0 && this.t + len > 0) {
        const id = ringBack ? RINGBACK_SOUND : RING_SOUND;
        if (this.ctx.assets.has(id)) {
          const ac = this.ctx.audio.ctx;
          const until = ac && ac.state === 'running' ? ac.currentTime + Math.max(0.05, this.t + len) : undefined;
          this.burst = this.ctx.audio.play(id, ringBack
            ? { noCaption: true, phone: true, bus: 'voice', volume: this.spec.volume * RINGBACK_SPEAKER, until }
            : { noCaption: true, volume: this.spec.volume, until });
        }
      }
      this.t += len;
    }
    return cycled;
  }

  dispose(): void {
    this.stop();
    this.screen.dispose();
  }
}
