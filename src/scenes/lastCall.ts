import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import { NightApartmentScene } from './apartmentNight/NightApartment';
import { SCARE_ASSETS } from '../scares/ScareSystem';
import { FreezeRamp } from './apartmentNight/freezeRamp';
import type { NightStep } from './apartmentNight/routine';
import { ATTACK_MARKS } from '../audio/nightFoley';
import { SPEAKER_REF_DISTANCE, SPEAKER_ROLLOFF } from '../dialogue/DialogueSystem';
import * as THREE from 'three';

const _ear = new THREE.Vector3();
const CALL_STEPS: readonly { line: string; step: NightStep }[] = [{ line: '1_6_030_peter', step: 'locks' }];
const _eye = new THREE.Vector3();

/**
 * 1.6 "The Last Call": several nights later, the same routine, the same call, until the call
 * changes. Script.md 1.6: "Starts identical to 1.5. Same route, same narration. Players
 * should feel safe. Then the call changes, and the player's controls slowly lock as Leah
 * freezes by the window." The emotional peak of Act 1 is sound only: nothing is shown.
 *
 * The room, the routine and the call's plumbing are NightApartmentScene's
 * (src/scenes/apartmentNight/NightApartment.ts). The opening (cutscenes.json `1_6_open`) is
 * 1.5's shot under a different card ("Several nights later."). The call (dialogue.json
 * `1_6_call`, on speaker, `hangUp: false`), beat by beat (the line ids drive this scene,
 * onCallLine):
 *  - 010-030: the same narration (no line waits on a chore: the call runs on its own).
 *  - 040, "[Silence on the line ...]": his suit's static comes up on the line
 *    (`sfx.line.static` through the phone's loudspeaker, `lineStatic`), his footsteps a little
 *    louder in the quiet (`lineStepsSilence`), the room's beds start down (`bedsSilence`). The
 *    routine's objective goes down without its cue and no further chore comes up (FEEL p4r3 #5).
 *  - 060 on ("Hang on."): the objective is the window (`1_6_window`); Peter's 120 waits for her
 *    there only a breath (`1_6_window_seen`, dialogue.json timeout 5 s: FEEL p4r9 #1, a 45 s wait
 *    stalled the attack in dead air): the call runs on its own timing wherever she is.
 *  - 100 ("it's bending"): the static on the line bends, its rate wandering (`bendDepth`).
 *  - 120 ("It's still there. Lee Lee, it's still..."): she freezes. FreezeRamp
 *    (apartmentNight/freezeRamp.ts) takes the walk away over `freezeMove` s and slows the look
 *    to `freezeLookFloor` over `freezeLook` s, both eased, never a snap; once both have
 *    arrived the input is locked outright (owner `1_6:freeze`) for the rest of the scene.
 *    The picture narrows with her (vignette to `freezeVignette`, desaturate to
 *    `freezeDesaturate`, over the same look ramp). The room's beds go further down
 *    (`bedsFreeze`). She freezes wherever she stands; away from the window her head eases toward
 *    it (freezeLookPull: a damped pull at `freezeLookPullRate` /s for `freezeLookPull` s, faded
 *    in and out, before the lock; never a snap), and the window objective goes down.
 *  - 130-160: the attack, one designed take (`sfx.line.attack`, nightFoley.ts lineAttack, its
 *    sections ATTACK_MARKS: the four sound lines' durations match them) out of the phone's
 *    loudspeaker at `attackVolume`; the walking steps and the static stop under it.
 *  - 160, "[The line drops]": the open line's hiss cuts (DialogueSystem.dropLine), the room
 *    falls to almost nothing (`bedsDrop`) and every static in it dies with him: the scare
 *    library's static cut-out (scares.json `1_6_drop`: the suit's standby screen, the set's
 *    picture and its light, the beds a further -8 dB) held through "Peta?", then creeping back.
 *  - 170 / 180: "Peta?" ... "Peter?" into the dead line (Leah's voice, in the room).
 *  - 190: three soft beeps (`sfx.phone.ended`), CALL ENDED on the phone's LCD.
 * Then `holdAfter` s of the room with her standing there, a slow fade (`fadeOutEnd`), and the
 * next scene. No jump scare (the demo's four are 1.3, 1.7, 2.6 and 2.7).
 *
 * Unreal: the call is a DT_DialogueSequences row; its line events drive a level Blueprint
 * timeline (the line static's volume and pitch, the bed levels as Submix sends); the freeze is
 * a timeline on the player controller (FreezeRamp's curves on the movement and look input
 * scales, then DisableInput); the narrowing is a post-process blend (vignette, saturation).
 */
