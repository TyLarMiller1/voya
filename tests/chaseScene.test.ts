/**
 * 2.7 (The Chase): the ending's procedural foley (src/audio/chaseFoley.ts), the `grab` scare kind
 * (src/scares/kinds/grab.ts: the yank, the demo's fourth jump) and the scene's data.
 */
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { CHASE_FOLEY_LEVELS, HUM_LOOP_SEC, METAL_LOOP_SEC, SOUL_LOOP_SEC, synthChase, type ChaseFoleyName } from '../src/audio/chaseFoley';
import { kLoudness } from '../src/audio/dsp';
import { ChaseMind, ChasePath, chaseTuning, type ChaseRules } from '../src/chase/chaseLogic';
import { BODY_RADIUS, LUNGE_STRIKE, lungeBlocks, type LungeWorld } from '../src/chase/lungeLogic';
import { DEFAULT_TUNING, staminaRegen } from '../src/player/PlayerController';
import { EventBus } from '../src/core/EventBus';
import type { GameEvents } from '../src/core/events';
import { Flags } from '../src/core/Flags';
import type { GameContext } from '../src/core/Game';
import type { GameScene } from '../src/core/BaseScene';
import type { ScaresData } from '../src/data/schema';
import { ScareSystem } from '../src/scares/ScareSystem';
import { SCARE_DEFAULTS } from '../src/scares/scareLogic';
import { readGameData } from '../vite.config';

const data = readGameData();
const scene = data.scenes.scenes['2_7'];
const smoothstep = (a: number, b: number, x: number) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

describe('2.7 sounds', () => {
  it('every chase synth renders finite, at its level and under its ceiling', () => {
    const sr = 16000;
    for (const name of Object.keys(CHASE_FOLEY_LEVELS) as ChaseFoleyName[]) {
      const x = synthChase(name, sr)!;
      expect(x, name).not.toBeNull();
      let pk = 0;
      let bad = 0;
      for (let i = 0; i < x.length; i++) {
        if (!Number.isFinite(x[i])) bad++;
        else if (Math.abs(x[i]) > pk) pk = Math.abs(x[i]);
      }
      expect(bad, name).toBe(0);
      const [lufs, by, ceil] = CHASE_FOLEY_LEVELS[name];
      expect(20 * Math.log10(pk), name).toBeLessThanOrEqual(ceil + 0.6);
      expect(Math.abs(kLoudness(x, sr, by === 'S' ? 3 : 0.4).M - lufs), name).toBeLessThan(1);
    }
    expect(synthChase('nothing', sr)).toBeNull();
  }, 60000);

  it('the loops are their own lengths and meet without a click', () => {
    const sr = 16000;
    for (const [name, sec] of [['eaterHum', HUM_LOOP_SEC], ['soulStatic', SOUL_LOOP_SEC], ['metalDrop', METAL_LOOP_SEC]] as const) {
      const x = synthChase(name, sr)!;
      expect(x.length, name).toBe(Math.round(sec * sr));
      // the wrap step is no bigger than the signal's usual sample-to-sample step
      let mean = 0;
      for (let i = 1; i < x.length; i++) mean += Math.abs(x[i] - x[i - 1]);
      mean /= x.length - 1;
      expect(Math.abs(x[0] - x[x.length - 1]), name).toBeLessThan(mean * 6 + 1e-4);
    }
  });

  it('the scene plays them: synth assets, captioned, the hum and drain loop', () => {
    const a = data.assets.assets as unknown as Record<string, { loop?: boolean; placeholder?: { kind?: string } }>;
    const ids = ['sfx.2_7.yank', 'sfx.2_7.tear', 'sfx.2_7.whine', 'sfx.2_7.heart', 'sfx.2_7.hum', 'sfx.2_7.drain'];
    for (const id of ids) {
      expect(a[id]?.placeholder?.kind, id).toBe('synth');
      expect(data.subtitles.captions[id], id).toBeTruthy();
    }
    expect(a['sfx.2_7.hum'].loop).toBe(true);
    expect(a['sfx.2_7.drain'].loop).toBe(true);
  });
});

