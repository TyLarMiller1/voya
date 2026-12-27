import * as THREE from 'three';
import { BaseScene } from '../core/BaseScene';
import type { GameContext } from '../core/Game';
import type { AudioHandle, PlayOptions } from '../audio/AudioSystem';
import type { GlowDef, LightDef } from '../data/schema';
import { ApartmentSet, apartmentBake, apartmentLight, type AptBake } from '../sets/apartment';
import { createPS1Material } from '../rendering/ps1Material';
import { isStaticMaterial, setFigureGlow, setScreenGlass } from '../assets/placeholderModels';
import type { IdleAnimator } from '../assets/modelAnimation';
import { PhoneDialer } from './apartmentNight/phoneDialer';
import { NightClock } from './apartmentNight/nightClock';
import { Peephole } from './apartmentNight/peephole';
import { ScreenBleed, staticBreath } from './apartmentNight/screenBleed';
import { LandingBulb } from './apartmentNight/landingBulb';
import { GlassSmear } from './apartmentNight/glassSmear';
import { DarkEater } from './apartmentNight/darkEater';
import { WatchStage } from './apartmentNight/nightWatch';
import { SCARE_ASSETS } from '../scares/ScareSystem';
import { SUIT_ASSETS } from '../suit/SuitOverlay';

/**
 * 1.7 The Long Night: Leah's apartment from 3:14 AM to dawn, after the call that broke. No fail
 * state: dread that climbs until the sun is up, then Jump 2 (script.md 1.7, scare map).
 *
 * The night, in the order it is played (all its numbers are scenes.json 1_7 `tuning`, its timeline
 * `beats.escalation`, its places `marks` and `sounds`, its lines dialogue.json 1_7_*):
 *  1. Calls. She stands where 1.6 left her, by the window, phone in hand. Phone (F / Y) redials
 *     Peter: it rings out every time (PhoneDialer: CALLING, the ring-back in the earpiece band,
 *     NO ANSWER; "Come on, come on, come on." on the ring-back). After the first ring-out she
 *     talks herself down ("It was the signal...") and the next call is Dana (no answer either);
 *     after that every press is Peter again ("Come on..." on the first redial and every
 *     `redialLineEvery`th). The objective follows (Call Peter back / Call Dana) until the night
 *     takes over; Dana's call waits `danaWait` s at most.
 *  2. Escalation (`beats.escalation`): its clock runs whatever she does, and a beat that is due
 *     waits for a ring-back or a line to end (a ring-back `beatWaitMax` s at most, then the call is
 *     dropped; the hush ends any call and the phone with it), so a beat never lands on her words
 *     and the knock always comes. The call objective goes when it starts: the landing bulb starts to flicker (its line of light under
 *     the door stutters, its buzz behind the door; scare `1_7_landing_flicker`, kind flicker);
 *     the neighbours' suit screens glow through the walls one by one (ScreenBleed: scenes.json
 *     glows bleed_*, their occluded static); then every static source cuts to silence
 *     (`1_7_hush`, staticCutout: "silence before scares"), and in it three slow knocks.
 *     "Peter?" whispered. It starts by itself `escalateAfter` s in if she never calls. Until the
 *     knock she can do small restless things (restless()): straighten the photo by the door, try
 *     the set's power, check the locks again; no words, and each brings the night on a step.
 *     The hush keeps a faint room floor (`hushRoomTone`); the knocks land over it at full level.
 *  3. The peephole (interactable on mark apt_peephole): the eye to the door is a real fisheye look
 *     through the lens (Peephole: the landing drawn from the door into a small target, bent onto a
 *     disc). The landing in its flickering light, and at the far end, just past the bulb's reach,
 *     the thing (model.figure at apt_hall_figure, its screen a dull glow). She blinks (Interact,
 *     or by herself once she has held it in the middle of the lens, or `peepAutoBlink` s after it
 *     was first in the lens at all; the lens opens already turned `peepEndYaw` toward it, and the
 *     bulb drops into dark beats every 1-2 s while she looks), and
 *     when the lids open it is gone. She steps back.
 *  4. The watch (WatchStage, apartmentNight/nightWatch.ts; pure rules watchLogic.ts): "Keep the door
 *     locked till morning". Never the same job twice: a bolt undoes itself behind her and she does it
 *     up; the handle turns and she holds the door shut; the power goes and she finds the lamp in the
 *     dark; the break. A lock left alone, the rest go, the door stands ajar on its chain with something in the
 *     gap, then wide, then it shuts and locks itself (no fail state). Between the jobs the four
 *     haunts this playthrough drew (haunts.json pool `1_7_night`, nightHaunts.ts; one of them comes
 *     early, in the escalation), each laid only out of her view and counted only when she looks. The
 *     door answers her knocks, one more than she gave. The kettle
 *     clicks off, a mug set out for her: over, and "Sit down" opens. Sitting, or `restAfter` s, is
 *     the time cut (black, the decoder's LED clock rolling from 3-something to 4:52); under its
 *     black the room is put back as it was. No haunt after it: Jump 2 lands on relief.
 *  5. Her suit on its hook flicks on by itself (a warning crackle, then the burst): its static
 *     fills the room (the loop at the hook, the picture's static, its screen bright, the light it
 *     throws on the boards and the wall). She comes to from the time cut facing the hook, and on
 *     the crackle, if it is out of her view, her look eases toward it (lookPull: FEEL p4r8 #2,
 *     it played off-frame), so the burst is seen. Pull the plug (interactable at the charger, mark
 *     apt_charger; the charger's LED goes out): it keeps playing for `suitDieAfter` s, then dies.
 *  6. Silence; a second time cut to 6:07 and the first grey of dawn (the window light, the sky,
 *     the fog and the ambient easing to 1.8's dawn, sets.json apartment light window `dawn`; birds).
 *     Relief. Look outside: at the sill, facing the glass, something slams against it inches from
 *     her face (`1_7_window_slam`, windowSlam, the demo's Jump 2: the figure at apt_slam_figure,
 *     the hit, the sting). She reels back from the glass and goes down (a scripted fall: back, low,
 *     looking up at the window, the stumble, the thud, a gasp), the window is empty, a last blow on
 *     the glass and a hard cut to black; the demo moves on to 1.8.
 *
 * Light: the apartment's night (ApartmentSet 'night'): the lamp left on, the set that will not turn
 * off (its light flickered here), the hood light, the street lamp below; four real lights, the
 * rest baked. The bulb, the bleed and the suit's spill are decals and emissives, never a fifth
 * light, and no light is ever hidden (intensities only).
 *
 * Unreal: L_Apartment with a night lighting scenario; the escalation is a Level Sequence's event
 * track (DT_Beats), the calls a BP on the player's phone (PhoneDialer), the peephole a
 * SceneCapture2D (Peephole), the scares DT_Scares rows, the time cuts Sequencer fades driving the
 * clock's TimeOfNight parameter.
 */

type Stage = 'calls' | 'escalation' | 'knock' | 'knocked' | 'peephole' | 'waiting' | 'cut' | 'suit' | 'unplugged' | 'dawn' | 'slam';
/** Stages (with the escalation once hushed) where the phone reaches nothing: a press gets the dead line. */
const DEAD_LINE_STAGES: ReadonlySet<Stage> = new Set<Stage>(['escalation', 'knock', 'knocked', 'waiting', 'suit', 'unplugged', 'dawn']);

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _w2b = new THREE.Vector3();
const _hit = new THREE.Vector3();
const _ray = new THREE.Ray();

/** Jump 2's take on the figure (art/build_suited_figure.py slam_pose: one shot, the hit 0.1 s in). */
const SLAM_TAKE = 'A_SuitedFigure_SlamHit';
/** In that take, how far in front of its feet its palms, face and chest box press (m; SLAM_CONTACT there). */
const SLAM_CONTACT = 0.35;
/** The height on the figure (above its feet, m) her look settles on as she leans in: between its face and its screen. */
const SLAM_AIM_Y = 1.6;
/** Margin (m) the figure keeps inside the pane's sides as it follows her along the sill. */
const SLAM_PANE_MARGIN = 0.3;
/** Where in `slamFallTime` her fall lands (the thud): she goes back first, then down. */
const SLAM_FALL_LAND = 1.6;

/** The hit's knock through her view, `t` s after it: 1 at its first crest, ~14 Hz, rung down by ~0.35 s. */
function slamKnock(t: number): number {
  return Math.exp(-t / 0.09) * Math.sin(t * 2 * Math.PI * 14) * 1.2;
}

/** Her head snapping back from the glass on the hit, eased over 0.2 s, to `amp` radians (1_7 tuning slamRecoil). */
function slamRecoil(t: number, amp: number): number {
  const u = Math.min(1, t / 0.2);
  return amp * u * (2 - u);
}

export default class LongNight extends BaseScene {
  readonly assets = [
    ...ApartmentSet.ASSETS,
    'model.fixture.pendant', 'model.figure', 'model.soul_eater', 'model.arms.leah_home',
    'amb.apt.room', 'amb.apt.city', 'sfx.apt.fridge', 'amb.apt.tv.hum', 'amb.apt.night.sirens', 'sfx.apt.landing.buzz',
    'sfx.apt.knock', 'sfx.apt.neighbours', 'sfx.apt.suit.wake', 'sfx.apt.suit.burst', 'sfx.apt.suit.static', 'sfx.apt.suit.dead',
    'sfx.apt.plug.yank', 'amb.apt.dawn.birds', 'sfx.static.suit', ...SCARE_ASSETS, ...SUIT_ASSETS,
    'sfx.phone.ringback', 'sfx.phone.pickup', 'sfx.footstep.wood',
    'tex.glass.smear',
    // the watch (nightWatch.ts)
    'sfx.fuse.switch', 'sfx.p1.static_burst', 'sfx.2_7.shriek', 'sfx.2_7.beat', 'sfx.2_7.slam', 'sfx.p1.eater_breath', 'sfx.scare.arc', 'amb.cine.bed', 'sfx.2_7.click', 'sfx.2_7.step', 'sfx.p1.fall', 'model.leah.home', 'model.apt.tea_mug', 'tex.wet.print', 'amb.phone.line', 'sfx.p1.eater_breath', 'sfx.apt.kettle.on', 'sfx.apt.kettle.boil', 'sfx.1_7.tv',
    'sfx.1_7.undo.bolt', 'sfx.1_7.undo.latch', 'sfx.1_7.undo.chain', 'sfx.1_7.door.creak', 'sfx.1_7.door.held', 'sfx.1_7.door.shut', 'sfx.1_7.gap',
    'sfx.1_7.knock.own', 'sfx.1_7.knock.back', 'sfx.1_7.knock.inside', 'sfx.1_7.tap', 'sfx.1_7.prints', 'sfx.1_7.street', 'sfx.1_7.chair', 'sfx.1_7.landing', 'sfx.1_7.breath', 'sfx.1_7.corner', 'sfx.apt.suit.take',
    'sfx.apt.tv.power', 'sfx.apt.locks.recheck', 'sfx.apt.photo.touch', 'sfx.apt.lock.bolt', 'sfx.apt.lock.knob', 'sfx.apt.lock.chain',
  ];

