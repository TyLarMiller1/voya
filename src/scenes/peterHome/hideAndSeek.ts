import * as THREE from 'three';
import type { GameContext } from '../../core/Game';
import type { Vec3Tuple } from '../../core/types';

/**
 * June's hide-and-seek (1.4, script.md: "Leah plays hide-and-seek with June"), and the tall-man
 * beat it carries. Game logic only: the scene (peterHome.ts) gives it June's marks and a few
 * actuators (HideAndSeekHost: move June, a giggle, the din, the star, June's screens) and calls
 * `update(dt)` every frame and `found()` when the star is picked.
 *
 * Blueprint spec (Unreal: a component on June's actor, state in the `1_4_game` flag):
 *  - States (flag `1_4_game`): 0 not started, 1 count, 2 seek, 3 count, 4 seek, 5 done. `start()`
 *    (both kids greeted) goes to 1 with a giggle and the game's one objective, "Play with June"
 *    (`1_4_play_june`, held through both rounds: the rounds' steps are carried by June herself,
 *    her giggles, patter and hissing screen, and the HUD hints, ui.json hints `june_count` with
 *    the first count, `june_count_again` as round 2 starts and `june_seek` with the first star;
 *    no objective churn).
 *  - Teaching hints come back when the player is stuck: in a count state, after
 *    `countHintAgain` s without counting (facing June, or anywhere but away from her), the
 *    round's count hint shows again (then after twice as long, three times, ...); seeking, after
 *    `seekHintAgain` s without getting warm, `june_seek` again. A hint shown again first clears
 *    its once-per-save flag (`hint_<id>`, Hud.hint). Unreal: the same timers on the component.
 *  - Counting (1, 3): the count runs only while Leah's back is to June's spot: her horizontal
 *    facing (the player's yaw, never the pitch: covering your eyes or looking at the floor is the
 *    natural way to count) points more than ~95 degrees away from it, within
 *    `countRange` m on the floor. While it runs Leah counts under her breath: a whisper on the
 *    voice bus, one soft burst per counted second (host `countVoice`, scene tuning
 *    `countVoice`), captioned "[Leah counts under her breath]" once a round. On its first frame June
 *    patters off: small steps across the boards to the hiding place (star_1 / star_2), a pause
 *    there, and back to her spot (round 1) or on to the window (round 2). Round 1: a stifled
 *    giggle from the hiding place `countGiggleAt` s in. When the count reaches `countSeconds1/2`
 *    the star is put on its spot and she giggles (the first time, the `june_seek` hint).
 *  - The tall man (round 2): once the patter has carried her to the window and the window is out
 *    of Leah's sight, June stands on the chair at the window (mark `june_window`) with her back
 *    to the room, waving a small wave at the glass (A_June_Wave). From `tallManAfter` s into the
 *    count (at the latest `tallManLatest` s, wherever she is, so she never pops into view) she
 *    says, quietly and to no one, "The tall man waves at me sometimes." (sequence
 *    `1_4_june_tall_man`); the din drops to `dinTallMan` under the line and to `dinHush` for
 *    `tallManHush` s after it, then comes back; the round's star waits for the hush to end.
 *    Nobody reacts.
 *  - The reveal: when Leah turns and June at the window comes into view, the view is drawn
 *    gently to her for `lookPullFor` s (an attention pull, `lookPullRate` 1/s of the error, never
 *    past the mouse: it only eases the yaw/pitch the player has, and stops if they look away)
 *    so the frame lands with June on the chair against the lit net and the empty glass above.
 *    Once Leah has watched her `juneSeenSeconds` s she stops, turns to the room and giggles;
 *    once Leah has looked away `juneUnseenSeconds` s she is back on her spot.
 *  - Seeking (2, 4): June's suit screens brighten and their hiss rises with Leah's nearness to
 *    the star (0 at `seekRadius` m, squared), captioned once. `found()`: three claps and a
 *    giggle, the screens back to rest, the next count or the end of the game (5: `host.done()`).
 *  - Round 2 is armed, never automatic: after `found()` nothing counts until "count again"
 *    (`june_count_again`) has shown, 1.6 s after the claps, and Leah has faced June since the
 *    star (or 1.5 s after the hint); only then does turning her back count, so the tall-man line
 *    always follows its instruction. Unreal: an `Armed` bool on the component.
 */

