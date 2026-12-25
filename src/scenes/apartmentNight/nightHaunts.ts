import * as THREE from 'three';
import type { GameContext } from '../../core/Game';
import type { AudioHandle, PlayOptions } from '../../audio/AudioSystem';
import type { ApartmentSet } from '../../sets/apartment';
import type { BoxCollider, CollisionWorld } from '../../core/Collision';
import type { Vec3Tuple } from '../../data/schema';
import type { HauntZone } from './watchLogic';
import { printTrail } from './watchLogic';
import { createPS1Material } from '../../rendering/ps1Material';
import { setFigureGlow } from '../../assets/placeholderModels';
import { QUALITY } from '../../rendering/quality';

/**
 * 1.7's haunts (haunts.json pool `1_7_night`: ten, five a night), each acted here. All of them
 * keep the same manners: a haunt is laid only where she is not looking, is noticed only when she
 * looks at it (in view, nothing solid between, held `hauntSeenHold` s), and goes only unseen or in
 * a dark beat of the lights. None has a sting.
 *
 *  photo_wall      the parents' photo turned to the wall. Turned back, it turns again behind her.
 *  door_feet       two feet standing in the light under the door. Go to the door and they step away.
 *  peep_black      a tap; through the peephole only black, until it takes its face off the lens.
 *  wet_prints      wet footprints on the boards from the door to right behind where she stands.
 *  street_nearer   someone in the street, nearer each time she looks out, and then not in the street.
 *  phone_connected the phone already on a call to Peter, its clock running. Hang up; it is on again.
 *  tv_her          the set shows this room, now, from behind her; and somebody behind her who is not there.
 *  suit_couch      her suit off its hook, sitting on the couch in front of the set.
 *  chair           the bench's stool standing in the middle of the room, and nearer the next time.
 *  corner          somebody in the corner, face to the wall. The lights dip and it is only a corner.
 *
 * Unreal: one BP_Haunt child each; "unseen" is the camera frustum and a line trace; tv_her a
 * SceneCapture2D shown on MI_TVBroadcast.
 */

/** What the haunts need of the scene (longNight.ts). */
export interface NightRoom {
  ctx: GameContext;
  scene: THREE.Scene;
  world: CollisionWorld;
  set: ApartmentSet;
  /** The scene's tuning. */
  n: Readonly<Record<string, number>>;
  /** The marks the haunts use, by short name. */
  at: Readonly<Record<string, { pos: Vec3Tuple; yaw: number }>>;
  /** The thing (hidden until a haunt places it), a second one for the street, Leah's own body for the set's picture. */
  figure: THREE.Object3D;
  streetFigure: THREE.Object3D;
  leah: THREE.Object3D;
  /** The bench's stool and its collider. */
  stool: THREE.Object3D;
  stoolBox: BoxCollider | null;
  /** Play a sound of scenes.json `sounds` (tracked by the scene). */
  sound(name: string, opts?: PlayOptions): AudioHandle;
  /** The power dips for a beat; `inTheDark` runs while nothing can be seen. */
  dip(inTheDark: () => void): void;
  own<T extends THREE.Material>(m: T): T;
}

export type HauntState = 'waiting' | 'there' | 'found' | 'gone';

const _eye = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _to = new THREE.Vector3();
const _p = new THREE.Vector3();

/**
 * Is (x, y, z) in her view: within `deg` of its centre and (with `los`) nothing solid between?
 * Allocation-free.
 */
export function inView(r: Pick<NightRoom, 'ctx' | 'world'>, x: number, y: number, z: number, deg: number, los = false): boolean {
  const cam = r.ctx.activeCamera;
  cam.getWorldPosition(_eye);
  cam.getWorldDirection(_dir);
  _to.set(x - _eye.x, y - _eye.y, z - _eye.z);
  const d = _to.length();
  if (d < 0.05) return true;
  _to.divideScalar(d);
  if (_to.dot(_dir) < Math.cos((deg * Math.PI) / 180)) return false;
  return !los || d < 0.45 || r.world.raycast(_eye, _to, d - 0.3, true) === null;
}

/** Out of her view for certain: `UNSEEN_DEG` past the picture's own corner (a body's half width), whatever the lens. */
const UNSEEN_DEG = 6;
function unseen(r: Pick<NightRoom, 'ctx' | 'world'>, x: number, y: number, z: number): boolean {
  const cam = r.ctx.activeCamera as THREE.PerspectiveCamera;
  const corner = Math.atan(Math.tan((cam.fov * Math.PI) / 360) * Math.hypot(1, cam.aspect));
  return !inView(r, x, y, z, (corner * 180) / Math.PI + UNSEEN_DEG);
}

