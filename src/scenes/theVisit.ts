import * as THREE from 'three';
import { BaseScene } from '../core/BaseScene';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import type { BakeEmitterDef, LightDef } from '../data/schema';
import { createPS1Material } from '../rendering/ps1Material';
import { bakeEmitters } from '../rendering/lighting';
import { bakeCharacterLight } from './shared/characterLight';
import { rotateBoneWorld } from './peterHome/family';
import { SUIT_ASSETS } from '../suit/SuitOverlay';

/**
 * Scene 2.1 "The Visit" (script.md 2.1): Peter's home by day, after. The living room too quiet:
 * Dana on the couch, the kids in their room behind the closed door, a Halcyon Rep across from
 * her on a chair brought in from the table, in a spotless grey suit, his screen a soft, even white.
 *
 * Set: the SM_PH_ kit of 1.4 (sets.json peter_home), with the `visit` variant's row (the Rep's
 * chair, `rep_chair`); both outside doors shut (static: addModel at their marks, colliders from
 * their own bounds). The light is the day's flat grey: only the living-room window's real light
 * (tuning `windowLight`) and its bake emitters (`window_*`, at `bakeWindow`); the shades, the lamp
 * and the TV are dark, their emit slots dull. The grade drains `desaturate` of the colour.
 *
 * Flow:
 *  1. `2_1_open` (cutscenes.json): over black the card "The Visit"; the room from the TV's corner
 *     (the Rep's back, Dana's face) on his condolence (2_1_010); over his shoulder onto Dana on
 *     "He kept it clean." (020); his single on "He did everything right." (030); glide into her eyes.
 *  2. First person, her feet held (`2_1:visit`, her look free within a soft limit): `2_1_offer`.
 *     The offer (040) is the choice point (dialogue.json choices, DialogueSystem): Stay quiet /
 *     Push back / Push back hard, timed (`choiceTimeout`, the default Stay quiet). Push back plays
 *     "Where is he?" and his "Recovery teams handle that." (050, 080); Push back hard the whole
 *     confrontation (050-080: 060 and 070 carry `if: 2_1_pushed_hard`) and sets the flag 2.4 reads
 *     (`2_1_pushed_hard`: "You've been asking a lot of questions."); Stay quiet goes straight to
 *     "You should turn that up, Ms. —" (090). Then "I'm good." / "Of course. Stay bright."
 *  3. His look stays on her for `endHold` s, the house fades, and on (`advance`).
 *
 * Acting: both are seated on their marks (scenes.json 2_1 `cast`: A_Dana_SitCouch, apron off;
 * A_HalcyonRep_SitStep), lit by the window (characterLights `dana_window`, `rep_window`), lips on
 * their lines (registerSpeaker). Their heads turn to whoever speaks (`headTurnRate`, at most
 * `headMaxDeg` off the body): the Rep looks at Dana until Leah speaks, then at her eyes; on
 * "You should turn that up" his look drops `eyeDrop` m to her chest screen (her suit is on and
 * dim: scenes.json 2_1 `suit`); Dana's look goes down to her hands while he makes the offer
 * (`danaDownDeg`). The hall clock ticks under it all (`clockPeriod`).
 *
 * The scare (script.md Scare map, 2.1: "For one frame, his static shows Leah's face"; dread, not
 * a jump): scares.json `2_1_rep_face` (screenFlash) on his perfect smile: `faceAt` s into
 * "Recovery teams handle that." (2_1_080, the smiling line) or, if she never pushed back, into
 * "Of course. Stay bright." (2_1_110), the first moment in the next `faceWindow` s his chest
 * screen is within `faceViewDeg` of her view, his even white is her own face looking back for
 * a few frames (`hold`; tex.screen.face, art/ui/build_screen_frames.py; REDUCE FLASHING: held a
 * little longer and dimmer). Nobody reacts. Missed on 080 (looking away), 110 tries again.
 *
 * Unreal: L_PeterHome with the day-after lighting scenario; the open is a Level Sequence, the
 * talk a dialogue-subsystem sequence with a UMG choice widget (DT_DialogueChoices); the head
 * turns an Anim Blueprint look-at on `head` driven by the dialogue's speaker.
 */

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _rot = new THREE.Vector3();
/** scares.json: his screen shows her face for a frame (2.1's dread beat). */
const FACE_SCARE = '2_1_rep_face';
/** The Rep's chest screen below his head bone (m): where the face beat checks her view. */
const CHEST_DROP = 0.38;

/** What a head looks at. */
const enum Look {
  Rep,
  Dana,
  LeahEye,
  LeahChest,
  Down,
}

