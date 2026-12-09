import * as THREE from 'three';
import { BaseScene } from '../core/BaseScene';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ApartmentSet, apartmentBake, apartmentLight, aptAnchor, type AptBake } from '../sets/apartment';
import { glowDef, glowMaterialFor, glowQuadGeometry, glowQuads } from '../rendering/lighting';
import { bakeCharacterLight } from './shared/characterLight';
import { PhoneDialer } from './apartmentNight/phoneDialer';
import { staticBreath } from './apartmentNight/screenBleed';

/**
 * Scene 2.4 "The Fake Call" (script.md 2.4): Leah's apartment, night, two weeks later.
 *
 * The room is ApartmentSet 'night' (1.5-1.7's), the suit on its charger by the door, its chest
 * screen idling (the set's standby static, the `suit` hiss), the charger's LED lit; the street
 * lamp's pool on the far pavement (scenes.json glow `lamp_pool`).
 *
 * Flow (numbers in scenes.json 2_4 `tuning`; lines, choices and the switch in src/data):
 *  1. `2_4_open` (cutscenes.json): the card "Two weeks later." over the street three floors
 *     down, then Leah standing in the lamp's light (cast `leah`: SK_LeahHome, A_LeahHome_HoldSelf),
 *     glide into her eyes. Her feet are held from here to the switch (`2_4:still`); she can look.
 *  2. `ringAfter` s on, the phone in her hand lights up: PETA (PhoneDialer.incoming: the bell,
 *     INCOMING and the name on the panel and the LCD). Phone answers. Left alone it rings `rings`
 *     cycles and rings out (`ringOut`: MISSED); `ringAgainAfter` s later it rings again, and after
 *     `ringsAgain` cycles she answers it herself: the scene goes on either way.
 *  3. The call (`2_4_call`, a phone call on the earpiece). Two choice points (dialogue.json):
 *     after "I'm okay." ask where he is (030) or say nothing; after "let it go." (or, with
 *     `2_1_pushed_hard` from 2.1, after "You've been asking a lot of questions.": 060's choices
 *     hide, 070 carries them) test him with the soul eater joke (080-100) or say nothing. Either
 *     way: "Goodnight, Leah.", her whisper, the click (the call's hang-up).
 *  4. The line dead in her hand `afterClick` s; she lowers the phone. Her look (locked, a tremor
 *     of `shake` deg) goes to the photo of her parents by the door (`photoTurn`, a push in to
 *     `photoFov`, held `photoHold`), then on to the suit on its hook (`suitTurn`, `suitHold`).
 *     Her body is hers again: "Turn the suit off at the wall" (objective `2_4_suit_off`; the
 *     interactable `2_4_switch` on the charger, flag `2_4_end_beat`). The switch: the LED out,
 *     `deadAfter` s later the screen dies (`suit_dead`), the hiss with it; `endHold` s of the quieter
 *     room, cut to black, `blackHold`, on (`advance`).
 *
 * Unreal: L_Apartment (night scenario); the open a Level Sequence, the call BP_LeahPhone and the
 * dialogue subsystem (DT_DialogueChoices), the end beat a first-person camera track, the switch
 * a BP interactable on the charger.
 */

const _v = new THREE.Vector3();
const _eye = new THREE.Vector3();
/** The photo's centre below its pivot (SM_Apt_PhotoFrame hangs from its nail: morningAfter.ts). */
const PHOTO_CENTRE_DROP = 0.15;
/** The suit's chest screen below the hanger's hook (SM_Apt_HungSuit). */
const SUIT_CHEST_DROP = 0.4;

const TUNE = {
  ringAfter: 1.6,
  rings: 5,
  ringAgainAfter: 6,
  ringsAgain: 5,
  bedRoom: 0.07,
  afterClick: 1.6,
  shake: 0.35,
  photoTurn: 3.0,
  photoHold: 2.4,
  photoFov: 30,
  suitTurn: 2.2,
  suitHold: 1.2,
  deadAfter: 0.35,
  endHold: 2.6,
  blackHold: 1.2,
};
type TuneKey = keyof typeof TUNE;

export default class FakeCall extends BaseScene {
  readonly assets = [
    ...ApartmentSet.ASSETS,
    'model.arms.leah_home', 'model.leah.home',
    'amb.apt.room', 'amb.apt.city', 'sfx.apt.fridge', 'amb.apt.tv.hum', 'amb.apt.suit.standby', 'amb.apt.night.sirens',
    'sfx.apt.suit.dead', 'sfx.fuse.switch', 'sfx.cine.tone', 'ui.interact',
    'sfx.phone.ring', 'sfx.phone.pickup', 'amb.phone.line', 'sfx.voice.murmur',
  ];

  /** Where the scene is (read by the smoke test). */
  stage: 'open' | 'ringing' | 'call' | 'look' | 'switch' | 'dead' = 'open';
  /** Times PETA rang out unanswered (read by the smoke test). */
  missed = 0;

