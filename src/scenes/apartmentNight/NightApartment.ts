import * as THREE from 'three';
import { bakeCharacterLight } from '../shared/characterLight';
import { BaseScene } from '../../core/BaseScene';
import type { GameContext } from '../../core/Game';
import type { AudioHandle } from '../../audio/AudioSystem';
import { ApartmentSet, apartmentBake, apartmentLight, type AptBake, type TvCard } from '../../sets/apartment';
import { createGlowMaterial, staticMasterLevel } from '../../assets/placeholderModels';
import { glowDef, glowMaterialFor, glowQuadGeometry, glowQuads } from '../../rendering/lighting';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { KETTLE_CLICK_AT } from '../../audio/nightFoley';
import { TablePhone } from './tablePhone';
import { SteamPlume } from './steam';
import { ChoreIdleClock, checkLock, locksDone, newRoutine, nextStep, NIGHT_LOCKS, passBefore, passStep, type NightLock, type NightStep, type RoutineState } from './routine';

/**
 * NightApartmentScene: Leah's apartment at two in the morning, the night routine shared by
 * 1.5 "The Two A.M. Call" (twoAmCall.ts) and 1.6 "The Last Call" (lastCall.ts), which starts
 * identical to it on purpose (script.md 1.6: "Same route, same narration. Players should feel
 * safe."). The subclass owns the call's story (1.5: the figure under the lamp; 1.6: the call
 * breaking, the freeze); this class owns the room and the routine:
 *
 *  - The set: ApartmentSet by night (sets.json apartment, variant `night`), the scene's own
 *    copy of the `apt_*` marks (scenes.json), the night bake as its prelight. The TV is left on
 *    (it cannot be turned off: 1.1), cycling the night idents with the sound almost all the way
 *    down (scenes.json sound `tv_bed`); its cold light flickers on the ceiling.
 *  - The opening (`<id>_open`, cutscenes.json): a title card over black, the street seen through
 *    the window (sill, glazing bar, the lamp's head and halo, the lit windows opposite), Leah
 *    on the couch in the TV's light from the kitchen end, the glide into her eyes. On its end (or skip) the
 *    phone on the coffee table rings (`ringDelay` s later): Peter, walking home. The ring, the
 *    answer (F / Y), the call clock are DialogueSystem's (dialogue.json `<id>_call`,
 *    `phoneCall.speaker`): the call is on speaker, heard from the phone where it lies
 *    (DialogueSystem.speakerSource = the phone's grille: AudioSystem handsetChain, 3D, a
 *    little room), never through the earpiece filter; his footsteps on the line
 *    (`amb.line.steps`) come out of it under the whole call.
 *  - The routine (routine.ts, objectives `<id>_tea` `<id>_locks` `<id>_pour` `<id>_window`):
 *    the kettle (interactable `<id>_kettle` on mark `apt_kettle`: the switch, the element
 *    ticking, the boil's roar and the thermostat's click at KETTLE_CLICK_AT; steam off the
 *    spout as it comes up; the LED), the three locks (`<id>_lock_*`: the 1.1 hands and
 *    sounds, one round), the tea (`<id>_pour` on mark `apt_mug` once it has boiled: the
 *    pour, the tea's surface in the mug, its steam), the window (trigger box `<id>_window`
 *    in front of it and a look down at the street: the camera's forward within
 *    `windowDot` of the scene's `windowTarget()`; flag `<id>_window_seen`). The call never
 *    waits on these (Phase 8, the owner's playtest: no line of 1.5 / 1.6 carries a `waitFor`;
 *    the chores are hers to do or leave while Peter talks, `callSteps()` names the step each
 *    line moves the routine on to). The window's hint ("Look down at the street.", ui.json hints `night_window`)
 *    re-arms when she has had the window objective `windowHintAfter` s without looking. At the
 *    glass, looking down within `windowLeanDot` of it, she leans in: the view eases to
 *    `windowLeanFov` (player.fovTarget, `windowLeanRate`) and her eye over the radiator toward the
 *    glass by `windowLeanDolly` m (player.leanTarget), and back when she looks away.
 *  - The room's sound: air, the street through the glass, the fridge, the set's hiss and its
 *    murmur, the suit hissing on its charger by the door (scenes.json `sounds`,
 *    DT_SoundEmitters). `bedsTo(k, s)` takes the room's beds down together (1.6's break).
 *
 * Every design number is scenes.json `<id>.tuning` (DT_SceneTuning), read once in load().
 *
 * Unreal: one level (L_Apartment) with a night lighting scenario; BP_AptPhone (TablePhone),
 * BP_AptKettle (the boil timeline, steam Niagara, the LED), the lock actors of 1.1, a window
 * trigger volume with a look-at check (a dot product against the target actor in Tick); the
 * routine (routine.ts) in the level Blueprint; the call is a DT_DialogueSequences row with
 * Speaker set (the dialogue subsystem routes the caller's voice to BP_AptPhone's Audio Component).
 */

/** The TV's night idents (seconds per card): the programme loops all night with the sound down. */
/** The set's night cycle: its cards in order, each held for its scenes.json tuning key (the fallback beside it). */
const NIGHT_CARDS: readonly [TvCard, string, number][] = [['ident', 'tvCardIdent', 7.5], ['unity', 'tvCardUnity', 6.2], ['ident', 'tvCardIdentAgain', 5.4], ['count', 'tvCardCount', 6.8]];

