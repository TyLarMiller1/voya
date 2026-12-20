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
import { DustMotes } from './flat/dustMotes';

/**
 * P.2 "Morning" (script.md P.2): the same flat at dawn, a cinematic in third person
 * (cutscenes.json p2_morning then p2_title; the scene builds the set and the actors and
 * answers the cutscenes' emits). Flat grey light through the windows, the candles burnt out,
 * the barricade shoved aside, the front door ajar. The closet door, still at its crack,
 * opens on a younger Mr. Okoye kneeling with his homemade rig; young Leah huddled with
 * her TV, who lifts her head to him (A_LeahYoung_HuddleLook, emit p2.look_up); three
 * lines; he looks past her at the empty flat, and the shot holds on the two dead TVs on the
 * living-room floor (the father's set fallen on its back, belts cut; the living-room set pulled
 * off its cabinet, its cord out of the wall: SM_Flat_ChestTV, SM_Flat_CRTDead, sets.json
 * flat_p2), both in one cold blue-grey shaft from the south-east window (scenes.json p2 light
 * `living_window`, a spot; glows `shaft_floor` / `shaft_air`; dust in it) against a dead,
 * warm-dark room. Black. The title. The text on black. Then the next scene in order.
 *
 * Two cutscenes: p2_morning (skippable) ends on the cut to black; p2_title (not skippable on a
 * first playthrough: the game's title and the eighteen-year jump are the bridge into Act 1,
 * script.md P.2) plays the cards from there, so a skip lands on the title, never past it.
 * Once the cards have been seen to their end in this browser (flat/seen.ts `p2.title`), a
 * replay (PLAY AGAIN, NEW GAME) may skip them too: the scene offers the same hold-Interact
 * skip (flat/holdSkip.ts) and calls CutsceneSystem.skip().
 *
 * Shots (p2_morning): the bedroom wide on the closet door out of black (fade in from 0.9 s:
 * P.1's black and the load come before it, and her hiss carries over all of it), a slow push
 * through dust turning in the window's light, the birds and the bathroom tap's drip under it;
 * from inside
 * the closet, Leah's eyes (her body hidden: the P.1 crack again), the door opening on Okoye in
 * the grey; his single, low enough to show the rig's top edge and straps; Leah from his side,
 * looking up, the set in her arms against her chest, screen out; his close; his look past her
 * down the hall; the held insert on the two dead sets in the shaft (cut on a drip).
 *
 * Sound: her TV hisses from P.1 on (adopted from P.1 over the black: flat/bridge.ts; a fresh
 * one when P.2 is entered on its own); the cut to black kills it and the birds: the static's
 * absence is the first thing heard. Under the title the room of a morning: a low bed
 * (amb.cine.bed, music bus) p2_title starts, the birds again far off and thin, a siren a long
 * way away; a title hit (sfx.cine.tone) lands on the logo; the bed fades out under the last card.
 *
 * Emits:
 *  - p2.setup (t 0): the scene starts black (it cuts the fade in enter()), the birds come up
 *    with the picture, the closet's left leaf at its crack, the tap starts dripping (game
 *    time: tuning dripFirst / dripEvery / dripJitter, scenes.json p2 sound `tap`, captioned once);
 *  - p2.door_open: the closet's left leaf swings open (1.3 s);
 *  - p2.look_up: young Leah lifts her head to him (crossfade: tuning lookUpFade);
 *  - p2.black: the hiss, the birds and the drip stop with the cut to black; the far birds and the
 *    siren of the title sequence come up under the cards (p2.title_room), and go with
 *    the last card (p2.title_end).
 * Faces: Okoye's key is the cold spill of Leah's set from the closet floor, under his chin
 * (tuning okoyeKey on the set's light while the camera is on him), with the grey window light from
 * the west; Leah's is the same set, from below, and the window.
 * Tuning (scenes.json p2 `tuning`, DT_SceneTuning): hiss, okoyeKey, lookUpFade, birdsIn, drip*, motes,
 * moteDrift, titleBirds, titleSiren, door*Open / closet*Open (the doors at their marks door_*,
 * FlatScene), closetCrack / closetOpen / closetOpenTime. The birds are scenes.json p2 sounds.birds.
 * Unreal: the Level Sequences p2_morning and p2_title (skippable once seen: a profile flag); the emits are event-track calls.
 */
/** Her hiss handed over from P.1 (flat/bridge.ts). */
const HISS_BRIDGE = 'flat.hiss';
/** The tap's drip intervals: a fixed sequence of offsets (x tuning dripJitter), never metronomic. */
const DRIP_SEQ = [0.3, -0.7, 0.9, -0.2, 0.55, -0.95, 0.1, 0.75, -0.45] as const;
/**
 * The set in her arms (relative to the midpoint of her hands): up against her chest, screen
 * out and tilted up to whoever kneels in front of her, so it covers her pyjama front.
 */