abstract class Haunt {
  state: HauntState = 'gone';
  /** Let go: it leaves as soon as nobody is looking. */
  leaving = false;
  protected t = 0;
  private seenT = 0;
  /** How near the middle of her view it must be to count as looked at (degrees). */
  protected seenDeg = 24;

  constructor(readonly id: string, readonly zone: HauntZone, protected readonly r: NightRoom) {}

  /** Can it be laid now (nobody looking)? Then lay it. */
  protected abstract put(): boolean;
  /** Everything back as it was (also under a time cut's black). */
  protected abstract take(): void;
  protected abstract seen(): boolean;
  protected canGo(): boolean {
    return true;
  }
  protected act(_dt: number): void {}

  lay(): void {
    this.state = 'waiting';
    this.leaving = false;
    this.t = this.seenT = 0;
  }

  update(dt: number): void {
    if (this.state === 'gone') return;
    if (this.state === 'waiting') {
      if (this.leaving) this.state = 'gone';
      else if (this.put()) {
        this.state = 'there';
        this.t = 0;
      }
      return;
    }
    this.t += dt;
    if (this.state === 'there') {
      this.seenT = this.seen() ? this.seenT + dt : 0;
      if (this.seenT >= this.r.n.hauntSeenHold) this.find();
    }
    this.act(dt);
    if (this.leaving && this.canGo()) this.end();
  }

  protected find(): void {
    if (this.state !== 'there') return;
    this.state = 'found';
    this.t = 0;
    this.r.ctx.haunts.notice(this.id);
  }

  end(): void {
    if (this.state !== 'gone' && this.state !== 'waiting') this.take();
    this.state = 'gone';
    this.leaving = false;
  }

  protected look(m: { pos: Vec3Tuple }, dy: number, deg = this.seenDeg, los = false): boolean {
    return inView(this.r, m.pos[0], m.pos[1] + dy, m.pos[2], deg, los);
  }

  private lens = false;
  /** Her eyes narrow on it (a slow lens push to `fov` degrees; 0 lets go). */
  protected narrow(fov: number): void {
    const p = this.r.ctx.player;
    if (fov > 0) {
      p.fovTarget = fov;
      p.fovRate = 1.4;
      this.lens = true;
    } else if (this.lens) {
      this.lens = false;
      p.fovTarget = null;
    }
  }

  protected hiddenAt(m: { pos: Vec3Tuple }, dy: number): boolean {
    return unseen(this.r, m.pos[0], m.pos[1] + dy, m.pos[2]);
  }

  protected dist(x: number, z: number): number {
    const p = this.r.ctx.player.position;
    return Math.hypot(p.x - x, p.z - z);
  }

  protected stand(fig: THREE.Object3D, m: { pos: Vec3Tuple; yaw: number }, glow: number): void {
    fig.position.set(m.pos[0], m.pos[1], m.pos[2]);
    fig.rotation.set(0, (m.yaw * Math.PI) / 180, 0);
    setFigureGlow(fig, glow);
    fig.visible = true;
  }
}

class PhotoWall extends Haunt {
  private back: THREE.Mesh;
  private readonly yaw: number;
  private readonly z: number;
  /** 0 facing her .. 1 to the wall; it only moves while her hand is on it. */
  private k = 0;
  private turning = false;
  private times = 0;

