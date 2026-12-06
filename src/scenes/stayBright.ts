import * as THREE from 'three';
import { BaseScene } from '../core/BaseScene';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import { APT, ApartmentSet, apartmentBake, apartmentLight, type TvCard } from '../sets/apartment';
import type { BakeEmitterDef } from '../data/schema';

/**
 * 1.1 "Stay Bright": Leah wakes on the couch to the Halcyon morning broadcast, takes her
 * suit off its charger, checks the three locks and checks them again, and leaves for work.
 *
 * Flow (content in data: scenes.json `1_1`, dialogue `1_1_broadcast` / `1_1_muted`,
 * cutscenes `1_1_wake` / `1_1_photo` / `1_1_leave`, objectives `1_1_*`):
 *  - enter() cuts to black; the `1_1_wake` timer plays the wake-up (eyes opening on the
 *    couch, the blanket thrown off, sitting up, the glide into her eyes standing).
 *  - The broadcast starts under it (`1_1_broadcast`); the CRT cycles its cards in step
 *    (ident, the count, the anchor, Unity Night). The room comes up out of sleep: the beds
 *    fade in from silence and the anchor's voice rises from far off (the voice bus eased up,
 *    WAKE_VOICE), so the scene never jumps out of P.2's quiet title card. Leah's "No more
 *    fear. Sure." dips the picture: she rubs her eyes.
 *    The anchor is a voice in the room, not beside her: broadcast lines play through the
 *    set's speaker at the screen (DialogueSystem.broadcastSource, AudioSystem tvChain),
 *    5-6 LU under the dialogue anchor.
 *  - Control comes back on the wake's glide: its hand-over sets "Take your suit off the
 *    charger" (cutscenes.json `1_1_wake`), with the broadcast still running in the room
 *    (FEEL r5 #3: the player used to wait ~11 s past the glide for the first objective).
 *    The broadcast is not a progression sequence, so no prompt waits for it (FEEL r3 #2:
 *    a held prompt refused the suit for ~8 s); the photo, the one interactable that would
 *    cut it (its cutscene stops the main channel), waits for its end. When the broadcast
 *    ends the programme starts round again: the picture jolts (a tear, the set's light
 *    spikes), its drone comes up, and the objective names the TV: "Turn off the TV" (it
 *    names what is left; the TV until the set has spoken, then the suit, the locks, the door).
 *  - The floorboards creak where they always have (scenes.json `1_1_creak_*`): the sound on
 *    every crossing (at most every 7-12 s), the caption once per `cooldown` (subtitles.json)
 *    and never inside a cutscene (the leave cutscene's step is `sfx.apt.floor.creak.step`,
 *    uncaptioned: the cut carries it).
 *  - The TV cannot be turned off (`1_1.tv`): POWER LOCKED, then MUTE for MUTE_SECONDS.
 *    The first time the whole room drops out with it (every bed and the engine's room tone,
 *    ROOM_DROP), and in that silence the muted set says "Good morning, Leah." over the
 *    anchor's card, with a tear in the picture: a quiet scare, not a jump scare. The room
 *    creeps back after the line (ROOM_BACK). A player who never tries the set meets it at
 *    the door: once the suit is taken and the locks are done, standing in `1_1_door_near`
 *    (scenes.json), the set mutes itself behind her and speaks; the door's prompt waits
 *    for it (flag `1_1_tv_spoke`), so nobody leaves without hearing it.
 *  - Suit (`1_1_suit`): the interactable sets `1_1_suit_taken` / `suit_on`; the suit
 *    leaves the hook. Locks (`1_1.lock`): each of the three is tried (a twist that holds,
 *    a rattle, the chain jingling); a round is all three; two rounds (`1_1_check_again`
 *    in between) set `1_1_locks_done`. The objective always names what is left.
 *  - The door (`1_1.leave`, needs both): `1_1_leave` plays (unlocking, her fingers on the
 *    photo frame, the door opening into black), then the next scene in order.
 *
 * Unreal: Level Sequences for the three cutscenes; BP_AptTV (card cycle on the dialogue
 * line events, mute, the scare); the lock rounds and the objective choice in the level
 * Blueprint (flags as GameplayTags).
 */