export interface NightTune {
  ringDelay: number;
  ringAgainAfter: number;
  windowDot: number;
  windowHintAfter: number;
  kettleSteamFrom: number;
  stepsVolume: number;
  bedRoom: number;
  steamKettle: number;
  steamMug: number;
  leanFov: number;
  leanDot: number;
  leanRate: number;
  leanDolly: number;
  leanReach: number;
  leanGap: number;
  leanDrop: number;
  seenHold: number;
  stepsWait: number;
  choreIdleWait: number;
  choreNear: number;
  choreNearRate: number;
}

const _v = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _cam = new THREE.Vector3();
const _ray = new THREE.Ray();
const _glass = new THREE.Box3();
/** Slack round the glazing for the window look (m): the frame and the sash bars do not hide the street. */
const GLASS_SLACK = 0.08;
/** The window's hint waits while her look is already this far down (rad, about -20 deg). */
const HINT_PITCH = -0.35;
const NO_STEPS: readonly { line: string; step: NightStep }[] = [];

/** A thumb turn tried: a twist that holds and springs back (a = seconds since the try); as 1.1. */
function twist(a: number): number {
  return a < 0 || a > 0.5 ? 0 : Math.sin((a / 0.5) * Math.PI) * 0.32 * (1 - a);
}

export abstract class NightApartmentScene extends BaseScene {
  /** Assets every night scene uses; a subclass adds its own. */
  static readonly NIGHT_ASSETS = [
    ...ApartmentSet.ASSETS,
    'model.apt.phone', 'model.apt.tea_mug', 'model.arms.leah_home', 'model.leah.home',
    'amb.apt.room', 'amb.apt.city', 'sfx.apt.fridge', 'amb.apt.tv.hum', 'amb.apt.tv.bed', 'amb.apt.suit.standby',
    'sfx.apt.lock.bolt', 'sfx.apt.lock.knob', 'sfx.apt.lock.chain', 'sfx.apt.kettle.on', 'sfx.apt.kettle.boil', 'sfx.apt.tea.pour',
    'sfx.phone.ring', 'sfx.phone.ringback', 'sfx.phone.pickup', 'amb.phone.line', 'amb.line.steps', 'sfx.voice.murmur',
    'sfx.footstep.wood', 'sfx.footstep.concrete', 'sfx.brush.fabric', 'sfx.cine.tone', 'amb.cine.bed',
  ];

  protected set!: ApartmentSet;
  protected phone!: TablePhone;
  protected routine: RoutineState = newRoutine();
  /** Whether the routine ends on the couch (1.5) or the call's end is the scene's (1.6). */
  protected abstract readonly sleeps: boolean;
  protected tune: NightTune = { ringDelay: 2.2, ringAgainAfter: 10, windowDot: 0.965, windowHintAfter: 25, kettleSteamFrom: 6, stepsVolume: 0.32, bedRoom: 0.08, steamKettle: 1, steamMug: 0.45, leanFov: 52, leanDot: 0.93, leanRate: 1.1, leanDolly: 0, leanReach: 0, leanGap: 0.3, leanDrop: 0.25, seenHold: 0, stepsWait: 0.55, choreIdleWait: 10, choreNear: 1.6, choreNearRate: 0 };
  protected t = 0;
  /** The scene's flags and events, named once (`<id>_kettle_on`, `<id>.kettle` ...). */
  protected readonly f: Record<'answered' | 'kettleOn' | 'boiled' | 'poured' | 'locksDone' | 'windowSeen' | 'callOver', string>;
  protected readonly ev: Record<'kettle' | 'pour' | 'lock' | 'answered' | 'missed' | 'callOver' | 'sleep', string>;
  /** His footsteps on the line (through the phone). */
  protected steps: AudioHandle | null = null;
  /** The room's beds with the level each was started at (bedsTo scales them together). */
  protected beds: [AudioHandle, number][] = [];
  protected suitHiss: AudioHandle | null = null;
  /** The fridge's compressor (1.5 cuts it out) and its level. */
  protected fridge: AudioHandle | null = null;
  protected fridgeVol = 0;
  protected readonly kettleAt = new THREE.Vector3();
  protected readonly mugAt = new THREE.Vector3();
  protected readonly windowTarget = new THREE.Vector3();
  private aptBake: AptBake | null = null;
  /** Leah's body for the opening's wide shot (cutscene actor `leah`, at the player; her suit is on its hook). */
  private leahBody!: THREE.Object3D;
  /** The mark her body sits on in the opening (cast `leah.mark`), or null: where the player stands. */
  private leahMark: string | null = null;
  private mug!: THREE.Object3D;
  private tea: THREE.Object3D | null = null;
  private kettleSteam!: SteamPlume;
  private mugSteam!: SteamPlume;
  private kettleLed!: THREE.Mesh;
  private boilT = -1;
  private lockAnim: Record<NightLock, number> = { upper: -1, lower: -1, chain: -1 };
  private cardIdx = 0;
  /** Each night card's hold (s, scenes.json tuning tvCard*). */
  private readonly cardHold = new Float64Array(NIGHT_CARDS.length);
  private cardT = 0;
  private tickerU = 0;
  private stepObjT = 0;
  /** Seconds she has held the street in view through the glass (the look counts at `windowSeenHold`). */
  private lookHeldT = 0;
  private lastStep: NightStep | null = null;
  /**
   * (History: until Phase 8 the call waited on the chores; no line does now, see `callSteps()`.
   * This path stays for a line that data gives a waitFor again.)
   * The call's lines that wait on a chore (waitFor `<id>_kettle_on` / `_locks_done` /
   * `_window_seen`, dialogue.json `<id>_call`), the line before each and the routine step it
   * names. While the call waits on one his walk comes up on the line (never dead air); when the
   * line before it starts, every chore before that step is passed, and if the waiting line starts
   * without its flag (the wait timed out) its own step is passed too (routine.ts passStep), so the
   * objective moves on with the call (FEEL p4r7 #3).
   */
  private waiters: { line: string; before: string; flag: string; step: NightStep }[] = [];
  /** The waiter the call is held on now (its index; -1: none): his walk is up on the line. */
  private waitingOn = -1;
  /**
   * How long she has done nothing toward the chore the call waits on (FEEL p4r9 #5): at
   * `choreIdleWait` s (counted from the line before it) the call moves on without it
   * (DialogueSystem.releaseWait), so an idle player hears no 20 s gaps; the tea and the locks only
   * (the window is the scenes' beat: 1.5's figure, 1.6's short wait in data).
   */
  private readonly idleClock = new ChoreIdleClock();
  /** Where the locks are (the front door's leaf, world): the locks chore's place. */
  private readonly locksAt = new THREE.Vector3();
  /** Chore waits the idle clock let go this visit (smoke). */
  choreReleases = 0;
  /** The sodium pool under the street lamp (scenes.json glow `lamp_pool`): the subclass dims it with the lamp. */
  protected poolMat!: THREE.MeshLambertMaterial;
  protected poolBase = 0;

