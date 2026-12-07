/**
 * Scene code reads its positions and numbers from data by name (BaseScene.mark, setEntry /
 * setPos, spawnPos, lightDef, soundAt, tuningValue, characterLight, castMember). At runtime an
 * unknown name warns once and falls back (the origin, a dark light, the code's fallback), so a
 * renamed or deleted row would silently put something at a stale place. This test reads every
 * such call with a literal name in src/scenes and src/sets and fails when no data row answers
 * it, so scene code needs no `?? [x, y, z]` copy of a row (ENG r10 #5: the fallback copies were
 * a second source of truth).
 *
 * Beyond the BaseScene readers it follows the wrappers and loops Phase 4's scenes read through: a
 * scene's own tuning reader (`this.tv('k', 1)`, `this.tune(...)`, a local `t('k', 1)` / `v('k', 1)`),
 * `[key, fallback]` tuning tables (`const TUNING: [string, number][]`, `for (const [k, f] of [...])`),
 * `this.playSound('id')` and literal lists fed to playSound / soundAt, `scareTargetDef('name')`, and
 * the ids a scene names in other files: dialogue line ids (`'1_6_040_sound'`), sequences
 * (`dialogue.play('id')`), scares (`scares.play('id')`, also through a file constant) and
 * objectives (`objectives.set('id')`).
 *
 * Also: the cast table and character fill rigs (scenes.json `cast`, `characterLights`):
 * validation and the BaseScene readers.
 */
import { describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { checkData, type GameData } from '../src/data/validate';
import { readGameData, sceneModuleFiles } from '../vite.config';
import { BaseScene } from '../src/core/BaseScene';
import { PERSON_IDS } from '../src/scenes/peterHome/family';

const fresh = (): GameData => structuredClone(readGameData());
const ROOT = join(__dirname, '..');

function files(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) files(p, out);
    else if (f.endsWith('.ts')) out.push(p);
  }
  return out;
}