const MUTE_SECONDS = 5;
/** The first mute runs longer: the room has to come back before the set does. */
const SCARE_MUTE_SECONDS = 7;
/** When the OSD turns from POWER LOCKED to MUTE and the sound cuts. */
const MUTE_AT = 1.1;
/**
 * The beat of pure silence between the cut's caption ("[The TV falls silent]", subtitles.json
 * `sfx.apt.tv.blip`) going down and the dead set speaking: the scare's line lands only after
 * the caption has gone (scareAt = MUTE_AT + the caption's seconds + this), so the two never
 * share the screen (FEEL r4 #7) and the silence is read before it is broken.
 */
const SCARE_GAP = 0.7;
/** The room dropping out (s): fast, but a fade, never a click. */
const ROOM_DROP = 0.18;
/** The room creeping back after the line (s), and the beat of silence before it starts. */
const ROOM_BACK = 2.4;
const ROOM_BACK_AFTER = 0.7;
/** The front door's swing in the leave cutscene (s; the fade takes it before it ends). */
const DOOR_SWING = 2.2;
/** The set mutes itself this long after the last lock if she is already at the door. */
const DOOR_BEAT = 1.4;
/**
 * The wake: the anchor's voice comes up out of sleep over the first six seconds of the
 * broadcast: the voice bus at WAKE_VOICE_FROM at its first word, then linear legs of
 * [level, seconds] (roughly even steps in dB), so the scene never lands with a jolt out of
 * P.2's quiet title card (measured: M -37 at the first word, the anchor's -13 reached ~6 s in).
 */
const WAKE_VOICE_FROM = 0.06;
const WAKE_VOICE: readonly (readonly [number, number])[] = [[0.18, 2.0], [0.5, 2.0], [1, 2.2]];
/** The room's own tone while the set speaks into the silence: a breath of air, not dead digital zero. */
const ROOM_FLOOR = 0.15;
/**
 * The room's beds (linear gains), levelled to the room-bed row (S -29..-33 LUFS at the
 * output, the TV's drone on): air, the street through the glass, the fridge (its compressor
 * carries low-mids a laptop speaker keeps), the set's own hiss under the broadcast, the
 * programme's drone once the broadcast has ended.
 */
const BED = { room: 0.1, city: 0.17, fridge: 0.06, hum: 0.05, tv: 0.2 } as const;
/** Broadcast card cycle while the anchor speaks (seconds per card). */
const CARD_CYCLE: readonly [TvCard, number][] = [['ident', 3.2], ['count', 4.4], ['anchor', 3.6], ['unity', 4.2], ['anchor', 3.4]];
const LOCKS = ['upper', 'lower', 'chain'] as const;
type Lock = (typeof LOCKS)[number];

const _v = new THREE.Vector3();
/**
 * "Good morning, Leah." is a quiet scare: it unsettles through the processing (the muted
 * set's voice comes through the phone-band filter at the broadcast's level, dialogue.json
 * `phone`) and a slow tear in the picture, never a loud hit. TEAR is the tear's peak, TEAR_DECAY
 * its fall per second, TEAR_STATIC the screen static at the peak (halved with reduce flashing).
 */
const TEAR = 0.55;
const TEAR_DECAY = 1.2;
const TEAR_STATIC = 0.22;

/** A thumb turn tried: a twist that holds and springs back (a = seconds since the try). */
function twist(a: number): number {
  return a < 0 || a > 0.5 ? 0 : Math.sin((a / 0.5) * Math.PI) * 0.32 * (1 - a);
}

