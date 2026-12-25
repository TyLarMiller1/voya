import * as THREE from 'three';
import type { AudioHandle } from '../../audio/AudioSystem';
import { KETTLE_CLICK_AT } from '../../audio/nightFoley';
import { createGlowMaterial, setFigureGlow } from '../../assets/placeholderModels';
import { DoorHold, DoorLocks, KnockEcho, LOCK_IDS, NightWatch, dipDark, powerDip, DIP_SECONDS } from './watchLogic';
import type { DoorEvent, KnockAnswer, LockId, WatchHost, WatchView } from './watchLogic';
import { NightDoor } from './nightDoor';
import { NightHaunts, inView, planNight } from './nightHaunts';
import type { NightRoom } from './nightHaunts';
import { SteamPlume } from './steam';
import { FuseNight } from './fuseLogic';
import type { DarkEater } from './darkEater';
import type { Vec3Tuple } from '../../data/schema';

/**
 * 1.7's watch in the room (rules: watchLogic.ts; the door: nightDoor.ts; the haunts:
 * nightHaunts.ts). longNight.ts lays the early haunt while the neighbours' screens glow, starts
 * the watch once she is back from the peephole, forwards her hands (`use`) and moves on to the
 * morning when `over`.
 *
 *  - The locks: each has its own sound going (`undo_*`) and being done up (`fix_*`); its prompt is
 *    there while it is off (flags `1_7_off_*`), "Push it shut" while the door stands open.
 *  - The gap: the door on its chain with the thing standing in it, its screen hissing. The chain
 *    dropping dips the lights, and the landing is empty.
 *  - The handle: both locks go at once and something shoves at the door; Interact held at it keeps it
 *    shut (DoorHold). It gives up, and the locks go home by themselves.
 *  - The dark (fuseLogic.ts has the rules, darkEater.ts its body): the breaker trips, the TV with
 *    it; her phone's light, wet steps, the fuse box. The lights come on: nobody. They die: her light
 *    finds a soul eater at the far end of the room, its head tipped over, clicking. It is only there
 *    in the dark, and nearer every time she looks away: and the breaker is behind her. Thrown, the
 *    room is empty, and hers again. Then they go once more, and it is already running at her.
 *  - The break brings her look round to the door once (NightRoom `turn`), the only time.
 *  - The relief: her kettle, by itself. It boils. It clicks off. There is a mug poured beside it.
 */

export interface WatchRoom extends NightRoom {
  /** Ease her look to a point (longNight's look assist: never a lock). */
  turn(x: number, y: number, z: number): void;
  mug: THREE.Object3D;
  /** What is in the flat with her while the power is out. */
  eater: DarkEater;
  /** Where it stands, the furthest first (marks apt_eater_*). */
  eaterAt: readonly { pos: Vec3Tuple }[];
  /** Her phone up in her hand, its torch on (the power cut), or put away. */
  phone(up: boolean): void;
}

const FLAGS = ['1_7_off_bolt', '1_7_off_latch', '1_7_off_chain', '1_7_door_open', '1_7_can_knock', '1_7_hold_on', '1_7_dark', '1_7_photo_turned', '1_7_tapped', '1_7_watched'] as const;
const _s = new THREE.Vector3();
const _f = new THREE.Vector3();
const _w = new THREE.Vector3();
/** Her light is on it: this close to the middle of her view (deg). */
const WATCHED_DEG = 26;

