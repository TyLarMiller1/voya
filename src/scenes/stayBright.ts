import * as THREE from 'three';
import { BaseScene } from '../core/BaseScene';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import { ApartmentSet, aptAnchor, apartmentBake, apartmentLight, type AptBake, type TvCard } from '../sets/apartment';

/**
 * 1.1 "Stay Bright": Leah wakes on the couch to the Halcyon morning broadcast, takes her
 * suit off its charger, checks the three locks and checks them again, and leaves for work.
 *
 * Flow (content in data: scenes.json `1_1`, dialogue `1_1_broadcast` / `1_1_muted`,
 * cutscenes `1_1_wake` / `1_1_photo` / `1_1_leave`, objectives `1_1_*`):
 *  - enter() cuts to black; the `1_1_wake` timer plays the wake-up (eyes opening on the
 *    couch, the blanket thrown off, sitting up, the glide into her eyes standing). The timer is
 *    "after": 0, so it fires on the scene's first update, before the interaction system runs:
 *    no prompt ("Try the power") is ever up before she has control.
 *  - The broadcast starts under it (`1_1_broadcast`); the CRT cycles its cards in step
 *    (ident, the count, the anchor, Unity Night). The room comes up out of sleep: the beds
 *    fade in from silence and the anchor's voice rises from far off (the voice bus eased up,
 *    WAKE_VOICE), so the scene never jumps out of P.2's quiet title card. Leah's "No more
 *    fear. Sure." dips the picture: she rubs her eyes.
 *    The anchor is a voice in the room, not beside her: broadcast lines play through the
 *    set's speaker at the screen (DialogueSystem.broadcastSource, AudioSystem tvChain),
 *    5-6 LU under the dialogue anchor.
 *  - Control comes back on the wake's glide, with the broadcast still running in the room.
 *    The first objective ("Take your suit", and its chime) waits for the broadcast to end, after
 *    Leah's "No more fear. Sure." (it used to land on the glide, under the anchor's
 *    line that sets up the world), unless she reaches for the routine first (the suit, a lock):
 *    then it comes with her hand.
 *    The broadcast is not a progression sequence, so no prompt waits for it
 *    (a held prompt refused the suit for ~8 s); the photo, the one interactable that would
 *    cut it (its cutscene stops the main channel), waits for its end. When the broadcast
 *    ends the programme starts round again: the picture jolts (a tear, the set's light
 *    spikes), its drone comes up ("[The TV drones on]" a little later).
 *  - Objectives are the morning's real goals only (the TV used to be an objective
 *    that broke into the lock routine the moment the broadcast ended, then came back prefixed
 *    "It won't go off. ..." on every step: six changes in ~40 s): the suit, the locks, the
 *    second check, the door. The TV is a diegetic beat: its prompt, its OSD and its captions.
 *  - The floorboards creak where they always have (scenes.json `1_1_creak_*`): the sound on
 *    every crossing (at most every 7-12 s), the caption once per `cooldown` (subtitles.json)
 *    and never inside a cutscene (the leave cutscene's step is `sfx.apt.floor.creak.step`,
 *    uncaptioned: the cut carries it).
 *  - The TV cannot be turned off (`1_1.tv`, prompt "Try the power", from the moment she is up):
 *    the switch clicks ("[Click. POWER LOCKED]", scenes.json sound `tv_power`) and a big opaque
 *    OSD band fills the bottom of the picture (a padlock and POWER LOCKED, legible at 320x240
 *    from the prompt). While the broadcast runs that is all (the set used to
 *    give no answer at all for its 16.5 s): the band holds LOCKED_OSD_SECONDS over the anchor,
 *    who talks on. After the broadcast the press goes on to MUTE (the struck speaker band, "[MUTE.
 *    The TV falls silent]") for MUTE_SECONDS.
 *    The first time the whole room drops out with it (every bed and the engine's room tone,
 *    ROOM_DROP), and in that silence the muted set says "Good morning, Leah." over the
 *    anchor's card, with a tear in the picture: a quiet scare, not a jump scare. The room
 *    creeps back after the line (ROOM_BACK). A player who never tries the set meets it at
 *    the door: once the suit is taken and the locks are done, standing in `1_1_door_near`
 *    (scenes.json), the set mutes itself behind her and speaks; the door's prompt waits
 *    for it (flag `1_1_tv_spoke`), so nobody leaves without hearing it. The objective does
 *    not change for it: the silence and the line say it.
 *  - Suit (`1_1_suit`): the interactable sets `1_1_suit_taken` / `suit_on`; the suit
 *    leaves the hook. Locks (`1_1.lock`): each of the three is tried (a twist that holds,
 *    a rattle, the chain jingling); a round is all three and sets `1_1_locks_once`, which
 *    swaps the three for one `1_1_recheck` over all of them ("Check them again", from the lock nearest her look): one press runs
 *    her hands over all three in quick clipped takes under one caption (recheck()),
 *    then `1_1_locks_done`. The objective always names what is left.
 *  - The door (`1_1.leave`, needs both): `1_1_leave` plays (unlocking, her fingers on the
 *    photo frame, the door opening into black), then the next scene in order.
 *
 * Unreal: Level Sequences for the three cutscenes; BP_AptTV (card cycle on the dialogue
 * line events, mute, the scare); the lock rounds and the objective choice in the level
 * Blueprint (flags as GameplayTags).
 */

