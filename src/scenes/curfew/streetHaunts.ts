import * as THREE from 'three';
import type { GameContext } from '../../core/Game';
import type { GlowDef } from '../../data/schema';
import { createPS1Material } from '../../rendering/ps1Material';
import { buildGlowMeshes, flushGlow, setGlowQuad } from './nightDressing';
import type { GlowMesh } from './nightDressing';

/**
 * 1.3's haunts (src/data/haunts.json, pool `1_3_street`: three of these six a playthrough). Small
 * wrong things she can walk past without ever noticing; none stops her, none has a sting, none
 * changes while she can see it change unless the change is a light going on or off.
 *
 *  - 1_3_windows: every lit window at Harlow's foot shows the same man's back. Looked at and looked
 *    away from, he has turned round in all of them; the next time every head is tipped over; then dark.
 *  - 1_3_pacing_window: one lit window across Harlow keeps `lead` m ahead of her, him in it.
 *  - 1_3_shop_tv: the set outside the closing-down video shop shows her own back, live, from
 *    somebody's height; nearer each time she looks again. Behind her there is nobody.
 *  - 1_3_parked_car: a parked car's tail lights come on as she walks up; past it, its headlights.
 *  - 1_3_bus_riders: riders with lit screens on the burned bus, going out one by one as she nears.
 *  - 1_3_city_hush: every siren, the rain and her suit stop dead for a breath (the scene does the cut).
 *
 * The pictures are glows (scenes.json 1_3 `haunt_*`, tex.window.haunts); the set is a camera pass
 * into a small target of its own, drawn only while the glass is near and in view, a few times a
 * second. No light is added, nothing is allocated per frame. Unreal: a Blueprint per haunt; the
 * set a SceneCapture2D.
 */

/** The set's picture: CCTV coarse, and this many frames a second. */
const FEED_W = 256;
const FEED_H = 192;
const FEED_HZ = 10;
/** The set shows its picture within this (m). */
const FEED_NEAR = 11;
/** Where the picture is taken from: metres behind her, and height, each time she looks again. */
const FEED_BACK = [3.6, 2.4, 1.5, 0.95];
const FEED_UP = [2.5, 2.1, 1.85, 1.8];
/** A rider's screen goes out when she is this near (m), the first to the last. */
const BUS_OUT_FROM = 7.5;
const BUS_OUT_STEP = 1.0;
/** From the first rider to just ahead of the bus's front (m, +x). */
const BUS_NOSE = 3;

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

export interface StreetHaunt {
  /** Seen: within `margin` (NDC) and `range` m with a clear line. */
  seen(x: number, y: number, z: number, margin: number, range: number): boolean;
  /** Stop the city's sound for `s` seconds. */
  hush(s: number): void;
  /** Hide everything but what the set's camera sees (the scene's cull for that eye). */
  cull(cam: THREE.Camera): void;
}

export interface StreetHauntOptions {
  scene: THREE.Scene;
  glows: readonly GlowDef[];
  /** The route's own lit windows (blanked where a haunt's stand). */
  windows: ReadonlyMap<string, GlowMesh>;
  own: <T extends THREE.Material>(m: T) => T;
  ownGeometry: (mesh: THREE.Mesh, geo: THREE.BufferGeometry) => void;
  texture: (id: string) => THREE.Texture;
  /** The set's glass, its body, and the car. */
  glass: THREE.Mesh | null;
  tvAt: THREE.Vector3;
  carAt: THREE.Vector3;
  facadeAt: THREE.Vector3;
  body: THREE.Object3D;
  lead: number;
  hushSeconds: number;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

export class StreetHaunts {
  readonly target: THREE.WebGLRenderTarget;
  /** The drawn ones (smoke, debug). */
  readonly on = new Set<string>();
  /** The windows' stage: 0 backs, 1 turned round, 2 heads over, 3 dark. */
  windowStage = 0;
  /** The set's picture: how often she has looked again (index into FEED_BACK), and its passes drawn. */
  feedStage = 0;
  feedDraws = 0;
  /** The pacing window lit now (-1 none). */
  pace = -1;
  /** Riders whose screens are still lit. */
  riders = 0;
  /** The car: 0 dark, 1 tail lights, 2 between, 3 headlights, 4 done. */
  car = 0;
  /** The hush: seconds left of it (-1: not yet, 0 done). */
  hushLeft = -1;