/** What the game needs from the scene. */
export interface HideAndSeekHost {
  /** False once the scene has exited (a continuation must then do nothing). */
  readonly alive: boolean;
  /** Is a point in front of Leah's eyes (view-cone dot over `dot`) within `range` m? (arrays: y 0.85) */
  inView(p: THREE.Vector3 | Vec3Tuple, dot: number, range: number): boolean;
  /** June onto a mark (her feet at its y), facing a point; back to her base take. */
  juneTo(at: Vec3Tuple, face: readonly [number, number]): void;
  /** June waving at the window glass (her wave take, her look on a point outside). */
  juneWave(): void;
  /** June turned to Leah (after she has been watched at the window): her base take, facing the eye. */
  juneTurnToLeah(): void;
  /** A giggle from June (at a point, or where she stands). */
  giggle(at?: Vec3Tuple): void;
  /** The din's target (1 normal, lower: the house hushed). */
  setDin(target: number): void;
  /** The star on a round's spot (0, 1), or hidden (-1). */
  showStar(round: number): void;
  /** June's screens and their hiss while Leah seeks: `k` 0 far .. 1 at the star; `dt` lets the screens slew (REDUCE FLASHING). */
  seekLevel(k: number, dt: number): void;
  /** June's screens back to their rest level, the hiss out. */
  seekRest(): void;
  /** Leah counting under her breath: 0 silent .. 1 a counted number (a soft whisper burst). */
  countVoice(level: number): void;
  /** The game is over (both stars found): the scene moves on to the table. */
  done(): void;
}

/** The design numbers (scenes.json 1_4 `tuning`, read once by the scene). */
export interface HideAndSeekTuning {
  countSeconds: readonly [number, number];
  countRange: number;
  countGiggleAt: number;
  tallManAfter: number;
  tallManLatest: number;
  tallManHush: number;
  dinTallMan: number;
  dinHush: number;
  juneSeenSeconds: number;
  juneUnseenSeconds: number;
  seekRadius: number;
  lookPullFor: number;
  lookPullRate: number;
  /** Seconds stuck in a count state (not counting) before the round's count hint shows again. */
  countHintAgain: number;
  /** Seconds seeking without getting warm before the seek hint shows again. */
  seekHintAgain: number;
}

/** The count's whisper: the share of each counted second Leah's voice is up (one number). */
const COUNT_WORD = 0.42;
/** Seeking: "warm" (the screens' nearness, 0..1) that resets the seek hint's clock. */
const SEEK_WARM = 0.3;
/** Round 2: seconds after the star is found (the claps and giggle) before "count again" shows. */
const ROUND2_HINT_IN = 1.6;
/** Round 2: seconds after "count again" shows before a count can start if Leah has not faced June since the star. */
const ROUND2_ARM_AFTER = 1.5;

/** June's patter: steps out to the hiding place, a pause there (s), steps on; their spacing (s). */
const PATTER = { steps: 9, half: 4, pause: 1.3, gap: 0.17, gapJitter: 0.05, first: 0.4 };

const _eye = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _p = new THREE.Vector3();

export class HideAndSeek {
  /** Seconds counted this round with Leah's back to June. */
  countT = 0;
  /** The tall-man beat: 0 June on her spot, 1 at the window waving, 2 seen (turned to the room). */
  juneAway = 0;
  tallSaid = false;
  private patterNext = 0;
  private patterLeft = 0;
  private hushUntil = -1;
  private juneSeenT = 0;
  private juneUnseenT = 0;
  private countGiggled = false;
  private screenCaptioned = false;
  /** Seconds left of the reveal's attention pull (0: none; -1: done this visit). */
  private pullLeft = 0;
  /** Seconds stuck in this state (count: not counting; seek: not warm), and how many times its hint came back. */
  private stuckT = 0;
  private hintAgain = 0;
  /** The count whisper's level last sent to the host (sent on change only); captioned this round. */
  private voice = 0;
  private countCaptioned = false;
  /**
   * Round 2's arming (the count must never start on its own: Leah has just picked star 1 up and
   * is usually facing away from June already). -1 armed (round 1, or round 2 once armed); else
   * seconds since the star was found. "Count again" shows at ROUND2_HINT_IN s; the count is armed
   * once the hint is up and Leah has faced June since the star, or ROUND2_ARM_AFTER s after the
   * hint whatever she faces. Nothing of round 2 (count, patter, tall man) runs before that.
   */
  armT = -1;
  private hintAt = -1;
  private facedJune = false;
  /** Scene time (s), kept by the scene. */
  t = 0;

