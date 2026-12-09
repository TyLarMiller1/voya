/**
 * 2.6 Depot Nine: its sounds (src/audio/depotFoley.ts), its pure rules (src/scenes/depot/depotLogic.ts),
 * the unfold scare (src/scares/kinds/unfold.ts, scareLogic unfoldTurn / unfoldPlace) and its data
 * (scenes.json 2_6 against sets.json depot_nine, scares.json, dialogue.json texts).
 */
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { DEPOT_LEVELS, DEPOT_RING_SEC, DEPOT_RING_TUNE, synthDepot, type DepotName } from '../src/audio/depotFoley';
import { kLoudness } from '../src/audio/dsp';
import { inSight, quadUVs, ringOn, swingTurn, syncPulse } from '../src/scenes/depot/depotLogic';
import { SCARE_DEFAULTS, unfoldHeading, unfoldPlace, unfoldTurn } from '../src/scares/scareLogic';
import { CollisionWorld } from '../src/core/Collision';
import { ScareSystem } from '../src/scares/ScareSystem';
import { EventBus } from '../src/core/EventBus';
import type { GameEvents } from '../src/core/events';
import { Flags } from '../src/core/Flags';
import type { GameContext } from '../src/core/Game';
import type { GameScene } from '../src/core/BaseScene';
import type { ScaresData } from '../src/data/schema';
import { MAX_JUMP_SCARES } from '../src/data/validate';
import { readGameData } from '../vite.config';

const data = readGameData();
const scene = data.scenes.scenes['2_6'];
const set = data.sets!.sets.depot_nine;
const row = (name: string) => set.placements.find((p) => p.name === name)!;

describe('2.6 sounds', () => {
  it('every depot synth renders finite, at its level and under its ceiling', () => {
    const sr = 16000;
    for (const name of Object.keys(DEPOT_LEVELS) as DepotName[]) {
      const x = synthDepot(name, sr)!;
      expect(x, name).not.toBeNull();
      let pk = 0;
      let bad = 0;
      for (let i = 0; i < x.length; i++) {
        if (!Number.isFinite(x[i])) bad++;
        else if (Math.abs(x[i]) > pk) pk = Math.abs(x[i]);
      }
      expect(bad, name).toBe(0);
      const [lufs, by, ceil] = DEPOT_LEVELS[name];
      expect(20 * Math.log10(pk), name).toBeLessThanOrEqual(ceil + 0.6);
      expect(Math.abs(kLoudness(x, sr, (by as string) === 'S' ? 3 : 0.4).M - lufs), name).toBeLessThan(1);
    }
  }, 60000);

  it("Peter's ringtone is a loop of DEPOT_RING_SEC: the tune, then a silent rest (the loop point in the rest)", () => {
    const sr = 16000;
    const x = synthDepot('peterRing', sr)!;
    expect(x.length).toBe(Math.round(DEPOT_RING_SEC * sr));
    let rest = 0;
    for (let i = Math.ceil((DEPOT_RING_TUNE + 0.02) * sr); i < x.length; i++) rest = Math.max(rest, Math.abs(x[i]));
    expect(rest).toBe(0);
    let tune = 0;
    for (let i = 0; i < DEPOT_RING_TUNE * sr; i++) tune = Math.max(tune, Math.abs(x[i]));
    expect(tune).toBeGreaterThan(0.1);
    expect(synthDepot('nothing', sr)).toBeNull();
  });

  it('the scene plays them: assets are synths of the depot kit, the ring loops, the pickup silence is a caption only', () => {
    const a = data.assets.assets as Record<string, { placeholder?: { kind: string; synth?: string }; loop?: boolean }>;
    expect(a['sfx.2_6.ring'].placeholder).toEqual({ kind: 'synth', synth: 'peterRing' });
    expect(a['sfx.2_6.ring'].loop).toBe(true);
    expect(a['sfx.2_6.shutter'].placeholder?.synth).toBe('phoneShutter');
    expect(a['sfx.2_6.badge'].placeholder?.synth).toBe('badgeBeep');
    expect(a['sfx.2_6.unfold'].placeholder?.synth).toBe('eaterUnfold');
    expect(a['sfx.2_6.silence'].placeholder?.kind).toBe('silence');
    for (const id of ['sfx.2_6.ring', 'sfx.2_6.silence', 'sfx.2_6.shutter', 'sfx.2_6.unfold', 'amb.2_6.hiss.rows']) expect(data.subtitles.captions[id], id).toBeTruthy();
  });
});

