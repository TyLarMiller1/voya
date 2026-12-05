import * as THREE from 'three';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import { createGlowMaterial } from '../assets/placeholderModels';
import { createPS1Material } from '../rendering/ps1Material';
import { ApartmentScene, CANDLES } from './apartment/ApartmentScene';
import { Takes, findMesh } from './apartment/cast';

/**
 * P.2 "Morning" (script.md P.2): the same flat at dawn, a cinematic in third person
 * (cutscenes.json p2_morning; the scene builds the set and the actors and answers the
 * cutscene's emits). Flat grey light through the windows, the candles burnt out, the
 * barricade shoved aside, the front door ajar. The closet door, still at its crack,
 * opens on a younger Mr. Okoye kneeling with his homemade rig; young Leah huddled with
 * her TV; three lines; he looks past her at the empty flat and the two dead TVs on the
 * floor (the father's set face down in the hall, belts cut; the CRT tipped over in the
 * living room). Black. The title. The text on black. Then the next scene in order.
 *
 * The cutscene owns the camera and the timing; this file only:
 *  - p2.setup (t 0): the scene starts black (it cuts the fade in enter()), Leah's TV hisses
 *    over the black (her TV is still on: the bridge from P.1), the birds come up with the picture;
 *  - p2.door_open: the closet's left leaf swings open (1.3 s);
 *  - p2.black: the hiss and the birds stop with the cut to black.
 * Faces: Okoye's key is the grey window light from the west (a light at the bedroom
 * window) and the cold spill of Leah's set from the closet floor, under his chin.
 * Unreal: the Level Sequence p2_morning; the emits are event-track calls.
 */
const HISS = 0.03;

export default class P2Scene extends ApartmentScene {
  readonly assets = [
    ...ApartmentScene.KIT,
    'model.prop.chair', 'model.prop.chair_cardigan', 'model.okoye_young', 'model.leah_young', 'model.prop.portable_tv', 'ui.logo',
    'sfx.p1.tv', 'sfx.p2.steps', 'sfx.p2.door', 'amb.p2.birds', 'amb.cine.bed', 'sfx.cine.tone',
  ];

  private okoye!: { obj: THREE.Object3D; takes: Takes };
  private leah!: { obj: THREE.Object3D; takes: Takes };
  private tv!: THREE.Object3D;
  private tvLight!: THREE.PointLight;
  private hiss: AudioHandle | null = null;
  private birds: AudioHandle | null = null;
  private offs: (() => void)[] = [];

  constructor(ctx: GameContext) {
    super('p2', ctx, 'dawn');
  }

  async load(): Promise<void> {
    this.buildSet();
    this.dress();
    this.buildCast();
    this.flushProps();
  }

  /** The morning after: the barricade pushed in, the two dead sets on the floor, burnt-out candles. */
  private dress(): void {
    // the bookcase toppled forward off the door (books under it), the sofa shoved round
    const bc = this.addModel('model.apt.bookcase', [1.05, 0, 2.25], 0);
    bc.rotation.set(-Math.PI / 2, -Math.PI / 2 + 0.18, 0, 'YXZ');
    bc.position.set(1.05, 0.3, 2.2);
    this.placeProp('model.apt.sofa', [0.95, 0, 1.6], { rotY: -62 });
    this.placeProp('model.apt.armchair', [1.45, 0, 0.35], { rotY: -150 });
    this.placeProp('model.apt.coffee_table', [-0.95, 0, 1.95], { rotY: 24 });
    // the two dead TVs on the floor: the father's set face down in the hall, belts cut...
    this.placeProp('model.apt.chest_tv', [0.08, 0, -2.15], { rotY: 18 });
    // ...and the CRT pulled off its cabinet, on its side in the middle of the living room
    const crt = this.addModel('model.apt.crt', [0.25, 0, 0.75], 0);
    crt.rotation.set(0, -0.5, Math.PI / 2, 'YXZ');
    crt.position.set(0.25, 0.26, 0.75);
    crt.traverse((o) => {
      if (o.name.startsWith('emit_')) (o as THREE.Mesh).material = this.own(createPS1Material({ color: '#0c0e0e' }));
    });
    // the candles, burnt to nothing
    for (const id of Object.keys(CANDLES)) this.candle(id, false);
    // dawn light: the bedroom window (west) keys the closet doorway; the living room's from the south
    this.addPointLight([-1.35, 1.55, -6.6], '#c0c8cc', 1.9, 5.5);
    this.addPointLight([-0.3, 1.7, 2.4], '#b4bcc2', 1.6, 6.5);
    // the window's grey falls in the doorway: a faint pool on the bedroom carpet
    this.decals(this.own(createGlowMaterial('#c8d0d4', 0.12, false)), [{ w: 1.6, h: 1.2, pos: [-0.9, 0.004, -6.1], rx: -Math.PI / 2 }]);
  }