/** A seated person whose head follows the talk (allocation-free per frame). */
class Sitter {
  readonly obj: THREE.Object3D;
  readonly head: THREE.Object3D | null;
  readonly bodyYaw: number;
  look: Look = Look.Rep;
  yaw = 0;
  pitch = 0;
  constructor(obj: THREE.Object3D, bodyYawDeg: number) {
    this.obj = obj;
    this.head = obj.getObjectByName('head') ?? null;
    this.bodyYaw = THREE.MathUtils.degToRad(bodyYawDeg);
  }
}

const TUNE = {
  faceAt: 1.1,
  faceWindow: 3,
  faceViewDeg: 24,
  windowLight: 11,
  bakeWindow: 1.15,
  headTurnRate: 2.6,
  headMaxDeg: 55,
  eyeDrop: 0.42,
  danaDownDeg: 14,
  endHold: 2.4,
  clockPeriod: 1.0,
  desaturate: 0.18,
};
type TuneKey = keyof typeof TUNE;

export default class TheVisit extends BaseScene {
  readonly assets = [
    ...this.setAssets('peter_home'), 'model.peterhome.door_front', 'model.peterhome.door_back',
    'model.dana', 'model.halcyon_rep', 'model.arms.leah',
    'amb.1_4.street', 'amb.1_4.fridge_hum', 'amb.1_4.tv', 'sfx.shop.clock', 'sfx.shop.clock.tock',
    'sfx.cine.tone', 'sfx.voice.murmur', 'sfx.footstep.wood', 'ui.interact', 'tex.screen.face',
    ...SUIT_ASSETS,
  ];

  /** Where the talk is: the open, the conversation, the end (read by the smoke test). */
  stage: 'open' | 'talk' | 'end' = 'open';
  /** True once 2_1_offer has played to its end (read by the smoke test). */
  offerDone = false;
  /** The scene time his screen showed her face (scare 2_1_rep_face), -1 not yet (read by the smoke test). */
  faceAt = -1;

  private readonly n = {} as Record<TuneKey, number>;
  private windowBake: readonly BakeEmitterDef[] = [];
  private dana!: Sitter;
  private rep!: Sitter;
  private leahSpoke = false;
  private beds: AudioHandle[] = [];
  private clockAt = new THREE.Vector3();
  private clockVolume = 0.3;
  private clockT = 0;
  private clockTock = false;
  private t = 0;
  /** The face beat's window on the current smiling line, scene time (s); -1 none open. */
  private faceFrom = -1;
  private faceUntil = -1;
  private screen: THREE.Mesh | null = null;
  private picture: { image: THREE.Mesh; material: THREE.MeshLambertMaterial } | null = null;

  constructor(ctx: GameContext) {
    super('2_1', ctx);
  }

  protected override prelight(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
    if (z < -3.2 || x < -3.95 || x > 3.95) {
      // outdoors (the yard and the city through the windows): the overcast, no warm spill
      const sky = 0.3 + 0.22 * Math.max(0, ny) + 0.06 * Math.max(0, -nz);
      return out.set(0.4 * sky, 0.43 * sky, 0.47 * sky);
    }
    // indoors: a faint cold bounce, more up high; then only the windows' grey
    const hi = Math.min(1, Math.max(0, y / 2.5));
    out.set(0.022 + 0.014 * hi, 0.024 + 0.015 * hi, 0.027 + 0.017 * hi);
    return bakeEmitters(this.windowBake, x, y, z, nx, ny, nz, out, this.n.bakeWindow);
  }