export default class LastCall extends NightApartmentScene {
  readonly assets = [...NightApartmentScene.NIGHT_ASSETS, ...SCARE_ASSETS, 'sfx.line.static', 'sfx.line.attack', 'sfx.phone.ended'];
  protected readonly sleeps = false;

  private freeze = new FreezeRamp({ moveSeconds: 5, lookSeconds: 12, lookFloor: 0.12 });
  private frozenLocked = false;
  private broken = false;
  /** From the silence on the line (040): the routine stops handing out chores (her attention is on the phone). */
  private hushed = false;
  private bendT = -1;
  private bendStep = 0;
  private lineStatic: AudioHandle | null = null;
  /** The attack's take (its scream and burst are lifted over the rest: burst). */
  private attack: AudioHandle | null = null;
  /** From "It's still there" on: she is frozen where she stands, the window's hint is done. */
  private froze = false;
  private baseVignette = 0;
  private baseDesat = 0;
  private ended = false;
  private lt = {
    lineStatic: 0.07, lineStepsSilence: 1.35, bedsSilence: 0.6, bedsFreeze: 0.35, bedsDrop: 0.12, bendDepth: 0.16,
    freezeVignette: 1.5, freezeDesaturate: 0.35, attackVolume: 1.1, beepsVolume: 0.8, holdAfter: 4, fadeOutEnd: 3.5,
    burstLiftDb: 1, burstMaxDb: 10, burstDistanceScale: 1.8,
    freezeFovPush: 3, freezeFovSeconds: 30, freezeDrift: 0.3,
    freezeLookPull: 7, freezeLookPullRate: 0.9, freezeLookNear: 1.6, freezeLookOffDeg: 60,
  };
  /** Seconds the freeze's look toward the window has run (-1: none; freezeLookPull). */
  private pullT = -1;
  /**
   * The frozen picture breathes (FEEL p4r5 #8: ~40 s of one identical frame): from the freeze on,
   * a slow lens push of `freezeFovPush` degrees over `freezeFovSeconds` (the street pressing in as
   * the steps come on), and once the input is locked a held-breath drift of her eyes, at most
   * `freezeDrift` degrees, two slow incommensurate sines (no allocation): nothing new to see, only
   * that she is a person standing very still. The FOV at the freeze (-1 before), the drift's clock
   * and the offset it last added (so the drift never accumulates).
   */
  private freezeFov0 = -1;
  private driftT = 0;
  private driftYaw = 0;
  private driftPitch = 0;

  constructor(ctx: GameContext) {
    super('1_6', ctx);
  }

  protected override loadTuning(): void {
    const v = (k: string, fb: number): number => this.tuningValue(k, fb);
    const l = this.lt;
    l.lineStatic = v('lineStatic', l.lineStatic);
    l.lineStepsSilence = v('lineStepsSilence', l.lineStepsSilence);
    l.bedsSilence = v('bedsSilence', l.bedsSilence);
    l.bedsFreeze = v('bedsFreeze', l.bedsFreeze);
    l.bedsDrop = v('bedsDrop', l.bedsDrop);
    l.bendDepth = v('bendDepth', l.bendDepth);
    l.freezeVignette = v('freezeVignette', l.freezeVignette);
    l.freezeDesaturate = v('freezeDesaturate', l.freezeDesaturate);
    l.attackVolume = v('attackVolume', l.attackVolume);
    l.beepsVolume = v('beepsVolume', l.beepsVolume);
    l.holdAfter = v('holdAfter', l.holdAfter);
    l.fadeOutEnd = v('fadeOutEnd', l.fadeOutEnd);
    l.burstLiftDb = v('burstLiftDb', l.burstLiftDb);
    l.burstMaxDb = v('burstMaxDb', l.burstMaxDb);
    l.burstDistanceScale = v('burstDistanceScale', l.burstDistanceScale);
    l.freezeFovPush = v('freezeFovPush', l.freezeFovPush);
    l.freezeFovSeconds = v('freezeFovSeconds', l.freezeFovSeconds);
    l.freezeDrift = v('freezeDrift', l.freezeDrift);
    l.freezeLookPull = v('freezeLookPull', l.freezeLookPull);
    l.freezeLookPullRate = v('freezeLookPullRate', l.freezeLookPullRate);
    l.freezeLookNear = v('freezeLookNear', l.freezeLookNear);
    l.freezeLookOffDeg = v('freezeLookOffDeg', l.freezeLookOffDeg);
    this.freeze = new FreezeRamp({
      moveSeconds: v('freezeMove', 5),
      lookSeconds: v('freezeLook', 12),
      lookFloor: v('freezeLookFloor', 0.12),
    });
  }

