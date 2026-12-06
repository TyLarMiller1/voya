import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { createStaticMaterial, prepareLoadedModel, setFigureGlow, setStaticGain, staticGainOf } from '../src/assets/placeholderModels';
import { SPEECH, SpeechFlap } from '../src/assets/modelAnimation';
import { createPS1Material } from '../src/rendering/ps1Material';
import { applyLook } from '../src/player/PlayerController';
import { parseSave } from '../src/save/SaveSystem';

/** A static material's refresh (tickStatic, ~15 Hz on wall time), as the renderer would call it. */
function refresh(m: THREE.Material, at: number): void {
  vi.spyOn(performance, 'now').mockReturnValue(at * 1000);
  (m.onBeforeRender as unknown as () => void)();
}

afterEach(() => vi.restoreAllMocks());

describe('live screens keep the gain a scene sets (ENG r1 #1: the 15 Hz strobe)', () => {
  it('setStaticGain survives every static refresh: brightness = flicker x gain, never the base again', () => {
    const m = createStaticMaterial('#ffffff', 0.45);
    setStaticGain(m, 1.5);
    expect(staticGainOf(m)).toBe(1.5);
    for (let i = 1; i <= 12; i++) {
      refresh(m, 1000 + i / 10);
      const k = m.emissiveIntensity / 1.5;
      // the tube's own flicker (0.82..1.07), around the scene's gain, never snapping back to 0.45
      expect(k).toBeGreaterThan(0.8);
      expect(k).toBeLessThan(1.08);
    }
    m.dispose();
  });

  it('the gain applies at once, and a static material records its rect and tint for liveScreen', () => {
    const m = createStaticMaterial('#e8eef0', 1, [0.5, 0, 1, 0.5]);
    setStaticGain(m, 0.2);
    expect(m.emissiveIntensity).toBeLessThan(0.25);
    expect(m.userData.staticRect).toEqual([0.5, 0, 1, 0.5]);
    expect(m.userData.staticTint).toBe('#e8eef0');
    m.dispose();
  });
});

/** A loaded-model stand-in: a baked figure body and a UCX hull. */
function fakeModel(): THREE.Group {
  const root = new THREE.Group();
  const bg = new THREE.BoxGeometry(0.4, 1.8, 0.2);
  bg.setAttribute('_ps1baked', new THREE.BufferAttribute(new Float32Array(bg.getAttribute('position').count * 3), 3));
  const body = new THREE.Mesh(bg, createPS1Material({ vertexColors: true }));
  body.name = 'SK_Figure';
  const hull = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.9, 0.3), createPS1Material());
  hull.name = 'UCX_SK_Figure_00';
  const socket = new THREE.Object3D();
  socket.name = 'SOCKET_Light';
  root.add(body, hull, socket);
  return root;
}

const bakeGain = (o: THREE.Object3D): number => ((o as THREE.Mesh).material as THREE.Material).userData.ps1BakeGain.value as number;

describe('loaded models', () => {
  it('UCX_ collision hulls are hidden once, on the cached original, so every clone inherits it (ENG r1 #2)', () => {
    const root = fakeModel();
    prepareLoadedModel(root);
    expect(root.getObjectByName('UCX_SK_Figure_00')!.visible).toBe(false);
    // sockets draw nothing and stay visible: scenes parent lights to them
    expect(root.getObjectByName('SOCKET_Light')!.visible).toBe(true);
    const clone = root.clone(true);
    expect(clone.getObjectByName('UCX_SK_Figure_00')!.visible).toBe(false);
    expect(clone.getObjectByName('SK_Figure')!.visible).toBe(true);
  });

  it('the figure glow is per model: one figure lit up never lights another, nor the cached material', () => {
    const cached = fakeModel();
    prepareLoadedModel(cached);
    const shared = (cached.getObjectByName('SK_Figure') as THREE.Mesh).material;
    const still = cached.clone(true);
    const citizen = cached.clone(true);
    setFigureGlow(still, 1);
    expect(bakeGain(still.getObjectByName('SK_Figure')!)).toBeGreaterThan(0.5);
    expect(bakeGain(citizen.getObjectByName('SK_Figure')!)).toBe(0);
    expect((still.getObjectByName('SK_Figure') as THREE.Mesh).material).not.toBe(shared);
    expect((citizen.getObjectByName('SK_Figure') as THREE.Mesh).material).toBe(shared);
    expect((shared as THREE.Material).userData.ps1BakeGain.value).toBe(0);
    // its own material is the scene's to free (BaseScene.dispose: userData.instanceMaterial)
    expect(((still.getObjectByName('SK_Figure') as THREE.Mesh).material as THREE.Material).userData.instanceMaterial).toBe(true);
    setFigureGlow(still, 0);
    expect(bakeGain(still.getObjectByName('SK_Figure')!)).toBe(0);
  });
});