/*
 * Design numbers: scenes.json 1_1 `tuning` (DT_SceneTuning, units and notes there); the values
 * here are the fallbacks. StayBright.load() reads each one once (applyTuning); per-frame code
 * reads the module bindings. The wake's voice curve and the card cycle stay in code (they are
 * the broadcast's edit, not gameplay).
 */
let MUTE_SECONDS = 5;
/** The first mute runs longer: the room has to come back before the set does. */
let SCARE_MUTE_SECONDS = 7;
/** When the OSD turns from POWER LOCKED to MUTE and the sound cuts. */
let MUTE_AT = 1.1;
/** A press during the broadcast: POWER LOCKED holds this long over the picture, then goes (s). */
let LOCKED_OSD_SECONDS = 1.8;
/**
 * The locks' second round (six identical presses read as busywork): one press on any
 * lock and her hands run over all three on their own, top down from the one she touched, each a
 * quicker take (A_LeahArms_* started RECHECK_FROM s in), RECHECK_STEP s apart, softer and a
 * little higher (RECHECK_VOL, RECHECK_RATE) than the first round's deliberate tries, under one
 * caption ("[Bolt, lock, chain: clunk, rattle, rattle]", sfx.apt.locks.recheck). Her compulsion, not
 * the player's chore. RECHECK_SETTLE: the beat after the last touch before the objective moves.
 */
let RECHECK_FROM = 0.3;
let RECHECK_STEP = 0.72;
let RECHECK_VOL = 0.55;
let RECHECK_RATE = 1.12;
let RECHECK_SETTLE = 0.9;
/** The floorboards' creak (linear volume) and the shortest gap between two (s, plus up to CREAK_SPREAD). */
let CREAK_VOL = 0.32;
let CREAK_GAP = 7;
let CREAK_SPREAD = 5;
/**
 * The beat of pure silence between the cut's caption ("[The TV falls silent]", subtitles.json
 * `sfx.apt.tv.blip`) going down and the dead set speaking: the scare's line lands only after
 * the caption has gone (scareAt = MUTE_AT + the caption's seconds + this), so the two never
 * share the screen and the silence is read before it is broken.
 */
let SCARE_GAP = 0.7;
/** The room dropping out (s): fast, but a fade, never a click. */
let ROOM_DROP = 0.18;
/** The room creeping back after the line (s), and the beat of silence before it starts. */
let ROOM_BACK = 2.4;
let ROOM_BACK_AFTER = 0.7;
/** The front door's swing in the leave cutscene (s; the fade takes it before it ends). */
let DOOR_SWING = 2.2;
/** The set mutes itself this long after the last lock if she is already at the door. */
let DOOR_BEAT = 1.4;
/**
 * The wake: the anchor's voice comes up out of sleep over the first six seconds of the
 * broadcast: the voice bus at WAKE_VOICE_FROM at its first word, then linear legs of
 * [level, seconds] (roughly even steps in dB), so the scene never lands with a jolt out of
 * P.2's quiet title card (measured: M -37 at the first word, the anchor's -13 reached ~6 s in).
 */
let WAKE_VOICE_FROM = 0.06;
const WAKE_VOICE: readonly (readonly [number, number])[] = [[0.18, 2.0], [0.5, 2.0], [1, 2.2]];
/** The room's own tone while the set speaks into the silence: a breath of air, not dead digital zero. */
let ROOM_FLOOR = 0.15;
/**
 * The room's beds (linear gains), levelled to the room-bed row (S -29..-33 LUFS at the
 * output, the TV's drone on): air, the street through the glass, the fridge (its compressor
 * carries low-mids a laptop speaker keeps), the set's own hiss under the broadcast, the
 * programme's drone once the broadcast has ended.
 */
const BED = { room: 0.1 };
/** Broadcast card cycle while the anchor speaks (seconds per card). */
const CARD_CYCLE: readonly [TvCard, number][] = [['ident', 3.2], ['count', 4.4], ['anchor', 3.6], ['unity', 4.2], ['anchor', 3.4]];
const LOCKS = ['upper', 'lower', 'chain'] as const;
type Lock = (typeof LOCKS)[number];
/**
 * Round two's order: the lock she touched, then the chain between the two turn locks where it
 * can be (so the same take rarely plays twice running), then the last.
 */
function recheckOrder(first: Lock, out: Lock[]): Lock[] {
  out.length = 0;
  out.push(first);
  if (first !== 'chain') out.push('chain', first === 'upper' ? 'lower' : 'upper');
  else out.push('upper', 'lower');
  return out;
}
const _order: Lock[] = [];
/** Each lock's first-round interactable (scenes.json 1_1: its pos is where the hand goes), its take and its sound. */
const LOCK_USE: Record<Lock, { id: string; take: string; sound: string }> = {
  upper: { id: '1_1_lock_upper', take: 'A_LeahArms_TurnLock', sound: 'sfx.apt.lock.bolt' },
  lower: { id: '1_1_lock_lower', take: 'A_LeahArms_TurnLock', sound: 'sfx.apt.lock.knob' },
  chain: { id: '1_1_chain', take: 'A_LeahArms_PullChain', sound: 'sfx.apt.lock.chain' },
};

