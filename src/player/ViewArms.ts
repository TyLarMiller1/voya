import * as THREE from 'three';
import type { GameContext } from '../core/Game';
import type { InteractableDef, Vec3Tuple } from '../data/schema';
import { createPS1Material } from '../rendering/ps1Material';
import type { PS1Renderer } from '../rendering/Renderer';

/**
 * ViewArms: Leah's first-person arms (art/build_fp_arms.py: SK_LeahArms, SK_LeahYoungArms),
 * the hands the player sees in her own view: young Leah hugging the small TV in P.1, the
 * locks, the chain, the photo and the suit in 1.1, the suit unit and the phone in 1.2.
 *
 * API (ctx.player.arms):
 *  - show(rig, { camera? }): the rig on the player camera (or a scene's own point-of-view
 *    camera: 1.2's bench shot, 1.1's leave cutscene), idling out of view.
 *  - hide(): out of view at once (held props go back where they came from).
 *  - play(take, { target?, align?, attach?, then?, onReach? }): one take as a montage,
 *    cross-faded in; resolves true at its end, false when stopped (another take, hide, scene exit).
 *    `target` aims the take at a world point (the arms turn and lean in so the take's
 *    contact, TAKE_MARKS, lands on it); `align` (gameplay) also turns Leah's view to it and
 *    steps her in when it is out of reach, input locked as `arms` meanwhile; `attach` takes
 *    a scene object into the hands at the Grab mark (it glides into the socket);
 *    `onReach` runs at the Reach mark (the hand arrives: the use's sound and actions).
 *  - use(def, run): an interactable with `arms` (scenes.json) played as above; `run` (its
 *    sound and actions) waits for the hand. False when the arms cannot play it (no rig shown
 *    or the rig lacks the take): the caller runs it at once.
 *  - attach(obj, socket) / detach(obj) / socket(name) / holdOnGrab(obj, socket, release).
 *
 * Drawing: the rig lives in a scene of its own (`overlay`), drawn by PS1Renderer after the
 * world into the same 320x240 target with the depth cleared, so the arms and what they hold
 * never clip into a wall or a door and still go through the PS1 pass (snap, dither, 15-bit).
 * The overlay copies the world's lights each frame (its ambient, hemisphere and directional
 * light, the OVERLAY_POINTS (3) nearest point lights and the nearest spot: at most four
 * positional lights, the scenes' own budget) and its fog, so the hands sit in the
 * room's light. Hidden whenever the frame is not drawn from the camera they ride on (every
 * third-person cutscene shot). PS1 materials (AssetManager converts the GLB), vertex snap.
 *
 * Feel: the rig sits on the camera at the rig's view point (VIEW: the eye, a few cm in
 * front of it), so the head bob, roll and breath of PlayerController already carry it;
 * on top it lags the look a touch (a spring on the yaw/pitch rate), counter-sways on the
 * footstep phase and rises with each breath. Every motion scales with Settings
 * cameraMotion (0 = none). Allocation-free per frame: scratch objects, indexed loops.
 *
 * Unreal: a first-person arms Skeletal Mesh (SK_LeahArms / SK_LeahYoungArms, Mannequin arm
 * and finger bones) attached to the camera component at VIEW, its own lighting channel or
 * a "first person" depth-range material (UE5's First Person Rendering) for the no-clip draw;
 * each take an Anim Montage with Anim Notifies Reach / Grab / Release (TAKE_MARKS), the
 * held prop attached to the hand_r socket (SOCKET_Hold / SOCKET_Suit / SOCKET_Screen, from
 * the build's printout); `target` / `align` are a motion-warping target and a control
 * rotation interp to it; the interactable's `arms` column (DT_Interactables.Arms) is its
 * use montage.
 */

export type ArmsRig = 'leah' | 'young';

/**
 * A scene's carry for the rig (show's `carry`): the whole rig (hands and what they hold) moved
 * off its authored view point, camera space (m: +x right, +y up, -z ahead), and turned (radians:
 * `pitch` + tips the top toward the eye, `yaw` + turns it left). P.1 carries the set low and a
 * little right, a bottom-of-frame presence (ART r6 #8). Unreal: an additive offset on the arms
 * component's relative transform.
 */
export interface ArmsCarry {
  offset: readonly [number, number, number];
  pitch: number;
  yaw: number;
}

interface RigDef {
  asset: string;
  idle: string;
  /** The camera's point in the rig's glTF frame (Y up, the rig facing +Z): her eye, `camBack` behind it. */
  view: Vec3Tuple;
  /** How far behind the authoring eye the camera sits (art/build_fp_arms.py cam_back), metres. */
  camBack: number;
}

export const ARMS_RIGS: Record<ArmsRig, RigDef> = {
  leah: { asset: 'model.arms.leah', idle: 'A_LeahArms_Idle', view: [0, 1.58, 0.04], camBack: 0.04 },
  young: { asset: 'model.arms.leah_young', idle: 'A_LeahYoungArms_Idle', view: [0, 1.17, 0.005], camBack: 0.06 },
};

