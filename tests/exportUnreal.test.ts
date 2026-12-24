import { describe, expect, it } from 'vitest';
import { LIGHT_REF_DISTANCE_M, UE_EXPOSURE_EV100, lightIntensityUE, ACTION_COLUMNS, CONDITION_COLUMNS, ACTION_FADE_DEFAULT, actionTables, CAPSULE_HALF_HEIGHT_CM, CAPSULE_RADIUS_CM, CUTSCENE_EVENT_COLUMNS, SCENE_COLUMNS, TITLE_VIEW_DEFAULT_FOV, FADE_SCENE_DEFAULT, FOV_KEEP, convertAll, cutsceneTables, lookRotation, toCSV, toUEExtent, toUELocation, toUEYaw, toUEMeshYaw, toUEFacingYaw, MESH_REST_YAW, toUEModelLocal, toUEDirection, vfovToHfov, convertPayload, setTables, SET_COLUMNS, type Vec3 } from '../tools/export-unreal/convert.mjs';
import dialogue from '../src/data/dialogue.json';
import subtitles from '../src/data/subtitles.json';
import objectives from '../src/data/objectives.json';
import scenes from '../src/data/scenes.json';
import cutscenes from '../src/data/cutscenes.json';
import tuning from '../src/data/tuning.json';
import sets from '../src/data/sets.json';
import assets from '../src/data/assets.json';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_TUNING } from '../src/player/PlayerController';
import { KNOWN_KEYS, SCENE_TUNING_UNITS as VALIDATE_TUNING_UNITS } from '../src/data/validate';
import { SCENE_TUNING_UNITS } from '../tools/export-unreal/convert.mjs';
import audioLevels from '../art/audio/placeholders/list.json';
import { SOUND_COLUMNS, soundTables } from '../tools/export-unreal/convert.mjs';
import { SCARE_COLUMNS, SCARE_DEFAULTS as EXPORT_SCARE_DEFAULTS, scareTables } from '../tools/export-unreal/convert.mjs';
import scares from '../src/data/scares.json';
import haunts from '../src/data/haunts.json';
import { SCARE_DEFAULTS } from '../src/scares/scareLogic';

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

  it('gives camera rotators from pos/lookAt and horizontal fov at 16:9 from the vertical fov', () => {
    expect(lookRotation([0, 1.6, 0], [0, 1.6, -5])).toEqual({ Pitch: 0, Yaw: 0, Roll: 0 });
    expect(lookRotation([0, 1.6, 0], [3, 1.6, 0]).Yaw).toBe(90);
    expect(lookRotation([0, 1.6, 0], [0, 2.6, -1]).Pitch).toBeCloseTo(45, 4);
    expect(vfovToHfov(46)).toBeCloseTo(74.08, 1);
    expect(vfovToHfov(90, 1)).toBeCloseTo(90, 6);
  });

  it('converts locations and yaws inside free-form payloads by key', () => {
    expect(convertPayload({ pos: [0, 0, -4.3], yaw: 0, note: 'x' })).toEqual({ Location: { X: 430, Y: 0, Z: 0 }, Yaw: 0, note: 'x' });
  });
});