const _v = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _to = new THREE.Vector3();
/**
 * "Good morning, Leah." is a quiet scare: it unsettles through the processing (the muted
 * set's voice comes through the phone-band filter at the broadcast's level, dialogue.json
 * `phone`) and a slow tear in the picture, never a loud hit. TEAR is the tear's peak, TEAR_DECAY
 * its fall per second, TEAR_STATIC the screen static at the peak (halved with reduce flashing).
 */
let TEAR = 0.55;
let TEAR_DECAY = 1.2;
let TEAR_STATIC = 0.22;
/**
 * The picture changes for the line (ART r10 #5): the set cuts to a held close-up of the anchor,
 * squared to the lens (the anchor card cropped round the face: STARE_CROP of the card, centred on
 * STARE_AT, atlas pixels of T_HalcyonBroadcast_D), the ticker frozen, and the frame drops into
 * place with a vertical-hold roll over STARE_ROLL s (no roll with REDUCE FLASHING). Back to the
 * card loop when the line ends. Rendering constants (where the face is in the art).
 * Unreal: MI_TVBroadcast's card UV scale/offset and a vertical-hold scalar on a Sequencer track.
 */
const STARE_CROP = 0.32;
const STARE_AT: readonly [number, number] = [192, 134];
const STARE_ROLL = 0.45;

/** Read scenes.json 1_1 `tuning` into the module's design numbers (once, at load). */
function applyTuning(v: (key: string, fallback: number) => number): void {
  MUTE_SECONDS = v('muteSeconds', MUTE_SECONDS);
  SCARE_MUTE_SECONDS = v('scareMuteSeconds', SCARE_MUTE_SECONDS);
  MUTE_AT = v('muteAt', MUTE_AT);
  LOCKED_OSD_SECONDS = v('lockedOsdSeconds', LOCKED_OSD_SECONDS);
  SCARE_GAP = v('scareGap', SCARE_GAP);
  ROOM_DROP = v('roomDrop', ROOM_DROP);
  ROOM_BACK = v('roomBack', ROOM_BACK);
  ROOM_BACK_AFTER = v('roomBackAfter', ROOM_BACK_AFTER);
  DOOR_SWING = v('doorSwing', DOOR_SWING);
  DOOR_BEAT = v('doorBeat', DOOR_BEAT);
  WAKE_VOICE_FROM = v('wakeVoiceFrom', WAKE_VOICE_FROM);
  ROOM_FLOOR = v('roomFloor', ROOM_FLOOR);
  BED.room = v('bedRoom', BED.room);
  TEAR = v('tear', TEAR);
  TEAR_DECAY = v('tearDecay', TEAR_DECAY);
  TEAR_STATIC = v('tearStatic', TEAR_STATIC);
  RECHECK_FROM = v('recheckFrom', RECHECK_FROM);
  RECHECK_STEP = v('recheckStep', RECHECK_STEP);
  RECHECK_VOL = v('recheckVolume', RECHECK_VOL);
  RECHECK_RATE = v('recheckRate', RECHECK_RATE);
  RECHECK_SETTLE = v('recheckSettle', RECHECK_SETTLE);
  CREAK_VOL = v('creakVolume', CREAK_VOL);
  CREAK_GAP = v('creakGap', CREAK_GAP);
  CREAK_SPREAD = v('creakSpread', CREAK_SPREAD);
}

/** A thumb turn tried: a twist that holds and springs back (a = seconds since the try). */
function twist(a: number): number {
  return a < 0 || a > 0.5 ? 0 : Math.sin((a / 0.5) * Math.PI) * 0.32 * (1 - a);
}

export default class StayBright extends BaseScene {
  readonly assets = [
    ...ApartmentSet.ASSETS,
    'amb.apt.room', 'amb.apt.city', 'sfx.apt.fridge', 'amb.apt.tv.bed', 'sfx.apt.floor.creak', 'sfx.apt.floor.creak.step', 'sfx.apt.lock.bolt', 'sfx.apt.lock.knob',
    'sfx.apt.lock.chain', 'sfx.apt.lock.unlock', 'sfx.apt.door.open', 'sfx.apt.suit.take', 'sfx.apt.tv.blip', 'sfx.apt.tv.power', 'sfx.apt.locks.recheck', 'sfx.apt.photo.touch',
    'sfx.brush.fabric', 'sfx.voice.murmur', 'sfx.footstep.wood', 'sfx.footstep.concrete', 'amb.apt.tv.hum',
    'model.arms.leah',
  ];