interface TakeMarks {
  /** Seconds: the hand arrives (onReach), the prop is taken (attach), the hand lets go. */
  reach?: number;
  grab?: number;
  release?: number;
  /**
   * Seconds: the aim on the target eases out over [aimOut, aimOutEnd] instead of after
   * `release` (a take that takes a prop and then holds it to the eye, in the eye's own frame:
   * 1.1's suit). Unreal: Anim Notifies AimOut / AimOutEnd (the motion-warp window's end).
   */
  aimOut?: number;
  aimOutEnd?: number;
  /** Where the take touches its target at `reach`, in the eye frame (x right, forward, up; metres): the build's printout. */
  contact?: Vec3Tuple;
  /** Optional rig meshes the take shows (hidden otherwise). */
  parts?: readonly string[];
  loop?: boolean;
}

/** Per take (art/build_fp_arms.py prints them: marks and contacts). Unreal: the montages' Anim Notifies. */
export const TAKE_MARKS: Record<string, TakeMarks> = {
  A_LeahArms_TurnLock: { reach: 0.62, release: 1.4, contact: [-0.041, 0.437, -0.007] },
  A_LeahArms_PullChain: { reach: 0.62, release: 1.5, contact: [-0.024, 0.414, -0.004] },
  A_LeahArms_TouchFrame: { reach: 0.72, release: 1.7, contact: [0.038, 0.457, -0.038] },
  A_LeahArms_TakeSuit: { reach: 0.78, grab: 0.8, aimOut: 1.0, aimOutEnd: 1.7, release: 2.75, contact: [0, 0.4, -0.06] },
  A_LeahArms_PhoneRead: { reach: 0.68, release: 3.6, parts: ['phone', 'phone_screen'] },
  A_LeahArms_TakeScreen: { reach: 0.72, grab: 0.74, release: 2.45, contact: [0, 0.36, -0.13] },
  A_LeahArms_Idle: { loop: true },
  A_LeahYoungArms_Idle: { loop: true },
  A_LeahYoungArms_HoldTV: { loop: true },
};

/** Optional parts of the rigs: hidden unless the playing take lists them. */
const PARTS = ['phone', 'phone_screen'];
/** The arms lean in toward a target by at most this (m; the shoulder stays under the frame's lower edge). */
const PUSH_MAX = 0.32;
const PULL_MAX = 0.1;
/** align: she steps in when her eye is farther than this from the target (horizontally), to STEP_TO. */
const STEP_FROM = 0.78;
const STEP_TO = 0.66;
/** Cross-fade into a take, and back out to the idle (s). */
const FADE_IN = 0.18;
/** A grabbed prop glides from where it was into the socket (s). */
const GRAB_BLEND = 0.22;

interface ArmsPlayEvent {
  take: string;
  pos?: unknown;
  from?: unknown;
  fade?: unknown;
  then?: unknown;
}

export interface ArmsAttach {
  object: THREE.Object3D;
  /** A socket of the rig (an empty under hand_r): SOCKET_Hold, SOCKET_Suit, SOCKET_Screen. */
  socket: string;
  /** At the take's end (or hide): 'hide' it where it came from, 'restore' it there visible, 'keep' it in hand (default for attach()). */
  release?: 'hide' | 'restore' | 'keep';
  blend?: number;
}

export interface ArmsPlayOptions {
  target?: THREE.Vector3 | Vec3Tuple;
  align?: boolean;
  attach?: ArmsAttach;
  /** After a one-shot take: 'hide' (default) the arms, 'idle' their idle, or a take to loop. */
  then?: 'hide' | 'idle' | string;
  onReach?: () => void;
  /** Start this far into the take (s). */
  from?: number;
  /** Cross-fade from what plays (s; default FADE_IN). */
  fade?: number;
}

interface Held {
  obj: THREE.Object3D;
  socket: THREE.Object3D;
  parent: THREE.Object3D | null;
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  scale: THREE.Vector3;
  fromPos: THREE.Vector3;
  fromQuat: THREE.Quaternion;
  fromScale: THREE.Vector3;
  t: number;
  blend: number;
  release: 'hide' | 'restore' | 'keep';
  wasVisible: boolean;
}

const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _c = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _qi = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _one = new THREE.Vector3(1, 1, 1);

function smooth01(a: number, b: number, x: number): number {
  if (b <= a) return x >= b ? 1 : 0;
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
}

function damp(cur: number, to: number, rate: number, dt: number): number {
  return to + (cur - to) * Math.exp(-rate * dt);
}

export class ViewArms {
  /** Drawn after the world by PS1Renderer (overlay pass). */
  readonly overlay = new THREE.Scene();
  private readonly pass: { scene: THREE.Scene; camera: THREE.Camera } = { scene: this.overlay, camera: new THREE.Camera() };
  private readonly anchor = new THREE.Group();
  private rigId: ArmsRig | null = null;
  private def: RigDef | null = null;
  private model: THREE.Object3D | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private sockets = new Map<string, THREE.Object3D>();
  private parts: THREE.Object3D[] = [];
  private ownMaterials: THREE.Material[] = [];
  private shown = false;
  /** The camera the arms ride on (null: the player's). */
  private camera: THREE.Camera | null = null;

  // the playing take
  private current: THREE.AnimationAction | null = null;
  private takeName = '';
  private marks: TakeMarks = {};
  private t = 0;
  private duration = 0;
  private opts: ArmsPlayOptions | null = null;
  private resolve: ((done: boolean) => void) | null = null;
  private reached = false;
  private grabbed = false;
  private released = false;
  private readonly target = new THREE.Vector3();
  private hasTarget = false;
  private pending: ArmsAttach | null = null;
  private held: Held[] = [];

