import { describe, expect, it } from 'vitest';
import { SuitOverlay } from '../src/suit/SuitOverlay';
import type { GameContext } from '../src/core/Game';
import type { GameScene } from '../src/core/BaseScene';
import { FlickerClock, SUIT, SuitRandom, firstLightBoost, flickerShape, humThreatGain, powerOnCurve, powerOnLength, seedOf, shiftShape, suitLook, suitThreat } from '../src/suit/suitLogic';
import { threatDb } from '../src/audio/threatCurve';
import { checkData } from '../src/data/validate';
import { readGameData, sceneModuleFiles } from '../vite.config';
import { postFragment } from '../src/rendering/postShader';

/** Leah's suit overlay (src/suit): its pure rules. */
describe('suit overlay logic', () => {
  it('threat follows the eaters own loudness curve: 0 far away, rising monotonically to 1 at 1 m', () => {
    expect(suitThreat(Infinity)).toBe(0);
    expect(suitThreat(20)).toBe(0);
    expect(suitThreat(1)).toBeCloseTo(1, 6);
    let last = 0;
    for (let d = 12; d >= 1; d -= 0.25) {
      const k = suitThreat(d);
      expect(k).toBeGreaterThanOrEqual(last - 1e-9);
      last = k;
    }
    // where the static surfaces (8 m) the suit already feels it; at 4 m it is well up
    expect(suitThreat(8)).toBeGreaterThan(0);
    expect(suitThreat(4)).toBeGreaterThan(0.5);
    expect(threatDb(4)).toBeLessThan(threatDb(2));
  });

  it('the hum rises humThreatDb at full threat, nothing with none', () => {
    expect(humThreatGain(0)).toBe(1);
    expect(20 * Math.log10(humThreatGain(1))).toBeCloseTo(SUIT.humThreatDb, 6);
  });

  it('the box rises when she looks down and sinks when she looks up', () => {
    expect(suitLook(0)).toBeCloseTo(0, 9);
    expect(suitLook(-SUIT.lookPitch)).toBe(1);
    expect(suitLook(SUIT.lookPitch * 2)).toBe(-1);
  });

  it('random flickers are seeded by the scene, never in the grace period, never closer than the minimum gap', () => {
    const times = (seed: number, perMin: number) => {
      const c = new FlickerClock(new SuitRandom(seed));
      c.reset(0, perMin);
      const out: number[] = [];
      for (let t = 0; t < 600; t += 1 / 60) if (c.due(t)) out.push(t);
      return out;
    };
    const a = times(seedOf('1_3'), 6);
    expect(a).toEqual(times(seedOf('1_3'), 6));
    expect(a).not.toEqual(times(seedOf('2_1'), 6));
    expect(a[0]).toBeGreaterThanOrEqual(SUIT.flickerGrace);
    for (let i = 1; i < a.length; i++) expect(a[i] - a[i - 1]).toBeGreaterThanOrEqual(SUIT.flickerMinGap - 1 / 60);
    // about the asked rate (6 a minute over 10 minutes: 60, within a wide margin)
    expect(a.length).toBeGreaterThan(35);
    expect(a.length).toBeLessThan(90);
    expect(times(1, 0)).toEqual([]);
  });

  it('a flicker stutters and dies; REDUCE FLASHING keeps a third of the jolt and no deep drop-out', () => {
    const out = new Float32Array(1);
    let maxJ = 0, minL = 1, maxJc = 0, minLc = 1;
    for (let u = 0; u <= 1; u += 0.001) {
      maxJ = Math.max(maxJ, flickerShape(u, 3, false, out));
      minL = Math.min(minL, out[0]);
      maxJc = Math.max(maxJc, flickerShape(u, 3, true, out));
      minLc = Math.min(minLc, out[0]);
    }
    expect(maxJ).toBeGreaterThan(0.8);
    expect(minL).toBeLessThan(0.3);
    expect(maxJc).toBeLessThanOrEqual(SUIT.calmJolt + 1e-6);
    expect(minLc).toBeGreaterThanOrEqual(1 - SUIT.calmDrop - 1e-6);
    expect(flickerShape(1, 3, false, out)).toBe(0);
    expect(out[0]).toBe(1);
  });

  it('power on opens from a line; an auto switch-on stutters first', () => {
    expect(powerOnCurve(0, false)).toBe(0);
    expect(powerOnCurve(SUIT.powerOn, false)).toBeCloseTo(1, 6);
    expect(powerOnCurve(0.1, true)).toBe(0);
    expect(powerOnCurve(0.22, true)).toBeGreaterThan(0.3);
    expect(powerOnCurve(0.4, true)).toBeLessThan(0.05);
    expect(powerOnLength(true)).toBeCloseTo(SUIT.powerOn + SUIT.autoStutter, 6);
    expect(powerOnCurve(powerOnLength(true), true)).toBeCloseTo(1, 6);
  });

  it('forceShift eases in and out', () => {
    expect(shiftShape(0)).toBe(0);
    expect(shiftShape(0.5)).toBe(1);
    expect(shiftShape(1)).toBe(0);
  });
});

