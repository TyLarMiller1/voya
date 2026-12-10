import * as THREE from 'three';
import type { GameContext } from '../core/Game';
import { NightApartmentScene } from './apartmentNight/NightApartment';
import { SCARE_ASSETS } from '../scares/ScareSystem';
import { bakeCharacterLight } from './shared/characterLight';
import { figureArmed, type NightStep } from './apartmentNight/routine';

/**
 * 1.5 "The Two A.M. Call": Leah's night routine while Peter walks home from his shift on
 * speakerphone. Warm and safe on purpose (script.md 1.5: "It sets the template that 1.6
 * breaks"); the only wrong thing in it is out of the window.
 *
 * The room, the routine and the call's plumbing are NightApartmentScene's
 * (src/scenes/apartmentNight/NightApartment.ts): the opening card and wide shot
 * (cutscenes.json `1_5_open`), the phone ringing on the coffee table, the call on speaker
 * (dialogue.json `1_5_call`: it runs on its own, line after line at a walking pace; no line waits
 * on a chore or a key: the owner's Phase 8 note), the kettle, the locks, the tea, the window
 * (hers to do while he talks, or not).
 *
 * This scene adds the figure (scenes.json 1_5 mark `figure`): a suited eater standing in the
 * middle of the empty road below her window, three floors down, on the street lamp's long
 * reflection in the wet asphalt (a dark shape on the light, its chest screen the brightest cold
 * thing in the street, its spill on the road at its feet: scenes.json glows `figure_spill`; the
 * lamp's throw reaches it: `lamp_pool`'s second quad), face up toward her window, too still.
 * Leaning in at the glass (windowLeanFov; the lean carries her eye to windowLeanGap short of the
 * pane from anywhere in the window box) it reads at a glance. The look counts once it
 * has been in view `windowSeenHold` s. Peter's goodnight does not wait for it: if the call ends
 * before she has looked, it stays out there, the objective names the window, and it goes
 * `figureLingerHold` s after she has seen it (or she lies down never knowing).
 * Dread, not a jump scare: it is put there while the street is out of her view (once the
 * locks are done or the tea is poured, from his joke on (`1_5_050_peter`: the second half of the
 * call), or as soon as the window is the step named: routine.ts figureArmed), so she finds it when she goes to the window
 * as she does every night. A player already at the glass when it is armed (window first, no chores:
 * FEEL p4r8 #1) sees it come in under the lamp: the scare library's flicker `1_5_lamp_arrive`
 * stutters the sodium lamp and in its first dark step (REDUCE FLASHING: its dimmest) the figure is
 * there, so it never pops in and the call never waits on an empty street; nothing moves, nothing sounds (it is
 * 13 m away behind glass: the eaters' static is silent past ~13 m, threatCurve.ts). The room
 * answers instead: the suit on its charger by the door hisses a little higher
 * (`suitRate`, `suitGain`), the fridge's compressor cuts out (`fridgeStop` s after she sees
 * it) and the room is quieter for it. Peter, who does not know, says goodnight.
 * When the call ends the figure is gone: if she is watching, the street lamp stutters (the scare
 * library's flicker, scares.json `1_5_lamp` on target `1_5_lamp`: the lamp's emissive and its
 * light pool; no jump, no sting) and in its first dark step the pavement is empty (with REDUCE
 * FLASHING the flicker is eased and never goes dark: the figure goes at its dimmest, `CALM_DARK`);
 * if she is not watching, it has simply gone when she looks again. Then "Get some sleep": the
 * couch (`1_5_sleep`), a slow fade, the next scene.
 *
 * Unreal: BP_SuitedFigure on the DT_Marks `1_5__figure` row (its head bone posed up by
 * `figureHeadUp` deg, no idle), spawned from the level Blueprint on the routine's
 * locks/pour event when the street is off-screen (WasRecentlyRendered false), destroyed
 * on the call's end at the first dark key of the DT_Scares `1_5_lamp` flicker curve
 * (MI_StreetLamp emissive scalar).
 */

/** The darkest the lamp gets in REDUCE FLASHING's eased flicker (scareLogic calmLevel's floor, 0.4) plus a margin. */
const CALM_DARK = 0.42;
/** The apartment's night glows the street lamp makes (sets.json apartment): they stutter with it. */
const LAMP_GLOWS = ['street_halo', 'street_wet'] as const;

/** The street figure's screen tint (the same cold static as the city's figures). */
const FIG_SCREEN_TINT = '#dce8ff';
const _eye = new THREE.Vector3();
const CALL_STEPS: readonly { line: string; step: NightStep }[] = [{ line: '1_5_030_peter', step: 'locks' }, { line: '1_5_070_peter', step: 'window' }];