describe('scene code reads only data rows that exist', () => {
  const d = readGameData();
  const scenes = Object.values(d.scenes.scenes);
  const sets = d.sets?.sets ?? {};
  const has = {
    mark: (n: string) => scenes.some((s) => !!s.marks?.[n]),
    spawn: (n: string) => scenes.some((s) => !!s.spawns?.[n]),
    light: (n: string) => scenes.some((s) => !!s.lights?.some((l) => l.id === n)) || Object.values(sets).some((s) => !!s.lights?.some((l) => l.id === n)),
    sound: (n: string) => scenes.some((s) => !!s.sounds?.[n]),
    tuning: (n: string) => scenes.some((s) => !!s.tuning && Object.prototype.hasOwnProperty.call(s.tuning, n)),
    characterLight: (n: string) => scenes.some((s) => !!s.characterLights?.[n]),
    cast: (n: string) => scenes.some((s) => !!s.cast?.[n]),
    scareTarget: (n: string) => scenes.some((s) => !!s.scareTargets?.[n]),
    sequence: (n: string) => !!d.dialogue.sequences[n],
    line: (n: string) => Object.values(d.dialogue.sequences).some((q) => q.lines.some((l) => l.id === n)),
    scare: (n: string) => !!d.scares?.scares[n],
    objective: (n: string) => !!d.objectives.objectives[n],
  };
  const CALLS: [RegExp, keyof typeof has][] = [
    [/\bthis\.mark\(\s*'([^'\n]+)'/g, 'mark'],
    [/\bthis\.spawnPos\(\s*'([^'\n]+)'/g, 'spawn'],
    [/\bspawns\??\.([A-Za-z_][A-Za-z0-9_]*)\??\.pos\b/g, 'spawn'],
    [/\bthis\.lightDef\(\s*'([^'\n]+)'/g, 'light'],
    [/\bthis\.soundAt\(\s*'([^'\n]+)'/g, 'sound'],
    [/\bthis\.tuningValue\(\s*'([^'\n]+)'/g, 'tuning'],
    [/\bthis\.characterLight\(\s*'([^'\n]+)'/g, 'characterLight'],
    [/\bthis\.castMember\(\s*'([^'\n]+)'/g, 'cast'],
    // a scene's own tuning wrappers: this.tv / this.tune, a local t / v, always with a numeric fallback
    [/(?:\bthis\.(?:tv|tune)|(?<![.\w])[tv])\(\s*'([^'\n]+)'\s*,\s*-?[0-9.]/g, 'tuning'],
    [/\bthis\.playSound\(\s*'([^'\n]+)'/g, 'sound'],
    [/\bthis\.scareTargetDef\(\s*'([^'\n]+)'/g, 'scareTarget'],
    [/\bdialogue\.play\(\s*'([^'\n]+)'/g, 'sequence'],
    // dialogue line ids (`<scene>_<nnn>_<speaker>`) anywhere: case labels, playLine, onCallLine checks
    [/'((?:p\d|\d_\d+b?)_\d{3}_[a-z]+)'/g, 'line'],
    [/\bscares\.(?:play|played|isRunning|stop)\(\s*'([^'\n]+)'/g, 'scare'],
    [/\bobjectives\.set\(\s*'([^'\n]+)'/g, 'objective'],
  ];
  /** The `[key, fallback]` rows of a tuning table: `[string, number][] = [...]` or `for (const [k, f] of [...])`. */
  function tuningTables(src: string): string[] {
    const out: string[] = [];
    for (const m of src.matchAll(/(?:\[string, number\]\[\]\s*=\s*|for \(const \[\w+, \w+\] of )\[/g)) {
      let depth = 0;
      let end = m.index! + m[0].length - 1;
      for (let i = end; i < src.length; i++) {
        if (src[i] === '[') depth++;
        else if (src[i] === ']' && --depth === 0) {
          end = i;
          break;
        }
      }
      for (const t of src.slice(m.index!, end).matchAll(/\[\s*'([^'\n]+)'\s*,\s*-?[0-9.]+\s*\]/g)) out.push(t[1]);
    }
    return out;
  }
  /** Literal lists a loop feeds to playSound / soundAt: `for (const id of ['a', 'b']) this.playSound(id ...`. */
  function soundLists(src: string): string[] {
    const out: string[] = [];
    for (const m of src.matchAll(/for \(const (\w+) of \[([^\]]*)\]\)[^;]*?this\.(?:playSound|soundAt)\(\s*\1\b/g)) {
      for (const t of m[2].matchAll(/'([^'\n]+)'/g)) out.push(t[1]);
    }
    return out;
  }
  /** Scare ids through a file constant: `const DOOR_SCARE = '…'` used as `scares.play(DOOR_SCARE)`. */
  function scareConsts(src: string): string[] {
    const consts = new Map<string, string>();
    for (const m of src.matchAll(/\bconst ([A-Z_][A-Z0-9_]*)\s*=\s*'([^'\n]+)'/g)) consts.set(m[1], m[2]);
    const out: string[] = [];
    for (const m of src.matchAll(/\bscares\.(?:play|played|isRunning|stop)\(\s*([A-Z_][A-Z0-9_]*)\b/g)) if (consts.has(m[1])) out.push(consts.get(m[1])!);
    return out;
  }
  const sources = [...files(join(ROOT, 'src', 'scenes')), ...files(join(ROOT, 'src', 'sets'))].map((p) => ({ p: p.slice(ROOT.length + 1), src: readFileSync(p, 'utf8') }));

  it('every mark, spawn, light, sound, tuning key, fill rig, cast id, scare target, line, sequence, scare and objective a scene names by a literal exists', () => {
    const missing: string[] = [];
    let n = 0;
    for (const { p, src } of sources) {
      for (const [re, kind] of CALLS) {
        for (const m of src.matchAll(re)) {
          n++;
          if (!has[kind](m[1])) missing.push(`${p}: ${kind} "${m[1]}"`);
        }
      }
      for (const [names, kind] of [[tuningTables(src), 'tuning'], [soundLists(src), 'sound'], [scareConsts(src), 'scare']] as const) {
        for (const name of names) {
          n++;
          if (!has[kind](name)) missing.push(`${p}: ${kind} "${name}"`);
        }
      }
    }
    expect(n).toBeGreaterThan(50);
    expect(missing).toEqual([]);
  });

  it('the wrappers are seen: a renamed row behind tv / playSound / a tuning table / a line id / a scare constant fails', () => {
    // each probe is one shape the scan must catch, with a name no data row has
    const probes: [string, keyof typeof has][] = [
      [`const x = this.tv('noSuchKey', 2);`, 'tuning'],
      [`const T: [string, number][] = [['noSuchKey', 1], ['alsoMissing', 0.5]];`, 'tuning'],
      [`for (const [k, f] of [['noSuchKey', 1]] as const) this.tv(k, f);`, 'tuning'],
      [`this.playSound('no_such_sound');`, 'sound'],
      // an asset id where the scene's emitter name belongs (1.7's last slam blow played nothing: ART p4r2 #1)
      [`this.playSound('sfx.scare.slam', { volume: 1 });`, 'sound'],
      [`for (const id of ['no_such_sound']) this.playSound(id, {});`, 'sound'],
      [`case '1_6_990_nobody':`, 'line'],
      [`const S = 'no_such_scare'; void ctx.scares.play(S);`, 'scare'],
      [`ctx.objectives.set('no_such_objective');`, 'objective'],
      [`this.scareTargetDef('no_such_target');`, 'scareTarget'],
    ];
    for (const [src, kind] of probes) {
      const names: string[] = [];
      for (const [re, k] of CALLS) if (k === kind) for (const m of src.matchAll(re)) names.push(m[1]);
      if (kind === 'tuning') names.push(...tuningTables(src));
      if (kind === 'sound') names.push(...soundLists(src));
      if (kind === 'scare') names.push(...scareConsts(src));
      expect(names.length, src).toBeGreaterThan(0);
      expect(names.every((nm) => !has[kind](nm)), src).toBe(true);
    }
  });

  it('every set row a scene names (setEntry / setPos, a literal or a file constant) exists in that set', () => {
    const missing: string[] = [];
    let n = 0;
    for (const { p, src } of sources) {
      const consts = new Map<string, string>();
      for (const m of src.matchAll(/\bconst ([A-Z_][A-Z0-9_]*)\s*=\s*'([a-z0-9_]+)'/g)) consts.set(m[1], m[2]);
      for (const m of src.matchAll(/\b(?:setEntry|setPos)\(\s*(?:'([a-z0-9_]+)'|([A-Z_][A-Z0-9_]*))\s*,\s*'([^'\n]+)'/g)) {
        const set = m[1] ?? consts.get(m[2]);
        if (!set) continue; // a set id the scan cannot resolve (a variable): the runtime warning covers it
        n++;
        if (!sets[set]) missing.push(`${p}: no set "${set}"`);
        else if (!sets[set].placements.some((r) => r.name === m[3])) missing.push(`${p}: set "${set}" has no row "${m[3]}"`);
      }
    }
    expect(n).toBeGreaterThan(0);
    expect(missing).toEqual([]);
  });

  it('BaseScene.setPos / spawnPos return the data row, or warn once and give the origin', () => {
    const proto = BaseScene.prototype as unknown as {
      setPos(this: unknown, set: string, name: string): number[];
      spawnPos(this: unknown, name?: string): number[];
      setEntry: unknown;
      setPlacements: unknown;
    };
    const self = {
      id: 'probe',
      def: { spawns: { default: { pos: [1, 0, 2] } } },
      ctx: { data: { sets: { sets: { s: { placements: [{ asset: 'a', pos: [3, 4, 5], name: 'radio' }] } } } } },
      setEntry: proto.setEntry,
      setPlacements: proto.setPlacements,
    };
    expect(proto.setPos.call(self, 's', 'radio')).toEqual([3, 4, 5]);
    expect(proto.spawnPos.call(self)).toEqual([1, 0, 2]);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect(proto.setPos.call(self, 's', 'gone')).toEqual([0, 0, 0]);
      expect(proto.spawnPos.call(self, 'nowhere')).toEqual([0, 0, 0]);
      expect(warn).toHaveBeenCalledTimes(2);
    } finally {
      warn.mockRestore();
    }
  });
});

describe('cast table and character fill rigs (scenes.json cast, characterLights)', () => {
  const rig = { fill: [0.28, 0.21, 0.14], dir: [0.3, 0.45, 1], wrap: 0.45, body: 0.45, faceFrom: 1.3, faceFull: 1.42 } as const;

  it('a well-formed rig and cast member validate', () => {
    const d = fresh();
    const s = d.scenes.scenes.test_room;
    s.marks = { ...(s.marks ?? {}), probe_mark: { pos: [0, 0, 0] } };
    s.characterLights = { adult: { ...rig, fill: [...rig.fill], dir: [...rig.dir], screen: { at: [0, 1.2, 0.12], color: [0.05, 0.06, 0.07], reach: 0.5 } } };
    s.cast = { figure: { model: 'model.figure', mark: 'probe_mark', light: 'adult', takes: { base: 'A_SuitedFigure_Idle', talk2: '' }, body: [0.23, 1.7], headHeight: 1.6, turn: 0.3, seed: 1, traits: ['glance'], screen: { gain: 0.5, tint: '#7c8284' }, note: 'n' } };
    expect(checkData(d, sceneModuleFiles()).errors.filter((e) => /cast|characterLight/.test(e))).toEqual([]);
  });

  it('rejects bad rigs and members with a reason', () => {
    const d = fresh();
    const s = d.scenes.scenes.test_room;
    s.characterLights = { bad: { fill: [-1, 0, 0], dir: [0, 0, 0], wrap: 2, body: 0.4, faceFrom: 1.5, faceFull: 1.4, colour: 1 } as never };
    s.cast = { who: { model: 'model.nope', mark: 'nowhere', light: 'none', takes: { base: 'Idle' }, body: [0, 1], turn: 3, screen: { gain: 2, tint: 'grey' } } as never };
    const errs = checkData(d, sceneModuleFiles()).errors.join('\n');
    for (const re of [/characterLight bad: unknown key "colour"/, /"fill" must be linear/, /"dir" must be a non-zero/, /"wrap" must be 0\.\.1/, /"faceFrom" < "faceFull"/, /cast who.*model/, /no mark "nowhere"/, /no characterLights rig "none"/, /takes\.base: "Idle" must be a take name/, /"body" must be/, /"turn" must be 0\.\.1/, /screen: "gain" must be 0\.\.1/, /"tint" must be #rrggbb/]) expect(errs).toMatch(re);
  });

  it('BaseScene.characterLight / castMember read the scene; unknown warns once', () => {
    const proto = BaseScene.prototype as unknown as { characterLight(this: unknown, n: string): { fill: number[] }; castMember(this: unknown, n: string): unknown; castIds(this: unknown): string[] };
    const self = { id: 'probe2', def: { characterLights: { kid: rig }, cast: { june: { model: 'model.june' }, milo: { model: 'model.milo' } } } };
    expect(proto.characterLight.call(self, 'kid')).toBe(rig);
    expect(proto.castMember.call(self, 'june')).toEqual({ model: 'model.june' });
    expect(proto.castIds.call(self)).toEqual(['june', 'milo']);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect(proto.characterLight.call(self, 'none').fill).toEqual([0, 0, 0]);
      expect(proto.castMember.call(self, 'nobody')).toBeUndefined();
      expect(warn).toHaveBeenCalledTimes(2);
    } finally {
      warn.mockRestore();
    }
  });

  it("1.4's family (PERSON_IDS) and 1.2's Okoye are cast rows on a mark, with a fill rig, a head height and a body box", () => {
    const data = readGameData() as GameData;
    for (const [sceneId, ids] of [['1_4', PERSON_IDS], ['1_2', ['okoye']]] as const) {
      const s = data.scenes.scenes[sceneId];
      for (const id of ids) {
        const c = s.cast?.[id];
        expect(c, `${sceneId} cast ${id}`).toBeDefined();
        expect(s.marks?.[c!.mark ?? ''], `${sceneId} cast ${id} mark`).toBeDefined();
        expect(s.characterLights?.[c!.light ?? id], `${sceneId} characterLights ${id}`).toBeDefined();
        if (sceneId === '1_4') {
          expect(c!.headHeight, `${id} headHeight`).toBeGreaterThan(0);
          expect(c!.body?.length, `${id} body`).toBe(2);
        }
      }
    }
    expect(data.scenes.scenes['1_4'].characterLights?.leah, "1.4's rig for Leah's body").toBeDefined();
  });
});
