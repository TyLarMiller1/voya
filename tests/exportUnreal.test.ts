import { describe, expect, it } from 'vitest';
import { CAPSULE_HALF_HEIGHT_CM, CAPSULE_RADIUS_CM, convertAll, lookRotation, toCSV, toUEExtent, toUELocation, toUEYaw, vfovToHfov, convertPayload, type Vec3 } from '../tools/export-unreal/convert.mjs';
import dialogue from '../src/data/dialogue.json';
import subtitles from '../src/data/subtitles.json';
import objectives from '../src/data/objectives.json';
import scenes from '../src/data/scenes.json';
import cutscenes from '../src/data/cutscenes.json';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_TUNING } from '../src/player/PlayerController';

describe('export-unreal frame conversion (three.js Y-up m, -Z forward -> UE Z-up cm, X forward, left-handed)', () => {
  it('maps the axes: forward -> +X, right -> +Y, up -> +Z, metres -> cm', () => {
    expect(toUELocation([0, 0, -1])).toEqual({ X: 100, Y: 0, Z: 0 });
    expect(toUELocation([1, 0, 0])).toEqual({ X: 0, Y: 100, Z: 0 });
    expect(toUELocation([0, 1, 0])).toEqual({ X: 0, Y: 0, Z: 100 });
    expect(toUELocation([0.42, 1.36, -7.6])).toEqual({ X: 760, Y: 42, Z: 136 });
  });

  it('flips handedness (the axis map has determinant -1)', () => {
    const c = (v: Vec3) => { const u = toUELocation(v); return [u.X / 100, u.Y / 100, u.Z / 100]; };
    const [a, b, d] = [c([1, 0, 0]), c([0, 1, 0]), c([0, 0, 1])];
    const det = a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0]);
    expect(det).toBe(-1);
    // a right-handed cross product in three.js (x cross y = z) becomes the left-handed one in UE: X cross Y = Z still holds for the mapped forward/right/up
    const fwd = c([0, 0, -1]);
    const right = c([1, 0, 0]);
    const up = c([0, 1, 0]);
    expect([fwd, right, up]).toEqual([[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
  });

  it('converts yaw: three.js positive = left, UE positive = right', () => {
    expect(toUEYaw(0)).toBe(0);
    expect(toUEYaw(90)).toBe(-90); // looking down -X in three.js = Leah's left = UE -Y
    expect(toUEYaw(-90)).toBe(90);
    expect(toUEYaw(180)).toBe(180);
    expect(toUEYaw(-270)).toBe(-90);
    // the yaw agrees with the converted forward vector
    for (const yaw of [0, 30, 90, 135, -60]) {
      const r = (yaw * Math.PI) / 180;
      const f = toUELocation([-Math.sin(r), 0, -Math.cos(r)]);
      expect(toUEYaw(yaw)).toBeCloseTo((Math.atan2(f.Y, f.X) * 180) / Math.PI, 3);
    }
  });

  it('turns box sizes into UE half extents on the swapped axes', () => {
    expect(toUEExtent([2, 2.6, 0.6])).toEqual({ X: 30, Y: 100, Z: 130 });
  });

  it('gives camera rotators from pos/lookAt and horizontal fov from the 4:3 vertical fov', () => {
    expect(lookRotation([0, 1.6, 0], [0, 1.6, -5])).toEqual({ Pitch: 0, Yaw: 0, Roll: 0 });
    expect(lookRotation([0, 1.6, 0], [3, 1.6, 0]).Yaw).toBe(90);
    expect(lookRotation([0, 1.6, 0], [0, 2.6, -1]).Pitch).toBeCloseTo(45, 4);
    expect(vfovToHfov(46)).toBeCloseTo(59.0, 1);
    expect(vfovToHfov(90, 1)).toBeCloseTo(90, 6);
  });

  it('converts locations and yaws inside free-form payloads by key', () => {
    expect(convertPayload({ pos: [0, 0, -4.3], yaw: 0, note: 'x' })).toEqual({ Location: { X: 430, Y: 0, Z: 0 }, Yaw: 0, note: 'x' });
  });
});

describe('export-unreal tables from src/data', () => {
  const t = convertAll({ dialogue, subtitles, objectives, scenes, cutscenes });

  it('has one row per dialogue line, caption, objective, trigger and cutscene event, with unique row names', () => {
    const lineCount = Object.values(dialogue.sequences).reduce((n, s) => n + s.lines.length, 0);
    expect(t.DT_Dialogue.length).toBe(lineCount);
    expect(t.DT_Captions.length).toBe(Object.keys(subtitles.captions).length);
    expect(t.DT_Objectives.length).toBe(Object.keys(objectives.objectives).length);
    expect(t.DT_CutsceneEvents.length).toBe(Object.values(cutscenes.cutscenes).reduce((n, c) => n + c.events.length, 0));
    for (const rows of Object.values(t)) {
      const names = rows.map((r) => r.Name);
      expect(new Set(names).size).toBe(names.length);
    }
  });

  it('converts trigger boxes and camera keys into the UE frame', () => {
    const mouth = t.DT_Triggers.find((r) => r.Id === 'test_corridor_mouth')!;
    expect(mouth.Location).toEqual({ X: 435, Y: 0, Z: 130 });
    expect(mouth.BoxExtent).toEqual({ X: 30, Y: 100, Z: 130 });
    const cam = t.DT_CutsceneEvents.find((r) => r.Do === 'camera' && r.HasFrom)!;
    const from = (cutscenes.cutscenes.test_corridor.events.find((e) => e.do === 'camera' && 'from' in e) as unknown as { from: { pos: Vec3; lookAt: Vec3; fov: number } }).from;
    expect((cam.From as { Location: unknown }).Location).toEqual(toUELocation(from.pos));
    expect((cam.From as { FovH: number }).FovH).toBeCloseTo(vfovToHfov(from.fov), 4);
  });

  it('writes CSV with the row name first and structs in Unreal text format', () => {
    const csv = toCSV(t.DT_Triggers);
    const [head, first] = csv.split('\n');
    expect(head.startsWith('Name,')).toBe(true);
    expect(first).toMatch(/\(X=-?[\d.]+,Y=-?[\d.]+,Z=-?[\d.]+\)/);
  });

  it('the committed export is fresh: art/export/unreal/data matches convertAll() of src/data (run npm run export:unreal)', () => {
    const dir = join(__dirname, '..', 'art', 'export', 'unreal', 'data');
    const committed = readdirSync(dir).filter((f) => /^DT_.*\.json$/.test(f)).map((f) => f.replace(/\.json$/, '')).sort();
    expect(committed).toEqual(Object.keys(t).sort());
    for (const [name, rows] of Object.entries(t)) {
      const json = readFileSync(join(dir, `${name}.json`), 'utf8');
      expect(json, `${name}.json is stale: run npm run export:unreal`).toBe(JSON.stringify(rows, null, 2) + '\n');
      expect(readFileSync(join(dir, `${name}.csv`), 'utf8'), `${name}.csv is stale: run npm run export:unreal`).toBe(toCSV(rows));
    }
  });

  it("DT_Spawns: Location is Leah's feet; CapsuleLocation lifts it by her capsule's half height (a Character's actor location is the capsule centre)", () => {
    // the capsule is the demo player's: radius, eye height + the head above it
    expect(CAPSULE_RADIUS_CM).toBeCloseTo(DEFAULT_TUNING.radius * 100, 6);
    expect(CAPSULE_HALF_HEIGHT_CM).toBeCloseTo(((DEFAULT_TUNING.eyeStand + 0.15) * 100) / 2, 6);
    const sp = t.DT_Spawns.find((r) => r.Name === 'test_room__default')!;
    const feet = sp.Location as { X: number; Y: number; Z: number };
    expect(sp.CapsuleLocation).toEqual({ X: feet.X, Y: feet.Y, Z: feet.Z + CAPSULE_HALF_HEIGHT_CM });
    expect(sp.CapsuleHalfHeightCm).toBe(CAPSULE_HALF_HEIGHT_CM);
  });

  it('DT_DialogueSequences carries a phone call\'s ring (defaults filled in) and its onAnswer / onMissed / onEnd actions', () => {
    const call = t.DT_DialogueSequences.find((r) => r.Name === 'test_call')!;
    expect(call.PhoneRing).toBe(true);
    expect(call.RingPattern).toEqual([0.4, 0.2, 0.4, 2.0]);
    expect(call.MaxRings).toBe(5);
    expect(JSON.parse(call.OnEnd as string)).toEqual([{ do: 'objective', id: 'test_done' }]);
    expect(JSON.parse(call.OnAnswer as string)).toEqual([{ do: 'objective', id: 'test_listen' }]);
    const plain = t.DT_DialogueSequences.find((r) => !r.PhoneRing)!;
    expect(plain.OnEnd).toBe('');
    expect(plain.MaxRings).toBe(0);
  });
});