describe('Invert Y and the soft look limit (ENG r1 "also")', () => {
  const limit = { yaw: 0, yawRange: 0.5, pitchMin: -0.3, pitchMax: 0.3, soft: 0.12 };
  for (const invert of [false, true]) {
    it(`a move into the pitch band is damped and a move out is free (invert ${invert})`, () => {
      // the screen-space move that tilts the view up (pitch +) is dy < 0, or dy > 0 inverted
      const up = invert ? 0.05 : -0.05;
      const into = { yaw: 0, pitch: 0.22 };
      applyLook(into, 0, up, invert, limit);
      expect(into.pitch).toBeGreaterThan(0.22);
      expect(into.pitch).toBeLessThan(0.27); // damped, not the full 0.05
      const out = { yaw: 0, pitch: 0.22 };
      applyLook(out, 0, -up, invert, limit);
      expect(out.pitch).toBeCloseTo(0.17, 6); // free
      // pushing on: it eases into the edge and never passes it (no hard wall, no overshoot)
      const p = { yaw: 0, pitch: 0.2 };
      const seen: number[] = [];
      for (let i = 0; i < 40; i++) {
        applyLook(p, 0, up, invert, limit);
        seen.push(p.pitch);
      }
      expect(Math.max(...seen)).toBeLessThanOrEqual(0.3);
      for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]);
    });
  }
});

describe('SpeechFlap: the jaw follows the words (FEEL r1 #12)', () => {
  const text = 'Hey. You made it, love.';
  const f = new SpeechFlap();
  f.start(text, 3, 1);
  const at = (t: number) => f.sample(t);

  it('opens on syllables and is shut through a full stop and a comma', () => {
    // find the open stretches
    const open: [number, number][] = [];
    let from = -1;
    for (let t = 0; t <= 3; t += 0.005) {
      const v = at(t);
      if (v > 0.05 && from < 0) from = t;
      if (v <= 0.05 && from >= 0) {
        open.push([from, t]);
        from = -1;
      }
    }
    expect(open.length).toBeGreaterThanOrEqual(4);
    // the longest shut gap between syllables is the full stop after "Hey", the next the comma
    const gaps = open.slice(1).map((o, i) => o[0] - open[i][1]);
    const sorted = [...gaps].sort((a, b) => b - a);
    expect(sorted[0]).toBeGreaterThan(SPEECH.stop * SPEECH.minScale);
    expect(sorted[1]).toBeGreaterThan(SPEECH.comma * SPEECH.minScale);
    expect(gaps.indexOf(sorted[0])).toBe(0); // "Hey." then the stop
  });

  it('is shut before the first syllable and after the last; never opens past the line', () => {
    expect(at(0)).toBe(0);
    expect(f.end).toBeLessThanOrEqual(3);
    expect(at(f.end + 0.01)).toBe(0);
    expect(at(2.99)).toBe(0);
    for (let t = 0; t < 3; t += 0.01) {
      expect(at(t)).toBeGreaterThanOrEqual(0);
      expect(at(t)).toBeLessThanOrEqual(1);
    }
  });

  it('a long line compresses into its time; a short one keeps a natural pace and rests', () => {
    const long = new SpeechFlap();
    long.start('This is a much longer line, with a great many words in it, spoken in very little time.', 2.5);
    expect(long.end).toBeLessThanOrEqual(2.5);
    const short = new SpeechFlap();
    short.start('Okay.', 4);
    expect(short.end).toBeLessThan(1);
  });

  it('sampling backwards restarts cleanly (a replayed line)', () => {
    const a = at(0.4);
    at(2);
    expect(at(0.4)).toBeCloseTo(a, 6);
  });
});

describe('finishing the demo', () => {
  it('a cleared save reads as none (the title then offers a new game only)', () => {
    expect(parseSave(null)).toBeNull();
  });
});