const TV_IN_ARMS = { dy: 0.065, dz: -0.08, tilt: -0.22 };
/** The set's light off its SOCKET_Light, in the set's frame (m): out from the screen, up. */
const TV_LIGHT_OUT = { out: 0.2, up: 0.05 };
const _dir = new THREE.Vector3();
const _to = new THREE.Vector3();
/**
 * The dawn arriving over the first shot (ART r10 #4): the bedroom window's key (scenes.json p2
 * light closet_window, west) starts low and cold and comes up and a little warmer over tuning
 * dawnRise s (dawnFrom to dawnTo of its power), raking across the closet doors (glow
 * closet_rake) and the carpet before them (closet_doorway), so "the sun's up" is seen before
 * it is said. DAWN_WARM is where its colour ends (a rendering constant: the light's own colour
 * in scenes.json is the cold start). Unreal: a Sequencer track on the light's intensity and
 * colour, and on the decals' opacity.
 */
const DAWN_WARM = new THREE.Color('#d6cdbd');

export default class P2Scene extends FlatScene {
  readonly assets = [
    ...FlatScene.KIT, ...this.setAssets('flat', 'flat_p2'),
    'model.prop.chair', 'model.prop.chair_cardigan', 'model.okoye_young', 'model.leah_young', 'model.prop.portable_tv', 'ui.logo',
    'model.flat.crt_dead', 'model.flat.arch_blanket', 'model.flat.door_splinters', 'sfx.p1.tv', 'sfx.p2.steps', 'sfx.p2.door', 'amb.p2.birds', 'amb.cine.bed', 'sfx.cine.tone',
    'sfx.siren.distant', 'sfx.drip',
  ];

