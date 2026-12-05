import * as THREE from 'three';
import { BaseScene } from '../core/BaseScene';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import { lipFlap, talk } from '../assets/modelAnimation';
import { createPS1Material } from '../rendering/ps1Material';
import { createGlowMaterial, createStaticMaterial } from '../assets/placeholderModels';
import { TuningMinigame } from '../minigames/tuning/TuningMinigame';

/**
 * 1.2 Okoye's Repair: a cramped electronics shop on Main Street, by day.
 *
 * Set (art/props/build_okoye_shop.py, one atlas, one draw call for the whole kit):
 * the shop is x -3..3, z -3.5..3.5 (three.js frame, metres), ceiling 2.9. The
 * storefront is the +Z wall (inner face z 3.5, outer 3.7): the window opening
 * x -2.7..0.9 (sill 0.75, head 2.35), the street door x 1.35..2.35 (2.15 high).
 * The locked workshop door is in the back wall, x 1.6..2.5. The counter (4 m,
 * x -3..1 at z 0.3) splits the customer half from Okoye's; the gap between its
 * open end and the TV stack (x 1.0..2.1) is the way through. The street seen
 * through the window is a greybox stand-in (grey pavements, a far facade and a
 * still suited passer-by) for the street kit, matched to its frame: Main Street's
 * shop fronts stand on z = 3.7.
 *
 * Flow (data: scenes.json 1_2, dialogue.json 1_2_greet / 1_2_work / texts,
 * tuning.json 1_2_adeyemi, cutscenes.json 1_2_dusk):
 *  1. The bell over the door; Okoye behind the counter (`A_Okoye_Idle`, his jaw on
 *     the dialogue events, his body turning a little toward Leah). The greet
 *     (timer trigger); on "Mrs. Adeyemi's..." the cracked suit screen slides
 *     across the counter (flag 1_2_slid -> objective 1_2_take).
 *  2. Take it (1_2_screen), take it to the bench (1_2_bench, emits 1_2.repair):
 *     the camera glides onto the bench (own camera, input locked as
 *     `tuning:1_2`), the work talk plays, Okoye clicks the radio off.
 *  3. Tuning (TuningMinigame, 1_2_adeyemi: one layer, generous). As the trace
 *     nearly matches: the minigame hushes, a beat of near silence (the clock),
 *     then the suit on the bench switches itself on: a static burst (sound, its
 *     screen, the lamp dipping, a touch of screen static; reduce flashing: one
 *     soft dip, no flicker, less static) on a hard cut to the suit, and the dial
 *     is knocked off. Re-tune, lock ("[The hum steadies]").
 *  4. The phone buzzes: Peter's text on the phone panel (hud.showMessage).
 *  5. Time skip: cutscene 1_2_dusk, a held shot of the window while the day goes
 *     (emit 1_2.dusk animates the light), fade to black, then the next scene in
 *     scenes.json order.
 * Four lights: the window's daylight (Okoye's face key), the batten over the
 * counter, the bench lamp, the street lamp across the road (dusk only).
 */

type V3 = [number, number, number];

// ---- layout (three.js frame) ----
const COUNTER: V3 = [-1.0, 0, 0.3];
const OKOYE: V3 = [-0.42, 0, -0.42];
const SCOPE: V3 = [-1.72, 0.9, -3.05];
const SUIT_BENCH: V3 = [-1.3, 0.9, -2.96];
const LAMP: V3 = [-2.38, 0.9, -3.2];
const RADIO: V3 = [0.78, 0.95, 0.17];
const CLOCK: V3 = [0.95, 2.3, -3.48];
/** The suit screen on the counter: where Okoye has it, where it slides to (the rubber mat). */
const SLIDE_FROM: V3 = [-0.52, 0.955, 0.1];
const SLIDE_TO: V3 = [-0.8, 0.955, 0.44];
const SLIDE_SECONDS = 0.85;
/** Okoye turns toward Leah by at most this much (radians) either way. */
const OKOYE_TURN = 0.6;

// ---- shots (eye, look-at, vertical fov) ----
const SHOT_BENCH = { pos: new THREE.Vector3(-1.5, 1.52, -1.78), look: new THREE.Vector3(-1.52, 0.98, -3.0), fov: 46 };
const SHOT_TUNE = { pos: new THREE.Vector3(-1.66, 1.25, -2.3), look: new THREE.Vector3(-1.69, 1.02, -3.0), fov: 40 };
const SHOT_SUIT = { pos: new THREE.Vector3(-1.12, 1.2, -2.28), look: new THREE.Vector3(-1.3, 1.03, -2.92), fov: 44 };