describe('2.6 rules (depotLogic)', () => {
  it('quadUVs gives every glass the whole texture, in vertex order', () => {
    expect(Array.from(quadUVs(8))).toEqual([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1]);
  });

  it('syncPulse swells between 1 - depth and 1 over its period, a third as deep when calm', () => {
    expect(syncPulse(0, 3, 0.3, false)).toBeCloseTo(1);
    expect(syncPulse(1.5, 3, 0.3, false)).toBeCloseTo(0.7);
    expect(syncPulse(1.5, 3, 0.3, true)).toBeCloseTo(0.9);
    expect(syncPulse(3, 3, 0.3, false)).toBeCloseTo(1);
  });

  it('inSight: within range and cone only', () => {
    // eye at the origin looking -Z
    expect(inSight(0, 0, 0, 0, 0, -1, 0, 0, -10, 15, 20)).toBe(true);
    expect(inSight(0, 0, 0, 0, 0, -1, 0, 0, -16, 15, 20)).toBe(false);
    expect(inSight(0, 0, 0, 0, 0, -1, 5, 0, -5, 15, 20)).toBe(false);
    expect(inSight(0, 0, 0, 0, 0, -1, 3, 0, -10, 15, 20)).toBe(true);
  });

  it('ringOn follows the tune and the rest; swingTurn eases out to its angle, signed', () => {
    expect(ringOn(0.5, DEPOT_RING_TUNE, DEPOT_RING_SEC)).toBe(true);
    expect(ringOn(2.8, DEPOT_RING_TUNE, DEPOT_RING_SEC)).toBe(false);
    expect(ringOn(DEPOT_RING_SEC + 0.5, DEPOT_RING_TUNE, DEPOT_RING_SEC)).toBe(true);
    expect(swingTurn(0, 90)).toBe(0);
    expect(swingTurn(1, 90)).toBeCloseTo(Math.PI / 2);
    expect(swingTurn(1, -78)).toBeCloseTo((-78 * Math.PI) / 180);
    expect(swingTurn(0.5, 90)).toBeGreaterThan(Math.PI / 4);
  });
});

function rig(scares: ScaresData, sceneId: string) {
  const events = new EventBus<GameEvents>();
  const flags = new Flags(events);
  const locks: string[] = [];
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 1.6, 0);
  const player = { yaw: 0.4, pitch: -0.2, position: new THREE.Vector3(0, 0, 0), camera };
  const ctx = {
    events,
    flags,
    player,
    data: { scares, scenes: { scenes: { [sceneId]: {} } } },
    scenes: { current: { id: sceneId, scene: new THREE.Scene() } },
    suit: { setCut: vi.fn(), flicker: vi.fn(), setThreat: vi.fn() },
    input: { lock: (o: string) => locks.push(`+${o}`), unlock: (o: string) => locks.push(`-${o}`) },
    audio: { setStaticCut: vi.fn(), setBedCut: vi.fn(), caption: vi.fn(() => null), play: vi.fn(() => null) },
    renderer: { setStaticCut: vi.fn(), setStatic: vi.fn() },
    settings: { get: () => false },
    hud: { setCaptionLow: vi.fn() },
  } as unknown as GameContext;
  const sys = new ScareSystem();
  sys.init(ctx);
  sys.prepareScene({ id: sceneId } as GameScene);
  return { sys, ctx, player, locks, events };
}