  private readonly glows: Map<string, GlowMesh>;
  private readonly glassMat: THREE.MeshLambertMaterial;
  private readonly cam = new THREE.PerspectiveCamera(58, FEED_W / FEED_H, 0.08, 26);
  private feedClock = 1;
  private feedSeen = 0;
  private feedAway = 0;
  private winSeen = 0;
  private winAway = 0;
  private paceWant = -1;
  private paceClock = 0;
  private paceSteps = 0;
  private busLevel = new Float32Array(0);
  private busHome = new Float32Array(0);
  private busSeen = 0;
  private carClock = 0;
  private carLevel = 0;
  private hushWait = 0;

  constructor(private readonly o: StreetHauntOptions) {
    this.target = new THREE.WebGLRenderTarget(FEED_W, FEED_H, { minFilter: THREE.LinearFilter, magFilter: THREE.NearestFilter, depthBuffer: true, generateMipmaps: false, samples: 0, type: THREE.UnsignedByteType });
    this.glassMat = o.own(createPS1Material({ color: '#050607', emissive: '#c9e6dc', noSnap: true }));
    this.glassMat.emissiveMap = this.target.texture;
    if (o.glass) {
      o.glass.material = this.glassMat;
      // the whole picture square on the glass, whatever rect of an atlas the model's own shows
      const geo = o.glass.geometry.clone();
      geo.computeBoundingBox();
      const bb = geo.boundingBox!;
      const at = geo.getAttribute('position');
      const uv = geo.getAttribute('uv');
      for (let i = 0; i < at.count; i++) uv.setXY(i, (at.getX(i) - bb.min.x) / (bb.max.x - bb.min.x), (at.getY(i) - bb.min.y) / (bb.max.y - bb.min.y));
      o.glass.geometry = geo;
      o.ownGeometry(o.glass, geo);
    }
    this.glows = buildGlowMeshes(o.scene, o.glows, 'night', o.own, o.ownGeometry, o.texture);
    const bus = this.glows.get('haunt_bus');
    if (bus) {
      this.busLevel = new Float32Array(bus.level.length);
      this.busHome = new Float32Array(bus.level.length * 3);
      const pos = bus.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      pos.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < bus.level.length; i++) {
        for (let k = 0; k < 4; k++) for (let c = 0; c < 3; c++) this.busHome[i * 3 + c] += pos.array[(i * 4 + k) * 3 + c] / 4;
      }
      bus.mesh.frustumCulled = false;
    }
  }

  /** The scene is entered with these drawn; past Harlow (a restore on Cutler) its haunts are behind her. */
  enter(drawn: readonly string[]): void {
    this.on.clear();
    for (const id of drawn) this.on.add(id);
    this.windowStage = this.feedStage = this.feedDraws = this.car = 0;
    this.feedClock = 1;
    this.feedSeen = this.feedAway = this.winSeen = this.winAway = this.paceClock = this.paceSteps = this.busSeen = this.carClock = this.carLevel = this.hushWait = 0;
    this.pace = this.paceWant = this.hushLeft = -1;
    for (const g of this.glows.values()) {
      for (let i = 0; i < g.level.length; i++) setGlowQuad(g, i, 0);
      flushGlow(g);
      g.mesh.visible = false;
    }
    if (this.on.has('1_3_windows')) {
      this.show('haunt_windows_back', 1);
      this.blank('haunt_windows_back');
    }
    if (this.on.has('1_3_pacing_window')) {
      this.show('haunt_pace', 0);
      this.blank('haunt_pace');
    }
    this.riders = 0;
    if (this.on.has('1_3_bus_riders')) {
      this.busLevel.fill(1);
      this.riders = this.busLevel.length;
      this.show('haunt_bus', 1);
    }
    this.glassMat.emissiveIntensity = 0;
  }