  protected override enterNight(ctx: GameContext): void {
    this.freeze.reset();
    this.frozenLocked = false;
    this.broken = false;
    this.hushed = false;
    this.ended = false;
    this.freezeFov0 = -1;
    this.driftT = this.driftYaw = this.driftPitch = 0;
    this.bendT = -1;
    this.lineStatic = null;
    this.attack = null;
    this.froze = false;
    this.pullT = -1;
    this.baseVignette = ctx.renderer.vignette;
    this.baseDesat = ctx.renderer.desaturate;
  }

  /** From "somebody's behind me" the routine is over: the window, then nothing. */
  protected override objectiveOverride(): NightStep | null {
    if (!this.broken) return null;
    return this.routine.windowSeen || this.froze ? null : 'window';
  }

  /**
   * The routine decides the objective until the line goes quiet (040): from there no chore (the
   * line taken down without its cue; the kettle still boils and clicks on its own), until "Hang
   * on." (060) gives her the window; once she has looked, nothing.
   */
  protected override refreshObjective(ctx: GameContext, quiet = false): void {
    if ((this.hushed && !this.broken) || (this.broken && (this.routine.windowSeen || this.froze))) {
      if (ctx.objectives.current) ctx.objectives.clear();
      return;
    }
    super.refreshObjective(ctx, quiet);
  }

  /** The routine moves on with the talk: the locks from his second line (the hush and "Hang on." take over after). */
  protected override callSteps(): readonly { line: string; step: NightStep }[] {
    return CALL_STEPS;
  }

  private playAtPhone(id: string, volume: number, loop = false): AudioHandle {
    const h = this.ctx.audio.play(id, { handset: true, position: this.phone.speaker, refDistance: 1.6, rolloff: 0.55, reverb: 0.2, volume, loop, noCaption: true });
    return this.track(h, 0.3);
  }

  protected override onCallLine(ctx: GameContext, id: string): void {
    switch (id) {
      case '1_6_040_sound':
        // silence on the line: just his suit's static and his footsteps
        this.lineStatic = this.playAtPhone('sfx.line.static', 0.001, true);
        this.lineStatic.setVolume(this.lt.lineStatic, 2.5);
        this.steps?.setVolume(this.tune.stepsVolume * this.lt.lineStepsSilence, 2);
        this.bedsTo(this.lt.bedsSilence, 6);
        this.hushed = true;
        this.refreshObjective(ctx);
        break;
      case '1_6_060_peter':
        // "Hang on.": her attention follows his, to the window
        this.broken = true;
        this.refreshObjective(ctx);
        break;
      case '1_6_100_peter':
        this.bendT = 0;
        this.bendStep = 0;
        this.lineStatic?.setVolume(this.lt.lineStatic * 1.4, 2);
        break;
      case '1_6_120_peter':
        this.froze = true;
        this.freeze.start();
        this.bedsTo(this.lt.bedsFreeze, 8);
        // frozen wherever she stands: the window objective goes; away from it her head turns to it
        this.refreshObjective(ctx);
        this.pullT = this.windowFar(ctx) || this.windowOffView(ctx) ? 0 : -1;
        break;
      case '1_6_130_sound':
        // the attack: one take, out of the phone; the walking line stops under it
        this.attack = this.playAtPhone('sfx.line.attack', this.lt.attackVolume);
        void this.burst();
        this.steps?.setVolume(0, 0.5);
        this.lineStatic?.setVolume(0, 0.8);
        this.bendT = -1;
        break;
      case '1_6_160_sound':
        // the line drops: the open line's hiss cuts, the room is almost gone
        ctx.dialogue.dropLine();
        this.lineStatic?.stop(0.05);
        this.lineStatic = null;
        this.bedsTo(this.lt.bedsDrop, 0.8);
        void ctx.scares.play('1_6_drop');
        break;
      case '1_6_190_sound':
        this.playAtPhone('sfx.phone.ended', this.lt.beepsVolume);
        break;
    }
  }

