import * as THREE from 'three';
import { BaseScene } from '../core/BaseScene';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import type { BoxCollider } from '../core/Collision';
import { ApartmentSet, apartmentBake, apartmentLight, type AptBake } from '../sets/apartment';
import { PhoneDialer } from './apartmentNight/phoneDialer';
import { staticBreath } from './apartmentNight/screenBleed';
import { doorShadow, leafBox, swingEase } from './apartmentNight/doorVisit';

/**
 * 2.5 The Lure, the night (script.md 2.5: "Three nights later. The phone. PETA."). Gameplay: her
 * apartment at night (ApartmentSet 'night', the set's own lights, bake and glows), free to walk.
 * The picture comes up out of black (`openFade`); `ringAfter` s in her phone rings with a name
 * that cannot be calling: PETA (PhoneDialer.incoming: the bell, INCOMING and the name on the
 * panel and the phone's LCD; objective "Answer the phone"). Phone answers; after `rings` cycles
 * she answers on her own (the story must not stall on a call she would always take). The call is
 * dialogue.json 2_5_lure (a phoneCall: the earpiece band, the open line, word for word), its end
 * emits 2_5.call_end.
 *
 * Waiting to go (script.md Scare map, 2.5: "Peter's lunch tin left outside her door. Empty.";
 * dread, not a jump): `afterCall` s of the room, then someone on the landing: steps on the boards
 * outside (`stepsIn`, `stepEvery`; captioned), the line of light under her door darkened by feet
 * standing in it (doorVisit.ts doorShadow, held `shadowStay` s), something set down on the boards
 * (sfx.2_5.tin, captioned), the steps going (`stepsOut`), then nothing. Objective "Check the
 * door" (flag 2_5_tin_left opens the interactable 2_5_door). "Open": her feet held (`2_5:door`),
 * the locks turned back (`unlockBeat`), the door pulled open (`doorOpenDeg` over `doorSwing` s;
 * its collider turns with the leaf), she steps back to mark `tin_stand` as it comes round and her
 * look eases down onto the landing (`tinLook` s at `tinLookRate`): Peter's lunch tin (the one he
 * texted her about in 1.2; SM_LunchTin, art/props/build_lunch_tin.py) on the boards outside at
 * mark `lunch_tin`, its lid open, nothing in it; the landing empty either way. "Look" (2_5_tin)
 * pushes her view in on it (`tinFov`) and holds (`tinHold`); without it the beat ends after
 * `tinPatience` s. Then the fade to black (`blackFade`), held (`blackHold`), and on to the
 * morning at Okoye's (2_5b, theLureMorning.ts).
 *
 * Unreal: L_Apartment's night lighting scenario; the call BP_LeahPhone RingIn, then the
 * dialogue subsystem's phone call; the visit a Level Sequence on the landing (audio track, the
 * under-door decal's opacity track, the tin's visibility) and BP_FrontDoor's open timeline.
 */

const _v = new THREE.Vector3();
const _box = new Float64Array(2);

export default class TheLure extends BaseScene {
  readonly assets = [
    ...ApartmentSet.ASSETS,
    'model.arms.leah_home', 'model.prop.lunch_tin',
    'amb.apt.room', 'amb.apt.city', 'sfx.apt.fridge', 'amb.apt.tv.hum', 'amb.apt.tv.bed',
    'sfx.phone.ring', 'sfx.phone.pickup', 'amb.phone.line', 'sfx.voice.murmur',
    'sfx.apt.floor.creak.step', 'sfx.2_5.steps', 'sfx.2_5.tin', 'sfx.apt.lock.unlock', 'sfx.apt.door.open',
  ];