export class WatchStage implements WatchHost {
  readonly locks: DoorLocks;
  readonly watch: NightWatch;
  readonly haunts: NightHaunts;
  readonly door: NightDoor;
  readonly echo = new KnockEcho();
  /** The watch is done: she may sit down. */
  over = false;
  /** Seconds since it was. */
  overT = 0;
  private early: string | null = null;
  private plan: ReturnType<typeof planNight>['watch'] = [];
  private asked = '';
  private hiss: AudioHandle | null = null;
  /** Knocks to come: seconds from now, and which door. */
  private answer: KnockAnswer | null = null;
  private answerT = 0;
  private answerIdx = 0;
  /** The door making itself fast, one lock after the other (s, -1 not). */
  private selfT = -1;
  private selfRun = false;
  private openIn = -1;
  private dipT = -1;
  private inTheDark: (() => void) | null = null;
  private exposure = 1;
  private dimmed = false;
  // ---- the handle
  private readonly hold: DoorHold;
  private holding = false;
  // ---- the dark: seconds since the power went (-1: it has not), and what is in it
  private darkT = -1;
  readonly fuse: FuseNight;
  private yaw0 = 0;
  private yaw1 = 0;
  private pitch0 = 0;
  private pitch1 = 0;
  /** The next click of its throat (s). */
  private clickT = 0;
  /** The desk lamp's light, borrowed for her phone's torch while the power is out (four lights). */
  private torch = 0;
  private torchOn = false;
  private readonly lampPos = new THREE.Vector3();
  private readonly lampAim = new THREE.Vector3();
  private readonly lampColor = new THREE.Color();
  private lampI = 0;
  private lampD = 0;
  private lampA = 0;
  private power = 1;
  private stepT = 0;
  private stepsLeft = 0;
  /** Where the steps in the dark are now. */
  private readonly walker = new THREE.Vector3();
  // ---- the kettle
  private kettleT = -1;
  private mugDue = false;
  /** The landing's figure is standing in the door's gap. */
  private inGap = false;
  private readonly steam: SteamPlume;
  private readonly mugSteam: SteamPlume;
  private readonly led: THREE.Mesh;
  private kettleSeen = false;
  private hinted = false;
  private readonly view: WatchView = { doorSeen: false, dark: false, busy: false, haunt: 'done' };

