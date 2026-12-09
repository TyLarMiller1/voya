import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { FollowerSteps, SCARE_DEFAULTS, screenFlashHold, calmLevel, cutoutLevel, flickerLevel, looksAt, mirrorPoint, patternLevel, pathLength, pointOnPath, projectOnPath } from '../src/scares/scareLogic';
import { JUMP_LOW_HOLD, ScareSystem, scareFlag } from '../src/scares/ScareSystem';
import { EventBus } from '../src/core/EventBus';
import type { GameEvents } from '../src/core/events';
import { Flags } from '../src/core/Flags';
import type { GameContext } from '../src/core/Game';
import type { GameScene } from '../src/core/BaseScene';
import { MAX_JUMP_SCARES, SCARE_KINDS, checkData } from '../src/data/validate';
import { readGameData, sceneModuleFiles } from '../vite.config';
import type { ScaresData } from '../src/data/schema';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

describe('scare library logic', () => {
  it('staticCutout: dead for `seconds`, a blip, nothing, then it swells back by seconds + back', () => {
    expect(cutoutLevel(0, 2, 1)).toBe(0);
    expect(cutoutLevel(1.99, 2, 1)).toBe(0);
    expect(cutoutLevel(2.04, 2, 1)).toBe(0.5);
    expect(cutoutLevel(2.15, 2, 1)).toBe(0);
    expect(cutoutLevel(2.6, 2, 1)).toBeGreaterThan(0);
    expect(cutoutLevel(2.6, 2, 1)).toBeLessThan(1);
    expect(cutoutLevel(3, 2, 1)).toBe(1);
    expect(cutoutLevel(2, 2, 0)).toBe(1);
  });

  it('flicker: light-style letters (a dark, m normal, z a surge) at `rate` steps a second, -1 past the end', () => {
    expect(patternLevel('a'.charCodeAt(0))).toBe(0);
    expect(patternLevel('m'.charCodeAt(0))).toBe(1);
    expect(patternLevel('z'.charCodeAt(0))).toBeGreaterThan(2);
    expect(flickerLevel('ma', 10, 0.05)).toBe(1);
    expect(flickerLevel('ma', 10, 0.15)).toBe(0);
    expect(flickerLevel('ma', 10, 0.2)).toBe(-1);
    // the default pattern has deaths and a surge
    const p = SCARE_DEFAULTS.flicker.pattern;
    expect(p).toMatch(/a/);
    expect(p).toMatch(/z/);
  });

  it('REDUCE FLASHING: the level eases at most `rate` per second and stays within 0.4..1.25', () => {
    let k = 1;
    for (let i = 0; i < 60; i++) k = calmLevel(k, 0, 1 / 60);
    expect(k).toBeCloseTo(0.4, 6);
    k = calmLevel(1, 0, 1 / 60);
    expect(1 - k).toBeCloseTo(5 / 60, 6);
    for (let i = 0; i < 60; i++) k = calmLevel(k, 2.1, 1 / 60);
    expect(k).toBeCloseTo(1.25, 6);
  });

  it('paths: length, projection and the point behind her', () => {
    const pts = [v(0, 0, 0), v(0, 0, -4), v(3, 0, -4)];
    expect(pathLength(pts)).toBeCloseTo(7, 6);
    expect(projectOnPath(pts, v(0.5, 0, -2))).toBeCloseTo(2, 6);
    expect(projectOnPath(pts, v(2, 0, -4.4))).toBeCloseTo(6, 6);
    const o = new THREE.Vector3();
    expect(pointOnPath(pts, 5, o).toArray()).toEqual([1, 0, -4]);
    expect(pointOnPath(pts, -1, o).toArray()).toEqual([0, 0, 0]);
    expect(pointOnPath(pts, 99, o).toArray()).toEqual([3, 0, -4]);
  });

  it('reflection: mirror across the glass, and "looking at it" needs her in front, in range and in the cone', () => {
    const c = v(0, 1.5, 0), n = v(0, 0, 1);
    expect(mirrorPoint(v(1, 0, 2), c, n, new THREE.Vector3()).toArray()).toEqual([1, 0, -2]);
    const fwd = v(0, 0, -1);
    expect(looksAt(v(0, 1.5, 2), fwd, c, n, 20, 4)).toBe(true);
    expect(looksAt(v(0, 1.5, 5), fwd, c, n, 20, 4)).toBe(false); // too far
    expect(looksAt(v(0, 1.5, -2), v(0, 0, 1), c, n, 20, 4)).toBe(false); // behind the glass
    expect(looksAt(v(0, 1.5, 2), v(1, 0, 0), c, n, 20, 4)).toBe(false); // looking away
  });

  it('footsteps keep time `lag` after hers, take `after` more when she stops, then stop; her next step starts them again', () => {
    const f = new FollowerSteps(0.14, 1);
    const steps: number[] = [];
    const tick = (t: number) => {
      while (f.due(t)) steps.push(+t.toFixed(3));
    };
    let t = 0;
    for (let i = 0; i < 6; i++) {
      f.hers(i * 0.55);
      for (; t < i * 0.55 + 0.55; t += 0.01) tick(t);
    }
    expect(steps.length).toBe(6);
    expect(steps[0]).toBeGreaterThanOrEqual(0.14 - 1e-9);
    expect(steps[0]).toBeLessThan(0.16);
    // she stopped at 2.75: one more step, then nothing
    for (; t < 6; t += 0.01) tick(t);
    expect(steps.length).toBe(7);
    expect(f.stopped).toBe(true);
    expect(f.count).toBe(7);
    f.hers(6);
    expect(f.stopped).toBe(false);
    for (; t < 6.3; t += 0.01) tick(t);
    expect(steps.length).toBe(8);
  });
});

