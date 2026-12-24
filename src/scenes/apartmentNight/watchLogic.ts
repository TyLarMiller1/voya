/**
 * 1.7's watch, the pure rules (longNight.ts runs them, tests/nightWatch.test.ts): between the
 * peephole and the morning Leah has one job, "Keep the door locked till morning", in a room that
 * will not behave.
 *
 *  - DoorLocks: the bolt, the lock and the chain. One slides back by itself (the scene calls
 *    `undo`, with a sound the player learns); Leah shuts it (`fix`). Left alone it gets worse every
 *    `worseAfter` s: the other one goes too, then the door opens a crack on its chain (`ajar`),
 *    then the chain drops and it stands wide (`wide`), and at last it shuts and locks itself
 *    (`selfShut`: whatever wanted in is in, or gone; there is no fail state). An open door is
 *    pushed to: on the chain something holds it the first time (`shovesNeeded`).
 *  - NightWatch: the order of the night (WATCH_STEPS). One job is never asked for twice in the same
 *    way: a bolt slides back (she shuts it); something in the room; the handle turns and she holds
 *    the door shut against it (DoorHold); something else; the power goes and she finds the lamp in
 *    the dark; something else; then the break (the door on its chain whatever she did), then the
 *    kettle, then it lets her go. One thing at a time: nothing starts while a haunt is waiting to
 *    be found, a lock is open or somebody is speaking, and everything waits a bounded time, so an
 *    idle player reaches the morning too.
 *  - KnockEcho: knock on the door and something knocks back, in her rhythm, once more than she did.
 *
 * Unreal: DoorLocks and KnockEcho are a component on BP_FrontDoor, NightWatch the level's
 * StateTree; the numbers DT_SceneTuning `1_7__watch*`.
 */

export type LockId = 'bolt' | 'latch' | 'chain';
export const LOCK_IDS: readonly LockId[] = ['bolt', 'latch', 'chain'];
export type DoorState = 'shut' | 'ajar' | 'wide';
/** What the door did by itself this frame. */
export type DoorEvent = LockId | 'ajar' | 'selfShut' | null;

export interface DoorTuning {
  /** Seconds an open lock is left alone before the other goes, and then the door. */
  worseAfter: number;
  /** Seconds the door stands on its chain before the chain drops, and wide before it shuts itself. */
  chainAfter: number;
  selfShutAfter: number;
  /** Pushes it takes to shut it while something holds it (on the chain). */
  shovesNeeded: number;
}

export class DoorLocks {
  readonly on: Record<LockId, boolean> = { bolt: true, latch: true, chain: true };
  door: DoorState = 'shut';
  /** Times it has been left until it shut itself. */
  selfShuts = 0;
  private worseT = 0;
  private shoves = 0;

  constructor(readonly t: DoorTuning) {}

  reset(): void {
    this.on.bolt = this.on.latch = this.on.chain = true;
    this.door = 'shut';
    this.worseT = this.shoves = this.selfShuts = 0;
  }

  /** Shut, with all three on. */
  get secure(): boolean {
    return this.door === 'shut' && this.on.bolt && this.on.latch && this.on.chain;
  }

  /** Something undoes a lock. False if it already was. */
  undo(id: LockId): boolean {
    if (!this.on[id]) return false;
    this.on[id] = false;
    this.worseT = 0;
    return true;
  }

  /** Leah does a lock up again (only on a shut door). */
  fix(id: LockId): boolean {
    if (this.on[id] || this.door !== 'shut') return false;
    this.on[id] = true;
    this.worseT = 0;
    return true;
  }

  /** The door comes open on its chain now (the break). */
  open(): void {
    if (this.door !== 'shut') return;
    this.on.bolt = this.on.latch = false;
    this.door = 'ajar';
    this.worseT = this.shoves = 0;
  }

  /** Leah pushes the open door: 'held' (it comes back), 'shut', or null (it is shut already). */
  shove(): 'held' | 'shut' | null {
    if (this.door === 'shut') return null;
    this.shoves++;
    this.worseT = 0;
    if (this.door === 'ajar' && this.shoves < this.t.shovesNeeded) return 'held';
    this.door = 'shut';
    this.shoves = 0;
    return 'shut';
  }