  constructor(
    private readonly ctx: GameContext,
    private readonly host: HideAndSeekHost,
    private readonly tune: HideAndSeekTuning,
    /** June's spot on the rug, the window mark, the star spots (scenes.json 1_4 marks). */
    private readonly home: { pos: Vec3Tuple; face: readonly [number, number] },
    private readonly window: { pos: Vec3Tuple; face: readonly [number, number] },
    private readonly stars: readonly Vec3Tuple[],
  ) {}

  /** A fresh scene entry: June on her spot, nothing counted. */
  reset(): void {
    this.countT = 0;
    this.juneAway = 0;
    this.tallSaid = false;
    this.hushUntil = -1;
    this.juneSeenT = this.juneUnseenT = 0;
    this.patterLeft = 0;
    this.countGiggled = false;
    this.screenCaptioned = false;
    this.pullLeft = 0;
    this.stuckT = 0;
    this.hintAgain = 0;
    this.countCaptioned = false;
    this.voice = 0;
    this.armT = -1;
    this.hintAt = -1;
    this.facedJune = false;
    this.ctx.flags.set('1_4_june_away', false);
    this.host.juneTo(this.home.pos, this.home.face);
  }

  /** Both kids greeted: the first count, from nothing, a giggle off. */
  start(): void {
    this.ctx.flags.set('1_4_game', 1);
    this.ctx.objectives.set('1_4_play_june');
    this.ctx.hud.hint('june_count');
    this.countT = 0;
    this.countGiggled = false;
    this.stuckT = 0;
    this.hintAgain = 0;
    this.countCaptioned = false;
    this.host.giggle();
  }

  /** A teaching hint again: its once-per-save flag (Hud.hint's `hint_<id>`) cleared, then shown. */
  private rehint(id: string): void {
    this.ctx.flags.set(`hint_${id}`, false);
    this.ctx.hud.hint(id);
  }

  /**
   * The stuck clock: `stuck` this frame (not counting / not warm) adds dt, anything else resets
   * it; past `after` s (times one more than the hint has come back) with no other hint up and no
   * story line playing, the hint `id` shows again.
   */
  private stuck(dt: number, stuck: boolean, after: number, id: string): void {
    if (!stuck) {
      this.stuckT = 0;
      return;
    }
    this.stuckT += dt;
    if (this.stuckT >= after * (1 + this.hintAgain) && this.ctx.hud.hintShown === null && !this.ctx.dialogue.progressionPlaying) {
      this.stuckT = 0;
      this.hintAgain++;
      this.rehint(id);
    }
  }

  /** The count whisper's level, sent to the host on change only. */
  private setVoice(level: number): void {
    if (level === this.voice) return;
    this.voice = level;
    this.host.countVoice(level);
  }

  private get state(): number {
    return (this.ctx.flags.get('1_4_game') as number) ?? 0;
  }

  update(dt: number): void {
    const ctx = this.ctx;
    const cam = ctx.player.camera;
    cam.getWorldPosition(_eye);
    if (this.juneAway > 0 && ctx.state === 'playing') this.updateAway(dt);
    const g = this.state;
    if (g < 1 || g > 4) {
      this.setVoice(0);
      return;
    }
    if (g === 1 || g === 3) {
      if (ctx.state === 'playing') this.updateCount(dt, g);
      else this.setVoice(0);
      return;
    }
    this.setVoice(0);
    // seeking: June's screen (and its hiss) brighten the closer Leah is to the star
    const s = this.stars[g === 2 ? 0 : 1];
    const dx = s[0] - _eye.x;
    const dz = s[2] - _eye.z;
    const r = 1 - Math.sqrt(dx * dx + dz * dz) / this.tune.seekRadius;
    const k = r < 0 ? 0 : r > 1 ? 1 : r;
    this.host.seekLevel(k * k, dt);
    if (ctx.state === 'playing') this.stuck(dt, k < SEEK_WARM, this.tune.seekHintAgain, 'june_seek');
    if (!this.screenCaptioned && k > 0.3) {
      this.screenCaptioned = true;
      ctx.audio.caption('sfx.1_4.june_screen');
    }
  }