  private set!: ApartmentSet;
  private aptBake: AptBake | null = null;
  private dialer!: PhoneDialer;
  private clock!: NightClock;
  private peep!: Peephole;
  private bleed!: ScreenBleed;
  /**
   * The first neighbour's light (bleed_south, on the landing wall behind her when she faces the
   * street) caught in the dark window glass (scenes.json glow bleed_glass): a player who stayed at
   * the window sees the escalation come up behind her in the pane (FEEL p4r7 #6). Rises with it.
   */
  private glassBleed!: ScreenBleed;
  private spill!: ScreenBleed;
  /**
   * The knocks (scenes.json sounds knock): their level is capped by her distance from the door
   * (FEEL p4r7 #5: at the door after the restless lock check they peaked -5.3 dBFS, as hot as the
   * jump sting): `knockNearDb` at `knockNearFull` m or closer, nothing from `knockNearFrom` m (the
   * window keeps the level the loudness table measured). Followed while they play.
   */
  private knockH: AudioHandle | null = null;
  private knockT = -1;
  private knockGain = 1;
  private readonly knockAt = new THREE.Vector3();
  private bulb!: LandingBulb;
  private bulbMat!: THREE.MeshLambertMaterial;
  private hallFigure!: THREE.Object3D;
  private slamFigure!: THREE.Object3D;
  private smear!: GlassSmear;
  /** The suit's chest screen on the hook (its standby static: ApartmentSet's material). */
  private suitScreen: THREE.MeshLambertMaterial | null = null;
  /** Seconds the suit's burst has waited for her to look at the hook (-1: not waiting). */
  private burstWaitT = -1;
  /** Seconds the soft look assist has run (-1: none; lookPull): the hook on the warning crackle, the door on the flicker, the wall on the bleed. */
  private lookAssistT = -1;
  /** What the look assist eases her toward (the suit's hook; the door on the flicker; the bleed's wall). */
  private readonly lookAt = new THREE.Vector3();
  /** The look assist's length and rate this time (suitLookAssist / beatLookAssist ...). */
  private lookDur = 0;
  private lookRate = 0;
  /** The stage the look assist belongs to: it lets go when the stage moves on. */
  private lookStage: Stage = 'suit';
  private burstWarnT = 0;
  /** The hung suit's chest (mark apt_suit, the screen a little under the hanger). */
  private readonly suitHook: [number, number, number] = [0, 0, 0];
  private suitScreenBase = 0.45;
  /** The charger's LED on the hook (emit_led): goes out with the plug. */
  private led: THREE.Object3D | null = null;
  /** The watch between the peephole and the time cut: the locks, the haunts, the kettle. */
  private watch!: WatchStage;
  /** Seconds her eye has been at the black peephole (haunt peep_black, -1 not). */
  private blackT = -1;
  private earlyDue = true;
  /** The prop batches (the landing's light while the eye is at the peephole), with their own colours. */
  private batches: { mat: THREE.MeshLambertMaterial; base: THREE.Color; k: number }[] = [];
  private tinted = false;

  // ---- tuning (scenes.json 1_7 tuning, read in load)
  private n: Record<string, number> = {};

  // ---- state
  private stage: Stage = 'calls';
  /** The Phone key was pressed while a beat or her words held the phone: it dials when they have played. */
  private callQueued = false;
  private t = 0;
  private peterCalls = 0;
  private danaCalled = false;
  private signalSaid = false;
  private lastCallT = 0;
  private beatT = 0;
  private beatIdx = 0;
  /** Seconds the due beat has waited for a ring-back to end (beatWaitMax: then the call is dropped). */
  private beatWaitT = 0;
  /** The hush has fallen: no more calls (the phone dies with every other static source). */
  private hushed = false;
  /** When her "It was the signal" talk ended (-1: not yet): the call to Dana waits `danaWait` s at most. */
  private signalAt = -1;
  private peepT = 0;
  private peepFoundT = 0;
  /** Seconds since the thing at the end of the landing was first in the lens (-1: not yet); the auto-blink counts from it. */
  private peepSeenT = -1;
  private peepBlinked = false;
  private peepEndT = 0;
  private suitT = -1;
  private dawnK = -1;
  private nearWindow = false;
  /**
   * Jump 2, her body scripted on the player camera (controlsCamera off from the lean in): the
   * figure's hit take; the lean in (s into it, -1 none) and the fall (s into it, -1 none), each
   * from/to an eye position and (pitch, yaw, roll); the jolt (s since the hit, -1 none).
   */
  private slamTake: IdleAnimator | null = null;
  private leanT = -1;
  private fallT = -1;
  private fallThud = false;
  private readonly camA = new THREE.Vector3();
  private readonly camB = new THREE.Vector3();
  private readonly camC = new THREE.Vector3();
  private readonly angA = new THREE.Vector3();
  private readonly angB = new THREE.Vector3();
  private readonly angC = new THREE.Vector3();
  private joltT = -1;
  /** The window pane's x span (world, from its glass's bounds, inset by SLAM_PANE_MARGIN), read in enter(). */
  private paneX0 = 0;
  private paneX1 = 0;
  private windowLookT = 0;
  private windowNudgeT = 0;
  /** Seconds the dawn's "Look outside" has been up (the hint, then the fallbacks: the scene always ends). */
  private dawnObjT = -1;
  private windowHinted = false;
  /** The lean in's length this time (s): `slamLean`, longer when she comes from further off or turned away. */
  private leanDur = 0.45;
  private bleedOn = false;
  /** The scare library's flicker level on the landing bulb (1 when none runs). */
  private scareK = 1;
  /** Seconds her restless checks (the photo, the set, the locks) have taken off the night's wait in the calls stage. */
  private restlessT = 0;
  /** The photo by the door straightened (s into it, -1 not yet). */
  private photoT = -1;
  /** The thing at the end of the landing's chest screen (its own material: dull, dropping with the bulb). */
  private hallScreens: THREE.MeshLambertMaterial[] = [];
  /** Where on the pane she must look for the slam (scareTargets 1_7_window `at`). */
  private readonly slamLook = new THREE.Vector3();

  // ---- sound
  private beds: { h: AudioHandle; vol: number }[] = [];
  private buzz: AudioHandle | null = null;
  private buzzVol = 0;
  private bleedSounds: AudioHandle[] = [];
  private suitStatic: AudioHandle | null = null;
  private birds: AudioHandle | null = null;
  private sirens: AudioHandle | null = null;

  // ---- light
  private night = { bg: new THREE.Color(), fog: new THREE.Color(), amb: new THREE.Color(), ambI: 0, win: new THREE.Color(), winI: 0, lampI: 0, hoodI: 0, glass: new THREE.Color(), glassOp: 0 };
  private dawn = { bg: new THREE.Color(), fog: new THREE.Color(), amb: new THREE.Color(), ambI: 0, win: new THREE.Color(), winI: 0, fogNear: 8, fogFar: 42, glass: new THREE.Color(), glassOp: 0 };
  /** The grade's desaturation as the scene entered (the dawn adds `dawnDesaturate` to it). */
  private desat0 = 0;
  private ambient: THREE.AmbientLight | null = null;

  constructor(ctx: GameContext) {
    super('1_7', ctx);
  }

  protected override prelight(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
    return apartmentLight((this.aptBake ??= apartmentBake(this.ctx, 'night')), x, y, z, nx, ny, nz, out);
  }

  private tune(key: string, fallback: number): number {
    return (this.n[key] = this.tuningValue(key, fallback));
  }