  // align (gameplay)
  private aligning = false;
  private alignT = 0;
  private alignDur = 0;
  private yawFrom = 0;
  private yawTo = 0;
  private pitchFrom = 0;
  private pitchTo = 0;
  private readonly stepFrom = new THREE.Vector3();
  private readonly stepTo = new THREE.Vector3();
  private stepping = false;
  private locked = false;

  // feel
  private lastYaw = 0;
  private lastPitch = 0;
  private lagYaw = 0;
  private lagPitch = 0;
  private gaitAmp = 0;
  private time = 0;

  // lights mirrored from the world
  private readonly ambient = new THREE.AmbientLight('#000000', 0);
  private readonly hemi = new THREE.HemisphereLight('#000000', '#000000', 0);
  private readonly sun = new THREE.DirectionalLight('#000000', 0);
  private readonly points: THREE.PointLight[] = [];
  private readonly spots: THREE.SpotLight[] = [];
  private worldPoints: THREE.PointLight[] = [];
  private worldSpots: THREE.SpotLight[] = [];
  private worldAmbients: THREE.AmbientLight[] = [];
  private worldHemi: THREE.HemisphereLight | null = null;
  private worldSun: THREE.DirectionalLight | null = null;
  private scanned: THREE.Scene | null = null;
  private scanIn = 0;
  private readonly near: number[] = new Array<number>(OVERLAY_POINTS).fill(-1);
  private readonly nearD: number[] = new Array<number>(OVERLAY_POINTS).fill(0.5);

  constructor(private readonly ctx: GameContext) {
    this.anchor.matrixAutoUpdate = false;
    this.overlay.add(this.anchor);
    this.overlay.add(this.ambient, this.hemi, this.sun, this.sun.target);
    for (let i = 0; i < OVERLAY_POINTS; i++) {
      const p = new THREE.PointLight('#000000', 0, 1, 1.6);
      this.points.push(p);
      this.overlay.add(p);
    }
    for (let i = 0; i < OVERLAY_SPOTS; i++) {
      const s = new THREE.SpotLight('#000000', 0, 1, 0.5, 0.5, 1.6);
      this.spots.push(s);
      this.overlay.add(s, s.target);
    }
    this.overlay.matrixWorldAutoUpdate = true;
    ctx.events.on('scene:exit', () => this.reset());
    ctx.events.on('custom', (e) => {
      if (e.event === 'arms.play') this.onPlayEvent(e.payload as ArmsPlayEvent | undefined);
      else if (e.event === 'arms.hide') this.hide();
    });
  }

  /**
   * Trigger / cutscene action `{ "do": "emit", "event": "arms.play", "payload": { take, pos?, from?,
   * fade?, then? } }`: the adult arms play `take` aimed at `pos` (world metres), started `from` s in,
   * cross-fading `fade` s. In a cutscene they ride its camera (a point-of-view glide: the locks, the
   * photo, the door in 1_1_leave). Ignored at full black (a skip applies its emits there).
   * Unreal: an animation track on the first-person arms in the Level Sequence.
   */
  private onPlayEvent(p: ArmsPlayEvent | undefined): void {
    if (!p || typeof p.take !== 'string' || this.ctx.fade.level >= 1) return;
    const inCut = this.ctx.state === 'cutscene';
    if (this.shown && this.rigId !== 'leah') return;
    if (this.rigId !== 'leah' || !this.model) this.load('leah');
    if (!this.actions.has(p.take)) return;
    this.show('leah', { camera: inCut ? this.ctx.cutscenes.camera : null });
    void this.play(p.take, {
      target: Array.isArray(p.pos) && p.pos.length === 3 ? (p.pos as Vec3Tuple) : undefined,
      from: typeof p.from === 'number' ? p.from : 0,
      fade: typeof p.fade === 'number' ? p.fade : undefined,
      then: typeof p.then === 'string' ? p.then : 'hide',
    });
  }

  /** True while the arms are on screen (shown, and the frame drawn from their camera). */
  get visible(): boolean {
    return this.shown && this.anchor.visible;
  }

  /** The rig shown, or null. */
  get rig(): ArmsRig | null {
    return this.shown ? this.rigId : null;
  }

  /** The take playing (its clip name), or ''. */
  get playing(): string {
    return this.current ? this.takeName : '';
  }

  /** Whether the rig has this take (a missing GLB's placeholder has none). */
  has(take: string): boolean {
    return this.actions.has(take);
  }

  show(rig: ArmsRig, o: { camera?: THREE.Camera | null; raise?: number; carry?: ArmsCarry } = {}): void {
    this.camera = o.camera ?? null;
    this.carry = o.carry ?? null;
    if (this.rigId !== rig || !this.model) this.load(rig);
    if (!this.shown) {
      this.shown = true;
      // the arms come up into the frame from below (never pop in), `raise` s (0: at once)
      const r = o.raise ?? 0;
      this.raise = r > 0 ? 0 : 1;
      this.raiseRate = r > 0 ? 1 / r : 0;
      if (!this.current && !this.idleAction && this.def) this.loop(this.def.idle, 0);
    }
  }