  private set!: ApartmentSet;
  /** The screen, where the broadcast's voice comes from (DialogueSystem.broadcastSource). */
  private readonly tvAt = new THREE.Vector3();
  private t = 0;
  private tvBed: AudioHandle | null = null;
  /** The beds the first mute takes away, with the level each returns to. */
  private beds: [AudioHandle, number][] = [];
  private roomBackT = -1;
  /** True from the first mute's cut until the room starts back (read by the smoke test). */
  roomDown = false;
  // the picture
  private cardIdx = 0;
  private cardT = 0;
  private cardOverride: TvCard | null = null;
  private broadcasting = false;
  private tear = 0;
  private tickerU = 0;
  /** Seconds into the line's held close-up (< 0: the card loop). */
  private stareT = -1;
  // the TV mute
  private muteT = -1;
  private muteLen = MUTE_SECONDS;
  /** When, into the first mute, the dead set speaks (after the cut's caption and SCARE_GAP). */
  private scareAt = MUTE_AT + 1.4 + SCARE_GAP;
  private scared = false;
  /** Seconds she has stood at the door with everything done and the set still unheard. */
  private doorT = 0;
  /** The tear holds while the set speaks, then fades. */
  private scareHeld = false;
  /** Round two is running (one press re-checks all three: recheck()). */
  private rechecking = false;
  /** A press during the broadcast: POWER LOCKED on the picture, seconds left (-1 = none). */
  private lockedT = -1;
  /** The TV drone's level (scenes.json sounds.tv_bed volume). */
  private tvBedVol = 0;
  // locks: tries this round, rounds done, per-lock animation clocks
  private tried = new Set<Lock>();
  private rounds = 0;
  private lockAnim: Record<Lock, number> = { upper: -1, lower: -1, chain: -1 };
  private unlocked: Record<Lock, number> = { upper: -1, lower: -1, chain: -1 };
  private doorOpenT = -1;
  private photoTilt = 0.07;
  private photoStraightT = -1;
  private creakNext = 0;
  private captionsDue: [number, string][] = [];
  /** Takes down the ambience caption on screen (the room dropping out takes its words with it). */
  private dropCaption: (() => void) | null = null;

  /** The apartment's morning light (sets.json apartment `bakeModel.morning` and `bake.morning`). */
  private aptBake: AptBake | null = null;

  constructor(ctx: GameContext) {
    super('1_1', ctx);
  }

  protected override prelight(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
    return apartmentLight((this.aptBake ??= apartmentBake(this.ctx, 'morning')), x, y, z, nx, ny, nz, out);
  }

  async load(ctx: GameContext): Promise<void> {
    applyTuning((k, f) => this.tuningValue(k, f));
    this.set = new ApartmentSet(this, ctx, 'morning');
    this.set.build();
    this.flushProps();
  }

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    // black until the wake-up opens her eyes (scenes.json fadeIn 0; the cutscene fades)
    ctx.fade.cut(1);
    // standing up from the couch, eyes still on the set and the table under it (not the bare
    // wall above it): the wake-up's glide lands here
    ctx.player.pitch = -0.5;
    const s = this.set;
    this.t = 0;
    this.cardIdx = this.cardT = 0;
    this.cardOverride = null;
    this.broadcasting = false;
    this.muteT = -1;
    // the set is never mute on entry: a flag restored from a save taken mid-mute would hide the
    // photo (scenes.json 1_1_photo waits out the mute, so its cutscene can't cut "Good morning, Leah")
    ctx.flags.set('1_1_tv_muted', false);
    this.muteLen = MUTE_SECONDS;
    this.scareAt = MUTE_AT + (ctx.data.subtitles.captions['sfx.apt.tv.blip']?.seconds ?? 2) + SCARE_GAP;
    this.roomBackT = -1;
    this.roomDown = false;
    this.doorT = 0;
    this.scared = !!ctx.flags.get('1_1_tv_spoke');
    this.scareHeld = false;
    this.stareT = -1;
    this.rechecking = false;
    this.lockedT = -1;
    ctx.flags.set('1_1_tv_osd', false);
    this.tried.clear();
    this.rounds = 0;
    for (const k of LOCKS) this.lockAnim[k] = this.unlocked[k] = -1;
    this.doorOpenT = -1;
    this.photoTilt = 0.07;
    this.photoStraightT = -1;
    this.creakNext = 0;
    s.setCard('ident');
    s.door.rotation.y = s.doorYaw;
    s.thumbUpper.rotation.z = s.thumbLower.rotation.z = 0;
    s.chain.rotation.z = 0;
    s.photo.rotation.z = this.photoTilt;
    s.blanketLegs.visible = true;
    s.blanketRumpled.visible = false;
    s.suit.visible = !ctx.flags.get('1_1_suit_taken');
    // a restore past the locks keeps them done
    if (ctx.flags.get('1_1_locks_done')) this.rounds = 2;
    else if (ctx.flags.get('1_1_locks_once')) this.rounds = 1;

    // the room's sound: air, the street through the glass, the fridge, the set's hiss; all of
    // it rises out of silence with her eyes (the wake), and the anchor's voice comes up from far off
    const audio = ctx.audio;
    audio.setRoomTone(0, 0);
    audio.setRoomTone(1, 3.5);
    audio.fadeBus('voice', WAKE_VOICE_FROM, 0);
    // (the beds stop as the scene exits: BaseScene.loop / playSound; the positioned ones, their
    // levels and places, are scenes.json 1_1 `sounds`: the street through the glass, the fridge,
    // the set's hiss; DT_SoundEmitters)
    const room = this.loop('amb.apt.room', { volume: BED.room, noCaption: true, fadeIn: 3.5 }, 0.4);
    const city = this.playSound('city', { noCaption: true, fadeIn: 5 });
    const fridge = this.playSound('fridge', { noCaption: true, offset: Math.random() * 2, fadeIn: 4 });
    const hum = this.playSound('tv_hum', { noCaption: true, fadeIn: 2.5 });
    this.beds = [[room, BED.room], [city, this.soundAt('city').volume ?? 1], [fridge, this.soundAt('fridge').volume ?? 1], [hum, this.soundAt('tv_hum').volume ?? 1]];
    this.tvBed = null;
    this.tvBedVol = this.soundAt('tv_bed').volume ?? 1;
    // the anchor speaks from the set (broadcast lines: the TV's speaker, at the screen)
    ctx.dialogue.broadcastSource = this.tvAt.set(...aptAnchor(this, 'tvScreen').pos);
    // ambience captions once she is up, one at a time
    this.captionsDue = [[13.5, 'amb.apt.city'], [24, 'sfx.apt.fridge']];