  async load(ctx: GameContext): Promise<void> {
    const t = (k: string, f: number): number => this.tune(k, f);
    t('clockStart', 11640); t('clockDoze', 17520); t('clockDawn', 22020); t('clockRate', 0.1);
    t('peterRings', 4); t('danaRings', 5); t('redialLineEvery', 3); t('danaWait', 25); t('beatWaitMax', 6); t('escalateAfter', 70); t('callNudge', 30);
    t('bleedStagger', 4.5); t('bleedStatic', 0.06); t('knockToLine', 1.6);
    t('peepAutoBlink', 8); t('peepFoundHold', 1.3); t('peepFoundDot', 0.975); t('peepAfterBlink', 1.8);
    t('dozeAfter', 35); t('timeCutBlack', 3.2); t('suitAfter', 9); t('suitWarnToBurst', 1.3); t('suitPostStatic', 0.22); t('suitBurstWait', 9); t('suitViewDeg', 22); t('suitWarnAgain', 3); t('suitLookAssist', 1.8); t('suitLookRate', 2.4);
    t('suitDieAfter', 3); t('dawnAfter', 6); t('dawnRamp', 7); t('slamLookDot', 0.8); t('slamLookHold', 0.7);
    t('windowNudge', 30); t('bedRoom', 0.07); t('dawnDesaturate', 0.25); t('dawnLamp', 0.2);
    t('timeCutBeds', 0.35); t('timeCutBedsFade', 2); t('timeCutFade', 2.2); t('unpluggedBeds', 0.6); t('unpluggedBedsFade', 0.6);
    t('couchPitch', -4.584); t('slamRecoil', 3.438);
    t('peepEndYaw', 40); t('peepSeenDot', 0.6); t('slamLean', 0.45); t('slamHeadLean', 0.02); t('slamJolt', 1.25);
    t('slamFallAfter', 0.4); t('slamFallTime', 0.4); t('slamRecoilBack', 0.45); t('slamRecoilPitch', 10); t('slamRecoilRoll', 5);
    t('slamFallDrop', 0.55); t('slamEyeHeight', 1.32); t('slamEyeGap', 0.6); t('slamFallHold', 0.8); t('slamCutBlow', 0.45);
    t('knockLength', 2.1); t('redialLineAt', 2.4); t('slamCutHold', 1.6);
    t('windowHintAfter', 20); t('slamFallbackAfter', 45); t('slamGiveUpAfter', 120); t('slamLeanSpeed', 1.3); t('slamTurnRate', 150); t('slamMullionClear', 0.2);
    t('suitGlassNight', 0.7); t('suitGlassDawn', 1.8);
    t('restlessPush', 6); t('restlessLead', 1.5); t('hushRoomTone', 0.25); t('photoTilt', 4); t('lockCheckStep', 0.7);
    t('peepFigureLight', 0.4); t('peepScreenGain', 0.2);
    t('suitBurstSpill', 1.8); t('suitBurstSurge', 1.4); t('suitBurstStatic', 0.5);
    t('knockNearDb', -12); t('knockNearFrom', 3.5); t('knockNearFull', 1.5);
    t('smearAfter', 0.12); t('smearFadeIn', 0.25); t('slamGlow', 1.6);
    t('earlyHauntAt', 19); t('restAfter', 25); t('hauntSeenHold', 0.35);
    t('watchTeachAfter', 3.2); t('watchLull', 10); t('watchLullStep', 1); t('watchLullMin', 6); t('watchStareMax', 9); t('watchLureAfter', 1.8);
    t('watchLayMax', 7); t('watchFindMax', 13); t('watchReliefAfter', 5); t('watchKettle', 13); t('watchKettleFrom', 5.6); t('watchMax', 240); t('watchBreakAfter', 0.7);
    t('watchWorseAfter', 13); t('watchChainAfter', 16); t('watchSelfShutAfter', 18); t('watchShoves', 2);
    t('watchAjarDeg', 24); t('watchWideDeg', 34); t('watchOpenRate', 2.2); t('watchShutRate', 3.4); t('watchGapGlow', 0.5);
    t('watchHoldFor', 6); t('watchHoldQuiet', 1.6); t('watchDarkLevel', 0.1); t('watchDarkSteps', 2.2); t('watchDarkMax', 45);
    t('watchTorchAfter', 1.1); t('watchTorch', 26); t('watchFuseLit', 1.3); t('watchFuseFind', 0.75); t('watchFuseShow', 3.4); t('watchFuseStep', 1.0); t('watchFuseStare', 7); t('watchFuseRelief', 3.2); t('watchFuseBlack', 0.55); t('watchFuseCharge', 0.5); t('watchFuseFace', 0.34); t('watchFuseOut', 2.0); t('watchFuseFrom', 1.3); t('watchFuseNear', 0.42); t('watchFuseIn', 0.16); t('watchFuseShake', 0.018); t('watchFuseTorch', 110); t('watchFuseLight', 15); t('watchFuseLevel', 0.11); t('watchFuseFov', 48); t('watchFuseJam', 3.6); t('watchFuseBoxTorch', 34); t('watchFuseSearch', 1.7); t('watchFuseBehind', 0.42); t('watchFuseTurn', 0.17); t('watchFuseFeet', 0.55); t('watchFuseBeam', 0.36); t('watchFuseSearchTorch', 60); t('watchFuseAsk', 3.5); t('watchFuseHand', 1.0); t('watchFuseHandX', 0.1); t('watchFuseHandY', 0.09); t('watchFuseHandZ', 0.24); t('watchFuseHeart', 0.32); t('watchFuseBed', 0.35); t('watchFuseSlam', 1.6); t('watchFuseDown', 30);
    t('photoAgainAfter', 4); t('feetStay', 1.2); t('streetGlow', 1.6); t('streetFov', 27); t('printShine', 1.5); t('phoneCallSeconds', 1114); t('phoneBreath', 0.35); t('phoneAgainAfter', 3.2); t('phoneLeave', 11);
    t('tvHerGain', 1.7); t('tvHerFov', 34); t('tvHerBehind', 1.5); t('tvHerFor', 9); t('suitCouchLean', -8); t('cornerGlow', 0.35); t('cornerHold', 1.1);
    t('blackFor', 2.6); t('blackBack', 0.8); t('blackHold', 1.5); t('blackGlow', 0.8);
    t('beatLookAssist', 1.6); t('beatLookRate', 2.2); t('beatLookDeg', 60);

    {
      const h = this.mark('apt_suit').pos;
      this.suitHook[0] = h[0];
      this.suitHook[1] = h[1] - 0.45;
      this.suitHook[2] = h[2];
    }
    this.set = new ApartmentSet(this, ctx, 'night');
    // the bench's stool is a moving piece here (haunt chair)
    this.set.leaveOut = 'model.apt.stool';
    this.set.build();
    this.set.addGlows('dawn', ['blinds', 'window']);
    // the landing's bulb (sets.json apartment_landing): its emissive is the flicker's
    this.bulbMat = this.own(createPS1Material({ color: '#000000', emissive: '#ffcf8a', noSnap: true }) as THREE.MeshLambertMaterial);
    this.placeSet('apartment_landing', { emit: { bulb: this.bulbMat } });
    this.flushProps();

    // the time of night on the decoder box under the set
    const cm = this.mark('apt_decoder_clock');
    this.clock = new NightClock(this.n.clockStart / 60, cm.pos);
    this.clock.rate = this.n.clockRate;
    this.scene.add(this.clock.mesh);

    // the peephole's eye and lens
    const pm = this.mark('apt_peephole');
    this.peep = new Peephole(this.scene, [pm.pos[0], pm.pos[1], pm.pos[2] + 0.1], ctx.renderer.targetType);

    // what glows through the walls, and the suit's spill (scenes.json glows)
    const glows = this.def.glows ?? [];
    const pick = (ids: string[]): GlowDef[] => ids.map((id) => glows.find((g) => g.id === id)).filter((g): g is GlowDef => !!g);
    // the landing wall's first (it is the one the window glass shows her: glassBleed), then east, then west
    this.bleed = new ScreenBleed(this.scene, pick(['bleed_south', 'bleed_east', 'bleed_west']), this.n.bleedStagger);
    this.glassBleed = new ScreenBleed(this.scene, pick(['bleed_glass']), 0);
    this.knockAt.set(...this.soundAt('knock').pos);
    this.spill = new ScreenBleed(this.scene, pick(['suit_spill']), 0);

    // the thing at the end of the landing, and the thing at the glass
    const hf = this.mark('apt_hall_figure');
    this.hallFigure = this.addModel('model.figure', hf.pos, hf.yaw);
    this.hallFigure.visible = false;
    // its screens dull (a copy of their own): out past the bulb's throw only the box catches any light
    this.hallScreens = [];
    this.hallFigure.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (m.name === 'screen_front' || m.name === 'screen_back')) this.hallScreens.push(this.liveScreen(m, undefined, this.n.peepScreenGain));
      // and no glow round it: a dull screen throws no halo and catches no glint
      else if (m.isMesh && (m.name === 'halo' || m.name === 'glint')) m.visible = false;
    });
    const sf = this.mark('apt_slam_figure');
    this.slamFigure = this.addModel('model.figure', sf.pos, sf.yaw);
    this.slamFigure.visible = false;
    // what it leaves on the glass (FEEL p4r10 #2): its palm prints and the mist of its face
    this.smear = new GlassSmear(this.scene, ctx.assets.getTexture('tex.glass.smear'), this.n.smearFadeIn);
    this.own(this.smear.material);
    for (let i = 0; i < this.smear.meshes.length; i++) this.ownGeometry(this.smear.meshes[i], this.smear.meshes[i].geometry as THREE.BufferGeometry);

    this.dialer = new PhoneDialer(ctx);
    this.buildWatch(ctx);

    // the suit's screen and the charger's LED
    this.set.suit.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if ((o as THREE.Mesh).isMesh && o.name.startsWith('emit_screen') && m && !Array.isArray(m) && isStaticMaterial(m)) this.suitScreen = m;
    });
    this.led = this.scene.getObjectByName('emit_led') ?? null;
    for (const c of this.scene.children) if ((c as THREE.AmbientLight).isAmbientLight) this.ambient = c as THREE.AmbientLight;
    this.readLight();
  }

  /** The watch's pieces: the bodies, the stool, the mug, and where everything happens (marks). */
  private buildWatch(ctx: GameContext): void {
    const st = this.mark('apt_stool');
    const stool = this.addModel('model.apt.stool', st.pos, st.yaw, { collide: true, name: 'haunt_stool' });
    const stoolBox = this.collision.boxes.find((b) => b.name === 'haunt_stool') ?? null;
    const s1 = this.mark('apt_street_1');
    const streetFigure = this.addModel('model.figure', s1.pos, s1.yaw);
    streetFigure.visible = false;
    const leah = this.addModel('model.leah.home', [0, 0, 0]);
    leah.visible = false;
    this.playIdle(streetFigure);
    this.playIdle(leah);
    // what is in the flat when the power is not (darkEater.ts)
    let maw: THREE.MeshLambertMaterial | null = null;
    const em = this.addModel('model.soul_eater', [0, 0, 0]);
    em.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && o.name === 'maw_glow') maw = this.liveScreen(o as THREE.Mesh, undefined, 0, '#d8e2ff');
    });
    const eater = new DarkEater(em, (k) => {
      if (maw) this.screenGain(maw, k);
    });
    const mg = this.mark('apt_mug');
    const mug = this.addModel('model.apt.tea_mug', mg.pos, mg.yaw);
    this.watch = new WatchStage({
      ctx, scene: this.scene, world: this.collision, set: this.set, n: this.n, figure: this.hallFigure, streetFigure, leah, stool, stoolBox, mug,
      at: {
        door: this.mark('apt_door'), chain: this.mark('apt_chain'), photo: this.mark('apt_photo'), suit: this.mark('apt_suit'), tv: this.mark('apt_tv_screen'),
        feet: this.mark('apt_feet'), prints: this.mark('apt_prints_from'), gap: this.mark('apt_gap_figure'), corner: this.mark('apt_corner'),
        street1: s1, street2: this.mark('apt_street_2'), street3: this.mark('apt_street_3'), suitCouch: this.mark('apt_suit_couch'), tvCam: this.mark('apt_tv_cam'),
        chair1: this.mark('apt_chair_1'), chair2: this.mark('apt_chair_2'), kettle: this.mark('apt_kettle'), kettleLed: this.mark('apt_kettle_led'), mug: mg, fuse: this.mark('apt_fuse_box'),
      },
      sound: (name, opts) => this.watchSound(name, opts),
      dip: () => {},
      own: (m) => this.own(m),
      eater,
      eaterAt: [this.mark('apt_eater_1'), this.mark('apt_eater_2'), this.mark('apt_eater_3')],
      phone: (up) => {
        if (up) {
          this.dialer.screen.show('idle');
          this.dialer.raise();
        } else this.dialer.lower();
      },
      turn: (x, y, z) => this.beatLook(ctx, x, y, z),
    });
  }

  /** The watch's sounds (scenes.json `sounds` watch_*). */
  private watchSound(name: string, opts?: PlayOptions): AudioHandle {
    return this.playSound(`watch_${name}`, opts);
  }

  /** Night (as built) and dawn (1.8's environment, sets.json apartment window `dawn`) for the ramp. */
  private readLight(): void {
    const env = this.def.environment;
    const n = this.night;
    const d = this.dawn;
    if (env) {
      n.bg.set(env.background);
      n.fog.set(env.fog.color);
      n.amb.set(env.ambient.color);
      n.ambI = env.ambient.intensity;
    }
    n.win.copy(this.set.windowLight.color);
    n.winI = this.set.windowLight.intensity;
    n.lampI = this.set.lampLight?.intensity ?? 0;
    n.hoodI = this.set.hoodLight?.intensity ?? 0;
    n.glass.copy(this.set.glassMat.emissive);
    n.glassOp = this.set.glassMat.opacity;
    d.glass.set(ApartmentSet.GLASS.dawn.emissive);
    d.glassOp = ApartmentSet.GLASS.dawn.opacity;
    const de = this.ctx.data.scenes.scenes['1_8']?.environment ?? env;
    if (de) {
      d.bg.set(de.background);
      d.fog.set(de.fog.color);
      d.amb.set(de.ambient.color);
      d.ambI = de.ambient.intensity;
      d.fogNear = de.fog.near;
      d.fogFar = de.fog.far;
    }
    const wl = (this.setLights('apartment') ?? []).find((l: LightDef) => l.id === 'window' && l.variant === 'dawn');
    d.win.set(wl?.color ?? '#94a0ac');
    d.winI = wl?.intensity ?? n.winI;
  }

  /** The peephole's lens target: allocated in the load's warm-up, not when the eye goes to the door. */
  renderTargets(): readonly THREE.WebGLRenderTarget[] {
    return this.peep ? [this.peep.target, this.watch.haunts.tv.target] : [];
  }

  /** The phone's screen goes on the rig's phone_screen during play: warmed with the arms. */
  armsMaterials(): readonly { part: string; material: THREE.Material }[] {
    return [{ part: 'phone_screen', material: this.dialer.screen.material }];
  }

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    ctx.fade.cut(1);
    for (const f of ['1_7_knocked', '1_7_peeping', '1_7_peeped', '1_7_dozed', '1_7_suit_on', '1_7_unplugged', '1_7_photo_done', '1_7_tv_done', '1_7_locks_done']) ctx.flags.set(f, false);
    // her restless checks are there from the start, until the knock (scenes.json interactables 1_7_photo / _tv / _locks)
    ctx.flags.set('1_7_restless', true);
    this.restlessT = 0;
    this.photoT = -1;
    // the photo crooked on its nail again (she straightened it days ago, 1.1)
    this.set.photo.rotation.z = THREE.MathUtils.degToRad(this.n.photoTilt);
    this.stage = 'calls';
    this.t = this.lastCallT = this.beatT = 0;
    this.beatIdx = 0;
    this.peterCalls = 0;
    this.danaCalled = this.signalSaid = false;
    this.suitT = this.dawnK = -1;
    this.burstWaitT = -1;
    this.lookAssistT = -1;
    this.desat0 = ctx.renderer.desaturate;
    this.applyDawn(0);
    this.nearWindow = false;
    this.windowLookT = this.windowNudgeT = 0;
    this.dawnObjT = -1;
    this.windowHinted = false;
    this.bleedOn = false;
    this.knockT = -1;
    this.knockH = null;
    this.set.setCard('ident');
    this.set.door.rotation.y = this.set.doorYaw;
    if (this.led) this.led.visible = true;
    this.hallFigure.visible = this.slamFigure.visible = false;
    this.playIdle(this.hallFigure);
    setFigureGlow(this.hallFigure, 0.12);
    setFigureGlow(this.slamFigure, 0.55);
    this.prepareSlamFigure();
    this.leanT = this.fallT = this.joltT = -1;
    this.blackT = -1;
    this.earlyDue = true;
    this.watch.enter();
    this.bulb = new LandingBulb(this.bulbMat, this.doorGlows());
    this.clock.minutes = this.n.clockStart / 60;
    this.batches = [];
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined;
      if ((o as THREE.Mesh).isMesh && o.name.startsWith('batch:') && m && !Array.isArray(m)) this.batches.push({ mat: m, base: m.color.clone(), k: 1 });
    });
    // the thing at the end of the landing goes dark with the bulb too (its own glow materials,
    // setFigureGlow's per-model copies: never the cache's)
    this.hallFigure.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined;
      if ((o as THREE.Mesh).isMesh && m && !Array.isArray(m) && m.color && (m.userData.instanceMaterial || this.hallScreens.includes(m))) this.batches.push({ mat: m, base: m.color.clone(), k: this.n.peepFigureLight });
    });

    // what the scare library acts on (scares.json 1_7_*): the landing bulb (the scene animates it:
    // the library's level is multiplied in), the window's pane and the figure posed outside it
    this.scareK = 1;
    // (their shapes are scenes.json 1_7 scareTargets: the fitting's point, the pane's mesh, the look point)
    const bulb = this.scareTargetDef('1_7_landing_bulb');
    ctx.scares.target('1_7_landing_bulb', { onLevel: (k: number) => (this.scareK = k), at: bulb.at ?? undefined });
    ctx.scares.target('1_7_fuse', { onHit: () => this.watch.fuseHit() });
    const win = this.scareTargetDef('1_7_window');
    const pane = win.pane ? this.scene.getObjectByName(win.pane) : undefined;
    if (win.at) this.slamLook.copy(win.at);
    if (pane) ctx.scares.target('1_7_window', { pane, figure: this.slamFigure, at: win.at ?? undefined });
    // the pane's width, for the figure to follow her along the sill (its glass is world-space geometry)
    const fx = this.mark('apt_slam_figure').pos[0];
    this.paneX0 = this.paneX1 = fx;
    const pg = (pane as THREE.Mesh | undefined)?.geometry;
    if (pg) {
      pg.computeBoundingBox();
      const bb = pg.boundingBox!;
      this.paneX0 = Math.min(fx, bb.min.x + SLAM_PANE_MARGIN);
      this.paneX1 = Math.max(fx, bb.max.x - SLAM_PANE_MARGIN);
    }

    // the room's sound at night: its air, the empty street, the fridge, the set's hiss, sirens far
    // off, the landing bulb's buzz behind the door; all from silence as her eyes come up
    const audio = ctx.audio;
    audio.setRoomTone(0, 0);
    audio.setRoomTone(1, 3);
    const room = this.loop('amb.apt.room', { volume: this.n.bedRoom, noCaption: true, fadeIn: 3 }, 0.4);
    const city = this.playSound('city', { noCaption: true, fadeIn: 4 });
    const fridge = this.playSound('fridge', { noCaption: true, offset: Math.random() * 2, fadeIn: 4 });
    const hum = this.playSound('tv_hum', { noCaption: true, fadeIn: 2.5 });
    this.sirens = this.playSound('sirens', { fadeIn: 6 });
    this.beds = [
      { h: room, vol: this.n.bedRoom },
      { h: city, vol: this.soundAt('city').volume ?? 1 },
      { h: fridge, vol: this.soundAt('fridge').volume ?? 1 },
      { h: hum, vol: this.soundAt('tv_hum').volume ?? 1 },
      { h: this.sirens, vol: this.soundAt('sirens').volume ?? 1 },
    ];
    this.buzzVol = this.soundAt('landing_buzz').volume ?? 0.05;
    this.buzz = this.playSound('landing_buzz', { noCaption: true, occlusion: true, fadeIn: 3 });
    this.buzz.setOcclusion(1, 0);
    this.bleedSounds = [];
    this.suitStatic = this.birds = null;

    this.on('custom', ({ event, payload }) => this.onCustom(ctx, event, payload as Record<string, unknown> | undefined));
    void this.opening(ctx);
  }

  /** The apartment's landing light under the front door (its night glows: `door` the line, `door_spill` its fan). */
  private doorGlows(): THREE.Material[] {
    const out: THREE.Material[] = [];
    for (const name of ['glow:door', 'glow:door_spill']) {
      const m = (this.scene.getObjectByName(name) as THREE.Mesh | undefined)?.material;
      if (m && !Array.isArray(m)) out.push(m);
    }
    return out;
  }

  private async opening(ctx: GameContext): Promise<void> {
    if (!(await this.wait(1.2))) return;
    void ctx.fade.to(0, 3);
    if (!(await this.wait(3))) return;
    // a player quick on Phone has already started the call: no REDIAL over CALLING
    if (this.dialer.busy || this.lastCallT > 0) return;
    this.lastCallT = this.t;
    ctx.hud.hint('phone_redial');
  }

  private onCustom(ctx: GameContext, event: string, payload: Record<string, unknown> | undefined): void {
    switch (event) {
      case '1_7.peephole':
        if (this.stage === 'knocked') void this.peephole(ctx);
        break;
      case '1_7.sit':
        if (this.stage === 'waiting') void this.doze(ctx);
        break;
      case '1_7.watch':
        if (this.stage !== 'waiting' && payload?.what !== 'photo') break;
        if (payload?.what === 'peep') void this.peepBlack(ctx);
        else this.watch.use(String(payload?.what ?? ''));
        break;
      case '1_7.plug':
        if (this.stage === 'suit') void this.unplug(ctx);
        break;
      case '1_7.window':
        this.nearWindow = !!payload?.near;
        break;
      case '1_7.restless':
        void this.restless(ctx, String(payload?.what ?? ''));
        break;
    }
  }

  // =====================================================================
  // 1. calls
  // =====================================================================

  private speakerName(id: string): string {
    return this.ctx.data.dialogue.speakers[id]?.name ?? id;
  }

  private async call(ctx: GameContext): Promise<void> {
    this.lastCallT = this.t;
    // the REDIAL / CALL DANA hint has done its job: CALLING is on the panel now
    const h = ctx.hud.hintShown;
    if (h === 'phone_redial' || h === 'phone_dana') ctx.hud.hideHint();
    if (this.signalSaid && !this.danaCalled) {
      // the one call to Dana: no answer either
      this.danaCalled = true;
      const r = await this.dialer.dial(this.speakerName('dana'), { rings: this.n.danaRings });
      if (!this.alive || r !== 'noAnswer') return;
      this.lastCallT = this.t;
      // nobody answers anywhere: the night closes in (startEscalation takes the call objective
      // down; the phone still redials Peter, it is no longer the thing to do: FEEL p4r5 #2)
      if (this.stage === 'calls') this.startEscalation();
      else this.clearCallObjective();
      return;
    }
    this.peterCalls++;
    const every = Math.max(1, Math.round(this.n.redialLineEvery));
    const say = this.peterCalls === 1 || (this.peterCalls - 1) % every === 0;
    const dial = this.dialer.dial(this.speakerName('peter'), { rings: this.n.peterRings });
    if (say) void this.redialLine(ctx);
    const r = await dial;
    if (!this.alive || r !== 'noAnswer') return;
    this.lastCallT = this.t;
    if (!this.signalSaid) {
      // she talks herself down, then tries Dana
      this.signalSaid = true;
      const done = await ctx.dialogue.play('1_7_signal');
      if (!this.alive || !done) return;
      if (this.stage === 'calls') {
        ctx.objectives.set('1_7_call_dana');
        ctx.hud.hint('phone_dana');
      }
      this.lastCallT = this.t;
      this.signalAt = this.t;
    }
  }

  /** "Come on, come on, come on." once the ring-back is going (a ring and a half in). */
  private async redialLine(ctx: GameContext): Promise<void> {
    if (!(await this.wait(this.n.redialLineAt))) return;
    if (this.dialer.state !== 'ringback') return;
    void ctx.dialogue.playLine('1_7_010_leah');
  }

  /**
   * Her restless checks while the night closes in (FEEL p4r4 #4: ~75 s with nothing to do): the
   * photo by the door straightened (A_LeahArms_TouchFrame, its tilt eased out as her fingers lift
   * it), the set that will not turn off tried ("[Click. POWER LOCKED]"), the locks checked again
   * (bolt, lock, chain, `lockCheckStep` s apart, under one caption). No words: the script has none
   * for them. Each one brings the night on: in the calls it takes `restlessPush` s off the wait for
   * the escalation; in the escalation it moves its clock on by as much, never closer than
   * `restlessLead` s to the next beat (so the next thing answers her a beat after, never on top).
   */
  private async restless(ctx: GameContext, what: string): Promise<void> {
    if (this.stage === 'calls') this.restlessT += this.n.restlessPush;
    else if (this.stage === 'escalation') {
      const beats = this.def.beats?.escalation ?? [];
      const next = this.beatIdx < beats.length ? beats[this.beatIdx].t - this.n.restlessLead : Infinity;
      if (this.beatT < next) this.beatT = Math.min(this.beatT + this.n.restlessPush, next);
    }
    if (what === 'photo') {
      // the take's fingers reach the frame's edge (ViewArms reach 0.72 s), then it tilts level
      if (!(await this.wait(0.72))) return;
      this.photoT = 0;
      const p = this.mark('apt_photo').pos;
      ctx.audio.play('sfx.apt.photo.touch', { position: _w2b.set(p[0], p[1], p[2]), refDistance: 1, noCaption: true });
    } else if (what === 'locks') {
      const ids: [string, string][] = [['sfx.apt.lock.bolt', 'apt_lock_upper'], ['sfx.apt.lock.knob', 'apt_lock_lower'], ['sfx.apt.lock.chain', 'apt_chain']];
      for (let i = 0; i < ids.length; i++) {
        if (i > 0 && !(await this.wait(this.n.lockCheckStep))) return;
        const p = this.mark(ids[i][1]).pos;
        ctx.audio.play(ids[i][0], { position: _w2b.set(p[0], p[1], p[2]), refDistance: 1, volume: 0.8, noCaption: true });
      }
    }
  }

  private startEscalation(): void {
    if (this.stage !== 'calls') return;
    this.stage = 'escalation';
    this.beatT = 0;
    this.beatIdx = 0;
    this.beatWaitT = 0;
    // the calls were the objective; the night takes over now (FEEL p4r5 #9: "Call Dana" stayed up
    // through the bulb, the bleed and the hush): nothing until the knock's "Look through the peephole"
    this.clearCallObjective();
    const h = this.ctx.hud.hintShown;
    if (h === 'phone_redial' || h === 'phone_dana') this.ctx.hud.hideHint();
  }

  /** Take "Call Peter back" / "Call Dana" down (only those). */
  private clearCallObjective(): void {
    const cur = this.ctx.objectives.current;
    if (cur === '1_7_call_peter' || cur === '1_7_call_dana') this.ctx.objectives.clear();
  }

  // =====================================================================
  // 2. escalation (beats.escalation)
  // =====================================================================

  private beat(ctx: GameContext, id: string, duration: number): void {
    switch (id) {
      case 'flicker':
        // the library's burst (its arc in the fitting), then the bulb's own stutter goes on
        void ctx.scares.play('1_7_landing_flicker');
        this.bulb.flicker(true);
        this.buzz?.setVolume(this.buzzVol * 2.2, 1.5);
        this.caption('sfx.apt.landing.buzz');
        // the light under the door: if she is turned away, her head comes round to it
        {
          const d = this.mark('apt_peephole').pos;
          this.beatLook(ctx, d[0], d[1] - 0.45, d[2]);
        }
        break;
      case 'bleed':
        this.bleedOn = true;
        // the landing wall's glow (its first quad): turned away, her head comes round to it
        {
          const q = (this.def.glows ?? []).find((g) => g.id === 'bleed_south')?.quads?.[0]?.pos;
          if (q) this.beatLook(ctx, q[0], q[1], q[2]);
        }
        this.bleed.to(1, duration || 16);
        this.glassBleed.to(1, duration || 16);
        for (let i = 0; i < 3; i++) {
          const name = ['bleed_south', 'bleed_east', 'bleed_west'][i];
          const h = this.playSound(name, { occlusion: true, volume: 0, noCaption: i > 0 });
          h.setOcclusion(1, 0);
          this.bleedSounds.push(h);
          void this.wait(i * this.n.bleedStagger).then((ok) => ok && h.setVolume(this.soundAt(name).volume ?? 0.05, 3));
        }
        break;
      case 'hush':
        // every static source in the game dies (staticCutout), and the scene's own beds with it;
        // a ring-back dies with them, and the phone takes no more calls
        this.hushed = true;
        this.dialer.stop();
        void ctx.scares.play('1_7_hush');
        this.hush(ctx);
        break;
      case 'knock':
        void this.knock(ctx);
        break;
    }
  }

  /** Every static source to silence at once (and the room with it): the silence before the knock. */
  private hush(ctx: GameContext): void {
    this.bleedOn = false;
    this.bleed.cut();
    this.glassBleed.cut();
    for (const h of this.bleedSounds) h.stop(0.05);
    this.bleedSounds = [];
    for (const b of this.beds) b.h.setVolume(0, 0.12);
    this.buzz?.setVolume(0, 0.12);
    // not digital zero (FEEL p4r4 #2: it read as the audio dropping out): a faint room floor stays, ~-57 dBFS
    ctx.audio.setRoomTone(this.n.hushRoomTone, 0.2);
    ctx.renderer.setStatic('1_7_bleed', 0);
  }

  /** The knocks' gain for her distance from the door now (linear; 1 from `knockNearFrom` m). Allocation-free. */
  private knockCap(): number {
    this.ctx.activeCamera.getWorldPosition(_v);
    const d = _v.distanceTo(this.knockAt);
    const from = this.n.knockNearFrom;
    const full = this.n.knockNearFull;
    const k = THREE.MathUtils.clamp((from - d) / Math.max(0.01, from - full), 0, 1);
    return Math.pow(10, (this.n.knockNearDb * k) / 20);
  }

  private async knock(ctx: GameContext): Promise<void> {
    this.stage = 'knock';
    ctx.flags.set('1_7_restless', false);
    this.watch.haunts.release();
    this.dialer.stop();
    ctx.dialogue.stop('main');
    this.knockT = 0;
    this.knockGain = this.knockCap();
    this.knockH = this.playSound('knock', { volume: (this.soundAt('knock').volume ?? 1) * this.knockGain });
    // the three knocks (sfx.apt.knock: ~0.95 s apart), then a beat
    if (!(await this.wait(this.n.knockLength + this.n.knockToLine))) return;
    const said = await ctx.dialogue.play('1_7_knock');
    if (!this.alive) return;
    void said;
    ctx.flags.set('1_7_knocked', true);
    ctx.objectives.set('1_7_peephole');
    this.stage = 'knocked';
    // the room creeps back (no static): air, the set's hiss, the bulb's buzz behind the door
    ctx.audio.setRoomTone(1, 4);
    for (const b of this.beds) b.h.setVolume(b.vol * 0.8, 5);
    this.buzz?.setVolume(this.buzzVol * 2.2, 3);
  }

  // =====================================================================
  // 3. the peephole
  // =====================================================================

  private async peephole(ctx: GameContext): Promise<void> {
    this.stage = 'peephole';
    ctx.flags.set('1_7_peeping', true);
    ctx.input.lock('1_7:peephole', { move: true });
    await ctx.fade.to(1, 0.22);
    if (!this.alive) return;
    this.peep.onShut = () => {
      // the lids meet: when they open, the end of the landing is empty
      this.hallFigure.visible = false;
    };
    this.peep.open(ctx, THREE.MathUtils.degToRad(this.n.peepEndYaw));
    // the early haunt goes now, in the black: the one in the corner is this same figure
    this.watch.haunts.clear();
    const hf = this.mark('apt_hall_figure');
    this.hallFigure.position.set(...hf.pos);
    this.hallFigure.rotation.set(0, THREE.MathUtils.degToRad(hf.yaw), 0);
    setFigureGlow(this.hallFigure, 0.12);
    this.hallFigure.visible = true;
    this.peepT = this.peepFoundT = 0;
    this.peepSeenT = -1;
    this.peepBlinked = false;
    this.tint(true);
    ctx.renderer.vignette = Math.max(ctx.renderer.vignette, 0.55);
    ctx.renderer.chromaBleed = Math.max(ctx.renderer.chromaBleed, 0.35);
    void ctx.fade.to(0, 0.3);
    if (!(await this.wait(1.2))) return;
    if (!this.peepBlinked) ctx.hud.hint('peephole_blink', { again: true });
  }

  private blink(): void {
    if (this.peepBlinked) return;
    this.peepBlinked = true;
    this.peep.blink();
    void this.peepEnd(this.ctx);
  }

  private async peepEnd(ctx: GameContext): Promise<void> {
    if (!(await this.wait(0.5 + this.n.peepAfterBlink))) return;
    await ctx.fade.to(1, 0.25);
    if (!this.alive) return;
    this.peep.close(ctx);
    this.tint(false);
    ctx.renderer.vignette = 0;
    ctx.renderer.chromaBleed = 0;
    ctx.input.unlock('1_7:peephole');
    ctx.flags.set('1_7_peeping', false);
    ctx.flags.set('1_7_peeped', true);
    ctx.objectives.set('1_7_wait');
    this.stage = 'waiting';
    this.peepEndT = this.t;
    // what the early haunt left goes with the black; the watch begins (nightWatch.ts)
    this.watch.haunts.clear();
    this.watch.start();
    void ctx.fade.to(0, 0.45);
  }

  /**
   * The haunt peep_black: a tap, and through the lens only black. Then it takes its face away from
   * the glass, and stands there; the bulb goes out for a beat, and there is only the landing.
   */
  private async peepBlack(ctx: GameContext): Promise<void> {
    if (this.peep.isActive || this.stage !== 'waiting') return;
    this.watch.haunts.peep.look2();
    ctx.input.lock('1_7:peephole', { move: true });
    await ctx.fade.to(1, 0.22);
    if (!this.alive) return;
    this.peep.onShut = () => (this.hallFigure.visible = false);
    this.peep.open(ctx, 0);
    this.peepBlinked = true;
    const m = this.mark('apt_black_figure');
    this.hallFigure.position.set(...m.pos);
    this.hallFigure.rotation.set(0, THREE.MathUtils.degToRad(m.yaw), 0);
    setFigureGlow(this.hallFigure, this.n.blackGlow);
    this.hallFigure.visible = true;
    this.blackT = 0;
    this.tint(true);
    ctx.renderer.vignette = Math.max(ctx.renderer.vignette, 0.55);
    ctx.renderer.chromaBleed = Math.max(ctx.renderer.chromaBleed, 0.35);
    void ctx.fade.to(0, 0.3);
    if (!(await this.wait(this.n.blackFor + this.n.blackBack + this.n.blackHold))) return;
    this.peep.blink();
    if (!(await this.wait(1.7))) return;
    await ctx.fade.to(1, 0.25);
    if (!this.alive) return;
    this.blackT = -1;
    this.peep.close(ctx);
    this.tint(false);
    this.hallFigure.visible = false;
    ctx.renderer.vignette = 0;
    ctx.renderer.chromaBleed = 0;
    ctx.input.unlock('1_7:peephole');
    this.watch.haunts.peep.end();
    void ctx.fade.to(0, 0.45);
  }

  /** The prop batches dimmed with the landing bulb while the eye is at the door (the lens sees only the landing). */
  private tint(on: boolean): void {
    this.tinted = on;
    this.bulb.deep = on;
    if (!on) for (const b of this.batches) b.mat.color.copy(b.base);
  }

  // =====================================================================
  // 4. the night moves on
  // =====================================================================

  private async doze(ctx: GameContext): Promise<void> {
    if (this.stage !== 'waiting') return;
    this.stage = 'cut';
    ctx.flags.set('1_7_dozed', true);
    ctx.objectives.clear();
    const cut = this.timeCut(ctx, this.n.clockDoze / 60);
    if (!(await this.wait(this.n.timeCutFade + 0.1))) return;
    // under the black the room is put back: the locks on, the suit on its hook
    this.watch.reset();
    await cut;
    if (!this.alive) return;
    // later: the bulb has given up flickering, the room is still; she is up by the couch
    this.bulb.flicker(false);
    this.buzz?.setVolume(this.buzzVol, 1);
    const sp = this.def.spawns?.couch;
    if (sp) ctx.player.teleport(sp.pos, sp.yaw);
    ctx.player.pitch = THREE.MathUtils.degToRad(this.n.couchPitch);
    // she comes to facing the door and her suit on its hook (FEEL p4r8 #2: she woke facing the
    // kitchen and the suit's switch-on played behind her); the time cut is a hard cut, under black
    _v.copy(ctx.player.position);
    _v.y += ctx.player.tuning.eyeStand;
    ctx.player.yaw = this.yawToHook(_v, ctx.player.yaw);
    void ctx.fade.to(0, 2.6);
    if (!(await this.wait(this.n.suitAfter))) return;
    void this.suitWakes(ctx);
  }

  /** Black, the LED clock rolling on to `minutes`, the room's sound held low. */
  private async timeCut(ctx: GameContext, minutes: number): Promise<boolean> {
    for (const b of this.beds) b.h.setVolume(b.vol * this.n.timeCutBeds, this.n.timeCutBedsFade);
    await ctx.fade.to(1, this.n.timeCutFade);
    if (!this.alive) return false;
    this.clock.runTo(minutes, this.n.timeCutBlack);
    this.clock.glow = 1;
    if (!(await this.wait(this.n.timeCutBlack + 0.4))) return false;
    for (const b of this.beds) b.h.setVolume(b.vol, 3);
    return true;
  }

  // =====================================================================
  // 5. her suit
  // =====================================================================

  private async suitWakes(ctx: GameContext): Promise<void> {
    this.stage = 'suit';
    this.playSound('suit_wake');
    if (this.suitScreen) this.screenGain(this.suitScreen, this.suitScreenBase * 2.5);
    // on the crackle her head turns toward it if it is out of her view (lookPull)
    if (!this.hookInView(this.ctx)) this.startLookAssist(this.suitHook[0], this.suitHook[1], this.suitHook[2], this.n.suitLookAssist, this.n.suitLookRate);
    if (!(await this.wait(this.n.suitWarnToBurst))) return;
    // the burst waits for her eyes: the crackle by the door again every `suitWarnAgain` s until the
    // hook is within `suitViewDeg` of her view, in the clear (she turns to it), or `suitBurstWait` s
    // have gone (FEEL p4r3 #7: it lit up behind her, captioned, not seen); update() fires it
    this.burstWaitT = this.burstWarnT = 0;
  }

  /** The yaw (radians, the player's convention, wrapped near `near`) that faces the hook from `eye`. */
  private yawToHook(eye: THREE.Vector3, near: number): number {
    const yaw = Math.atan2(-(this.suitHook[0] - eye.x), -(this.suitHook[2] - eye.z));
    return yaw + Math.round((near - yaw) / (Math.PI * 2)) * Math.PI * 2;
  }

  /**
   * Ease her look toward (x, y, z) for `dur` s at `rate` (1/s of the remaining angle) in this stage:
   * the suit's warning crackle with the hook out of view (FEEL p4r8 #2), and the escalation's
   * flicker and bleed with the door behind her (FEEL p4r10 #6: a window-watcher saw them only as a
   * faint blob in the glass). Allocation-free.
   */
  private startLookAssist(x: number, y: number, z: number, dur: number, rate: number): void {
    this.lookAt.set(x, y, z);
    this.lookDur = dur;
    this.lookRate = rate;
    this.lookStage = this.stage;
    this.lookAssistT = 0;
  }

  /** An escalation beat behind her (more than `beatLookDeg` off her view): her head eases round to it. */
  private beatLook(ctx: GameContext, x: number, y: number, z: number): void {
    ctx.player.camera.getWorldPosition(_v);
    ctx.player.camera.getWorldDirection(_w2b);
    _w.set(x - _v.x, 0, z - _v.z).normalize();
    _w2b.y = 0;
    _w2b.normalize();
    if (_w.dot(_w2b) > Math.cos(THREE.MathUtils.degToRad(this.n.beatLookDeg))) return;
    this.startLookAssist(x, y, z, this.n.beatLookAssist, this.n.beatLookRate);
  }

  /**
   * The look assist: a damped pull that fades in over 0.4 s and lets go after its length, once the
   * stage moves on, or while her look is locked; never a snap and never a lock (her own look still
   * turns her).
   */
  private lookPull(dt: number, ctx: GameContext): void {
    this.lookAssistT += dt;
    if (this.lookAssistT > this.lookDur || this.stage !== this.lookStage || !ctx.input.canLook) {
      this.lookAssistT = -1;
      return;
    }
    const p = ctx.player;
    p.camera.getWorldPosition(_v);
    const a = this.lookAt;
    let yaw = Math.atan2(-(a.x - _v.x), -(a.z - _v.z));
    yaw += Math.round((p.yaw - yaw) / (Math.PI * 2)) * Math.PI * 2;
    const horiz = Math.hypot(a.x - _v.x, a.z - _v.z);
    const pitch = Math.atan2(a.y - _v.y, Math.max(0.3, horiz));
    const fadeIn = Math.min(1, this.lookAssistT / 0.4);
    const fadeOut = Math.min(1, (this.lookDur - this.lookAssistT) / 0.5);
    const k = (1 - Math.exp(-this.lookRate * dt)) * fadeIn * fadeIn * (3 - 2 * fadeIn) * Math.max(0, fadeOut);
    p.yaw += (yaw - p.yaw) * k;
    p.pitch += (pitch - p.pitch) * k;
  }

  /**
   * The hook in her view: within suitViewDeg of its centre, nothing solid between, and not behind
   * the floor lamp's shade (FEEL p4r9 #2: the shade has no collider and hid the suit's screen; the
   * shade's bounds are ApartmentSet.lampShade). Allocation-free.
   */
  private hookInView(ctx: GameContext): boolean {
    const cam = ctx.activeCamera;
    cam.getWorldPosition(_v);
    _w.set(...this.suitHook).sub(_v);
    const d = _w.length();
    if (d < 0.01) return true;
    _w.divideScalar(d);
    cam.getWorldDirection(_w2b);
    if (_w.dot(_w2b) < Math.cos(THREE.MathUtils.degToRad(this.n.suitViewDeg))) return false;
    if (this.hookBehindShade(_v, _w, d)) return false;
    return this.collision.raycast(_v, _w, Math.max(0, d - 0.35), true) === null;
  }

  /** Whether the line from `eye` along unit `dir` for `d` m passes through the floor lamp's shade. */
  private hookBehindShade(eye: THREE.Vector3, dir: THREE.Vector3, d: number): boolean {
    const shade = this.set.lampShade;
    if (shade.isEmpty()) return false;
    _ray.origin.copy(eye);
    _ray.direction.copy(dir);
    const hit = _ray.intersectBox(shade, _hit);
    return hit !== null && hit.distanceTo(eye) < d;
  }

  /** The hook's line from where her eye is now clears the lamp's shade (smoke). */
  hookClearOfShade(ctx: GameContext): boolean {
    ctx.activeCamera.getWorldPosition(_v);
    _w.set(...this.suitHook).sub(_v);
    const d = _w.length();
    return !this.hookBehindShade(_v, _w.divideScalar(Math.max(1e-6, d)), d);
  }

  private suitBurst(ctx: GameContext): void {
    this.burstWaitT = -1;
    this.playSound('suit_burst');
    this.suitStatic = this.playSound('suit_static', { fadeIn: 0.12 });
    this.suitT = 0;
    // the moment reads (FEEL p4r7 #7: a small square by the door): its cold light floods the boards,
    // the wall and the ceiling over `suitBurstSpill` x its rest level, and the picture's static
    // surges (update), both settling over `suitBurstSurge` s; REDUCE FLASHING: half the surge
    const calm = !!ctx.settings.get('reduceFlashing');
    this.spill.to(calm ? 1 + (this.n.suitBurstSpill - 1) * 0.5 : this.n.suitBurstSpill, 0.15);
    void this.wait(0.3).then((ok) => ok && this.suitT >= 0 && this.spill.to(1, Math.max(0.2, this.n.suitBurstSurge - 0.3)));
    ctx.flags.set('1_7_suit_on', true);
    ctx.objectives.set('1_7_cord');
  }

  private async unplug(ctx: GameContext): Promise<void> {
    this.stage = 'unplugged';
    ctx.flags.set('1_7_unplugged', true);
    if (this.led) this.led.visible = false;
    ctx.objectives.clear();
    // it keeps playing: three more seconds of it, unplugged
    if (!(await this.wait(this.n.suitDieAfter))) return;
    this.playSound('suit_dead');
    this.suitStatic?.stop(0.03);
    this.suitStatic = null;
    this.suitT = -1;
    this.spill.cut();
    if (this.suitScreen) this.screenGain(this.suitScreen, 0);
    ctx.renderer.setStatic('1_7_suit', 0);
    // and the room is quieter than it has been all night
    for (const b of this.beds) b.h.setVolume(b.vol * this.n.unpluggedBeds, this.n.unpluggedBedsFade);
    if (!(await this.wait(this.n.dawnAfter))) return;
    void this.toDawn(ctx);
  }

  // =====================================================================
  // 6. dawn, and the glass
  // =====================================================================

  private async toDawn(ctx: GameContext): Promise<void> {
    if (!(await this.timeCut(ctx, this.n.clockDawn / 60))) return;
    this.sirens?.setVolume(0, 2);
    this.birds = this.playSound('dawn_birds', { fadeIn: 5 });
    this.dawnK = 0;
    this.stage = 'dawn';
    this.windowNudgeT = this.t;
    void ctx.fade.to(0, this.n.dawnRamp * 0.6);
    if (!(await this.wait(this.n.dawnRamp * 0.5))) return;
    ctx.objectives.set('1_7_window');
    this.dawnObjT = 0;
  }

  /**
   * Jump 2's figure, once per entry (before the warm-up compiles it): its hit take (one shot,
   * clamped on its last frame), and its own glow materials (setFigureGlow made them per model:
   * never the cache's) drawn after the window's glass film and without fog, so pressed to the pane
   * it is darker and more solid than the street behind it, not ghosted by the glass and the haze.
   */
  private prepareSlamFigure(): void {
    this.slamTake = this.playIdle(this.slamFigure, SLAM_TAKE);
    if (this.slamTake) {
      this.slamTake.action.setLoop(THREE.LoopOnce, 1);
      this.slamTake.action.clampWhenFinished = true;
    }
    this.slamFigure.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      mesh.renderOrder = 10;
      // its arms reach out of its rest bounds in the take
      mesh.frustumCulled = false;
      if (!mesh.material.userData.instanceMaterial) return;
      mesh.material.transparent = true;
      (mesh.material as THREE.MeshLambertMaterial).fog = false;
    });
  }

  private async slam(ctx: GameContext): Promise<void> {
    this.stage = 'slam';
    ctx.objectives.clear();
    ctx.input.lock('1_7:slam', { move: true, look: true });
    // from here her eye is scripted (the lean in, the knock, the fall); scene exit gives it back
    const p = ctx.player;
    const cam = p.camera;
    p.controlsCamera = false;
    this.camA.copy(cam.position);
    this.angA.set(cam.rotation.x, cam.rotation.y, cam.rotation.z);
    // she leans in to look out between the slats: her feet to apt_slam_lean's depth (never back),
    // her head on over the radiator `slamHeadLean` m more, square to the glass, her look settling
    // between where its face and its screen will be
    // (a fallback brings her from wherever she stands: her x into the pane's span, a longer lean)
    const fm = this.mark('apt_slam_figure');
    const fig = this.slamFigure;
    let x = Math.min(this.paneX1, Math.max(this.paneX0, p.position.x));
    // never square behind the sash's centre bar (the pane's middle, the figure mark's x): from her
    // eye it would cut the chest screen, its face, in two. She takes the side she is on.
    const mid = fm.pos[0];
    const clear = this.n.slamMullionClear;
    if (Math.abs(x - mid) < clear) x = Math.min(this.paneX1, Math.max(this.paneX0, x < mid - 1e-3 ? mid - clear : mid + clear));
    fig.position.set(x, fm.pos[1], fm.pos[2]);
    fig.updateMatrixWorld(true);
    const leanZ = Math.min(p.position.z, this.mark('apt_slam_lean').pos[2]);
    p.position.x = x;
    p.position.z = leanZ;
    // her eye stoops in under the blind to the figure's face (FEEL p4r9 #3: from standing height ~0.7 m
    // back it read as a medium shot low in the pane): `slamEyeHeight` m up, `slamEyeGap` m from where
    // its face and screen press the glass, never further back than the lean would put it
    const contactZ = fm.pos[2] + SLAM_CONTACT;
    this.camB.set(x, this.n.slamEyeHeight, Math.min(contactZ + this.n.slamEyeGap, Math.min(this.camA.z, leanZ) - this.n.slamHeadLean));
    const yaw = Math.round(this.angA.y / (Math.PI * 2)) * Math.PI * 2; // facing -Z (the window)
    const pitch = Math.atan2(fm.pos[1] + SLAM_AIM_Y - this.camB.y, this.camB.z - (fm.pos[2] + SLAM_CONTACT));
    this.angB.set(pitch, yaw, 0);
    p.yaw = yaw;
    p.pitch = pitch;
    const far = Math.hypot(this.camB.x - this.camA.x, this.camB.z - this.camA.z);
    const turn = THREE.MathUtils.radToDeg(Math.abs(this.angA.y - yaw));
    this.leanDur = Math.max(this.n.slamLean, far / Math.max(0.1, this.n.slamLeanSpeed), turn / Math.max(1, this.n.slamTurnRate));
    this.leanT = 0;
    if (!(await this.wait(this.leanDur))) return;
    // Jump 2 (scares.json 1_7_window_slam): the figure hits the pane (its take from the top), the
    // shudder, the slam, the sting; the hit knocks through her view
    // pressed to the glass its screen's spill and the dawn behind it catch its outline harder
    // (the hood's rim, the shoulders: FEEL p4r10 #2, the head read as a featureless hole)
    setFigureGlow(fig, this.n.slamGlow);
    if (this.slamTake) {
      this.slamTake.action.reset().play();
      this.slamTake.mixer.update(0);
    }
    this.leanT = -1;
    this.joltT = 0;
    ctx.audio.bodyFoley('gasp');
    const played = ctx.scares.play('1_7_window_slam');
    // she reels back and goes down: `slamFallTime` s back off the glass (`slamRecoilBack` m, her
    // head up `slamRecoilPitch`, rolled `slamRecoilRoll`), her legs going under her (`slamFallDrop`
    // m lower, landing a beat later), looking up at the window. Its face on the glass is held
    // `slamFallAfter` s first (FEEL p4r9 #3: 0.22 s was too short to register); the scare's `hold`
    // (scares.json, 0.45 s) takes the figure a breath into the reel, so the window over her on the
    // floor is empty
    // its palms and face print the glass where they pressed (from its own bones, a beat into
    // the press), and the prints stay after it is gone
    const smearAt = Math.min(this.n.smearAfter, this.n.slamFallAfter);
    if (!(await this.wait(smearAt))) return;
    this.smear.place(fig, fm.pos[2] + SLAM_CONTACT + 0.004);
    if (!(await this.wait(this.n.slamFallAfter - smearAt))) return;
    const back = this.n.slamRecoilBack;
    this.camC.set(this.camB.x + 0.06, this.camB.y - this.n.slamFallDrop, this.camB.z + back);
    const win = this.slamLook;
    this.angC.set(
      Math.max(this.angB.x + THREE.MathUtils.degToRad(this.n.slamRecoilPitch), Math.atan2(win.y - this.camC.y, this.camC.z - win.z)),
      this.angB.y - 0.05,
      THREE.MathUtils.degToRad(this.n.slamRecoilRoll),
    );
    this.fallT = 0;
    this.fallThud = false;
    ctx.audio.bodyFoley('stumble');
    // on the floor: the window empty above her, held; then a last blow on the glass and a hard cut
    if (!(await this.wait(this.n.slamFallTime * SLAM_FALL_LAND))) return;
    if (!(await this.wait(this.n.slamFallHold))) return;
    if (!(await played) && this.alive) this.slamFigure.visible = false;
    if (!this.alive) return;
    this.playSound('window_slam', { position: _w.copy(win), volume: this.n.slamCutBlow });
    ctx.fade.cut(1);
    for (const b of this.beds) b.h.setVolume(0, 0.12);
    this.birds?.setVolume(0, 0.12);
    if (!(await this.wait(this.n.slamCutHold))) return;
    void this.advance({ fadeOut: 0 });
  }

  // =====================================================================
  // per frame
  // =====================================================================

  private caption(id: string): void {
    const c = this.ctx.data.subtitles.captions[id];
    if (c) this.ctx.hud.showCaption(c.text, c.seconds ?? 2.5, { priority: c.priority });
  }

  /** The watch's frame (nightWatch.ts): the early haunt while the walls glow, then her job until she may sit. */
  private updateWatch(dt: number, ctx: GameContext): void {
    if (this.stage === 'escalation' && this.earlyDue && this.beatT >= this.n.earlyHauntAt) {
      this.earlyDue = false;
      this.watch.layEarly();
    }
    const busy = this.peep.isActive || this.dialer.busy || ctx.dialogue.currentOn('main') !== null || ctx.fade.level > 0.5 || this.stage === 'cut';
    this.watch.update(dt, busy);
    if (this.blackT >= 0) {
      // it takes its face from the lens
      this.blackT += dt;
      const u = THREE.MathUtils.clamp((this.blackT - this.n.blackFor) / Math.max(0.1, this.n.blackBack), 0, 1);
      const m = this.mark('apt_black_figure').pos;
      const to = this.mark('apt_black_back').pos;
      const k = u * u * (3 - 2 * u);
      this.hallFigure.position.z = m[2] + (to[2] - m[2]) * k;
      this.hallFigure.position.y = m[1] + (to[1] - m[1]) * k;
    }
  }

  update(dt: number, ctx: GameContext): void {
    this.t += dt;
    this.updateWatch(dt, ctx);
    const calm = !!ctx.settings.get('reduceFlashing');
    const wasBusy = this.dialer.busy;
    this.dialer.update(dt);
    this.smear.update(dt);
    this.clock.calm = calm;
    this.clock.update(dt);
    this.dialer.screen.setClock(this.clock.minutes);

    // the phone: redial Peter (or Dana once) until the knock
    const beats = this.def.beats?.escalation ?? [];
    const nextBeat = this.stage === 'escalation' && this.beatIdx < beats.length ? beats[this.beatIdx].t : Infinity;
    // a beat that is due goes first: no new call on top of it
    const canCall = (this.stage === 'calls' || this.stage === 'escalation') && !this.hushed && this.beatT < nextBeat && !wasBusy && !this.dialer.busy && !ctx.dialogue.currentOn('main') && ctx.fade.level < 0.9;
    // FEEL p4r6 #7: a press never vanishes. Before the hush, a press while a beat or her words hold
    // the phone (no call up) waits and dials when they have played; from the hush on, the phone
    // reaches nothing: a dead click and NO SIGNAL on the panel (PhoneDialer.deadLine)
    const phonePressed = ctx.input.wasPressed('phone');
    const beforeHush = (this.stage === 'calls' || this.stage === 'escalation') && !this.hushed;
    if (phonePressed && this.watch.haunts.phone.open) this.watch.haunts.phone.hangUp();
    else if (canCall && (phonePressed || this.callQueued)) {
      this.callQueued = false;
      void this.call(ctx);
    } else if (phonePressed && !wasBusy && !this.dialer.busy && ctx.state === 'playing') {
      // (a press under the fade-in waits too: it dials as the picture comes up, FEEL p4r10 #11)
      if (beforeHush) this.callQueued = true;
      else if (DEAD_LINE_STAGES.has(this.stage) && ctx.fade.level < 0.9) this.dialer.deadLine(this.speakerName('peter'));
    }
    if (!beforeHush) this.callQueued = false;
    // the REDIAL nudge only while calling is the thing to do (not in the escalation's silences: FEEL p4r3 #7)
    if (canCall && this.stage === 'calls' && this.t - this.lastCallT > this.n.callNudge && this.t > 6) {
      this.lastCallT = this.t;
      ctx.hud.hint(this.signalSaid && !this.danaCalled ? 'phone_dana' : 'phone_redial', { again: true });
    }
    if (this.lookAssistT >= 0) this.lookPull(dt, ctx);
    // her suit's burst, held for her eyes (suitWakes)
    if (this.burstWaitT >= 0 && this.stage === 'suit') {
      this.burstWaitT += dt;
      this.burstWarnT += dt;
      if (this.hookInView(ctx) || this.burstWaitT >= this.n.suitBurstWait) this.suitBurst(ctx);
      else if (this.burstWarnT >= this.n.suitWarnAgain) {
        this.burstWarnT = 0;
        this.playSound('suit_wake');
        // the crackle again: her look eases toward it again (still out of view, or it would have burst)
        if (this.lookAssistT < 0) this.startLookAssist(this.suitHook[0], this.suitHook[1], this.suitHook[2], this.n.suitLookAssist, this.n.suitLookRate);
      }
    }
    if (this.stage === 'calls' && !this.dialer.busy && !ctx.dialogue.currentOn('main')) {
      // the night starts by itself `escalateAfter` s in, or `danaWait` s after "Call Dana" if she never does
      const late = this.signalAt >= 0 && !this.danaCalled && this.t - this.signalAt > this.n.danaWait;
      if (late || this.t + this.restlessT > this.n.escalateAfter) this.startEscalation();
    }

    // the escalation's clock runs whatever she does (FEEL p4r5 #2: it used to stop for every
    // call, and a player redialling as told stalled the night); it holds at a beat that is due
    // until no call or line is up, so a beat never lands on a ring-back or her words; a ring-back
    // holds it `beatWaitMax` s at most, then the call is dropped: the knock always comes
    if (this.stage === 'escalation' && this.beatT >= nextBeat) {
      const lineUp = !!ctx.dialogue.currentOn('main');
      if (this.dialer.busy) {
        this.beatWaitT += dt;
        if (this.beatWaitT >= this.n.beatWaitMax && !lineUp) this.dialer.stop();
      }
      if (!this.dialer.busy && !lineUp) {
        this.beatWaitT = 0;
        while (this.beatIdx < beats.length && beats[this.beatIdx].t <= this.beatT) {
          const b = beats[this.beatIdx++];
          this.beat(ctx, b.id, b.duration ?? 0);
          if (this.stage !== 'escalation') break;
        }
      }
    } else if (this.stage === 'escalation') {
      this.beatT = Math.min(this.beatT + dt, nextBeat);
    }

    // the landing bulb, its buzz and (at the peephole) the landing's light
    this.bulb.update(dt, calm, this.scareK);
    if (this.buzz && this.bulb.isFlickering && this.stage !== 'knock') this.buzz.setRate(0.97 + 0.06 * this.bulb.level, 0.03);
    if (this.tinted) {
      const k = 0.12 + 0.88 * this.bulb.level;
      for (let i = 0; i < this.batches.length; i++) this.batches[i].mat.color.copy(this.batches[i].base).multiplyScalar(k * this.batches[i].k);
      // its dull screen drops with the bulb's dark beats: then you are least sure it is there
      for (let i = 0; i < this.hallScreens.length; i++) this.screenGain(this.hallScreens[i], this.n.peepScreenGain * (0.35 + 0.65 * this.bulb.level), dt);
    }
    // the photo by the door: crooked until her fingers straighten it (as 1.1)
    if (this.photoT >= 0 && this.photoT < 1) {
      this.photoT = Math.min(1, this.photoT + dt / 0.6);
      const a = this.photoT;
      this.set.photo.rotation.z = THREE.MathUtils.degToRad(this.n.photoTilt) * (1 - a * a * (3 - 2 * a)) - Math.sin(a * Math.PI) * 0.01;
    }

    // the knocks: capped by how near the door she is, while they play
    if (this.knockT >= 0) {
      this.knockT += dt;
      if (this.knockT > this.n.knockLength + 0.5) {
        this.knockT = -1;
        this.knockH = null;
      } else {
        const g = this.knockCap();
        if (Math.abs(g - this.knockGain) > 0.01) {
          this.knockGain = g;
          this.knockH?.setVolume((this.soundAt('knock').volume ?? 1) * g, 0.08);
        }
      }
    }
    // the walls
    this.bleed.update(dt, calm);
    this.glassBleed.update(dt, calm);
    if (this.bleedOn) ctx.renderer.setStatic('1_7_bleed', this.n.bleedStatic * this.bleed.level);

    // the set that will not turn off: its light breathes with the picture
    const tvK = staticBreath(this.t * 0.5, 11, calm);
    const mains = this.watch.mains;
    this.set.tvLight.intensity = this.set.tvBase * (0.82 + 0.18 * tvK) * mains;
    this.set.tvMat.emissiveIntensity = mains;
    this.set.tvGlow.opacity = this.set.tvGlowBase * (0.82 + 0.18 * tvK);

    // the peephole
    if (this.peep.isActive) {
      this.peep.update(dt, ctx);
      this.peepT += dt;
      if (!this.peepBlinked && this.stage === 'peephole') {
        this.peep.lookDir(_v);
        this.peep.lens.getWorldPosition(_w2);
        _w.copy(this.hallFigure.position).setY(this.hallFigure.position.y + 1.3).sub(_w2).normalize();
        const dot = _v.dot(_w);
        if (dot > this.n.peepFoundDot) this.peepFoundT += dt;
        if (this.peepSeenT >= 0) this.peepSeenT += dt;
        else if (dot > this.n.peepSeenDot) this.peepSeenT = 0;
        if (ctx.input.wasPressed('interact') || this.peepFoundT > this.n.peepFoundHold || this.peepSeenT > this.n.peepAutoBlink) this.blink();
      }
    }

    // waiting for morning (the night moves on
    // by itself `restAfter` s after the watch; `dozeAfter` s in whatever happened)
    if (this.stage === 'waiting' && !this.peep.isActive && ((this.watch.over && this.watch.overT > this.n.restAfter) || this.t - this.peepEndT > this.n.dozeAfter)) void this.doze(ctx);

    // her suit playing on its hook
    this.spill.update(dt, calm);
    if (this.suitT >= 0) {
      this.suitT += dt;
      const k = staticBreath(this.t, 21, calm);
      if (this.suitScreen) this.screenGain(this.suitScreen, this.suitScreenBase * (3 + 1.5 * k), dt);
      // the burst's surge over the first suitBurstSurge s, settling to the static it plays at
      const surge = Math.max(0, 1 - this.suitT / Math.max(0.1, this.n.suitBurstSurge));
      ctx.renderer.setStatic('1_7_suit', (this.n.suitPostStatic * (0.7 + 0.3 * k) + this.n.suitBurstStatic * surge * surge) * (calm ? 0.5 : 1));
    }

    // dawn coming up
    if (this.dawnK >= 0 && this.dawnK < 1) {
      this.dawnK = Math.min(1, this.dawnK + dt / Math.max(0.1, this.n.dawnRamp));
      this.applyDawn(this.dawnK * this.dawnK * (3 - 2 * this.dawnK));
    }

    // Jump 2: her lean in, the hit's knock through her, her fall (game time: a pause holds all three)
    if (this.leanT >= 0 || this.fallT >= 0 || this.joltT >= 0) this.slamCamera(dt, ctx);

    // at the glass
    if (this.stage === 'dawn') {
      ctx.player.camera.getWorldDirection(_v);
      _w.copy(this.slamLook).sub(ctx.player.camera.getWorldPosition(_w2)).normalize();
      const facing = _v.dot(_w) > this.n.slamLookDot;
      this.windowLookT = this.nearWindow && facing && this.dawnK >= 1 ? this.windowLookT + dt : 0;
      if (this.dawnObjT >= 0) this.dawnObjT += dt;
      // she looks out (anywhere in the window's bay, facing the pane); if she lingers, a hint, then
      // the glass draws her in (in the bay: `slamFallbackAfter`; anywhere: `slamGiveUpAfter`), so
      // Jump 2 always comes and the night always ends
      const ready = this.dawnObjT >= 0 && ctx.state === 'playing';
      if (this.windowLookT > this.n.slamLookHold) void this.slam(ctx);
      else if (ready && ((this.nearWindow && this.dawnObjT > this.n.slamFallbackAfter) || this.dawnObjT > this.n.slamGiveUpAfter)) void this.slam(ctx);
      else if (ready && !this.windowHinted && this.dawnObjT > this.n.windowHintAfter) {
        this.windowHinted = true;
        this.windowNudgeT = this.t;
        ctx.hud.hint('dawn_window', { again: true });
      } else if (this.t - this.windowNudgeT > this.n.windowNudge) {
        this.windowNudgeT = this.t;
        ctx.objectives.show();
      }
    }
  }

  /**
   * Jump 2's scripted eye (controlsCamera is off): the lean (camA -> camB, smoothstep over
   * `slamLean`), the fall (camB -> camC: back and up fast, ease-out over `slamFallTime`; down
   * slower, landing at SLAM_FALL_LAND of it with the thud), plus the hit's knock (~14 Hz, gone by
   * ~0.35 s; half under REDUCE FLASHING) and her head snapping back off the glass.
   */
  private slamCamera(dt: number, ctx: GameContext): void {
    const cam = ctx.player.camera;
    let px = cam.position.x, py = cam.position.y, pz = cam.position.z;
    let ax = this.angB.x, ay = this.angB.y, az = this.angB.z;
    if (this.leanT >= 0) {
      this.leanT += dt;
      const u = Math.min(1, this.leanT / Math.max(0.05, this.leanDur));
      const k = u * u * (3 - 2 * u);
      px = this.camA.x + (this.camB.x - this.camA.x) * k;
      py = this.camA.y + (this.camB.y - this.camA.y) * k;
      pz = this.camA.z + (this.camB.z - this.camA.z) * k;
      ax = this.angA.x + (this.angB.x - this.angA.x) * k;
      ay = this.angA.y + (this.angB.y - this.angA.y) * k;
      az = this.angA.z + (this.angB.z - this.angA.z) * k;
    } else if (this.fallT >= 0) {
      this.fallT += dt;
      const dur = Math.max(0.1, this.n.slamFallTime);
      // back and up: fast, eased out
      const ub = Math.min(1, this.fallT / dur);
      const kb = 1 - (1 - ub) * (1 - ub) * (1 - ub);
      // down: a stumble, then the legs go (eased in, landing at SLAM_FALL_LAND x dur) and a small bounce
      const ud = Math.min(1, this.fallT / (dur * SLAM_FALL_LAND));
      const kd = ud * ud * (1 + 0.6 * (1 - ud)) + (ud >= 1 ? -0.04 * Math.exp(-(this.fallT - dur * SLAM_FALL_LAND) / 0.07) * Math.sin((this.fallT - dur * SLAM_FALL_LAND) * 40) : 0);
      px = this.camB.x + (this.camC.x - this.camB.x) * kb;
      pz = this.camB.z + (this.camC.z - this.camB.z) * kb;
      py = this.camB.y + (this.camC.y - this.camB.y) * kd;
      ax = this.angB.x + (this.angC.x - this.angB.x) * kb;
      ay = this.angB.y + (this.angC.y - this.angB.y) * kb;
      az = this.angB.z + (this.angC.z - this.angB.z) * Math.min(1, kb * 1.2);
      if (!this.fallThud && ud >= 1) {
        this.fallThud = true;
        ctx.audio.bodyFoley('fall');
      }
    }
    if (this.joltT >= 0) {
      this.joltT += dt;
      const amp = THREE.MathUtils.degToRad(this.n.slamJolt) * (ctx.settings.get('reduceFlashing') ? 0.5 : 1);
      ax += amp * slamKnock(this.joltT) + slamRecoil(this.joltT, THREE.MathUtils.degToRad(this.n.slamRecoil));
      ay += 0.6 * amp * slamKnock(this.joltT + 0.03);
      if (this.joltT > 0.6) this.joltT = -1;
    }
    cam.position.set(px, py, pz);
    cam.rotation.set(ax, ay, az, 'YXZ');
    cam.updateMatrixWorld();
  }

  private applyDawn(k: number): void {
    const n = this.night;
    const d = this.dawn;
    // the suit's dead glass by the door catches the room's light: barely there at night, the
    // window's grey in it at dawn (ART p4r2 #11: unplugged, it read as a black hole)
    if (this.suitScreen) setScreenGlass(this.suitScreen, this.n.suitGlassNight + (this.n.suitGlassDawn - this.n.suitGlassNight) * k);
    const bg = this.scene.background as THREE.Color | null;
    if (bg && bg.isColor) bg.copy(n.bg).lerp(d.bg, k);
    const fog = this.scene.fog as THREE.Fog | null;
    if (fog) {
      fog.color.copy(n.fog).lerp(d.fog, k);
      fog.far = THREE.MathUtils.lerp(this.def.environment?.fog.far ?? 34, d.fogFar, k);
    }
    if (this.ambient) {
      this.ambient.color.copy(n.amb).lerp(d.amb, k);
      this.ambient.intensity = THREE.MathUtils.lerp(n.ambI, d.ambI, k);
    }
    this.set.windowLight.color.copy(n.win).lerp(d.win, k);
    this.set.windowLight.intensity = THREE.MathUtils.lerp(n.winI, d.winI, k);
    this.clock.glow = 1 - 0.4 * k;
    // the glass greys over (the overcast in the wet pane), the lamps left on shrink to sallow
    // spots, the street lamp and the lit windows opposite go out, the slats' cold bars come up
    // on the boards, and the colour drains out of the picture
    const set = this.set;
    set.glassMat.emissive.copy(n.glass).lerp(d.glass, k);
    set.glassMat.opacity = THREE.MathUtils.lerp(n.glassOp, d.glassOp, k);
    const lamp = THREE.MathUtils.lerp(1, this.n.dawnLamp, k);
    if (set.lampLight) set.lampLight.intensity = n.lampI * lamp;
    if (set.hoodLight) set.hoodLight.intensity = n.hoodI * lamp;
    set.streetLampMat.emissiveIntensity = 1 - 0.85 * k;
    for (let i = 0; i < DAWN_GLOWS.length; i++) {
      const g = set.glows.get(DAWN_GLOWS[i][0]);
      const to = DAWN_GLOWS[i][2];
      if (g) g.mat.opacity = g.base * (to < 0 ? lamp : THREE.MathUtils.lerp(DAWN_GLOWS[i][1], to, k));
    }
    this.ctx.renderer.desaturate = Math.min(1, this.desat0 + this.n.dawnDesaturate * k);
  }

  beforeRender(ctx: GameContext): void {
    this.peep.render(ctx, this.scene);
    if (!this.peep.isActive) this.watch.haunts.tv.render();
  }

  exit(ctx: GameContext): void {
    this.dialer.stop();
    this.peep.close(ctx);
    this.tint(false);
    ctx.hud.hidePhone();
  }

  dispose(): void {
    this.set?.dispose();
    this.dialer?.dispose();
    this.clock?.dispose();
    this.peep?.dispose();
    this.watch?.dispose();
    this.bleed?.dispose();
    this.glassBleed?.dispose();
    this.spill?.dispose();
    super.dispose();
  }
}

const _w2 = new THREE.Vector3();
/**
 * The decal glows the dawn eases: ApartmentSet.glows id, its level by night and at full dawn (of
 * its rest opacity; a dawn level of -1 follows the lamps' `dawnLamp`). The `dawn:` ones are 1.8's
 * slat bars and sky patch, built dark at load (ApartmentSet.addGlows).
 */
const DAWN_GLOWS: readonly (readonly [string, number, number])[] = [
  ['lamp', 1, -1], ['hood', 1, -1], ['street_halo', 1, 0], ['street_wet', 1, 0], ['street_windows', 1, 0.25], ['street_tv', 1, 0],
  ['window', 1, 0], ['pane_breath', 1, 0.4], ['dawn:blinds', 0, 1], ['dawn:window', 0, 1],
];