  /** What happens by itself (paused by the caller while she cannot act). */
  update(dt: number): DoorEvent {
    if (this.secure) return null;
    this.worseT += dt;
    if (this.door === 'wide') {
      if (this.worseT < this.t.selfShutAfter) return null;
      this.door = 'shut';
      this.on.bolt = this.on.latch = this.on.chain = true;
      this.selfShuts++;
      this.worseT = 0;
      return 'selfShut';
    }
    if (this.door === 'ajar') {
      if (this.worseT < this.t.chainAfter) return null;
      this.worseT = 0;
      this.on.chain = false;
      this.door = 'wide';
      return 'chain';
    }
    if (this.worseT < this.t.worseAfter) return null;
    this.worseT = 0;
    if (this.on.bolt) { this.on.bolt = false; return 'bolt'; }
    if (this.on.latch) { this.on.latch = false; return 'latch'; }
    this.shoves = 0;
    if (!this.on.chain) { this.door = 'wide'; return 'ajar'; }
    this.door = 'ajar';
    return 'ajar';
  }
}

/** Where a haunt is: by the door (a sound calls her there once it is laid), in the room behind her, or `soon`: seen from the door too, so laid any time before. */
export type HauntZone = 'door' | 'room' | 'soon';

export interface WatchTuning {
  /** From the peephole to the first bolt (it turns in front of her: the rule, seen once). */
  teachAfter: number;
  /** Quiet between rounds, shrinking by `lullStep` a round down to `lullMin`. */
  lull: number;
  lullStep: number;
  lullMin: number;
  /** A bolt waits at most this long for her to look away from the door. */
  stareMax: number;
  /** From a door haunt laid to the sound at the door that calls her to it. */
  lureAfter: number;
  /** A haunt waits at most this long to be laid unseen, then to be found. */
  layMax: number;
  findMax: number;
  /** After the break is over, the quiet before the kettle; after the kettle, before she may sit. */
  reliefAfter: number;
  /** The kettle's length (switch to click, and a beat of looking at it). */
  kettle: number;
  /** The whole watch at most: past it the door is made fast and the morning may come. */
  max: number;
}

/** What the watch sees of the game this frame. */
export interface WatchView {
  /** The door is in her view. */
  doorSeen: boolean;
  /** The power is out and the lamp not lit again yet. */
  dark: boolean;
  /** Something else has the stage (a line, the peephole, a call, an answering knock). */
  busy: boolean;
  /** The haunt asked for: still waiting to be laid, there to be found, or over with. */
  haunt: 'waiting' | 'there' | 'done';
}

/** What the watch does to the room. */
export interface WatchHost {
  undo(id: LockId): void;
  lay(haunt: string): void;
  /** The haunt has had its time: let it go (unseen). */
  release(haunt: string): void;
  /** A sound at the door: a haunt is there to be found. */
  lure(): void;
  /** The handle turns and both locks go: hold it. */
  handle(): void;
  /** The power goes. */
  powerOut(): void;
  breakIn(): void;
  kettle(): void;
  done(): void;
}

/** The night between the first bolt and the break. */
export type WatchStep = 'haunt' | 'handle' | 'dark';
export const WATCH_STEPS: readonly WatchStep[] = ['haunt', 'handle', 'haunt', 'dark', 'haunt'];

export type WatchPhase = 'off' | 'teach' | 'fix' | 'lull' | 'lure' | 'find' | 'handle' | 'dark' | 'break' | 'relief' | 'kettle' | 'over';

export class NightWatch {
  phase: WatchPhase = 'off';
  /** Which of WATCH_STEPS is on (-1 the first bolt; past the last: the break). */
  step = -1;
  /** Seconds the watch has run. */
  time = 0;
  private t = 0;
  private laid = false;
  private lured = false;
  /** The next haunt of the plan. */
  private next = 0;
  private plan: readonly { id: string; zone: HauntZone }[] = [];

  constructor(readonly tune: WatchTuning, readonly locks: DoorLocks, private readonly host: WatchHost) {}

  start(plan: readonly { id: string; zone: HauntZone }[]): void {
    this.plan = plan;
    this.step = -1;
    this.time = this.next = 0;
    this.laid = false;
    this.go('teach');
  }

  stop(): void {
    this.go('off');
  }