    this.on('custom', ({ event, payload }) => this.onCustom(ctx, event, payload as Record<string, unknown> | undefined));
    this.on('dialogue:line', ({ id }) => {
      if (id === '1_1_010_halcyon') {
        this.broadcasting = true;
        void this.wakeVoice(ctx);
      } else if (id === '1_1_020_leah') this.rubEyes(ctx);
    });
    this.on('dialogue:sequenceEnd', ({ id }) => {
      if (id !== '1_1_broadcast' || !this.alive) return;
      this.broadcasting = false;
      ctx.flags.set('1_1_broadcast_over', true);
      // the morning's first goal, once the anchor and Leah's answer have had the room
      this.refreshObjective(ctx);
      // whatever cut the wake short, the voice is all the way up now
      ctx.audio.fadeBus('voice', 1, 0.3);
      // the programme goes round again, under everything: the picture jolts, its drone comes up
      // (silent if the set has just muted itself over the end of the broadcast)
      const muted = this.muteT >= 0;
      this.tvBed = this.playSound('tv_bed', { volume: muted ? 0 : this.tvBedVol, noCaption: true, fadeIn: 2.5 });
      this.beds.push([this.tvBed, this.tvBedVol]);
      if (!muted) {
        this.tear = Math.max(this.tear, 0.3);
        this.captionsDue.push([this.t + 9, 'amb.apt.tv.bed']);
      }
    });
    // a skipped wake-up ends with the blanket off too
    this.on('cutscene:end', ({ id }) => {
      if (id === '1_1_wake') this.blanketOff();
    });
  }

  private onCustom(ctx: GameContext, event: string, payload: Record<string, unknown> | undefined): void {
    switch (event) {
      case '1_1.blanket_off':
        this.blanketOff();
        break;
      case '1_1.tv':
        // until the broadcast is over the set only answers POWER LOCKED (the anchor talks on); after it, MUTE
        if (!ctx.flags.get('1_1_broadcast_over')) this.powerLocked(ctx);
        else this.mute(ctx);
        break;
      case '1_1.suit':
        // her hands lift it off the hook (ViewArms A_LeahArms_TakeSuit, scenes.json "arms"); without them it just goes
        if (ctx.player.arms.playing === 'A_LeahArms_TakeSuit') ctx.player.arms.holdOnGrab(this.set.suit, 'SOCKET_Suit', 'hide');
        else this.set.suit.visible = false;
        this.refreshObjective(ctx);
        break;
      case '1_1.lock':
        this.tryLock(ctx, payload?.lock as Lock);
        break;
      case '1_1.recheck':
        // one target over all three (scenes.json 1_1_recheck, FEEL r10 #4: three 5 cm targets made
        // the prompt jitter): the run starts from the lock nearest her look
        void this.recheck(ctx, (payload?.lock as Lock | undefined) ?? this.lockInView(ctx));
        break;
      case '1_1.creak':
        if (this.t >= this.creakNext && Array.isArray(payload?.pos)) {
          this.creakNext = this.t + CREAK_GAP + Math.random() * CREAK_SPREAD;
          const p = payload.pos as number[];
          // the sound every time; its caption at most once per `cooldown` (subtitles.json)
          // and never while a cutscene holds the camera
          ctx.audio.play('sfx.apt.floor.creak', { volume: CREAK_VOL, position: _v.set(p[0], p[1], p[2]), rate: 0.9 + Math.random() * 0.2, refDistance: 1.2, noCaption: ctx.cutscenes.isPlaying });
        }
        break;
      case '1_1.leave':
        void this.leave(ctx);
        break;
      case '1_1.unlock': {
        const k = payload?.lock as Lock;
        if (k in this.unlocked) this.unlocked[k] = this.t;
        break;
      }
      case '1_1.touch_photo':
        this.photoStraightT = this.t;
        break;
      case '1_1.door_open':
        this.doorOpenT = this.t;
        break;
    }
  }

  private blanketOff(): void {
    this.set.blanketLegs.visible = false;
    this.set.blanketRumpled.visible = true;
  }

  /** The anchor's voice rising out of sleep (WAKE_VOICE); game time, dropped if the scene exits. */
  private async wakeVoice(ctx: GameContext): Promise<void> {
    for (const [level, secs] of WAKE_VOICE) {
      if (!this.broadcasting) return; // the broadcast was cut short: sequenceEnd brought the voice up
      ctx.audio.fadeBus('voice', level, secs);
      if (!(await this.wait(secs))) return;
    }
  }

  /** "No more fear. Sure.": a dip of the picture while she rubs her eyes. */
  private async rubEyes(ctx: GameContext): Promise<void> {
    if (ctx.cutscenes.isPlaying) return;
    if (!(await ctx.fade.to(0.42, 0.35)) || !this.alive) return;
    if (!(await this.wait(0.25))) return;
    await ctx.fade.to(0, 0.7);
  }

  /**
   * A press while the morning broadcast runs: the switch clicks, POWER LOCKED holds over the
   * picture for LOCKED_OSD_SECONDS, and the anchor talks on (the broadcast is not to be missed).
   * The prompt is held meanwhile (flag `1_1_tv_osd`).
   */
  private powerLocked(ctx: GameContext): void {
    if (this.lockedT >= 0 || this.muteT >= 0) return;
    this.lockedT = LOCKED_OSD_SECONDS;
    ctx.flags.set('1_1_tv_osd', true);
    this.set.osdPower.visible = true;
    this.tear = Math.max(this.tear, 0.12);
    this.playSound('tv_power');
  }

  /**
   * The set won't turn off: POWER LOCKED, then MUTE (at MUTE_AT); the first time, it speaks
   * anyway. `self`: the set mutes itself (at the door), straight to MUTE.
   */
  private mute(ctx: GameContext, self = false): void {
    if (this.muteT >= 0) return;
    this.muteT = self ? MUTE_AT : 0;
    this.muteLen = this.scared ? MUTE_SECONDS : SCARE_MUTE_SECONDS;
    ctx.flags.set('1_1_tv_muted', true);
    // a drone caption still waiting would contradict the silence
    for (let i = this.captionsDue.length - 1; i >= 0; i--) if (this.captionsDue[i][1] === 'amb.apt.tv.bed') this.captionsDue.splice(i, 1);
    if (self) this.cut(ctx);
    // her press: the switch clicks and does nothing ("[Click. POWER LOCKED]", the OSD band says it too)
    else this.playSound('tv_power');
  }

  /** MUTE: the set's sound cuts; the first time, the whole room drops out with it. */
  private cut(ctx: GameContext): void {
    this.playSound('tv_blip');
    this.tvBed?.setVolume(0, 0.06);
    if (this.scared) return;
    this.roomDown = true;
    for (let i = 0; i < this.beds.length; i++) this.beds[i][0].setVolume(0, ROOM_DROP);
    ctx.audio.setRoomTone(ROOM_FLOOR, ROOM_DROP);
    this.captionsDue.length = 0;
    this.dropCaption?.();
    this.dropCaption = null;
  }

  /** The room creeping back after the line (the set stays mute a little longer). */
  private roomBack(ctx: GameContext): void {
    this.roomDown = false;
    for (let i = 0; i < this.beds.length; i++) {
      const [h, v] = this.beds[i];
      if (h !== this.tvBed) h.setVolume(v, ROOM_BACK);
    }
    ctx.audio.setRoomTone(1, ROOM_BACK);
  }

  private endMute(ctx: GameContext): void {
    this.muteT = -1;
    this.cardOverride = null;
    this.set.osdMute.visible = this.set.osdPower.visible = false;
    ctx.flags.set('1_1_tv_muted', false);
    this.tvBed?.setVolume(this.tvBedVol, 1.6);
  }

  private tryLock(ctx: GameContext, k: Lock): void {
    if (!LOCKS.includes(k) || this.rounds >= 2) return;
    this.lockAnim[k] = this.t;
    this.tried.add(k);
    if (this.tried.size < LOCKS.length) {
      if (this.rounds === 0 && this.tried.size === 1) this.refreshObjective(ctx);
      return;
    }
    this.tried.clear();
    this.rounds++;
    // round one done: the three locks hand over to the one 1_1_recheck (scenes.json)
    ctx.flags.set('1_1_locks_once', true);
    if (this.rounds >= 2) ctx.flags.set('1_1_locks_done', true);
    this.refreshObjective(ctx);
  }

  /** The lock whose hand target sits nearest the centre of her view (the first a re-check turns). */
  private lockInView(ctx: GameContext): Lock {
    const cam = ctx.player.camera;
    cam.getWorldPosition(_v);
    cam.getWorldDirection(_fwd);
    let best: Lock = 'upper';
    let bestDot = -2;
    for (let i = 0; i < LOCKS.length; i++) {
      const def = ctx.interaction.items.get(LOCK_USE[LOCKS[i]].id);
      if (!def) continue;
      _to.set(def.pos[0] - _v.x, def.pos[1] - _v.y, def.pos[2] - _v.z).normalize();
      const d = _to.dot(_fwd);
      if (d > bestDot) {
        bestDot = d;
        best = LOCKS[i];
      }
    }
    return best;
  }

  /**
   * Round two: one press re-checks all three, from the one she touched, in quick
   * clipped takes (RECHECK_FROM s in, RECHECK_STEP apart), each lock's own sound softer and a
   * little higher, under one caption ("[Bolt, lock, chain: clunk, rattle, rattle]"). The compulsion
   * reads in the rhythm, not in three more chores.
   */
  private async recheck(ctx: GameContext, first: Lock): Promise<void> {
    if (this.rechecking || this.rounds !== 1 || !LOCKS.includes(first)) return;
    this.rechecking = true;
    // the twins go at once (no second press mid-run); a restore past here keeps the round done
    ctx.flags.set('1_1_locks_done', true);
    let captioned = false;
    // the arms take the first press (ready: nothing else playing, the rig up); each next take cuts
    // the last short. A take never restarts on itself (it would snap back): the same take twice
    // in a row waits for the first to end.
    let armed = false;
    let prevTake = '';
    let prevRun: Promise<boolean> | null = null;
    const order = recheckOrder(first, _order);
    for (let i = 0; i < order.length; i++) {
      const k = order[i];
      const use = LOCK_USE[k];
      // the interactable as registered (its pos resolved from its mark: scenes.json `at`)
      const def = ctx.interaction.items.get(use.id);
      if (!def) continue;
      const pos = def.pos;
      const reach = (): void => {
        if (!this.alive) return;
        this.lockAnim[k] = this.t;
        ctx.audio.play(use.sound, { volume: RECHECK_VOL, rate: RECHECK_RATE, position: _v.set(pos[0], pos[1], pos[2]), refDistance: 2, noCaption: true });
        if (!captioned) {
          captioned = true;
          ctx.audio.caption('sfx.apt.locks.recheck');
        }
      };
      if (i === 0) armed = ctx.player.arms.ready(use.take);
      if (armed && prevRun && use.take === prevTake) {
        await prevRun;
        if (!this.alive) return;
      }
      if (armed) {
        prevRun = ctx.player.arms.play(use.take, { target: pos, align: true, from: RECHECK_FROM, onReach: reach });
        prevTake = use.take;
      } else reach();
      if (!(await this.wait(RECHECK_STEP))) return;
    }
    if (!(await this.wait(RECHECK_SETTLE))) return;
    this.rechecking = false;
    this.rounds = 2;
    this.refreshObjective(ctx);
  }

  /**
   * The objective always names what is left of the morning's routine (the second check wins: it
   * is a compulsion): the suit, the locks, the door. The TV is never one.
   */
  private refreshObjective(ctx: GameContext): void {
    const suit = !!ctx.flags.get('1_1_suit_taken');
    let next: string;
    if (this.rounds === 1) next = '1_1_check_again';
    else if (!suit) next = '1_1_take_suit';
    else if (this.rounds < 2) next = '1_1_check_locks';
    else next = '1_1_leave';
    if (ctx.objectives.current !== next) ctx.objectives.set(next);
  }

  private async leave(ctx: GameContext): Promise<void> {
    const done = await ctx.cutscenes.play('1_1_leave');
    if (!done || !this.alive) return;
    this.advance({ fadeOut: 0 });
  }

  update(dt: number, ctx: GameContext): void {
    this.t += dt;
    const t = this.t;
    const s = this.set;
    s.updateDust(t);

    // ---- the picture: cards in step with the broadcast, then the loop of idents
    if (this.cardOverride) s.setCard(this.cardOverride);
    else {
      this.cardT += dt;
      const len = CARD_CYCLE[this.cardIdx][1] * (this.broadcasting ? 1 : 1.7);
      if (this.cardT >= len) {
        this.cardT = 0;
        this.cardIdx = (this.cardIdx + 1) % CARD_CYCLE.length;
      }
      s.setCard(CARD_CYCLE[this.cardIdx][0]);
    }
    // the held frame while the muted set speaks: the ticker stops, the picture is the anchor's face
    if (!this.scareHeld) this.tickerU = (this.tickerU + dt * 0.045) % 1;
    s.tickerTex.offset.x = this.tickerU;
    if (this.stareT >= 0) {
      if (this.scareHeld) {
        this.stareT += dt;
        const tex = s.tvTex;
        const cw = 128 * STARE_CROP;
        const ch = 96 * STARE_CROP;
        tex.repeat.set(STARE_CROP, STARE_CROP);
        // the vertical hold: the frame rolls down into place (a frame and a bit), then holds
        const u = ctx.settings.get('reduceFlashing') ? 1 : Math.min(1, this.stareT / STARE_ROLL);
        const roll = (1 - u) * (1 - u) * ch * 1.3;
        tex.offset.set((STARE_AT[0] - cw / 2) / 256, (STARE_AT[1] - ch / 2 - roll) / 256);
      } else {
        this.stareT = -1;
        s.tvTex.repeat.set(1, 1);
      }
    }
    // the set's light breathes with the picture; a tear spikes it
    const flick = 0.92 + 0.05 * Math.sin(t * 13.1) + 0.03 * Math.sin(t * 31.7) + (this.cardT < 0.12 ? -0.25 : 0);
    this.tear = Math.max(0, this.tear - dt * (this.scareHeld ? 0 : TEAR_DECAY));
    const calm = ctx.settings.get('reduceFlashing') ? 0.5 : 1;
    s.tvLight.intensity = s.tvBase * (flick + this.tear * 0.5 * calm);
    s.tvMat.emissiveIntensity = 0.92 * (flick + this.tear * 0.3 * calm);
    s.tvGlow.opacity = s.tvGlowBase * (flick + this.tear * 0.4 * calm);
    ctx.renderer.setStatic('1_1', this.tear * TEAR_STATIC * calm);

    // ---- a press during the broadcast: POWER LOCKED holds, then the picture is the anchor's again
    if (this.lockedT >= 0) {
      this.lockedT -= dt;
      if (this.lockedT < 0) {
        if (this.muteT < 0) s.osdPower.visible = false;
        ctx.flags.set('1_1_tv_osd', false);
      }
    }
    // ---- the mute and its scare
    if (this.muteT >= 0) {
      const was = this.muteT;
      const m = (this.muteT += dt);
      s.osdPower.visible = m < MUTE_AT;
      // the held close-up has no OSD over it: the set is speaking, whatever its MUTE says
      s.osdMute.visible = m >= MUTE_AT && this.stareT < 0;
      if (was < MUTE_AT && m >= MUTE_AT) this.cut(ctx);
      if (!this.scared && m >= this.scareAt) {
        this.scared = true;
        this.cardOverride = 'anchor';
        this.tear = TEAR;
        this.scareHeld = true;
        this.stareT = 0;
        void ctx.dialogue.playLine('1_1_030_halcyon').then(() => {
          if (!this.alive) return;
          this.scareHeld = false;
          this.cardOverride = null;
          ctx.flags.set('1_1_tv_spoke', true);
          this.roomBackT = this.t + ROOM_BACK_AFTER;
        });
      }
      if (m >= this.muteLen) this.endMute(ctx);
    }
    if (this.roomBackT >= 0 && t >= this.roomBackT) {
      this.roomBackT = -1;
      this.roomBack(ctx);
    }
    // ---- nobody leaves unheard: at the door with everything done, the set mutes itself behind her
    if (!this.scared && this.muteT < 0 && this.rounds >= 2 && ctx.flags.get('1_1_suit_taken') && ctx.triggers.isInside('1_1_door_near') && !ctx.cutscenes.isPlaying) {
      this.doorT += dt;
      if (this.doorT >= DOOR_BEAT) this.mute(ctx, true);
    } else this.doorT = 0;

    // ---- locks: a twist that holds, a rattle, the chain jingling in its track
    const lu = this.lockAnim.upper >= 0 ? t - this.lockAnim.upper : -1;
    const ll = this.lockAnim.lower >= 0 ? t - this.lockAnim.lower : -1;
    const lc = this.lockAnim.chain >= 0 ? t - this.lockAnim.chain : -1;
    s.thumbUpper.rotation.z = this.turned('upper', 1.3) + twist(lu);
    s.thumbLower.rotation.z = this.turned('lower', -1.3) + twist(ll) * 0.5;
    // the knob lock: the leaf rattles in its frame against the bolt, knocking back onto its stop
    // (only ever into the room: the stop sits right behind the closed leaf)
    let doorY = s.doorYaw;
    if (ll >= 0 && ll < 0.45) doorY -= Math.abs(Math.sin(ll * 70)) * 0.006 * (1 - ll / 0.45);
    if (this.doorOpenT >= 0) {
      // a heavy leaf pulled open: the latch gives, then it swings in slowly onto the landing's light
      const a = Math.min(1, (t - this.doorOpenT) / DOOR_SWING);
      doorY -= (1 - (1 - a) * (1 - a)) * 1.05;
    }
    s.door.rotation.y = doorY;
    let chainZ = 0;
    if (lc >= 0 && lc < 1.2) chainZ = Math.sin(lc * 19) * 0.12 * Math.exp(-lc * 3.2);
    if (this.unlocked.chain >= 0) {
      // slid out of the track: it drops and swings on its anchor
      const a = t - this.unlocked.chain;
      chainZ = -1.35 * Math.min(1, a / 0.25) + Math.sin(a * 6.5) * 0.25 * Math.exp(-a * 2.2);
    }
    s.chain.rotation.z = chainZ;
    // the photo: crooked until her fingers straighten it on the way out
    if (this.photoStraightT >= 0) {
      const a = Math.min(1, (t - this.photoStraightT) / 0.6);
      s.photo.rotation.z = this.photoTilt * (1 - a * a * (3 - 2 * a)) - Math.sin(a * Math.PI) * 0.01;
    }

    // ---- ambience captions, one at a time, once the room is quiet enough to notice
    if (this.captionsDue.length && t >= this.captionsDue[0][0] && !ctx.cutscenes.isPlaying && !ctx.dialogue.currentOn('main')) {
      this.dropCaption = ctx.audio.caption(this.captionsDue.shift()![1], 'ambience');
    }
  }

  private turned(k: Lock, angle: number): number {
    const at = this.unlocked[k];
    if (at < 0) return 0;
    const a = Math.min(1, (this.t - at) / 0.22);
    return angle * a * a * (3 - 2 * a);
  }

  /** The arms only ever hold the suit (holdOnGrab on `1_1.suit`): warm just it, not the whole flat. */
  heldProps(): readonly THREE.Object3D[] {
    return this.set ? [this.set.suit] : [this.scene];
  }

  exit(ctx: GameContext): void {
    this.tvBed = null;
    this.beds = [];
    ctx.renderer.setStatic('1_1', 0);
  }

  dispose(): void {
    super.dispose();
    this.set?.dispose();
  }
}