  private updateCount(dt: number, g: number): void {
    const ctx = this.ctx;
    const home = this.home.pos;
    const round = g === 1 ? 0 : 1;
    // her back to June's spot (the rug), wherever June has got to: on the floor plane only, by
    // the player's heading (yaw 0 looks down -Z), so looking down or up never stops the count
    const yaw = ctx.player.yaw;
    _fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    _p.set(home[0] - _eye.x, 0, home[2] - _eye.z);
    const d = _p.length();
    const away = _p.dot(_fwd) / (d || 1) < -0.1 && d < this.tune.countRange;
    if (this.armT >= 0 && !this.arm(dt, away)) {
      this.setVoice(0);
      return;
    }
    if (away) {
      if (this.countT === 0) {
        // she's off: small feet across the boards to the hiding place and back
        this.patterLeft = PATTER.steps;
        this.patterNext = this.t + PATTER.first;
      }
      if (!this.countCaptioned) {
        this.countCaptioned = true;
        ctx.audio.caption('sfx.1_4.count');
      }
      this.countT += dt;
    }
    // Leah counting under her breath: a soft whisper for each counted second, nothing while she faces June
    const need = this.tune.countSeconds[round];
    this.setVoice(away && this.countT < need && this.countT % 1 < COUNT_WORD ? 1 : 0);
    // stuck facing June (or anywhere but away from her) past countHintAgain s: the count hint again
    this.stuck(dt, !away, this.tune.countHintAgain, round === 0 ? 'june_count' : 'june_count_again');
    if (this.patterLeft > 0 && this.t >= this.patterNext) this.patter(round);
    // round 1: a stifled giggle from the hiding place while Leah counts
    if (round === 0 && !this.countGiggled && this.countT >= this.tune.countGiggleAt) {
      this.countGiggled = true;
      this.host.giggle(this.stars[0]);
    }
    // round 2: the patter has carried her to the window; out of Leah's sight she is there, waving
    if (round === 1 && this.juneAway === 0 && this.patterLeft === 0 && this.countT > 0 && !this.host.inView(this.window.pos, 0.55, 12)) {
      this.host.juneTo(this.window.pos, this.window.face);
      this.host.juneWave();
      this.juneAway = 1;
      this.juneSeenT = this.juneUnseenT = 0;
      this.pullLeft = 0;
      // her Talk prompt (on the rug) is down while she is away (scenes.json 1_4 1_4_june / _ack)
      ctx.flags.set('1_4_june_away', true);
    }
    // ...and, her back turned, June says it to no one; then the house goes quiet
    // (if Leah stands facing the window the whole count, June says it from where she is: she never pops in view)
    if (round === 1 && !this.tallSaid && this.countT > this.tune.tallManAfter && (this.juneAway === 1 || this.countT > this.tune.tallManLatest)) {
      this.tallSaid = true;
      this.host.setDin(this.tune.dinTallMan);
      // cut short (stopped by a cutscene or a QUIT) it ends the round all the same: never stranded
      void ctx.dialogue.play('1_4_june_tall_man').then(() => {
        if (!this.host.alive) return;
        this.hushUntil = this.t + this.tune.tallManHush;
        this.host.setDin(this.tune.dinHush);
      });
    }
    const lineDone = round === 0 || (this.tallSaid && this.hushUntil > 0 && this.t > this.hushUntil);
    if (this.countT >= need && lineDone) {
      if (this.hushUntil > 0) this.host.setDin(1);
      this.host.showStar(round);
      ctx.flags.set('1_4_game', g + 1);
      this.setVoice(0);
      this.stuckT = 0;
      this.hintAgain = 0;
      ctx.hud.hint('june_seek');
      this.host.giggle();
    }
  }

  /**
   * Round 2 before its count may start: "count again" a beat after the claps, then armed once Leah
   * has faced June (and turns her back again) or ROUND2_ARM_AFTER s after the hint. True once armed.
   */
  private arm(dt: number, away: boolean): boolean {
    this.armT += dt;
    if (!away) this.facedJune = true;
    if (this.hintAt < 0) {
      if (this.armT < ROUND2_HINT_IN) return false;
      this.rehint('june_count_again');
      this.hintAt = this.armT;
      this.stuckT = 0;
      return false;
    }
    if (this.facedJune || this.armT - this.hintAt >= ROUND2_ARM_AFTER) {
      this.armT = -1;
      this.stuckT = 0;
      return true;
    }
    return false;
  }

