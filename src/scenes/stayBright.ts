import * as THREE from 'three';
import { BaseScene } from '../core/BaseScene';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import { APT, ApartmentSet, apartmentLight, type TvCard } from '../sets/apartment';

/**
 * 1.1 "Stay Bright": Leah wakes on the couch to the Halcyon morning broadcast, takes her
 * suit off its charger, checks the three locks and checks them again, and leaves for work.
 *
 * Flow (content in data: scenes.json `1_1`, dialogue `1_1_broadcast` / `1_1_muted`,
 * cutscenes `1_1_wake` / `1_1_photo` / `1_1_leave`, objectives `1_1_*`):
 *  - enter() cuts to black; the `1_1_wake` timer plays the wake-up (eyes opening on the
 *    couch, the blanket thrown off, sitting up, the glide into her eyes standing).
 *  - The broadcast starts under it (`1_1_broadcast`); the CRT cycles its cards in step
 *    (ident, the count, the anchor, Unity Night). Leah's "No more fear. Sure." dips the
 *    picture: she rubs her eyes.
 *  - The TV cannot be turned off (`1_1.tv`): POWER LOCKED, then MUTE for MUTE_SECONDS.
 *    The first time, in the silence, the muted set says "Good morning, Leah." over the
 *    anchor's card, with a tear in the picture: a quiet scare, not a jump scare.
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
/** When, into the first mute, the dead set speaks. */
const SCARE_AT = 1.5;
/** Broadcast card cycle while the anchor speaks (seconds per card). */
const CARD_CYCLE: readonly [TvCard, number][] = [['ident', 3.2], ['count', 4.4], ['anchor', 3.6], ['unity', 4.2], ['anchor', 3.4]];
const TV_BED = 0.16;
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
    'amb.apt.room', 'amb.apt.city', 'sfx.apt.fridge', 'amb.apt.tv.bed', 'sfx.apt.floor.creak', 'sfx.apt.lock.bolt', 'sfx.apt.lock.knob',
    'sfx.apt.lock.chain', 'sfx.apt.lock.unlock', 'sfx.apt.door.open', 'sfx.apt.suit.take', 'sfx.apt.tv.blip', 'sfx.apt.photo.touch',
    'sfx.brush.fabric', 'sfx.voice.murmur', 'sfx.footstep.wood', 'sfx.footstep.concrete',
  ];

  private set!: ApartmentSet;
  private t = 0;
  private offs: (() => void)[] = [];
  private sounds: AudioHandle[] = [];
  private tvBed: AudioHandle | null = null;
  // the picture
  private cardIdx = 0;
  private cardT = 0;
  private cardOverride: TvCard | null = null;
  private broadcasting = false;
  private tear = 0;
  private tickerU = 0;
  // the TV mute
  private muteT = -1;
  private scared = false;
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

  constructor(ctx: GameContext) {
    super('1_1', ctx);
  }

  protected override prelight(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
    return apartmentLight('morning', x, y, z, nx, ny, nz, out);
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
    // standing up from the couch, eyes still on the set: the wake-up's glide lands here
    ctx.player.pitch = -0.36;
    const s = this.set;
    this.t = 0;
    this.cardIdx = this.cardT = 0;
    this.cardOverride = null;
    this.broadcasting = false;
    this.muteT = -1;
    this.scared = this.scareHeld = false;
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

    // the room's sound: air, the street through the glass, the fridge, the set
    const audio = ctx.audio;
    audio.setReverb('small');
    this.sounds = [
      audio.play('amb.apt.room', { loop: true, volume: 0.07, noCaption: true, fadeIn: 3 }),
      audio.play('amb.apt.city', { loop: true, volume: 0.12, position: _v.set(-0.3, 1.4, -2.6), refDistance: 2.2, noCaption: true, fadeIn: 4 }),
      audio.play('sfx.apt.fridge', { loop: true, volume: 0.045, position: _v.set(APT.fridge[0] - 0.3, 0.9, APT.fridge[2]), refDistance: 1, noCaption: true, offset: Math.random() * 2 }),
    ];
    this.tvBed = null;
    // ambience captions once she is up, one at a time
    this.captionsDue = [[13.5, 'amb.apt.city'], [24, 'sfx.apt.fridge']];

    this.offs.push(
      ctx.events.on('custom', ({ event, payload }) => this.onCustom(ctx, event, payload as Record<string, unknown> | undefined)),
      ctx.events.on('dialogue:line', ({ id }) => {
        if (id === '1_1_010_halcyon') this.broadcasting = true;
        else if (id === '1_1_020_leah') this.rubEyes(ctx);
      }),
      ctx.events.on('dialogue:sequenceEnd', ({ id }) => {
        if (id !== '1_1_broadcast') return;
        this.broadcasting = false;
        ctx.flags.set('1_1_broadcast_over', true);
        // the programme goes round again, under everything
        this.tvBed = ctx.audio.play('amb.apt.tv.bed', { loop: true, volume: TV_BED, position: _v.set(...APT.tvScreen), refDistance: 1.4, noCaption: true, fadeIn: 2.5 });
        this.sounds.push(this.tvBed);
        this.captionsDue.push([this.t + 6, 'amb.apt.tv.bed']);
      }),
      // a skipped wake-up ends with the blanket off too
      ctx.events.on('cutscene:end', ({ id }) => {
        if (id === '1_1_wake') this.blanketOff();
      }),
    );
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
        this.set.suit.visible = false;
        this.refreshObjective(ctx);
        break;
      case '1_1.lock':
        this.tryLock(ctx, payload?.lock as Lock);
        break;
      case '1_1.creak':
        if (this.t >= this.creakNext && Array.isArray(payload?.pos)) {
          this.creakNext = this.t + 7 + Math.random() * 5;
          const p = payload.pos as number[];
          ctx.audio.play('sfx.apt.floor.creak', { volume: 0.32, position: _v.set(p[0], p[1], p[2]), rate: 0.9 + Math.random() * 0.2, refDistance: 1.2 });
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

  /** "No more fear. Sure.": a dip of the picture while she rubs her eyes. */
  private async rubEyes(ctx: GameContext): Promise<void> {
    if (ctx.cutscenes.isPlaying) return;
    if (!(await ctx.fade.to(0.42, 0.35)) || !this.alive) return;
    if (!(await this.wait(0.25))) return;
    await ctx.fade.to(0, 0.7);
  }

  /** The set won't turn off: POWER LOCKED, then MUTE; the first time, it speaks anyway. */
  private mute(ctx: GameContext): void {
    if (this.muteT >= 0) return;
    this.muteT = 0;
    ctx.flags.set('1_1_tv_muted', true);
    ctx.audio.play('sfx.apt.tv.blip', { volume: 0.35, position: _v.set(...APT.tvScreen), refDistance: 1.2 });
    this.tvBed?.setVolume(0, 0.08);
    // a drone caption still waiting would contradict the silence
    for (let i = this.captionsDue.length - 1; i >= 0; i--) if (this.captionsDue[i][1] === 'amb.apt.tv.bed') this.captionsDue.splice(i, 1);
  }

  private endMute(ctx: GameContext): void {
    this.muteT = -1;
    this.cardOverride = null;
    this.set.osdMute.visible = this.set.osdPower.visible = false;
    ctx.flags.set('1_1_tv_muted', false);
    this.tvBed?.setVolume(TV_BED, 1.2);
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

  /** The objective always names what is left (the second check wins: it is a compulsion). */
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
    this.tickerU = (this.tickerU + dt * 0.045) % 1;
    s.tickerTex.offset.x = this.tickerU;
    // the set's light breathes with the picture; a tear spikes it
    const flick = 0.92 + 0.05 * Math.sin(t * 13.1) + 0.03 * Math.sin(t * 31.7) + (this.cardT < 0.12 ? -0.25 : 0);
    this.tear = Math.max(0, this.tear - dt * (this.scareHeld ? 0 : TEAR_DECAY));
    const calm = ctx.settings.get('reduceFlashing') ? 0.5 : 1;
    s.tvLight.intensity = 2.6 * (flick + this.tear * 0.5 * calm);
    s.tvMat.emissiveIntensity = 0.92 * (flick + this.tear * 0.3 * calm);
    s.tvGlow.opacity = 0.16 * (flick + this.tear * 0.4 * calm);
    ctx.renderer.setStatic('1_1', this.tear * TEAR_STATIC * calm);

    // ---- the mute and its scare
    if (this.muteT >= 0) {
      const m = (this.muteT += dt);
      s.osdPower.visible = m < 1.1;
      s.osdMute.visible = m >= 1.1;
      if (!this.scared && m >= SCARE_AT) {
        this.scared = true;
        this.cardOverride = 'anchor';
        this.tear = TEAR;
        this.scareHeld = true;
        void ctx.dialogue.playLine('1_1_030_halcyon').then(() => {
          if (!this.alive) return;
          this.scareHeld = false;
          this.cardOverride = null;
        });
      }
      if (m >= MUTE_SECONDS) this.endMute(ctx);
    }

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
      const a = Math.min(1, (t - this.doorOpenT) / 1.4);
      doorY -= (1 - Math.pow(1 - a, 2.2)) * 1.05;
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
      ctx.audio.caption(this.captionsDue.shift()![1], 'ambience');
    }
  }

  private turned(k: Lock, angle: number): number {
    const at = this.unlocked[k];
    if (at < 0) return 0;
    const a = Math.min(1, (this.t - at) / 0.22);
    return angle * a * a * (3 - 2 * a);
  }

  exit(ctx: GameContext): void {
    for (const off of this.offs) off();
    this.offs = [];
    for (const h of this.sounds) h.stop(0.4);
    this.sounds = [];
    this.tvBed = null;
    ctx.renderer.setStatic('1_1', 0);
  }

  dispose(): void {
    super.dispose();
    this.set?.dispose();
  }
}