  private buildCast(): void {
    const ctx = this.ctx;
    this.okoye = this.addCast('model.okoye_young', [-0.3, 0, -7.02], 180, 'A_OkoyeYoung_Kneel', 'okoye', 1);
    this.okoye.obj.visible = false;
    this.leah = this.addCast('model.leah_young', [0, 0, -8.0], 0, 'A_LeahYoung_Huddle', 'youngleah', 3);
    // her set, still on, between her chest and knees
    this.tv = ctx.assets.getModel('model.prop.portable_tv');
    const scr = findMesh(this.tv, 'emit_screen');
    if (scr) this.liveScreen(scr, [0.5, 0, 1, 0.5], 0.8, '#eef6ff');
    this.tvLight = new THREE.PointLight('#a8c8e4', 0.75, 2.4, 1.6);
    const sock = this.tv.getObjectByName('SOCKET_Light');
    (sock ?? this.tv).add(this.tvLight);
    const b = this.leah.obj;
    b.updateMatrixWorld(true);
    const hr = b.getObjectByName('hand_r');
    const hl = b.getObjectByName('hand_l');
    this.scene.add(this.tv);
    if (hr && hl) {
      const mid = hr.getWorldPosition(new THREE.Vector3()).add(hl.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
      this.tv.position.set(mid.x, mid.y - 0.07, mid.z + 0.02);
      this.tv.rotation.set(-0.25, 0, 0);
      this.tv.updateMatrixWorld(true);
      (b.getObjectByName('spine_03') ?? b).attach(this.tv);
    } else this.tv.position.set(0, 0.35, -7.82);
  }

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    ctx.fade.cut(1);
    ctx.audio.setReverb('small');
    ctx.audio.setRoomTone(0.35, 0);
    ctx.renderer.grade = Math.max(ctx.renderer.grade, 0.7);
    ctx.cutscenes.registerActor('okoye', this.okoye.obj);
    ctx.cutscenes.registerActor('leah', this.leah.obj, { atPlayer: true });
    this.offs.push(ctx.events.on('custom', (e) => this.onCustom(e.event)));
    void this.run();
  }

  exit(ctx: GameContext): void {
    for (const off of this.offs) off();
    this.offs = [];
    super.exit(ctx);
  }

  private async run(): Promise<void> {
    const ctx = this.ctx;
    const done = await ctx.cutscenes.play('p2_morning');
    if (!done || !this.alive) return;
    ctx.fade.cut(1);
    this.advance();
  }

  private onCustom(name: string): void {
    const ctx = this.ctx;
    if (name === 'p2.setup') {
      this.hiss = ctx.audio.play('sfx.p1.tv', { loop: true, volume: HISS, offset: 2.7, noCaption: true });
      this.birds = ctx.audio.play('amb.p2.birds', { loop: true, volume: 0.0, position: new THREE.Vector3(-2.6, 2.0, -6.1), refDistance: 3 });
      this.birds.setVolume(0.018, 5);
      this.swingDoor(this.doors.closetL, 15, 0);
    } else if (name === 'p2.door_open') {
      this.swingDoor(this.doors.closetL, 96, 1.3);
    } else if (name === 'p2.black') {
      this.hiss?.stop(0.02);
      this.birds?.stop(0.02);
      this.hiss = this.birds = null;
    }
  }

  update(dt: number, ctx: GameContext): void {
    this.updateSet(dt, ctx);
    this.tvLight.intensity = 0.75 * (0.85 + 0.6 * (this.flicker() - 0.82));
  }
}
