import * as THREE from 'three';
import { BaseScene, cellOf } from '../core/BaseScene';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import type { CullZoneDef, SetPlacement } from '../data/schema';
import { createPS1Material } from '../rendering/ps1Material';
import { CULL_STRIDE, ViewCuller } from './blocks/viewCull';
import { CellDraw } from './blocks/cellDraw';
import type { ViewPortal, ViewZone } from './blocks/viewCull';
import { buildingVolumes, stripHidden, stripUnseen } from './blocks/stripHidden';
import { staticBreath } from './apartmentNight/screenBleed';
import { SUIT_ASSETS } from '../suit/SuitOverlay';
import { lifeKeep, routeKeep, suitPose, type SuitPose } from './route/petersRouteLogic';
import { CityLife, lifeCells } from './blocks/cityLife';

/**
 * 2.2 Peter's Route (script.md 2.2). Day, flat grey tension: Leah walks the way home Peter
 * narrated on the phone in 1.5 and 1.6, the noodle place, the burned bus, the underpass, and
 * finds what is left of him there.
 *
 * THE SET: the curfew route by day (sets.json `curfew_route`, the 1.3 rows: Cutler Street from
 * her street's south end to its east end; route/petersRouteLogic.ts `routeKeep` leaves out Main
 * Street and the far end's facades and barriers) and on top sets.json `peter_route`: the
 * underpass on Fifth where Cutler runs out (art/props/build_act2_kit.py SM_Underpass, its portal
 * on x 66.5, the tunnel east to the closure at x 85), its flood (SM_Underpass_Water, the row's
 * `water`: her steps splash from the shoreline in), the noodle place's dead sign and lantern on
 * the shuttered shopfront, the scuffs and the lanyard's clip by the bus, the scrape marks from
 * the bus into the underpass, and the barriers that close Harlow's mouth and her street's
 * footway behind her (the walk is linear; every barrier is a visible prop with its UCX).
 * Drawn like 1.3: one batch set per 6 m cell of pivots, culled by ViewCuller with the set's
 * zones and portals (peter_route `cull`) on the drawn camera pose (beforeRender); faces pressed
 * into a neighbour's mass and faces nobody can see from where she can stand are stripped at
 * load (blocks/stripHidden.ts). The underpass is flushed on its own and darkened
 * (`underpassShade`): out of the daylight the hemisphere and the sun would light it as the street.
 *
 * LIGHT (four): the overcast sky, the sun behind it, the underpass's one live fluorescent over
 * the flood, and Peter's screen in the water (`suit_glow`, breathing with its static).
 *
 * FLOW (scenes.json 2_2, dialogue.json 2_2_*, objectives 2_2_*):
 *  1. She starts at her street's south end (objective "Walk Peter's route home"). Passing the
 *     noodle place (trigger 2_2_noodle) she says to herself "Noodle place. Bus."; at the bus
 *     (2_2_bus) she stops: "This is where he said it was behind him." (objective: look around the bus).
 *  2. The clues (interactables, no lines: none are scripted): the scuffs by the bus's rear
 *     wheel and the lanyard's broken clip on the road; each pushes her view in (`clueFov`) and
 *     holds (`clueHold`). With both seen the objective is the scrape marks, which lead east
 *     along Cutler into the underpass.
 *  3. The suit's static is heard from the underpass's mouth (sounds suit_static). Halfway, in
 *     ankle-deep water, Peter's suit lies screen up, static still playing, straps torn, the red
 *     lanyard snagged in the strap (SM_PeterSuit_Flooded). When she sees it (within `seeRange`
 *     and `seeDeg` of her view, or `sawNear` whatever her look) "Oh, Peta." (flag 2_2_saw_suit).
 *  4. "Turn it over" plays cutscene 2_2_suit: her look glides down as she kneels (two sloshes),
 *     her hands turn it (emit 2_2.flip: the suit rolls over in `flipSeconds`), a cut on a cine
 *     tone to a low insert on its back (the module, the lanyard), back to her eyes as her hands
 *     draw the memory module (emit 2_2.pull: `pullSeconds`), and the glide back to first person.
 *     Then a held beat (`endHold`), the fade (`endFade`) and the next scene in order (2.3).
 *     As her hands reach it (emit 2_2.frame) the scare (script.md Scare map, 2.2; dread, not a
 *     jump): scares.json `2_2_frozen_frame` (screenFlash): his screen's static stutters and holds
 *     a frozen frame from that night, Peter with a tall shape right behind him
 *     (tex.screen.frozen, art/ui/build_screen_frames.py, at `frameGain`), then the static is
 *     back. Not on a skip (its end state is black).
 *  The suit's hiss in the water starts (and is captioned) only within `staticFrom` m of it.
 *
 * Unreal: the curfew route's level by day with the underpass sub-level (L_PetersRoute); the
 * triggers and interactables from DT_Triggers / DT_Interactables, the cut a Level Sequence
 * (DT_CutsceneEvents 2_2_suit_*); the flip and the pull keyed on its event track.
 */