function rig(scares: ScaresData, sceneId: string, reduceFlashing = false) {
  const events = new EventBus<GameEvents>();
  const flags = new Flags(events);
  const statics: number[] = [];
  const ctx = {
    events,
    flags,
    player: { yaw: 0, pitch: 0, position: new THREE.Vector3(), camera: new THREE.PerspectiveCamera() },
    data: { scares, scenes: { scenes: { [sceneId]: {} } } },
    scenes: { current: { id: sceneId, scene: new THREE.Scene() } },
    suit: { setCut: vi.fn(), flicker: vi.fn(), setThreat: vi.fn() },
    input: { lock: vi.fn(), unlock: vi.fn() },
    audio: { setStaticCut: vi.fn(), setBedCut: vi.fn(), caption: vi.fn(() => null), play: vi.fn(() => null) },
    renderer: { setStaticCut: vi.fn(), setStatic: vi.fn((o: string, x: number) => o === 'scare:grab' && statics.push(x)) },
    settings: { get: (k: string) => (k === 'reduceFlashing' ? reduceFlashing : false) },
    hud: { setCaptionLow: vi.fn() },
  } as unknown as GameContext;
  const sys = new ScareSystem();
  sys.init(ctx);
  sys.prepareScene({ id: sceneId } as GameScene);
  return { sys, ctx, statics };
}

describe('grab (2.7: the yank)', () => {
  const scares: ScaresData = { version: 1, scares: { g: { kind: 'grab', scene: 'test_room', jump: true, target: 'her', hold: 0.5, jolt: 0.6, sound: 'sfx.y', volume: 0.5 } } };

  it('stings, plays its sound and calls onHit on the frame it starts; the jolt falls to zero over hold', async () => {
    const { sys, ctx, statics } = rig(scares, 'test_room');
    const onHit = vi.fn();
    sys.target('her', { onHit });
    const p = sys.play('g');
    expect(onHit).toHaveBeenCalledTimes(1);
    const plays = (ctx.audio.play as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0]);
    expect(plays).toContain('sfx.scare.sting');
    expect(plays).toContain('sfx.y');
    expect(statics[0]).toBeCloseTo(0.6);
    for (let i = 0; i < 40; i++) sys.update(1 / 60);
    expect(await p).toBe(true);
    for (let i = 1; i < statics.length; i++) expect(statics[i]).toBeLessThanOrEqual(statics[i - 1] + 1e-9);
    expect(statics[statics.length - 1]).toBe(0);
    expect(sys.played('g')).toBe(true);
  });

  it('REDUCE FLASHING: a third of the jolt', () => {
    const { sys, statics } = rig(scares, 'test_room', true);
    sys.target('her', { onHit: () => {} });
    void sys.play('g');
    expect(statics[0]).toBeCloseTo(0.6 * 0.33);
  });

  it('refuses a target without onHit', async () => {
    const { sys } = rig(scares, 'test_room');
    sys.target('her', { lights: [] });
    expect(await sys.play('g')).toBe(false);
    expect(SCARE_DEFAULTS.grab.hold).toBeGreaterThan(0);
  });
});

describe('2.7 data', () => {
  it('is built: its module, the dampener flag, at most four real lights, its checkpoints', () => {
    expect(scene.module).toBe('theChase');
    expect(scene.lights!.length).toBeLessThanOrEqual(4);
    expect(scene.stealth?.dampener?.flag).toBe('2_5_has_dampener');
    const checkpoints = Object.values(scene.triggers ?? {}).flatMap((t) => (t.actions ?? []).filter((a) => a.do === 'checkpoint'));
    expect(checkpoints.length).toBeGreaterThanOrEqual(2);
    for (const c of checkpoints) expect(scene.spawns![(c as { spawn: string }).spawn], (c as { id: string }).id).toBeTruthy();
  });

  it("the scripted catch is near the end of the eater's path, by the catch mark", () => {
    const path = new ChasePath(scene.paths!.chase.points);
    const s = scene.chase!.scriptedAt!;
    expect(s).toBeLessThan(path.length);
    expect(s).toBeGreaterThan(path.length - 12);
    const out = { x: 0, y: 0, z: 0 };
    path.pointAt(s, out);
    const m = scene.marks!.chase_catch.pos;
    expect(Math.hypot(out.x - m[0], out.z - m[2])).toBeLessThan(8);
  });

  it('"Go, go, go…" and "Leah! Run!" are 2.7\'s lines; the yank is a jump grab of 2.7', () => {
    const seq = data.dialogue.sequences;
    expect(seq['2_7_go'].lines[0]).toMatchObject({ id: '2_7_010_leah', text: 'Go, go, go…' });
    expect(seq['2_7_run'].lines[0]).toMatchObject({ id: '2_7_020_okoye', text: 'Leah! Run!' });
    const y = data.scares!.scares['2_7_yank'];
    expect(y).toMatchObject({ kind: 'grab', scene: '2_7', jump: true });
  });

  it('the ending cutscene ends on a hard cut into the end scene', () => {
    const c = data.cutscenes.cutscenes['2_7_ending'];
    const last = c.events[c.events.length - 1] as { do: string; id?: string; fadeOut?: number };
    expect(last.do).toBe('scene');
    expect(last.id).toBe('end');
    expect(last.fadeOut).toBe(0);
  });
});