  constructor(id: string, ctx: GameContext) {
    super(id, ctx);
    this.f = {
      answered: `${id}_answered`, kettleOn: `${id}_kettle_on`, boiled: `${id}_boiled`, poured: `${id}_poured`,
      locksDone: `${id}_locks_done`, windowSeen: `${id}_window_seen`, callOver: `${id}_call_over`,
    };
    this.ev = { kettle: `${id}.kettle`, pour: `${id}.pour`, lock: `${id}.lock`, answered: `${id}.answered`, missed: `${id}.missed`, callOver: `${id}.call_over`, sleep: `${id}.sleep` };
  }

  protected override prelight(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
    return apartmentLight((this.aptBake ??= apartmentBake(this.ctx, 'night')), x, y, z, nx, ny, nz, out);
  }

  /**
   * One of the scene's own glows (scenes.json `glows`, by id) as one additive mesh of its quads (a
   * quad's `c` its brightness through the vertex colour): its own material and geometry, freed with
   * the scene. Load time only.
   */
  protected sceneGlow(id: string): THREE.Mesh {
    const g = glowDef(this.def.glows, id);
    const geos: THREE.BufferGeometry[] = [];
    for (const q of glowQuads(g)) geos.push(glowQuadGeometry(g, q));
    const mat = this.own(glowMaterialFor(g, (t) => this.ctx.assets.getTexture(t)));
    mat.vertexColors = true;
    const geo = geos.length === 1 ? geos[0] : geos.length ? mergeGeometries(geos, false)! : new THREE.BufferGeometry();
    if (geo !== geos[0]) for (const pg of geos) pg.dispose();
    const mesh = new THREE.Mesh(geo, mat);
    this.ownGeometry(mesh, geo);
    mesh.name = `glow:${id}`;
    mesh.renderOrder = 1;
    this.scene.add(mesh);
    return mesh;
  }

  async load(ctx: GameContext): Promise<void> {
    const v = (k: string, fb: number): number => this.tuningValue(k, fb);
    const t = this.tune;
    t.ringDelay = v('ringDelay', t.ringDelay);
    t.ringAgainAfter = v('ringAgainAfter', t.ringAgainAfter);
    t.windowDot = v('windowDot', t.windowDot);
    t.windowHintAfter = v('windowHintAfter', t.windowHintAfter);
    t.kettleSteamFrom = v('kettleSteamFrom', t.kettleSteamFrom);
    t.stepsVolume = v('lineStepsVolume', t.stepsVolume);
    t.bedRoom = v('bedRoom', t.bedRoom);
    t.steamKettle = v('steamKettle', t.steamKettle);
    t.steamMug = v('steamMug', t.steamMug);
    t.leanFov = v('windowLeanFov', t.leanFov);
    t.leanDot = v('windowLeanDot', t.leanDot);
    t.leanRate = v('windowLeanRate', t.leanRate);
    t.leanDolly = v('windowLeanDolly', t.leanDolly);
    t.leanReach = v('windowLeanReach', t.leanReach);
    t.leanGap = v('windowLeanGap', t.leanGap);
    t.leanDrop = v('windowLeanDrop', t.leanDrop);
    t.seenHold = v('windowSeenHold', t.seenHold);
    t.stepsWait = v('lineStepsWaitVolume', t.stepsWait);
    t.choreIdleWait = v('choreIdleWait', t.choreIdleWait);
    t.choreNear = v('choreNear', t.choreNear);
    t.choreNearRate = v('choreNearIdleRate', t.choreNearRate);
    for (let i = 0; i < NIGHT_CARDS.length; i++) this.cardHold[i] = v(NIGHT_CARDS[i][1], NIGHT_CARDS[i][2]);
    this.loadTuning();
    this.set = new ApartmentSet(this, ctx, 'night');
    this.set.build();
    this.buildNightPieces();
    this.buildExtra(ctx);
    this.flushProps();
  }