  constructor(r: NightRoom) {
    super('1_7_photo_wall', 'door', r);
    const p = r.set.photo;
    this.yaw = p.rotation.y;
    this.z = p.position.z;
    // the frame's back: card, a strip of old tape, the wire it hangs by
    this.back = new THREE.Mesh(new THREE.PlaneGeometry(0.178, 0.272), r.own(createPS1Material({ color: '#2a1c12', emissive: '#0a0704' })));
    const card = new THREE.Mesh(new THREE.PlaneGeometry(0.145, 0.238), r.own(createPS1Material({ color: '#9a7c54', emissive: '#30261a' })));
    card.position.z = 0.0008;
    this.back.add(card);
    this.back.position.set(0, -0.133, -0.002);
    this.back.rotation.y = Math.PI;
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.145, 0.02), r.own(createPS1Material({ color: '#b8a888', emissive: '#262016' })));
    strip.position.set(0, 0.04, 0.0016);
    strip.rotation.z = 0.05;
    this.back.add(strip);
    this.back.visible = false;
    p.add(this.back);
  }

  private pose(): void {
    const p = this.r.set.photo;
    p.rotation.y = this.yaw + Math.PI * this.k;
    p.position.z = this.z - Math.sin(Math.PI * this.k) * 0.09 - this.k * 0.022;
    this.back.visible = this.k > 0;
  }

  private away(): boolean {
    return this.hiddenAt(this.r.at.photo, -0.13);
  }

  protected put(): boolean {
    if (!this.away()) return false;
    this.k = 1;
    this.times++;
    this.pose();
    this.r.ctx.flags.set('1_7_photo_turned', true);
    return true;
  }

  protected seen(): boolean {
    return this.dist(this.r.at.photo.pos[0], this.r.at.photo.pos[2]) < 3.2 && this.look(this.r.at.photo, -0.13, 26, true);
  }

  /** Her hand turns it round (interactable 1_7_w_photo). */
  turnBack(): void {
    if (this.k < 1) return;
    this.find();
    this.turning = true;
    this.r.ctx.flags.set('1_7_photo_turned', false);
  }

  protected override act(dt: number): void {
    if (this.turning) {
      this.k = Math.max(0, this.k - dt / 0.55);
      this.pose();
      if (this.k === 0) {
        this.turning = false;
        this.t = 0;
      }
    } else if (this.k === 0 && this.times < 3 && this.t > this.r.n.photoAgainAfter && this.away() && !this.leaving) this.put();
  }

  protected override canGo(): boolean {
    // turned to the wall it may stay so for the night: it is put right in the time cut
    return false;
  }

  protected take(): void {
    this.k = this.times = 0;
    this.turning = false;
    this.pose();
    this.r.ctx.flags.set('1_7_photo_turned', false);
  }
}

class DoorFeet extends Haunt {
  private readonly shoes: THREE.Mesh;
  private readonly mat: THREE.MeshLambertMaterial;
  private away = -1;

  constructor(r: NightRoom) {
    super('1_7_door_feet', 'door', r);
    const m = r.at.feet;
    this.mat = r.own(createPS1Material({ color: '#000000', transparent: true, opacity: 0.97, vertexColors: true }));
    this.mat.depthWrite = false;
    this.mat.fog = false;
    // each foot: the gap in the bright line, and its shadow thrown into the room, widening
    const v: number[] = [];
    const c: number[] = [];
    const ix: number[] = [];
    const quad = (p: number[], near: number, far: number): void => {
      const b = v.length / 3;
      v.push(...p);
      c.push(0, 0, 0, near, 0, 0, 0, near, 0, 0, 0, far, 0, 0, 0, far);
      ix.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    };
    for (const s of [-1, 1]) {
      const x = s * 0.115;
      quad([x - 0.058, 0, -0.006, x + 0.058, 0, -0.006, x - 0.058, 0.034, -0.006, x + 0.058, 0.034, -0.006], 1, 1);
      quad([x - 0.06, 0.004, -0.004, x + 0.06, 0.004, -0.004, x + s * 0.03 - 0.1, 0.004, -0.5, x + s * 0.03 + 0.1, 0.004, -0.5], 0.95, 0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4));
    g.setIndex(ix);
    g.computeVertexNormals();
    this.shoes = new THREE.Mesh(g, this.mat);
    this.mat.side = THREE.DoubleSide;
    this.shoes.name = 'haunt_feet';
    this.shoes.renderOrder = 6;
    this.shoes.position.set(...m.pos);
    this.shoes.visible = false;
    r.scene.add(this.shoes);
  }

  protected put(): boolean {
    if (!this.hiddenAt(this.r.at.feet, 0.3)) return false;
    this.away = -1;
    this.mat.opacity = 0.97;
    this.shoes.position.x = this.r.at.feet.pos[0];
    this.shoes.visible = true;
    this.r.sound('landing_creak');
    return true;
  }

  protected seen(): boolean {
    return this.look(this.r.at.feet, 0, 30, true);
  }