  private show(id: string, level: number): void {
    const g = this.glows.get(id);
    if (!g) return;
    g.mesh.visible = true;
    for (let i = 0; i < g.level.length; i++) setGlowQuad(g, i, level);
    flushGlow(g);
  }

  /** The route's own lit windows under a haunt's go dark (on the way in, never in view). */
  private blank(id: string): void {
    const g = this.glows.get(id);
    if (!g) return;
    const at = g.mesh.geometry.getAttribute('position');
    for (const w of this.o.windows.values()) {
      if (!w.id.startsWith('windows_')) continue;
      const pos = w.mesh.geometry.getAttribute('position');
      for (let i = 0; i < w.level.length; i++) {
        for (let k = 0; k < g.level.length; k++) {
          if (Math.hypot(pos.getX(i * w.vpq) - at.getX(k * g.vpq), pos.getY(i * w.vpq) - at.getY(k * g.vpq), pos.getZ(i * w.vpq) - at.getZ(k * g.vpq)) < 0.5) {
            // its own brightness too: nothing may light it again (the TV windows, the curfew's)
            w.c[i] = 0;
            w.level[i] = -1;
            setGlowQuad(w, i, 0);
          }
        }
      }
      flushGlow(w);
    }
  }

  /** `call`: Peter is on the line or ringing; `sirens`: they are wailing and her suit is on. */
  update(dt: number, ctx: GameContext, host: StreetHaunt, call: boolean, sirens: boolean): void {
    if (this.on.has('1_3_windows')) this.updateWindows(dt, ctx, host);
    if (this.on.has('1_3_pacing_window')) this.updatePace(dt, ctx, host);
    if (this.on.has('1_3_bus_riders')) this.updateBus(dt, ctx, host);
    if (this.on.has('1_3_parked_car')) this.updateCar(dt, ctx, host);
    if (this.on.has('1_3_city_hush')) this.updateHush(dt, ctx, host, call, sirens);
    if (this.on.has('1_3_shop_tv')) this.updateFeed(dt, ctx, host);
  }

  private updateWindows(dt: number, ctx: GameContext, host: StreetHaunt): void {
    if (this.windowStage > 2) return;
    const f = this.o.facadeAt;
    if (host.seen(f.x, f.y, f.z, 0.7, 44)) {
      this.winSeen += dt;
      this.winAway = 0;
      if (this.winSeen > 0.5 && this.windowStage > 0) ctx.haunts.notice('1_3_windows');
      return;
    }
    // all of the front out of the picture: the middle and both ends
    const away = !host.seen(f.x, f.y, f.z, 1.5, 90) && !host.seen(f.x - 9, f.y - 6, f.z, 1.2, 90) && !host.seen(f.x + 5, f.y - 6, f.z, 1.2, 90) && !host.seen(f.x + 5, f.y + 7, f.z, 1.2, 90);
    this.winAway = away ? this.winAway + dt : 0;
    if (this.winSeen < 0.5 || this.winAway < 0.35) return;
    this.winSeen = 0;
    this.windowStage++;
    this.show('haunt_windows_back', 0);
    this.show('haunt_windows_front', this.windowStage === 1 ? 1 : 0);
    this.show('haunt_windows_tilt', this.windowStage === 2 ? 1 : 0);
  }