  /** The subclass's own design numbers (this.tuningValue), read once at load. */
  protected loadTuning(): void {}
  /** The subclass's own pieces (the figure), placed at load. */
  protected buildExtra(_ctx: GameContext): void {}

  /** The phone on the table, the mug by the kettle, the steam, the kettle's LED, the lamp's pool. */
  private buildNightPieces(): void {
    const ph = this.mark('apt_phone');
    this.phone = new TablePhone(this.addModel('model.apt.phone', ph.pos, ph.yaw), (m) => this.own(m));
    this.phone.setCaller(this.ctx.data.dialogue.speakers.peter?.name ?? 'Peter');
    const mg = this.mark('apt_mug');
    this.mug = this.addModel('model.apt.tea_mug', mg.pos, mg.yaw);
    this.tea = this.mug.getObjectByName('emit_tea') ?? null;
    if (this.tea) {
      const m = this.own(createGlowMaterial('#5a3418', 1, false, 'flat'));
      m.blending = THREE.NormalBlending;
      m.transparent = false;
      m.depthWrite = true;
      this.tea.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = m;
      });
      this.tea.visible = false;
    }
    this.mug.updateMatrixWorld(true);
    const sock = this.mug.getObjectByName('SOCKET_Steam');
    this.mugAt.set(mg.pos[0], mg.pos[1] + 0.09, mg.pos[2]);
    if (sock) sock.getWorldPosition(this.mugAt);
    const k = this.mark('apt_kettle');
    this.kettleAt.set(...k.pos);
    // the spout's breath: from the lid's edge, leaning toward the room in the draught off the window
    this.kettleSteam = new SteamPlume(_v.set(k.pos[0] - 0.05, k.pos[1] + 0.1, k.pos[2]), { puffs: 10, life: 2.4, rise: 0.16, size0: 0.025, size1: 0.11, bright: 0.55, lean: [-0.03, -0.01] });
    this.mugSteam = new SteamPlume(this.mugAt, { puffs: 6, life: 2.8, rise: 0.09, size0: 0.015, size1: 0.06, bright: 0.4, lean: [-0.01, -0.005] });
    this.own(this.kettleSteam.material);
    this.own(this.mugSteam.material);
    this.ownGeometry(this.kettleSteam.mesh, this.kettleSteam.mesh.geometry);
    this.ownGeometry(this.mugSteam.mesh, this.mugSteam.mesh.geometry);
    this.scene.add(this.kettleSteam.mesh, this.mugSteam.mesh);
    // the kettle's power LED: a red pip on the base, on while it heats
    const ledMat = this.own(createGlowMaterial('#ff4020', 0.9, false, 'halo'));
    this.kettleLed = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.03), ledMat);
    this.ownGeometry(this.kettleLed, this.kettleLed.geometry);
    const led = this.mark('apt_kettle_led');
    this.kettleLed.position.set(...led.pos);
    this.kettleLed.rotation.y = THREE.MathUtils.degToRad(led.yaw);
    this.kettleLed.visible = false;
    this.scene.add(this.kettleLed);
    // the sodium pool on the far pavement under the lamp (scenes.json glows lamp_pool)
    const pool = this.sceneGlow('lamp_pool');
    this.poolMat = pool.material as THREE.MeshLambertMaterial;
    this.poolBase = this.poolMat.opacity;
    // Leah at home at two in the morning (scenes.json cast `leah`: SK_LeahHome, the jumper her
    // first-person cuffs show; coat, scarf and suit by the door), in the opening's take
    const lc = this.castMember('leah');
    this.leahBody = this.addModel(lc?.model ?? 'model.leah.home', [0, 0, 0], 0, { name: 'leah_body' });
    this.leahMark = lc?.mark ?? null;
    this.leahBody.visible = false;
    this.playIdle(this.leahBody, lc?.takes?.open || undefined);
    // the lamp by the couch on her (scenes.json characterLights, the cast row's `light`): a warm rim
    // the room's four real lights cannot give her
    if (lc?.light) bakeCharacterLight(this.leahBody, this.characterLight(lc.light), (m, g) => this.ownGeometry(m, g), (m) => this.own(m));
    const wt = this.mark('street_look');
    this.windowTarget.set(...wt.pos);
    const lines = this.ctx.data.dialogue.sequences[`${this.id}_call`]?.lines ?? [];
    const stepOf: Record<string, NightStep> = { [this.f.kettleOn]: 'tea', [this.f.locksDone]: 'locks', [this.f.windowSeen]: 'window' };
    this.waiters = [];
    for (let i = 1; i < lines.length; i++) {
      const flag = lines[i].waitFor?.flag;
      if (!flag || !stepOf[flag]) continue;
      this.waiters.push({ line: lines[i].id, before: lines[i - 1].id, flag, step: stepOf[flag] });
    }
  }

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    // black under the opening's card (scenes.json fadeIn 0; the cutscene fades)
    ctx.fade.cut(1);
    ctx.player.pitch = -0.2;
    this.t = 0;
    this.routine = newRoutine();
    this.boilT = -1;
    this.stepObjT = 0;
    this.lookHeldT = 0;
    this.lastStep = null;
    this.cardIdx = this.cardT = 0;
    for (const k of NIGHT_LOCKS) this.lockAnim[k] = -1;
    const s = this.set;
    s.door.rotation.y = s.doorYaw;
    s.thumbUpper.rotation.z = s.thumbLower.rotation.z = 0;
    s.chain.rotation.z = 0;
    // a night: the blanket over the couch's end, the suit back on its charger by the door
    s.blanketLegs.visible = false;
    s.blanketRumpled.visible = true;
    s.suit.visible = true;
    s.setCard('ident');
    if (this.tea) this.tea.visible = false;
    this.kettleSteam.level = this.mugSteam.level = 0;
    this.kettleLed.visible = false;
    this.phone.show('dark');
    this.leahBody.visible = false;
    if (this.leahMark) {
      // on a mark of her own (1.6: on the couch); the cutscene hides her before it hands back her eyes
      const m = this.mark(this.leahMark);
      this.leahBody.position.set(m.pos[0], m.pos[1], m.pos[2]);
      this.leahBody.rotation.set(0, THREE.MathUtils.degToRad(m.yaw), 0);
      ctx.cutscenes.registerActor('leah', this.leahBody);
    } else ctx.cutscenes.registerActor('leah', this.leahBody, { atPlayer: true });
    // the call is heard from where the phone lies
    ctx.dialogue.speakerSource = this.phone.speaker;

    // the room at two in the morning: air, the street three floors down, the fridge, the set's
    // hiss and its programme with the sound almost down, the suit on its charger (scenes.json sounds)
    const audio = ctx.audio;
    audio.setRoomTone(0, 0);
    audio.setRoomTone(1, 3);
    const room = this.loop('amb.apt.room', { volume: this.tune.bedRoom, noCaption: true, fadeIn: 3 }, 0.4);
    const city = this.playSound('city', { noCaption: true, fadeIn: 4 });
    const fridge = this.playSound('fridge', { noCaption: true, offset: Math.random() * 2, fadeIn: 4 });
    const hum = this.playSound('tv_hum', { noCaption: true, fadeIn: 2.5 });
    const tv = this.playSound('tv_bed', { noCaption: true, fadeIn: 3 });
    this.suitHiss = this.playSound('suit', { noCaption: true, fadeIn: 3 });
    this.fridge = fridge;
    this.fridgeVol = this.soundAt('fridge').volume ?? 1;
    this.beds = [
      [room, this.tune.bedRoom], [city, this.soundAt('city').volume ?? 1], [fridge, this.soundAt('fridge').volume ?? 1],
      [hum, this.soundAt('tv_hum').volume ?? 1], [tv, this.soundAt('tv_bed').volume ?? 1], [this.suitHiss, this.soundAt('suit').volume ?? 1],
    ];
    this.steps = null;
    this.waitingOn = -1;
    this.idleClock.reset();
    this.choreReleases = 0;
    this.idleClock.near = this.tune.choreNear;
    this.idleClock.nearRate = this.tune.choreNearRate;
    s.door.getWorldPosition(this.locksAt);

    this.on('custom', ({ event, payload }) => this.onCustom(ctx, event, payload as Record<string, unknown> | undefined));
    this.on('cutscene:end', ({ id }) => {
      if (id === `${this.id}_open`) void this.ring(ctx);
    });
    this.on('dialogue:sequenceEnd', ({ id, completed }) => {
      if (id !== `${this.id}_call` || !this.alive) return;
      this.phone.show(completed ? 'ended' : 'dark');
      this.steps?.stop(0.4);
      this.steps = null;
      if (completed) {
        this.routine.callOver = true;
        this.onCallEnded(ctx);
        this.refreshObjective(ctx);
      }
    });
    this.on('dialogue:line', ({ id }) => {
      // the subclass's beat first (1.6's hush takes the objective down before the routine moves on)
      this.onCallLine(ctx, id);
      this.choreLineWait(ctx, id);
      this.callMovesOn(ctx, id);
    });
    this.enterNight(ctx);
  }

  /**
   * The call holds on a chore (its line's waitFor: the kettle, the locks, the window) until she has
   * done it or the wait times out: meanwhile his steps and his breath come up on the speaker
   * (`lineStepsWaitVolume`), so the line is never dead air. The routine moves on with the call:
   * the chores before the one it waits on are passed as the line before it starts, and a chore
   * whose wait timed out is passed as its line starts (the objective never names a step the call
   * has left behind).
   */
  private choreLineWait(ctx: GameContext, id: string): void {
    const r = this.routine;
    let moved = false;
    for (let i = 0; i < this.waiters.length; i++) {
      const w = this.waiters[i];
      if (id === w.before) {
        passBefore(r, w.step);
        moved = true;
        if (ctx.flags.get(w.flag) !== true) {
          this.waitingOn = i;
          this.idleClock.reset();
          this.steps?.setVolume(this.tune.stepsWait, 2.5);
        }
      } else if (id === w.line) {
        if (ctx.flags.get(w.flag) !== true) passStep(r, w.step);
        moved = true;
        if (this.waitingOn === i) {
          this.waitingOn = -1;
          this.steps?.setVolume(this.tune.stepsVolume, 1.2);
        }
      }
    }
    if (moved && r.answered) this.refreshObjective(ctx);
  }

  /**
   * The call runs on its own (Phase 8, the owner: "is the user supposed to hit e to move the
   * conversation along?": no line of 1.5 / 1.6 waits on a chore any more, so the waiters above are
   * empty unless data gives a line a waitFor again). The routine still moves on with the call: when
   * a line of `callSteps()` starts, every chore before its step is passed, so the objective names
   * what fits the moment (the kettle, then the locks, then the window) and never a chore the talk
   * has left behind. The chores are hers to do or not.
   */
  private callMovesOn(ctx: GameContext, id: string): void {
    const steps = this.callSteps();
    for (let i = 0; i < steps.length; i++) {
      if (steps[i].line !== id) continue;
      passBefore(this.routine, steps[i].step);
      if (this.routine.answered) this.refreshObjective(ctx);
    }
  }

  /** The call's lines at which the routine moves on to a step (callMovesOn); the subclass's table. */
  protected callSteps(): readonly { line: string; step: NightStep }[] {
    return NO_STEPS;
  }

  /** The window's hint is not re-armed (1.6: once the call has broken and she freezes there is nothing to teach). */
  protected windowHintHeld(): boolean {
    return false;
  }

  /** The subclass's entry (after the room is up). */
  protected enterNight(_ctx: GameContext): void {}
  /** A line of the call has started (dialogue:line). */
  protected onCallLine(_ctx: GameContext, _id: string): void {}
  /** The call played through (its last line done). */
  protected onCallEnded(_ctx: GameContext): void {}
  /** A step of the routine was done (after the objective moved on). */
  protected onRoutine(_ctx: GameContext, _what: 'answered' | 'kettle' | 'boiled' | 'pour' | 'locks' | 'window'): void {}

  /** Peter's call: the phone lights up and rings on the table. */
  private async ring(ctx: GameContext): Promise<void> {
    if (!(await this.wait(this.tune.ringDelay))) return;
    this.phone.show('ringing');
    void ctx.dialogue.play(`${this.id}_call`);
  }

  /**
   * His ring ran out unanswered (dialogue.json `ring.maxRings`, FEEL p4r10 #9: it used to ring
   * forever): the phone on the table goes dark (Phone still calls him back: REDIAL), and if she has
   * not, he rings again `ringAgainAfter` s later. Never a dead end.
   */
  private async rangOut(ctx: GameContext): Promise<void> {
    this.phone.show('dark');
    if (!(await this.wait(this.tune.ringAgainAfter))) return;
    if (this.routine.answered || !ctx.dialogue.missed || ctx.dialogue.currentOn('phone') !== `${this.id}_call`) return;
    this.phone.show('ringing');
    void ctx.dialogue.play(`${this.id}_call`);
  }

  private onCustom(ctx: GameContext, event: string, payload: Record<string, unknown> | undefined): void {
    const r = this.routine;
    if (event === this.ev.answered) {
      r.answered = true;
      this.phone.show('call');
      // his footsteps on the line, out of the phone's loudspeaker, under the whole call
      this.steps = this.track(
        ctx.audio.play('amb.line.steps', { loop: true, handset: true, position: this.phone.speaker, refDistance: 1.6, rolloff: 0.55, reverb: 0.2, volume: this.tune.stepsVolume, fadeIn: 1.2, noCaption: true, offset: Math.random() * 5 }),
        0.4,
      );
      this.refreshObjective(ctx);
      this.onRoutine(ctx, 'answered');
    } else if (event === this.ev.missed) {
      void this.rangOut(ctx);
    } else if (event === this.ev.kettle) {
      if (r.kettleOn) return;
      r.kettleOn = true;
      this.boilT = 0;
      this.kettleLed.visible = true;
      // the boil, from the element's first ticks to the click (its caption at the click)
      this.track(ctx.audio.play('sfx.apt.kettle.boil', { position: this.kettleAt, refDistance: 1.1, volume: this.soundAt('kettle').volume ?? 0.5, noCaption: true }), 0.5);
      this.refreshObjective(ctx);
      this.onRoutine(ctx, 'kettle');
    } else if (event === this.ev.pour) {
      if (r.poured) return;
      r.poured = true;
      ctx.audio.play('sfx.apt.tea.pour', { position: this.mugAt, refDistance: 1, volume: this.soundAt('pour').volume ?? 0.6 });
      void this.pour();
    } else if (event === this.ev.lock) {
      const k = payload?.lock as NightLock;
      if (!NIGHT_LOCKS.includes(k)) return;
      this.lockAnim[k] = this.t;
      if (checkLock(r, k)) {
        ctx.flags.set(this.f.locksDone, true);
        this.refreshObjective(ctx);
        this.onRoutine(ctx, 'locks');
      } else if (r.locks && locksDone(r) === false) this.refreshObjective(ctx);
    } else if (event === this.ev.sleep) void this.sleep(ctx);
  }

  /** The tea: the stream fills the mug (its surface shows a beat in), the steam lifts off it. */
  private async pour(): Promise<void> {
    if (!(await this.wait(0.9))) return;
    if (this.tea) this.tea.visible = true;
    this.mugSteam.level = this.tune.steamMug;
    // the kettle breathes once more as it is set down
    this.kettleSteam.level = Math.max(this.kettleSteam.level, 0.5);
    if (!(await this.wait(1.6))) return;
    this.refreshObjective(this.ctx);
    this.onRoutine(this.ctx, 'pour');
  }

  /** 1.5's end: she lies down on the couch; the screen goes to black and the night moves on. */
  private async sleep(ctx: GameContext): Promise<void> {
    if (!(await ctx.fade.to(1, 2.4)) || !this.alive) return;
    this.bedsTo(0, 1.2);
    if (!(await this.wait(1.4))) return;
    this.advance({ fadeOut: 0 });
  }

  /** The objective names the routine's next step (routine.ts); the subclass may override it (1.6's break). */
  protected refreshObjective(ctx: GameContext, quiet = false): void {
    const step = this.objectiveOverride() ?? nextStep(this.routine, this.sleeps);
    this.lastStep = step;
    this.stepObjT = 0;
    const id = step ? `${this.id}_${step}` : null;
    if (id && ctx.objectives.current !== id) ctx.objectives.set(id, { quiet });
    else if (!id && ctx.objectives.current) ctx.objectives.clear();
  }

  /** A step the subclass names instead of the routine's (null: the routine's). */
  protected objectiveOverride(): NightStep | null {
    return null;
  }

  /** Take the room's beds to `k` of their levels over `s` seconds (1: back where they started). */
  protected bedsTo(k: number, s: number): void {
    for (let i = 0; i < this.beds.length; i++) this.beds[i][0].setVolume(this.beds[i][1] * k, s);
  }

  /**
   * Whether she stands in the window bay looking at `target`: inside the bay's box (`<id>_window`, the
   * whole bay from wall to wall of the recess), the view within windowDot of it, and the line from her
   * eye to it passing through the glazing (ApartmentSet.windowGlass, a few cm of slack), so from the
   * side of the bay it counts only where the street can really be seen.
   */
  protected lookingAt(target: THREE.Vector3, dot = this.tune.windowDot): boolean {
    if (!this.ctx.triggers.isInside(`${this.id}_window`)) return false;
    const cam = this.ctx.activeCamera;
    cam.getWorldPosition(_cam);
    cam.getWorldDirection(_fwd);
    _v.copy(target).sub(_cam).normalize();
    if (_fwd.dot(_v) < dot) return false;
    const glass = this.set.windowGlass;
    if (glass.isEmpty()) return true;
    _ray.origin.copy(_cam);
    _ray.direction.copy(_v);
    _glass.copy(glass).expandByScalar(GLASS_SLACK);
    return _ray.intersectsBox(_glass);
  }

  /** Whether the street could be in view at all (her view within ~50 deg of the window): the subclass places things only unseen. */
  protected streetInView(): boolean {
    const cam = this.ctx.activeCamera;
    cam.getWorldPosition(_cam);
    cam.getWorldDirection(_fwd);
    _v.copy(this.windowTarget).sub(_cam).normalize();
    return _fwd.dot(_v) > 0.6;
  }

  /**
   * Whether she stands in the window bay aiming out at `target`: inside the bay's box, her view within
   * `dot` of it. No line-of-sight test: from the back of the bay the sill hides the road, and this is
   * what starts the lean that brings her eye over it.
   */
  protected aimingOut(target: THREE.Vector3, dot: number): boolean {
    if (!this.ctx.triggers.isInside(`${this.id}_window`)) return false;
    const cam = this.ctx.activeCamera;
    cam.getWorldPosition(_cam);
    cam.getWorldDirection(_fwd);
    _v.copy(target).sub(_cam).normalize();
    return _fwd.dot(_v) >= dot;
  }

  /**
   * How far her eye leans along her heading (m): to `windowLeanGap` short of the pane's room face
   * (the window is in the set's north wall, -z), never less than `windowLeanDolly`, never more than
   * `windowLeanReach`. Measured from her body (the un-leaned eye), so it settles instead of chasing itself.
   */
  private leanReach(ctx: GameContext): number {
    const glass = this.set.windowGlass;
    const min = this.tune.leanDolly;
    const max = Math.max(min, this.tune.leanReach);
    if (glass.isEmpty() || max <= 0) return min;
    const cz = Math.cos(ctx.player.yaw);
    if (cz < 0.2) return min;
    const along = (ctx.player.position.z - glass.max.z) / cz;
    return THREE.MathUtils.clamp(along - this.tune.leanGap, min, max);
  }

  /** The window's look counts (the subclass may require more, e.g. the figure out). */
  protected windowCounts(): boolean {
    return true;
  }

  update(dt: number, ctx: GameContext): void {
    this.t += dt;
    const t = this.t;
    const s = this.set;
    const calm = !!ctx.settings.get('reduceFlashing');
    s.updateDust(t);
    // ---- the set: the night idents, its cold light breathing with the picture
    this.cardT += dt;
    if (this.cardT >= this.cardHold[this.cardIdx]) {
      this.cardT = 0;
      this.cardIdx = (this.cardIdx + 1) % NIGHT_CARDS.length;
      s.setCard(NIGHT_CARDS[this.cardIdx][0]);
    }
    this.tickerU = (this.tickerU + dt * 0.03) % 1;
    s.tickerTex.offset.x = this.tickerU;
    // x the static master: a scare's static cut-out (1.6's line drop) kills the set's picture and its light with it
    const flick = (0.92 + 0.05 * Math.sin(t * 11.3) + 0.03 * Math.sin(t * 29.1) + (this.cardT < 0.1 && !calm ? -0.2 : 0)) * staticMasterLevel();
    s.tvLight.intensity = s.tvBase * flick;
    s.tvMat.emissiveIntensity = 0.9 * flick;
    s.tvGlow.opacity = s.tvGlowBase * flick;

    // ---- the phone, the kettle, the tea
    this.phone.update(dt, calm);
    if (this.boilT >= 0) {
      const was = this.boilT;
      this.boilT += dt;
      const b = this.boilT;
      if (!this.routine.boiled) {
        const k = THREE.MathUtils.clamp((b - this.tune.kettleSteamFrom) / (KETTLE_CLICK_AT - this.tune.kettleSteamFrom), 0, 1);
        this.kettleSteam.level = k * k * this.tune.steamKettle;
      }
      if (was < KETTLE_CLICK_AT && b >= KETTLE_CLICK_AT) {
        // the thermostat clicks: the LED goes out, the boil dies away
        this.routine.boiled = true;
        this.kettleLed.visible = false;
        ctx.flags.set(this.f.boiled, true);
        ctx.audio.caption('sfx.apt.kettle.boil');
        this.refreshObjective(ctx);
        this.onRoutine(ctx, 'boiled');
      }
      if (this.routine.boiled) this.kettleSteam.level = Math.max(0, this.kettleSteam.level - dt * 0.09);
    }
    this.kettleSteam.update(dt);
    this.mugSteam.update(dt);

    // ---- the locks: a twist that holds, the leaf's rattle, the chain jingling (as 1.1)
    const lu = this.lockAnim.upper >= 0 ? t - this.lockAnim.upper : -1;
    const ll = this.lockAnim.lower >= 0 ? t - this.lockAnim.lower : -1;
    const lc = this.lockAnim.chain >= 0 ? t - this.lockAnim.chain : -1;
    s.thumbUpper.rotation.z = twist(lu);
    s.thumbLower.rotation.z = twist(ll) * 0.5;
    let doorY = s.doorYaw;
    if (ll >= 0 && ll < 0.45) doorY -= Math.abs(Math.sin(ll * 70)) * 0.006 * (1 - ll / 0.45);
    s.door.rotation.y = doorY;
    s.chain.rotation.z = lc >= 0 && lc < 1.2 ? Math.sin(lc * 19) * 0.12 * Math.exp(-lc * 3.2) : 0;

    // ---- the window: standing at it, looking down at the street
    const r = this.routine;
    // in the bay, looking out and down toward the street: she leans in (a slow lens push) and her
    // eye goes over the radiator to `windowLeanGap` short of the pane (at least windowLeanDolly, at
    // most windowLeanReach), so from anywhere in the bay the road under the window comes into view
    // past the sill (FEEL p4r4 #1: from the back of the box the sill hid it and the look never counted)
    const lean = !ctx.cutscenes.isPlaying && this.aimingOut(this.windowTarget, this.tune.leanDot);
    ctx.player.fovTarget = lean ? this.tune.leanFov : null;
    ctx.player.fovRate = this.tune.leanRate;
    ctx.player.leanTarget = lean ? this.leanReach(ctx) : null;
    ctx.player.leanRate = this.tune.leanRate;
    ctx.player.leanDrop = this.tune.leanDrop;
    // seen: the street (what is out there) held in view through the glass for `windowSeenHold` s
    if (r.answered && !r.windowSeen && this.windowCounts() && !ctx.cutscenes.isPlaying && this.lookingAt(this.windowTarget)) {
      this.lookHeldT += dt;
      if (this.lookHeldT >= this.tune.seenHold) {
        r.windowSeen = true;
        ctx.flags.set(this.f.windowSeen, true);
        this.refreshObjective(ctx);
        this.onRoutine(ctx, 'window');
      }
    }
    // stuck on the window: the hint again (never while she is already looking down: FEEL p4r4 #1)
    if (this.lastStep === 'window' && !r.windowSeen && !this.windowHintHeld()) {
      if (ctx.player.pitch > HINT_PITCH && !lean) this.stepObjT += dt;
      if (this.stepObjT >= this.tune.windowHintAfter) {
        this.stepObjT = 0;
        ctx.hud.hint('night_window', { again: true });
      }
    }
    this.choreIdle(dt, ctx);
    this.updateNight(dt, ctx);
  }

  /**
   * The call waiting on the tea or the locks while she does nothing toward them: after
   * `choreIdleWait` s of that it moves on (the chore is passed as its line starts: choreLineWait),
   * never naming it again. Per frame, allocation-free.
   */
  private choreIdle(dt: number, ctx: GameContext): void {
    if (this.waitingOn < 0 || ctx.state !== 'playing') return;
    const w = this.waiters[this.waitingOn];
    if (w.step !== 'tea' && w.step !== 'locks') return;
    const at = w.step === 'tea' ? this.kettleAt : this.locksAt;
    const p = ctx.player.position;
    const idle = this.idleClock.update(dt, Math.hypot(at.x - p.x, at.z - p.z));
    if (idle >= this.tune.choreIdleWait && ctx.dialogue.waitingOn('phone') === w.line && ctx.dialogue.releaseWait('phone')) this.choreReleases++;
  }

  /** The subclass's per-frame work (no allocations). */
  protected updateNight(_dt: number, _ctx: GameContext): void {}

  /** Held props the arms may grab: none (the locks are touched, not carried). */
  heldProps(): readonly THREE.Object3D[] {
    return [];
  }

  exit(ctx: GameContext): void {
    this.beds = [];
    this.steps = null;
    this.suitHiss = null;
    this.fridge = null;
    ctx.dialogue.speakerSource = null;
  }

  dispose(): void {
    super.dispose();
    this.phone?.dispose();
    this.set?.dispose();
  }
}

