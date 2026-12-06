import { describe, expect, it } from 'vitest';
import { convertAll } from '../tools/export-unreal/convert.mjs';
import dialogue from '../src/data/dialogue.json';
import subtitles from '../src/data/subtitles.json';
import objectives from '../src/data/objectives.json';
import scenes from '../src/data/scenes.json';
import cutscenes from '../src/data/cutscenes.json';
import tuning from '../src/data/tuning.json';

/**
 * ENG r1 #8: an emit payload's world position must reach Unreal converted (cm, Z-up, X
 * forward). convertPayload converts `pos` / `offset`; a position under any other key
 * (1.1b's memory spots used `look`) went through raw. No 3-number array may survive in
 * the Actions / OnExit / Payload columns of any table.
 */
const vec3 = (v: unknown): v is number[] => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number');

function rawVec3s(v: unknown, path: string, out: string[]): void {
  if (vec3(v)) out.push(path);
  else if (Array.isArray(v)) v.forEach((x, i) => rawVec3s(x, `${path}[${i}]`, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) rawVec3s(x, `${path}.${k}`, out);
}

describe('export-unreal: payload positions', () => {
  it('leaves no raw [x, y, z] in any action or payload column', () => {
    const tables = convertAll({ dialogue, subtitles, objectives, scenes, cutscenes, tuning } as never) as Record<string, Record<string, unknown>[]>;
    const raw: string[] = [];
    for (const [name, rows] of Object.entries(tables)) {
      if (!Array.isArray(rows)) continue;
      rows.forEach((row, i) => {
        for (const col of ['Actions', 'OnExit', 'Payload', 'OnAnswer', 'OnMissed', 'OnEnd']) {
          const cell = row[col];
          if (typeof cell !== 'string' || !cell) continue;
          rawVec3s(JSON.parse(cell), `${name}[${i}].${col}`, raw);
        }
      });
    }
    expect(raw).toEqual([]);
  });

  it("converts 1.1b's memory-spot positions", () => {
    const tables = convertAll({ dialogue, subtitles, objectives, scenes, cutscenes, tuning } as never) as Record<string, Record<string, unknown>[]>;
    const row = tables.DT_Triggers.find((r) => r.Id === '1_1b_spot_billboard');
    expect(row).toBeTruthy();
    const payload = JSON.parse(row!.Actions as string)[0].payload;
    // (0, 6.35, -58) m in three.js -> X 5800, Y 0, Z 635 cm
    expect(payload.Location).toEqual({ X: 5800, Y: 0, Z: 635 });
    expect(payload.look).toBeUndefined();
  });
});