interface Batch {
  mesh: THREE.Mesh;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
}

const _box = new THREE.Box3();
const _eye = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _to = new THREE.Vector3();
/** The eye's height range for stripUnseen (m, world): a crouch to a little over a standing eye. */
const EYE_LOW = 0.5;
const EYE_HIGH = 2.2;
/** SM_PeterSuit_Flooded's height (m): the flip turns it about its middle. */
const SUIT_H = 0.189;
const DEAD_LENS = '#2c2a26';
const DARK_GLASS = '#14181a';

export default class PetersRoute extends BaseScene {
  readonly assets = [
    ...this.setAssets('curfew_route', 'peter_route', 'curfew_life'),
    'model.citizen.a', 'model.citizen.b', 'model.citizen.c', 'model.citizen.d', 'model.citizen.e', 'model.citizen.f',
    'model.prop.peter_suit_flooded', 'model.prop.memory_module', 'model.arms.leah',
    'amb.street.wind', 'amb.street.wires', 'amb.street.traffic', 'sfx.2_2.suit.static', 'sfx.drip', 'sfx.buzz.tube',
    'sfx.2_2.slosh', 'sfx.2_2.module', 'sfx.cine.tone', 'sfx.footstep.water', 'sfx.voice.murmur',
    'sfx.2_2.frame', 'tex.screen.frozen',
    ...SUIT_ASSETS,
  ];

  private batches: Batch[] = [];
  /** The lived-in layer's moving parts (steam, the watchers at the windows; the sign is dead by day). */
  private life!: CityLife;
  /** The street's people (scenes.json 2_2 cast on their marks): drawn inside the fog only. */
  private people: THREE.Object3D[] = [];
  private peopleFar = 40;
  private batchRec = new Float64Array(0);
  /** One multi-draw call per material for the cells (blocks/cellDraw.ts); `batches[i].mesh.visible` is passed on by `cells.sync()`. */
  private cells: CellDraw | null = null;
  private culler!: ViewCuller;
  /** Triangles dropped by stripHidden / stripUnseen at load (debug, smoke). */
  stripped = 0;
  private readonly n: Record<string, number> = {};
  private suitLight: THREE.PointLight | null = null;
  private suitLightBase = 0;
  /** The suit: its mark's frame (`suitBase`), the flip pivot in it at its middle, the model under that. */
  private readonly suitBase = new THREE.Group();
  private readonly flipper = new THREE.Group();
  private suitModel!: THREE.Object3D;
  private screenMat: THREE.MeshLambertMaterial | null = null;
  private screen: THREE.Mesh | null = null;
  private picture: { image: THREE.Mesh; material: THREE.MeshLambertMaterial } | null = null;
  /** The suit's hiss in the water has started (within `staticFrom`; read by the smoke test). */
  staticOn = false;
  /** The scene time the frozen frame showed on his screen (scare 2_2_frozen_frame), -1 not yet (smoke). */
  frameAt = -1;
  private module: THREE.Object3D | null = null;
  private readonly suitAt = new THREE.Vector3();
  private readonly pose: SuitPose = { lift: 0, roll: 0, pull: 0 };
  private flipT = -1;
  private pullT = -1;
  private t = 0;
  private clueUntil = -1;
  private dripNext = 0;
  private beds: AudioHandle[] = [];
  private bedLevel: number[] = [];
  private inTunnel = false;
  private ending = false;
  /** True once she has seen the suit (read by the smoke test). */
  sawSuit = false;