  private set!: ApartmentSet;
  private aptBake: AptBake | null = null;
  private dialer!: PhoneDialer;
  private readonly n: Record<string, number> = {};
  private t = 0;
  private beds: AudioHandle[] = [];
  private tin!: THREE.Object3D;
  private readonly tinAt = new THREE.Vector3();
  private readonly landing = new THREE.Vector3();
  private readonly lockAt = new THREE.Vector3();
  private readonly standFrom = new THREE.Vector3();
  private readonly standTo = new THREE.Vector3();
  /** The door leaf's collider and its rest shape (centre x/z, half sizes, turn), turned with the leaf. */
  private leaf: BoxCollider | null = null;
  private leafRest = { cx: 0, cz: 0, hx: 0, hz: 0, rot: 0, hingeX: 0, hingeZ: 0 };
  /** Seconds since the steps reached her door (the line under it darkening); -1 none. */
  private shadowT = -1;
  /** Seconds into the door's swing; -1 not opening. */
  private swingT = -1;
  /** Seconds left of her look easing onto the tin; -1 none. */
  private lookLeft = -1;
  private ending = false;
  /** The call's and the visit's progress (smoke): '' | 'ringing' | 'call' | 'done' | 'steps' | 'door' | 'open' | 'tin' | 'end'. */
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
    // Peter's lunch tin on the landing outside her door, in the landing's baked light, its own
    // batch (hidden until it is set down)
    const m = this.mark('lunch_tin');
    this.placeProp(m.def?.model ?? 'model.prop.lunch_tin', m.pos, { rotY: m.yaw, collide: false });
    this.tin = new THREE.Group();
    this.tin.name = 'lunch_tin';
    for (const mesh of this.flushProps()) this.tin.add(mesh);
    this.scene.add(this.tin);
    this.tin.visible = false;
    this.tinAt.set(m.pos[0], m.pos[1] + 0.05, m.pos[2]);
    const l = this.mark('landing_steps');
    this.landing.set(l.pos[0], l.pos[1], l.pos[2]);
    const lock = this.mark('apt_lock_lower');
    this.lockAt.set(lock.pos[0], lock.pos[1], lock.pos[2]);
    // the leaf's collider (addModel's box, named by its asset): turned with the leaf when it opens
    const boxes = this.collision.boxes;
    for (let i = 0; i < boxes.length; i++) if (boxes[i].name === 'model.apt.front_door') this.leaf = boxes[i];
    const hinge = this.mark('apt_door');
    if (this.leaf) {
      const b = this.leaf;
      this.leafRest = {
        cx: (b.min.x + b.max.x) / 2, cz: (b.min.z + b.max.z) / 2, hx: (b.max.x - b.min.x) / 2, hz: (b.max.z - b.min.z) / 2,
        rot: b.rotY ?? 0, hingeX: hinge.pos[0], hingeZ: hinge.pos[2],
      };
    }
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
    this.shadowT = this.swingT = this.lookLeft = -1;
    this.ending = false;
    this.tin.visible = false;
    for (const f of ['2_5_tin_left', '2_5_door_open', '2_5_tin_seen']) ctx.flags.set(f, false);
    this.set.setCard('ident');
    this.setDoor(0);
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
      else if (event === '2_5.open') void this.openDoor(ctx);
      else if (event === '2_5.tin') void this.lookAtTin(ctx);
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

  /** The line goes dead: the room; then someone on the landing, and the tin left at her door. */
  private async afterCall(ctx: GameContext): Promise<void> {
    if (this.beat !== 'call' && this.beat !== 'ringing') return;
    this.beat = 'done';
    this.dialer.screen.show('idle');
    this.dialer.lower();
    if (!(await this.wait(this.n.afterCall))) return;
    // steps on the landing, up to her door; the light under it goes dark where the feet stand
    this.beat = 'steps';
    ctx.audio.play('sfx.2_5.steps');
    for (let i = 0; i < this.n.stepsIn; i++) {
      this.step(ctx, 1 - 0.12 * (this.n.stepsIn - 1 - i));
      if (i === this.n.stepsIn - 1) this.shadowT = 0;
      if (!(await this.wait(this.n.stepEvery))) return;
    }
    // something set down on the boards
    if (!(await this.wait(this.n.setDownAfter))) return;
    this.tin.visible = true;
    ctx.audio.play('sfx.2_5.tin', { position: this.tinAt, refDistance: 1.4, volume: this.n.tinVolume });
    if (!(await this.wait(Math.max(0.2, this.n.shadowStay - this.n.setDownAfter)))) return;
    // and gone
    for (let i = 0; i < this.n.stepsOut; i++) {
      this.step(ctx, 0.75 - 0.2 * i);
      if (!(await this.wait(this.n.stepEvery * 1.1))) return;
    }
    if (!(await this.wait(this.n.doorAfter))) return;
    this.beat = 'door';
    ctx.flags.set('2_5_tin_left', true);
    ctx.objectives.set('2_5_door');
  }

  private step(ctx: GameContext, k: number): void {
    ctx.audio.play('sfx.apt.floor.creak.step', { position: this.landing, refDistance: 1.2, volume: this.n.stepVolume * k, noCaption: true });
  }

  /** "Open": the locks back, the door pulled open, her look down onto the landing. */
  private async openDoor(ctx: GameContext): Promise<void> {
    if (this.beat !== 'door') return;
    this.beat = 'open';
    ctx.objectives.clear();
    ctx.input.lock('2_5:door', { move: true });
    ctx.audio.play('sfx.apt.lock.unlock', { position: this.lockAt, refDistance: 1.2 });
    if (!(await this.wait(this.n.unlockBeat))) return;
    ctx.audio.play('sfx.apt.door.open', { position: this.lockAt, refDistance: 1.4 });
    const s = this.mark('tin_stand');
    this.standFrom.copy(ctx.player.position);
    this.standTo.set(s.pos[0], ctx.player.position.y, s.pos[2]);
    this.swingT = 0;
    this.lookLeft = this.n.tinLook;
    if (!(await this.wait(this.n.tinPatience))) return;
    if (this.beat === 'open') void this.end(ctx);
  }