  /** The window's hint is not re-armed once she has frozen (the call's end, the hush after the drop). */
  protected override windowHintHeld(): boolean {
    return this.froze || this.routine.callOver;
  }

  /**
   * The scream that turns into the static (the take's ATTACK_MARKS scream .. drop) is the loudest
   * thing in 1.6: lifted over the rest of the take after the loudspeaker's clip (so it crackles
   * like an overdriven phone, not just turned up before it), by as much as her distance from the
   * phone has taken off it (the speaker's rolloff, counted `burstDistanceScale` times for the air
   * and room: from the window it is as loud as beside the table) plus `burstLiftDb`, at most `burstMaxDb`; back down as the line breaks up. Game time
   * (a pause holds it with the take).
   */
  private async burst(): Promise<void> {
    const h = this.attack;
    if (!h || !(await this.wait(ATTACK_MARKS.scream - 0.05))) return;
    if (this.attack !== h) return;
    this.ctx.activeCamera.getWorldPosition(_ear);
    const d = _ear.distanceTo(this.phone.speaker);
    const ref = SPEAKER_REF_DISTANCE;
    const lost = d > ref ? -20 * Math.log10(ref / (ref + SPEAKER_ROLLOFF * (d - ref))) : 0;
    const db = Math.min(this.lt.burstMaxDb, Math.max(0, lost * this.lt.burstDistanceScale + this.lt.burstLiftDb));
    this.burstDb = db;
    h.setVolume(this.lt.attackVolume * Math.pow(10, db / 20), 0.12);
    if (!(await this.wait(ATTACK_MARKS.drop - ATTACK_MARKS.scream))) return;
    if (this.attack === h) h.setVolume(this.lt.attackVolume, 0.05);
  }

  /**
   * Whether she is away from the window when she freezes: further than `freezeLookNear` m from its
   * glass (at it, the look is hers: the lean and the street). Allocation-free.
   */
  private windowFar(ctx: GameContext): boolean {
    const g = this.set.windowGlass;
    if (g.isEmpty()) return false;
    g.getCenter(_ear);
    const p = ctx.player.position;
    return Math.hypot(_ear.x - p.x, _ear.z - p.z) > this.lt.freezeLookNear;
  }