  protected override act(dt: number): void {
    const m = this.r.at.feet;
    // at the door, looked at: a weight shifts, and they step away along the landing
    if (this.away < 0 && this.state === 'found' && this.t > this.r.n.feetStay && this.dist(m.pos[0], m.pos[2]) < 1.5) {
      this.away = 0;
      this.r.sound('landing_creak');
    }
    if (this.away >= 0) {
      this.away += dt;
      this.shoes.position.x = m.pos[0] + this.away * 0.5;
      this.mat.opacity = 0.97 * Math.max(0, 1 - this.away / 0.7);
      if (this.away > 0.7) this.end();
    }
  }

  protected override canGo(): boolean {
    return this.hiddenAt(this.r.at.feet, 0.3);
  }

  protected take(): void {
    this.shoes.visible = false;
  }
}

/** The lens itself is longNight.ts's (peepBlack): here only the tap and the way to the peephole. */
class PeepBlack extends Haunt {
  constructor(r: NightRoom) {
    super('1_7_peep_black', 'door', r);
  }
  protected put(): boolean {
    this.r.ctx.flags.set('1_7_tapped', true);
    this.r.sound('tap');
    return true;
  }
  protected seen(): boolean {
    return false;
  }
  /** She has put her eye to it. */
  look2(): void {
    this.find();
    this.r.ctx.flags.set('1_7_tapped', false);
  }
  protected take(): void {
    this.r.ctx.flags.set('1_7_tapped', false);
  }
}

const PRINTS = 16;
class WetPrints extends Haunt {
  private readonly mesh: THREE.Mesh;
  private readonly pos: Float32Array;
  private readonly uv: Float32Array;
  private readonly last = new THREE.Vector3();
  private readonly mid = new THREE.Vector3();

  constructor(r: NightRoom) {
    super('1_7_wet_prints', 'door', r);
    this.pos = new Float32Array(PRINTS * 12);
    this.uv = new Float32Array(PRINTS * 8);
    const nor = new Float32Array(PRINTS * 12);
    const ix: number[] = [];
    for (let i = 0; i < PRINTS; i++) {
      const b = i * 4;
      ix.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      for (let j = 0; j < 4; j++) nor[(b + j) * 3 + 1] = 1;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(ix);
    const m = r.own(createPS1Material({ map: r.ctx.assets.getTexture('tex.wet.print'), transparent: true, side: THREE.DoubleSide }));
    m.depthWrite = false;
    m.polygonOffset = true;
    m.polygonOffsetFactor = -2;
    m.emissive.set('#8fa6b4');
    m.emissiveIntensity = r.n.printShine;
    m.emissiveMap = m.map;
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'haunt_prints';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
    r.scene.add(this.mesh);
  }

  protected put(): boolean {
    const from = this.r.at.prints.pos;
    const p = this.r.ctx.player.position;
    const d = this.dist(from[0], from[2]);
    if (d < 1.5) return false;
    // nobody walks through the couch: only when the way from the door to her is clear
    _p.set(from[0], 0.3, from[2]);
    _to.set((p.x - from[0]) / d, 0, (p.z - from[2]) / d);
    if (this.r.world.raycast(_p, _to, d - 0.3) !== null) return false;
    const trail = printTrail([from[0], from[2]], [p.x, p.z], 0.5, 0.36, 0.17, PRINTS);
    if (trail.length < 4) return false;
    // every one of them behind her
    for (const s of trail) if (!unseen(this.r, s.x, 0, s.z)) return false;
    this.draw(trail);
    this.mesh.visible = true;
    this.r.sound('prints', { position: this.last });
    return true;
  }

  /** What came at her in the dark left them (nightWatch.ts): from (x, z) to her feet, there when the lights are. */
  tracks(x: number, z: number, px: number, pz: number): void {
    const trail = printTrail([x, z], [px, pz], 0.38, 0.36, 0.17, PRINTS);
    if (trail.length) this.draw(trail);
    this.mesh.visible = trail.length > 0;
  }

  private draw(trail: ReturnType<typeof printTrail>): void {
    this.pos.fill(0);
    for (let i = 0; i < trail.length; i++) {
      const s = trail[i];
      const c = Math.cos(s.yaw);
      const n = Math.sin(s.yaw);
      for (let j = 0; j < 4; j++) {
        // 0 heel-left, 1 heel-right, 2 toe-left, 3 toe-right; walking toward her
        const lx = (j % 2 ? 0.5 : -0.5) * 0.115;
        const lz = (j < 2 ? -0.5 : 0.5) * 0.26;
        const o = (i * 4 + j) * 3;
        this.pos[o] = s.x + lx * c + lz * n;
        this.pos[o + 1] = 0.012;
        this.pos[o + 2] = s.z - lx * n + lz * c;
        const q = (i * 4 + j) * 2;
        const u = j % 2 ? 1 : 0;
        this.uv[q] = s.left ? u : 1 - u;
        this.uv[q + 1] = j < 2 ? 0 : 1;
      }
    }
    const g = this.mesh.geometry;
    g.getAttribute('position').needsUpdate = true;
    g.getAttribute('uv').needsUpdate = true;
    this.last.set(trail[0].x, 0, trail[0].z);
    const h = trail[Math.floor(trail.length / 2)];
    this.mid.set(h.x, 0, h.z);
  }

  protected seen(): boolean {
    return inView(this.r, this.mid.x, 0, this.mid.z, 30, true) || inView(this.r, this.last.x, 0, this.last.z, 28, true);
  }

  protected override canGo(): boolean {
    return unseen(this.r, this.mid.x, 0, this.mid.z) && unseen(this.r, this.last.x, 0, this.last.z);
  }

  protected take(): void {
    this.mesh.visible = false;
  }
}

class StreetNearer extends Haunt {
  private step = 0;
  private looked = false;
  private hiss: AudioHandle | null = null;
  private missed = false;

