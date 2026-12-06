/**
 * Per-scene tuning (scenes.json `tuning`, BaseScene.tuningValue, DT_SceneTuning): a scene's design
 * numbers live in data, are validated, and reach Unreal (tests/exportUnreal.test.ts covers the rows).
 */
import { describe, expect, it, vi } from 'vitest';
import { checkData, type GameData } from '../src/data/validate';
import { readGameData, sceneModuleFiles } from '../vite.config';
import { BaseScene, sceneTuningValue } from '../src/core/BaseScene';
import type { SceneDef } from '../src/data/schema';

const fresh = (): GameData => structuredClone(readGameData());

describe('scene tuning', () => {
  it('reads a bare number or { value }, in the units written; absent or not finite is undefined', () => {
    const def: Pick<SceneDef, 'tuning'> = { tuning: { countSeconds: 10, engageRadius: { value: 2.2, unit: 'm', note: 'June stops counting' } } };
    expect(sceneTuningValue(def, 'countSeconds')).toBe(10);
    expect(sceneTuningValue(def, 'engageRadius')).toBe(2.2);
    expect(sceneTuningValue(def, 'missing')).toBeUndefined();
    expect(sceneTuningValue(def, 'toString')).toBeUndefined(); // not an inherited key
    expect(sceneTuningValue({}, 'countSeconds')).toBeUndefined();
  });

  it('BaseScene.tuningValue: data wins over the fallback; a missing key warns once and uses the fallback', () => {
    const tuning = (BaseScene.prototype as unknown as { tuningValue(this: unknown, k: string, f: number): number }).tuningValue;
    const self = { id: 'probe_scene', def: { tuning: { patience: 3 } } };
    expect(tuning.call(self, 'patience', 9)).toBe(3);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect(tuning.call(self, 'absent', 1.5)).toBe(1.5);
      expect(tuning.call(self, 'absent', 1.5)).toBe(1.5);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0][0])).toMatch(/probe_scene.*no tuning "absent"/);
    } finally {
      warn.mockRestore();
    }
  });

  it('validation: camelCase keys, finite values, known units, whole counts, no unknown keys', () => {
    const d = fresh();
    d.scenes.scenes.test_room.tuning = {
      okValue: 1,
      okDef: { value: 2, unit: 'm', note: 'n' },
      Bad_key: 1,
      notFinite: Number.NaN,
      badUnit: { value: 1, unit: 'furlong' as never },
      halfCount: { value: 1.5, unit: 'count' },
      typo: { value: 1, nite: 'x' } as never,
    };
    const errors = checkData(d, sceneModuleFiles()).errors.join('\n');
    expect(errors).toMatch(/tuning Bad_key: tuning keys are camelCase/);
    expect(errors).toMatch(/tuning notFinite: must be a finite number/);
    expect(errors).toMatch(/tuning badUnit: "unit" must be one of/);
    expect(errors).toMatch(/tuning halfCount: a "count" is a whole number/);
    expect(errors).toMatch(/tuning typo.*nite.*did you mean "note"/);
    expect(errors).not.toMatch(/tuning okValue|tuning okDef/);
  });
});