// ---- mix (linear volumes; levels in tests/tuning.test.ts) ----
const MIX = {
  hum: 0.07,
  radio: 0.5,
  radioHiss: 0.03,
  street: 0.09,
  clock: 0.22,
  bell: 0.45,
  door: 0.5,
  slide: 0.4,
  radioOff: 0.35,
  /** The suit's burst: loud for the room, well under the jump-scare sting (not one of the three). */
  burst: 0.5,
  buzz: 0.4,
};

// ---- light ----
const WINDOW_DAY = new THREE.Color('#c4ccd0');
const WINDOW_DUSK = new THREE.Color('#d08a5a');
const BG_DAY = new THREE.Color('#7d8283');
const BG_DUSK = new THREE.Color('#2a2630');
const WINDOW_POWER = 16;
const WINDOW_POWER_DUSK = 5;
const BATTEN_POWER = 5;
const LAMP_POWER = 1.8;
const STREETLAMP_POWER = 16;
/** The street's own light (emissive fraction of its colour) by day and at dusk. */
const STREET_DAY = 0.55;
const STREET_DUSK = 0.1;

const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0);
const LAMP_GLOW = new THREE.Color('#ffd49a');
const GLASS_DAY = new THREE.Color('#aab2b6');
const GLASS_DUSK = new THREE.Color('#3a3036');

/** A moving SM_ prop placed with addModel: its UCX_ collision boxes are data, never drawn. */
function hideCollision<T extends THREE.Object3D>(root: T): T {
  root.traverse((o) => {
    if (o.name.startsWith('UCX_')) o.visible = false;
  });
  return root;
}

function ease(t: number): number {
  const x = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return x * x * (3 - 2 * x);
}

/** A camera move between two poses on game time (no allocations per frame). */
class CamMove {
  readonly p0 = new THREE.Vector3();
  readonly p1 = new THREE.Vector3();
  readonly q0 = new THREE.Quaternion();
  readonly q1 = new THREE.Quaternion();
  f0 = 50;
  f1 = 50;
  t = 0;
  dur = 0;

  /** From the camera's current pose to a shot over `dur` s (0 = a cut). */
  to(cam: THREE.PerspectiveCamera, shot: { pos: THREE.Vector3; look: THREE.Vector3; fov: number }, dur: number): void {
    cam.updateMatrixWorld();
    cam.getWorldPosition(this.p0);
    cam.getWorldQuaternion(this.q0);
    this.f0 = cam.fov;
    this.p1.copy(shot.pos);
    _m.lookAt(shot.pos, shot.look, _up);
    this.q1.setFromRotationMatrix(_m);
    this.f1 = shot.fov;
    this.t = 0;
    this.dur = dur;
    if (dur <= 0) this.apply(cam, 1);
  }

  update(cam: THREE.PerspectiveCamera, dt: number): void {
    if (this.t >= this.dur) return;
    this.t = Math.min(this.dur, this.t + dt);
    this.apply(cam, ease(this.t / this.dur));
  }

  get done(): boolean {
    return this.t >= this.dur;
  }

  private apply(cam: THREE.PerspectiveCamera, k: number): void {
    cam.position.lerpVectors(this.p0, this.p1, k);
    cam.quaternion.slerpQuaternions(this.q0, this.q1, k);
    const f = this.f0 + (this.f1 - this.f0) * k;
    if (f !== cam.fov) {
      cam.fov = f;
      cam.updateProjectionMatrix();
    }
  }
}

export default class OkoyeShop extends BaseScene {
  readonly assets = [
    'model.prop.shop_shell', 'model.prop.shop_window', 'model.prop.shop_front_door', 'model.prop.shop_back_door',
    'model.prop.shop_counter', 'model.prop.shelf_tvs', 'model.prop.shelf_radios', 'model.prop.tv_stack',
    'model.prop.workbench', 'model.prop.bench_lamp', 'model.prop.oscilloscope', 'model.prop.scope_knob',
    'model.prop.suit_unit', 'model.prop.suit_rack', 'model.prop.radio', 'model.prop.framed_photo',
    'model.prop.calendar', 'model.prop.wall_clock', 'model.prop.stool', 'model.fixture.batten',
    'model.okoye', 'model.figure', 'tex.concrete', 'tex.bricks', 'tex.plaster', 'tex.metal',
    'amb.shop.hum', 'amb.shop.street', 'amb.shop.radio', 'amb.shop.radio_hiss', 'sfx.shop.clock', 'sfx.shop.bell',
    'sfx.shop.counter_bell', 'sfx.shop.door', 'sfx.shop.slide', 'sfx.shop.set_down', 'sfx.shop.radio_off',
    'sfx.tuning.static', 'sfx.tuning.tone', 'sfx.tuning.tick', 'sfx.tuning.lock', 'sfx.suit.burst', 'sfx.phone.buzz',
    'sfx.door.locked', 'sfx.voice.murmur',
  ];