  constructor(r: NightRoom) {
    super('1_7_street_nearer', 'room', r);
    this.seenDeg = 20;
  }

  private place(): { pos: Vec3Tuple; yaw: number } {
    return this.r.at[this.step === 0 ? 'street1' : this.step === 1 ? 'street2' : 'street3'];
  }

  protected put(): boolean {
    if (this.look(this.r.at.street1, 1, 50)) return false;
    this.step = 0;
    this.looked = this.missed = false;
    this.stand(this.r.streetFigure, this.place(), this.r.n.streetGlow);
    this.hiss = this.r.sound('street_static', { fadeIn: 0.8 });
    return true;
  }

  protected seen(): boolean {
    const p = this.r.ctx.player.position;
    return p.z < -1.15 && Math.abs(p.x + 0.3) < 1.2 && this.look(this.place(), 1.2, 22);
  }

  protected override act(): void {
    const now = this.seen();
    if (now) this.looked = true;
    // at the glass her eyes narrow on it
    this.narrow(now && this.step < 3 ? this.r.n.streetFov : 0);
    const off = !this.look(this.place(), 1, 48);
    if (this.looked && off && this.step < 3) {
      // she looked away: it has come on
      this.looked = false;
      this.step++;
      if (this.step < 3) this.stand(this.r.streetFigure, this.place(), this.r.n.streetGlow);
      else {
        this.r.streetFigure.visible = false;
        this.hiss?.stop(0.2);
        this.hiss = null;
        this.t = 0;
      }
    }
    // and then it is not in the street: a tap at her own door
    if (this.step === 3 && !this.missed && this.t > 3) {
      this.missed = true;
      this.r.sound('tap');
    }
  }

  protected override canGo(): boolean {
    // it goes on all night: only the end of the watch takes it
    return false;
  }

  protected take(): void {
    this.narrow(0);
    this.r.streetFigure.visible = false;
    this.hiss?.stop(0.4);
    this.hiss = null;
  }
}

class PhoneConnected extends Haunt {
  private line: AudioHandle | null = null;
  private breath: AudioHandle | null = null;
  private hangs = 0;
  private offT = -1;
  private secs = 0;

  constructor(r: NightRoom) {
    super('1_7_phone_connected', 'room', r);
  }

  private get name(): string {
    return this.r.ctx.data.dialogue.speakers.peter?.name ?? 'Peter';
  }

  private on(): void {
    this.r.ctx.hud.showPhone(this.name, 'connected', this.secs);
    this.line = this.r.sound('phone_line');
    this.breath = this.r.sound('phone_breath', { volume: this.r.n.phoneBreath * (1 + this.hangs) });
  }

  private off(): void {
    this.line?.stop(0.03);
    this.breath?.stop(0.03);
    this.line = this.breath = null;
  }

  protected put(): boolean {
    this.hangs = 0;
    this.offT = -1;
    this.secs = Math.round(this.r.n.phoneCallSeconds);
    this.on();
    return true;
  }

  protected seen(): boolean {
    return this.t > 1.4;
  }

  /** The line is open: the Phone key hangs up. */
  get open(): boolean {
    return this.line !== null;
  }

