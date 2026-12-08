import * as THREE from 'three';
import { BaseScene } from '../core/BaseScene';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import { ApartmentSet, apartmentBake, apartmentLight, aptAnchor, type AptBake } from '../sets/apartment';
import { PhoneDialer } from './apartmentNight/phoneDialer';
import { staticBreath } from './apartmentNight/screenBleed';

/**
 * 1.8 Morning (script.md 1.8, cinematic first person): "Grey light through the blinds. Leah is on
 * the floor against the couch, phone in her hand. It rings. DANA." Dana's call (dialogue.json
 * 1_8_dana_call, word for word, Leah's "No." after the long pause), then "Leah looks at the photo
 * of her parents by the door. Cut to black." The demo moves on (2.1 is not built: `advance()`
 * goes to the end card).
 *
 * Staging (numbers in scenes.json 1_8 `tuning`):
 *  - She sits on the boards with her back to the couch (mark apt_floor_seat, eye at `eyeSeated`),
 *    facing the kitchen end; she cannot get up (move locked as `1_8:seated`), her head turns within
 *    `lookYawRange` (player.lookLimit). The room is ApartmentSet 'dawn' (sets.json apartment
 *    lights / bake / bakeModel / glows `dawn`: the sky's flat cold grey through the blind's slats
 *    in bars on the boards and the couch, the key of the room; the lamp, the hood light and the
 *    set still on from the night, small and sallow under it). The picture comes up out of black over `openFade`.
 *  - `ringAfter` s in, the phone in her hand rings (PhoneDialer.incoming: the bell, INCOMING and
 *    the name on the HUD panel and the phone's own LCD). Phone answers; after `rings` she answers
 *    on her own (a cinematic must not stall). The call plays as a phone call (the earpiece band,
 *    the open line) with no second ring; the LCD counts the call.
 *  - After it, `afterCall` s of silence, then her look goes to the photo by the door (move and
 *    look locked, eased over `photoTurn`) with a slow push in (the field of view to `photoFov` at
 *    `photoPushRate`), held `photoHold`, then a hard cut to black (silence under it, `blackHold`),
 *    and on. The photo is lit by the window's grey on the wall (sets.json bake.dawn photo_grey).
 *  - The grade drains `dawnDesaturate` of the colour (renderer.desaturate; reset on exit).
 *
 * Unreal: L_Apartment with the dawn lighting scenario; the beat is a Level Sequence in first
 * person (the look a camera track blended from the player's view), the call BP_LeahPhone.
 */

const _v = new THREE.Vector3();
/** The photo's centre below its pivot (the nail): SM_Apt_PhotoFrame hangs 0.03 m under it, 0.24 m tall. */
const PHOTO_CENTRE_DROP = 0.15;

export default class MorningAfter extends BaseScene {
  readonly assets = [
    ...ApartmentSet.ASSETS,
    'model.arms.leah_home',
    'amb.apt.room', 'amb.apt.city', 'sfx.apt.fridge', 'amb.apt.tv.hum', 'amb.apt.dawn.birds',
    'sfx.phone.ring', 'sfx.phone.pickup', 'amb.phone.line', 'sfx.voice.murmur',
  ];

  private set!: ApartmentSet;
  private aptBake: AptBake | null = null;
  private dialer!: PhoneDialer;
  private n: Record<string, number> = {};
  private t = 0;
  private beds: AudioHandle[] = [];
  /** The look easing to the photo: from (yaw, pitch) to the photo's, u 0..1 (-1: not yet). */
  private turn = { u: -1, y0: 0, p0: 0, y1: 0, p1: 0 };
  /** True once the call has played (read by the smoke test). */
  callDone = false;

  constructor(ctx: GameContext) {
    super('1_8', ctx);
  }

  protected override prelight(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
    return apartmentLight((this.aptBake ??= apartmentBake(this.ctx, 'dawn')), x, y, z, nx, ny, nz, out);
  }

