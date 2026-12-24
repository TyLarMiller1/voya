import * as THREE from 'three';
import type { AudioHandle } from '../../audio/AudioSystem';
import { KETTLE_CLICK_AT } from '../../audio/nightFoley';
import { createGlowMaterial, setFigureGlow } from '../../assets/placeholderModels';
import { DoorLocks, KnockEcho, LOCK_IDS, NightWatch, dipDark, powerDip, DIP_SECONDS } from './watchLogic';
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
 *  - The break brings her look round to the door once (NightRoom `turn`), the only time.
 *  - The relief: her kettle, by itself. It boils. It clicks off. There is a mug poured beside it.
 */

export interface WatchRoom extends NightRoom {
  /** Ease her look to a point (longNight's look assist: never a lock). */
  turn(x: number, y: number, z: number): void;
  mug: THREE.Object3D;
}

const FLAGS = ['1_7_off_bolt', '1_7_off_latch', '1_7_off_chain', '1_7_door_open', '1_7_can_knock', '1_7_photo_turned', '1_7_tapped', '1_7_watched'] as const;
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
  private openIn = -1;
  private dipT = -1;
  private inTheDark: (() => void) | null = null;
  private exposure = 1;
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
  private readonly view: WatchView = { doorSeen: false, atDoor: false, busy: false, haunt: 'done' };

  constructor(readonly r: WatchRoom) {
    const n = r.n;
    r.dip = (f) => this.dip(f);
    this.locks = new DoorLocks({ worseAfter: n.watchWorseAfter, chainAfter: n.watchChainAfter, selfShutAfter: n.watchSelfShutAfter, shovesNeeded: Math.round(n.watchShoves) });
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

  /** The scene enters: a fresh night, five haunts drawn (kept by the save's flags). */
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
    } else if (what === 'knock') {
      if (this.answer) return;
      this.echo.knock();
      this.r.sound('knock_own');
    } else if (what === 'photo') this.haunts.photo.turnBack();
    this.flags(ctx);
  }

  private flags(ctx = this.r.ctx): void {
    const l = this.locks;
    const shut = l.door === 'shut' && this.selfT < 0;
    const f = ctx.flags;
    this.flag(f, '1_7_off_bolt', shut && !l.on.bolt);
    this.flag(f, '1_7_off_latch', shut && !l.on.latch);
    this.flag(f, '1_7_off_chain', shut && !l.on.chain);
    this.flag(f, '1_7_door_open', l.door !== 'shut' && this.openIn < 0);
    this.flag(f, '1_7_can_knock', l.secure && this.selfT < 0 && !this.answer && (this.watch.running || this.over) && !f.get('1_7_tapped'));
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

    const d = r.at.chain.pos;
    const p = ctx.player.position;
    const v = this.view;
    v.doorSeen = inView(r, r.at.feet.pos[0], 1.2, 2.4, 45);
    v.atDoor = v.doorSeen && Math.hypot(p.x - d[0] - 0.2, p.z - d[2]) < 1.35;
    v.busy = busy || this.echo.listening || !!this.answer || this.selfT >= 0 || this.dipT >= 0;
    v.haunt = this.asked ? this.haunts.status(this.asked) : 'done';
    this.watch.update(dt, v);

    if (this.openIn >= 0) {
      this.openIn -= dt;
      if (this.openIn < 0) this.onDoor('ajar');
    } else if (this.watch.running && !busy && this.dipT < 0) {
      const e = this.locks.update(dt);
      if (e) this.onDoor(e);
    }
    if (this.selfT >= 0) {
      // shut: and the locks go home, one, two, three
      const was = this.selfT;
      this.selfT += dt;
      for (let i = 0; i < 3; i++) {
        const at = 0.9 + i * 0.7;
        if (was < at && this.selfT >= at) {
          const id = LOCK_IDS[i];
          this.door.lock(id, true);
          r.sound(id === 'bolt' ? 'fix_bolt' : id === 'latch' ? 'fix_latch' : 'fix_chain');
        }
      }
      if (this.selfT > 3.2) this.selfT = -1;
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
    if (this.dipT >= 0) {
      this.dipT += dt;
      ctx.renderer.exposure = this.exposure * powerDip(this.dipT, calm);
      if (this.inTheDark && (dipDark(this.dipT, calm) || this.dipT > DIP_SECONDS * 3)) {
        const f = this.inTheDark;
        this.inTheDark = null;
        f();
      }
      if (this.dipT > DIP_SECONDS * (calm ? 3 : 1) && !this.inTheDark) {
        this.dipT = -1;
        ctx.renderer.exposure = this.exposure;
      }
    }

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
