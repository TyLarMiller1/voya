import * as THREE from 'three';
import { BaseScene } from '../core/BaseScene';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import { ApartmentSet, apartmentBake, apartmentLight, type AptBake } from '../sets/apartment';
import { PhoneDialer } from './apartmentNight/phoneDialer';
import { staticBreath } from './apartmentNight/screenBleed';

/**
 * 2.5 The Lure, the night (script.md 2.5: "Three nights later. The phone. PETA."). Gameplay: her
 * apartment at night (ApartmentSet 'night', the set's own lights, bake and glows), free to walk.
 * The picture comes up out of black (`openFade`); `ringAfter` s in her phone rings with a name
 * that cannot be calling: PETA (PhoneDialer.incoming: the bell, INCOMING and the name on the
 * panel and the phone's LCD; objective "Answer the phone"). Phone answers; after `rings` cycles
 * she answers on her own (the story must not stall on a call she would always take). The call is
 * dialogue.json 2_5_lure (a phoneCall: the earpiece band, the open line, word for word), its end
 * emits 2_5.call_end: `afterCall` s of the room, the fade to black (`blackFade`), held
 * (`blackHold`), and on to the morning at Okoye's (2_5b, theLureMorning.ts).
 *
 * Unreal: L_Apartment's night lighting scenario; the call BP_LeahPhone RingIn, then the
 * dialogue subsystem's phone call.
 */

export default class TheLure extends BaseScene {
  readonly assets = [
    ...ApartmentSet.ASSETS,
    'model.arms.leah_home',
    'amb.apt.room', 'amb.apt.city', 'sfx.apt.fridge', 'amb.apt.tv.hum', 'amb.apt.tv.bed',
    'sfx.phone.ring', 'sfx.phone.pickup', 'amb.phone.line', 'sfx.voice.murmur',
  ];

  private set!: ApartmentSet;
  private aptBake: AptBake | null = null;
  private dialer!: PhoneDialer;
  private readonly n: Record<string, number> = {};
  private t = 0;
  private beds: AudioHandle[] = [];
  /** The call's progress (smoke): '' | 'ringing' | 'call' | 'done'. */
  beat = '';

  constructor(ctx: GameContext) {
    super('2_5', ctx);
  }

  protected override prelight(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
    return apartmentLight((this.aptBake ??= apartmentBake(this.ctx, 'night')), x, y, z, nx, ny, nz, out);
  }

  async load(ctx: GameContext): Promise<void> {
    for (const [k, f] of TUNING) this.n[k] = this.tuningValue(k, f);
    this.set = new ApartmentSet(this, ctx, 'night');
    this.set.build();
    this.flushProps();
    this.dialer = new PhoneDialer(ctx);
  }

  armsMaterials(): readonly { part: string; material: THREE.Material }[] {
    return [{ part: 'phone_screen', material: this.dialer.screen.material }];
  }

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    ctx.fade.cut(1);
    this.t = 0;
    this.beat = '';
    this.set.setCard('ident');
    this.set.door.rotation.y = this.set.doorYaw;
    ctx.audio.setRoomTone(0, 0);
    ctx.audio.setRoomTone(1, 3);
    this.beds = [
      this.loop('amb.apt.room', { volume: this.n.bedRoom, noCaption: true, fadeIn: 3 }, 0.1),
      this.playSound('city', { noCaption: true, fadeIn: 4 }, 0.1),
      this.playSound('fridge', { noCaption: true, offset: Math.random() * 2, fadeIn: 4 }, 0.1),
      this.playSound('tv_hum', { noCaption: true, fadeIn: 3 }, 0.1),
      this.playSound('tv_bed', { noCaption: true, fadeIn: 3 }, 0.1),
    ];
    this.on('custom', ({ event }) => {
      if (event === '2_5.call_end') void this.afterCall(ctx);
    });
    void this.night(ctx);
  }

  private async night(ctx: GameContext): Promise<void> {
    if (!(await this.wait(0.6))) return;
    void ctx.fade.to(0, this.n.openFade);
    if (!(await this.wait(this.n.ringAfter))) return;
    // her phone rings: PETA
    const peta = ctx.data.dialogue.speakers.peta?.name ?? 'PETA';
    ctx.objectives.set('2_5_answer');
    this.beat = 'ringing';
    this.dialer.raise();
    const r = await this.dialer.incoming(peta, { rings: this.n.rings });
    if (!this.alive || r !== 'answered') return;
    ctx.objectives.clear();
    this.beat = 'call';
    this.dialer.screen.show('connected', peta);
    await ctx.dialogue.play('2_5_lure');
  }

  /** The line goes dead: the room, the black, the morning. */
  private async afterCall(ctx: GameContext): Promise<void> {
    if (this.beat === 'done') return;
    this.beat = 'done';
    this.dialer.screen.show('idle');
    this.dialer.lower();
    if (!(await this.wait(this.n.afterCall))) return;
    for (let i = 0; i < this.beds.length; i++) this.beds[i].setVolume(0, this.n.blackFade);
    await ctx.fade.to(1, this.n.blackFade);
    if (!this.alive) return;
    if (!(await this.wait(this.n.blackHold))) return;
    void this.advance({ fadeOut: 0 });
  }

  update(dt: number, ctx: GameContext): void {
    this.t += dt;
    this.dialer.update(dt);
    const calm = !!ctx.settings.get('reduceFlashing');
    const k = staticBreath(this.t * 0.5, 17, calm);
    this.set.tvLight.intensity = this.set.tvBase * (0.85 + 0.15 * k);
    this.set.tvGlow.opacity = this.set.tvGlowBase * (0.85 + 0.15 * k);
    this.set.updateDust(this.t);
  }

  exit(ctx: GameContext): void {
    this.dialer.stop();
    ctx.hud.hidePhone();
  }

  dispose(): void {
    this.set?.dispose();
    this.dialer?.dispose();
    super.dispose();
  }
}

/** scenes.json 2_5 `tuning` keys and their fallbacks. */
const TUNING: [string, number][] = [
  ['openFade', 3.5], ['ringAfter', 4.5], ['rings', 9], ['afterCall', 2.6], ['blackFade', 2.4], ['blackHold', 1.0], ['bedRoom', 0.07],
];