  constructor(ctx: GameContext) {
    super('2_2', ctx);
  }

  private tv(key: string, fallback: number): number {
    return (this.n[key] = this.tuningValue(key, fallback));
  }

  /** The corners of every box the eye can stand in (flat x, y, z) for stripUnseen: the cull zones' `stand` rects. */
  private eyeCorners(zones: readonly CullZoneDef[]): number[] {
    const out: number[] = [];
    for (const z of zones) {
      for (const r of z.stand ?? z.rects) {
        for (const x of [r.minX, r.maxX]) for (const zz of [r.minZ, r.maxZ]) for (const y of [EYE_LOW, EYE_HIGH]) out.push(x, y, zz);
      }
    }
    return out;
  }

  async load(ctx: GameContext): Promise<void> {
    for (const [k, f] of TUNING) this.tv(k, f);
    const lights = this.addLights(this.def.lights);
    this.suitLight = (lights.get('suit_glow') as THREE.PointLight | undefined) ?? null;
    this.suitLightBase = this.suitLight?.intensity ?? 0;

    const set = ctx.data.sets?.sets.peter_route;
    const fogFar = this.def.environment?.fog?.far ?? 40;
    const zones: ViewZone[] = (set?.cull?.zones ?? []).map((z) => ({ id: z.id, rects: z.rects.map((r) => ({ minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ })) }));
    const portals: ViewPortal[] = (set?.cull?.portals ?? []).map((p) => ({ a: p.a, b: p.b, z: p.z, x1: p.x1, x2: p.x2 }));
    this.culler = new ViewCuller(zones, portals, fogFar);

    // by day the street lamps are dead glass; the doors' panes dark; the underpass's fitting and its daylight slit lit
    const deadLens = this.own(createPS1Material({ color: DEAD_LENS, noSnap: true }));
    const glass = this.own(createPS1Material({ color: DARK_GLASS, noSnap: true }));
    const tunnelLight = this.own(createPS1Material({ color: '#000000', emissive: '#c8d4d0', noSnap: true }));
    const emit = (p: SetPlacement) => (p.emit === 'underpass' ? tunnelLight : p.emit === 'glass' ? glass : p.emit ? deadLens : undefined);

    // the route and the additions, one batch set per culling cell of pivots
    const cell = set?.cullCell ?? 6;
    const route = this.setPlacements('curfew_route');
    const extra = this.setPlacements('peter_route');
    const cells = new Map<string, { a: Set<number>; b: Set<number> }>();
    const bucket = (p: SetPlacement, i: number, which: 'a' | 'b') => {
      const key = cellOf(p.pos[0], p.pos[2], cell);
      let c = cells.get(key);
      if (!c) cells.set(key, (c = { a: new Set(), b: new Set() }));
      c[which].add(i);
    };
    for (let i = 0; i < route.length; i++) if (routeKeep(route[i])) bucket(route[i], i, 'a');
    for (let i = 0; i < extra.length; i++) if (extra[i].tag !== 'underpass') bucket(extra[i], i, 'b');
    const stripMe: Batch[] = [];
    for (const c of cells.values()) {
      this.placeSet('curfew_route', { filter: (_p, i) => c.a.has(i), emit });
      this.placeSet('peter_route', { filter: (_p, i) => c.b.has(i), emit });
      for (const mesh of this.flushProps()) stripMe.push(this.batch(mesh));
    }
    // faces nobody can see go (as 1.3): pressed into a neighbour's mass, turned away from everywhere she can stand
    const volumes = buildingVolumes(this.collision.boxes);
    const eyes = this.eyeCorners(set?.cull?.zones ?? []);
    for (const b of stripMe) {
      const before = b.mesh.geometry.getAttribute('position').count / 3;
      let geo = stripHidden(b.mesh.geometry, volumes);
      if (!b.mesh.name.endsWith(':cut')) {
        const seen = stripUnseen(geo, eyes);
        if (seen !== geo && geo !== b.mesh.geometry) geo.dispose();
        geo = seen;
      }
      if (geo !== b.mesh.geometry) {
        b.mesh.geometry.dispose();
        b.mesh.geometry = geo;
      }
      this.stripped += before - geo.getAttribute('position').count / 3;
    }
    // the lived-in layer (sets.json curfew_life, blocks/cityLife.ts) on the fronts this scene lays
    this.life = new CityLife({ night: false, own: (m) => this.own(m) });
    const lifeSet = ctx.data.sets?.sets.curfew_life;
    for (const list of lifeCells(this.setPlacements('curfew_life'), lifeSet?.cullCell ?? 12, lifeKeep)) {
      this.placeSet('curfew_life', { filter: (_p, i) => list.has(i), emit: this.life.emit, each: this.life.take });
      for (const mesh of this.flushProps()) {
        if (mesh.name.endsWith(':cut')) mesh.castShadow = false;   // the cards throw no shadow
        this.batch(mesh);
      }
    }
    this.life.finish(this.scene, lifeSet?.glows ?? [], (m, geo) => this.ownGeometry(m, geo), (id) => ctx.assets.getTexture(id));
    // the street's people: each on its mark in its cast row's take (a queue's wait, a stare), solid but soft
    this.peopleFar = fogFar - 2.5;
    for (const id of this.castIds()) {
      const c = this.castMember(id);
      if (!c?.mark) continue;
      const mk = this.mark(c.mark);
      const obj = this.addModel(c.model, mk.pos, mk.yaw, { name: id });
      this.playIdle(obj, c.takes?.idle || undefined, 1.1 + 0.87 * this.people.length);
      this.people.push(obj);
      this.collision.addBox({ min: new THREE.Vector3(mk.pos[0] - 0.3, mk.pos[1], mk.pos[2] - 0.3), max: new THREE.Vector3(mk.pos[0] + 0.3, mk.pos[1] + 1.85, mk.pos[2] + 0.3), soft: true, name: id });
    }
    // the underpass on its own batches, out of the daylight
    this.placeSet('peter_route', { filter: (p) => p.tag === 'underpass', emit });
    for (const mesh of this.flushProps()) {
      const m = mesh.material as THREE.MeshLambertMaterial;
      if (m.isMeshLambertMaterial && m !== tunnelLight) m.color.multiplyScalar(this.n.underpassShade);
      this.batch(mesh);
    }
    this.batchRec = new Float64Array(this.batches.length * CULL_STRIDE);
    for (let i = 0; i < this.batches.length; i++) {
      const b = this.batches[i];
      this.culler.writeRecord(this.batchRec, i * CULL_STRIDE, b, b.minY, b.maxY);
    }
    // the cells that share a material are drawn with one multi-draw call (the picture is the same)
    this.cells = new CellDraw(this.scene, this.batches.map((b) => b.mesh), ctx.renderer.multiDraw);

    // Peter's suit in the water: its mark's frame, a pivot at its middle (the flip), the model
    const mk = this.mark('peter_suit');
    this.suitBase.position.set(mk.pos[0], mk.pos[1], mk.pos[2]);
    this.suitBase.rotation.y = THREE.MathUtils.degToRad(mk.yaw);
    this.suitAt.set(mk.pos[0], mk.pos[1] + SUIT_H, mk.pos[2]);
    this.scene.add(this.suitBase);
    this.suitBase.add(this.flipper);
    this.suitModel = this.addModel('model.prop.peter_suit_flooded', [0, 0, 0], 0);
    this.flipper.add(this.suitModel);
    this.suitModel.position.set(0, -SUIT_H / 2, 0);
    let screen: THREE.Mesh | null = null;
    let socket: THREE.Object3D | null = null;
    this.suitModel.traverse((o) => {
      if (!screen && (o as THREE.Mesh).isMesh && o.name.startsWith('emit_screen')) screen = o as THREE.Mesh;
      if (!socket && o.name === 'SOCKET_Module') socket = o;
    });
    if (screen) {
      this.screen = screen;
      this.screenMat = this.liveScreen(screen, undefined, this.n.suitScreenGain, '#c8d2d8');
      // the frozen frame from that night, on a copy of the glass (hidden until the scare)
      this.picture = this.screenPicture(screen, ctx.assets.getTexture('tex.screen.frozen'), this.n.frameGain, '#c8d2d8');
    }
    if (socket) {
      this.module = this.addModel('model.prop.memory_module', [0, 0, 0], 0);
      (socket as THREE.Object3D).add(this.module);
      this.module.position.set(0, 0, 0);
      this.module.rotation.set(0, 0, 0);
    }
    this.applySuit();
  }