describe('scares.json validation', () => {
  const fresh = () => structuredClone(readGameData());

  it('the shipped scares are valid, every kind is demonstrated in the test room', () => {
    const d = fresh();
    expect(checkData(d, sceneModuleFiles()).errors).toEqual([]);
    const kinds = new Set(Object.values(d.scares!.scares).filter((s) => s.scene === 'test_room').map((s) => s.kind));
    for (const k of SCARE_KINDS) expect(kinds.has(k), k).toBe(true);
  });

  it('unknown kinds, keys, scenes, ranges and sounds fail; a "scare" action must name a scare of its scene', () => {
    const d = fresh();
    d.scares!.scares.bad1 = { kind: 'boo', scene: 'test_room' } as never;
    d.scares!.scares.bad2 = { kind: 'flicker', scene: 'nowhere', target: 'x', rate: 500, colour: 'red' } as never;
    d.scares!.scares.bad3 = { kind: 'windowSlam', scene: 'test_room', sound: 'model.figure' } as never;
    d.scares!.scares.p1scare = { kind: 'staticCutout', scene: 'p1' };
    d.scenes.scenes.test_room.triggers!.push({ id: 'wrongScene', shape: 'timer', after: 1, actions: [{ do: 'scare', id: 'p1scare' }] });
    const text = checkData(d, sceneModuleFiles()).errors.join('\n');
    expect(text).toMatch(/scare bad1: unknown kind "boo"/);
    expect(text).toMatch(/scare bad2: unknown scene "nowhere"/);
    expect(text).toMatch(/scare bad2.*"rate"/);
    expect(text).toMatch(/colour/);
    expect(text).toMatch(/scare bad3: needs a "target"/);
    expect(text).toMatch(/scare bad3: "sound" must be an audio asset id/);
    expect(text).toMatch(/scare "p1scare" belongs to scene p1, not test_room/);
  });

  it(`the demo has at most ${MAX_JUMP_SCARES} jump scares (test-room demos do not count)`, () => {
    const d = fresh();
    // count from none: the story's own jump scares (1.7's window slam, ...) are set aside
    for (const [k, v] of Object.entries(d.scares!.scares)) if (v.jump && v.scene !== 'test_room') delete d.scares!.scares[k];
    const story = d.scenes.order.filter((s) => s !== 'end').slice(0, MAX_JUMP_SCARES + 1);
    story.forEach((s, i) => (d.scares!.scares[`j${i}`] = { kind: 'staticCutout', scene: s, jump: true }));
    expect(checkData(d, sceneModuleFiles()).errors.join('\n')).toMatch(/jump scares/);
    delete d.scares!.scares[`j${MAX_JUMP_SCARES}`];
    expect(checkData(d, sceneModuleFiles()).errors.join('\n')).not.toMatch(/jump scares/);
  });
});

