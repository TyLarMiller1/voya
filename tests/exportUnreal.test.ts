import { describe, expect, it } from 'vitest';
import { CAPSULE_HALF_HEIGHT_CM, CAPSULE_RADIUS_CM, CUTSCENE_EVENT_COLUMNS, FADE_SCENE_DEFAULT, FOV_KEEP, convertAll, cutsceneTables, lookRotation, toCSV, toUEExtent, toUELocation, toUEYaw, vfovToHfov, convertPayload, type Vec3 } from '../tools/export-unreal/convert.mjs';
import dialogue from '../src/data/dialogue.json';
import subtitles from '../src/data/subtitles.json';
import objectives from '../src/data/objectives.json';
import scenes from '../src/data/scenes.json';
import cutscenes from '../src/data/cutscenes.json';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_TUNING } from '../src/player/PlayerController';
import { KNOWN_KEYS } from '../src/data/validate';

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

describe('export-unreal cutscene events (ENG r3 #2, #4, #5, #8)', () => {
  const one = (events: unknown[]) => cutsceneTables({ cutscenes: { cs: { duration: 10, lockInput: false, skippable: false, events } } }).DT_CutsceneEvents;

  it('a fade without "to" fades to black (Value 1); with "to" it keeps it', () => {
    const rows = one([
      { t: 0, do: 'fade', color: '#000000', duration: 1 },
      { t: 1, do: 'fade', color: '#000000', duration: 1, to: 0 },
    ]);
    expect(rows.map((r) => r.Value)).toEqual([1, 0]);
  });

  it('a "scene" event exports its fadeOut / fadeIn (-1 = the scene default)', () => {
    const rows = one([
      { t: 0, do: 'scene', id: 'p2', spawn: 'door', fadeOut: 0, fadeIn: 2.5 },
      { t: 1, do: 'scene', id: 'p2' },
    ]);
    expect(rows[0]).toMatchObject({ Spawn: 'door', FadeOut: 0, FadeIn: 2.5 });
    expect(rows[1]).toMatchObject({ FadeOut: FADE_SCENE_DEFAULT, FadeIn: FADE_SCENE_DEFAULT });
  });

  it('a camera key with no fov anywhere keeps the current FOV (-1), never 0', () => {
    const [r] = one([{ t: 0, do: 'camera', mode: 'third', to: { pos: [0, 1, 0] }, duration: 1 }]);
    expect((r.To as { FovV: number }).FovV).toBe(FOV_KEEP);
    expect((r.To as { FovH: number }).FovH).toBe(FOV_KEEP);
  });

  it('every key the schema allows on a cutscene event reaches a DT_CutsceneEvents column', () => {
    const columns = new Set(Object.keys(one([{ t: 0, do: 'flag', key: 'k', value: true }])[0]));
    const keys = new Set(['t', 'do', 'name', ...Object.values(KNOWN_KEYS.cutsceneEvent).flat()]);
    for (const k of keys) {
      expect(CUTSCENE_EVENT_COLUMNS[k], `cutscene event key "${k}" has no export column`).toBeDefined();
      for (const col of CUTSCENE_EVENT_COLUMNS[k].split(' / ')) expect(columns.has(col), `column ${col} for "${k}"`).toBe(true);
    }
    // and the values arrive: one event of every type, every key set, read back from its column
    const ev = (o: Record<string, unknown>) => one([o])[0];
    expect(ev({ t: 0, do: 'scene', id: 's', spawn: 'x', fadeOut: 0.2, fadeIn: 0.3 })).toMatchObject({ Id: 's', Spawn: 'x', FadeOut: 0.2, FadeIn: 0.3 });
    expect(ev({ t: 0, do: 'actor', id: 'leah', action: 'move', pos: [0, 0, -1], pose: 'p' })).toMatchObject({ Id: 'leah', Action: 'move', Location: { X: 100, Y: 0, Z: 0 }, Pose: 'p' });
    expect(ev({ t: 0, do: 'post', param: 'vignette', to: 1.3, duration: 2 })).toMatchObject({ Param: 'vignette', Value: 1.3, Duration: 2 });
    expect(ev({ t: 0, do: 'music', action: 'play', asset: 'm', duration: 1 })).toMatchObject({ Action: 'play', Asset: 'm', Duration: 1 });
    expect(ev({ t: 0, do: 'card', text: 'T', duration: 2 })).toMatchObject({ Text: 'T', Duration: 2 });
    expect(ev({ t: 0, do: 'flag', key: 'k', value: 3 })).toMatchObject({ Key: 'k', Value: 3 });
    expect(ev({ t: 0, do: 'emit', event: 'e', payload: { a: 1 } })).toMatchObject({ Event: 'e', Payload: '{"a":1}' });
    expect(ev({ t: 0, do: 'fade', color: '#102030', duration: 1, to: 0.5 })).toMatchObject({ Color: '#102030', Value: 0.5, Duration: 1 });
    expect(ev({ t: 0, do: 'camera', mode: 'third', from: { pos: [0, 1, 0], lookAt: [0, 1, -1], fov: 40 }, to: { fov: 30 }, duration: 1, ease: 'in' })).toMatchObject({ Mode: 'third', HasFrom: true, HasTo: true, Ease: 'in' });
    expect(ev({ t: 0, do: 'line', id: 'l' })).toMatchObject({ Id: 'l' });
    expect(ev({ t: 0, do: 'sound', asset: 's' })).toMatchObject({ Asset: 's' });
    expect(ev({ t: 0.5, do: 'objective', id: 'o', name: 'goal' })).toMatchObject({ Name: 'cs_goal', Id: 'o', Time: 0.5 });
  });

  it('row names are stable under insertion: an authored name, else <cutscene>_<centiseconds>_<do>[_n]', () => {
    const base = [
      { t: 0, do: 'sound', asset: 'a' },
      { t: 0, do: 'sound', asset: 'b' },
      { t: 4.5, do: 'camera', mode: 'first' },
      { t: 6, do: 'objective', id: 'o', name: 'goal' },
    ];
    const before = one(base).map((r) => r.Name);
    expect(before).toEqual(['cs_0000_sound', 'cs_0000_sound_2', 'cs_0450_camera', 'cs_goal']);
    const after = one([{ t: 2, do: 'line', id: 'x' }, ...base]).map((r) => r.Name);
    expect(after.filter((n) => n !== 'cs_0200_line')).toEqual(before);
  });

  it('an emit payload converts `offset` like `pos` (UE axes, cm) and passes other metres through', () => {
    expect(convertPayload({ offset: [0.3, 2.35, 0.5], reach: 1.7, follow: 0 })).toEqual({ Offset: { X: -50, Y: 30, Z: 235 }, reach: 1.7, follow: 0 });
  });
});