  async load(ctx: GameContext): Promise<void> {
    for (const [k, f] of [['eyeSeated', 0.82], ['openFade', 4.5], ['ringAfter', 4], ['rings', 3], ['lookYawRange', 70], ['afterCall', 2.2], ['photoTurn', 3.4], ['photoHold', 3.2], ['blackHold', 1.2], ['bedRoom', 0.06], ['dawnDesaturate', 0.25], ['photoFov', 18], ['photoPushRate', 0.7], ['photoDrift', 0.18]] as const) {
      this.n[k] = this.tuningValue(k, f);
    }
    this.set = new ApartmentSet(this, ctx, 'dawn');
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
    this.callDone = false;
    this.turn.u = -1;
    this.set.setCard('ident');
    this.set.door.rotation.y = this.set.doorYaw;
    // on the floor against the couch, facing the kitchen; she does not get up
    const seat = this.mark('apt_floor_seat');
    ctx.player.teleport(seat.pos, seat.yaw);
    ctx.player.tuning.eyeStand = this.n.eyeSeated;
    ctx.player.tuning.eyeCrouch = this.n.eyeSeated;
    ctx.player.pitch = -0.12;
    ctx.input.lock('1_8:seated', { move: true });
    // the dawn's grade: the colour drained out of the room (the grey is the mood)
    ctx.renderer.desaturate = Math.min(1, ctx.renderer.desaturate + this.n.dawnDesaturate);
    const yaw = ctx.player.yaw;
    const range = THREE.MathUtils.degToRad(this.n.lookYawRange);
    ctx.player.lookLimit = { yaw, yawRange: range, pitchMin: -0.6, pitchMax: 0.35, soft: 0.2 };

    const audio = ctx.audio;
    audio.setRoomTone(0, 0);
    audio.setRoomTone(1, 4);
    this.beds = [
      this.loop('amb.apt.room', { volume: this.n.bedRoom, noCaption: true, fadeIn: 4 }, 0.1),
      this.playSound('city', { noCaption: true, fadeIn: 5 }, 0.1),
      this.playSound('fridge', { noCaption: true, offset: Math.random() * 2, fadeIn: 5 }, 0.1),
      this.playSound('tv_hum', { noCaption: true, fadeIn: 4 }, 0.1),
      this.playSound('dawn_birds', { fadeIn: 6 }, 0.1),
    ];
    void this.morning(ctx);
  }

  private async morning(ctx: GameContext): Promise<void> {
    if (!(await this.wait(0.8))) return;
    void ctx.fade.to(0, this.n.openFade);
    if (!(await this.wait(this.n.ringAfter))) return;
    // the phone in her hand rings: DANA
    this.dialer.raise();
    const dana = ctx.data.dialogue.speakers.dana?.name ?? 'Dana';
    const r = await this.dialer.incoming(dana, { rings: this.n.rings });
    if (!this.alive || r !== 'answered') return;
    this.dialer.screen.show('connected', dana);
    const done = await ctx.dialogue.play('1_8_dana_call');
    if (!this.alive) return;
    void done;
    this.callDone = true;
    this.dialer.screen.show('idle');
    this.dialer.lower();
    if (!(await this.wait(this.n.afterCall))) return;
    // her look goes to the photo of her parents by the door
    ctx.input.lock('1_8:photo', { move: true, look: true });
    ctx.player.lookLimit = null;
    const eye = ctx.player.camera.getWorldPosition(_v);
    const p = aptAnchor(this, 'photo').pos;
    const dx = p[0] - eye.x;
    const dy = p[1] - PHOTO_CENTRE_DROP - eye.y;
    const dz = p[2] - eye.z;
    this.turn.y0 = ctx.player.yaw;
    this.turn.p0 = ctx.player.pitch;
    // yaw 0 looks down -Z; yaw +90 looks down -X
    let y1 = Math.atan2(-dx, -dz);
    const dyaw = Math.atan2(Math.sin(y1 - this.turn.y0), Math.cos(y1 - this.turn.y0));
    y1 = this.turn.y0 + dyaw;
    this.turn.y1 = y1;
    this.turn.p1 = Math.atan2(dy, Math.hypot(dx, dz));
    this.turn.u = 0;
    // a slow push in on the photo as her look gets there (the field of view comes back on exit)
    ctx.player.fovTarget = this.n.photoFov;
    ctx.player.fovRate = this.n.photoPushRate;
    if (!(await this.wait(this.n.photoTurn + this.n.photoHold))) return;
    // cut to black, the room's sound with it
    ctx.fade.cut(1);
    ctx.audio.setRoomTone(0, 0.05);
    for (const b of this.beds) b.setVolume(0, 0.05);
    if (!(await this.wait(this.n.blackHold))) return;
    void this.advance({ fadeOut: 0 });
  }

  update(dt: number, ctx: GameContext): void {
    this.t += dt;
    this.dialer.update(dt);
    const calm = !!ctx.settings.get('reduceFlashing');
    const k = staticBreath(this.t * 0.5, 11, calm);
    this.set.tvLight.intensity = this.set.tvBase * (0.85 + 0.15 * k);
    this.set.tvGlow.opacity = this.set.tvGlowBase * (0.85 + 0.15 * k);
    this.set.updateDust(this.t);
    if (this.turn.u >= 0) {
      this.turn.u = Math.min(1, this.turn.u + dt / Math.max(0.1, this.n.photoTurn));
      const u = this.turn.u;
      const e = u * u * (3 - 2 * u);
      // a hand-held drift that grows in as the look arrives: two slow sines, never a loop the eye catches
      const d = THREE.MathUtils.degToRad(this.n.photoDrift) * e;
      ctx.player.yaw = THREE.MathUtils.lerp(this.turn.y0, this.turn.y1, e) + d * Math.sin(this.t * 0.53 + 1.1);
      ctx.player.pitch = THREE.MathUtils.lerp(this.turn.p0, this.turn.p1, e) + d * 0.7 * Math.sin(this.t * 0.37);
    }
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
