import * as THREE from 'three';
import { createLight } from '../rendering/lighting';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import { createGlowMaterial } from '../assets/placeholderModels';
import { FlatScene } from './flat/FlatScene';
import { glowDef, glowQuads } from '../rendering/lighting';
import { adopt } from './flat/bridge';
import { Takes, findMesh } from './flat/cast';
import { HoldToSkip } from './flat/holdSkip';
import { hasSeen, markSeen } from './flat/seen';

/**
 * P.2 "Morning" (script.md P.2): the same flat at dawn, a cinematic in third person
 * (cutscenes.json p2_morning then p2_title; the scene builds the set and the actors and
 * answers the cutscenes' emits). Flat grey light through the windows, the candles burnt out,
 * the barricade shoved aside, the front door ajar. The closet door, still at its crack,
 * opens on a younger Mr. Okoye kneeling with his homemade rig; young Leah huddled with
 * her TV, who lifts her head to him (A_LeahYoung_HuddleLook, emit p2.look_up); three
 * lines; he looks past her at the empty flat and the two dead TVs on the floor (the
 * father's set fallen on its back in the hall, belts cut, its dead glass catching the grey
 * light from the parents' open door; the living-room set pulled off its cabinet onto the
 * floor, its cord out of the wall: SM_Flat_ChestTV, SM_Flat_CRTDead). Black. The title.
 * The text on black. Then the next scene in order.
 *
 * Two cutscenes: p2_morning (skippable) ends on the cut to black; p2_title (not skippable on a
 * first playthrough: the game's title and the eighteen-year jump are the bridge into Act 1,
 * script.md P.2) plays the cards from there, so a skip lands on the title, never past it.
 * Once the cards have been seen to their end in this browser (flat/seen.ts `p2.title`), a
 * replay (PLAY AGAIN, NEW GAME) may skip them too: the scene offers the same hold-Interact
 * skip (flat/holdSkip.ts) and calls CutsceneSystem.skip() (ENG r4 #8, FEEL r4 #6).
 *
 * Shots (p2_morning): the bedroom wide on the closet door out of black (fade in from 0.9 s:
 * P.1's black and the load come before it, and her hiss carries over all of it); from inside
 * the closet, Leah's eyes (her body hidden: the P.1 crack again), the door opening on Okoye in
 * the grey; his single, low enough to show the rig's top edge and straps; Leah from his side,
 * looking up, the set in her arms against her chest, screen out; his close; his look past her.
 *
 * Sound: her TV hisses from P.1 on (adopted from P.1 over the black: flat/bridge.ts; a fresh
 * one when P.2 is entered on its own); the cut to black kills it and the birds: the static's
 * absence is the first thing heard. Under the title the room of a morning: a low bed
 * (amb.cine.bed, music bus) p2_title starts, the birds again far off and thin, a siren a long
 * way away; a title hit (sfx.cine.tone) lands on the logo; the bed fades out under the last card.
 *
 * Emits:
 *  - p2.setup (t 0): the scene starts black (it cuts the fade in enter()), the birds come up
 *    with the picture, the closet's left leaf at its crack;
 *  - p2.door_open: the closet's left leaf swings open (1.3 s);
 *  - p2.look_up: young Leah lifts her head to him (crossfade LOOK_UP_FADE s);
 *  - p2.black: the hiss and the birds stop with the cut to black; the far birds and the
 *    siren of the title sequence come up under the cards (p2.title_room), and go with
 *    the last card (p2.title_end).
 * Faces: Okoye's key is the cold spill of Leah's set from the closet floor, under his chin
 * (OKOYE_KEY on the set's light while the camera is on him), with the grey window light from
 * the west; Leah's is the same set, from below, and the window.
 * Unreal: the Level Sequences p2_morning and p2_title (skippable once seen: a profile flag); the emits are event-track calls.
 */
