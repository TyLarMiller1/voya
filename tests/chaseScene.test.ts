/**
 * 2.7 (The Chase): the ending's procedural foley (src/audio/chaseFoley.ts), the `grab` scare kind
 * (src/scares/kinds/grab.ts: the yank, the demo's fourth jump) and the scene's data.
 */
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { CHASE_FOLEY_LEVELS, HUM_LOOP_SEC, SOUL_LOOP_SEC, synthChase, type ChaseFoleyName } from '../src/audio/chaseFoley';
import { kLoudness } from '../src/audio/dsp';
import { ChasePath } from '../src/chase/chaseLogic';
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
    for (const [name, sec] of [['eaterHum', HUM_LOOP_SEC], ['soulStatic', SOUL_LOOP_SEC]] as const) {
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