  private batch(mesh: THREE.Mesh): Batch {
    mesh.geometry.computeBoundingBox();
    _box.copy(mesh.geometry.boundingBox!);
    const b = { mesh, minX: _box.min.x, maxX: _box.max.x, minZ: _box.min.z, maxZ: _box.max.z, minY: _box.min.y, maxY: _box.max.y };
    this.batches.push(b);
    return b;
  }

  /** The module drawn out with her hands: held for the warm-up. */
  heldProps(): readonly THREE.Object3D[] {
    return this.module ? [this.module] : [];
  }

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    this.t = 0;
    this.flipT = this.pullT = -1;
    this.clueUntil = -1;
    this.ending = false;
    this.inTunnel = false;
    this.sawSuit = !!ctx.flags.get('2_2_saw_suit');
    const taken = !!ctx.flags.get('2_2_module');
    this.pose.roll = taken ? 1 : 0;
    this.pose.pull = taken ? 1 : 0;
    this.pose.lift = 0;
    this.applySuit();
    this.dripNext = 2;
    // the street's day beds (loops, stopped with the scene) and the suit in the water
    this.bedLevel = [this.n.bedWind, this.n.bedWires, this.n.bedTraffic];
    this.beds = [
      this.loop('amb.street.wind', { volume: this.n.bedWind, noCaption: true, fadeIn: 3 }),
      this.loop('amb.street.wires', { volume: this.n.bedWires, noCaption: true, fadeIn: 3 }),
      this.loop('amb.street.traffic', { volume: this.n.bedTraffic, noCaption: true, fadeIn: 4 }),
    ];
    // the suit's hiss starts once she is near enough to hear it (update)
    this.staticOn = false;
    this.frameAt = -1;
    this.playSound('tube', { noCaption: true });
    if (this.screen && this.picture) ctx.scares.target('2_2_suit_screen', { image: this.picture.image, hide: [this.screen], materials: [this.picture.material] });
    this.on('scare:start', ({ id }) => {
      if (id === FRAME_SCARE) this.frameAt = this.t;
    });