  hide(): void {
    this.shown = false;
    this.anchor.visible = false;
    this.finish(false);
    if (this.current) {
      this.current.stop();
      this.current = null;
      this.showParts(undefined);
      if (this.def) this.loop(this.def.idle, 0);
    }
    this.releaseAll();
    this.unlock();
    this.renderer().overlay = null;
  }

  /** A socket of the shown rig (SOCKET_Hold, SOCKET_Suit, SOCKET_Screen), or null (no rig, or a placeholder model). */
  socket(name: string): THREE.Object3D | null {
    return this.sockets.get(name) ?? null;
  }

  /**
   * An optional part mesh of the loaded rig (`phone`, `phone_screen`), or null. A scene may give
   * `phone_screen` a material of its own while a take shows it (1.2 draws Peter's text on it:
   * okoyeShop / shop/phoneScreen.ts) and must put the original back when it is done.
   */
  part(name: string): THREE.Mesh | null {
    for (let i = 0; i < this.parts.length; i++) {
      const o = this.parts[i] as THREE.Mesh;
      if (o.name === name && o.isMesh) return o;
    }
    return null;
  }

  play(take: string, o: ArmsPlayOptions = {}): Promise<boolean> {
    if (!this.model || !this.actions.has(take)) {
      if (this.model) console.warn(`[arms] no take "${take}" on ${this.rigId}`);
      o.onReach?.();
      return Promise.resolve(false);
    }
    this.finish(false);
    if (!this.shown) this.show(this.rigId!, { camera: this.camera });
    const marks = TAKE_MARKS[take] ?? {};
    if (marks.loop) {
      this.loop(take, FADE_IN, o.from ?? 0);
      return Promise.resolve(true);
    }
    const a = this.actions.get(take)!;
    this.crossTo(a, o.fade ?? FADE_IN, o.from ?? 0);
    a.setLoop(THREE.LoopOnce, 1);
    a.clampWhenFinished = true;
    this.current = a;
    this.idleAction = null;
    this.takeName = take;
    this.marks = marks;
    this.t = o.from ?? 0;
    this.duration = a.getClip().duration;
    this.opts = o;
    this.reached = this.grabbed = this.released = false;
    this.pending = o.attach ?? this.pending;
    this.hasTarget = !!o.target;
    if (o.target) {
      if (Array.isArray(o.target)) this.target.set(o.target[0], o.target[1], o.target[2]);
      else this.target.copy(o.target as THREE.Vector3);
    }
    this.showParts(marks.parts);
    if (o.align && o.target) this.startAlign();
    return new Promise<boolean>((res) => {
      this.resolve = res;
    });
  }

  /**
   * An interactable whose `arms` names a take (scenes.json): played aimed at its pos, with
   * align; `run` (the use's sound and actions) at the Reach mark. False if the arms can't.
   */
  use(def: InteractableDef, run: () => void): boolean {
    const take = def.arms;
    if (!take || !this.ready(take)) return false;
    void this.play(take, { target: def.pos, align: true, onReach: run });
    return true;
  }

  /**
   * Whether the adult arms can play `take` now (nothing else playing, the rig loaded and not a
   * placeholder); loads the rig if it is not up. A scene asks before handing a prop to holdOnGrab.
   */
  ready(take: string): boolean {
    if (this.current || this.aligning) return false;
    // the adult arms come in for the take (hidden by default); the child's rig in view keeps its hold
    if (this.shown && this.rigId !== 'leah') return false;
    if (this.rigId !== 'leah' || !this.model) this.load('leah');
    return this.actions.has(take);
  }

  /** Take `obj` into the hands at the playing (or next) take's Grab mark. */
  holdOnGrab(obj: THREE.Object3D, socket: string, release: 'hide' | 'restore' | 'keep' = 'hide'): void {
    this.pending = { object: obj, socket, release };
    if (this.current && this.grabbed) this.grabPending();
  }

  /** Into the hands now (gliding from where it is over `blend` s). False without that socket. */
  attach(obj: THREE.Object3D, socket: string, o: { blend?: number; release?: 'hide' | 'restore' | 'keep' } = {}): boolean {
    const s = this.sockets.get(socket);
    if (!s) return false;
    this.detach(obj, false);
    this.overlay.updateMatrixWorld(true);
    obj.updateWorldMatrix(true, false);
    const h: Held = {
      obj,
      socket: s,
      parent: obj.parent,
      pos: obj.position.clone(),
      quat: obj.quaternion.clone(),
      scale: obj.scale.clone(),
      fromPos: new THREE.Vector3(),
      fromQuat: new THREE.Quaternion(),
      fromScale: new THREE.Vector3(),
      t: 0,
      blend: o.blend ?? GRAB_BLEND,
      release: o.release ?? 'keep',
      wasVisible: obj.visible,
    };
    s.attach(obj);
    h.fromPos.copy(obj.position);
    h.fromQuat.copy(obj.quaternion);
    h.fromScale.copy(obj.scale);
    if (h.blend <= 0) this.seat(h, 1);
    obj.visible = true;
    this.held.push(h);
    return true;
  }

  /** Out of the hands: back under the parent it came from, where it was (`visible` as given, else as it was). */
  detach(obj: THREE.Object3D, visible?: boolean): void {
    for (let i = 0; i < this.held.length; i++) {
      const h = this.held[i];
      if (h.obj !== obj) continue;
      this.held.splice(i, 1);
      this.restore(h, visible ?? h.wasVisible);
      return;
    }
  }