  /** One window's light goes out, a breath of dark, and the next one along comes on. */
  private updatePace(dt: number, ctx: GameContext, host: StreetHaunt): void {
    const g = this.glows.get('haunt_pace');
    if (!g) return;
    const p = ctx.player.position;
    const at = g.mesh.geometry.getAttribute('position');
    let want = -1;
    if (p.x > 43 && p.z > -27 && p.z < 1) {
      let best = Infinity;
      for (let i = 0; i < g.level.length; i++) {
        const d = Math.abs(at.getZ(i * g.vpq) - (p.z + this.o.lead));
        if (d < best) {
          best = d;
          want = i;
        }
      }
    }
    if (want !== this.paceWant) {
      this.paceWant = want;
      if (this.paceClock <= 0) this.paceClock = 0.55;
    }
    if (this.paceClock > 0) {
      this.paceClock -= dt;
      if (this.paceClock <= 0 && this.pace !== this.paceWant) {
        this.pace = this.paceWant;
        this.paceSteps++;
      }
    }
    const lit = this.paceClock > 0 ? -1 : this.pace;
    for (let i = 0; i < g.level.length; i++) {
      const to = i === lit ? 1 : 0;
      const l = g.level[i] + (to - g.level[i]) * Math.min(1, dt * 14);
      setGlowQuad(g, i, Math.abs(l - to) < 0.01 ? to : l);
    }
    flushGlow(g);
    if (lit >= 0 && this.paceSteps > 2) {
      const k = lit * g.vpq;
      if (host.seen(at.getX(k) - 0.6, at.getY(k), at.getZ(k), 0.9, 30)) ctx.haunts.notice('1_3_pacing_window');
    }
  }

  private updateBus(dt: number, ctx: GameContext, host: StreetHaunt): void {
    const g = this.glows.get('haunt_bus');
    if (!g || this.riders === 0) return;
    const p = ctx.player.position;
    ctx.activeCamera.getWorldPosition(_a);
    const pos = g.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const h = this.busHome;
    const near = Math.hypot(p.x - h[0], p.z - h[2]);
    if (near > 26 || p.z < 12) return;
    // through the front window: a point just ahead of the bus (its shell would stop the ray)
    if (host.seen(h[0] + BUS_NOSE, h[1], h[2], 0.9, 24)) this.busSeen += dt;
    if (this.busSeen > 0.5) ctx.haunts.notice('1_3_bus_riders');
    let lit = 0;
    for (let i = 0; i < g.level.length; i++) {
      const x = h[i * 3];
      const z = h[i * 3 + 2];
      // turned to the eye, upright: a cut-out must never show its edge
      const dx = _a.x - x;
      const dz = _a.z - z;
      const d = Math.hypot(dx, dz) || 1;
      const rx = dz / d;
      const rz = -dx / d;
      for (let k = 0; k < 4; k++) {
        const s = k % 2 === 0 ? -0.31 : 0.31;
        pos.setX(i * 4 + k, x + rx * s);
        pos.setZ(i * 4 + k, z + rz * s);
      }
      if (near < BUS_OUT_FROM - i * BUS_OUT_STEP) this.busLevel[i] = Math.max(0, this.busLevel[i] - dt * 5);
      if (this.busLevel[i] > 0) lit++;
      setGlowQuad(g, i, this.busLevel[i]);
    }
    pos.needsUpdate = true;
    flushGlow(g);
    this.riders = lit;
    if (!lit) g.mesh.visible = false;
  }

  private updateCar(dt: number, ctx: GameContext, host: StreetHaunt): void {
    if (this.car > 3) return;
    const c = this.o.carAt;
    const p = ctx.player.position;
    const seen = host.seen(c.x, c.y + 0.5, c.z + (this.car < 2 ? -2.6 : 2.7), 0.85, 20);
    const harlow = p.x > 43;
    if (this.car === 0 && harlow && p.z > c.z - 12 && p.z < c.z - 5 && seen) this.lights(ctx, 1);
    else if (this.car === 1) {
      if (seen) ctx.haunts.notice('1_3_parked_car');
      if (p.z > c.z - 1.5 || !harlow) this.lights(ctx, 2);
    } else if (this.car === 2 && p.z > c.z + 5.5) this.lights(ctx, 3);
    else if (this.car === 3) {
      // on until she has looked at them, or gone round the corner
      this.carClock = seen ? this.carClock + dt : this.carClock;
      if (seen) ctx.haunts.notice('1_3_parked_car');
      if (this.carClock > 1.1 || p.x < c.x - 14) this.lights(ctx, 4);
    }
    const to = this.car === 1 || this.car === 3 ? 1 : 0;
    this.carLevel += (to - this.carLevel) * Math.min(1, dt * 16);
    const g = this.glows.get(this.car < 3 ? 'haunt_car_tail' : 'haunt_car_head');
    if (!g) return;
    g.mesh.visible = this.car > 0 && this.car < 4;
    for (let i = 0; i < g.level.length; i++) setGlowQuad(g, i, this.carLevel);
    flushGlow(g);
  }

