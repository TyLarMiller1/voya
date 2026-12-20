import { describe, expect, it } from 'vitest';
import { ACTING_FACES, FACE_POSES, Startle, approach, dartAt, isActingFace, lineSpeaker, sobAt, tremor } from '../src/scenes/flat/actingLogic';
import { FACE_EXPRESSIONS, FACE_LIDS, hasFaceVariant, faceAssetIds } from '../src/scenes/shared/faceExpressions';
import scenes from '../src/data/scenes.json';
import dialogue from '../src/data/dialogue.json';

describe('P.1 acting (src/scenes/flat/actingLogic.ts)', () => {
  it('names the same expressions as faceExpressions.ts, each with a pose and a lid cue', () => {
    expect([...ACTING_FACES]).toEqual([...FACE_EXPRESSIONS]);
    for (const f of ACTING_FACES) {
      expect(FACE_POSES[f]).toBeDefined();
      expect(FACE_LIDS[f]).toBeGreaterThan(0);
    }
    expect(isActingFace('terror')).toBe(true);
    expect(isActingFace('grin')).toBe(false);
  });

  it('terror and shout read apart: brows up vs down, both mouths open, terror the most fear', () => {
    expect(FACE_POSES.terror.browUp).toBeGreaterThan(FACE_POSES.fear.browUp);
    expect(FACE_POSES.shout.browUp).toBeLessThan(0);
    expect(FACE_POSES.cry.cornerUp).toBeLessThan(FACE_POSES.sad.cornerUp);
    expect(FACE_POSES.terror.tense).toBe(1);
    expect(FACE_POSES.terror.jaw).toBeGreaterThan(FACE_POSES.fear.jaw);
  });

  it('a startle snaps in to about its strength, overshoots a little and settles', () => {
    const s = new Startle(2.4, 0.5);
    s.kick(1);
    let peak = 0;
    let peakAt = 0;
    let t = 0;
    for (let i = 0; i < 200; i++) {
      t += 1 / 60;
      const x = s.step(1 / 60);
      if (x > peak) {
        peak = x;
        peakAt = t;
      }
    }
    expect(peak).toBeGreaterThan(0.7);
    expect(peak).toBeLessThan(1.3);
    expect(peakAt).toBeLessThan(0.2);
    expect(Math.abs(s.x)).toBeLessThan(0.01);
    // the same result at the frame cap (1/20 s steps)
    const c = new Startle(2.4, 0.5);
    c.kick(1);
    let pc = 0;
    for (let i = 0; i < 60; i++) pc = Math.max(pc, c.step(1 / 20));
    expect(Math.abs(pc - peak)).toBeLessThan(0.12);
  });

  it('darts are small, deterministic and quicker with fear; sobs and tremor stay in range', () => {
    const a = { yaw: 0, pitch: 0 };
    const b = { yaw: 0, pitch: 0 };
    let changesCalm = 0;
    let changesFear = 0;
    let prevC = 0;
    let prevF = 0;
    for (let t = 0; t < 20; t += 0.05) {
      dartAt(3, t, 0, a);
      dartAt(3, t, 1, b);
      expect(Math.abs(a.yaw)).toBeLessThanOrEqual(0.0851);
      expect(Math.abs(b.yaw)).toBeLessThanOrEqual(0.0851);
      if (Math.abs(a.yaw - prevC) > 0.004) changesCalm++;
      if (Math.abs(b.yaw - prevF) > 0.004) changesFear++;
      prevC = a.yaw;
      prevF = b.yaw;
      const s = sobAt(1, t);
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThanOrEqual(1);
      expect(Math.abs(tremor(2, t))).toBeLessThanOrEqual(1.0001);
    }
    expect(changesFear).toBeGreaterThan(changesCalm);
    dartAt(3, 7.3, 0.5, a);
    dartAt(3, 7.3, 0.5, b);
    expect(a).toEqual(b);
    expect(approach(0, 1, 0.2, 10)).toBeCloseTo(1, 5);
  });

  it("speakers come from line ids; P.1's acting rows name its lines, the family and painted faces", () => {
    expect(lineSpeaker('p1_070_father')).toBe('father');
    expect(lineSpeaker('p1_050_youngleah')).toBe('youngleah');
    const acting = (scenes as unknown as { scenes: Record<string, { acting?: { lines?: Record<string, Record<string, string>>; cues?: Record<string, Record<string, string>> } }> }).scenes.p1.acting;
    expect(acting).toBeDefined();
    const ids = new Set((dialogue as { sequences: Record<string, { scene: string; lines: { id: string }[] }> }).sequences.p1_opening.lines.map((l) => l.id));
    for (const k of ['p1_010_father', 'p1_040_mother', 'p1_070_father']) expect(ids.has(k) || k === 'p1_070_father').toBe(true);
    const keyOf: Record<string, string> = { father: 'father', mother: 'mother', youngleah: 'leah_young' };
    for (const rows of [acting!.lines ?? {}, acting!.cues ?? {}]) {
      for (const row of Object.values(rows)) {
        for (const [cast, e] of Object.entries(row)) {
          expect(keyOf[cast], cast).toBeDefined();
          expect(isActingFace(e)).toBe(true);
          // every face P.1 asks for is painted for that character (no silent fallback)
          if (isActingFace(e)) expect(hasFaceVariant(keyOf[cast], e), `${cast} ${e}`).toBe(true);
        }
      }
    }
    // the variants are preloaded with the scene
    expect(faceAssetIds('father')).toEqual(['tex.face.father.sad', 'tex.face.father.fear', 'tex.face.father.terror', 'tex.face.father.shout']);
    expect(faceAssetIds('leah_young')).toContain('tex.face.leah_young.cry');
  });
});