export default class TwoAmCall extends NightApartmentScene {
  readonly assets = [...NightApartmentScene.NIGHT_ASSETS, ...SCARE_ASSETS, 'model.figure'];
  protected readonly sleeps = true;

  private figure!: THREE.Object3D;
  /** Its screen's cold spill on the wet road at its feet (scenes.json 1_5 glows figure_spill): shown and gone with it. */
  private spill!: THREE.Mesh;
  private readonly figHead = new THREE.Vector3();
  private shown = false;
  private gone = false;
  private seenT = -1;
  private stuttering = false;
  /** It is coming in under the lamp's stutter (1_5_lamp_arrive) while she watches. */
  private arriving = false;
  private fridgeStopped = false;
  private suitBase = 0.45;
  private ft = { headUp: 28, neckUp: 12, suitRate: 1.07, suitGain: 0.62, fridgeStop: 2.2, screenGain: 1.5, frameRate: 1.6, frameDeg: 17 };
  /**
   * Where her look settles when she leans in on it (scenes.json 1_5 mark `street_look`, just above
   * its feet): the figure then stands in the upper middle of the view, clear of the subtitle band
   * (FEEL p4r9 #4: aimed at the lamp's pool it stood bottom-centre, under the plates).
   */
  private readonly framePt = new THREE.Vector3();
  /** The call is waiting on the window (after 1_5_080, before she has looked): his walk comes up on the line. */
  private waitingOnWindow = false;
  /** After the call, the objective waits until the street has been held empty a beat (sleepObjectiveAfter). */
  private sleepReady = false;
  private sleepAfter = 3.5;
  /** The call has reached its second half (his joke): the figure may be put out there whatever she has done. */
  private callHalf = false;
  /** The call ended before she looked out: it is still in the road, waiting to be seen. */
  private lingering = false;
  private lingerHold = 2.2;

  constructor(ctx: GameContext) {
    super('1_5', ctx);
  }

  protected override loadTuning(): void {
    const v = (k: string, fb: number): number => this.tuningValue(k, fb);
    this.ft.headUp = v('figureHeadUp', this.ft.headUp);
    this.ft.neckUp = v('figureNeckUp', this.ft.neckUp);
    this.ft.suitRate = v('suitRate', this.ft.suitRate);
    this.ft.suitGain = v('suitGain', this.ft.suitGain);
    this.ft.fridgeStop = v('fridgeStop', this.ft.fridgeStop);
    this.ft.screenGain = v('figureScreenGain', this.ft.screenGain);
    this.ft.frameRate = v('figureFrameRate', this.ft.frameRate);
    this.ft.frameDeg = v('figureFrameDeg', this.ft.frameDeg);
    this.sleepAfter = v('sleepObjectiveAfter', this.sleepAfter);
    this.lingerHold = v('figureLingerHold', this.lingerHold);
  }

  /**
   * The call runs on its own (no line waits on a chore). In its two longer pauses, before "You
   * laughed" and before "I'm at the door", his steps and his breath come up on the speaker
   * (`lineStepsWaitVolume`), so the line stays alive and he is still out there walking. From his
   * joke on the figure may be in the street (callHalf).
   */
  protected override onCallLine(_ctx: GameContext, id: string): void {
    if (id === '1_5_050_peter') this.callHalf = true;
    if (id === '1_5_080_leah' || id === '1_5_060_leah') this.lineWait(true);
    else if (id === '1_5_070_peter' || id === '1_5_090_peter') this.lineWait(false);
  }

  /** The routine moves on with the talk: the locks from his joke's set-up, the window from "You laughed". */
  protected override callSteps(): readonly { line: string; step: NightStep }[] {
    return CALL_STEPS;
  }

  private lineWait(on: boolean): void {
    if (this.waitingOnWindow === on) return;
    this.waitingOnWindow = on;
    this.steps?.setVolume(on ? this.tune.stepsWait : this.tune.stepsVolume, on ? 2.5 : 1.2);
  }