  private readonly n = {} as Record<TuneKey, number>;
  private set!: ApartmentSet;
  private aptBake: AptBake | null = null;
  private dialer!: PhoneDialer;
  private leahBody!: THREE.Object3D;
  private led: THREE.Object3D | null = null;
  private hiss: AudioHandle | null = null;
  /** The suit's standby screen at rest (its static gain as the set built it). */
  private suitBase = 0.45;
  private beds: AudioHandle[] = [];
  private t = 0;
  /** The look easing to a point: from (yaw, pitch) to (y1, p1) over `secs`, u 0..1 (-1: none). */
  private turn = { u: -1, secs: 1, y0: 0, p0: 0, y1: 0, p1: 0 };
  /** The look's tremor (deg; 0 = none). */
  private tremor = 0;

  constructor(ctx: GameContext) {
    super('2_4', ctx);
  }

  protected override prelight(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
    return apartmentLight((this.aptBake ??= apartmentBake(this.ctx, 'night')), x, y, z, nx, ny, nz, out);
  }

  async load(ctx: GameContext): Promise<void> {
    for (const k of Object.keys(TUNE) as TuneKey[]) this.n[k] = this.tuningValue(k, TUNE[k]);
    this.set = new ApartmentSet(this, ctx, 'night');
    this.set.build();
    this.lampPool();
    // Leah at home for the opening's room shot (scenes.json 2_4 cast `leah`)
    const lc = this.castMember('leah');
    this.leahBody = this.addModel(lc?.model ?? 'model.leah.home', [0, 0, 0], 0, { name: 'leah_body' });
    this.leahBody.visible = false;
    this.playIdle(this.leahBody, lc?.takes?.open || undefined);
    if (lc?.light) bakeCharacterLight(this.leahBody, this.characterLight(lc.light), (m, g) => this.ownGeometry(m, g), (m) => this.own(m));
    this.flushProps();
    this.dialer = new PhoneDialer(ctx);
    this.led = this.scene.getObjectByName('emit_led') ?? null;
    this.suitBase = (this.set.suitScreen.userData.staticGain as number | undefined) ?? 0.45;
  }

  /** The sodium pool under the street lamp (scenes.json glow `lamp_pool`), one additive mesh of its quads. */
  private lampPool(): void {
    const g = glowDef(this.def.glows, 'lamp_pool');
    const geos: THREE.BufferGeometry[] = [];
    for (const q of glowQuads(g)) geos.push(glowQuadGeometry(g, q));
    const mat = this.own(glowMaterialFor(g, (t) => this.ctx.assets.getTexture(t)));
    mat.vertexColors = true;
    const geo = geos.length === 1 ? geos[0] : geos.length ? mergeGeometries(geos, false)! : new THREE.BufferGeometry();
    if (geo !== geos[0]) for (const pg of geos) pg.dispose();
    const mesh = new THREE.Mesh(geo, mat);
    this.ownGeometry(mesh, geo);
    mesh.name = 'glow:lamp_pool';
    mesh.renderOrder = 1;
    this.scene.add(mesh);
  }

  armsMaterials(): readonly { part: string; material: THREE.Material }[] {
    return [{ part: 'phone_screen', material: this.dialer.screen.material }];
  }

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    ctx.fade.cut(1);
    ctx.player.pitch = -0.12;
    this.t = 0;
    this.stage = 'open';
    this.missed = 0;
    this.turn.u = -1;
    this.tremor = 0;
    ctx.flags.set('2_4_end_beat', false);
    ctx.flags.set('2_4_switched', false);
    const s = this.set;
    s.door.rotation.y = s.doorYaw;
    s.blanketLegs.visible = false;
    s.blanketRumpled.visible = true;
    s.suit.visible = true;
    s.setCard('ident');
    if (this.led) this.led.visible = true;
    this.screenGain(s.suitScreen, this.suitBase);
    this.leahBody.visible = false;
    ctx.cutscenes.registerActor('leah', this.leahBody, { atPlayer: true });
    // she stands still with it: her feet are held until the end beat
    ctx.input.lock('2_4:still', { move: true });