const HISS = 0.03;
/** Her hiss handed over from P.1 (flat/bridge.ts). */
const HISS_BRIDGE = 'flat.hiss';
const OKOYE_KEY = 2.2;
/**
 * The set in her arms (relative to the midpoint of her hands): up against her chest, screen
 * out and tilted up to whoever kneels in front of her, so it covers her pyjama front.
 */
const TV_IN_ARMS = { dy: 0.065, dz: -0.08, tilt: -0.22 };
/** The set's light off its SOCKET_Light, in the set's frame (m): out from the screen, up. */
const TV_LIGHT_OUT = { out: 0.2, up: 0.05 };
/** Young Leah lifts her head to Okoye (crossfade, s). */
const LOOK_UP_FADE = 1.2;
/** The title sequence's room (linear volumes, the birds and a far siren, see the module comment). */
const TITLE_BIRDS = 0.016;
const TITLE_SIREN = 0.014;
/** The parents' door, swung open into the hall and back against its wall (degrees): their grey falls on the dead set. */
const PARENTS_DOOR_OPEN = 168;
const _dir = new THREE.Vector3();
const _to = new THREE.Vector3();

export default class P2Scene extends FlatScene {
  readonly assets = [
    ...FlatScene.KIT, ...this.setAssets('flat', 'flat_p2'),
    'model.prop.chair', 'model.prop.chair_cardigan', 'model.okoye_young', 'model.leah_young', 'model.prop.portable_tv', 'ui.logo',
    'model.flat.crt_dead', 'model.flat.arch_blanket', 'sfx.p1.tv', 'sfx.p2.steps', 'sfx.p2.door', 'amb.p2.birds', 'amb.cine.bed', 'sfx.cine.tone',
    'sfx.siren.distant',
  ];

  private okoye!: { obj: THREE.Object3D; takes: Takes };
  private leah!: { obj: THREE.Object3D; takes: Takes };
  private tv!: THREE.Object3D;
  private tvLight!: THREE.PointLight;
  /** The set's light (her face and Okoye's from below), base: scenes.json p2 light 'tv'. */
  private readonly tvPower = this.lightDef('tv').intensity;
  /** Okoye's face when he kneels in the closet doorway (world, m): scenes.json p2 mark `okoye_face` (the shot test's look-at point). */
  private readonly okoyeFace = this.mark('okoye_face').pos;
  private hiss: AudioHandle | null = null;
  private birds: AudioHandle | null = null;
  private titleBirds: AudioHandle | null = null;
  private titleSiren: AudioHandle | null = null;
  /** P.1's hiss, taken over in enter() (played with persist: this scene stops it). */
  private bridged: AudioHandle | null = null;
  /** The set's light on Okoye's singles (OKOYE_KEY), eased. */
  private key = 1;
  /** The title cards' skip, offered on a replay (flat/seen.ts). */
  private skipper!: HoldToSkip;

  constructor(ctx: GameContext) {
    super('p2', ctx, 'dawn');
  }

  async load(): Promise<void> {
    this.buildSet();
    this.dress();
    this.buildCast();
    this.flushProps();
  }

  /**
   * The morning after: the barricade pushed in, the two dead sets on the floor (each in a
   * pool of the grey light, so the eye finds them), burnt-out candles.
   */
  private dress(): void {
    // the bookcase toppled forward off the door (books under it), the sofa shoved round
    const bc = this.addModel('model.flat.bookcase', [1.05, 0, 2.25], 0);
    bc.rotation.set(-Math.PI / 2, -Math.PI / 2 + 0.18, 0, 'YXZ');
    bc.position.set(1.05, 0.3, 2.2);
    // the sofa and the armchair shoved round, the coffee table; the two dead TVs on the floor: the
    // father's set fallen on its back in the hall, belts cut, the dead glass up in the grey from
    // the parents' open door, and the living-room set pulled off its cabinet onto the boards, its
    // cord out of the wall (sets.json flat_p2)
    this.placeSet('flat_p2');
    // the night's blackout, still dragged aside to the arch's jamb where her mother left it (P.1)
    this.addArchBlanket('arch_blanket', 1);
    // the candles, burnt to nothing
    for (const id of Object.keys(this.candleDefs)) this.candle(id, false);
    // dawn light: the bedroom window (west) keys the closet doorway; the living room's from the
    // south; the parents' room's window through their open door lays a grey pool in the hall
    this.addLights(this.def.lights, { only: ['closet_window', 'living_window', 'hall_door'] });
    // and the window's grey falls in the closet doorway, a faint pool on the bedroom carpet
    // (scenes.json p2 glows)
    for (const id of ['hall_door', 'closet_doorway']) {
      const g = glowDef(this.def.glows, id);
      this.decals(this.own(createGlowMaterial(g.color, g.opacity, false, g.falloff ?? 'radial')), glowQuads(g));
    }
  }