  constructor(readonly r: WatchRoom) {
    const n = r.n;
    r.dip = (f) => this.dip(f);
    this.locks = new DoorLocks({ worseAfter: n.watchWorseAfter, chainAfter: n.watchChainAfter, selfShutAfter: n.watchSelfShutAfter, shovesNeeded: Math.round(n.watchShoves) });
    this.hold = new DoorHold(n.watchHoldFor);
    this.fuse = new FuseNight({
      lit: n.watchFuseLit, show: n.watchFuseShow, stepEvery: n.watchFuseStep, places: r.eaterAt.length, stareMax: n.watchFuseStare, relief: n.watchFuseRelief,
      black: n.watchFuseBlack, charge: n.watchFuseCharge, face: n.watchFuseFace, out: n.watchFuseOut,
    });
    this.watch = new NightWatch({
      teachAfter: n.watchTeachAfter, lull: n.watchLull, lullStep: n.watchLullStep, lullMin: n.watchLullMin, stareMax: n.watchStareMax, lureAfter: n.watchLureAfter,
      layMax: n.watchLayMax, findMax: n.watchFindMax, reliefAfter: n.watchReliefAfter, kettle: n.watchKettle, max: n.watchMax,
    }, this.locks, this);
    this.door = new NightDoor(r.set, r.world, r.at.door.pos, { ajarDeg: n.watchAjarDeg, wideDeg: n.watchWideDeg, openRate: n.watchOpenRate, shutRate: n.watchShutRate });
    this.haunts = new NightHaunts(r);
    const k = r.at.kettle.pos;
    this.steam = new SteamPlume(_s.set(k[0] - 0.05, k[1] + 0.1, k[2]), { puffs: 10, life: 2.4, rise: 0.16, size0: 0.025, size1: 0.11, bright: 0.55, lean: [-0.03, -0.01] });
    const m = r.at.mug.pos;
    this.mugSteam = new SteamPlume(_s.set(m[0], m[1] + 0.09, m[2]), { puffs: 6, life: 2.8, rise: 0.09, size0: 0.015, size1: 0.06, bright: 0.4, lean: [-0.01, -0.005] });
    r.own(this.steam.material);
    r.own(this.mugSteam.material);
    const led = r.own(createGlowMaterial('#ff4020', 0.9, false, 'halo'));
    this.led = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.03), led);
    this.led.position.set(...r.at.kettleLed.pos);
    this.led.rotation.y = THREE.MathUtils.degToRad(r.at.kettleLed.yaw);
    this.led.visible = false;
    r.mug.visible = false;
    r.scene.add(this.steam.mesh, this.mugSteam.mesh, this.led);
  }

  /** The scene enters: a fresh night, its haunts drawn (kept by the save's flags). */
  enter(): void {
    this.exposure = this.r.ctx.renderer.exposure;
    this.reset();
    this.echo.reset();
    this.hinted = false;
    this.over = false;
    this.overT = 0;
    const p = planNight(this.r.ctx.haunts.draw('1_7_night'), this.haunts.zone);
    this.early = p.early;
    this.plan = p.watch;
  }

  /** Everything as it was: scene entry, and under the time cut's black. */
  reset(): void {
    this.watch.stop();
    this.locks.reset();
    this.door.reset();
    this.haunts.clear();
    this.hiss?.stop(0.1);
    this.hiss = null;
    this.answer = null;
    this.selfT = this.openIn = this.dipT = this.kettleT = -1;
    this.endDark();
    this.selfRun = false;
    this.power = 1;
    this.hold.stop();
    this.holding = false;
    this.r.ctx.input.unlock('1_7:hold');
    this.r.ctx.audio.setBedCut(1, 0.2);
    this.inTheDark = null;
    this.inGap = false;
    this.r.ctx.renderer.exposure = this.exposure;
    this.r.figure.visible = this.r.streetFigure.visible = this.r.leah.visible = false;
    this.r.mug.visible = this.led.visible = this.mugDue = this.kettleSeen = false;
    this.steam.level = this.mugSteam.level = 0;
    for (const f of FLAGS) this.r.ctx.flags.set(f, false);
  }

  /** The one haunt before the knock, while the walls glow. */
  layEarly(): void {
    if (this.early) this.haunts.get(this.early)?.lay();
  }

  start(): void {
    this.watch.start(this.plan);
  }

  // ---- WatchHost
  undo(id: LockId): void {
    if (!this.locks.undo(id)) return;
    this.loosen(id);
    if (!this.hinted) {
      this.hinted = true;
      this.r.ctx.hud.hint('watch_locks');
    }
  }

  private loosen(id: LockId): void {
    this.door.lock(id, false);
    this.r.sound(id === 'bolt' ? 'undo_bolt' : id === 'latch' ? 'undo_latch' : 'undo_chain');
  }

  lay(id: string): void {
    this.asked = id;
    this.haunts.get(id)?.lay();
  }

  release(id: string): void {
    const h = this.haunts.get(id);
    if (h) h.leaving = true;
  }

  lure(): void {
    this.r.sound('landing_creak');
  }

  handle(): void {
    if (this.locks.undo('latch')) this.loosen('latch');
    if (this.locks.undo('bolt')) this.loosen('bolt');
    this.hold.start();
    this.r.ctx.hud.hint('watch_hold');
  }

  /**
   * The breaker trips: black. A breath later her phone's torch is on in her hand (the desk lamp's
   * light, borrowed), and the way to the fuse box by the bathroom door is hers; wet steps come after her.
   */
  powerOut(): void {
    const p = this.r.at.prints.pos;
    this.darkT = 0;
    this.stepT = this.r.n.watchDarkSteps;
    this.stepsLeft = 14;
    this.walker.set(p[0], 0.05, p[2]);
    this.r.sound('fuse');
    this.r.sound('power_dip', { noCaption: true });
    this.r.ctx.audio.setBedCut(0.12, 0.05);
  }

  /** 1 while there is power in the flat's sockets (the TV), 0 while the breaker is out. */
  get mains(): number {
    return this.darkT < 0 || this.fuse.power ? 1 : 0;
  }

  /** Her phone's torch: the desk lamp's light in her hand. */
  private lightTorch(): void {
    const l = this.r.set.lampLight;
    if (!l || this.torchOn) return;
    this.torchOn = true;
    this.lampPos.copy(l.position);
    this.lampAim.copy(l.target.position);
    this.lampColor.copy(l.color);
    this.lampI = l.intensity;
    this.lampD = l.distance;
    this.lampA = l.angle;
    l.color.set('#dfe8ff');
    l.distance = 7;
    l.angle = 0.5;
  }

  /** The torch at her shoulder, down her look (after her eye has moved). */
  private aimTorch(): void {
    const l = this.r.set.lampLight;
    if (!l || !this.torchOn) return;
    const cam = this.r.ctx.player.camera;
    cam.getWorldPosition(_s);
    cam.getWorldDirection(_f);
    l.position.set(_s.x - _f.z * 0.16 + _f.x * 0.08, _s.y - 0.16, _s.z + _f.x * 0.16 + _f.z * 0.08);
    l.target.position.copy(_s).addScaledVector(_f, 3);
    if (this.fuse.phase === 'charge') {
      // the phone thrown up in front of her: from low, up under its head as it comes
      l.position.set(_s.x - _f.x * 0.25 - _f.z * 0.12, _s.y - 0.12, _s.z - _f.z * 0.25 + _f.x * 0.12);
      this.r.eater.face(l.target.position);
    }
    l.target.updateMatrixWorld();
    l.intensity = this.torch;
  }

  /** The lights are back, or the night is reset: the lamp on its bench again, whoever it was gone. */
  private endDark(): void {
    const ctx = this.r.ctx;
    const l = this.r.set.lampLight;
    if (l && this.torchOn) {
      l.position.copy(this.lampPos);
      l.target.position.copy(this.lampAim);
      l.target.updateMatrixWorld();
      l.color.copy(this.lampColor);
      l.intensity = this.lampI;
      l.distance = this.lampD;
      l.angle = this.lampA;
      this.r.phone(false);
    }
    this.torchOn = false;
    this.torch = 0;
    this.darkT = -1;
    this.fuse.reset();
    this.power = 1;
    if (this.r.eater.visible) this.r.eater.hide();
    ctx.player.fovTarget = null;
    ctx.hud.setHush('1_7:fuse', false);
    ctx.input.unlock('1_7:fuse');
  }

  /** The breaker is thrown (by her, or by itself when she never goes to it). */
  private throwBreaker(byItself = false): void {
    if (this.darkT < 0) return;
    const ctx = this.r.ctx;
    const played = ctx.scares.played('1_7_fuse');
    const second = this.fuse.phase === 'there';
    if (byItself) this.fuse.byItself(played);
    else if (!this.fuse.throw(played)) return;
    ctx.hud.hideHint();
    this.r.phone(false);
    this.r.sound('fuse');
    ctx.audio.setBedCut(1, 0.25);
    // gone with the dark, before there is light to see it go
    this.r.eater.hide();
    if (second || byItself || played) ctx.input.unlock('1_7:fuse');
    else ctx.input.lock('1_7:fuse', { move: true, look: false });
  }

  /** It trips again: the dark, her light with it. */
  private trip(): void {
    const ctx = this.r.ctx;
    this.r.sound('fuse', { noCaption: true });
    this.r.sound('power_dip', { noCaption: true });
    ctx.audio.setBedCut(0, 0.03);
    ctx.hud.setHush('1_7:fuse', true);
    ctx.input.lock('1_7:fuse', { move: true, look: true });
    this.r.phone(false);
    this.power = this.r.n.watchDarkLevel * 0.4;
    this.torch = 0;
    if (!this.torchOn) this.lightTorch();
  }

  /** Her head to be turned to (x, y, z) from where it is now. */
  private aimHead(x: number, y: number, z: number): void {
    const p = this.r.ctx.player;
    p.camera.getWorldPosition(_s);
    this.yaw0 = p.yaw;
    this.pitch0 = p.pitch;
    let d = (Math.atan2(-(x - _s.x), -(z - _s.z)) - p.yaw) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    this.yaw1 = p.yaw + d;
    this.pitch1 = Math.atan2(y - _s.y, Math.max(0.3, Math.hypot(x - _s.x, z - _s.z)));
  }

  /** Her head on its way there, 0..1. */
  private turnHead(k: number): void {
    const p = this.r.ctx.player;
    const e = k * k * (3 - 2 * k);
    p.yaw = this.yaw0 + (this.yaw1 - this.yaw0) * e;
    p.pitch = this.pitch0 + (this.pitch1 - this.pitch0) * e;
  }

  /** It is at its place, and has been. */
  private placeEater(): void {
    const m = this.r.eaterAt[Math.min(this.fuse.place, this.r.eaterAt.length - 1)].pos;
    const p = this.r.ctx.player.position;
    this.r.eater.stand(m[0], m[2], p.x, p.z);
    this.walker.set(m[0], 0.05, m[2]);
  }

  /**
   * scares.json 1_7_fuse (grab, no sting), on its first frame: her light comes on and it is on all
   * fours, coming, down the clearest line there is to her (the nearest to where she looks).
   */
  fuseHit(): void {
    const r = this.r;
    const p = r.ctx.player;
    p.camera.getWorldPosition(_s);
    let best = 0;
    let bestD = 0;
    let bestScore = -1;
    for (let i = 0; i < 24; i++) {
      const h = p.yaw + ((i * Math.PI) / 12) * (i % 2 ? 1 : -1) * 0.5;
      const d = Math.min(this.clear(-Math.sin(h), -Math.cos(h)), r.n.watchFuseFrom);
      const score = d - 0.02 * i;
      if (score > bestScore) {
        bestScore = score;
        best = h;
        bestD = d;
      }
    }
    const dx = -Math.sin(best);
    const dz = -Math.cos(best);
    this.walker.set(_s.x + dx * bestD, 0, _s.z + dz * bestD);
    r.eater.charge(_s, dx, dz, bestD);
    // she was turned to it in the black
    this.aimHead(this.walker.x, 1.0, this.walker.z);
    this.turnHead(1);
    this.pitch0 = p.pitch;
    r.ctx.hud.setCaptionLow(true);
    p.fovRate = 22;
    p.fovTarget = p.camera.fov + 7;
  }

  /** How far a body can come at her along (dx, dz) from her eye's place (m). */
  private clear(dx: number, dz: number): number {
    let d = this.r.n.watchFuseFrom + 0.4;
    _f.set(dx, 0, dz);
    for (let i = -1; i <= 1; i++) {
      _w.set(_s.x - dz * 0.26 * i, 0.3, _s.z + dx * 0.26 * i);
      const hit = this.r.world.raycast(_w, _f, d);
      if (hit !== null) d = Math.min(d, hit.dist);
    }
    return Math.max(0.9, d - 0.4);
  }

  private updateDark(dt: number): void {
    if (this.darkT < 0) return;
    const r = this.r;
    const n = r.n;
    const ctx = r.ctx;
    const fuse = this.fuse;
    const was = this.darkT;
    this.darkT += dt;
    if (fuse.phase === 'off') {
      this.power = Math.max(n.watchDarkLevel, this.power - dt * 6);
      if (was < n.watchTorchAfter && this.darkT >= n.watchTorchAfter) {
        this.lightTorch();
        r.phone(true);
        ctx.audio.play('sfx.phone.pickup', { volume: 0.4, noCaption: true });
        ctx.hud.hint('watch_dark');
      }
      // the light found, the phone goes down to her side, its beam still ahead of her: her hand is free
      const down = n.watchTorchAfter + 1.7;
      if (was < down && this.darkT >= down) r.phone(false);
      if (this.torchOn) this.torch = Math.min(n.watchTorch, this.torch + n.watchTorch * dt * 8);
      this.stepT -= dt;
      if (this.stepT <= 0 && this.stepsLeft > 0) {
        // wet steps, from the door to right behind her; they stop there
        const p = ctx.player.position;
        const dx = p.x - this.walker.x;
        const dz = p.z - this.walker.z;
        const d = Math.hypot(dx, dz);
        this.stepT = 0.85;
        if (d > 0.9) {
          const go = Math.min(0.62, d - 0.75) / d;
          this.walker.x += dx * go;
          this.walker.z += dz * go;
          this.stepsLeft--;
          r.sound('prints', { position: this.walker });
        }
      }
      if (this.darkT > n.watchDarkMax) this.throwBreaker(true);
      this.aimTorch();
      return;
    }
    const m = r.eater.model.position;
    const e = fuse.update(dt, fuse.phase === 'there' && this.torch > 0 && inView(r, m.x, 1.5, m.z, WATCHED_DEG));
    if (e === 'trip') {
      this.trip();
      this.placeEater();
      this.aimHead(m.x, 1.85, m.z);
      if (r.set.lampLight) r.set.lampLight.angle = 0.62;
      this.clickT = n.watchFuseFind + 0.1;
    } else if (e === 'step') {
      this.placeEater();
      r.sound('prints', { position: this.walker });
      this.clickT = Math.min(this.clickT, 0.5);
    } else if (e === 'again') {
      this.trip();
      r.eater.hide();
    } else if (e === 'charge') void ctx.scares.play('1_7_fuse');
    else if (e === 'gone') {
      // black; it was never there
      r.eater.hide();
      this.torch = 0;
      ctx.player.fovTarget = null;
      r.sound('eater_hit', { noCaption: true });
      ctx.audio.bodyFoley('gasp');
      ctx.haunts.notice('1_7_lights');
    } else if (e === 'home') {
      // the breaker goes home by itself. What came in left its feet on the boards, up to hers
      r.sound('fuse');
      ctx.audio.setBedCut(1, 1.2);
      const p = ctx.player;
      this.haunts.tracks(this.walker.x, this.walker.z, p.position.x, p.position.z);
      ctx.hud.setCaptionLow(false);
      p.pitch = -THREE.MathUtils.degToRad(n.watchFuseDown);
    }
    switch (fuse.phase) {
      case 'lit':
      case 'relief':
        this.power = Math.min(1, this.power + dt * 9);
        // the picture comes up; her light goes out in it
        this.torch = Math.max(0, this.torch - n.watchTorch * dt * 8);
        break;
      case 'there': {
        this.power = n.watchDarkLevel;
        const find = fuse.t - n.watchFuseFind;
        if (find < 0) {
          this.power *= 0.4;
          this.torch = 0;
        } else {
          // her light comes on as her head comes round to it
          // (no brighter on it for being nearer: a hand's light, not a stage's)
          const near = Math.min(1, Math.hypot(m.x - ctx.player.position.x, m.z - ctx.player.position.z) / n.watchFuseFrom);
          this.torch = Math.min(n.watchFuseTorch * Math.pow(near, 1.4), this.torch + n.watchFuseTorch * dt * 10);
          if (fuse.t < n.watchFuseShow) this.turnHead(Math.min(1, find / 0.42));
          else if (fuse.t - dt < n.watchFuseShow) {
            ctx.input.unlock('1_7:fuse');
            ctx.input.lock('1_7:fuse', { move: true, look: false });
            ctx.hud.hint('watch_again', { again: true });
          }
        }
        ctx.player.camera.getWorldPosition(_s);
        r.eater.updateStand(dt, _s);
        this.clickT -= dt;
        if (this.clickT <= 0) {
          this.clickT = 1.1 + 0.5 * Math.sin(this.darkT * 7);
          r.eater.jerk();
          r.sound('eater_click', { position: r.eater.face(_w) });
        }
        break;
      }
      case 'black':
        this.power = 0;
        this.torch = 0;
        break;
      case 'charge': {
        this.power = n.watchFuseLevel;
        this.torch = n.watchFuseLight;
        ctx.player.camera.getWorldPosition(_s);
        const k = r.eater.updateCharge(dt, fuse.t, n.watchFuseCharge, n.watchFuseNear, n.watchFuseIn, n.watchFuseFace, n.watchFuseShake, _s);
        if (r.eater.falls > 0 && k < 1) r.sound('eater_step', { position: r.eater.model.position, noCaption: true });
        // she goes back from it
        const p = ctx.player;
        p.pitch = this.pitch0 * (1 - k * k);
        if (k >= 1 && p.fovTarget !== null) p.fovTarget = n.watchFuseFov;
        break;
      }
      case 'out':
        this.power = 0;
        break;
      case 'home':
        this.power = Math.min(1, this.power + dt * 2.5);
        this.torch = 0;
        if (this.power >= 1) {
          this.endDark();
          return;
        }
        break;
      default:
        break;
    }
    this.aimTorch();
  }

  breakIn(): void {
    if (this.locks.on.bolt) this.loosen('bolt');
    if (this.locks.on.latch) this.loosen('latch');
    this.locks.open();
    this.openIn = this.r.n.watchBreakAfter;
    const d = this.r.at.chain.pos;
    this.r.turn(d[0], d[1] - 0.2, d[2]);
  }

  kettle(): void {
    this.kettleT = this.r.n.watchKettleFrom;
    this.led.visible = true;
    this.mugDue = true;
    this.r.sound('kettle_on');
    this.r.sound('kettle', { offset: this.kettleT, noCaption: true });
  }

  /** WatchHost: let her sit. */
  done(): void {
    this.over = true;
    this.overT = 0;
    this.haunts.release();
    this.r.ctx.flags.set('1_7_watched', true);
    this.r.ctx.objectives.set('1_7_rest');
  }

  // ---- her hands (interactables, event 1_7.watch)
  use(what: string): void {
    const ctx = this.r.ctx;
    if (what === 'bolt' || what === 'latch' || what === 'chain') {
      if (!this.locks.fix(what)) return;
      this.door.lock(what, true);
      this.r.sound(what === 'bolt' ? 'fix_bolt' : what === 'latch' ? 'fix_latch' : 'fix_chain');
    } else if (what === 'push') {
      const s = this.locks.shove();
      if (s === 'held') {
        this.door.held();
        this.r.sound('door_held');
      } else if (s === 'shut') {
        this.door.state('shut');
        this.hiss?.stop(0.12);
        this.hiss = null;
        this.r.sound('door_shut');
      }
    } else if (what === 'hold') {
      this.holding = this.hold.on;
      if (this.holding) ctx.input.lock('1_7:hold', { move: true });
    } else if (what === 'fuse') this.throwBreaker();
    else if (what === 'knock') {
      if (this.answer) return;
      this.echo.knock();
      this.r.sound('knock_own');
    } else if (what === 'photo') this.haunts.photo.turnBack();
    this.flags(ctx);
  }

  private letGo(): void {
    if (!this.holding) return;
    this.holding = false;
    this.r.ctx.input.unlock('1_7:hold');
  }

  private flags(ctx = this.r.ctx): void {
    const l = this.locks;
    const shut = l.door === 'shut' && !this.selfRun;
    const f = ctx.flags;
    const hold = this.hold.on && shut;
    this.flag(f, '1_7_hold_on', hold);
    this.flag(f, '1_7_dark', this.darkT >= 0 && this.fuse.canThrow);
    this.flag(f, '1_7_off_bolt', shut && !hold && !l.on.bolt);
    this.flag(f, '1_7_off_latch', shut && !hold && !l.on.latch);
    this.flag(f, '1_7_off_chain', shut && !l.on.chain);
    this.flag(f, '1_7_door_open', l.door !== 'shut' && this.openIn < 0);
    this.flag(f, '1_7_can_knock', l.secure && !this.selfRun && this.darkT < 0 && !this.answer && (this.watch.running || this.over) && !f.get('1_7_tapped'));
  }

  private flag(f: WatchRoom['ctx']['flags'], key: string, on: boolean): void {
    if (!!f.get(key) !== on) f.set(key, on);
  }

  private dip(f: () => void): void {
    this.inTheDark = f;
    this.dipT = 0;
    this.r.sound('power_dip');
  }

  private onDoor(e: DoorEvent): void {
    if (e === 'bolt' || e === 'latch') this.loosen(e);
    else if (e === 'ajar') {
      if (this.locks.door === 'ajar') this.appear();
      this.door.state(this.locks.door);
      this.r.sound('door_creak');
    } else if (e === 'chain') {
      this.loosen('chain');
      this.dip(() => {
        this.r.figure.visible = this.inGap = false;
        this.hiss?.stop(0.05);
        this.hiss = null;
        this.door.state('wide');
        this.r.sound('door_creak');
      });
    } else if (e === 'selfShut') {
      this.door.state('shut');
      this.r.sound('door_shut');
      this.selfT = 0;
      this.selfRun = true;
    }
  }

  /** The thing in the gap. */
  private appear(): void {
    const c = this.haunts.get('1_7_corner');
    if (c && c.state !== 'gone') c.end();
    const m = this.r.at.gap;
    const f = this.r.figure;
    f.position.set(...m.pos);
    f.rotation.set(0, THREE.MathUtils.degToRad(m.yaw), 0);
    setFigureGlow(f, this.r.n.watchGapGlow);
    f.visible = this.inGap = true;
    this.hiss = this.r.sound('gap_static', { fadeIn: 0.6 });
  }

  /** Every frame of 1.7 (the early haunt runs before the watch does). `busy`: a line, a call or the peephole has the stage. Allocation-free. */
  update(dt: number, busy: boolean): void {
    const r = this.r;
    const ctx = r.ctx;
    const calm = !!ctx.settings.get('reduceFlashing');
    this.haunts.update(dt);

    const p = ctx.player.position;
    const v = this.view;
    v.doorSeen = inView(r, r.at.feet.pos[0], 1.2, 2.4, 45);
    v.dark = this.darkT >= 0;
    v.busy = busy || this.echo.listening || !!this.answer || this.selfRun || this.dipT >= 0;
    v.haunt = this.asked ? this.haunts.status(this.asked) : 'done';
    this.watch.update(dt, v);

    if (this.hold.on) {
      if (this.holding && (busy || !ctx.input.isDown('interact') || !v.doorSeen)) this.letGo();
      if (this.locks.door !== 'shut') {
        this.letGo();
        this.hold.stop();
      }
      const h = this.hold.update(busy ? 0 : dt, this.holding);
      if (h === 'shove') {
        this.door.jolt(THREE.MathUtils.degToRad((this.holding ? 1.6 : 3.2) + 1.6 * this.hold.k));
        r.sound('door_held', { volume: 0.55 + 0.45 * this.hold.k });
      } else if (h === 'done') {
        // it stops. Then the locks go home by themselves
        this.letGo();
        r.ctx.hud.hideHint();
        this.locks.reset();
        this.selfT = -r.n.watchHoldQuiet;
        this.selfRun = true;
      }
    }

    if (this.openIn >= 0) {
      this.openIn -= dt;
      if (this.openIn < 0) this.onDoor('ajar');
    } else if (this.watch.running && !busy && this.dipT < 0 && !this.holding && this.darkT < 0) {
      const e = this.locks.update(dt);
      if (e) this.onDoor(e);
    }
    if (this.selfRun) {
      // shut: and the locks go home, one, two, three
      const was = this.selfT;
      this.selfT += dt;
      for (let i = 0; i < 3; i++) {
        const at = 0.9 + i * 0.7;
        if (was < at && this.selfT >= at) {
          const id = LOCK_IDS[i];
          if (this.door.isOn(id)) continue;
          this.door.lock(id, true);
          r.sound(id === 'bolt' ? 'fix_bolt' : id === 'latch' ? 'fix_latch' : 'fix_chain');
        }
      }
      if (this.selfT > 3.2) {
        this.selfT = -1;
        this.selfRun = false;
      }
    }
    this.door.update(dt, p.x, p.z);
    if (this.inGap && this.locks.door === 'shut' && !this.hiss && this.door.swing < 0.02) {
      // the door is shut on it (the figure is borrowed: only what the gap showed is put away here)
      this.inGap = false;
      if (this.haunts.get('1_7_corner')?.state === 'gone' && this.haunts.peep.state !== 'found') r.figure.visible = false;
    }

    // she knocked: it knocks back
    if (!this.answer) {
      const a = this.echo.update(dt);
      if (a) {
        this.answer = a;
        this.answerT = this.answerIdx = 0;
      }
    } else {
      const a = this.answer;
      while (this.answerIdx < a.times.length && this.answerT >= a.times[this.answerIdx]) {
        r.sound(a.inside ? 'knock_inside' : 'knock_back', { noCaption: this.answerIdx > 0 });
        this.answerIdx++;
      }
      this.answerT += dt;
      if (this.answerIdx >= a.times.length && this.answerT > a.times[a.times.length - 1] + 0.8) {
        this.answer = null;
        ctx.haunts.notice('1_7_knock_back');
      }
    }

    // the lights
    this.updateDark(dt);
    const was = this.power < 1 || this.dipT >= 0;
    let lit = this.power;
    if (this.dipT >= 0) {
      this.dipT += dt;
      lit *= powerDip(this.dipT, calm);
      if (this.inTheDark && (dipDark(this.dipT, calm) || this.dipT > DIP_SECONDS * 3)) {
        const f = this.inTheDark;
        this.inTheDark = null;
        f();
      }
      if (this.dipT > DIP_SECONDS * (calm ? 3 : 1) && !this.inTheDark) {
        this.dipT = -1;
      }
    }
    if (was || this.dimmed) ctx.renderer.exposure = this.exposure * lit;
    this.dimmed = was;

    this.updateKettle(dt);
    if (this.over) this.overT += dt;
    this.flags();
  }

  private updateKettle(dt: number): void {
    const r = this.r;
    if (this.kettleT >= 0) {
      const was = this.kettleT;
      this.kettleT += dt;
      if (this.kettleT < KETTLE_CLICK_AT) {
        const k = THREE.MathUtils.clamp((this.kettleT - r.n.watchKettleFrom) / (KETTLE_CLICK_AT - r.n.watchKettleFrom), 0, 1);
        this.steam.level = k * k;
      } else {
        if (was < KETTLE_CLICK_AT) {
          // the thermostat: only a kettle
          this.led.visible = false;
          r.ctx.audio.caption('sfx.apt.kettle.boil');
        }
        this.steam.level = Math.max(0, this.steam.level - dt * 0.09);
      }
      const k = r.at.kettle.pos;
      if (!this.kettleSeen && inView(r, k[0], k[1] + 0.1, k[2], 26)) {
        this.kettleSeen = true;
        r.ctx.haunts.notice('1_7_kettle');
      }
    }
    if (this.mugDue) {
      const m = r.at.mug.pos;
      if (!inView(r, m[0], m[1], m[2], 58)) {
        this.mugDue = false;
        r.mug.visible = true;
        this.mugSteam.level = 0.45;
      }
    }
    this.steam.update(dt);
    this.mugSteam.update(dt);
  }

  dispose(): void {
    this.haunts.dispose();
  }
}