export default class StayBright extends BaseScene {
  readonly assets = [
    ...ApartmentSet.ASSETS,
    'amb.apt.room', 'amb.apt.city', 'sfx.apt.fridge', 'amb.apt.tv.bed', 'sfx.apt.floor.creak', 'sfx.apt.floor.creak.step', 'sfx.apt.lock.bolt', 'sfx.apt.lock.knob',
    'sfx.apt.lock.chain', 'sfx.apt.lock.unlock', 'sfx.apt.door.open', 'sfx.apt.suit.take', 'sfx.apt.tv.blip', 'sfx.apt.photo.touch',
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

  /** The apartment's morning fill (sets.json apartment `bake.morning`). */
  private aptBake: readonly BakeEmitterDef[] | null = null;

  constructor(ctx: GameContext) {
    super('1_1', ctx);
  }

  protected override prelight(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
    return apartmentLight('morning', (this.aptBake ??= apartmentBake(this.ctx, 'morning')), x, y, z, nx, ny, nz, out);
  }

  async load(ctx: GameContext): Promise<void> {
    this.set = new ApartmentSet(this, ctx, 'morning');
    this.set.build();
    this.flushProps();
  }

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    // black until the wake-up opens her eyes (scenes.json fadeIn 0; the cutscene fades)
    ctx.fade.cut(1);
    // standing up from the couch, eyes still on the set and the table under it (not the bare
    // wall above it: ART r5 #2): the wake-up's glide lands here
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
    this.tried.clear();
    this.rounds = 0;
    for (const k of LOCKS) this.lockAnim[k] = this.unlocked[k] = -1;
    this.doorOpenT = -1;
    this.photoTilt = 0.07;
    this.photoStraightT = -1;
    this.creakNext = 0;
    s.setCard('ident');
    s.door.rotation.y = Math.PI;
    s.thumbUpper.rotation.z = s.thumbLower.rotation.z = 0;
    s.chain.rotation.z = 0;
    s.photo.rotation.z = this.photoTilt;
    s.blanketLegs.visible = true;
    s.blanketRumpled.visible = false;
    s.suit.visible = !ctx.flags.get('1_1_suit_taken');
    // a restore past the locks keeps them done
    if (ctx.flags.get('1_1_locks_done')) this.rounds = 2;

    // the room's sound: air, the street through the glass, the fridge, the set's hiss; all of
    // it rises out of silence with her eyes (the wake), and the anchor's voice comes up from far off
    const audio = ctx.audio;
    audio.setRoomTone(0, 0);
    audio.setRoomTone(1, 3.5);
    audio.fadeBus('voice', WAKE_VOICE_FROM, 0);
    // (the beds stop as the scene exits: BaseScene.loop; the street's position is scenes.json 1_1 sounds.city)
    const cityAt = this.soundAt('city');
    const room = this.loop('amb.apt.room', { volume: BED.room, noCaption: true, fadeIn: 3.5 }, 0.4);
    const city = this.loop(cityAt.sound, { volume: BED.city, position: _v.set(...cityAt.pos), refDistance: cityAt.refDistance, noCaption: true, fadeIn: 5 }, 0.4);
    const fridge = this.loop('sfx.apt.fridge', { volume: BED.fridge, position: _v.set(APT.fridge[0] - 0.3, 0.9, APT.fridge[2]), refDistance: 1, noCaption: true, offset: Math.random() * 2, fadeIn: 4 }, 0.4);
    const hum = this.loop('amb.apt.tv.hum', { volume: BED.hum, position: _v.set(...APT.tvScreen), refDistance: 1.2, noCaption: true, fadeIn: 2.5 }, 0.4);
    this.beds = [[room, BED.room], [city, BED.city], [fridge, BED.fridge], [hum, BED.hum]];
    this.tvBed = null;
    // the anchor speaks from the set (broadcast lines: the TV's speaker, at the screen)
    ctx.dialogue.broadcastSource = this.tvAt.set(...APT.tvScreen);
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
      if (id !== '1_1_broadcast') return;
      this.broadcasting = false;
      ctx.flags.set('1_1_broadcast_over', true);
      // whatever cut the wake short, the voice is all the way up now
      ctx.audio.fadeBus('voice', 1, 0.3);
      // the programme goes round again, under everything: the picture jolts, its drone comes up
      // (silent if the set has just muted itself over the end of the broadcast)
      const muted = this.muteT >= 0;
      this.tvBed = this.loop('amb.apt.tv.bed', { volume: muted ? 0 : BED.tv, position: _v.set(...APT.tvScreen), refDistance: 1.4, noCaption: true, fadeIn: 2.5 }, 0.4);
      this.beds.push([this.tvBed, BED.tv]);
      if (!muted) {
        this.tear = Math.max(this.tear, 0.3);
        this.captionsDue.push([this.t + 9, 'amb.apt.tv.bed']);
        this.refreshObjective(ctx);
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
        this.mute(ctx);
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
      case '1_1.creak':
        if (this.t >= this.creakNext && Array.isArray(payload?.pos)) {
          this.creakNext = this.t + 7 + Math.random() * 5;
          const p = payload.pos as number[];
          // the sound every time; its caption at most once per `cooldown` (subtitles.json, FEEL r5 #7)
          // and never while a cutscene holds the camera
          ctx.audio.play('sfx.apt.floor.creak', { volume: 0.32, position: _v.set(p[0], p[1], p[2]), rate: 0.9 + Math.random() * 0.2, refDistance: 1.2, noCaption: ctx.cutscenes.isPlaying });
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
  }

  /** MUTE: the set's sound cuts; the first time, the whole room drops out with it. */
  private cut(ctx: GameContext): void {
    ctx.audio.play('sfx.apt.tv.blip', { volume: 0.3, position: _v.set(...APT.tvScreen), refDistance: 1.2 });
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
    this.tvBed?.setVolume(BED.tv, 1.6);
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
    if (this.rounds >= 2) ctx.flags.set('1_1_locks_done', true);
    this.refreshObjective(ctx);
  }

  /**
   * The objective always names what is left (the second check wins: it is a compulsion;
   * then the TV, once the broadcast has ended, until the set has spoken).
   */
  private refreshObjective(ctx: GameContext): void {
    const suit = !!ctx.flags.get('1_1_suit_taken');
    let next: string;
    if (this.rounds === 1) next = '1_1_check_again';
    else if (!this.scared && ctx.flags.get('1_1_broadcast_over')) next = '1_1_tv_off';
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
    this.tickerU = (this.tickerU + dt * 0.045) % 1;
    s.tickerTex.offset.x = this.tickerU;
    // the set's light breathes with the picture; a tear spikes it
    const flick = 0.92 + 0.05 * Math.sin(t * 13.1) + 0.03 * Math.sin(t * 31.7) + (this.cardT < 0.12 ? -0.25 : 0);
    this.tear = Math.max(0, this.tear - dt * (this.scareHeld ? 0 : TEAR_DECAY));
    const calm = ctx.settings.get('reduceFlashing') ? 0.5 : 1;
    s.tvLight.intensity = s.tvBase * (flick + this.tear * 0.5 * calm);
    s.tvMat.emissiveIntensity = 0.92 * (flick + this.tear * 0.3 * calm);
    s.tvGlow.opacity = s.tvGlowBase * (flick + this.tear * 0.4 * calm);
    ctx.renderer.setStatic('1_1', this.tear * TEAR_STATIC * calm);

    // ---- the mute and its scare
    if (this.muteT >= 0) {
      const was = this.muteT;
      const m = (this.muteT += dt);
      s.osdPower.visible = m < MUTE_AT;
      s.osdMute.visible = m >= MUTE_AT;
      if (was < MUTE_AT && m >= MUTE_AT) this.cut(ctx);
      if (!this.scared && m >= this.scareAt) {
        this.scared = true;
        this.cardOverride = 'anchor';
        this.tear = TEAR;
        this.scareHeld = true;
        void ctx.dialogue.playLine('1_1_030_halcyon').then(() => {
          if (!this.alive) return;
          this.scareHeld = false;
          this.cardOverride = null;
          ctx.flags.set('1_1_tv_spoke', true);
          this.roomBackT = this.t + ROOM_BACK_AFTER;
          this.refreshObjective(ctx);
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
    // the knob lock: the leaf rattles in its frame against the bolt
    let doorY = Math.PI;
    if (ll >= 0 && ll < 0.45) doorY -= Math.sin(ll * 70) * 0.006 * (1 - ll / 0.45);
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