  get running(): boolean {
    return this.phase !== 'off' && this.phase !== 'over';
  }

  private go(p: WatchPhase): void {
    this.phase = p;
    this.t = 0;
    this.lured = false;
  }

  private get current(): { id: string; zone: HauntZone } | null {
    return this.plan[this.next] ?? null;
  }

  private lay(): void {
    if (this.laid || !this.current) return;
    this.laid = true;
    this.host.lay(this.current.id);
  }

  private release(): void {
    if (this.laid && this.current) this.host.release(this.current.id);
    if (this.laid) this.next++;
    this.laid = false;
  }

  private nextStep(): void {
    this.release();
    this.step++;
    this.go('lull');
  }

  update(dt: number, v: WatchView): void {
    if (!this.running) return;
    const n = this.tune;
    this.time += dt;
    // left to itself the door ended by shutting and locking itself: the night has made its point
    if ((this.time > n.max || this.locks.selfShuts > 0) && !v.dark && this.phase !== 'relief' && this.phase !== 'kettle') {
      this.release();
      this.go('relief');
      return;
    }
    if (v.busy) return;
    this.t += dt;
    switch (this.phase) {
      case 'teach':
        if (this.t < n.teachAfter) return;
        this.host.undo('bolt');
        this.go('fix');
        return;
      case 'fix':
        if (this.locks.secure) this.nextStep();
        return;
      case 'lull': {
        if (this.t < Math.max(n.lullMin, n.lull - n.lullStep * Math.max(0, this.step))) return;
        const s = WATCH_STEPS[this.step];
        if (s === 'haunt') {
          if (!this.current) {
            this.nextStep();
            return;
          }
          this.lay();
          this.go(this.current.zone === 'door' ? 'lure' : 'find');
          return;
        }
        if (s === 'dark') {
          this.go('dark');
          this.host.powerOut();
          return;
        }
        // the handle and the break wait for her back: she hears it, and turns to it
        if (v.doorSeen && this.t < n.lull + n.stareMax) return;
        if (s === 'handle') {
          this.go('handle');
          this.host.handle();
        } else {
          this.go('break');
          this.host.breakIn();
        }
        return;
      }
      case 'lure':
      case 'find':
        if (v.haunt === 'waiting' && this.t < n.layMax) return;
        if (v.haunt === 'there') {
          if (this.phase === 'lure' && !this.lured && this.t >= n.lureAfter) {
            this.lured = true;
            this.host.lure();
          }
          if (this.t < n.findMax) return;
        }
        this.nextStep();
        return;
      case 'handle':
        if (this.locks.secure) this.nextStep();
        return;
      case 'dark':
        if (!v.dark) this.nextStep();
        return;
      case 'break':
        if (this.locks.secure) this.go('relief');
        return;
      case 'relief':
        if (this.t < n.reliefAfter || !this.locks.secure) return;
        this.host.kettle();
        this.go('kettle');
        return;
      case 'kettle':
        if (this.t < n.kettle) return;
        this.go('over');
        this.host.done();
        return;
    }
  }
}

/** Seconds between the shoves on the door while the handle turns. */
export const HOLD_SHOVE_EVERY = 1.35;

/**
 * The handle turning by itself: she holds the door shut (Interact held at it) for `need` s in all,
 * something shoving at it all the while (`shove`, harder as it goes on). Letting go costs nothing
 * but the time the door is left to itself (DoorLocks). At the end it stops, and the locks go home
 * by themselves (`done`).
 */
export class DoorHold {
  on = false;
  held = 0;
  private shoveT = 0;

  constructor(readonly need: number) {}

  start(): void {
    this.on = true;
    this.held = 0;
    this.shoveT = 0.35;
  }

  stop(): void {
    this.on = false;
  }

  /** 0..1 through it. */
  get k(): number {
    return Math.min(1, this.held / this.need);
  }

  update(dt: number, holding: boolean): 'shove' | 'done' | null {
    if (!this.on) return null;
    if (holding) this.held += dt;
    if (this.held >= this.need) {
      this.on = false;
      return 'done';
    }
    this.shoveT -= dt;
    if (this.shoveT > 0) return null;
    this.shoveT += HOLD_SHOVE_EVERY * (1 - 0.45 * this.k);
    return 'shove';
  }
}