  private ownMats: THREE.Material[] = [];
  private offs: (() => void)[] = [];
  private sounds: AudioHandle[] = [];
  private radioH: AudioHandle | null = null;
  private radioHissH: AudioHandle | null = null;
  private humH: AudioHandle | null = null;

  // lights and their materials
  private windowLight!: THREE.PointLight;
  private battenLight!: THREE.PointLight;
  private lampLight!: THREE.PointLight;
  private streetLamp!: THREE.PointLight;
  private glassMat!: THREE.MeshLambertMaterial;
  private tubeMat!: THREE.MeshLambertMaterial;
  private lampMat!: THREE.MeshLambertMaterial;
  private radioMat!: THREE.MeshLambertMaterial;
  private sodiumMat!: THREE.MeshLambertMaterial;
  private sodiumGlow!: THREE.MeshLambertMaterial;
  private ambient: THREE.AmbientLight | null = null;
  private streetMats: THREE.MeshLambertMaterial[] = [];

  // actors and moving parts
  private okoye!: THREE.Object3D;
  private okoyeYaw = 0;
  private suit!: THREE.Group;
  private suitBody!: THREE.Object3D;
  private suitStatic: THREE.Mesh | null = null;
  private suitStaticMat!: THREE.MeshLambertMaterial;
  private figure!: THREE.Object3D;
  private knob: THREE.Object3D | null = null;
  private bellPos = new THREE.Vector3(1.6, 2.1, 3.4);
  private lampPos = new THREE.Vector3(...LAMP);
  private readonly scopePos = new THREE.Vector3(SCOPE[0] - 0.09, SCOPE[1] + 0.14, SCOPE[2] + 0.2);
  private readonly suitPos = new THREE.Vector3(SUIT_BENCH[0], SUIT_BENCH[1] + 0.14, SUIT_BENCH[2] + 0.06);

  // state
  private t = 0;
  private talkT = 0;
  private talking = false;
  private slideT = -1;
  private clockNext = 0;
  private dusk = 0;
  private duskRate = 0;
  private flicker = -1;
  private burstK = 0;
  private readonly cam = new THREE.PerspectiveCamera(50, 4 / 3, 0.05, 60);
  private readonly move = new CamMove();
  private benchCam = false;
  private tuning: TuningMinigame | null = null;
  private running = false;

  constructor(ctx: GameContext) {
    super('1_2', ctx);
  }

  private mat<T extends THREE.Material>(m: T): T {
    this.ownMats.push(m);
    return m;
  }

  async load(ctx: GameContext): Promise<void> {
    this.tuning = new TuningMinigame(ctx, '1_2_adeyemi', { at: this.scopePos });
    this.buildSet();
    this.buildStreet();
    this.buildLights();
    this.okoye = this.addModel('model.okoye', OKOYE, 0, { collide: true, name: 'okoye' });
    this.playIdle(this.okoye);
    this.buildSuit();
    this.tuning!.knob = this.knob;
    this.flushProps();
  }

  private scopeMat!: THREE.MeshLambertMaterial;