/**
 * The race on the route, on the chase's own rules (ChaseMind, chaseSpeed, the scene's `chase` row
 * and tuning) and her real body (PlayerController's DEFAULT_TUNING speeds, ramps and stamina with
 * the chase's chaseStamina / chaseRegen, staminaRegen): a one-dimensional run along the `chase`
 * path (her progress), the fence's squeeze at `squeezeSpeed`, the lot wall's hop (`vaultTime`,
 * `vaultWindedTime` winded) and the scaffold crawled at her crouch (her steps under it projected
 * onto its arc). The sight line is taken as always clear (no `losBuy` help): harder than the game.
 */
describe('2.7 the race (her real speeds against the rubber band)', () => {
  const chase = scene.chase!;
  const T = chaseTuning(scene.tuning as Record<string, number | { value: number }>);
  const path = new ChasePath(scene.paths![chase.path].points);
  const R: ChaseRules = {
    base: chase.speed.base, min: chase.speed.min, max: chase.speed.max, catchDistance: chase.catchDistance, startGap: chase.startGap,
    losBuy: chase.losBuy, scriptedAt: chase.scriptedAt ?? -1, length: path.length, T,
    lungeBlocks: lungeBlocks(scene.paths![chase.path].points.map((q) => q[1]), scene.paths![chase.path].points.map((q) => path.project(q[0], q[2]))),
  };
  const proj = (p: readonly number[]) => path.project(p[0], p[2]);
  /**
   * The set on the line, for a lunge's body: the solids it cannot slide through (the lot wall and
   * the scaffold's heap, where the path leaves the road), each a face across the path (the game's
   * collision world does this with the real colliders).
   */
  const walls = scene.paths![chase.path].points.filter((q) => q[1] > 0.5).map((q) => proj(q) - 0.6);
  const world1D: LungeWorld = {
    sweep(s0, _w0, s1) {
      for (const W of walls) if (s0 <= W - BODY_RADIUS && s1 > W - BODY_RADIUS) return (W - BODY_RADIUS - s0) / (s1 - s0);
      return -1;
    },
  };
  const mk = (n: string) => scene.marks![n].pos;
  const fence = scene.traversal!.fence_torn;
  const sq = { a: proj(fence.pos) - fence.depth / 2, b: proj(fence.pos) + fence.depth / 2 };
  const vault = { a: proj(mk('chase_vault_in')), b: proj(mk('chase_vault_out')) };
  const crawlIn = mk('chase_crawl_in');
  const crawlOut = mk('chase_crawl_out');
  const crawl = { a: proj(crawlIn), b: proj(crawlOut), k: (proj(crawlOut) - proj(crawlIn)) / Math.hypot(crawlOut[0] - crawlIn[0], crawlOut[2] - crawlIn[2]) };
  const start = proj(scene.spawns!.default.pos);

  interface Bot {
    /** Seconds she stands at each obstacle before taking it. */
    hesitate?: number;
    /** From this progress on she stops for good. */
    stopAt?: number;
    /** At this progress she runs `[1]` s off the line (a wrong turn and back): no progress, the run's cost. */
    wrong?: [number, number];
    /** Never runs. */
    walkOnly?: boolean;
  }

  function race(bot: Bot, maxT = 240) {
    const t = { ...DEFAULT_TUNING };
    t.staminaDrain *= T.chaseStamina;
    t.regenWalk *= T.chaseRegen;
    t.regenIdle *= T.chaseRegen;
    t.regenCrouch *= T.chaseRegen;
    const dt = 1 / 60;
    const mind = new ChaseMind();
    let s = start;
    mind.start(s, chase.startGap);
    let v = 0;
    let st = 1;
    let winded = false;
    let emptied = false;
    let regenT = 0;
    let runB = 0;
    let windB = 0;
    let hes = 0;
    let wrongLeft = bot.wrong ? -2 : 0;
    // the hop: -1 not yet, >= 0 in the air, -2 over
    let vaultT = -1;
    let vaultDur = 0;
    let minDist = Infinity;
    let passBy = Infinity;
    let windedLoss = 0;
    /** Her distance from it at each miss (m). */
    const strikes: number[] = [];
    const done = [false, false, false];
    const at = [sq.a - 0.6, vault.a - 0.6, crawl.a - 0.6];
    const fa = { x: 0, y: 0, z: 0 };
    const fb = { x: 0, y: 0, z: 0 };
    for (let time = 0; time < maxT; time += dt) {
      for (let i = 0; i < 3; i++) {
        if (!done[i] && s >= at[i]) {
          done[i] = true;
          hes = bot.hesitate ?? 0;
        }
      }
      let stopped = false;
      if (hes > 0) {
        hes -= dt;
        stopped = true;
      }
      if (bot.stopAt !== undefined && s >= bot.stopAt) stopped = true;
      let off = false;
      if (bot.wrong && s >= bot.wrong[0] && wrongLeft !== 0) {
        if (wrongLeft === -2) wrongLeft = bot.wrong[1];
        wrongLeft -= dt;
        off = true;
        if (wrongLeft <= 0) wrongLeft = 0;
      }
      const inCrawl = s >= crawl.a && s < crawl.b;
      const inSq = s >= sq.a && s < sq.b;
      if (vaultT === -1 && !stopped && s >= vault.a) {
        vaultT = 0;
        vaultDur = T.vaultTime * (winded ? T.vaultWindedTime : 1);
      }
      const wantsRun = !stopped && !winded && !inCrawl && !bot.walkOnly;
      runB += ((wantsRun ? 1 : 0) - runB) * (1 - Math.exp(-(wantsRun ? 5 : 3) * dt));
      windB += ((winded ? 1 : 0) - windB) * (1 - Math.exp(-(winded ? 3 : 0.8) * dt));
      const runSpeed = t.walk * 1.25 + (t.run - t.walk * 1.25) * smoothstep(0, t.runFadeBelow, st);
      const walkSpeed = t.walk * (1 + (t.windedWalk - 1) * windB);
      let spd = walkSpeed + (runSpeed - walkSpeed) * runB;
      if (inCrawl) spd = t.crouch;
      if (inSq) spd *= T.squeezeSpeed;
      const tgt = stopped ? 0 : spd;
      const rate = tgt > v + 0.01 ? (v > walkSpeed * 1.02 ? t.runAccel : t.accel) : t.decel;
      v = Math.abs(tgt - v) <= rate * dt ? tgt : v + Math.sign(tgt - v) * rate * dt;
      if (vaultT >= 0) {
        // carried over (Traversal: no stamina spent, her speed going in kept on the far side, winded her walk)
        vaultT += dt;
        s = vault.a + (vault.b - vault.a) * Math.min(1, vaultT / vaultDur);
        if (vaultT >= vaultDur) {
          vaultT = -2;
          v = winded ? t.walk * t.windedWalk : Math.min(t.run, Math.max(t.walk, v));
        }
      } else if (!off) s += v * dt * (inCrawl ? crawl.k : 1);
      const running = runB > 0.5 && v > walkSpeed * 1.1 && !inCrawl && vaultT < 0;
      if (running) {
        st -= t.staminaDrain * Math.min(1.2, v / t.run) * dt;
        regenT = Math.max(regenT, t.staminaDelay);
        if (st <= 0) {
          st = 0;
          if (!winded) {
            winded = true;
            regenT = t.staminaEmptyDelay;
            emptied = true;
          }
        }
      } else {
        regenT -= dt;
        if (regenT <= 0) {
          const base = inCrawl ? t.regenCrouch : v < 0.1 ? t.regenIdle : t.regenWalk;
          st = Math.min(1, st + staminaRegen(base, st, emptied, t) * dt);
          if (st >= 1) emptied = false;
        }
      }
      if (winded && st >= t.recoverAt) winded = false;
      const before = mind.gap;
      const change = mind.step(dt, s, true, R, 0, world1D);
      // a miss: the shot of adrenaline (ChaseSystem)
      if (mind.lungeEvents & LUNGE_STRIKE) {
        path.pointAt(mind.s, fa);
        path.pointAt(s, fb);
        strikes.push(Math.hypot(fa.x - fb.x, fa.z - fb.z, mind.w));
        st = Math.min(1, st + T.chaseAdrenaline);
        if (winded && st >= t.recoverAt) winded = false;
      }
      if (winded && !off && !stopped) windedLoss += Math.max(0, before - mind.gap);
      if (change === 'scripted') return { result: 'through' as const, s, time, minDist, passBy, windedLoss, lunges: mind.lunges, strikes };
      path.pointAt(mind.s, fa);
      path.pointAt(s, fb);
      // her feet: on the ground under the heap (the path arcs over it), else on the line
      if (inCrawl) fb.y = crawlIn[1];
      const d = Math.hypot(fa.x - fb.x, fa.y - fb.y, fa.z - fb.z, mind.w);
      // the closest it gets when it could take her (its body down or flying past her is never a catch)
      if (!mind.body.active) minDist = Math.min(minDist, d);
      else passBy = Math.min(passBy, d);
      if (mind.catchTest(d, R)) return { result: 'caught' as const, s, time, minDist, passBy, windedLoss, lunges: mind.lunges, strikes };
    }
    return { result: 'timeout' as const, s, time: maxT, minDist, passBy, windedLoss, lunges: mind.lunges, strikes };
  }

  it('the obstacles are on the line, in order', () => {
    expect(start).toBeLessThan(sq.a);
    expect(sq.b).toBeLessThan(vault.a);
    expect(vault.b).toBeLessThan(crawl.a);
    expect(crawl.b).toBeLessThan(R.scriptedAt);
    expect(crawl.k).toBeGreaterThan(1);
  });

  it('a run on the line with 1.5 s hesitations at the fence, the wall and the scaffold gets through, lunged at, never caught', () => {
    const r = race({ hesitate: 1.5 });
    expect(r.result, JSON.stringify(r)).toBe('through');
    // it leaps for her and comes up short (a wall, the wet road, her coat): never a catch
    expect(r.minDist).toBeGreaterThan(R.catchDistance);
    // it flies past her, close: never through her (its body's half-width and hers apart)
    expect(r.passBy).toBeGreaterThan(0.6);
    expect(r.passBy).toBeLessThan(2.5);
    // and it is tense: her winded spells lose her ground, and it lunges at her more than once
    expect(r.windedLoss).toBeGreaterThan(1);
    expect(r.lunges).toBeGreaterThanOrEqual(2);
    // a clean run on the line lunges too (it is never comfortable), and longer hesitations (2 s) get through
    const clean = race({});
    expect(clean.result).toBe('through');
    expect(clean.lunges).toBeGreaterThanOrEqual(2);
    // and every miss is close: her back within ~3 m of its feet as the claws come down
    for (const d of [...clean.strikes, ...r.strikes]) expect(d).toBeLessThan(3.3);
    expect(race({ hesitate: 2 }).result).toBe('through');
    // three long hesitations (3 s) are caught: the near misses are a warning, not a free pass
    expect(race({ hesitate: 3 }).result).toBe('caught');
  });

  it('standing still is caught, at the start or anywhere on the way', () => {
    for (const at of [start, 60, 100, crawl.b + 1]) {
      const r = race({ stopAt: at });
      expect(r.result, `stop at ${at}`).toBe('caught');
      expect(r.s).toBeLessThan(at + 1.5);
    }
  });

  it('a wrong turn (6 s off the line and back) is caught; a walk all the way is caught', () => {
    expect(race({ hesitate: 1.5, wrong: [65, 6] }).result).toBe('caught');
    expect(race({ walkOnly: true }).result).toBe('caught');
  });

  it('her walk and her winded walk are slower than its slowest: the gap always shrinks then', () => {
    expect(R.min).toBeGreaterThan(DEFAULT_TUNING.walk);
    expect(R.min).toBeGreaterThan(DEFAULT_TUNING.walk * DEFAULT_TUNING.windedWalk);
    expect(T.vaultWindedTime).toBeGreaterThanOrEqual(1);
  });
});