    this.on('custom', ({ event, payload }) => {
      if (event === '2_2.clue') this.clue(ctx, (payload as { at?: string } | undefined)?.at ?? '');
      else if (event === '2_2.underpass') this.reachedUnderpass(ctx);
      // her hands reach it: the frozen frame (not on a skip: the skip applies its end state in black)
      else if (event === '2_2.frame') {
        if (ctx.fade.level < 0.5) void ctx.scares.play(FRAME_SCARE);
      } else if (event === '2_2.flip') this.flipT = 0;
      else if (event === '2_2.pull') this.pullT = 0;
      else if (event === '2_2.done') void this.finish(ctx);
    });
    // her line at the bus ends on "look around the bus": not if she is already further on
    this.on('dialogue:sequenceEnd', ({ id }) => {
      if (id !== '2_2_behind') return;
      if (ctx.flags.get('2_2_saw_suit')) {
        if (!ctx.flags.get('2_2_module')) ctx.objectives.set('2_2_suit', { quiet: true });
      } else if (ctx.flags.get('2_2_scuffs') && ctx.flags.get('2_2_clip')) ctx.objectives.set('2_2_follow', { quiet: true });
    });
    // a skip lands the end state: the suit turned, the module gone
    this.on('cutscene:end', ({ skipped }) => {
      if (!skipped) return;
      ctx.scares.stop(FRAME_SCARE);
      this.flipT = this.pullT = -1;
      this.pose.roll = this.pose.pull = 1;
      this.pose.lift = 0;
      this.applySuit();
    });
  }

  /** A clue looked at: her view pushes in and holds; both seen, the marks are the way on. */
  private clue(ctx: GameContext, _at: string): void {
    ctx.player.fovTarget = this.n.clueFov;
    ctx.player.fovRate = this.n.clueRate;
    this.clueUntil = this.t + this.n.clueHold;
    if (ctx.flags.get('2_2_scuffs') && ctx.flags.get('2_2_clip') && !ctx.flags.get('2_2_saw_suit')) ctx.objectives.set('2_2_follow');
  }

  private reachedUnderpass(ctx: GameContext): void {
    // walked past the bus without stopping at the clues: the marks still lead here
    if (!ctx.flags.get('2_2_saw_suit') && ctx.objectives.current !== '2_2_follow') ctx.objectives.set('2_2_follow');
  }

  /** The module is in her hand: a held beat, the fade, on to 2.3. */
  private async finish(ctx: GameContext): Promise<void> {
    if (this.ending) return;
    this.ending = true;
    if (!(await this.wait(this.n.endHold))) return;
    for (let i = 0; i < this.beds.length; i++) this.beds[i].setVolume(0, this.n.endFade);
    ctx.objectives.clear();
    await ctx.fade.to(1, this.n.endFade);
    if (!this.alive) return;
    void this.advance({ fadeOut: 0 });
  }

  private applySuit(): void {
    suitPose(this.pose, this.flipper, SUIT_H);
    if (this.module) {
      this.module.position.y = this.pose.pull * 0.07;
      this.module.visible = this.pose.pull < 1;
    }
  }

  update(dt: number, ctx: GameContext): void {
    this.teachRun(ctx, dt);
    this.t += dt;
    this.life.update(dt, !!ctx.settings.get('reduceFlashing'));
    // a clue's push eases back
    if (this.clueUntil >= 0 && this.t >= this.clueUntil) {
      this.clueUntil = -1;
      ctx.player.fovTarget = null;
    }
    // the flip and the pull (cutscene 2_2_suit's events)
    if (this.flipT >= 0) {
      this.flipT += dt;
      const k = Math.min(1, this.flipT / Math.max(0.05, this.n.flipSeconds));
      const e = k * k * (3 - 2 * k);
      this.pose.roll = e;
      this.pose.lift = Math.sin(Math.PI * e);
      if (k >= 1) {
        this.flipT = -1;
        this.pose.lift = 0;
      }
      this.applySuit();
    }
    if (this.pullT >= 0) {
      this.pullT += dt;
      const k = Math.min(1, this.pullT / Math.max(0.05, this.n.pullSeconds));
      this.pose.pull = k < 1 ? k * k * 0.9 : 1;
      if (k >= 1) this.pullT = -1;
      this.applySuit();
    }
    // Peter's screen in the water: its light breathes with its static
    const calm = !!ctx.settings.get('reduceFlashing');
    const k = staticBreath(this.t, 22, calm);
    if (this.suitLight) this.suitLight.intensity = this.suitLightBase * (this.pose.roll > 0.5 ? 0.25 : 0.75 + 0.25 * k);
    if (this.screenMat && this.pose.roll > 0.5) this.screenGain(this.screenMat, this.n.suitScreenGain * 0.3, dt);
    // the leak dripping into the flood
    if (this.t >= this.dripNext) {
      this.dripNext = this.t + this.n.dripEvery * (0.6 + 0.8 * Math.random());
      this.playSound('drip', { noCaption: true });
    }
    // inside the underpass the street's beds fall away
    const p = ctx.player.position;
    // the suit's hiss in the water: heard (and captioned) from the underpass's mouth, never from the far end
    if (!this.staticOn) {
      const dx = p.x - this.suitAt.x;
      const dz = p.z - this.suitAt.z;
      if (dx * dx + dz * dz < this.n.staticFrom * this.n.staticFrom) {
        this.staticOn = true;
        this.playSound('suit_static', { fadeIn: 2 });
      }
    }
    const inside = p.x > 67.5;
    if (inside !== this.inTunnel) {
      this.inTunnel = inside;
      for (let i = 0; i < this.beds.length; i++) this.beds[i].setVolume(this.bedLevel[i] * (inside ? this.n.tunnelBeds : 1), 1.5);
    }
    // seeing the suit: "Oh, Peta."
    if (!this.sawSuit && ctx.state === 'playing') {
      ctx.player.camera.getWorldPosition(_eye);
      ctx.player.camera.getWorldDirection(_fwd);
      _to.copy(this.suitAt).sub(_eye);
      const d = _to.length();
      const look = d > 0 ? _to.dot(_fwd) / d : 0;
      const inView = d < this.n.seeRange && look > Math.cos(THREE.MathUtils.degToRad(this.n.seeDeg)) && !this.collision.raycast(_eye, _to.normalize(), d - 0.3);
      if (inView || Math.hypot(p.x - this.suitAt.x, p.z - this.suitAt.z) < this.n.sawNear) {
        this.sawSuit = true;
        ctx.flags.set('2_2_saw_suit', true);
        void ctx.dialogue.play('2_2_peta');
      }
    }
  }

  beforeRender(ctx: GameContext): void {
    const cam = ctx.activeCamera;
    cam.getWorldPosition(_eye);
    cam.getWorldDirection(_fwd);
    const c = this.culler;
    c.setEyeFrom(_eye, _fwd);
    const br = this.batchRec;
    for (let i = 0; i < this.batches.length; i++) this.batches[i].mesh.visible = c.boxVisible(br, i * CULL_STRIDE);
    this.cells?.sync();
    for (let i = 0; i < this.people.length; i++) {
      const o = this.people[i];
      o.visible = Math.hypot(o.position.x - _eye.x, o.position.z - _eye.z) < this.peopleFar;
    }
  }

  exit(ctx: GameContext): void {
    ctx.player.fovTarget = null;
    this.beds = [];
  }
}

/** scares.json: the frozen frame on Peter's screen (2.2's dread beat). */
const FRAME_SCARE = '2_2_frozen_frame';

/** The tuning keys read once at load (scenes.json 2_2 `tuning`) and their fallbacks. */
const TUNING: [string, number][] = [
  ['staticFrom', 16], ['frameGain', 1.3],
  ['underpassShade', 0.5], ['seeRange', 9], ['seeDeg', 14], ['sawNear', 2.6], ['clueFov', 40], ['clueHold', 2.4], ['clueRate', 2.2],
  ['bedWind', 0.1], ['bedWires', 0.05], ['bedTraffic', 0.06], ['tunnelBeds', 0.4], ['dripEvery', 3.4], ['suitScreenGain', 0.85],
  ['flipSeconds', 0.9], ['pullSeconds', 0.7], ['endHold', 1.6], ['endFade', 2.4],
];