  private buildSet(): void {
    this.glassMat = this.mat(createPS1Material({ color: '#000000', emissive: '#aab2b6', transparent: true, opacity: 0.2 }));
    this.tubeMat = this.mat(createPS1Material({ color: '#000000', emissive: '#d4e0d4', noSnap: true }));
    this.lampMat = this.mat(createPS1Material({ color: '#000000', emissive: '#ffd49a', noSnap: true }));
    this.radioMat = this.mat(createPS1Material({ color: '#000000', emissive: '#e8a050' }));
    this.scopeMat = this.mat(createPS1Material({ color: '#000000', emissive: '#ffffff' }));
    // the scope's tube shows its own canvas (TuningScope), not the atlas: set before placeProp so it is kept
    this.scopeMat.emissiveMap = this.tuning!.scope.texture;

    // level kit, room space
    this.placeProp('model.prop.shop_shell', [0, 0, 0], { surface: 'wood' });
    this.placeProp('model.prop.shop_window', [0, 0, 0], { emitMaterial: this.glassMat });
    const door = this.placeProp('model.prop.shop_front_door', [0, 0, 0], { emitMaterial: this.glassMat });
    const bell = door.sockets.get('Bell');
    if (bell) this.bellPos.copy(bell);
    this.placeProp('model.prop.shop_back_door', [0, 0, 0]);

    // furniture
    this.placeProp('model.prop.shop_counter', COUNTER);
    this.placeProp('model.prop.tv_stack', [2.45, 0, 0.3], { rotY: -8 });
    this.placeProp('model.prop.shelf_tvs', [-2.76, 0, 1.55], { rotY: 90 });
    this.placeProp('model.prop.shelf_radios', [2.76, 0, 2.15], { rotY: -90 });
    this.placeProp('model.prop.suit_rack', [2.8, 0, -1.9], { rotY: -90 });
    this.placeProp('model.prop.workbench', [-1.3, 0, -3.1]);
    this.placeProp('model.prop.stool', [0.35, 0, -0.62], { rotY: 17 });
    this.placeProp('model.prop.stool', [-0.55, 0, -2.25], { rotY: -31 });
    this.placeProp('model.prop.radio', RADIO, { rotY: -18, emitMaterial: this.radioMat });
    // Okoye's history on the wall behind him: the rig-days photo, the calendar, the clock
    this.placeProp('model.prop.framed_photo', [-2.985, 1.5, -1.05], { rotY: 90 });
    this.placeProp('model.prop.calendar', [-2.99, 1.38, -0.45], { rotY: 90 });
    this.placeProp('model.prop.wall_clock', CLOCK);
    this.placeProp('model.fixture.batten', [-1.0, 2.9, 0.15], { rotY: 90, emitMaterial: this.tubeMat });

    // the bench: scope (its tube is the minigame), the knob, the lamp
    const lamp = this.placeProp('model.prop.bench_lamp', LAMP, { rotY: 25, emitMaterial: this.lampMat });
    const lp = lamp.sockets.get('Light');
    if (lp) this.lampPos.copy(lp);
    const scope = this.placeProp('model.prop.oscilloscope', SCOPE, { emitMaterial: this.scopeMat });
    const dial = scope.sockets.get('Dial');
    if (dial) {
      this.knob = hideCollision(this.addModel('model.prop.scope_knob', [dial.x, dial.y, dial.z], 0));
    }
  }