  protected override buildExtra(): void {
    const m = this.mark('figure');
    this.figure = this.addModel('model.figure', m.pos, m.yaw, { name: 'figure_window' });
    // face up at her window: the neck and the head bent back (no idle: it stands too still)
    const bend = (name: string, deg: number): void => {
      const b = this.figure.getObjectByName(name);
      if (b) b.rotateX(-THREE.MathUtils.degToRad(deg));
    };
    bend('neck_01', this.ft.neckUp);
    bend('head', this.ft.headUp);
    // lit, not a cut-out: the sodium lamp straight overhead on its shoulders and its upturned
    // face, its chest screen's cold under-glow on its chin and hands (scenes.json 1_5
    // characterLights `figure_lamp`), so from three floors up it reads as a face looking up
    bakeCharacterLight(this.figure, this.characterLight('figure_lamp'), (o, g) => this.ownGeometry(o, g), (mat) => this.own(mat));
    // its screens bright on a copy of their own: the lit box is what reads from three floors up
    this.figure.traverse((o) => {
      const s = o as THREE.Mesh;
      if (s.isMesh && (s.name === 'screen_front' || s.name === 'screen_back')) this.liveScreen(s, undefined, this.ft.screenGain, FIG_SCREEN_TINT);
    });
    this.figure.visible = false;
    this.spill = this.sceneGlow('figure_spill');
    this.spill.visible = false;
    this.figHead.set(m.pos[0], m.pos[1] + 1.55, m.pos[2]);
    this.framePt.set(...this.mark('street_look').pos);
  }

  /**
   * Leaning in at the glass with the figure out there and her view within `figureFrameDeg` of it, her
   * look eases to frame it (a damped pitch toward `framePt` at `figureFrameRate` /s; never a lock:
   * her own look still moves her), so it reads in the upper middle of the view, over the captions.
   * Allocation-free.
   */
  private frameFigure(dt: number, ctx: GameContext): void {
    const p = ctx.player;
    p.camera.getWorldPosition(_eye);
    const dx = this.framePt.x - _eye.x, dz = this.framePt.z - _eye.z;
    const pitch = Math.atan2(this.framePt.y - _eye.y, Math.max(0.3, Math.hypot(dx, dz)));
    let yaw = Math.atan2(-dx, -dz);
    yaw += Math.round((p.yaw - yaw) / (Math.PI * 2)) * Math.PI * 2;
    const lim = THREE.MathUtils.degToRad(this.ft.frameDeg);
    if (Math.abs(yaw - p.yaw) > lim || Math.abs(pitch - p.pitch) > lim) return;
    p.pitch += (pitch - p.pitch) * (1 - Math.exp(-this.ft.frameRate * dt));
  }

  protected override enterNight(ctx: GameContext): void {
    this.shown = this.gone = false;
    this.callHalf = this.lingering = false;
    this.waitingOnWindow = false;
    this.sleepReady = false;
    this.seenT = -1;
    this.stuttering = false;
    this.arriving = false;
    this.fridgeStopped = false;
    this.showFigure(false);
    this.suitBase = 0.45;
    this.set.streetLampMat.emissiveIntensity = 1;
    this.poolMat.opacity = this.poolBase;
    for (const id of LAMP_GLOWS) {
      const g = this.set.glows.get(id);
      if (g) g.mat.opacity = g.base;
    }
    // the window's look is at the figure's face (it is the thing to see)
    this.windowTarget.copy(this.figHead);
    // the lamp the scare library stutters when the call ends (scares.json 1_5_lamp)
    ctx.scares.target('1_5_lamp', {
      materials: [this.set.streetLampMat],
      at: this.figHead,
      onLevel: (k) => this.lampLevel(k, ctx),
    });
  }

  /** The window counts only once there is something out there to see. */
  protected override windowCounts(): boolean {
    return this.shown && !this.gone;
  }

  protected override onRoutine(ctx: GameContext, what: string): void {
    if (what === 'window') {
      this.seenT = 0;
      this.lineWait(false);
      // the suit by the door answers it: its hiss a little higher, its screen a little brighter
      this.suitHiss?.setRate(this.ft.suitRate, 3);
      // seen after the goodnight: held a moment, then the lamp stutters and it is gone
      if (this.lingering) {
        this.lingering = false;
        this.sleepReady = false;
        void this.leaveAfter(ctx);
      }
    }
  }

  protected override onCallEnded(ctx: GameContext): void {
    if (!this.shown || this.gone) {
      this.gone = true;
      this.showFigure(false);
      void this.sleepLater(ctx);
      return;
    }
    // she has not looked out yet: it stays in the road and the objective names the window
    // (objectiveOverride); the couch is hers too (she may lie down never knowing)
    if (!this.routine.windowSeen) {
      this.lingering = true;
      this.sleepReady = true;
      return;
    }
    this.leave(ctx);
  }

  /** Seen after the call: `figureLingerHold` s of it looking up at her, then it goes. */
  private async leaveAfter(ctx: GameContext): Promise<void> {
    if (!(await this.wait(this.lingerHold))) return;
    this.leave(ctx);
  }

  /** After the call, still out there and not yet seen: the window is the one thing left before sleep. */
  protected override objectiveOverride(): 'window' | null {
    return this.lingering && !this.routine.windowSeen ? 'window' : null;
  }