  private lights(ctx: GameContext, to: number): void {
    this.car = to;
    if (to === 3) {
      const t = this.glows.get('haunt_car_tail');
      if (t) t.mesh.visible = false;
      this.carLevel = 0;
    }
    if (to === 4) {
      const g = this.glows.get('haunt_car_head');
      if (g) g.mesh.visible = false;
    }
    ctx.audio.play('sfx.1_3.car_lights', { position: this.o.carAt, refDistance: 3, volume: 0.8 });
  }

  private updateHush(dt: number, ctx: GameContext, host: StreetHaunt, call: boolean, sirens: boolean): void {
    if (this.hushLeft === 0) return;
    if (this.hushLeft > 0) {
      this.hushLeft = Math.max(0, this.hushLeft - dt);
      if (this.hushLeft === 0) ctx.haunts.notice('1_3_city_hush');
      return;
    }
    // Peter is done, the sirens have been the whole world for a while: on Cutler or her street
    const p = ctx.player.position;
    this.hushWait = sirens && !call && p.z > 12 && p.x < 44 ? this.hushWait + dt : 0;
    if (this.hushWait < 4) return;
    this.hushLeft = this.o.hushSeconds;
    host.hush(this.o.hushSeconds);
  }

  private updateFeed(dt: number, ctx: GameContext, host: StreetHaunt): void {
    this.feedClock += dt;
    const t = this.o.tvAt;
    if (host.seen(t.x + 0.3, t.y, t.z - 0.4, 0.85, 7.5)) {
      this.feedSeen += dt;
      this.feedAway = 0;
      if (this.feedSeen > 0.7) ctx.haunts.notice('1_3_shop_tv');
    } else {
      this.feedAway += dt;
      if (this.feedSeen > 0.6 && this.feedAway > 0.4 && !host.seen(t.x, t.y, t.z, 1.25, 30)) {
        this.feedSeen = 0;
        if (this.feedStage < FEED_BACK.length - 1) this.feedStage++;
      }
    }
  }

  /**
   * The set's picture for the frame about to be drawn (beforeRender, her body already posed): from
   * behind her, looking past her at the set. True when a pass was drawn.
   */
  drawFeed(ctx: GameContext, host: StreetHaunt): boolean {
    const glass = this.o.glass;
    if (!glass || !this.on.has('1_3_shop_tv')) return false;
    const p = ctx.player.position;
    const t = this.o.tvAt;
    const d = Math.hypot(p.x - t.x, p.z - t.z);
    if (d > FEED_NEAR) {
      this.glassMat.emissiveIntensity = 0;
      return false;
    }
    this.glassMat.emissiveIntensity = 1.8 * clamp01((FEED_NEAR - d) / 1.5);
    if (this.feedClock < 1 / FEED_HZ || !host.seen(t.x + 0.3, t.y, t.z - 0.4, 1.2, FEED_NEAR)) return false;
    this.feedClock = 0;
    const back = FEED_BACK[this.feedStage];
    _a.set(p.x - t.x, 0, p.z - t.z).normalize();
    this.cam.position.set(p.x + _a.x * back + _a.z * 0.35, p.y + FEED_UP[this.feedStage], p.z + _a.z * back - _a.x * 0.35);
    this.cam.lookAt(_b.set(p.x - _a.x * 0.6, p.y + 1.25, p.z - _a.z * 0.6));
    this.cam.updateMatrixWorld(true);
    host.cull(this.cam);
    glass.visible = false;
    this.o.body.visible = true;
    const webgl = ctx.renderer.webgl;
    const prev = webgl.getRenderTarget();
    webgl.setRenderTarget(this.target);
    webgl.clear();
    webgl.render(this.o.scene, this.cam);
    webgl.setRenderTarget(prev);
    this.o.body.visible = false;
    glass.visible = true;
    this.feedDraws++;
    return true;
  }

  dispose(): void {
    this.target.dispose();
  }
}