/** An answer to her knocks: seconds from its start for each knock, and where it comes from. */
export interface KnockAnswer { times: number[]; inside: boolean }

/** Quiet after her last knock before the answer (s), and the pause before its extra one (x her slowest gap, at least 0.5 s). */
export const KNOCK_WAIT = 1.5;
/** Knocks of hers it copies at most: more than this and it stops playing along (it answers from inside). */
export const KNOCK_MAX = 7;

/**
 * She knocks; when she stops, something copies her rhythm and adds one. Every third time, or if
 * she hammers past KNOCK_MAX, the answer comes from inside the apartment.
 */
export class KnockEcho {
  private gaps: number[] = [];
  private since = -1;
  answers = 0;

  reset(): void {
    this.gaps = [];
    this.since = -1;
    this.answers = 0;
  }

  /** She has knocked and the answer is still to come. */
  get listening(): boolean {
    return this.since >= 0;
  }

  knock(): void {
    if (this.since >= 0) this.gaps.push(Math.min(KNOCK_WAIT, Math.max(0.12, this.since)));
    this.since = 0;
  }

  /** The answer, on the frame it is due (else null). */
  update(dt: number): KnockAnswer | null {
    if (this.since < 0) return null;
    this.since += dt;
    if (this.since < KNOCK_WAIT) return null;
    const inside = this.gaps.length + 1 > KNOCK_MAX || this.answers % 3 === 2;
    const times = [0];
    let at = 0;
    let slow = 0.5;
    for (let i = 0; i < this.gaps.length && i < KNOCK_MAX - 1; i++) {
      at += this.gaps[i];
      slow = Math.max(slow, this.gaps[i]);
      times.push(at);
    }
    times.push(at + slow * 1.5);
    this.gaps = [];
    this.since = -1;
    this.answers++;
    return { times, inside };
  }
}

/** Seconds an exposure dip takes (the power going for a beat): down, held dark, back. */
export const DIP_SECONDS = 0.42;

/**
 * The room's light through a dip, 1 lit .. 0 dark, `t` s in: a stutter, a held black in which
 * something may come or go, a stutter back. REDUCE FLASHING: one slow blink of the lights, as dark.
 */
export function powerDip(t: number, calm: boolean): number {
  if (t < 0) return 1;
  if (calm) {
    const u = t / (DIP_SECONDS * 3);
    if (u >= 1) return 1;
    const k = u < 0.4 ? u / 0.4 : u < 0.6 ? 1 : (1 - u) / 0.4;
    return 1 - k * k * (3 - 2 * k);
  }
  if (t < 0.05) return 0.25;
  if (t < 0.1) return 0.8;
  if (t < 0.3) return 0;
  if (t < 0.35) return 0.6;
  if (t < DIP_SECONDS) return 0.2;
  return 1;
}

/** `t` s into a dip, is it dark (what is there may change)? */
export function dipDark(t: number, calm: boolean): boolean {
  return calm ? t >= DIP_SECONDS * 3 * 0.45 && t < DIP_SECONDS * 3 * 0.6 : t >= 0.14 && t < 0.3;
}

/** Footprint places from `from` to `behind` m short of `to` (x, z pairs with a heading), alternating left and right of the line. */
export function printTrail(from: readonly [number, number], to: readonly [number, number], behind: number, stride: number, width: number, max: number): { x: number; z: number; yaw: number; left: boolean }[] {
  const dx = to[0] - from[0];
  const dz = to[1] - from[1];
  const d = Math.hypot(dx, dz);
  const out: { x: number; z: number; yaw: number; left: boolean }[] = [];
  const run = d - behind;
  if (run <= 0 || d < 1e-6) return out;
  const ux = dx / d;
  const uz = dz / d;
  const yaw = Math.atan2(ux, uz);
  const n = Math.min(max, Math.floor(run / stride) + 1);
  // counted back from her, so the last pair always stands `behind` her, side by side
  for (let i = 0; i < n; i++) {
    const along = run - (i === 0 ? 0 : (i - 1) * stride);
    if (along < 0) break;
    const left = i % 2 === 0;
    const s = left ? width / 2 : -width / 2;
    out.push({ x: from[0] + ux * along + uz * s, z: from[1] + uz * along - ux * s, yaw, left });
  }
  return out;
}