  /** Mrs. Adeyemi's suit: one object, on the counter, in Leah's hands (hidden), then on the bench. */
  private buildSuit(): void {
    this.suit = new THREE.Group();
    this.suitBody = hideCollision(this.ctx.assets.getModel('model.prop.suit_unit'));
    this.suit.add(this.suitBody);
    this.scene.add(this.suit);
    // the static it bursts into: a copy of its screen with UVs over the whole static texture
    let screen: THREE.Mesh | null = null;
    this.suitBody.traverse((o) => {
      if (!screen && (o as THREE.Mesh).isMesh && o.name.startsWith('emit_screen')) screen = o as THREE.Mesh;
    });
    this.suitStaticMat = this.mat(createStaticMaterial('#e8eef0', 1.1));
    if (screen) {
      const src = screen as THREE.Mesh;
      const st = new THREE.Mesh(undefined, this.suitStaticMat);
      const geo = this.ownGeometry(st, src.geometry.clone());
      const uv = geo.getAttribute('uv') as THREE.BufferAttribute | undefined;
      if (uv) {
        let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
        for (let i = 0; i < uv.count; i++) {
          u0 = Math.min(u0, uv.getX(i));
          u1 = Math.max(u1, uv.getX(i));
          v0 = Math.min(v0, uv.getY(i));
          v1 = Math.max(v1, uv.getY(i));
        }
        for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) - u0) / Math.max(1e-6, u1 - u0), (uv.getY(i) - v0) / Math.max(1e-6, v1 - v0));
        uv.needsUpdate = true;
      }
      st.position.copy(src.position);
      st.quaternion.copy(src.quaternion);
      st.scale.copy(src.scale);
      st.translateZ(0.002);
      st.visible = false;
      src.parent?.add(st);
      this.suitStatic = st;
    }
    this.layFlat(SLIDE_FROM, 0.3);
  }

  /** The suit lying screen-up on the counter at `p`, turned by `yaw`. */
  private layFlat(p: V3 | THREE.Vector3, yaw: number): void {
    if (Array.isArray(p)) this.suit.position.set(p[0], p[1], p[2]);
    else this.suit.position.copy(p);
    this.suit.rotation.set(0, yaw, 0);
    // pivot at its base centre, screen to +Z: tip it onto its back
    this.suitBody.rotation.set(-Math.PI / 2, 0, 0);
    this.suitBody.position.set(0, 0.06, 0.135);
  }

  /** The suit standing on the bench, screen to Leah. */
  private standOnBench(): void {
    this.suit.position.set(...SUIT_BENCH);
    this.suit.rotation.set(0, 0.12, 0);
    this.suitBody.rotation.set(-0.08, 0, 0);
    this.suitBody.position.set(0, 0, 0);
    this.suit.visible = true;
  }

  /** Main Street through the window: a greybox stand-in for the street kit (grey, flat daylight). */
  private buildStreet(): void {
    // flat daylight outside: each surface carries its own light (emissive x its texture), dimmed at dusk
    const add = (size: V3, pos: V3, texture: string, color: string, texScale = 2) => {
      const map = this.ctx.assets.getTexture(texture);
      const m = this.mat(createPS1Material({ map, color }));
      m.emissiveMap = map;
      const base = new THREE.Color(color);
      m.userData.dayEmissive = base;
      m.emissive.copy(base).multiplyScalar(STREET_DAY);
      this.streetMats.push(m);
      return this.addBox({ size, pos, texScale, collide: false, cell: 3, material: m });
    };
    add([30, 0.12, 2.6], [0, -0.12, 5.0], 'tex.concrete', '#8a8a86', 1.5); // our pavement
    add([30, 0.1, 6.4], [0, -0.26, 9.5], 'tex.concrete', '#4e5052', 3); // the road
    add([30, 0.12, 2.6], [0, -0.12, 14.0], 'tex.concrete', '#84847e', 1.5); // far pavement
    add([30, 0.18, 0.2], [0, -0.16, 6.3], 'tex.concrete', '#9a9a92', 1); // kerbs
    add([30, 0.18, 0.2], [0, -0.16, 12.7], 'tex.concrete', '#9a9a92', 1);
    // across the street: a terrace of shuttered shop fronts, flats above
    add([30, 9, 0.4], [0, 0, 15.5], 'tex.bricks', '#7a6e64', 2.4);
    add([3.4, 2.6, 0.12], [-2.2, 0, 15.25], 'tex.metal', '#6c6e6a', 1.2); // a shutter
    add([3.0, 2.6, 0.12], [2.6, 0, 15.25], 'tex.plaster', '#40403e', 2); // a dark shop window
    add([3.6, 0.5, 0.14], [2.6, 2.75, 15.23], 'tex.plaster', '#8e8a7c', 2); // its blank fascia
    add([2.2, 2.4, 0.12], [-7.5, 0, 15.25], 'tex.metal', '#5e605c', 1.2);
    for (const x of [-6, -2.2, 1.6, 5.4]) add([1.1, 1.4, 0.1], [x, 4.0, 15.28], 'tex.plaster', '#2e3236', 2); // dark flat windows
    // the street lamp on the far kerb (lit only at dusk) and a bollard on ours
    add([0.12, 4.6, 0.12], [0.6, -0.04, 12.95], 'tex.metal', '#3c3e3c', 1);
    add([0.9, 0.08, 0.1], [0.25, 4.5, 12.95], 'tex.metal', '#3c3e3c', 1);
    this.sodiumMat = this.mat(createPS1Material({ color: '#000000', emissive: '#000000', noSnap: true }));
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.16), this.sodiumMat);
    head.position.set(-0.12, 4.47, 12.95);
    this.scene.add(head);
    this.sodiumGlow = this.mat(createGlowMaterial('#ffb050', 0, false, 'radial'));
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 4.2), this.sodiumGlow);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(-0.12, 0.006, 13.6);
    this.scene.add(pool);
    // the passer-by: a suited figure standing across the street, too still
    this.figure = this.addModel('model.figure', [-1.6, 0, 13.6], 180);
    this.playIdle(this.figure);
  }

  private buildLights(): void {
    for (const c of this.scene.children) if ((c as THREE.AmbientLight).isAmbientLight) this.ambient = c as THREE.AmbientLight;
    this.windowLight = this.addPointLight([-0.9, 2.2, 1.9], WINDOW_DAY, WINDOW_POWER, 9);
    this.battenLight = this.addPointLight([-1.0, 2.55, 0.15], '#d8e0d0', BATTEN_POWER, 6.5);
    this.lampLight = this.addPointLight([this.lampPos.x, this.lampPos.y, this.lampPos.z], '#ffb468', LAMP_POWER, 2.2);
    this.streetLamp = this.addPointLight([-0.12, 4.2, 12.95], '#ff9a40', 0, 9);
  }

  /**
   * Baked light (placeProp vertices): the daylight's pool inside the window and the
   * door, a cold bounce under the counter's lip, the bench lamp's warm pool.
   */
  protected prelight(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
    out.set(0, 0, 0);
    // window light falling into the shop (floor and the faces turned to it)
    const toWin = Math.max(0, nz * 0.7 + ny * 0.5);
    const dz = 3.5 - z;
    if (dz > -0.3 && x > -2.9 && x < 2.4) {
      const fall = Math.max(0, 1 - dz / 4.2) * toWin * (y < 2.4 ? 1 : 0.4);
      out.set(0.08 * fall, 0.09 * fall, 0.1 * fall);
    }
    // the bench lamp's pool on the bench top and the pegboard
    const lx = x - LAMP[0] - 0.25;
    const ly = y - 0.95;
    const lz = z - LAMP[2];
    const d2 = lx * lx + ly * ly * 2 + lz * lz;
    if (d2 < 0.9) {
      const k = (1 - d2 / 0.9) * 0.1 * Math.max(0.2, ny);
      out.x += k;
      out.y += k * 0.72;
      out.z += k * 0.42;
    }
    return out;
  }

  // =====================================================================
  // runtime
  // =====================================================================

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    const a = ctx.audio;
    this.t = 0;
    this.running = false;
    this.benchCam = false;
    this.dusk = 0;
    this.duskRate = 0;
    this.flicker = -1;
    this.burstK = 0;
    this.slideT = -1;
    this.applyDusk(0);
    a.setReverb('small');
    this.humH = a.play('amb.shop.hum', { loop: true, volume: MIX.hum, position: _v.set(-0.5, 1.6, -1.6), refDistance: 3, noCaption: true });
    this.radioH = a.play('amb.shop.radio', { loop: true, volume: MIX.radio, position: _v.set(RADIO[0], RADIO[1] + 0.15, RADIO[2]), refDistance: 1.2, rate: 1.06, offset: Math.random() * 4 });
    this.radioHissH = a.play('amb.shop.radio_hiss', { loop: true, volume: MIX.radioHiss, position: _v.set(RADIO[0], RADIO[1] + 0.15, RADIO[2]), refDistance: 1.2, noCaption: true });
    const street = a.play('amb.shop.street', { loop: true, volume: MIX.street, position: _v.set(-0.9, 1.4, 4.2), refDistance: 3, noCaption: true, occlusion: true });
    street.setOcclusion(1, 0);
    this.sounds = [this.humH, this.radioH, this.radioHissH, street];
    this.clockNext = 0.5;

    const fresh = !ctx.flags.get('1_2_slid');
    // the shop door closing behind her: the bell on its spring (not behind the title card)
    if (!ctx.scenes.entry?.backdrop) {
      a.play('sfx.shop.door', { volume: MIX.door, position: _v.set(1.85, 1.0, 3.5), refDistance: 2, noCaption: true });
      a.play('sfx.shop.bell', { volume: MIX.bell, position: this.bellPos, refDistance: 2 });
    }
    // restore the suit where the flags put it
    if (ctx.flags.get('1_2_taken')) this.suit.visible = false;
    else if (!fresh) this.layFlat(SLIDE_TO, -0.15);
    else this.layFlat(SLIDE_FROM, 0.3);
    this.figure.visible = true;
    this.figure.position.set(-1.6, 0, 13.6);
    this.okoye.visible = true;

    this.offs.push(
      ctx.events.on('dialogue:line', ({ id }) => {
        if (id.endsWith('_okoye')) {
          this.talking = true;
          this.talkT = 0;
        }
        if (id === '1_2_030_okoye' && this.slideT < 0 && !ctx.flags.get('1_2_slid')) this.startSlide();
      }),
      ctx.events.on('dialogue:lineEnd', ({ id }) => {
        if (id.endsWith('_okoye')) this.talking = false;
      }),
      ctx.events.on('interact:use', ({ id }) => {
        if (id === '1_2_screen') this.suit.visible = false;
      }),
      ctx.events.on('custom', ({ event, payload }) => {
        if (event === '1_2.repair') void this.repair();
        else if (event === '1_2.dusk') {
          const s = (payload as { seconds?: number } | undefined)?.seconds ?? 6;
          this.duskRate = 1 / Math.max(0.1, s);
          this.okoye.visible = false;
          this.figure.position.set(-0.3, 0, 13.3);
          this.figure.visible = true;
        }
      }),
    );
  }

  private startSlide(): void {
    this.slideT = 0;
    this.ctx.audio.play('sfx.shop.slide', { volume: MIX.slide, position: _v.set(SLIDE_FROM[0], 1.0, SLIDE_FROM[2]), refDistance: 1.5 });
  }

  /** The repair: bench framing, the talk, the radio off, the tuning, the scare, the text, dusk. */
  private async repair(): Promise<void> {
    if (this.running) return;
    this.running = true;
    const ctx = this.ctx;
    ctx.input.lock('tuning:1_2', { move: true, look: true });
    ctx.player.controlsCamera = false;
    // glide from her eyes onto the bench
    ctx.player.camera.updateMatrixWorld();
    ctx.player.camera.getWorldPosition(this.cam.position);
    ctx.player.camera.getWorldQuaternion(this.cam.quaternion);
    this.cam.fov = ctx.player.camera.fov;
    this.cam.updateProjectionMatrix();
    ctx.activeCamera = this.cam;
    this.benchCam = true;
    this.move.to(this.cam, SHOT_BENCH, 1.5);
    this.standOnBench();
    this.figure.visible = false; // the passer-by is gone when she next looks
    if (!(await this.wait(1.4))) return;

    // the work talk (Leah opening the unit up; Okoye from the counter)
    const done = await ctx.dialogue.play('1_2_work');
    if (!this.alive || !done) return;
    if (!(await this.wait(0.6))) return;
    // Okoye clicks the radio off: the shop goes quiet
    ctx.audio.play('sfx.shop.radio_off', { volume: MIX.radioOff, position: _v.set(RADIO[0], RADIO[1] + 0.15, RADIO[2]), refDistance: 1.5 });
    this.radioH?.stop({ fade: 0.08 });
    this.radioHissH?.stop(0.08);
    this.radioMat.emissive.set('#000000');
    if (!(await this.wait(1.2))) return;

    // tuning
    const tune = this.tuning!;
    ctx.objectives.set('1_2_tune');
    this.move.to(this.cam, SHOT_TUNE, 3.0);
    tune.start();
    let scared = false;
    while (!tune.state.done) {
      if (!(await this.wait(0.05))) return;
      if (!scared && (tune.state.progress >= 0.3 || (tune.state.match > 0.97 && tune.state.held > 0.25))) {
        scared = true;
        if (!(await this.scare(tune))) return;
      }
    }
    tune.stop(0.8);
    ctx.objectives.clear();
    this.humH?.setVolume(MIX.hum, 1.5);
    if (!(await this.wait(1.6))) return;

    // the phone buzzes: Peter
    const text = ctx.data.dialogue.texts?.['1_2_text_peter'];
    ctx.audio.play('sfx.phone.buzz', { volume: MIX.buzz });
    if (!(await this.wait(0.9))) return;
    if (text) ctx.hud.showMessage(ctx.data.dialogue.speakers[text.from]?.name ?? text.from.toUpperCase(), text.text);
    if (!(await this.wait(5.5))) return;
    ctx.hud.hidePhone();
    if (!(await this.wait(0.8))) return;

    // time skip to dusk: the held shot of the window, then on
    ctx.input.unlock('tuning:1_2');
    this.benchCam = false;
    const played = await ctx.cutscenes.play('1_2_dusk');
    if (!this.alive || !played) return;
    void this.requestScene(ctx.scenes.nextInOrder(this.id) ?? 'end', { fadeOut: 0 });
  }

  /** The bench suit switches itself on: a hush, then the burst on a cut to it. False if the scene ended. */
  private async scare(tune: TuningMinigame): Promise<boolean> {
    const ctx = this.ctx;
    tune.state.frozen = true;
    tune.level = 0.1;
    this.humH?.setVolume(MIX.hum * 0.35, 0.6);
    if (!(await this.wait(1.3))) return false;
    // the burst: a hard cut to the suit on the sound
    const calm = ctx.settings.get('reduceFlashing');
    ctx.audio.play('sfx.suit.burst', { volume: MIX.burst, position: this.suitPos, refDistance: 1.2 });
    this.move.to(this.cam, SHOT_SUIT, 0);
    this.suitStaticMat.emissiveIntensity = calm ? 0.7 : 1.1;
    if (this.suitStatic) this.suitStatic.visible = true;
    this.flicker = 0;
    this.burstK = calm ? 0.12 : 0.32;
    tune.knock(0.2);
    if (!(await this.wait(1.25))) return false;
    // it dies; back on the scope, the trace thrown off
    if (this.suitStatic) this.suitStatic.visible = false;
    this.move.to(this.cam, SHOT_TUNE, 0);
    tune.state.frozen = false;
    tune.level = 1;
    return true;
  }

  update(dt: number, ctx: GameContext): void {
    this.t += dt;
    // Okoye: jaw on his lines, a slow turn toward Leah
    if (this.talking) {
      this.talkT += dt;
      talk(this.okoye, lipFlap(this.talkT, 1.3));
    } else if (this.talkT > 0) {
      this.talkT = 0;
      talk(this.okoye, 0);
    }
    const p = ctx.player.position;
    const want = THREE.MathUtils.clamp(Math.atan2(p.x - OKOYE[0], p.z - OKOYE[2]), -OKOYE_TURN, OKOYE_TURN);
    this.okoyeYaw += (want - this.okoyeYaw) * Math.min(1, dt * 1.2);
    this.okoye.rotation.y = this.okoyeYaw;

    // the suit sliding across the counter
    if (this.slideT >= 0) {
      this.slideT += dt;
      const k = Math.min(1, this.slideT / SLIDE_SECONDS);
      const e = 1 - (1 - k) * (1 - k) * (1 - k);
      this.suit.position.set(SLIDE_FROM[0] + (SLIDE_TO[0] - SLIDE_FROM[0]) * e, SLIDE_FROM[1], SLIDE_FROM[2] + (SLIDE_TO[2] - SLIDE_FROM[2]) * e);
      this.suit.rotation.y = 0.3 - 0.45 * e;
      if (k >= 1) {
        this.slideT = -1;
        ctx.flags.set('1_2_slid', true);
      }
    }

    // the clock
    if (this.t >= this.clockNext) {
      this.clockNext += 1;
      ctx.audio.play('sfx.shop.clock', { volume: MIX.clock, position: _v.set(CLOCK[0], CLOCK[1], CLOCK[2]), refDistance: 1.5, rate: this.t % 2 < 1 ? 1 : 0.93, noCaption: true });
    }

    // bench camera and the minigame
    if (this.benchCam) this.move.update(this.cam, dt);
    this.tuning?.update(dt);

    // the burst's lamp flicker (reduce flashing: one soft dip), the screen static
    let lamp = 1;
    if (this.flicker >= 0) {
      this.flicker += dt;
      const f = this.flicker;
      if (ctx.settings.get('reduceFlashing')) lamp = 1 - 0.4 * Math.sin(Math.min(1, f / 1.2) * Math.PI);
      else lamp = f < 1.1 ? (Math.sin(f * 41) > 0.2 ? 0.25 : 1) * (0.6 + 0.4 * Math.min(1, f / 1.1)) : 1;
      if (f > 1.4) this.flicker = -1;
    }
    this.lampLight.intensity = LAMP_POWER * lamp;
    this.lampMat.emissive.copy(LAMP_GLOW).multiplyScalar(lamp);
    if (this.burstK > 0) {
      this.burstK = Math.max(0, this.burstK - dt * 0.3);
      ctx.renderer.setStatic('1_2.suit', this.burstK);
    }

    // dusk
    if (this.duskRate > 0 && this.dusk < 1) {
      this.dusk = Math.min(1, this.dusk + dt * this.duskRate);
      this.applyDusk(ease(this.dusk));
    }
  }

  /** Day (0) to dusk (1): the window light warms and dies, the room's batten takes over, the street lamp comes on. */
  private applyDusk(k: number): void {
    this.windowLight.color.copy(WINDOW_DAY).lerp(WINDOW_DUSK, k);
    this.windowLight.intensity = WINDOW_POWER + (WINDOW_POWER_DUSK - WINDOW_POWER) * k;
    this.battenLight.intensity = BATTEN_POWER * (1 + 0.5 * k);
    const bg = this.scene.background as THREE.Color | null;
    if (bg) bg.copy(BG_DAY).lerp(BG_DUSK, k);
    const fog = this.scene.fog as THREE.Fog | null;
    if (fog) fog.color.copy(BG_DAY).lerp(BG_DUSK, k);
    if (this.ambient) this.ambient.intensity = (this.def.environment?.ambient.intensity ?? 0.5) * (1 - 0.55 * k);
    this.glassMat.emissive.copy(GLASS_DAY).lerp(GLASS_DUSK, k);
    const sk = STREET_DAY + (STREET_DUSK - STREET_DAY) * k;
    for (let i = 0; i < this.streetMats.length; i++) {
      const m = this.streetMats[i];
      m.emissive.copy(m.userData.dayEmissive as THREE.Color).multiplyScalar(sk);
    }
    const lampOn = k > 0.55 ? Math.min(1, (k - 0.55) / 0.2) : 0;
    this.streetLamp.intensity = STREETLAMP_POWER * lampOn;
    this.sodiumMat.emissive.setRGB(1.0 * lampOn, 0.62 * lampOn, 0.25 * lampOn);
    this.sodiumGlow.opacity = 0.35 * lampOn;
  }

  exit(ctx: GameContext): void {
    for (const off of this.offs) off();
    this.offs = [];
    for (const s of this.sounds) s.stop(0.3);
    this.sounds = [];
    this.radioH = this.radioHissH = this.humH = null;
    this.tuning?.stop(0.2);
    ctx.renderer.setStatic('1_2.suit', 0);
    this.talking = false;
    this.benchCam = false;
    this.running = false;
    if (ctx.hud.message) ctx.hud.hidePhone();
  }

  dispose(): void {
    super.dispose();
    this.tuning?.dispose();
    this.tuning = null;
    for (const m of this.ownMats) m.dispose();
    this.ownMats = [];
  }
}