  /**
   * Whether she is turned away from the window (FEEL p4r10 #8: at the window, turned to the kitchen,
   * the freeze locked her facing the counter): the glass more than `freezeLookOffDeg` off her view
   * across the floor. Allocation-free.
   */
  private windowOffView(ctx: GameContext): boolean {
    const g = this.set.windowGlass;
    if (g.isEmpty()) return false;
    g.getCenter(_ear);
    const p = ctx.player;
    const dx = _ear.x - p.position.x;
    const dz = _ear.z - p.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-3) return false;
    // her facing across the floor: yaw 0 looks down -Z
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    return (dx * fx + dz * fz) / d < Math.cos(THREE.MathUtils.degToRad(this.lt.freezeLookOffDeg));
  }

  /**
   * The freeze away from the window (FEEL p4r9 #1), or turned away from it at it (FEEL p4r10 #8): her head eases toward the glass, a damped pull at
   * `freezeLookPullRate` /s that fades in over 0.6 s and lets go after `freezeLookPull` s (before the
   * lock's drift takes over), as 1.7's suitLookPull: never a snap. Allocation-free.
   */
  private freezeLookPull(dt: number, ctx: GameContext): void {
    this.pullT += dt;
    const dur = this.lt.freezeLookPull;
    if (this.pullT > dur || this.frozenLocked) {
      this.pullT = -1;
      return;
    }
    const p = ctx.player;
    this.set.windowGlass.getCenter(_ear);
    const ex = p.position.x, ez = p.position.z;
    const ey = p.camera.getWorldPosition(_eye).y;
    let yaw = Math.atan2(-(_ear.x - ex), -(_ear.z - ez));
    yaw += Math.round((p.yaw - yaw) / (Math.PI * 2)) * Math.PI * 2;
    const pitch = Math.atan2(_ear.y - ey, Math.max(0.3, Math.hypot(_ear.x - ex, _ear.z - ez)));
    const fadeIn = Math.min(1, this.pullT / 0.6);
    const fadeOut = Math.max(0, Math.min(1, (dur - this.pullT) / 1));
    const k = (1 - Math.exp(-this.lt.freezeLookPullRate * dt)) * fadeIn * fadeIn * (3 - 2 * fadeIn) * fadeOut;
    p.yaw += (yaw - p.yaw) * k;
    p.pitch += (pitch - p.pitch) * k;
  }

  /** The look toward the window is running (smoke). */
  get pullingToWindow(): boolean {
    return this.pullT >= 0;
  }

  /** The burst's lift over the take (dB, debug and smoke). */
  burstDb = 0;

  protected override onCallEnded(_ctx: GameContext): void {
    void this.end();
  }

  private async end(): Promise<void> {
    if (this.ended) return;
    this.ended = true;
    if (!(await this.wait(this.lt.holdAfter))) return;
    if (!(await this.ctx.fade.to(1, this.lt.fadeOutEnd)) || !this.alive) return;
    this.bedsTo(0, 1);
    if (!(await this.wait(1.2))) return;
    this.advance({ fadeOut: 0 });
  }

  protected override updateNight(dt: number, ctx: GameContext): void {
    // ---- the static on the line bends (its rate wandering, retargeted every quarter second)
    if (this.bendT >= 0 && this.lineStatic) {
      this.bendT += dt;
      const step = Math.floor(this.bendT * 4);
      if (step !== this.bendStep) {
        this.bendStep = step;
        const depth = this.lt.bendDepth * Math.min(1, this.bendT / 3);
        this.lineStatic.setRate(1 + depth * Math.sin(this.bendT * 1.7) + depth * 0.4 * Math.sin(this.bendT * 5.3), 0.25);
      }
    }
    // ---- she freezes: the walk goes, the look slows, then nothing is left to give
    if (this.pullT >= 0) this.freezeLookPull(dt, ctx);
    if (this.freeze.active) {
      this.freeze.update(dt);
      const inp = ctx.input;
      inp.moveScale = this.freeze.move;
      inp.lookScale = this.freeze.look;
      const k = 1 - (this.freeze.look - this.freeze.opts.lookFloor) / (1 - this.freeze.opts.lookFloor);
      ctx.renderer.vignette = this.baseVignette + (this.lt.freezeVignette - this.baseVignette) * k;
      ctx.renderer.desaturate = this.baseDesat + (this.lt.freezeDesaturate - this.baseDesat) * k;
      if (this.freeze.done && !this.frozenLocked) {
        this.frozenLocked = true;
        inp.lock('1_6:freeze', { move: true, look: true });
      }
      // the frozen picture breathes: the slow push in (over the window's own lean, if she is in it)
      const p = ctx.player;
      if (this.freezeFov0 < 0) this.freezeFov0 = p.camera.fov;
      const u = Math.min(1, this.freeze.t / Math.max(1, this.lt.freezeFovSeconds));
      p.fovTarget = (p.fovTarget ?? this.freezeFov0) - this.lt.freezeFovPush * u * u * (3 - 2 * u);
      p.fovRate = 0.8;
      // and her eyes, held, not quite still (only once the look is hers no more)
      if (this.frozenLocked) {
        this.driftT += dt;
        const a = (this.lt.freezeDrift * Math.PI) / 180;
        const tt = this.driftT;
        const ramp = Math.min(1, tt / 4);
        const yaw = a * ramp * (0.7 * Math.sin(tt * 0.83) + 0.3 * Math.sin(tt * 2.11 + 1.3));
        const pitch = a * 0.6 * ramp * (0.75 * Math.sin(tt * 0.61 + 0.7) + 0.25 * Math.sin(tt * 1.73));
        p.yaw += yaw - this.driftYaw;
        p.pitch += pitch - this.driftPitch;
        this.driftYaw = yaw;
        this.driftPitch = pitch;
      }
    }
  }
}