  /** "Look": her view pushes in on the tin and holds; then the black. */
  private async lookAtTin(ctx: GameContext): Promise<void> {
    if (this.beat !== 'open') return;
    this.beat = 'tin';
    ctx.player.fovTarget = this.n.tinFov;
    ctx.player.fovRate = 2;
    if (!(await this.wait(this.n.tinHold))) return;
    void this.end(ctx);
  }

  private async end(ctx: GameContext): Promise<void> {
    if (this.ending) return;
    this.ending = true;
    this.beat = 'end';
    for (let i = 0; i < this.beds.length; i++) this.beds[i].setVolume(0, this.n.blackFade);
    await ctx.fade.to(1, this.n.blackFade);
    if (!this.alive) return;
    if (!(await this.wait(this.n.blackHold))) return;
    void this.advance({ fadeOut: 0 });
  }

  /** The door at `k` of its swing (0 shut), its collider turned with the leaf. */
  private setDoor(k: number): void {
    const turn = -swingEase(k) * THREE.MathUtils.degToRad(this.n.doorOpenDeg);
    this.set.door.rotation.y = this.set.doorYaw + turn;
    const b = this.leaf;
    if (!b) return;
    const r = this.leafRest;
    leafBox(r.cx, r.cz, r.hingeX, r.hingeZ, turn, _box);
    b.min.x = _box[0] - r.hx;
    b.max.x = _box[0] + r.hx;
    b.min.z = _box[1] - r.hz;
    b.max.z = _box[1] + r.hz;
    b.rotY = r.rot + turn;
  }

  update(dt: number, ctx: GameContext): void {
    this.t += dt;
    this.dialer.update(dt);
    const calm = !!ctx.settings.get('reduceFlashing');
    const k = staticBreath(this.t * 0.5, 17, calm);
    this.set.tvLight.intensity = this.set.tvBase * (0.85 + 0.15 * k);
    this.set.tvGlow.opacity = this.set.tvGlowBase * (0.85 + 0.15 * k);
    this.set.updateDust(this.t);
    // feet in the light under the door
    if (this.shadowT >= 0) {
      this.shadowT += dt;
      const g = this.set.glows.get('door');
      const s = doorShadow(this.shadowT, this.n.shadowStay, calm);
      if (g) g.mat.opacity = g.base * s;
      if (s >= 1 && this.shadowT > this.n.shadowStay) this.shadowT = -1;
    }
    // the door coming round, and her stepping back out of its way
    if (this.swingT >= 0) {
      this.swingT += dt;
      const u = Math.min(1, this.swingT / Math.max(0.1, this.n.doorSwing));
      this.setDoor(u);
      const e = swingEase(u);
      ctx.player.position.x = this.standFrom.x + (this.standTo.x - this.standFrom.x) * e;
      ctx.player.position.z = this.standFrom.z + (this.standTo.z - this.standFrom.z) * e;
      if (u >= 1) this.swingT = -1;
    }
    // her look easing down onto the landing (the mouse still moves it)
    if (this.lookLeft > 0) {
      this.lookLeft -= dt;
      const p = ctx.player;
      p.camera.getWorldPosition(_v);
      const dx = this.tinAt.x - _v.x;
      const dz = this.tinAt.z - _v.z;
      const yaw = Math.atan2(-dx, -dz);
      const pitch = Math.atan2(this.tinAt.y - _v.y, Math.sqrt(dx * dx + dz * dz));
      let d = yaw - p.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      const a = 1 - Math.exp(-this.n.tinLookRate * dt);
      p.yaw += d * a;
      p.pitch += (pitch - p.pitch) * a;
    }
  }

  exit(ctx: GameContext): void {
    this.dialer.stop();
    ctx.hud.hidePhone();
    ctx.player.fovTarget = null;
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
  ['stepsIn', 4], ['stepsOut', 3], ['stepEvery', 0.62], ['stepVolume', 1.1], ['setDownAfter', 1.2], ['tinVolume', 0.9], ['shadowStay', 2.6],
  ['doorAfter', 1.6], ['unlockBeat', 0.9], ['doorOpenDeg', 78], ['doorSwing', 1.1], ['tinLook', 2.2], ['tinLookRate', 3],
  ['tinFov', 46], ['tinHold', 2.6], ['tinPatience', 7],
];