describe('unfold (2.6: something unfolds right behind her)', () => {
  it('unfoldPlace puts it `behind` m behind her heading, facing her; unfoldTurn is a lagged ease to 1', () => {
    const out = [0, 0, 0];
    // yaw 0 looks -Z: behind is +Z, the figure turned PI (facing -Z, at her)
    unfoldPlace(2, 3, 0, 0.85, out);
    expect(out[0]).toBeCloseTo(2);
    expect(out[1]).toBeCloseTo(3.85);
    expect(out[2]).toBeCloseTo(Math.PI);
    expect(unfoldTurn(0, 0.6)).toBe(0);
    expect(unfoldTurn(0.03, 0.6)).toBe(0);
    expect(unfoldTurn(0.4, 0.6)).toBeGreaterThan(0.5);
    expect(unfoldTurn(0.7, 0.6)).toBe(1);
    expect(SCARE_DEFAULTS.unfold.behind).toBeGreaterThan(0.4);
  });

  it('unfoldHeading: straight behind when open; the nearest clear heading round from it when blocked', () => {
    const DEG = Math.PI / 180;
    // open: straight behind, the test asked once
    const asked: number[] = [];
    expect(unfoldHeading(0.4, (h) => (asked.push(h), true))).toBe(0.4);
    expect(asked).toEqual([0.4]);
    // a wall behind (headings within 50 deg of straight behind are blocked): +60 or -60, +60 first
    const wall = (h: number) => Math.abs(Math.atan2(Math.sin(h - 1), Math.cos(h - 1))) > 50 * DEG;
    expect(unfoldHeading(1, wall, 30)).toBeCloseTo(1 + 60 * DEG);
    // only the -30 side clear: it takes that
    expect(unfoldHeading(0, (h) => Math.abs(h + 30 * DEG) < 1e-6, 30)).toBeCloseTo(-30 * DEG);
    // every heading blocked but straight ahead of her (behind + 180)
    expect(unfoldHeading(0, (h) => Math.abs(Math.abs(h) - Math.PI) < 1e-6, 30)).toBeCloseTo(Math.PI);
    // nothing clear: straight behind all the same
    expect(unfoldHeading(0.2, () => false)).toBe(0.2);
  });

  it('places the figure clear of a wall at her back and turns her to it (the 2.6 bay east wall)', () => {
    const scares: ScaresData = { version: 1, scares: { u: { kind: 'unfold', scene: 'test_room', jump: true, target: 'eater', behind: 0.85, turn: 0.6, cone: 28, hold: 0.2 } } };
    const { sys, ctx, player } = rig(scares, 'test_room');
    const world = new CollisionWorld();
    // a floor, and a wall face at x 1 (she stands at x 0.3 facing west: her back to it)
    world.addBox({ min: new THREE.Vector3(-10, -0.2, -10), max: new THREE.Vector3(10, 0, 10) });
    world.addBox({ min: new THREE.Vector3(1, 0, -10), max: new THREE.Vector3(1.4, 4, 10) });
    (ctx.scenes.current as unknown as { collision: CollisionWorld }).collision = world;
    player.position.set(0.3, 0, 0);
    // yaw PI / 2 faces -X (west): behind is +X, into the wall
    player.yaw = Math.PI / 2;
    const figure = new THREE.Object3D();
    sys.target('eater', { figure, face: 2 });
    void sys.play('u');
    expect(figure.position.x).toBeLessThan(1 - 0.3);
    // in clear room: nothing within 0.6 m past it on the line from her
    const dx = figure.position.x - 0.3;
    const dz = figure.position.z;
    const h = Math.atan2(dx, dz);
    expect(Math.hypot(dx, dz)).toBeCloseTo(0.85);
    for (let i = 0; i < 90; i++) sys.update(1 / 60);
    // her look ends facing it (yaw looks along (-sin, -cos))
    const lx = -Math.sin(player.yaw);
    const lz = -Math.cos(player.yaw);
    expect(lx * Math.sin(h) + lz * Math.cos(h)).toBeGreaterThan(0.99);
  });

  it('shows the figure behind her, turns her look round to it, stings once as it centres, holds, then lets her go', async () => {
    const scares: ScaresData = { version: 1, scares: { u: { kind: 'unfold', scene: 'test_room', jump: true, target: 'eater', behind: 0.85, turn: 0.6, cone: 28, hold: 0.5, sound: 'sfx.x', volume: 0.6 } } };
    const { sys, ctx, player, locks } = rig(scares, 'test_room');
    const figure = new THREE.Object3D();
    figure.visible = false;
    const onShow = vi.fn();
    sys.target('eater', { figure, face: 2, onShow });
    const yaw0 = player.yaw;
    const p = sys.play('u');
    expect(figure.visible).toBe(true);
    expect(onShow).toHaveBeenCalledTimes(1);
    expect(figure.position.x).toBeCloseTo(Math.sin(yaw0) * 0.85);
    expect(figure.position.z).toBeCloseTo(Math.cos(yaw0) * 0.85);
    expect(locks).toContain('+scare:u');
    for (let i = 0; i < 90; i++) sys.update(1 / 60);
    expect(await p).toBe(true);
    expect(player.yaw).toBeCloseTo(yaw0 - Math.PI);
    // looking up at its face
    expect(player.pitch).toBeGreaterThan(0);
    const plays = (ctx.audio.play as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0]);
    expect(plays.filter((id) => id === 'sfx.scare.sting')).toHaveLength(1);
    expect(plays).toContain('sfx.x');
    expect(locks[locks.length - 1]).toBe('-scare:u');
    // the figure stays: the scene cuts to black over it
    expect(figure.visible).toBe(true);
  });
});