describe('screenFlash (Act 2: a picture held on a screen for a beat)', () => {
  it('screenFlashHold: the authored cut, or with REDUCE FLASHING a longer and dimmer one (never shorter)', () => {
    expect(screenFlashHold(0.07, 0.3, 0.4, false)).toEqual({ seconds: 0.07, level: 1 });
    expect(screenFlashHold(0.07, 0.3, 0.4, true)).toEqual({ seconds: 0.3, level: 0.4 });
    expect(screenFlashHold(0.5, 0.2, 1.5, true)).toEqual({ seconds: 0.5, level: 1 });
  });

  function screen(calm: boolean) {
    const data: ScaresData = { version: 1, scares: { f: { kind: 'screenFlash', scene: 'test_room', target: 'scr', hold: 0.1, calmHold: 0.4, calmLevel: 0.5, sound: 'sfx.x' } } };
    const r = rig(data);
    (r.ctx.settings as unknown as { get: () => boolean }).get = () => calm;
    const image = new THREE.Mesh();
    image.visible = false;
    const glass = new THREE.Mesh();
    const material = new THREE.MeshLambertMaterial();
    material.emissiveIntensity = 0.8;
    r.sys.target('scr', { image, hide: [glass], materials: [material] });
    return { ...r, image, glass, material };
  }

  it('cuts the picture in for `hold` s in place of the screen, with its sound, then puts the screen back', async () => {
    const { sys, ctx, image, glass, material } = screen(false);
    const p = sys.play('f');
    expect(image.visible).toBe(true);
    expect(glass.visible).toBe(false);
    expect(material.emissiveIntensity).toBeCloseTo(0.8);
    expect(ctx.audio.play).toHaveBeenCalledWith('sfx.x', expect.objectContaining({ volume: 1 }));
    sys.update(0.05);
    expect(image.visible).toBe(true);
    for (let i = 0; i < 6; i++) sys.update(1 / 60);
    expect(await p).toBe(true);
    expect(image.visible).toBe(false);
    expect(glass.visible).toBe(true);
    expect(material.emissiveIntensity).toBeCloseTo(0.8);
  });

  it('REDUCE FLASHING: held longer at calmLevel, then the material is back at its own brightness', async () => {
    const { sys, image, material } = screen(true);
    const p = sys.play('f');
    expect(material.emissiveIntensity).toBeCloseTo(0.4);
    for (let i = 0; i < 12; i++) sys.update(1 / 60);
    expect(image.visible).toBe(true);
    for (let i = 0; i < 20; i++) sys.update(1 / 60);
    expect(await p).toBe(true);
    expect(image.visible).toBe(false);
    expect(material.emissiveIntensity).toBeCloseTo(0.8);
  });

  it("Act 2's screen beats are dread (no jump), and the demo keeps its four jumps", () => {
    const d = readGameData();
    for (const id of ['2_1_rep_face', '2_2_frozen_frame']) {
      const s = d.scares!.scares[id];
      expect(s.kind).toBe('screenFlash');
      expect(s.jump).toBeFalsy();
    }
    const jumps = Object.entries(d.scares!.scares).filter(([, s]) => s.jump && d.scenes.order.includes(s.scene));
    expect(jumps.length).toBeLessThanOrEqual(MAX_JUMP_SCARES);
    // the face is a frame or a few (~0.1 s at most), the frozen frame a held beat
    expect((d.scares!.scares['2_1_rep_face'] as { hold: number }).hold).toBeLessThanOrEqual(0.1);
    const fr = d.scares!.scares['2_2_frozen_frame'] as { hold: number };
    expect(fr.hold).toBeGreaterThanOrEqual(0.4);
    expect(fr.hold).toBeLessThanOrEqual(0.6);
  });
});

/** A context with just what a staticCutout touches, to test ScareSystem's own rules. */
function rig(scares: ScaresData, sceneId = 'test_room') {
  const events = new EventBus<GameEvents>();
  const flags = new Flags(events);
  const calls: string[] = [];
  const ctx = {
    events,
    flags,
    data: { scares, scenes: { scenes: { [sceneId]: {} } } },
    scenes: { current: { id: sceneId, scene: new THREE.Scene() } },
    suit: { setCut: (k: number) => calls.push(`suit ${k}`), flicker: vi.fn(), setThreat: vi.fn() },
    audio: {
      setStaticCut: (k: number) => calls.push(`threat ${k}`),
      setBedCut: vi.fn(),
      caption: vi.fn(() => null),
      play: vi.fn(() => null),
    },
    renderer: { setStaticCut: vi.fn(), setStatic: vi.fn() },
    settings: { get: () => false },
    hud: {
      captionLow: false,
      setCaptionLow(on: boolean) {
        this.captionLow = on;
      },
    },
  } as unknown as GameContext;
  const sys = new ScareSystem();
  sys.init(ctx);
  sys.prepareScene({ id: sceneId } as GameScene);
  return { sys, ctx, calls, events, flags };
}