  hangUp(): void {
    if (!this.line) return;
    this.find();
    this.off();
    this.hangs++;
    this.offT = 0;
    this.r.sound('phone_click');
    this.r.ctx.hud.showPhone(this.name, 'ended');
  }

  protected override act(dt: number): void {
    this.secs += dt;
    if (this.offT >= 0) {
      this.offT += dt;
      if (this.offT > 1.4 && this.offT - dt <= 1.4) this.r.ctx.hud.hidePhone();
      if (this.offT > this.r.n.phoneAgainAfter) {
        if (this.hangs >= 2) this.end();
        else {
          // on again, and it never stopped counting
          this.offT = -1;
          this.t = 0;
          this.on();
        }
      }
    } else if (this.t > this.r.n.phoneLeave) this.end();
  }

  protected take(): void {
    this.off();
    this.r.ctx.hud.hidePhone();
  }
}

/** The set's picture (px, 4:3) before the graphics tier's extra-pass scale. */
const TV_W = 256;
const TV_H = 192;
class TvHer extends Haunt {
  readonly target: THREE.WebGLRenderTarget;
  private readonly cam = new THREE.PerspectiveCamera(46, 4 / 3, 0.1, 14);
  private readonly quad: THREE.Mesh;
  private step = 0;
  private looked = false;
  private tick = 0;

  constructor(r: NightRoom) {
    super('1_7_tv_her', 'room', r);
    this.target = new THREE.WebGLRenderTarget(Math.round(TV_W * QUALITY.mirror), Math.round(TV_H * QUALITY.mirror), { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, generateMipmaps: false, type: r.ctx.renderer.targetType });
    const m = r.own(createPS1Material({ color: '#000000', emissive: '#b8d0dc' }));
    m.emissiveMap = this.target.texture;
    m.emissiveIntensity = r.n.tvHerGain;
    m.fog = false;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.315), m);
    const s = r.at.tv.pos;
    this.quad.position.set(s[0] + 0.0135, s[1], s[2]);
    this.quad.rotation.y = Math.PI / 2;
    this.quad.renderOrder = 3;
    this.quad.name = 'haunt_tv';
    this.quad.visible = false;
    r.scene.add(this.quad);
    const c = r.at.tvCam.pos;
    this.cam.position.set(c[0], c[1], c[2]);
  }

  protected put(): boolean {
    if (!this.hiddenAt(this.r.at.tv, 0)) return false;
    this.step = 0;
    this.looked = false;
    this.quad.visible = true;
    this.r.sound('tv_cut');
    return true;
  }

  protected seen(): boolean {
    const s = this.r.at.tv.pos;
    return this.dist(s[0], s[2]) < 3.4 && this.look(this.r.at.tv, 0, 20, true);
  }

  protected override act(): void {
    const now = this.seen();
    this.narrow(now && this.dist(this.r.at.tv.pos[0], this.r.at.tv.pos[2]) < 2.3 ? this.r.n.tvHerFov : 0);
    if (now) this.looked = true;
    else if (this.looked && this.hiddenAt(this.r.at.tv, 0)) {
      // she turned round to see: nobody. On the set it has come closer
      this.looked = false;
      this.step++;
    }
    if (this.state === 'found' && (this.step >= 2 || this.t > this.r.n.tvHerFor) && this.hiddenAt(this.r.at.tv, 0)) this.end();
  }

  protected override canGo(): boolean {
    return this.hiddenAt(this.r.at.tv, 0);
  }

  protected take(): void {
    this.narrow(0);
    this.quad.visible = false;
  }

  /** Before the frame: the room as the set sees it, only while she can see the set. */
  render(): void {
    if (!this.quad.visible || !this.look(this.r.at.tv, 0, 55)) return;
    if (this.tick++ % (QUALITY.mirrorEvery * 2) !== 0) return;
    const { ctx, figure, leah, scene } = this.r;
    const p = ctx.player.position;
    const c = this.cam;
    const fv = figure.visible;
    const fx = figure.position.x, fy = figure.position.y, fz = figure.position.z, fr = figure.rotation.y;
    // it stands on the line from the camera to her, a step nearer her each time she has looked round
    const dx = c.position.x - p.x;
    const dz = c.position.z - p.z;
    const d = Math.max(0.01, Math.hypot(dx, dz));
    const back = Math.min(d - 0.7, this.step === 0 ? this.r.n.tvHerBehind : 0.62);
    // a little to one side, so she and it are both in the picture
    figure.position.set(p.x + (dx / d) * back - (dz / d) * 0.42, 0, p.z + (dz / d) * back + (dx / d) * 0.42);
    figure.rotation.y = Math.atan2(p.x - figure.position.x, p.z - figure.position.z);
    figure.visible = true;
    leah.position.set(p.x, p.y, p.z);
    leah.rotation.y = ctx.player.yaw + Math.PI;
    leah.visible = true;
    this.quad.visible = false;
    c.lookAt(p.x, 1.05, p.z);
    c.updateMatrixWorld();
    const gl = ctx.renderer.webgl;
    const was = gl.getRenderTarget();
    gl.setRenderTarget(this.target);
    gl.render(scene, c);
    gl.setRenderTarget(was);
    ctx.renderer.countPass();
    this.quad.visible = true;
    leah.visible = false;
    figure.visible = fv;
    figure.position.set(fx, fy, fz);
    figure.rotation.y = fr;
    figure.updateMatrixWorld(true);
  }
}