describe('2.6 data', () => {
  it('is built: its module, the dampener flag, her suit off (the dampener owns Q), at most four real lights', () => {
    expect(scene.module).toBe('depotNine');
    expect(scene.stealth?.dampener?.flag).toBe('2_5_has_dampener');
    expect(scene.suit?.on).toBe(false);
    expect(scene.suit?.toggle).toBeFalsy();
    expect((scene.lights ?? []).length).toBeLessThanOrEqual(4);
    expect(scene.objective).toBe('2_6_office');
    for (const id of ['2_6_office', '2_6_manifests', '2_6_ring', '2_6_phone']) expect(data.objectives.objectives[id], id).toBeTruthy();
  });

  it("the scanner watchers stand on the set's scanner gates, facing into their aisles", () => {
    for (const [mark, gate] of [['scan_a', 'scanner_a'], ['scan_b', 'scanner_b'], ['scan_c', 'scanner_c'], ['scan_d', 'scanner_d']]) {
      const m = scene.marks![mark];
      const r = row(gate);
      expect(m.pos, mark).toEqual(r.pos);
      expect(((m.yaw ?? 0) - (r.rotY ?? 0)) % 360, mark).toBe(0);
      expect(scene.stealth!.watchers[mark]?.kind).toBe('scanner');
    }
  });

  it('every guard beat stays in the hall, clear of the charging rails (their 5 m by 0.5 m footprints)', () => {
    const rails = set.placements.filter((p) => p.tag === 'rows');
    for (const [id, w] of Object.entries(scene.stealth!.watchers)) {
      if (w.kind !== 'guard') continue;
      const pts = scene.paths![w.path!].points;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        for (let k = 0; k <= 20; k++) {
          const x = a[0] + ((b[0] - a[0]) * k) / 20;
          const z = a[2] + ((b[2] - a[2]) * k) / 20;
          expect(x > -2 && x < 38 && z < 0 && z > -26, `${id} ${x},${z}`).toBe(true);
          for (const r of rails) {
            const inX = Math.abs(x - r.pos[0]) < 0.24 + 0.3;
            const inZ = Math.abs(z - r.pos[2]) < 2.57 + 0.3;
            expect(inX && inZ, `${id} through ${r.name} at ${x.toFixed(2)},${z.toFixed(2)}`).toBe(false);
          }
        }
      }
    }
  });

  it("the manifests and Peter's note are the script's words, on the message plate", () => {
    const texts = data.dialogue.texts!;
    expect(texts['2_6_manifest_adult'].text).toBe('Recovered units, adult.');
    expect(texts['2_6_manifest_dest'].text).toMatch(/BRIGHTWATER FACILITY/);
    expect(texts['2_6_note_peter'].text).toBe('Pick up stickers for June');
    expect(data.dialogue.sequences['2_6_sync'].lines[0].text).toBe("They're all in sync.");
  });

  it("2.6's eater is a jump; the demo's jumps are exactly the four (1.3, 1.7, 2.6, and 2.7's yank) under MAX_JUMP_SCARES", () => {
    expect(MAX_JUMP_SCARES).toBe(4);
    const s = data.scares!.scares['2_6_eater_unfold'];
    expect(s.kind).toBe('unfold');
    expect(s.jump).toBe(true);
    expect(s.scene).toBe('2_6');
    const jumps = Object.entries(data.scares!.scares).filter(([, v]) => v.jump && data.scenes.order.includes(v.scene)).map(([k]) => k).sort();
    expect(jumps).toEqual(['1_3_door_reflection', '1_7_window_slam', '2_6_eater_unfold', '2_7_yank']);
  });
});
