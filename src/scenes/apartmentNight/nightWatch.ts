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
 *  - The dark: the power goes (the picture's exposure to `darkLevel`, the beds down), wet steps come
 *    from the door and stop behind her. The lamp lit, someone is standing in its light, for a breath.
 *  - The break brings her look round to the door once (NightRoom `turn`), the only time.
 *  - The relief: her kettle, by itself. It boils. It clicks off. There is a mug poured beside it.
 */

export interface WatchRoom extends NightRoom {
  /** Ease her look to a point (longNight's look assist: never a lock). */
  turn(x: number, y: number, z: number): void;
  mug: THREE.Object3D;
  /** Where someone may stand as the lamp comes on. */
  darkAt: readonly { pos: readonly number[]; yaw: number }[];
}

const FLAGS = ['1_7_off_bolt', '1_7_off_latch', '1_7_off_chain', '1_7_door_open', '1_7_can_knock', '1_7_hold_on', '1_7_dark', '1_7_photo_turned', '1_7_tapped', '1_7_watched'] as const;
const _s = new THREE.Vector3();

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
  // ---- the dark: seconds since the power went (-1: it has not), and since the lamp came on
  private darkT = -1;
  private litT = -1;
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
  /** Someone is standing in the lamp's light. */
  private inLight = false;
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
    this.selfT = this.openIn = this.dipT = this.kettleT = this.darkT = this.litT = -1;
    this.selfRun = false;
    this.power = 1;
    this.hold.stop();
    this.holding = false;
    this.r.ctx.input.unlock('1_7:hold');
    this.r.ctx.audio.setBedCut(1, 0.2);
    this.inTheDark = null;
    this.inGap = this.inLight = false;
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

  powerOut(): void {
    const p = this.r.at.prints.pos;
    this.darkT = 0;
    this.stepT = this.r.n.watchDarkSteps;
    this.stepsLeft = 9;
    this.walker.set(p[0], 0.05, p[2]);
    this.r.sound('power_dip');
    this.r.ctx.audio.setBedCut(0.12, 0.05);
    this.r.ctx.hud.hint('watch_dark');
  }

  /** The lamp comes on: whoever was in the dark is in its light, where she is looking. */
  private relight(): void {
    if (this.darkT < 0 || this.litT >= 0) return;
    this.litT = 0;
    const r = this.r;
    r.sound('power_dip');
    r.ctx.audio.setBedCut(1, 0.6);
    r.ctx.hud.hideHint();
    const cam = r.ctx.activeCamera;
    cam.getWorldPosition(_s);
    const yaw = r.ctx.player.yaw;
    let best = -1;
    let bestK = 0.3;
    for (let i = 0; i < r.darkAt.length; i++) {
      const m = r.darkAt[i].pos;
      const dx = m[0] - _s.x;
      const dz = m[2] - _s.z;
      const d = Math.hypot(dx, dz);
      if (d < 1.1) continue;
      const k = (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / d;
      if (k > bestK) {
        bestK = k;
        best = i;
      }
    }
    if (best < 0 || this.haunts.get('1_7_corner')?.state === 'there') return;
    const m = r.darkAt[best].pos;
    const f = r.figure;
    f.position.set(m[0], m[1], m[2]);
    f.rotation.set(0, Math.atan2(_s.x - m[0], _s.z - m[2]), 0);
    setFigureGlow(f, r.n.watchGapGlow);
    f.visible = this.inLight = true;
    this.hiss = r.sound('lamp_static', { position: _s.set(m[0], 1.3, m[2]) });
  }

  private updateDark(dt: number): void {
    if (this.darkT < 0) return;
    const r = this.r;
    const n = r.n;
    this.darkT += dt;
    if (this.litT < 0) {
      this.power = Math.max(n.watchDarkLevel, this.power - dt * 6);
      this.stepT -= dt;
      if (this.stepT <= 0 && this.stepsLeft > 0) {
        // wet steps, from the door to right behind her; they stop there
        const p = r.ctx.player.position;
        const dx = p.x - this.walker.x;
        const dz = p.z - this.walker.z;
        const d = Math.hypot(dx, dz);
        this.stepT = 0.85;
        if (d < 0.9) this.stepsLeft = 0;
        else {
          const go = Math.min(0.62, d - 0.75) / d;
          this.walker.x += dx * go;
          this.walker.z += dz * go;
          this.stepsLeft--;
          r.sound('prints', { position: this.walker });
        }
      }
      if (this.darkT > n.watchDarkMax) this.relight();
      return;
    }
    this.litT += dt;
    this.power = Math.min(1, this.power + dt * 5);
    if (this.inLight && this.litT > n.watchLitFor) {
      this.inLight = false;
      this.dip(() => {
        r.figure.visible = false;
        this.hiss?.stop(0.03);
        this.hiss = null;
        r.ctx.haunts.notice('1_7_lights');
      });
    } else if (!this.inLight && this.litT > n.watchLitFor + 1.2) {
      this.darkT = this.litT = -1;
      this.power = 1;
    }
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
    } else if (what === 'lamp') this.relight();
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
    this.flag(f, '1_7_dark', this.darkT >= 0 && this.litT < 0);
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
