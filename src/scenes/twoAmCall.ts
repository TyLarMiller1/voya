import * as THREE from 'three';
import type { GameContext } from '../core/Game';
import { NightApartmentScene } from './apartmentNight/NightApartment';

/**
 * 1.5 "The Two A.M. Call": Leah's night routine while Peter walks home from his shift on
 * speakerphone. Warm and safe on purpose (script.md 1.5: "It sets the template that 1.6
 * breaks"); the only wrong thing in it is out of the window.
 *
 * The room, the routine and the call's plumbing are NightApartmentScene's
 * (src/scenes/apartmentNight/NightApartment.ts): the opening card and wide shot
 * (cutscenes.json `1_5_open`), the phone ringing on the coffee table, the call on speaker
 * (dialogue.json `1_5_call`: Peter's narration waits on the kettle, `1_5_kettle_on`, and on
 * the window, `1_5_window_seen`), the kettle, the locks, the tea, the window.
 *
 * This scene adds the figure (scenes.json 1_5 mark `figure`): a suited eater standing in the
 * sodium pool on the far pavement, three floors down, face up toward her window, too still.
 * Dread, not a jump scare: it is put there only while the street is out of her view (once the
 * locks are done or the tea is poured, i.e. in the second half of the call), so she finds it
 * when she goes to the window as she does every night; nothing moves, nothing sounds (it is
 * 13 m away behind glass: the eaters' static is silent past ~13 m, threatCurve.ts). The room
 * answers instead: the suit on its charger by the door hisses a little higher
 * (`suitRate`, `suitGain`), the fridge's compressor cuts out (`fridgeStop` s after she sees
 * it) and the room is quieter for it. Peter, who does not know, says goodnight.
 * When the call ends the figure is gone: if she is watching, the street lamp stutters
 * (`stutter`, a single slow dip with REDUCE FLASHING) and in its dark frame the pavement is
 * empty; if she is not, it has simply gone when she looks again. Then "Get some sleep": the
 * couch (`1_5_sleep`), a slow fade, the next scene.
 *
 * Unreal: BP_SuitedFigure on the DT_Marks `1_5__figure` row (its head bone posed up by
 * `figureHeadUp` deg, no idle), spawned from the level Blueprint on the routine's
 * locks/pour event when the street is off-screen (WasRecentlyRendered false), destroyed
 * on the call's end inside the lamp's stutter timeline (MI_StreetLamp emissive scalar).
 */

/** The lamp's stutter as [seconds, level] keys from the call's end (a failing sodium tube: two dips, then dark, then back). */
const STUTTER: readonly (readonly [number, number])[] = [[0, 1], [0.08, 0.25], [0.16, 0.95], [0.34, 0.9], [0.4, 0.08], [0.48, 0.6], [0.55, 0.02], [0.95, 0.02], [1.6, 1]];
/** With REDUCE FLASHING: one slow dip, never a flash. */
const STUTTER_CALM: readonly (readonly [number, number])[] = [[0, 1], [0.6, 0.06], [1.1, 0.06], [2.1, 1]];
/** The keyframe at which the figure is removed (the darkest frame). */
const GONE_AT = 0.55;
const GONE_AT_CALM = 0.85;

function keyed(keys: readonly (readonly [number, number])[], t: number): number {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const [t0, v0] = keys[i - 1];
      const [t1, v1] = keys[i];
      return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
    }
  }
  return keys[keys.length - 1][1];
}

export default class TwoAmCall extends NightApartmentScene {
  readonly assets = [...NightApartmentScene.NIGHT_ASSETS, 'model.figure'];
  protected readonly sleeps = true;

  private figure!: THREE.Object3D;
  private readonly figHead = new THREE.Vector3();
  private shown = false;
  private gone = false;
  private seenT = -1;
  private stutterT = -1;
  private fridgeStopped = false;
  private suitBase = 0.45;
  private ft = { headUp: 28, neckUp: 12, suitRate: 1.07, suitGain: 0.62, fridgeStop: 2.2 };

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
    this.figure.visible = false;
    this.figHead.set(m.pos[0], m.pos[1] + 1.55, m.pos[2]);
  }

  protected override enterNight(ctx: GameContext): void {
    this.shown = this.gone = false;
    this.seenT = this.stutterT = -1;
    this.fridgeStopped = false;
    this.figure.visible = false;
    this.suitBase = 0.45;
    this.set.streetLampMat.emissiveIntensity = 1;
    this.poolMat.opacity = this.poolBase;
    // the window's look is at the figure's face (it is the thing to see)
    this.windowTarget.copy(this.figHead);
    void ctx;
  }

  /** The window counts only once there is something out there to see. */
  protected override windowCounts(): boolean {
    return this.shown && !this.gone;
  }

  protected override onRoutine(ctx: GameContext, what: string): void {
    if (what === 'window') {
      this.seenT = 0;
      // the suit by the door answers it: its hiss a little higher, its screen a little brighter
      this.suitHiss?.setRate(this.ft.suitRate, 3);
      void ctx;
    }
  }

  protected override onCallEnded(ctx: GameContext): void {
    if (!this.shown || this.gone) {
      this.gone = true;
      this.figure.visible = false;
      return;
    }
    if (this.streetInView()) this.stutterT = 0;
    else this.vanish(ctx);
  }

  private vanish(ctx: GameContext): void {
    this.gone = true;
    this.figure.visible = false;
    this.suitHiss?.setRate(1, 2.5);
    void ctx;
  }

  protected override updateNight(dt: number, ctx: GameContext): void {
    const r = this.routine;
    // ---- put it there, unseen, in the second half of the call
    if (!this.shown && r.answered && !r.callOver && (r.locks === 0b111 || r.poured) && !this.streetInView()) {
      this.shown = true;
      this.figure.visible = true;
    }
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
    // ---- the lamp stutters and the pavement is empty
    if (this.stutterT >= 0) {
      const calm = !!ctx.settings.get('reduceFlashing');
      const was = this.stutterT;
      this.stutterT += dt;
      const keys = calm ? STUTTER_CALM : STUTTER;
      const k = keyed(keys, this.stutterT);
      this.set.streetLampMat.emissiveIntensity = k;
      this.poolMat.opacity = this.poolBase * k;
      const at = calm ? GONE_AT_CALM : GONE_AT;
      if (was < at && this.stutterT >= at) this.vanish(ctx);
      if (this.stutterT >= keys[keys.length - 1][0]) this.stutterT = -1;
    }
    // the fridge starts again a while after it has gone
    if (this.fridgeStopped && this.gone && this.stutterT < 0 && this.seenT >= 0) {
      this.seenT = -1;
      this.fridgeTo(1, 4);
    }
  }

  private fridgeTo(k: number, s: number): void {
    this.fridge?.setVolume(this.fridgeVol * k, s);
  }
}