class SuitCouch extends Haunt {
  private readonly home = new THREE.Vector3();
  private readonly homeRot = new THREE.Euler();

  constructor(r: NightRoom) {
    super('1_7_suit_couch', 'soon', r);
    this.home.copy(r.set.suit.position);
    this.homeRot.copy(r.set.suit.rotation);
  }

  private hidden(): boolean {
    return this.hiddenAt(this.r.at.suit, -0.6) && this.hiddenAt(this.r.at.suitCouch, -0.4);
  }

  protected put(): boolean {
    if (!this.hidden()) return false;
    const m = this.r.at.suitCouch;
    const s = this.r.set.suit;
    s.position.set(...m.pos);
    s.rotation.set((this.r.n.suitCouchLean * Math.PI) / 180, (m.yaw * Math.PI) / 180, 0, 'YXZ');
    this.r.sound('suit_moved');
    return true;
  }

  protected seen(): boolean {
    return this.look(this.r.at.suitCouch, -0.35, 26);
  }

  protected override canGo(): boolean {
    return this.hidden();
  }

  protected take(): void {
    this.r.set.suit.position.copy(this.home);
    this.r.set.suit.rotation.copy(this.homeRot);
  }
}

class Chair extends Haunt {
  private step = 0;
  private looked = false;
  private readonly home = new THREE.Vector3();
  private readonly homeYaw: number;

  constructor(r: NightRoom) {
    super('1_7_chair', 'room', r);
    this.home.copy(r.stool.position);
    this.homeYaw = r.stool.rotation.y;
  }

  private to(x: number, z: number, yaw: number): void {
    const s = this.r.stool;
    const b = this.r.stoolBox;
    if (b) {
      const dx = x - s.position.x;
      const dz = z - s.position.z;
      b.min.x += dx;
      b.max.x += dx;
      b.min.z += dz;
      b.max.z += dz;
      b.rotY = yaw;
    }
    s.position.set(x, 0, z);
    s.rotation.y = yaw;
  }

  /** Unseen where it is and where it goes, and not on her. */
  private free(m: { pos: Vec3Tuple }): boolean {
    const s = this.r.stool.position;
    return this.dist(m.pos[0], m.pos[2]) > 0.75 && this.hiddenAt(m, 0.4) && unseen(this.r, s.x, 0.4, s.z);
  }

  protected put(): boolean {
    const m = this.r.at.chair1;
    if (!this.free(m)) return false;
    this.step = 1;
    this.looked = false;
    this.to(m.pos[0], m.pos[2], (m.yaw * Math.PI) / 180);
    this.r.sound('chair', { position: _p.set(m.pos[0], 0.1, m.pos[2]) });
    return true;
  }

  protected seen(): boolean {
    const s = this.r.stool.position;
    return inView(this.r, s.x, 0.45, s.z, 24, true);
  }

  protected override act(): void {
    if (this.seen()) this.looked = true;
    const m = this.r.at.chair2;
    if (this.step === 1 && this.looked && this.state === 'found' && this.free(m)) {
      this.step = 2;
      this.to(m.pos[0], m.pos[2], (m.yaw * Math.PI) / 180);
      this.r.sound('chair', { position: _p.set(m.pos[0], 0.1, m.pos[2]) });
    }
  }