describe('suit data', () => {
  it('scenes.json suit: strength 0..1, flicker 0..60 a minute, booleans; the "suit" action and cutscene event need "on"', () => {
    const d = structuredClone(readGameData());
    d.scenes.scenes.test_room.suit = { strength: 2, flicker: 99, toggle: 'yes' as never, colour: 1 } as never;
    d.scenes.scenes.test_room.triggers!.push({ id: 'suitBad', shape: 'timer', after: 1, actions: [{ do: 'suit' } as never] });
    const text = checkData(d, sceneModuleFiles()).errors.join('\n');
    expect(text).toMatch(/suit.*strength/);
    expect(text).toMatch(/suit.*flicker/);
    expect(text).toMatch(/suit.*toggle/);
    expect(text).toMatch(/colour/);
    expect(text).toMatch(/"suit" needs "on"/);
  });

  it('the overlay is drawn over the developed picture, under the grain, static and fade, only when on', () => {
    const src = postFragment;
    expect(src).toMatch(/uniform float uSuit;/);
    expect(src).toMatch(/if \(uSuit > 0\.0\) c0 = suitBand\(c0, suv \* SUIT_GRID\);/);
    // part of the picture: before the film grain, the suit static, the vignette and the fade
    const at = src.indexOf('c0 = suitBand(c0');
    for (const later of ['float grain =', 'if (stc > 0.0)', 'uVignette * S', 'mix(c, uFadeColor, uFade)']) expect(at, later).toBeLessThan(src.indexOf(later));
    // and in the probe picture too (the smoke's pixel checks read it there)
    expect(src).toMatch(/if \(uSuit > 0\.0\) p = suitBand\(p, uv \* SUIT_GRID\);/);
  });
});

describe('SuitOverlay: a scene row before enter(), and an instant switch-on for restores', () => {
  function overlay() {
    const played: string[] = [];
    const power: { on: boolean; auto: boolean }[] = [];
    const ctx = {
      audio: { play: (id: string) => (played.push(id), null) },
      events: { emit: (name: string, e: { on: boolean; auto: boolean }) => name === 'suit:power' && power.push(e) },
      renderer: { setSuit: () => {} },
    } as unknown as GameContext;
    const s = new SuitOverlay();
    s.init(ctx);
    return { s, played, power };
  }
  const scene = (suit: unknown) => ({ id: '1_3', def: { suit } }) as unknown as GameScene;

  it("prepareScene applies the scene's row; a switchOn({ instant }) in enter() after it stands at full power, silent", () => {
    const { s, played, power } = overlay();
    s.prepareScene(scene({ on: false, strength: 0.35, flicker: 0.8 }));
    expect(s.isOn).toBe(false);
    expect(s.strengthNow).toBe(0.35);
    // the scene's enter() on a checkpoint: already on
    s.switchOn({ instant: true });
    expect(s.isOn).toBe(true);
    expect(s.powerNow).toBe(1);
    expect(played).toEqual([]); // no sfx.suit.on (its caption with it)
    expect(power).toEqual([{ on: true, auto: false }]);
    expect(s.strengthNow).toBe(0.35);
    // and no system hook after enter() puts it back off (SuitOverlay has no onSceneEnter)
    expect((s as unknown as { onSceneEnter?: unknown }).onSceneEnter).toBeUndefined();
  });

  it('a normal switch-on still powers up over time with its sound; an auto one says so', () => {
    const { s, played, power } = overlay();
    s.prepareScene(scene({ on: false, strength: 0.5 }));
    s.switchOn({ auto: true });
    expect(s.powerNow).toBe(0);
    expect(played).toEqual(['sfx.suit.on']);
    expect(power).toEqual([{ on: true, auto: true }]);
  });

  it('first light: a switch-on comes up at firstLightLevel and settles to the strength; an instant one does not', () => {
    expect(firstLightBoost(-0.1)).toBe(1);
    expect(firstLightBoost(0)).toBe(1);
    expect(firstLightBoost(SUIT.firstLight * 0.5)).toBeGreaterThan(0);
    expect(firstLightBoost(SUIT.firstLight * 0.5)).toBeLessThan(1);
    expect(firstLightBoost(SUIT.firstLight)).toBe(0);
    const run = (instant: boolean) => {
      const { s } = overlay();
      const cam = {};
      const ctx = { state: 'playing', settings: { get: () => false }, activeCamera: cam, player: { camera: cam, pitch: 0 }, input: { wasPressed: () => false }, audio: { play: () => null }, renderer: { setSuit: () => {} } } as unknown as GameContext;
      s.prepareScene(scene({ on: false, strength: 0.35 }));
      s.switchOn({ instant });
      const at: number[] = [];
      for (let f = 0; f < 60 * 5; f++) {
        s.update(1 / 60, ctx);
        if (f === Math.round(60 * (powerOnLength(false) + 0.2))) at.push(s.level);
        if (f === 60 * 5 - 1) at.push(s.level);
      }
      return at;
    };
    const [bright, rest] = run(false);
    expect(bright).toBeGreaterThan(SUIT.firstLightLevel * 0.8);
    expect(rest).toBeCloseTo(0.35 * 0.85, 3);
    const [i0, i1] = run(true);
    expect(i0).toBeCloseTo(0.35 * 0.85, 3);
    expect(i1).toBeCloseTo(0.35 * 0.85, 3);
  });
});