    const audio = ctx.audio;
    audio.setRoomTone(0, 0);
    audio.setRoomTone(1, 3);
    this.hiss = this.playSound('suit', { noCaption: true, fadeIn: 3 });
    this.beds = [
      this.loop('amb.apt.room', { volume: this.n.bedRoom, noCaption: true, fadeIn: 3 }, 0.1),
      this.playSound('city', { noCaption: true, fadeIn: 4 }, 0.1),
      this.playSound('fridge', { noCaption: true, offset: Math.random() * 2, fadeIn: 4 }, 0.1),
      this.playSound('tv_hum', { noCaption: true, fadeIn: 2.5 }, 0.1),
      this.playSound('sirens', { noCaption: true, fadeIn: 6 }, 0.1),
      this.hiss,
    ];
    this.on('custom', ({ event }) => {
      if (event === '2_4.switch_off') void this.switchOff(ctx);
    });
    void this.night(ctx);
  }

  private async night(ctx: GameContext): Promise<void> {
    const opened = await ctx.cutscenes.play('2_4_open');
    if (!this.alive || !opened) return;
    if (!(await this.wait(this.n.ringAfter))) return;
    // her phone lights up: PETA. It keeps ringing.
    this.stage = 'ringing';
    this.dialer.raise();
    const peta = ctx.data.dialogue.speakers.peta?.name ?? 'PETA';
    let r = await this.dialer.incoming(peta, { rings: this.n.rings, ringOut: true });
    while (this.alive && r === 'missed') {
      // ignored: the dark, then it rings again (the second time she answers it herself)
      this.missed++;
      if (!(await this.wait(this.n.ringAgainAfter))) return;
      r = await this.dialer.incoming(peta, { rings: this.n.ringsAgain, ringOut: this.missed < 1 });
    }
    if (!this.alive || r !== 'answered') return;
    this.stage = 'call';
    this.dialer.screen.show('connected', peta);
    await ctx.dialogue.play('2_4_call');
    if (!this.alive) return;
    // the click: the line dead in her hand, her hand shaking
    this.dialer.screen.show('idle');
    this.stage = 'look';
    this.tremor = this.n.shake;
    if (!(await this.wait(this.n.afterClick))) return;
    this.dialer.lower();
    ctx.input.lock('2_4:look', { move: true, look: true });
    // she looks at the photo of her parents
    const photo = aptAnchor(this, 'photo').pos;
    this.lookAt(ctx, _v.set(photo[0], photo[1] - PHOTO_CENTRE_DROP, photo[2]), this.n.photoTurn);
    ctx.player.fovTarget = this.n.photoFov;
    ctx.player.fovRate = 0.7;
    if (!(await this.wait(this.n.photoTurn + this.n.photoHold))) return;
    // then at her suit on its hook
    const suit = aptAnchor(this, 'suit').pos;
    this.lookAt(ctx, _v.set(suit[0], suit[1] - SUIT_CHEST_DROP, suit[2]), this.n.suitTurn);
    ctx.player.fovTarget = null;
    if (!(await this.wait(this.n.suitTurn + this.n.suitHold))) return;
    this.turn.u = -1;
    this.tremor = 0;
    ctx.input.unlock('2_4:look');
    ctx.input.unlock('2_4:still');
    this.stage = 'switch';
    ctx.flags.set('2_4_end_beat', true);
    ctx.objectives.set('2_4_suit_off');
  }

  /** Ease her look onto `p` over `secs` (the shortest way round). */
  private lookAt(ctx: GameContext, p: THREE.Vector3, secs: number): void {
    const eye = ctx.player.camera.getWorldPosition(_eye);
    const dx = p.x - eye.x;
    const dy = p.y - eye.y;
    const dz = p.z - eye.z;
    const t = this.turn;
    t.y0 = ctx.player.yaw;
    t.p0 = ctx.player.pitch;
    // yaw 0 looks down -Z; yaw +90 looks down -X
    const y1 = Math.atan2(-dx, -dz);
    t.y1 = t.y0 + Math.atan2(Math.sin(y1 - t.y0), Math.cos(y1 - t.y0));
    t.p1 = Math.atan2(dy, Math.hypot(dx, dz));
    t.secs = Math.max(0.1, secs);
    t.u = 0;
  }

  /** She turns it off at the wall: the LED out, then the screen dies and its hiss with it. */
  private async switchOff(ctx: GameContext): Promise<void> {
    if (this.stage !== 'switch') return;
    this.stage = 'dead';
    ctx.objectives.clear();
    ctx.input.lock('2_4:still', { move: true });
    if (this.led) this.led.visible = false;
    if (!(await this.wait(this.n.deadAfter))) return;
    this.playSound('suit_dead');
    this.screenGain(this.set.suitScreen, 0);
    this.hiss?.setVolume(0, 0.08);
    if (!(await this.wait(this.n.endHold))) return;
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
    const t = this.turn;
    const shake = THREE.MathUtils.degToRad(this.tremor);
    if (t.u >= 0) {
      t.u = Math.min(1, t.u + dt / t.secs);
      const e = t.u * t.u * (3 - 2 * t.u);
      // her hand still shaking: a fast uneven tremor over the look
      ctx.player.yaw = THREE.MathUtils.lerp(t.y0, t.y1, e) + shake * (Math.sin(this.t * 13.1) + 0.6 * Math.sin(this.t * 7.3 + 1.7));
      ctx.player.pitch = THREE.MathUtils.lerp(t.p0, t.p1, e) + shake * 0.7 * Math.sin(this.t * 11.3 + 0.4);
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