  async load(ctx: GameContext): Promise<void> {
    for (const k of Object.keys(TUNE) as TuneKey[]) this.n[k] = this.tuningValue(k, TUNE[k]);
    // the day: only the windows bake in (the shades, the lamp and the set are off)
    this.windowBake = this.setBake('peter_home').filter((e) => !!e.id && e.id.startsWith('window_'));
    const own = <T extends THREE.Material>(m: T): T => this.own(m);
    const sky = own(createPS1Material({ color: '#000000', emissive: '#b4bcc2' }));
    const dead = own(createPS1Material({ color: '#000000', emissive: '#2e2a26', noSnap: true }));
    const tv = own(createPS1Material({ color: '#000000', emissive: '#0c1012' }));
    this.placeSet('peter_home', { variant: 'visit', emit: { tv, shade: dead, sky, bulb: dead } });
    // both outside doors shut (1.4 swings them; here they stay): their own bounds are their colliders
    for (const name of ['door_front', 'door_back']) {
      const m = this.mark(name);
      const door = this.addModel(m.def?.model ?? '', m.pos, m.yaw, { collide: true, name });
      door.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && o.name.startsWith('emit_')) (o as THREE.Mesh).material = sky;
      });
    }
    // the light: the window's grey alone (never toggled: the others sit at 0)
    const defs = this.setLights('peter_home') ?? [];
    const day: LightDef[] = defs.map((d) => ({ ...d, intensity: d.id === 'window' ? this.n.windowLight : 0 }));
    this.addLights(day);

    this.dana = this.seat('dana');
    this.rep = this.seat('rep');
    // Dana out of the kitchen: no apron
    this.dana.obj.traverse((o) => {
      if (o.name === 'apron') o.visible = false;
    });
    // the Rep's screen: a soft, even white of this scene's own (no static, no shimmer)
    const scr = this.castMember('rep')?.screen;
    const white = own(createPS1Material({ color: '#000000', emissive: scr?.tint ?? '#dfe6e4' }));
    white.emissiveIntensity = scr?.gain ?? 0.6;
    this.rep.obj.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (m.name === 'screen_front' || m.name === 'screen_back')) m.material = white;
      if (m.isMesh && m.name === 'screen_front') this.screen = m;
    });
    // the beat's picture: her face, on a copy of his front screen (hidden until the scare)
    if (this.screen) this.picture = this.screenPicture(this.screen, ctx.assets.getTexture('tex.screen.face'), (scr?.gain ?? 0.6) * 1.15, scr?.tint ?? '#dfe6e4');

    const clock = this.soundAt('clock');
    this.clockAt.set(clock.pos[0], clock.pos[1], clock.pos[2]);
    this.clockVolume = clock.volume ?? 0.3;
    this.flushProps();
  }

  /** A cast member seated on their mark in their take, lit, with lips on their lines. */
  private seat(id: 'dana' | 'rep'): Sitter {
    const c = this.castMember(id);
    const m = this.mark(c?.mark ?? id);
    const obj = this.addModel(c?.model ?? 'model.peter', m.pos, m.yaw, { name: id });
    if (c?.light) bakeCharacterLight(obj, this.characterLight(c.light), (mesh, g) => this.ownGeometry(mesh, g), (mat) => this.own(mat));
    this.playIdle(obj, c?.takes?.base || undefined);
    this.registerSpeaker(id, obj, c?.seed ?? 0);
    return new Sitter(obj, m.yaw);
  }

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    ctx.fade.cut(1);
    this.stage = 'open';
    this.offerDone = false;
    this.leahSpoke = false;
    // a fresh visit: no choice made yet (2.4 reads these)
    ctx.flags.set('2_1_pushed', false);
    ctx.flags.set('2_1_pushed_hard', false);
    ctx.flags.set('2_1_push', 0);
    this.dana.look = Look.Rep;
    this.rep.look = Look.Dana;
    this.dana.yaw = this.dana.pitch = this.rep.yaw = this.rep.pitch = 0;
    this.t = 0;
    this.faceAt = this.faceFrom = this.faceUntil = -1;
    if (this.screen && this.picture) ctx.scares.target('2_1_rep_screen', { image: this.picture.image, hide: [this.screen], materials: [this.picture.material] });
    this.on('scare:start', ({ id }) => {
      if (id === FACE_SCARE) this.faceAt = this.t;
    });
    ctx.renderer.desaturate = Math.min(1, ctx.renderer.desaturate + this.n.desaturate);
    // she stands where she came in, by the armchair; she does not walk about while he talks
    ctx.input.lock('2_1:visit', { move: true });
    ctx.player.lookLimit = { yaw: ctx.player.yaw, yawRange: THREE.MathUtils.degToRad(100), pitchMin: -0.7, pitchMax: 0.45, soft: 0.25 };

    const audio = ctx.audio;
    audio.setRoomTone(0, 0);
    audio.setRoomTone(1, 3);
    this.beds = [
      this.playSound('street', { noCaption: true, fadeIn: 3 }),
      this.playSound('fridge', { noCaption: true, offset: Math.random() * 2, fadeIn: 3 }),
      this.playSound('kids_tv', { noCaption: true, fadeIn: 4 }),
    ];
    this.clockT = 0;

    this.on('dialogue:line', ({ id }) => this.onLine(id));
    void this.visit(ctx);
  }

  private async visit(ctx: GameContext): Promise<void> {
    const played = await ctx.cutscenes.play('2_1_open');
    if (!this.alive || !played) return;
    this.stage = 'talk';
    await ctx.dialogue.play('2_1_offer');
    if (!this.alive) return;
    this.offerDone = true;
    this.stage = 'end';
    if (!(await this.wait(this.n.endHold))) return;
    for (const b of this.beds) b.setVolume(0, 1.4);
    void this.advance();
  }

  /** Who looks where as a line starts (the speaker is the id's last part). */
  private onLine(id: string): void {
    const who = id.slice(id.lastIndexOf('_') + 1);
    if (who === 'leah') {
      this.leahSpoke = true;
      this.rep.look = Look.LeahEye;
      this.dana.look = Look.LeahEye;
    } else if (who === 'dana') {
      this.rep.look = Look.Dana;
      this.dana.look = Look.Rep;
    } else if (who === 'rep') {
      // his perfect smile: her face on his screen for a frame (the first smiling line she sees it on)
      if ((id === '2_1_080_rep' || id === '2_1_110_rep') && !this.ctx.scares.played(FACE_SCARE)) {
        this.faceFrom = this.t + this.n.faceAt;
        this.faceUntil = this.faceFrom + this.n.faceWindow;
      }
      // his eyes drop to her dim screen on "You should turn that up"
      this.rep.look = id === '2_1_090_rep' ? Look.LeahChest : this.leahSpoke ? Look.LeahEye : Look.Dana;
      // the offer: Dana cannot look at him
      this.dana.look = id === '2_1_040_rep' ? Look.Down : this.leahSpoke ? Look.LeahEye : Look.Rep;
    }
  }

  update(dt: number, ctx: GameContext): void {
    this.t += dt;
    if (this.faceFrom >= 0 && this.t >= this.faceFrom) {
      if (this.t > this.faceUntil || ctx.scares.played(FACE_SCARE)) this.faceFrom = -1;
      else if (this.screenInView(ctx)) {
        this.faceFrom = -1;
        void ctx.scares.play(FACE_SCARE);
      }
    }
    // the hall clock: tick, tock, once a second
    this.clockT += dt;
    if (this.clockT >= this.n.clockPeriod) {
      this.clockT -= this.n.clockPeriod;
      this.clockTock = !this.clockTock;
      ctx.audio.play(this.clockTock ? 'sfx.shop.clock.tock' : 'sfx.shop.clock', { volume: this.clockVolume, position: this.clockAt, refDistance: 1.2, noCaption: true });
    }
  }

  override updateAnimations(dt: number): void {
    super.updateAnimations(dt);
    const k = 1 - Math.exp(-this.n.headTurnRate * dt);
    this.aim(this.rep, k);
    this.aim(this.dana, k);
  }

  /** Ease a head toward its look and lay it over the take (the head is keyed every frame). */
  private aim(p: Sitter, k: number): void {
    const head = p.head;
    if (!head) return;
    head.getWorldPosition(_v);
    let down = 0;
    switch (p.look) {
      case Look.Rep:
        this.headOf(this.rep, _w);
        break;
      case Look.Dana:
        this.headOf(this.dana, _w);
        break;
      case Look.LeahEye:
      case Look.LeahChest:
        this.ctx.player.camera.getWorldPosition(_w);
        if (p.look === Look.LeahChest) _w.y -= this.n.eyeDrop;
        break;
      case Look.Down:
        _w.set(_v.x + Math.sin(p.bodyYaw), _v.y, _v.z + Math.cos(p.bodyYaw));
        down = THREE.MathUtils.degToRad(this.n.danaDownDeg);
        break;
    }
    const dx = _w.x - _v.x;
    const dy = _w.y - _v.y;
    const dz = _w.z - _v.z;
    let yaw = Math.atan2(dx, dz) - p.bodyYaw;
    yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    const max = THREE.MathUtils.degToRad(this.n.headMaxDeg);
    yaw = yaw < -max ? -max : yaw > max ? max : yaw;
    const pitch = Math.atan2(dy, Math.sqrt(dx * dx + dz * dz)) - down;
    p.yaw += (yaw - p.yaw) * k;
    p.pitch += (pitch - p.pitch) * k;
    rotateBoneWorld(head, _rot.set(0, p.yaw, 0));
    const a = p.bodyYaw + p.yaw;
    rotateBoneWorld(head, _rot.set(-Math.cos(a) * p.pitch, 0, Math.sin(a) * p.pitch));
  }

  /** Is the Rep's chest screen within `faceViewDeg` of her view, through her own eyes? */
  private screenInView(ctx: GameContext): boolean {
    if (ctx.activeCamera !== ctx.player.camera) return false;
    this.headOf(this.rep, _w);
    _w.y -= CHEST_DROP;
    const cam = ctx.player.camera;
    cam.getWorldPosition(_v);
    _w.sub(_v);
    const d = _w.length();
    if (d < 1e-3) return false;
    cam.getWorldDirection(_v);
    return _w.dot(_v) / d >= Math.cos(THREE.MathUtils.degToRad(this.n.faceViewDeg));
  }

  /** A sitter's head in the world (its mark when it has no head bone). */
  private headOf(p: Sitter, out: THREE.Vector3): THREE.Vector3 {
    if (p.head) return p.head.getWorldPosition(out);
    return out.copy(p.obj.position).setY(p.obj.position.y + 1.2);
  }

  exit(ctx: GameContext): void {
    ctx.input.unlock('2_1:visit');
  }
}