  /** One of June's steps, out to the hiding place, then back to her spot (round 1) or on to the window (round 2). */
  private patter(round: number): void {
    const home = this.home.pos;
    const spot = this.stars[round];
    const out = this.patterLeft > PATTER.half;
    const from = out ? home : spot;
    const to = out ? spot : round === 1 ? this.window.pos : home;
    const k = out ? (PATTER.steps - this.patterLeft) / PATTER.half : 1 - (this.patterLeft - 1) / PATTER.half;
    _p.set(from[0] + (to[0] - from[0]) * k, 0.05, from[2] + (to[2] - from[2]) * k);
    this.ctx.audio.play('sfx.1_4.patter', { volume: 0.5, position: _p, refDistance: 1.2, rate: 1.1 + Math.random() * 0.25, noCaption: this.patterLeft !== PATTER.steps });
    this.patterLeft--;
    this.patterNext = this.t + (this.patterLeft === PATTER.half ? PATTER.pause : PATTER.gap + Math.random() * PATTER.gapJitter);
  }

  /**
   * After the tall-man line: June waves at the window until Leah has watched her for
   * `juneSeenSeconds`, then stops, turns to the room and giggles (a game, nothing more);
   * once Leah has looked away a moment she is back on her spot on the rug.
   */
  private updateAway(dt: number): void {
    const w = this.window.pos;
    // June's chest on the chair (her mark's y is the seat)
    _p.set(w[0], w[1] + 0.85, w[2]);
    if (this.juneAway === 1) {
      const seen = this.host.inView(_p, 0.9, 7);
      // the reveal: once she is in the cone, the view is drawn to her for a moment
      if (this.pullLeft === 0 && this.host.inView(_p, 0.7, 7)) this.pullLeft = this.tune.lookPullFor;
      if (this.pullLeft > 0) this.pull(dt);
      this.juneSeenT = seen ? this.juneSeenT + dt : 0;
      if (this.juneSeenT >= this.tune.juneSeenSeconds) {
        this.juneAway = 2;
        this.juneUnseenT = 0;
        this.pullLeft = -1;
        this.host.juneTurnToLeah();
        this.host.giggle();
      }
    } else {
      this.juneUnseenT = this.host.inView(_p, 0.6, 12) ? 0 : this.juneUnseenT + dt;
      if (this.juneUnseenT > this.tune.juneUnseenSeconds) {
        this.juneAway = 0;
        this.ctx.flags.set('1_4_june_away', false);
        this.host.juneTo(this.home.pos, this.home.face);
      }
    }
  }

  /**
   * The reveal's attention pull: ease the player's yaw and pitch toward a frame with June's
   * head a little under the centre and the glass above her (lookPullRate of the error per
   * second). It only nudges what the player already has and ends after lookPullFor s, or at
   * once if she is out of the cone (the player looked away).
   */
  private pull(dt: number): void {
    const player = this.ctx.player;
    if (this.ctx.activeCamera !== player.camera || !this.host.inView(_p, 0.6, 9)) {
      this.pullLeft = -1;
      return;
    }
    this.pullLeft -= dt;
    if (this.pullLeft <= 0) this.pullLeft = -1;
    const w = this.window.pos;
    // aim: June's shoulders on the chair, so her head sits in the lit net and the glass fills the top
    const ax = w[0] - _eye.x;
    const ay = w[1] + 0.95 - _eye.y;
    const az = w[2] - _eye.z;
    // the player's yaw: 0 looks down -Z, positive turns left (PlayerController)
    const yaw = Math.atan2(-ax, -az);
    const pitch = Math.atan2(ay, Math.sqrt(ax * ax + az * az));
    let dy = yaw - player.yaw;
    dy -= Math.PI * 2 * Math.round(dy / (Math.PI * 2));
    const r = this.tune.lookPullRate * dt;
    const k = r < 1 ? r : 1;
    player.yaw += dy * k;
    player.pitch += (pitch - player.pitch) * k;
  }

  /** The star picked up: claps, a giggle, the screens back to rest; the next count, or the game is over. */
  found(): void {
    const ctx = this.ctx;
    const g = this.state;
    this.host.showStar(-1);
    ctx.flags.set('1_4_game', g + 1);
    this.countT = 0;
    this.countGiggled = false;
    this.countCaptioned = false;
    this.hintAgain = 0;
    this.host.seekRest();
    if (g + 1 >= 5) {
      this.host.done();
      return;
    }
    // round 2: armed only after "count again" has shown (a beat after June's claps and giggle)
    // and Leah has faced June or a beat has passed (arm()): the count never runs on its own
    this.stuckT = 0;
    this.armT = 0;
    this.hintAt = -1;
    this.facedJune = false;
  }
}