  // ------------------------------------------------------------------ frame

  update(dt: number): void {
    if (!this.model || !this.shown) return;
    this.time += dt;
    if (this.raise < 1) this.raise = Math.min(1, this.raise + dt * this.raiseRate);
    this.mixer?.update(dt);
    // held props glide into their sockets; a prop someone else has taken (reparented) is forgotten
    for (let i = this.held.length - 1; i >= 0; i--) {
      const h = this.held[i];
      if (h.obj.parent !== h.socket) {
        this.held.splice(i, 1);
        continue;
      }
      if (h.t < h.blend) {
        h.t = Math.min(h.blend, h.t + dt);
        this.seat(h, h.t / h.blend);
      }
    }
    if (this.aligning) this.stepAlign(dt);
    if (!this.current || !this.opts) return;
    this.t += dt;
    const m = this.marks;
    if (!this.reached && this.t >= (m.reach ?? 0)) {
      this.reached = true;
      this.opts.onReach?.();
    }
    if (!this.grabbed && m.grab !== undefined && this.t >= m.grab) {
      this.grabbed = true;
      this.grabPending();
    }
    if (!this.released && m.release !== undefined && this.t >= m.release) {
      this.released = true;
      this.unlock();
    }
    if (this.t >= this.duration) this.finish(true);
  }

  /** Before the frame is drawn: place the rig on its camera, mirror the world's lights, hand the overlay to the renderer. */
  beforeRender(): void {
    const r = this.renderer();
    const ctx = this.ctx;
    const scene = ctx.scenes?.current?.scene ?? null;
    const cam = this.camera ?? ctx.player.camera;
    // no pass at all unless the rig is drawn: shown, a real model (a missing GLB's stand-in is
    // hidden), and the frame drawn from the camera it rides on
    const on = this.shown && !!this.model && this.model.visible && !!scene && ctx.activeCamera === cam;
    this.anchor.visible = on;
    if (!on || !scene) {
      r.overlay = null;
      return;
    }
    this.place(cam);
    this.mirrorLights(scene, cam);
    this.overlay.fog = scene.fog;
    this.pass.camera = cam;
    r.overlay = this.pass;
  }

  // ------------------------------------------------------------------ internals

  private renderer(): PS1Renderer {
    return this.ctx.renderer;
  }