  /** It goes: under the lamp's stutter if she is watching, simply gone if she is not; then sleep. */
  private leave(ctx: GameContext): void {
    if (!this.streetInView()) {
      this.vanish(ctx);
      void this.sleepLater(ctx);
      return;
    }
    this.stuttering = true;
    void ctx.scares.play('1_5_lamp').then(() => {
      if (!this.alive) return;
      this.stuttering = false;
      // refused or cut short before its dark step: it still goes
      if (!this.gone) this.vanish(ctx);
      void this.sleepLater(ctx);
    });
  }

  /**
   * The call over, the street empty: the objective line stays down (no UI over the lamp's stutter
   * and the empty pavement) for `sleepObjectiveAfter` s, then "Get some sleep" comes up without
   * the objective cue.
   */
  private async sleepLater(ctx: GameContext): Promise<void> {
    if (!(await this.wait(this.sleepAfter))) return;
    this.sleepReady = true;
    this.refreshObjective(ctx, true);
  }

  /** While the street is held after the call, no objective (it would land on the lamp's stutter). */
  protected override refreshObjective(ctx: GameContext, quiet = false): void {
    if (this.routine.callOver && (!this.sleepReady || (this.lingering && this.routine.windowSeen))) {
      if (ctx.objectives.current) ctx.objectives.clear();
      return;
    }
    super.refreshObjective(ctx, quiet);
  }

  /** The flicker's level each frame: the light pool, the lantern's halo and its streak on the wet road follow the lamp; the first dark step takes the figure. */
  private lampLevel(k: number, ctx: GameContext): void {
    const l = Math.min(1, k);
    const dark = k < 0.1 || (!!ctx.settings.get('reduceFlashing') && k <= CALM_DARK);
    this.poolMat.opacity = this.poolBase * l;
    for (const id of LAMP_GLOWS) {
      const g = this.set.glows.get(id);
      if (g) g.mat.opacity = g.base * l;
    }
    if (this.gone) return;
    if (this.arriving) {
      // coming in: the first dark step puts it there
      if (dark && !this.shown) this.place();
      return;
    }
    if (dark && this.shown) this.vanish(ctx);
  }

  private place(): void {
    this.shown = true;
    this.showFigure(true);
  }

  /** Armed while she is looking out: it comes in under one stutter of the lamp (scares.json 1_5_lamp_arrive). */
  private arrive(ctx: GameContext): void {
    this.arriving = true;
    void ctx.scares.play('1_5_lamp_arrive').then(() => {
      if (!this.alive) return;
      this.arriving = false;
      // refused (played on an earlier visit of this save) or cut short before its dark step: it is there all the same
      if (!this.shown && !this.gone && !this.routine.callOver) this.place();
    });
  }

  private vanish(ctx: GameContext): void {
    this.gone = true;
    this.showFigure(false);
    this.suitHiss?.setRate(1, 2.5);
    void ctx;
  }

  protected override updateNight(dt: number, ctx: GameContext): void {
    const r = this.routine;
    // ---- put it there in the second half of the call or once the window is named: unseen, or
    // under the lamp's stutter if she is already looking out (FEEL p4r8 #1)
    if (!this.shown && !this.arriving && !this.gone && (figureArmed(r) || (this.callHalf && !r.callOver))) {
      if (!this.streetInView()) this.place();
      else this.arrive(ctx);
    }
    // ---- leaning in on it: her look frames it over the captions
    if (this.shown && !this.gone && ctx.player.leanTarget !== null && ctx.input.canLook && !ctx.cutscenes.isPlaying) this.frameFigure(dt, ctx);
    // ---- seen: the room answers (the suit's screen, the fridge cutting out)
    if (this.seenT >= 0 && !this.gone) {
      this.seenT += dt;
      this.screenGain(this.set.suitScreen, this.suitBase + (this.ft.suitGain - this.suitBase) * Math.min(1, this.seenT / 3), dt);
      if (!this.fridgeStopped && this.seenT >= this.ft.fridgeStop) {
        this.fridgeStopped = true;
        this.fridgeTo(0, 0.35);
      }
    } else if (this.gone && this.seenT >= 0) {
      this.screenGain(this.set.suitScreen, this.suitBase, dt);
    }
    // the fridge starts again a while after it has gone
    if (this.fridgeStopped && this.gone && !this.stuttering && this.seenT >= 0) {
      this.seenT = -1;
      this.fridgeTo(1, 4);
    }
  }

  private showFigure(on: boolean): void {
    this.figure.visible = on;
    this.spill.visible = on;
  }

  private fridgeTo(k: number, s: number): void {
    this.fridge?.setVolume(this.fridgeVol * k, s);
  }
}