describe('export-unreal tables from src/data', () => {
  const t = convertAll({ dialogue, subtitles, objectives, scenes, cutscenes, tuning, sets, assets, audioLevels, scares, haunts });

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

describe('export-unreal scenes (ENG r4 #1): every scene key reaches a column', () => {
  // one scene with every key the schema allows set
  const full = {
    startScene: 's',
    titleBackdrop: 's',
    order: ['s'],
    scenes: {
      s: {
        title: 'S',
        module: 'sMod',
        objective: 'o',
        fadeIn: 1.2,
        fadeOut: 0.4,
        environment: { background: '#010203', fog: { color: '#0a0b0c', near: 2, far: 16 }, ambient: { color: '#182a38', intensity: 0.2 } },
        suit: { on: true, strength: 0.5 },
        spawns: { default: { pos: [0, 0, 3], yaw: 90 } },
        titleView: { pos: [0, 1.6, 0], look: [0, 1.6, -5], fov: 54 } as { pos: number[]; look: number[]; fov?: number },
        lightZones: [{ pos: [0.3, 0, -0.9], radius: 2.6 }],
        tvBattery: { walkSeconds: 20, runFactor: 2, start: 1, low: 0.25, holdAt: [0.1, -0.2, -0.4], holdTilt: -0.5 },
        triggers: [
          { id: 'b', shape: 'box', pos: [0, 1, -2], size: [2, 2, 1], once: true, if: { flag: 'x' }, actions: [{ do: 'flag', key: 'x', value: true }], onExit: [{ do: 'flag', key: 'y', value: true }] },
          { id: 't', shape: 'timer', after: 3, actions: [] },
        ],
        interactables: [
          { id: 'i', pos: [1, 1, 1], radius: 0.4, prompt: 'Look', examine: 'seq', if: { flag: 'x' }, actions: [] },
          { id: 'j', at: 'm', offset: [0, 1.2, 0.1], radius: 0.1, prompt: 'Use', actions: [] } as unknown as { id: string; pos: number[]; radius: number; prompt: string; actions: [] },
        ],
        marks: { m: { pos: [1, 0, -2], yaw: 90, face: [1, -5], model: 'model.figure', gaze: [0, 1, -3] } },
        paths: { w: { model: 'model.citizen.a', points: [[0, 0.15, 0], [0, 0.15, -10]], speed: 1.2, start: 3 } },
        beats: { tl: [{ t: 0.5, id: 'a', duration: 2, note: 'n' }, { t: 3, id: 'b' }] },
        dust: { beam: { centre: [1, 1.2, -2], half: [0.5, 0.6, 0.25], share: 1, note: 'n' } },
        acting: { lines: { l1: { dad: 'shout' } }, cues: { bang: { dad: 'terror' } }, note: 'n' },
        stealth: {
          flag: 'armed',
          restart: 'default',
          note: 'n',
          watchers: {
            g: { kind: 'guard', path: 'w', height: 1.6, cone: 70, range: 9, sweep: { deg: 40, period: 5 }, torch: { cone: 30, range: 7 }, pause: 2, looks: [{ point: 1, yaw: 90, seconds: 3 }], model: 'model.citizen.a', note: 'n' },
            sc: { kind: 'scanner', at: 'm', cone: 50, range: 4 },
          },
          hides: { gap: { at: 'm', half: [0.5, 0.4], note: 'n' } },
          dampener: { flag: 'has', charge: 40, recharge: 0.2, low: 0.25, minOn: 0.15, start: 0.8, note: 'n' },
        },
        chase: { path: 'w', speed: { base: 2.4, max: 4, min: 0.8 }, catchDistance: 1.1, startGap: 8, losBuy: 2.5, burst: { seconds: 3, cost: 0.4 }, scriptedAt: 9, restart: 'default', model: 'model.soul_eater', note: 'n' },
        traversal: { hop: { kind: 'vault', pos: [1, 0, -2], yaw: 90, width: 2, depth: 0.4, height: 0.8, interact: 'i', note: 'n' } },
        scareTargets: { glassy: { at: 'm', offset: [0, 1.2, 0], pane: 'emit_glass', figure: 'm', glass: { at: 'm', normal: [-1, 0, 0], width: 0.64, height: 0.7, inset: 0.01 }, note: 'n' } },
        characterLights: { kid: { fill: [0.38, 0.27, 0.16], dir: [0.55, 0.6, 1], wrap: 0.3, body: 0.3, faceFrom: 0.72, faceFull: 0.82, screen: { at: [0, 0.74, 0.12], color: [0.05, 0.065, 0.075], reach: 0.45 }, note: 'n' } },
        cast: { june: { model: 'model.june', mark: 'm', light: 'kid', takes: { base: 'A_June_Idle', talk2: '' }, flag: '1_4_june_hi', body: [0.17, 1.08], headHeight: 0.92, turn: 0.5, seed: 1.7, traits: ['gaze'], screen: { gain: 0.12, tint: '#7c8284' }, note: 'n' } },
        roomTone: 0.4,
        reverb: 'small',
        lights: [{ id: 'lamp', type: 'spot', color: '#ffb36a', intensity: 3, pos: [0, 2, 0], range: 2.6, decay: 1.6, target: [0, 0, -1], angle: 40, penumbra: 0.5, ground: '#000000', socket: 'desk:Light', offset: [0, -0.1, 0], flicker: 'candle', variant: 'night', note: 'n' }],
        bake: [{ id: 'pool', pos: [1, 1, -2], radius: 2, color: [1.2, 0.5, 0.1], wrap: 0.3, dir: [1, 0, 0], pow: 1.5, note: 'n' }],
        sounds: { rain: { sound: 'amb.rain', pos: [0, 2, -3], volume: 0.3, refDistance: 2, loop: true, note: 'n' } },
        glows: [{ id: 'pool', color: '#c8d0d4', opacity: 0.1, falloff: 'flat', variant: 'dawn', quads: [{ size: [1, 0.9], pos: [-0.05, 0.004, -2.25], rx: -90, ry: 0, c: 0.8 }], note: 'n' }],
        tuning: { countSeconds: { value: 10, unit: 's', note: 'n' }, engageRadius: { value: 2.2, unit: 'm' }, patience: 3 },
      },
    },
  };
  const empty = { dialogue: { speakers: {}, sequences: {} }, subtitles: { captions: {} }, objectives: { objectives: {}, displaySeconds: 4 }, cutscenes: { cutscenes: {} } };
  const tables = convertAll({ ...empty, scenes: full });

  /** Every dotted path the schema allows (validate.ts KNOWN_KEYS), list items under the list's key. */
  function schemaPaths(): string[] {
    const k = KNOWN_KEYS;
    const nested: Record<string, string[]> = {
      environment: k.environment,
      'environment.fog': k.fog,
      'environment.ambient': k.ambient,
      suit: k.suit,
      titleView: k.titleView,
      tvBattery: k.tvBattery,
      spawns: k.spawn,
      lightZones: k.lightZone,
      triggers: [...new Set(Object.values(k.trigger).flat())],
      interactables: k.interactable,
      marks: k.mark,
      paths: k.path,
      beats: k.beat,
      dust: k.dustVolume,
      acting: k.acting,
      scareTargets: k.scareTarget,
      'scareTargets.glass': k.scareGlass,
      stealth: k.stealth,
      'stealth.watchers': k.watcher,
      'stealth.watchers.sweep': k.watcherSweep,
      'stealth.watchers.torch': k.watcherTorch,
      'stealth.watchers.looks': k.watcherLook,
      'stealth.hides': k.hide,
      'stealth.dampener': k.dampener,
      chase: k.chase,
      'chase.speed': k.chaseSpeed,
      'chase.burst': k.chaseBurst,
      traversal: k.traversal,
      characterLights: k.characterLight,
      cast: k.castMember,
      lights: k.light,
      bake: k.bakeEmitter,
      sounds: k.sound,
      glows: k.glow,
      tuning: k.sceneTuning,
      'glows.quads': k.glowQuad,
    };
    const out: string[] = [...k.scene];
    for (const [parent, keys] of Object.entries(nested)) for (const c of keys) out.push(`${parent}.${c}`);
    return out;
  }

  it('SCENE_COLUMNS covers every scene key in KNOWN_KEYS, and every column it names exists', () => {
    for (const path of schemaPaths()) {
      const spec = SCENE_COLUMNS[path];
      expect(spec, `scene key "${path}" has no export column (add it to SCENE_COLUMNS and the table)`).toBeDefined();
      for (const tc of spec.split(' / ')) {
        const [table, col] = tc.split('.');
        expect(tables[table], `table ${table} for "${path}"`).toBeDefined();
        expect(tables[table][0], `table ${table} for "${path}" has a row`).toBeDefined();
        expect(Object.keys(tables[table][0]), `column ${tc} for "${path}"`).toContain(col);
      }
    }
  });

  it('an interactable on a mark (`at`) exports the mark and Location = mark + offset', () => {
    expect(tables.DT_Interactables[0]).toMatchObject({ Id: 'i', Mark: '', Location: { X: -100, Y: 100, Z: 100 } });
    // mark m at [1, 0, -2] + offset [0, 1.2, 0.1] = [1, 1.2, -1.9] -> UE (X = -z, Y = x, Z = y) cm
    expect(tables.DT_Interactables[1]).toMatchObject({ Id: 'j', Mark: 'm', Location: { X: 190, Y: 100, Z: 120 } });
  });

  it('stealth arrives as DT_StealthWatchers and DT_Dampener rows: patrols and marks in UE cm, the scene flag on DT_Scenes', () => {
    const [g, sc] = tables.DT_StealthWatchers;
    // path w: [0, 0.15, 0] -> [0, 0.15, -10]: starts at its first point, facing -Z (three) = UE +X (facing yaw 0)
    expect(g).toMatchObject({ Name: 's__g', Kind: 'guard', Path: 'w', SpeedCms: 120, Pause: 2, Location: { X: 0, Y: 0, Z: 15 }, Yaw: 0, EyeHeightCm: 160, ConeDeg: 70, RangeCm: 900, SweepDeg: 40, SweepPeriod: 5, HasTorch: true, TorchConeDeg: 30, TorchRangeCm: 700, Model: 'model.citizen.a' });
    expect(g.PathPoints).toEqual([{ X: 0, Y: 0, Z: 15 }, { X: 1000, Y: 0, Z: 15 }]);
    // scanner at mark m ([1, 0, -2], yaw 90): default eye 2.1 m, no path, no torch
    expect(sc).toMatchObject({ Name: 's__sc', Kind: 'scanner', Mark: 'm', Location: { X: 200, Y: 100, Z: 0 }, EyeHeightCm: 210, HasTorch: false, SweepDeg: 0, PathPoints: [] });
    // a look at a corner, and a place to hide: a facing yaw, and half extents turned to the UE axes (z -> X, x -> Y)
    expect(g.Looks).toEqual([{ Point: 1, Yaw: toUEFacingYaw(90), Seconds: 3 }]);
    expect(tables.DT_StealthHides).toEqual([{ Name: 's__gap', Scene: 's', Hide: 'gap', Mark: 'm', Location: { X: 200, Y: 100, Z: 0 }, HalfExtentCm: { X: 40, Y: 50 }, Note: 'n' }]);
    expect(tables.DT_Dampener).toEqual([{ Name: 's', Scene: 's', Flag: 'has', ChargeSeconds: 40, RechargeRate: 0.2, Low: 0.25, MinOn: 0.15, Start: 0.8, Note: 'n' }]);
    expect(tables.DT_Scenes[0]).toMatchObject({ HasStealth: true, StealthFlag: 'armed', StealthRestart: 'default', StealthNote: 'n' });
  });

  it('a chase arrives as a DT_Chase row (speeds cm/s, distances cm) and its vault points as DT_Traversal rows in the UE frame', () => {
    expect(tables.DT_Chase).toEqual([{ Name: 's', Scene: 's', Path: 'w', BaseSpeedCms: 240, MaxSpeedCms: 400, MinSpeedCms: 80, CatchDistanceCm: 110, StartGapCm: 800, LosBuy: 2.5, HasBurst: true, BurstSeconds: 3, BurstCost: 0.4, HasScriptedAt: true, ScriptedAtCm: 900, Restart: 'default', Model: 'model.soul_eater', Note: 'n' }]);
    // [1, 0, -2] -> UE (X = -z, Y = x, Z = y) cm; the crossing axis (yaw 90: three +X) as a facing yaw, like DT_Marks.Yaw
    expect(tables.DT_Traversal[0]).toMatchObject({ Name: 's__hop', Point: 'hop', Kind: 'vault', Location: { X: 200, Y: 100, Z: 0 }, WidthCm: 200, DepthCm: 40, HeightCm: 80, Interact: 'i', Note: 'n' });
    expect(tables.DT_Traversal[0].Yaw).toBeCloseTo(toUEFacingYaw(90), 6);
  });

  it('scene tuning arrives as DT_SceneTuning rows in Unreal units (m -> cm), one unit table on both sides', () => {
    expect(tables.DT_SceneTuning).toEqual([
      { Name: 's__countSeconds', Scene: 's', Key: 'countSeconds', Value: 10, Unit: 's', Note: 'n' },
      { Name: 's__engageRadius', Scene: 's', Key: 'engageRadius', Value: 220, Unit: 'cm', Note: '' },
      { Name: 's__patience', Scene: 's', Key: 'patience', Value: 3, Unit: '', Note: '' },
    ]);
    expect(Object.keys(SCENE_TUNING_UNITS).sort()).toEqual([...VALIDATE_TUNING_UNITS].sort());
  });

  it('lights, baked fill, sound emitters and the room audio arrive in the UE frame', () => {
    expect(tables.DT_Scenes[0]).toMatchObject({ RoomTone: 0.4, Reverb: 'small' });
    expect(tables.DT_Lights[0]).toMatchObject({ Name: 's__lamp__night', OwnerKind: 'scene', Owner: 's', Type: 'spot', Location: { X: 0, Y: 0, Z: 200 }, AttenuationRadiusCm: 260, TargetLocation: { X: 100, Y: 0, Z: 0 }, OuterConeAngle: 40, InnerConeAngle: 20, Socket: 'desk:Light', Offset: { X: 0, Y: 0, Z: -10 }, Flicker: 'candle', Variant: 'night' });
    // a spot light's rotator points down at its target: forward and 63.4 degrees down
    expect((tables.DT_Lights[0].Rotation as { Pitch: number }).Pitch).toBeCloseTo(-63.4349, 3);
    expect(tables.DT_BakeEmitters[0]).toMatchObject({ Name: 's__default__pool', Location: { X: 200, Y: 100, Z: 100 }, RadiusCm: 200, Color: { R: 1.2, G: 0.5, B: 0.1 }, Wrap: 0.3, HasDirection: true, Direction: { X: 0, Y: 1, Z: 0 }, Falloff: 1.5 });
    // a floor glow (rx -90) faces up (UE +Z) with its top toward the scene's forward (UE +X)
    expect(tables.DT_Glows[0]).toMatchObject({ Name: 's__pool__dawn__0', OwnerKind: 'scene', Id: 'pool', Variant: 'dawn', Quad: 0, Color: '#c8d0d4', Opacity: 0.1, Falloff: 'flat', Location: { X: 225, Y: -5, Z: 0.4 }, SizeCm: { X: 100, Y: 90 }, Normal: { X: 0, Y: 0, Z: 1 }, Up: { X: 1, Y: 0, Z: 0 }, Brightness: 0.8 });
    // P.1's held set: camera space converted like a location; its tilt as a pitch in degrees
    expect((tables.DT_Scenes[0].TvBattery as { HoldAt: unknown }).HoldAt).toEqual({ X: 40, Y: 10, Z: -20 });
    expect((tables.DT_Scenes[0].TvBattery as { HoldPitch: number }).HoldPitch).toBeCloseTo(-28.6479, 3);
    expect(tables.DT_Marks[0]).toMatchObject({ HasGaze: true, GazeLocation: { X: 300, Y: 0, Z: 100 } });
    expect(tables.DT_SoundEmitters[0]).toMatchObject({ Name: 's__rain', Sound: 'amb.rain', Location: { X: 300, Y: 0, Z: 200 }, Volume: 0.3, RefDistanceCm: 200, Loop: true });
  });

  it('the values arrive: titleView as a UE camera, ambient, module, light zones', () => {
    const row = tables.DT_Scenes[0];
    expect(row).toMatchObject({ Module: 'sMod', HasEnvironment: true, AmbientColor: '#182a38', AmbientIntensity: 0.2, Background: '#010203', FogStartCm: 200, FogEndCm: 1600, SuitOn: true, SuitStrength: 0.5, HasTitleView: true, FadeIn: 1.2, FadeOut: 0.4 });
    expect(row.TitleView).toEqual({ Location: { X: 0, Y: 0, Z: 160 }, Rotation: { Pitch: 0, Yaw: 0, Roll: 0 }, LookAt: { X: 500, Y: 0, Z: 160 }, FovH: vfovToHfov(54), FovV: 54 });
    expect(tables.DT_LightZones).toEqual([{ Name: 's__0', Scene: 's', Index: 0, Location: { X: 90, Y: 30, Z: 0 }, RadiusCm: 260 }]);
    // a titleView without fov gets the runtime's 50 degrees
    const noFov = convertAll({ ...empty, scenes: { ...full, scenes: { s: { ...full.scenes.s, titleView: { pos: [0, 1, 0], look: [1, 1, 0] } } } } });
    expect((noFov.DT_Scenes[0].TitleView as { FovV: number }).FovV).toBe(TITLE_VIEW_DEFAULT_FOV);
  });

  it('character fill rigs arrive as DT_CharacterLights in the skeletal mesh frame (x left, z forward -> X, Y; cm)', () => {
    expect(tables.DT_CharacterLights).toEqual([
      {
        Name: 's__kid', Scene: 's', Rig: 'kid', Fill: { R: 0.38, G: 0.27, B: 0.16 }, Direction: { X: 0.55, Y: 1, Z: 0.6 }, Wrap: 0.3, Body: 0.3, FaceFromCm: 72, FaceFullCm: 82,
        HasScreen: true, ScreenLocation: { X: 0, Y: 12, Z: 74 }, ScreenColor: { R: 0.05, G: 0.065, B: 0.075 }, ScreenReachCm: 45, Note: 'n',
      },
    ]);
  });

  it('the cast table arrives as DT_Cast (takes as slot=take, heights in cm)', () => {
    expect(tables.DT_Cast).toEqual([
      {
        Name: 's__june', Scene: 's', Character: 'june', Model: 'model.june', Mark: 'm', Light: 'kid', Takes: ['base=A_June_Idle', 'talk2='], Flag: '1_4_june_hi',
        BodyHalfWidthCm: 17, BodyHeightCm: 108, HeadHeightCm: 92, Turn: 0.5, Seed: 1.7, Traits: ['gaze'], HasScreen: true, ScreenGain: 0.12, ScreenTint: '#7c8284', Note: 'n',
      },
    ]);
  });

  it('a model-frame vector matches the world conversion through the mesh rest yaw', () => {
    // a character at rotY 0 faces three +Z; its left is three +X. In UE the actor turns
    // MESH_REST_YAW (90): mesh-local +Y (forward) lands on world -X... = three +Z, local +X on world +Y = three +X
    const yaw = (MESH_REST_YAW * Math.PI) / 180;
    const rot = (v: { X: number; Y: number; Z: number }) => ({ X: Math.round(v.X * Math.cos(yaw) - v.Y * Math.sin(yaw)), Y: Math.round(v.X * Math.sin(yaw) + v.Y * Math.cos(yaw)), Z: v.Z });
    for (const v of [[1, 0, 0], [0, 0, 1], [0, 1, 0]] as Vec3[]) expect(rot(toUEModelLocal(v))).toEqual(toUEDirection(v));
  });

  it('scare targets arrive as DT_ScareTargets rows: marks resolved to UE locations, the glass rectangle in cm', () => {
    // mark m at [1, 0, -2]; at + offset [0, 1.2, 0] -> [1, 1.2, -2] -> UE (X = -z, Y = x, Z = y) cm
    expect(tables.DT_ScareTargets).toEqual([
      {
        Name: 's__glassy', Scene: 's', Target: 'glassy', Mark: 'm', HasLocation: true, Location: { X: 200, Y: 100, Z: 120 }, Offset: { X: 0, Y: 0, Z: 120 },
        Pane: 'emit_glass', FigureMark: 'm', FigureLocation: { X: 200, Y: 100, Z: 0 },
        // glass centre: the mark nudged 0.01 m along -x -> [0.99, 0, -2]; normal -x -> UE -Y
        HasGlass: true, GlassMark: 'm', GlassCenter: { X: 200, Y: 99, Z: 0 }, GlassNormal: { X: 0, Y: -1, Z: 0 }, GlassWidthCm: 64, GlassHeightCm: 70, GlassInsetCm: 1, Note: 'n',
      },
    ]);
  });

  it('acting arrives as DT_Acting rows, one per cast member, by line and by cue', () => {
    expect(tables.DT_Acting).toEqual([
      { Name: 's__l1__dad', Scene: 's', Kind: 'line', Key: 'l1', Cast: 'dad', Expression: 'shout', Note: 'n' },
      { Name: 's__bang__dad', Scene: 's', Kind: 'cue', Key: 'bang', Cast: 'dad', Expression: 'terror', Note: 'n' },
    ]);
  });

  it('dust volumes arrive as DT_DustVolumes boxes in the UE frame (centre -> Location, half -> BoxExtent, cm)', () => {
    expect(tables.DT_DustVolumes).toEqual([{ Name: 's__beam', Scene: 's', Id: 'beam', Location: { X: 200, Y: 100, Z: 120 }, BoxExtent: { X: 25, Y: 50, Z: 60 }, Share: 1, Note: 'n' }]);
  });

  it('marks, paths and beats arrive in the UE frame', () => {
    // face (1, -5) from (1, -2) is down -Z = UE +X: the Character faces yaw 0, the mesh itself (resting on +Y) turns -90
    const m = tables.DT_Marks[0];
    expect(m).toMatchObject({ Name: 's__m', Scene: 's', Mark: 'm', Location: { X: 200, Y: 100, Z: 0 }, HasFace: true, FaceLocation: { X: 500, Y: 100, Z: 0 }, Model: 'model.figure' });
    expect(m.Yaw).toBeCloseTo(0, 4);
    expect(m.MeshYaw).toBeCloseTo(-90, 4);
    expect(tables.DT_Paths).toEqual([{ Name: 's__w', Scene: 's', Path: 'w', Model: 'model.citizen.a', Points: [{ X: 0, Y: 0, Z: 15 }, { X: 1000, Y: 0, Z: 15 }], SpeedCms: 120, StartCm: 300 }]);
    expect(tables.DT_Beats.map((b) => [b.Name, b.Order, b.Time, b.Duration, b.Note])).toEqual([['s__tl__a', 0, 0.5, 2, 'n'], ['s__tl__b', 1, 3, 0, '']]);
  });

  it('the committed test_room row carries its title camera, ambient and light zones', () => {
    const t = convertAll({ dialogue, subtitles, objectives, scenes, cutscenes, tuning, sets, assets });
    const tr = t.DT_Scenes.find((r) => r.Name === 'test_room')!;
    expect(tr.HasTitleView).toBe(true);
    expect((tr.TitleView as { Location: unknown }).Location).toEqual(toUELocation(scenes.scenes.test_room.titleView!.pos as Vec3));
    expect(tr.AmbientIntensity).toBe(scenes.scenes.test_room.environment!.ambient.intensity);
    expect(t.DT_LightZones.filter((r) => r.Scene === 'test_room').length).toBe(scenes.scenes.test_room.lightZones!.length);
    expect(t.DT_Scenes.find((r) => r.Name === 'end')).toMatchObject({ HasTitleView: false, HasEnvironment: false, Module: 'endCard' });
    expect(t.DT_Scenes.find((r) => r.Name === '2_7')).toMatchObject({ HasTitleView: false, HasEnvironment: true, Module: 'theChase' });
  });
});

describe('export-unreal sets (DT_SetPlacements): every set key reaches a column', () => {
  const full = {
    version: 1,
    sets: {
      k: {
        frame: 'test',
        cullCell: 6,
        lights: [{ id: 'hood', type: 'point', color: '#ffd29a', intensity: 1.6, pos: [2.55, 1.5, -1.05], range: 2.2, variant: 'night' }],
        bake: { night: [{ pos: [0, 1, 0], radius: 1, color: [0.1, 0.2, 0.3], wrap: 0 }] },
        glows: [{ id: 'window', color: '#ff9a48', opacity: 0.08, falloff: 'flat', variant: 'night', quads: [{ size: [0.08, 1], pos: [0.52, 1.45, 2.9], rx: 0, ry: 180, c: 1 }], note: 'n' }],
        candles: { table: { pos: [-1.65, 0.762, 0.29], h: 0.09, pool: { size: [1, 0.8], pos: [-1.72, 0.758, 0.36] }, note: 'n' } },
        bakeModel: {
          night: {
            room: { min: [-3, 0, -2.4], max: [3, 2.6, 2.4] }, corner: 0.9, bounce: 0.35, bounceColor: [0.05, 0.058, 0.066], height: [0.45, 0.55], window: [0.5, 0], faces: [0.6, 1, 1.15],
            glint: { pos: [-2.4, 0.9, -0.1], color: [0.34, 0.4, 0.5], note: 'g' },
            volumes: [{ id: 'landing', min: [-10, -10, 2.5], max: [10, 10, 10], mode: 'bulb', color: [0.85, 0.58, 0.25], faces: [1, 1, 1], base: [0.05, 0.045, 0.035], pos: [1.6, 2.3, 3.25], radius: 4.2, wrap: 0.4, pow: 1.5, note: 'v' }],
            note: 'n',
          },
        },
        cull: { zones: [{ id: 'a', rects: [{ minX: -6.5, maxX: 6.5, minZ: -40.5, maxZ: 24 }], note: 'z' }, { id: 'b', rects: [{ minX: -1, maxX: 1, minZ: -50, maxZ: -40.5 }] }], portals: [{ a: 'a', b: 'b', z: -40.5, x1: -6.5, x2: 6.5, note: 'p' }] },
        frames: { shop: { offset: [-31, -0.15, 57.2], rotY: 0, note: 'f' } },
        placements: [
          { asset: 'model.city.cone', pos: [6.5, 0.15, -0.5], rotY: 30, scale: [1, 2, 3], collide: false, soft: true, surface: 'wood', emit: 'lamp', water: [1, 0.5], mirrorY: 0.2, shadow: false, variant: 'night', name: 'cone', tag: 'roads' },
          { asset: 'model.city.cone', pos: [0, 0, 0] },
        ],
      },
    },
  };
  const all = setTables(full, assets);
  const rows = all.DT_SetPlacements as Record<string, unknown>[];

  it("a set's candles and glows arrive in the UE frame", () => {
    expect(all.DT_Candles[0]).toEqual({ Name: 'k__table', Set: 'k', Id: 'table', Location: { X: -29, Y: -165, Z: 76.2 }, HeightCm: 9, HasPool: true, PoolSizeCm: { X: 100, Y: 80 }, PoolLocation: { X: -36, Y: -172, Z: 75.8 }, Note: 'n' });
    // a window glow turned 180 about +Y faces three.js -Z (UE +X), its top up
    expect(all.DT_Glows[0]).toMatchObject({ Name: 'k__window__night__0', OwnerKind: 'set', Owner: 'k', Normal: { X: 1, Y: 0, Z: 0 }, Up: { X: 0, Y: 0, Z: 1 } });
  });

  it('SET_COLUMNS covers every set and placement key in KNOWN_KEYS, and every column it names exists', () => {
    const paths = [...KNOWN_KEYS.set, ...KNOWN_KEYS.setPlacement.map((c) => `placements.${c}`), ...KNOWN_KEYS.bakeModel.map((c) => `bakeModel.${c}`), ...KNOWN_KEYS.bakeRoom.map((c) => `bakeModel.room.${c}`), ...KNOWN_KEYS.bakeGlint.map((c) => `bakeModel.glint.${c}`), ...KNOWN_KEYS.bakeVolume.map((c) => `bakeModel.volumes.${c}`), ...KNOWN_KEYS.cull.map((c) => `cull.${c}`), ...KNOWN_KEYS.cullZone.map((c) => `cull.zones.${c}`), ...KNOWN_KEYS.cullRect.map((c) => `cull.zones.rects.${c}`), ...KNOWN_KEYS.cullPortal.map((c) => `cull.portals.${c}`), ...KNOWN_KEYS.setFrame.map((c) => `frames.${c}`), ...KNOWN_KEYS.light.map((c) => `lights.${c}`), ...KNOWN_KEYS.bakeEmitter.map((c) => `bake.${c}`), ...KNOWN_KEYS.glow.map((c) => `glows.${c}`), ...KNOWN_KEYS.glowQuad.map((c) => `glows.quads.${c}`), ...KNOWN_KEYS.candle.map((c) => `candles.${c}`), ...KNOWN_KEYS.candlePool.map((c) => `candles.pool.${c}`)];
    for (const path of paths) {
      const spec = (SET_COLUMNS as Record<string, string>)[path];
      expect(spec, `set key "${path}" has no export column (add it to SET_COLUMNS and setTables)`).toBeDefined();
      for (const tc of spec.split(' / ')) {
        const [table, col] = tc.split('.');
        expect(all[table], `table ${table} for "${path}"`).toBeDefined();
        expect(Object.keys(all[table][0])).toContain(col);
      }
    }
  });

  it("a set's bake model, cull zones and frames arrive in UE axes and cm", () => {
    // three.js z 2.5..10 -> UE X -1000..-250 (X = -z): min and max stay ordered
    expect(all.DT_BakeVolumes[0]).toMatchObject({ Name: 'k__night__landing', Mode: 'bulb', Min: { X: -1000, Y: -1000, Z: -1000 }, Max: { X: -250, Y: 1000, Z: 1000 }, BulbLocation: { X: -325, Y: 160, Z: 230 }, RadiusCm: 420 });
    expect(all.DT_BakeModels[0]).toMatchObject({ Name: 'k__night', RoomMin: { X: -240, Y: -300, Z: 0 }, RoomMax: { X: 240, Y: 300, Z: 260 }, CornerCm: 90, WindowBase: 0.5, FaceDown: 1.15, HasGlint: true, GlintLocation: { X: 10, Y: -240, Z: 90 } });
    expect(all.DT_CullZones[0]).toMatchObject({ Name: 'k__a__0', Zone: 'a', Min: { X: -2400, Y: -650 }, Max: { X: 4050, Y: 650 } });
    expect(all.DT_CullPortals[0]).toMatchObject({ Name: 'k__a__b', XCm: 4050, YMinCm: -650, YMaxCm: 650 });
    expect(all.DT_SetFrames[0]).toMatchObject({ Name: 'k__shop', Offset: { X: -5720, Y: -3100, Z: -15 }, Yaw: 0 });
  });

  it('converts pivots, yaw, scale, water and the culling cell', () => {
    expect(rows[0]).toMatchObject({
      Name: 'k_cone',
      Set: 'k',
      SetFrame: 'test',
      Index: 0,
      Location: { X: 50, Y: 650, Z: 15 },
      Rotation: { Pitch: 0, Yaw: 60, Roll: 0 },
      Scale: { X: 1, Y: 3, Z: 2 },
      Collide: false,
      Soft: true,
      Surface: 'wood',
      EmitSlot: 'lamp',
      HasWater: true,
      WaterExtent: { X: 100, Y: 50 },
      HasMirror: true,
      MirrorZCm: 20,
      Variant: 'night',
      Tag: 'roads',
      CullCellCm: 600,
      Cell: '1_-1',
    });
    expect(rows[1]).toMatchObject({ Name: 'k_001', Collide: true, Scale: { X: 1, Y: 1, Z: 1 }, HasWater: false, Cell: '0_0' });
  });

  it('the committed sets export one row per placement, with a mesh name for every authored prop', () => {
    const all = setTables(sets, assets).DT_SetPlacements as Record<string, unknown>[];
    const count = Object.values(sets.sets).reduce((n, st) => n + st.placements.length, 0);
    expect(all.length).toBe(count);
    for (const r of all) expect(r.Mesh, String(r.Name)).toMatch(/^SM_/);
  });
});

/**
 * ENG r3 #1: the yaw convention, composed end to end. The import mapping is the documented one
 * (docs/UNREAL_HANDOFF.md "Units and axes"): a mesh authored in Blender facing -Y loads in
 * three.js facing +Z and imports into Unreal resting facing +Y, its local axes UE (X, Y, Z) =
 * three.js local (x, z, y). A Character actor faces its +X, its mesh component at yaw -90.
 */
describe('export-unreal yaw: (UE import mapping) composed with (exported yaw) = the three.js pose', () => {
  type V = [number, number, number];
  const D = Math.PI / 180;
  /** three.js: the model's local point p, turned rotY about +Y, scaled, at pos (metres). */
  const threeWorld = (p: V, pos: V, rotY: number, sc: V = [1, 1, 1]): V => {
    const [x, y, z] = [p[0] * sc[0], p[1] * sc[1], p[2] * sc[2]];
    const c = Math.cos(rotY * D);
    const s = Math.sin(rotY * D);
    return [pos[0] + x * c + z * s, pos[1] + y, pos[2] - x * s + z * c];
  };
  /** Unreal: the imported mesh's local point (three-local p -> UE local (x, z, y), cm), scaled, yawed, at loc (cm). */
  const ueWorld = (p: V, loc: { X: number; Y: number; Z: number }, yaw: number, sc = { X: 1, Y: 1, Z: 1 }): V => {
    const [X, Y, Z] = [p[0] * 100 * sc.X, p[2] * 100 * sc.Y, p[1] * 100 * sc.Z];
    const c = Math.cos(yaw * D);
    const s = Math.sin(yaw * D);
    // UE yaw turns +X toward +Y
    return [loc.X + X * c - Y * s, loc.Y + X * s + Y * c, loc.Z + Z];
  };
  const asUE = (v: V) => { const u = toUELocation(v); return [u.X, u.Y, u.Z] as V; };
  const yawOf = (dx: number, dy: number) => Math.atan2(dy, dx) / D;
  const near = (a: V, b: V) => { for (let i = 0; i < 3; i++) expect(a[i]).toBeCloseTo(b[i], 3); };

  it('the documented rest orientation is +Y (90 degrees)', () => {
    expect(MESH_REST_YAW).toBe(90);
    // a model at rotY 0 faces three.js +Z = UE -X (yaw 180); resting on +Y it needs yaw +90
    expect(toUEMeshYaw(0)).toBe(90);
    expect(toUEFacingYaw(0)).toBe(180);
  });

  it('a prop (StaticMeshActor): every point of an asymmetric probe lands where three.js draws it, turned and scaled', () => {
    const probe: V[] = [[0.3, 1.1, -0.7], [-0.5, 0.2, 0.9], [1, 0, 0], [0, 0, 1]];
    for (const rotY of [0, 30, 90, -135, 180, 271]) {
      const pos: V = [6.5, 0.15, -0.5];
      const sc: V = [1, 2, 3];
      const rows = setTables({ sets: { k: { frame: 'f', placements: [{ asset: 'a', pos, rotY, scale: sc }] } } }).DT_SetPlacements as unknown as { Location: { X: number; Y: number; Z: number }; Rotation: { Yaw: number }; Scale: { X: number; Y: number; Z: number } }[];
      const r = rows[0];
      for (const p of probe) near(ueWorld(p, r.Location, r.Rotation.Yaw, r.Scale), asUE(threeWorld(p, pos, rotY, sc)));
    }
  });

  it('a character mark facing a point: the mesh (SkeletalMeshActor at MeshYaw) and a Character (Yaw, mesh at -90) both look at FaceLocation', () => {
    const face: [number, number] = [4, -6];
    for (const pos of [[1, 0, -2], [-3, 0, 2], [2.62, 0, 2.5]] as V[]) {
      const tbl = convertAll({ dialogue: { speakers: {}, sequences: {} }, subtitles: { captions: {} }, objectives: { objectives: {}, displaySeconds: 4 }, cutscenes: { cutscenes: {} }, scenes: { order: [], scenes: { s: { title: 'S', marks: { m: { pos, face } } } } } });
      const m = tbl.DT_Marks[0] as unknown as { Location: { X: number; Y: number }; FaceLocation: { X: number; Y: number }; Yaw: number; MeshYaw: number };
      const want = yawOf(m.FaceLocation.X - m.Location.X, m.FaceLocation.Y - m.Location.Y);
      // the model's authored front (three.js local +Z) through the import mapping and MeshYaw
      const f = ueWorld([0, 0, 1], { X: 0, Y: 0, Z: 0 }, m.MeshYaw);
      expect(yawOf(f[0], f[1])).toBeCloseTo(want, 3);
      // a Character: actor +X at Yaw; its mesh component at -90 relative gives the same mesh yaw
      expect(m.Yaw).toBeCloseTo(((want + 540) % 360) - 180, 3);
      const meshInCharacter = ueWorld([0, 0, 1], { X: 0, Y: 0, Z: 0 }, m.Yaw - 90);
      expect(yawOf(meshInCharacter[0], meshInCharacter[1])).toBeCloseTo(want, 3);
    }
  });

  it("the committed 1_4 June mark faces her FaceLocation in Unreal (ENG r3 #1's worked example)", () => {
    const t = convertAll({ dialogue, subtitles, objectives, scenes, cutscenes, tuning, sets, assets });
    const june = t.DT_Marks.find((r) => r.Name === '1_4__june') as unknown as { Location: { X: number; Y: number }; FaceLocation: { X: number; Y: number }; HasFace: boolean; Yaw: number; MeshYaw: number } | undefined;
    expect(june).toBeDefined();
    expect(june!.HasFace).toBe(true);
    const want = yawOf(june!.FaceLocation.X - june!.Location.X, june!.FaceLocation.Y - june!.Location.Y);
    const f = ueWorld([0, 0, 1], { X: 0, Y: 0, Z: 0 }, june!.MeshYaw);
    expect(yawOf(f[0], f[1])).toBeCloseTo(want, 3);
    expect(Math.cos((june!.Yaw - want) * D)).toBeCloseTo(1, 6);
  });

  it("Leah's spawn yaw is a facing (no mesh offset): her forward lands on UE yaw -yaw", () => {
    for (const yaw of [0, 45, 138, -90]) {
      const fwd: V = [-Math.sin(yaw * D), 0, -Math.cos(yaw * D)];
      const u = asUE(fwd);
      expect(Math.cos((toUEYaw(yaw) - yawOf(u[0], u[1])) * D)).toBeCloseTo(1, 6);
    }
  });
});

describe('DT_Sounds (ENG r4 #6: audio asset metadata reaches Unreal)', () => {
  const rows = soundTables(assets, subtitles, audioLevels).DT_Sounds as Record<string, unknown>[];
  const byId = new Map(rows.map((r) => [r.Name as string, r]));

  it('one row per audio asset, with bus, Sound Class, loop, vary and caption', () => {
    const audio = Object.entries((assets as { assets: Record<string, { type: string }> }).assets).filter(([, a]) => a.type === 'audio');
    expect(rows.length).toBe(audio.length);
    const ring = byId.get('sfx.phone.ring');
    expect(ring).toMatchObject({ Bus: 'sfx', SoundClass: 'SC_SFX', Loop: false, PlaceholderKind: 'synth', PlaceholderSynth: 'phoneRing', Wave: 'SW_Sfx_Phone_Ring', Cue: 'S_Sfx_Phone_Ring' });
    const looped = rows.filter((r) => r.Loop).length;
    expect(looped).toBe(audio.filter(([, a]) => (a as { loop?: boolean }).loop).length);
    const varied = rows.find((r) => r.HasVary);
    expect(varied && (varied.VaryPitch as number) > 0).toBe(true);
    // a captioned sound names its DT_Captions row
    const capId = Object.keys((subtitles as { captions: Record<string, unknown> }).captions)[0];
    expect(byId.get(capId)?.CaptionId).toBe(capId);
  });

  it('carries the rendered placeholder levels', () => {
    const lv = (audioLevels as { sounds: { id: string; lufsM: number }[] }).sounds[0];
    expect(byId.get(lv.id)?.LufsM).toBe(lv.lufsM);
  });

  it('SOUND_COLUMNS covers every audio asset key in KNOWN_KEYS, and every column it names exists', () => {
    const paths = [...KNOWN_KEYS.asset.filter((k) => k !== 'scale'), ...KNOWN_KEYS.assetVary.map((k) => `vary.${k}`), ...KNOWN_KEYS.placeholder.audio.map((k) => `placeholder.${k}`)];
    for (const path of paths) {
      const spec = (SOUND_COLUMNS as Record<string, string>)[path];
      expect(spec, `audio asset key "${path}" has no export column (add it to SOUND_COLUMNS and soundTables)`).toBeDefined();
      for (const tc of spec.split(' / ')) {
        const [table, col] = tc.split('.');
        expect(table).toBe('DT_Sounds');
        expect(Object.keys(rows[0])).toContain(col);
      }
    }
  });
});

describe('export-unreal typed actions and conditions (DT_Actions, DT_Conditions)', () => {
  const all = convertAll({ dialogue, subtitles, objectives, scenes, cutscenes, tuning, sets, assets, audioLevels });

  /** Every action list and condition in src/data, the way actionTables walks them. */
  function walk() {
    const acts: Record<string, unknown>[] = [];
    const conds: Record<string, unknown>[] = [];
    const cond = (c: unknown): void => {
      if (!c || typeof c !== 'object') return;
      conds.push(c as Record<string, unknown>);
      const o = c as Record<string, unknown>;
      if (o.not) cond(o.not);
      for (const k of ['all', 'any']) if (Array.isArray(o[k])) (o[k] as unknown[]).forEach(cond);
    };
    for (const s of Object.values(scenes.scenes) as Record<string, unknown>[]) {
      for (const tr of (s.triggers ?? []) as Record<string, unknown>[]) {
        cond(tr.if);
        acts.push(...((tr.actions ?? []) as Record<string, unknown>[]));
        if (tr.shape === 'box') acts.push(...((tr.onExit ?? []) as Record<string, unknown>[]));
      }
      for (const it of (s.interactables ?? []) as Record<string, unknown>[]) {
        cond(it.if);
        acts.push(...((it.actions ?? []) as Record<string, unknown>[]));
      }
    }
    for (const seq of Object.values(dialogue.sequences) as Record<string, unknown>[]) {
      const pc = (seq.phoneCall ?? {}) as Record<string, unknown>;
      for (const k of ['onAnswer', 'onMissed', 'onEnd']) acts.push(...((pc[k] ?? []) as Record<string, unknown>[]));
      acts.push(...((seq.onEnd ?? []) as Record<string, unknown>[]));
      for (const l of seq.lines as Record<string, unknown>[]) {
        cond(l.if);
        for (const c of (l.choices ?? []) as Record<string, unknown>[]) cond(c.if);
      }
    }
    return { acts, conds };
  }

  it('ACTION_COLUMNS / CONDITION_COLUMNS cover every action and condition key in src/data, and every column they name exists', () => {
    const { acts, conds } = walk();
    expect(acts.length).toBe(all.DT_Actions.length);
    const aCols = new Set(Object.keys(all.DT_Actions[0]));
    for (const a of acts)
      for (const k of Object.keys(a)) {
        expect(ACTION_COLUMNS[k], `action key "${k}" has no DT_Actions column (add it to ACTION_COLUMNS and actionRow)`).toBeDefined();
        for (const col of ACTION_COLUMNS[k].split(' / ')) expect(aCols.has(col.replace('DT_Actions.', '')), col).toBe(true);
      }
    expect(conds.length).toBe(all.DT_Conditions.length);
    const cCols = new Set(Object.keys(all.DT_Conditions[0]));
    for (const c of conds)
      for (const k of Object.keys(c)) {
        expect(CONDITION_COLUMNS[k], `condition key "${k}" has no DT_Conditions column`).toBeDefined();
        for (const col of CONDITION_COLUMNS[k].split(' / ')) expect(cCols.has(col.replace('DT_Conditions.', '')), col).toBe(true);
      }
  });

  it('row names are unique and every owner reference resolves', () => {
    for (const name of ['DT_Actions', 'DT_Conditions']) {
      const names = all[name].map((r) => r.Name);
      expect(new Set(names).size, name).toBe(names.length);
    }
    const conditionNames = new Set(all.DT_Conditions.map((r) => r.Name));
    for (const table of ['DT_Triggers', 'DT_Interactables']) {
      const owners = new Set(all[table].map((r) => r.Name));
      for (const r of all[table]) {
        if (r.ConditionRow) expect(conditionNames.has(r.ConditionRow as string), `${r.Name} ConditionRow`).toBe(true);
        const n = all.DT_Actions.filter((a) => a.Owner === r.Name && a.List === 'Actions').length;
        expect(n, `${r.Name} ActionCount`).toBe(r.ActionCount);
      }
      for (const a of all.DT_Actions.filter((x) => x.OwnerTable === table)) expect(owners.has(a.Owner as string), `${a.Name} owner`).toBe(true);
    }
    const seqs = new Set(all.DT_DialogueSequences.map((r) => r.Name));
    for (const a of all.DT_Actions.filter((x) => x.OwnerTable === 'DT_DialogueSequences')) expect(seqs.has(a.Owner as string)).toBe(true);
  });

  it('types each action and flattens nested conditions depth-first with Parent links', () => {
    const data = {
      scenes: {
        scenes: {
          s: {
            triggers: [
              {
                id: 'door',
                shape: 'box',
                pos: [0, 0, 0],
                size: [1, 1, 1],
                if: { all: [{ flag: 'a' }, { not: { flag: 'n', equals: 3 } }] },
                actions: [
                  { do: 'flag', key: 'k', value: 2 },
                  { do: 'flag', key: 'b', value: false },
                  { do: 'emit', event: 'go', payload: { pos: [0, 0, -1], reach: 2 } },
                  { do: 'scene', id: 'next', spawn: 'door', fadeOut: 0 },
                ],
                onExit: [{ do: 'sound', asset: 'sfx.x' }],
              },
            ],
          },
        },
      },
      dialogue: { sequences: { q: { lines: [{ id: 'q_010_x', if: { flag: 'z', equals: true } }], onEnd: [{ do: 'objective', id: 'o' }] } } },
    };
    const { DT_Actions: A, DT_Conditions: C } = actionTables(data.scenes, data.dialogue);
    expect(A.map((r) => r.Name)).toEqual(['s__door__Actions__0', 's__door__Actions__1', 's__door__Actions__2', 's__door__Actions__3', 's__door__OnExit__0', 'q__SequenceOnEnd__0']);
    expect(A[0]).toMatchObject({ Do: 'flag', Flag: 'k', ValueIsNumber: true, NumberValue: 2, BoolValue: false });
    expect(A[1]).toMatchObject({ Flag: 'b', ValueIsNumber: false, BoolValue: false });
    expect(JSON.parse(A[2].PayloadJson as string)).toEqual({ Location: { X: 100, Y: 0, Z: 0 }, reach: 2 });
    expect(A[3]).toMatchObject({ Do: 'scene', Id: 'next', Spawn: 'door', FadeOut: 0, FadeIn: ACTION_FADE_DEFAULT });
    expect(A[4]).toMatchObject({ List: 'OnExit', Asset: 'sfx.x' });
    expect(A[5]).toMatchObject({ OwnerTable: 'DT_DialogueSequences', Owner: 'q', Do: 'objective', Id: 'o' });
    expect(C.map((r) => [r.Name, r.Op, r.Parent, r.Flag])).toEqual([
      ['s__door__Condition__0', 'all', -1, ''],
      ['s__door__Condition__1', 'flag', 0, 'a'],
      ['s__door__Condition__2', 'not', 0, ''],
      ['s__door__Condition__3', 'flag', 2, 'n'],
      ['q_010_x__Condition__0', 'flag', -1, 'z'],
    ]);
    expect(C[1]).toMatchObject({ HasEquals: false, EqualsBool: true });
    expect(C[3]).toMatchObject({ HasEquals: true, EqualsIsNumber: true, EqualsNumber: 3 });
    expect(C[4]).toMatchObject({ OwnerTable: 'DT_Dialogue', HasEquals: true, EqualsBool: true });
  });
});

describe('export-unreal light calibration (DT_Lights IntensityUE)', () => {
  const all = convertAll({ dialogue, subtitles, objectives, scenes, cutscenes, tuning, sets, assets, audioLevels });

  it('a point / spot light gives the same illuminance in UE (inverse square) as in the demo (d^-decay) at its calibration distance', () => {
    const rows = all.DT_Lights.filter((r) => r.Type === 'point' || r.Type === 'spot');
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      const d = (r.CalibrationDistanceCm as number) / 100;
      const demo = (r.Intensity as number) * Math.pow(d, -(r.Decay as number));
      const ue = (r.IntensityUE as number) / (d * d);
      expect(r.IntensityUnits).toBe('Candelas');
      expect(ue / demo, r.Name).toBeCloseTo(1, 3);
      const range = (r.AttenuationRadiusCm as number) / 100;
      expect(d, `${r.Name}: half the range, or the reference distance`).toBeCloseTo(range > 0 ? range / 2 : LIGHT_REF_DISTANCE_M, 6);
    }
  });

  it('decay 2 maps exactly; directional and hemisphere stay lux; the exposure assumption maps 1 cd/m2 to 1.0', () => {
    expect(lightIntensityUE({ type: 'point', intensity: 12, decay: 2, range: 6 })).toEqual({ value: 12, units: 'Candelas', refCm: 300 });
    expect(lightIntensityUE({ type: 'spot', intensity: 10, decay: 1.6 })).toEqual({ value: +(10 * Math.pow(2, 0.4)).toFixed(4), units: 'Candelas', refCm: 200 });
    expect(lightIntensityUE({ type: 'directional', intensity: 0.8 })).toEqual({ value: 0.8, units: 'Lux', refCm: 0 });
    expect(lightIntensityUE({ type: 'hemisphere', intensity: 0.3 })).toEqual({ value: 0.3, units: 'Lux', refCm: 0 });
    expect(1 / (1.2 * Math.pow(2, UE_EXPOSURE_EV100))).toBeCloseTo(1, 2);
  });
});

describe('export-unreal scares (DT_Scares)', () => {
  const all = scareTables(scares);
  it('SCARE_COLUMNS covers every scares.json key of every kind, and every column it names exists', () => {
    const keys = new Set(Object.values(KNOWN_KEYS.scare).flat());
    const row = all.DT_Scares[0];
    for (const k of keys) {
      const spec = (SCARE_COLUMNS as Record<string, string>)[k];
      expect(spec, `scare key "${k}" has no DT_Scares column (add it to SCARE_COLUMNS and scareTables)`).toBeDefined();
      expect(Object.keys(row)).toContain(spec.split('.')[1]);
    }
  });
  it("the export's defaults are the library's (a parameter left out is written as what the game plays)", () => {
    expect(EXPORT_SCARE_DEFAULTS).toEqual(JSON.parse(JSON.stringify(SCARE_DEFAULTS)));
  });
  it('one row per instance, distances in cm, defaults filled in', () => {
    expect(all.DT_Scares.length).toBe(Object.keys(scares.scares).length);
    const steps = scareTables({ scares: { s: { kind: 'footstepsStop', scene: 'x', path: 'p', distance: 3 } } }).DT_Scares[0];
    expect(steps).toMatchObject({ Name: 's', Kind: 'footstepsStop', Path: 'p', DistanceCm: 300, Lag: SCARE_DEFAULTS.footstepsStop.lag, Once: 'save', Jump: false });
    const slam = scareTables({ scares: { w: { kind: 'windowSlam', scene: 'x', target: 'win', jump: true } } }).DT_Scares[0];
    expect(slam).toMatchObject({ Target: 'win', Jump: true, ShudderCm: 1.4, Hold: SCARE_DEFAULTS.windowSlam.hold });
  });
});