  private okoye!: { obj: THREE.Object3D; takes: Takes };
  private leah!: { obj: THREE.Object3D; takes: Takes };
  private tv!: THREE.Object3D;
  private tvLight!: THREE.PointLight;
  /** The set's light (her face and Okoye's from below), base: scenes.json p2 light 'tv'. */
  private readonly tvPower = this.lightDef('tv').intensity;
  /** Okoye's face when he kneels in the closet doorway (world, m): scenes.json p2 mark `okoye_face` (the shot test's look-at point). */
  private readonly okoyeFace = this.mark('okoye_face').pos;
  /** The closet's hinge line (z of mark door_closet_l): a cutscene camera behind it is inside. */
  private readonly closetZ = this.mark('door_closet_l').pos[2];
  private readonly tune = {
    hiss: this.tuningValue('hiss', 0.03),
    okoyeKey: this.tuningValue('okoyeKey', 2.2),
    lookUpFade: this.tuningValue('lookUpFade', 1.2),
    birdsIn: this.tuningValue('birdsIn', 2.5),
    dripFirst: this.tuningValue('dripFirst', 1.6),
    dripEvery: this.tuningValue('dripEvery', 2.7),
    dripJitter: this.tuningValue('dripJitter', 0.8),
    motes: this.tuningValue('motes', 36),
    moteDrift: this.tuningValue('moteDrift', 0.035),
    titleBirds: this.tuningValue('titleBirds', 0.016),
    titleSiren: this.tuningValue('titleSiren', 0.014),
    closetCrack: this.tuningValue('closetCrack', 15),
    closetOpen: this.tuningValue('closetOpen', 96),
    closetOpenTime: this.tuningValue('closetOpenTime', 1.3),
    dawnRise: this.tuningValue('dawnRise', 10),
    dawnFrom: this.tuningValue('dawnFrom', 0.4),
    dawnTo: this.tuningValue('dawnTo', 1.2),
  };
  /** The bedroom window's key and the glows it lays (the dawn over the first shot). */
  private dawnLight: THREE.Light | null = null;
  private dawnPower = 0;
  private readonly dawnCold = new THREE.Color();
  private dawnGlows: { mat: THREE.MeshLambertMaterial; base: number }[] = [];
  /** Seconds into the dawn's rise (< 0: not rising). */
  private dawnT = -1;
  /** Seconds to the next drip (< 0: not dripping); drips so far. */
  private dripIn = -1;
  private drips = 0;
  /** Dust in the light (flat/dustMotes.ts). */
  private motes: DustMotes | null = null;
  private hiss: AudioHandle | null = null;
  private birds: AudioHandle | null = null;
  private titleBirds: AudioHandle | null = null;
  private titleSiren: AudioHandle | null = null;
  /** P.1's hiss, taken over in enter() (played with persist: this scene stops it). */
  private bridged: AudioHandle | null = null;
  /** The set's light on Okoye's singles (tuning okoyeKey), eased. */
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
    // the bookcase toppled forward off the door, on its face over its books (scenes.json p2 mark
    // bookcase_toppled: where it lies and its yaw; pitched 90 deg forward about its own X, which a
    // set row's yaw cannot say, so it is placed here)
    const bm = this.mark('bookcase_toppled');
    const bc = this.addModel('model.flat.bookcase', bm.pos, bm.yaw);
    bc.rotation.set(-Math.PI / 2, THREE.MathUtils.degToRad(bm.yaw), 0, 'YXZ');
    // the sofa and the armchair shoved round, the coffee table; the two dead TVs on the floor: the
    // father's set fallen on its back in the hall, belts cut, the dead glass up in the grey from
    // the parents' open door, and the living-room set pulled off its cabinet onto the boards, its
    // cord out of the wall (sets.json flat_p2)
    this.placeSet('flat_p2');
    // her door as P.1's burst left it: thrown past open (tuning doorLeahOpen), hanging off its torn
    // top hinge (doorLeahLean, the slab tipped about its own line), the latch jamb split
    // (SM_Flat_DoorSplinters at mark door_splinters)
    const leah = this.doors.leah;
    leah.pivot.rotation.order = 'YXZ';
    leah.pivot.rotation.x = THREE.MathUtils.degToRad(this.tuningValue('doorLeahLean', 4));
    const sp = this.mark('door_splinters');
    this.addModel('model.flat.door_splinters', sp.pos, sp.yaw);
    // the night's blackout, still dragged aside to the arch's jamb where her mother left it (P.1)
    this.addArchBlanket('arch_blanket', 1);
    // the candles, burnt to nothing (the barricade stub went with the coffee table it stood on)
    for (const id of Object.keys(this.candleDefs)) if (id !== 'barricade') this.candle(id, false);
    // dawn light: the bedroom window (west) keys the closet doorway; the living room's from the
    // south; the parents' room's window through their open door lays a grey pool in the hall
    const lights = this.addLights(this.def.lights, { only: ['closet_window', 'living_window', 'hall_door'] });
    this.dawnLight = lights.get('closet_window') ?? null;
    if (this.dawnLight) {
      this.dawnPower = this.dawnLight.intensity;
      this.dawnCold.copy(this.dawnLight.color);
    }
    // and the window's grey falls in the closet doorway, a faint pool on the bedroom carpet
    // (scenes.json p2 glows)
    // and the south-east window's cold shaft on the dead sets: its pool on the boards, the beam
    // itself in the dust (shaft_floor / shaft_air)
    // and the dawn's rake across the closet doors (closet_rake), up with the light
    for (const id of ['hall_door', 'closet_doorway', 'closet_rake', 'shaft_floor', 'shaft_air']) {
      const g = glowDef(this.def.glows, id);
      const mat = this.own(createGlowMaterial(g.color, g.opacity, false, g.falloff ?? 'radial'));
      this.decals(mat, glowQuads(g));
      if (id === 'closet_doorway' || id === 'closet_rake') this.dawnGlows.push({ mat, base: g.opacity });
    }
    // dust turning in the light: across the bedroom between the window and the closet (the first
    // shot's push goes through it) and in the shaft over the dead sets (scenes.json p2 `dust`,
    // DT_DustVolumes)
    this.motes = new DustMotes(this.tune.motes, Object.values(this.def.dust ?? {}), this.tune.moteDrift, '#d4dce4', 0.55, (m) => this.own(m));
    this.ownGeometry(this.motes.mesh, this.motes.mesh.geometry);
    this.scene.add(this.motes.mesh);
  }

  private buildCast(): void {
    const ctx = this.ctx;
    this.okoye = this.addCast('model.okoye_young', this.mark('okoye_young').pos, this.mark('okoye_young').yaw, 'A_OkoyeYoung_Kneel', 'okoye', 1);
    this.okoye.obj.visible = false;
    this.leah = this.addCast('model.leah_young', this.mark('young_leah').pos, this.mark('young_leah').yaw, 'A_LeahYoung_Huddle', 'youngleah', 3);
    // (the door of her parents' room stands open, the way the thing went: tuning doorParentsOpen;
    // its grey falls in the hall)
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
    } else {
      // no hand bones (a placeholder body): in her lap on her mark
      const lp = this.mark('young_leah').pos;
      this.tv.position.set(lp[0], 0.36, lp[2] + TV_IN_ARMS.dz);
    }
    this.tv.rotation.set(TV_IN_ARMS.tilt, 0, 0);
    // the light goes into the scene where the socket put it (the set never moves): the door shot
    // hides the set, and a light hidden with it would leave the render list, change the light
    // count and recompile every lit program on the cut (12 links in full view); its intensity
    // goes to zero there instead (update)
    this.tv.updateMatrixWorld(true);
    this.scene.attach(this.tvLight);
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
      this.hiss = this.bridged ?? ctx.audio.play('sfx.p1.tv', { loop: true, volume: this.tune.hiss, offset: 2.7, noCaption: true });
      this.bridged = null;
      this.hiss.setVolume(this.tune.hiss, 1.5);
      // the birds outside her window (scenes.json p2 sounds.birds), up with the picture
      this.birds = this.playSound('birds', { fadeIn: this.tune.birdsIn });
      this.swingDoor(this.doors.closetL, this.tune.closetCrack, 0);
      this.dripIn = this.tune.dripFirst;
      this.drips = 0;
      this.dawnT = 0;
      this.setDawn(0);
    } else if (name === 'p2.door_open') {
      this.swingDoor(this.doors.closetL, this.tune.closetOpen, this.tune.closetOpenTime);
    } else if (name === 'p2.look_up') {
      this.leah.takes.play('A_LeahYoung_HuddleLook', this.tune.lookUpFade);
    } else if (name === 'p2.black') {
      this.hiss?.stop(0.02);
      this.birds?.stop(0.02);
      this.hiss = this.birds = null;
      this.dripIn = -1;
    } else if (name === 'p2.title_room') {
      // the morning outside, over the black: far, thin birds and a siren a long way off
      this.titleBirds = ctx.audio.play('amb.p2.birds', { loop: true, volume: 0, noCaption: true, rate: 0.92 });
      this.titleBirds.setVolume(this.tune.titleBirds, 4);
      this.titleSiren = ctx.audio.play('sfx.siren.distant', { loop: true, volume: 0, noCaption: true, offset: 0.7 });
      this.titleSiren.setVolume(this.tune.titleSiren, 6);
    } else if (name === 'p2.title_end') {
      this.titleBirds?.stop(3);
      this.titleSiren?.stop(3);
      this.titleBirds = this.titleSiren = null;
    }
  }

  update(dt: number, ctx: GameContext): void {
    this.updateSet(dt, ctx);
    if (this.skipper.update(dt) && ctx.cutscenes.playing === 'p2_title') ctx.cutscenes.skip();
    this.motes?.update(dt);
    if (this.dawnT >= 0) {
      this.dawnT += dt;
      const u = Math.min(1, this.dawnT / this.tune.dawnRise);
      this.setDawn(u * u * (3 - 2 * u));
      if (u >= 1) this.dawnT = -1;
    }
    // the bathroom tap, on game time (frozen with the pause); the first drip is captioned
    if (this.dripIn >= 0 && (this.dripIn -= dt) < 0) {
      this.playSound('tap', { noCaption: this.drips > 0, rate: 0.9 + 0.04 * (this.drips % 5) });
      this.dripIn = Math.max(0.6, this.tune.dripEvery + DRIP_SEQ[this.drips % DRIP_SEQ.length] * this.tune.dripJitter);
      this.drips++;
    }
    // on Okoye's singles the set is his key from below (a motivated face light, eased in)
    const on = ctx.cutscenes.playing === 'p2_morning' && this.okoye.obj.visible && this.leah.obj.visible && this.shotOnOkoye(ctx);
    // the door shot (okoye_in, from the back of the closet, over where she huddles): her set is out
    // of the shot with her, and its light with it, so the leaf swings open dark and Okoye is a
    // silhouette against the grey dawn in the gap, only his suit's screen alight; the cut
    // to his single brings her, the set and its key back together
    const doorShot = ctx.cutscenes.playing === 'p2_morning' && ctx.activeCamera === ctx.cutscenes.camera &&
      ctx.cutscenes.camera.position.z < this.closetZ && !this.leah.obj.visible;
    this.tv.visible = !doorShot;
    this.key += ((on ? this.tune.okoyeKey : 1) - this.key) * Math.min(1, dt * 4);
    this.tvLight.intensity = doorShot ? 0 : this.tvPower * this.key * (0.85 + 0.6 * (this.flicker() - 0.82));
  }

  /** The dawn at `k` (0 first light .. 1 up): the window key's power and warmth, the rake's opacity. */
  private setDawn(k: number): void {
    const l = this.dawnLight;
    if (l) {
      l.intensity = this.dawnPower * (this.tune.dawnFrom + (this.tune.dawnTo - this.tune.dawnFrom) * k);
      l.color.copy(this.dawnCold).lerp(DAWN_WARM, k * 0.6);
    }
    for (let i = 0; i < this.dawnGlows.length; i++) {
      const g = this.dawnGlows[i];
      g.mat.opacity = g.base * (0.3 + 0.7 * k);
    }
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