  private buildCast(): void {
    const ctx = this.ctx;
    this.okoye = this.addCast('model.okoye_young', this.mark('okoye_young').pos, this.mark('okoye_young').yaw, 'A_OkoyeYoung_Kneel', 'okoye', 1);
    this.okoye.obj.visible = false;
    this.leah = this.addCast('model.leah_young', this.mark('young_leah').pos, this.mark('young_leah').yaw, 'A_LeahYoung_Huddle', 'youngleah', 3);
    // the door of her parents' room stands open (the way the thing went): its grey falls in the hall
    this.swingDoor(this.doors.parents, PARENTS_DOOR_OPEN, 0);
    // her set, still on, in her arms against her chest. Placed in the scene (not parented to
    // her): the door-open shot is from her eyes with her body hidden, and the set and its light
    // (the faces' key from below) stay.
    this.tv = ctx.assets.getModel('model.prop.portable_tv');
    const scr = findMesh(this.tv, 'emit_screen');
    if (scr) this.liveScreen(scr, [0.5, 0, 1, 0.5], 0.8, '#eef6ff');
    this.tvLight = createLight(this.lightDef('tv')) as THREE.PointLight;
    const sock = this.tv.getObjectByName('SOCKET_Light');
    (sock ?? this.tv).add(this.tvLight);
    // a hand's breadth out from the glass and a little up: at the socket the light sat 25 cm
    // under her eyes and lit only the chin and the hair, a dark band across the face between
    this.tvLight.position.set(0, TV_LIGHT_OUT.up, TV_LIGHT_OUT.out);
    const b = this.leah.obj;
    b.updateMatrixWorld(true);
    const hr = b.getObjectByName('hand_r');
    const hl = b.getObjectByName('hand_l');
    this.scene.add(this.tv);
    if (hr && hl) {
      const mid = hr.getWorldPosition(new THREE.Vector3()).add(hl.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
      this.tv.position.set(mid.x, mid.y + TV_IN_ARMS.dy, mid.z + TV_IN_ARMS.dz);
    } else this.tv.position.set(0, 0.36, -7.86);
    this.tv.rotation.set(TV_IN_ARMS.tilt, 0, 0);
    this.tv.traverse((o) => {
      o.frustumCulled = false;
    });
  }

  enter(ctx: GameContext, spawnId?: string): void {
    this.bridged = adopt(HISS_BRIDGE, this.id);
    super.enter(ctx, spawnId);
    this.skipper = new HoldToSkip(ctx);
    ctx.fade.cut(1);
    ctx.renderer.grade = Math.max(ctx.renderer.grade, 0.7);
    // "I kept it on": a child holding it together, her mouth held back (the full flap reads as a grin)
    this.softLine('p2_020_youngleah', this.leah.obj, 0.4, 0.03, 3);
    ctx.cutscenes.registerActor('okoye', this.okoye.obj);
    ctx.cutscenes.registerActor('leah', this.leah.obj, { atPlayer: true });
    this.on('custom', (e) => this.onCustom(e.event));
    void this.run();
  }

  exit(ctx: GameContext): void {
    // P.1's hiss was played with persist: stop it here if the black never came
    this.hiss?.stop(0.3);
    this.bridged?.stop(0.3);
    this.hiss = this.bridged = null;
    this.titleBirds?.stop(0.3);
    this.titleSiren?.stop(0.3);
    this.titleBirds = this.titleSiren = null;
    this.skipper.stop();
    super.exit(ctx);
  }

  private async run(): Promise<void> {
    const ctx = this.ctx;
    // the morning (skippable: a skip lands on the black before the title)...
    if (!(await ctx.cutscenes.play('p2_morning')) || !this.alive) return;
    ctx.fade.cut(1);
    // ...then the title and the text on black (skipped only on a replay, once seen to the end)
    const title = ctx.cutscenes.play('p2_title');
    if (hasSeen('p2.title')) this.skipper.start();
    const done = await title;
    this.skipper.stop();
    if (!done || !this.alive) return;
    markSeen('p2.title');
    ctx.fade.cut(1);
    void this.advance({ fadeOut: 0 });
  }

  private onCustom(name: string): void {
    const ctx = this.ctx;
    if (name === 'p2.setup') {
      // the hiss from P.1, never interrupted by the load; or a fresh one (P.2 entered on its own)
      this.hiss = this.bridged ?? ctx.audio.play('sfx.p1.tv', { loop: true, volume: HISS, offset: 2.7, noCaption: true });
      this.bridged = null;
      this.hiss.setVolume(HISS, 1.5);
      this.birds = ctx.audio.play('amb.p2.birds', { loop: true, volume: 0.0, position: new THREE.Vector3(-2.6, 2.0, -6.1), refDistance: 3 });
      this.birds.setVolume(0.018, 5);
      this.swingDoor(this.doors.closetL, 15, 0);
    } else if (name === 'p2.door_open') {
      this.swingDoor(this.doors.closetL, 96, 1.3);
    } else if (name === 'p2.look_up') {
      this.leah.takes.play('A_LeahYoung_HuddleLook', LOOK_UP_FADE);
    } else if (name === 'p2.black') {
      this.hiss?.stop(0.02);
      this.birds?.stop(0.02);
      this.hiss = this.birds = null;
    } else if (name === 'p2.title_room') {
      // the morning outside, over the black: far, thin birds and a siren a long way off
      this.titleBirds = ctx.audio.play('amb.p2.birds', { loop: true, volume: 0, noCaption: true, rate: 0.92 });
      this.titleBirds.setVolume(TITLE_BIRDS, 4);
      this.titleSiren = ctx.audio.play('sfx.siren.distant', { loop: true, volume: 0, noCaption: true, offset: 0.7 });
      this.titleSiren.setVolume(TITLE_SIREN, 6);
    } else if (name === 'p2.title_end') {
      this.titleBirds?.stop(3);
      this.titleSiren?.stop(3);
      this.titleBirds = this.titleSiren = null;
    }
  }

  update(dt: number, ctx: GameContext): void {
    this.updateSet(dt, ctx);
    if (this.skipper.update(dt) && ctx.cutscenes.playing === 'p2_title') ctx.cutscenes.skip();
    // on Okoye's singles the set is his key from below (a motivated face light, eased in)
    const on = ctx.cutscenes.playing === 'p2_morning' && this.okoye.obj.visible && this.leah.obj.visible && this.shotOnOkoye(ctx);
    this.key += ((on ? OKOYE_KEY : 1) - this.key) * Math.min(1, dt * 4);
    this.tvLight.intensity = this.tvPower * this.key * (0.85 + 0.6 * (this.flicker() - 0.82));
  }

  /** The cutscene camera is looking at Okoye's face (within ~35 degrees of it). */
  private shotOnOkoye(ctx: GameContext): boolean {
    const cam = ctx.cutscenes.camera;
    if (ctx.activeCamera !== cam) return false;
    cam.getWorldDirection(_dir);
    const f = this.okoyeFace;
    _to.set(f[0] - cam.position.x, f[1] - cam.position.y, f[2] - cam.position.z).normalize();
    return _dir.dot(_to) > 0.82;
  }
}