  private load(rig: ArmsRig): void {
    this.dropModel();
    const def = ARMS_RIGS[rig];
    this.rigId = rig;
    this.def = def;
    const model = this.ctx.assets.getModel(def.asset);
    // a missing file's placeholder never floats in her view: the rig stays empty (no takes, no sockets)
    const a = this.ctx.assets;
    if (!a.isLoaded(def.asset) || a.isPlaceholder(def.asset)) model.visible = false;
    // the rig faces +Z in its file; turned to the camera's -Z with the view point on the camera
    model.rotation.set(0, Math.PI, 0);
    model.position.set(def.view[0], -def.view[1], def.view[2]);
    model.traverse((o) => {
      o.frustumCulled = false;
      if (o.name.startsWith('SOCKET_')) this.sockets.set(o.name, o);
      if (PARTS.includes(o.name)) {
        this.parts.push(o);
        o.visible = false;
      }
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && o.name === 'phone_screen') {
        // the LCD's backlight: its own material (the clone shares the cache's)
        const src = mesh.material as THREE.MeshLambertMaterial;
        const lit = createPS1Material({ map: src.map, color: '#d8e0c8', emissive: '#6e7c58', vertexColors: src.vertexColors });
        lit.emissiveMap = src.map;
        mesh.material = lit;
        this.ownMaterials.push(lit);
      }
    });
    this.anchor.add(model);
    this.model = model;
    const clips = (model.userData.animations as THREE.AnimationClip[] | undefined) ?? [];
    this.mixer = new THREE.AnimationMixer(model);
    for (let i = 0; i < clips.length; i++) this.actions.set(clips[i].name, this.mixer.clipAction(clips[i]));
    this.current = null;
  }

  private dropModel(): void {
    this.finish(false);
    this.releaseAll();
    if (this.mixer && this.model) {
      this.mixer.stopAllAction();
      this.mixer.uncacheRoot(this.model);
    }
    if (this.model) {
      this.model.traverse((o) => {
        const sk = o as THREE.SkinnedMesh;
        if (sk.isSkinnedMesh) sk.skeleton?.dispose();
      });
      this.anchor.remove(this.model);
    }
    for (let i = 0; i < this.ownMaterials.length; i++) this.ownMaterials[i].dispose();
    this.ownMaterials.length = 0;
    this.model = null;
    this.mixer = null;
    this.actions.clear();
    this.sockets.clear();
    this.parts.length = 0;
    this.rigId = null;
    this.def = null;
    this.idleAction = null;
  }

  private idleAction: THREE.AnimationAction | null = null;

  /** Loop `take` (the idle, the TV hug), cross-faded in from what plays. */
  private loop(take: string, fade: number, from = 0): void {
    const a = this.actions.get(take);
    if (!a) return;
    this.crossTo(a, fade, from);
    a.setLoop(THREE.LoopRepeat, Infinity);
    this.idleAction = a;
    this.current = null;
    this.showParts(TAKE_MARKS[take]?.parts);
  }

  /** Start `a`, fading out the one-shot (or else the loop) that plays; anything else stops. */
  private crossTo(a: THREE.AnimationAction, fade: number, from: number): void {
    const cur = this.current !== a ? this.current : null;
    const idle = this.idleAction !== a ? this.idleAction : null;
    const prev = cur ?? idle;
    if (cur && idle) idle.stop();
    a.reset();
    a.time = from;
    a.enabled = true;
    a.setEffectiveTimeScale(1);
    a.setEffectiveWeight(1);
    a.play();
    if (prev && fade > 0 && prev.isRunning()) prev.crossFadeTo(a, fade, false);
    else prev?.stop();
    this.mixer?.update(0);
  }

  /**
   * End the take: `done` resolves its promise true (played to the end) or false (cut off).
   * Cut off, its action stays `current` so whatever comes next fades from it.
   */
  private finish(done: boolean): void {
    const cur = this.current;
    const o = this.opts;
    const res = this.resolve;
    this.resolve = null;
    this.opts = null;
    this.aligning = false;
    this.hasTarget = false;
    this.unlock();
    if (!o) {
      res?.(done);
      return;
    }
    // what the take held with release 'hide' / 'restore' goes back now
    for (let i = this.held.length - 1; i >= 0; i--) {
      const h = this.held[i];
      if (h.release === 'keep') continue;
      this.held.splice(i, 1);
      this.restore(h, h.release === 'restore');
    }
    this.pending = null;
    this.showParts(undefined);
    if (done && cur) {
      const then = o.then ?? 'hide';
      if (then === 'hide') {
        cur.stop();
        this.current = null;
        this.shown = false;
        this.anchor.visible = false;
        this.idleAction = null;
        if (this.def) this.loop(this.def.idle, 0);
      } else this.loop(then === 'idle' && this.def ? this.def.idle : then, 0.3);
    }
    res?.(done);
  }

  private showParts(list: readonly string[] | undefined): void {
    for (let i = 0; i < this.parts.length; i++) this.parts[i].visible = !!list && list.includes(this.parts[i].name);
  }

  private grabPending(): void {
    const p = this.pending;
    if (!p) return;
    this.pending = null;
    this.attach(p.object, p.socket, { blend: p.blend ?? GRAB_BLEND, release: p.release ?? 'hide' });
  }

  private seat(h: Held, u: number): void {
    const e = u * u * (3 - 2 * u);
    h.obj.position.lerpVectors(h.fromPos, _v.set(0, 0, 0), e);
    h.obj.quaternion.slerpQuaternions(h.fromQuat, _qi.identity(), e);
    h.obj.scale.lerpVectors(h.fromScale, _one, e);
  }

  private restore(h: Held, visible: boolean): void {
    const o = h.obj;
    if (h.parent) h.parent.add(o);
    else o.removeFromParent();
    o.position.copy(h.pos);
    o.quaternion.copy(h.quat);
    o.scale.copy(h.scale);
    o.visible = visible;
  }

  private releaseAll(): void {
    for (let i = this.held.length - 1; i >= 0; i--) {
      const h = this.held[i];
      this.restore(h, h.release === 'hide' ? false : h.wasVisible || h.release === 'keep');
    }
    this.held.length = 0;
    this.pending = null;
  }

  private unlock(): void {
    if (!this.locked) return;
    this.locked = false;
    this.ctx.input.unlock('arms');
  }

  /** align: her view eases round to the target; out of reach, she steps in (feet glide, no collision crossed: the target was in clear view). */
  private startAlign(): void {
    const p = this.ctx.player;
    const eye = p.camera.position;
    const dx = this.target.x - eye.x;
    const dy = this.target.y - eye.y;
    const dz = this.target.z - eye.z;
    const h = Math.hypot(dx, dz);
    this.yawFrom = p.yaw;
    let to = Math.atan2(-dx, -dz);
    while (to - p.yaw > Math.PI) to -= Math.PI * 2;
    while (to - p.yaw < -Math.PI) to += Math.PI * 2;
    this.yawTo = to;
    this.pitchFrom = p.pitch;
    this.pitchTo = THREE.MathUtils.clamp(Math.atan2(dy, Math.max(0.05, h)), -1.2, 1.2);
    this.stepping = h > STEP_FROM;
    this.stepFrom.copy(p.position);
    if (this.stepping) {
      const k = (h - STEP_TO) / h;
      this.stepTo.set(p.position.x + dx * k, p.position.y, p.position.z + dz * k);
    }
    const reach = this.marks.reach ?? 0.5;
    this.alignDur = Math.max(0.25, Math.min(reach * 0.85, 0.3 + (this.stepping ? (h - STEP_TO) * 0.35 : 0)));
    this.alignT = 0;
    this.aligning = true;
    this.ctx.input.lock('arms', { move: true, look: true });
    this.locked = true;
  }

  private stepAlign(dt: number): void {
    const p = this.ctx.player;
    this.alignT = Math.min(this.alignDur, this.alignT + dt);
    const e = smooth01(0, this.alignDur, this.alignT);
    p.yaw = this.yawFrom + (this.yawTo - this.yawFrom) * e;
    p.pitch = this.pitchFrom + (this.pitchTo - this.pitchFrom) * e;
    if (this.stepping) {
      p.position.x = this.stepFrom.x + (this.stepTo.x - this.stepFrom.x) * e;
      p.position.z = this.stepFrom.z + (this.stepTo.z - this.stepFrom.z) * e;
      p.velocity.set(0, 0, 0);
    }
    if (this.alignT >= this.alignDur) this.aligning = false;
  }

  /** The anchor on the camera: aim toward the target (rotate + lean in), the look lag, the sway. */
  private place(cam: THREE.Camera): void {
    const ctx = this.ctx;
    const p = ctx.player;
    const motion = ctx.settings.get('cameraMotion');
    const dt = Math.min(0.05, Math.max(0, this.time - this.lastTime));
    this.lastTime = this.time;
    // look lag: the arms trail a fast turn a little (a spring on the view's rate)
    let dy = p.yaw - this.lastYaw;
    if (dy > Math.PI) dy -= Math.PI * 2;
    else if (dy < -Math.PI) dy += Math.PI * 2;
    const dp = p.pitch - this.lastPitch;
    this.lastYaw = p.yaw;
    this.lastPitch = p.pitch;
    if (dt > 0) {
      this.lagYaw = damp(this.lagYaw, THREE.MathUtils.clamp(-dy * 0.35, -0.035, 0.035), 10, dt);
      this.lagPitch = damp(this.lagPitch, THREE.MathUtils.clamp(-dp * 0.35, -0.03, 0.03), 10, dt);
      const v = p.velocity;
      const speed = Math.sqrt(v.x * v.x + v.z * v.z);
      this.gaitAmp = damp(this.gaitAmp, Math.min(1.4, speed / Math.max(0.5, p.tuning.walk)), 6, dt);
    }
    const phi = p.gaitPhase;
    const s = Math.sin(phi);
    const a = this.gaitAmp * motion;
    const footfall = 1 - Math.abs(s);
    const br = p.breath;
    const breath = Math.sin(br.phase * Math.PI * 2) * (0.0012 + 0.004 * br.intensity) * motion;
    // sway: against the camera's (her arms swing a beat behind her head), a dip on each footfall
    const down = 1 - smooth01(0, 1, this.raise);
    _v.set(-s * 0.007 * a, -footfall * 0.005 * a + breath - down * 0.3, down * 0.06);
    _e.set(this.lagPitch * motion + footfall * 0.01 * a - down * 0.35, this.lagYaw * motion, s * 0.012 * a);
    const cy = this.carry;
    if (cy) {
      _v.x += cy.offset[0];
      _v.y += cy.offset[1];
      _v.z += cy.offset[2];
      _e.x += cy.pitch;
      _e.y += cy.yaw;
    }
    _q.setFromEuler(_e);
    // aim at the target: turn the take's contact onto it and lean in by the difference in reach
    if (this.hasTarget && this.def && this.marks.contact) {
      const w = this.aimWeight();
      if (w > 0) {
        const c = this.marks.contact;
        _c.set(c[0], c[2], -(c[1] + this.def.camBack));
        _m2.copy(cam.matrixWorld).invert();
        _v2.copy(this.target).applyMatrix4(_m2);
        const lt = _v2.length();
        const lc = _c.length();
        if (lt > 1e-4 && lc > 1e-4) {
          _q2.setFromUnitVectors(_c.divideScalar(lc), _v2.divideScalar(lt));
          _q2.slerp(_qi.identity(), 1 - w);
          const push = THREE.MathUtils.clamp(lt - lc, -PULL_MAX, PUSH_MAX) * w;
          _v2.copy(_c).applyQuaternion(_q2).multiplyScalar(push);
          _v.add(_v2);
          _q.premultiply(_q2);
        }
      }
    }
    this.anchor.matrix.copy(cam.matrixWorld).multiply(_m.compose(_v, _q, _one));
    this.anchor.matrixWorldNeedsUpdate = true;
  }

  private lastTime = 0;
  /** show's `carry`: where the rig sits off its view point for this show (null: as authored). */
  private carry: ArmsCarry | null = null;
  /** 0 = below the frame .. 1 = in place (show's `raise`). */
  private raise = 1;
  private raiseRate = 0;

  /** 0..1 how far the take is aimed at its target: in by Reach, held to Release (or AimOut), out by the end (or AimOutEnd). */
  private aimWeight(): number {
    const m = this.marks;
    const reach = m.reach ?? 0.5;
    const rel = m.release ?? this.duration * 0.7;
    if (this.t <= reach) return smooth01(reach * 0.15, reach, this.t);
    if (m.aimOut !== undefined) return 1 - smooth01(m.aimOut, m.aimOutEnd ?? m.aimOut + 0.5, this.t);
    if (this.t <= rel) return 1;
    return 1 - smooth01(rel, Math.max(rel + 0.05, this.duration - 0.05), this.t);
  }

  /** Copy the world's lights into the overlay: ambient (summed), hemisphere, sun, the nearest points and spot. */
  private mirrorLights(scene: THREE.Scene, cam: THREE.Camera): void {
    this.scanIn -= 1;
    if (this.scanned !== scene || this.scanIn <= 0) this.scan(scene);
    // ambient: the sum of the world's
    let r = 0;
    let g = 0;
    let b = 0;
    for (let i = 0; i < this.worldAmbients.length; i++) {
      const l = this.worldAmbients[i];
      if (!l.visible) continue;
      r += l.color.r * l.intensity;
      g += l.color.g * l.intensity;
      b += l.color.b * l.intensity;
    }
    this.ambient.color.setRGB(r, g, b);
    this.ambient.intensity = 1;
    const hm = this.worldHemi;
    if (hm && hm.visible) {
      this.hemi.color.copy(hm.color);
      this.hemi.groundColor.copy(hm.groundColor);
      this.hemi.intensity = hm.intensity;
    } else this.hemi.intensity = 0;
    const sn = this.worldSun;
    if (sn && sn.visible) {
      this.sun.color.copy(sn.color);
      this.sun.intensity = sn.intensity;
      sn.getWorldPosition(this.sun.position);
      sn.target.getWorldPosition(this.sun.target.position);
    } else this.sun.intensity = 0;
    // the OVERLAY_POINTS nearest point lights to the camera
    cam.getWorldPosition(_v);
    const near = this.near;
    const nearD = this.nearD;
    for (let k = 0; k < OVERLAY_POINTS; k++) {
      near[k] = -1;
      nearD[k] = Infinity;
    }
    for (let i = 0; i < this.worldPoints.length; i++) {
      const l = this.worldPoints[i];
      if (!l.parent || l.intensity <= 0 || !visibleUp(l)) continue;
      l.getWorldPosition(_v2);
      const d = _v2.distanceToSquared(_v);
      for (let k = 0; k < OVERLAY_POINTS; k++) {
        if (d < nearD[k]) {
          for (let j = OVERLAY_POINTS - 1; j > k; j--) {
            near[j] = near[j - 1];
            nearD[j] = nearD[j - 1];
          }
          near[k] = i;
          nearD[k] = d;
          break;
        }
      }
    }
    for (let k = 0; k < OVERLAY_POINTS; k++) {
      const dst = this.points[k];
      const i = near[k];
      if (i < 0) {
        dst.intensity = 0;
        continue;
      }
      const l = this.worldPoints[i];
      l.getWorldPosition(dst.position);
      dst.color.copy(l.color);
      dst.intensity = l.intensity;
      dst.distance = l.distance;
      dst.decay = l.decay;
    }
    // the nearest lit spot (OVERLAY_SPOTS is 1)
    let best: THREE.SpotLight | null = null;
    let bestD = Infinity;
    for (let i = 0; i < this.worldSpots.length; i++) {
      const l = this.worldSpots[i];
      if (!l.parent || l.intensity <= 0 || !visibleUp(l)) continue;
      l.getWorldPosition(_v2);
      const d = _v2.distanceToSquared(_v);
      if (d < bestD) {
        bestD = d;
        best = l;
      }
    }
    const dst = this.spots[0];
    if (!best) dst.intensity = 0;
    else {
      best.getWorldPosition(dst.position);
      best.target.getWorldPosition(dst.target.position);
      dst.color.copy(best.color);
      dst.intensity = best.intensity;
      dst.distance = best.distance;
      dst.decay = best.decay;
      dst.angle = best.angle;
      dst.penumbra = best.penumbra;
    }
  }

  /** The world's lights (rescanned every 30 frames: lights are added, moved between parents, removed). */
  private scan(scene: THREE.Scene): void {
    this.scanned = scene;
    this.scanIn = 30;
    this.worldPoints.length = 0;
    this.worldSpots.length = 0;
    this.worldAmbients.length = 0;
    this.worldHemi = null;
    this.worldSun = null;
    scene.traverse(this.collect);
  }

  private readonly collect = (o: THREE.Object3D): void => {
    const l = o as THREE.Light;
    if (!l.isLight) return;
    if ((l as THREE.PointLight).isPointLight) this.worldPoints.push(l as THREE.PointLight);
    else if ((l as THREE.SpotLight).isSpotLight) this.worldSpots.push(l as THREE.SpotLight);
    else if ((l as THREE.AmbientLight).isAmbientLight) this.worldAmbients.push(l as THREE.AmbientLight);
    else if ((l as THREE.HemisphereLight).isHemisphereLight) this.worldHemi = l as THREE.HemisphereLight;
    else if ((l as THREE.DirectionalLight).isDirectionalLight) this.worldSun = l as THREE.DirectionalLight;
  };

  /** Scene exit: everything back (held props to their parents, before the scene disposes), the rig dropped. */
  private reset(): void {
    this.hide();
    this.dropModel();
    this.camera = null;
    this.scanned = null;
    this.worldPoints.length = 0;
    this.worldSpots.length = 0;
    this.worldAmbients.length = 0;
    this.worldHemi = null;
    this.worldSun = null;
    this.overlay.fog = null;
  }
}

/**
 * The overlay's positional lights: the nearest point lights and spot mirrored from the world
 * (CLAUDE.md: at most ~4 lights a scene; the arms' shader permutation counts them all, lit or
 * not, so the counts are fixed). Ambient, hemisphere and sun are cheap and always mirrored.
 */
const OVERLAY_POINTS = 3;
const OVERLAY_SPOTS = 1;

/** A light counts only if it and every parent are visible (an invisible group's light is off). */
function visibleUp(o: THREE.Object3D): boolean {
  let p: THREE.Object3D | null = o;
  while (p) {
    if (!p.visible) return false;
    p = p.parent;
  }
  return true;
}