describe('ScareSystem', () => {
  const data: ScaresData = { version: 1, scares: { cut: { kind: 'staticCutout', scene: 'test_room', seconds: 1, back: 0.5 }, visit: { kind: 'staticCutout', scene: 'test_room', once: 'visit', seconds: 0.5, back: 0 } } };

  it('plays on scare:play, runs on game time, resolves true at its end and puts everything back', async () => {
    const { sys, calls, events } = rig(data);
    const started = vi.fn(), ended = vi.fn();
    events.on('scare:start', started);
    events.on('scare:end', ended);
    const p = sys.play('cut');
    expect(started).toHaveBeenCalledWith({ id: 'cut', kind: 'staticCutout', jump: false });
    expect(calls).toContain('suit 0');
    expect(calls).toContain('threat 0');
    for (let i = 0; i < 120; i++) sys.update(1 / 60);
    expect(await p).toBe(true);
    expect(calls[calls.length - 1]).toBe('threat 1');
    expect(ended).toHaveBeenCalledWith({ id: 'cut', kind: 'staticCutout', completed: true });
  });

  it('once per save: the flag scare.<id> is set when it starts (saved with the flags), so a restore never replays it', async () => {
    const { sys, flags } = rig(data);
    void sys.play('cut');
    expect(flags.get(scareFlag('cut'))).toBe(true);
    for (let i = 0; i < 120; i++) sys.update(1 / 60);
    expect(await sys.play('cut')).toBe(false);
    // a checkpoint restore loads the saved flags: still played
    const saved = flags.toJSON();
    const b = rig(data);
    b.flags.load(saved);
    expect(b.sys.played('cut')).toBe(true);
    expect(await b.sys.play('cut')).toBe(false);
  });

  it('once per visit: plays again after the scene is re-entered, and sets no flag', async () => {
    const { sys, flags } = rig(data);
    void sys.play('visit');
    for (let i = 0; i < 60; i++) sys.update(1 / 60);
    expect(await sys.play('visit')).toBe(false);
    expect(flags.get(scareFlag('visit'))).toBeUndefined();
    sys.onSceneExit();
    sys.prepareScene({ id: 'test_room' } as GameScene);
    const p = sys.play('visit');
    for (let i = 0; i < 60; i++) sys.update(1 / 60);
    expect(await p).toBe(true);
  });

  it("a scene exit cuts it short (false) and restores; another scene's scare or an unknown id is refused", async () => {
    const { sys, calls } = rig(data);
    const p = sys.play('cut');
    sys.update(0.1);
    sys.onSceneExit();
    expect(await p).toBe(false);
    expect(calls[calls.length - 1]).toBe('threat 1');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const other = rig({ version: 1, scares: { x: { kind: 'staticCutout', scene: 'p1' } } });
    expect(await other.sys.play('x')).toBe(false);
    expect(await other.sys.play('nope')).toBe(false);
    warn.mockRestore();
  });

  it('a jump scare plays the sting on the scare bus; a target that is not registered refuses it', async () => {
    const jump: ScaresData = { version: 1, scares: { j: { kind: 'windowSlam', scene: 'test_room', target: 'win', jump: true }, f: { kind: 'flicker', scene: 'test_room', target: 'nobody' } } };
    const { sys, ctx } = rig(jump);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await sys.play('f')).toBe(false);
    warn.mockRestore();
    const pane = new THREE.Object3D();
    const figure = new THREE.Object3D();
    figure.position.set(0, 0, 1);
    sys.target('win', { pane, figure });
    void sys.play('j');
    expect(ctx.audio.play).toHaveBeenCalledWith('sfx.scare.sting', { scare: true });
    expect(figure.visible).toBe(true);
    for (let i = 0; i < 180; i++) sys.update(1 / 60);
    expect(figure.visible).toBe(false);
    expect(pane.position.length()).toBeLessThan(1e-9);
  });

  it("a jump puts the caption band low from its hit until JUMP_LOW_HOLD s after it ends (FEEL p4r3 #3); a band a scene set low stays the scene's", async () => {
    const jump: ScaresData = { version: 1, scares: { j: { kind: 'windowSlam', scene: 'test_room', target: 'win', jump: true, hold: 0.5 }, k: { kind: 'windowSlam', scene: 'test_room', target: 'win', jump: true, hold: 0.5 } } };
    const { sys, ctx } = rig(jump);
    sys.target('win', { pane: new THREE.Object3D(), figure: new THREE.Object3D() });
    const p = sys.play('j');
    expect(ctx.hud.captionLow).toBe(true);
    let t = 0;
    while (sys.isRunning('j') && t < 5) {
      sys.update(1 / 60);
      t += 1 / 60;
    }
    expect(await p).toBe(true);
    expect(ctx.hud.captionLow).toBe(true);
    for (let i = 0; i < Math.round((JUMP_LOW_HOLD - 0.1) * 60); i++) sys.update(1 / 60);
    expect(ctx.hud.captionLow).toBe(true);
    for (let i = 0; i < 12; i++) sys.update(1 / 60);
    expect(ctx.hud.captionLow).toBe(false);
    // the scene had it low already: left low
    ctx.hud.setCaptionLow(true);
    void sys.play('k');
    for (let i = 0; i < Math.round((JUMP_LOW_HOLD + 3) * 60); i++) sys.update(1 / 60);
    expect(ctx.hud.captionLow).toBe(true);
  });
});