  protected override canGo(): boolean {
    // it stays where it got to: put back in the time cut
    return false;
  }

  protected take(): void {
    this.to(this.home.x, this.home.z, this.homeYaw);
  }
}

class Corner extends Haunt {
  private dipped = false;

  constructor(r: NightRoom) {
    super('1_7_corner', 'room', r);
  }

  protected put(): boolean {
    const m = this.r.at.corner;
    if (!this.hiddenAt(m, 1) || this.dist(m.pos[0], m.pos[2]) < 1.4) return false;
    this.dipped = false;
    this.stand(this.r.figure, m, this.r.n.cornerGlow);
    this.r.sound('corner');
    return true;
  }

  protected seen(): boolean {
    return this.look(this.r.at.corner, 1.3, 24, true);
  }

  protected override act(): void {
    const m = this.r.at.corner;
    // looked at long enough to be sure of it, or walked up to: the lights, and it is a corner
    if (this.dipped || !(this.state === 'found' && (this.t > this.r.n.cornerHold || this.dist(m.pos[0], m.pos[2]) < 1.3))) return;
    this.dipped = true;
    this.r.dip(() => this.end());
  }

  protected override canGo(): boolean {
    return this.hiddenAt(this.r.at.corner, 1);
  }

  protected take(): void {
    this.r.figure.visible = false;
  }
}

/** Haunts that may come early, while the neighbours' screens glow through the walls (the others need the watch). */
export const EARLY_HAUNTS: readonly string[] = ['1_7_photo_wall', '1_7_wet_prints', '1_7_street_nearer', '1_7_tv_her', '1_7_suit_couch', '1_7_chair', '1_7_corner'];

/** The night's draw split: the early one, and the watch's with a door haunt and a room haunt by turns. */
export function planNight(drawn: readonly string[], zone: (id: string) => HauntZone): { early: string | null; watch: { id: string; zone: HauntZone }[] } {
  const early = drawn.find((id) => EARLY_HAUNTS.includes(id)) ?? null;
  const rest = drawn.filter((id) => id !== early).map((id) => ({ id, zone: zone(id) }));
  const room = rest.filter((h) => h.zone !== 'door');
  const door = rest.filter((h) => h.zone === 'door');
  const watch: { id: string; zone: HauntZone }[] = [];
  while (room.length || door.length) {
    const a = watch.length % 2 === 0 ? room : door;
    watch.push((a.length ? a : a === room ? door : room).shift()!);
  }
  return { early, watch };
}

export class NightHaunts {
  readonly photo: PhotoWall;
  readonly peep: PeepBlack;
  readonly phone: PhoneConnected;
  readonly tv: TvHer;
  private readonly prints: WetPrints;
  readonly all: Haunt[];

  constructor(r: NightRoom) {
    this.photo = new PhotoWall(r);
    this.peep = new PeepBlack(r);
    this.phone = new PhoneConnected(r);
    this.tv = new TvHer(r);
    this.prints = new WetPrints(r);
    this.all = [this.photo, new DoorFeet(r), this.peep, this.prints, new StreetNearer(r), this.phone, this.tv, new SuitCouch(r), new Chair(r), new Corner(r)];
  }

  /** Wet tracks from (x, z) to (px, pz), left by what came with the power out. */
  tracks(x: number, z: number, px: number, pz: number): void {
    this.prints.tracks(x, z, px, pz);
  }

  get(id: string): Haunt | undefined {
    for (let i = 0; i < this.all.length; i++) if (this.all[i].id === id) return this.all[i];
    return undefined;
  }

  zone = (id: string): HauntZone => this.get(id)?.zone ?? 'room';

  /** For NightWatch: still to be laid, there to be found, or over with. */
  status(id: string): 'waiting' | 'there' | 'done' {
    const s = this.get(id)?.state;
    return s === 'waiting' ? 'waiting' : s === 'there' ? 'there' : 'done';
  }

  update(dt: number): void {
    for (let i = 0; i < this.all.length; i++) this.all[i].update(dt);
  }

  /** Let every haunt go as soon as it is unseen. */
  release(): void {
    for (let i = 0; i < this.all.length; i++) this.all[i].leaving = true;
  }

  /** Everything put right at once: scene entry, or under a time cut's black. */
  clear(): void {
    for (let i = 0; i < this.all.length; i++) this.all[i].end();
  }

  dispose(): void {
    this.tv.target.dispose();
  }
}
