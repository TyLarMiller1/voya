import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ThreatPresence } from '../src/scenes/shared/ThreatPresence';
import { Flags } from '../src/core/Flags';
import type { GameContext } from '../src/core/Game';
import type { CollisionWorld } from '../src/core/Collision';
import dialogue from '../src/data/dialogue.json';
import scenes from '../src/data/scenes.json';
import objectives from '../src/data/objectives.json';
import ui from '../src/data/ui.json';
import type { DialogueData, SceneDef } from '../src/data/schema';

const D = dialogue as unknown as DialogueData;
const S = (scenes as unknown as { scenes: Record<string, SceneDef> }).scenes;

/** A ctx with just what ThreatPresence touches. */
function fakeCtx(player: THREE.Vector3) {
  const handle = {
    setVolume: vi.fn(), setPosition: vi.fn(), setOcclusion: vi.fn(), setRate: vi.fn(), stop: vi.fn(),
  };
  const cam = new THREE.PerspectiveCamera();
  cam.position.set(player.x, 1.6, player.z);
  cam.updateMatrixWorld();
  const ctx = {
    state: 'playing',
    activeCamera: cam,
    player: { position: player, camera: cam },
    audio: { play: vi.fn(() => handle), caption: vi.fn(), setThreatDistance: vi.fn() },
    suit: { setThreat: vi.fn() },
    hud: { setCaptionLow: vi.fn() },
    renderer: { setStatic: vi.fn() },
  } as unknown as GameContext;
  return { ctx, handle };
}

describe('ThreatPresence keeps its static on the figure', () => {
  it('moves the loop when the scene moves the figure after start()', () => {
    const pos = new THREE.Vector3(0, 0, 0);
    const collision = { raycast: () => null } as unknown as CollisionWorld;
    const t = new ThreatPresence({ owner: 'test', pos, collision });
    const { ctx, handle } = fakeCtx(new THREE.Vector3(40, 0, 20));
    t.start(ctx);
    t.update(ctx, 0);
    expect(handle.setPosition).not.toHaveBeenCalled(); // still where it started
    pos.set(36, 1.4, 19.6); // 1.3: the figure stepped out into the next street
    t.update(ctx, 0.016);
    expect(handle.setPosition).toHaveBeenCalledTimes(1);
    const at = handle.setPosition.mock.calls[0][0] as THREE.Vector3;
    expect(at.x).toBe(36);
    expect(at.z).toBeCloseTo(19.6);
    t.update(ctx, 0.032); // not moved again: no per-frame position writes
    expect(handle.setPosition).toHaveBeenCalledTimes(1);
  });
});

describe('1.3: Peter\'s call can never be lost, and never overlaps Jump 1', () => {
  const call = D.sequences['1_3_call'];
  const s13 = S['1_3'];

  it('a missed call tells the scene (it rings again, capped; at her stoop "Answer the phone")', () => {
    const missed = call.phoneCall?.onMissed ?? [];
    expect(missed).toContainEqual({ do: 'emit', event: '1_3.call_missed' });
    const obj = (objectives as unknown as { objectives: Record<string, { text: string }> }).objectives;
    expect(obj['1_3_answer']?.text).toBe('Answer the phone');
    expect(obj['1_3_call_back']).toBeUndefined();
    const tuning = s13.tuning as Record<string, { value: number }>;
    expect(tuning.callRingAgain.value).toBeGreaterThan(0);
    expect(tuning.callRingsMax.value).toBeGreaterThanOrEqual(1);
    expect(tuning.callRingsMax.value).toBeLessThanOrEqual(3);
  });

  it('a late answer skips the call\'s middle (script lines only, by a flag condition)', () => {
    const late = call.lines.filter((l) => JSON.stringify(l.if ?? null).includes('1_3_call_late')).map((l) => l.id);
    expect(late).toEqual(['1_3_020_leah', '1_3_030_peter', '1_3_040_leah', '1_3_050_peter', '1_3_060_leah', '1_3_070_peter']);
  });

  it('every path plays a coherent call: the alley talk only where it still fits (FEEL p4r9 #6)', () => {
    const heard = (late: boolean, home: boolean): string[] => {
      const f = new Flags({ emit: () => {} } as never);
      f.set('1_3_call_late', late);
      f.set('1_3_call_home', home);
      return call.lines.filter((l) => f.test(l.if)).map((l) => l.id.slice(4, 7));
    };
    // answered on the walk: the whole call
    expect(heard(false, false)).toEqual(['010', '020', '030', '040', '050', '060', '070', '080', '090', '100', '110']);
    // first connected on Cutler: straight to the alley and "Keep walking" (one street on)
    expect(heard(true, false)).toEqual(['010', '080', '090', '100', '110']);
    // first connected at her own door: the suit talk and Unity Night; no alley talk two streets on
    expect(heard(true, true)).toEqual(['010', '040', '050', '060', '070']);
    // the call's end (onEnd: 1_3_call_done) comes whatever lines it skipped
    expect(call.phoneCall?.onEnd).toContainEqual({ do: 'flag', key: '1_3_call_done', value: true });
  });

  it('the door (Jump 1) is not offered while the call is on the line', () => {
    const door = (s13.interactables ?? []).find((i) => i.id === '1_3_door');
    expect(door).toBeTruthy();
    expect(JSON.stringify(door!.if)).toContain('"flag":"1_3_on_call"');
    // and waits for the call to have been heard (his last ring at her stoop holds it)
    expect(JSON.stringify(door!.if)).toContain('{"flag":"1_3_call_done"}');
  });

  it('the street beds duck under the figure (data)', () => {
    const tuning = s13.tuning as Record<string, { value: number }>;
    expect(tuning.bedDuckDb.value).toBeLessThan(0);
    expect(tuning.bedDuckFrom.value).toBeGreaterThan(tuning.bedDuckTo.value);
    expect(s13.sounds?.door_open).toBeTruthy();
  });
});

describe('1.7: Jump 2 always comes', () => {
  const s17 = S['1_7'];
  const box = (s17.triggers ?? []).find((t) => t.id === '1_7_window');

  it('the window box covers the whole bay, a step back included', () => {
    expect(box).toBeTruthy();
    const pos = (box as unknown as { pos: number[] }).pos;
    const size = (box as unknown as { size: number[] }).size;
    const z0 = pos[2] - size[2] / 2;
    const z1 = pos[2] + size[2] / 2;
    // the review stood at z -1.60 looking out and got nothing (the box ended at -1.65)
    for (const z of [-2.2, -1.6, -1.0]) {
      expect(z).toBeGreaterThanOrEqual(z0);
      expect(z).toBeLessThanOrEqual(z1);
    }
  });

  it('has a hint and fallbacks so the night ends', () => {
    const tuning = s17.tuning as Record<string, { value: number }>;
    expect(tuning.windowHintAfter.value).toBeLessThan(tuning.slamFallbackAfter.value);
    expect(tuning.slamFallbackAfter.value).toBeLessThan(tuning.slamGiveUpAfter.value);
    expect((ui as unknown as { hints: Record<string, { text: string }> }).hints.dawn_window?.text).toBeTruthy();
  });
});

describe('1.5 / 1.6: the kettle wait is short', () => {
  it('Peter waits at most 12 s for the kettle', () => {
    for (const id of ['1_5_030_peter', '1_6_030_peter']) {
      const seq = Object.values(D.sequences).find((q) => q.lines.some((l) => l.id === id))!;
      const line = seq.lines.find((l) => l.id === id)!;
      expect(line.waitFor?.timeout).toBeLessThanOrEqual(12);
    }
  });
});

describe('pause strip', () => {
  it('lists the phone', () => {
    const strip = JSON.stringify(ui);
    expect(strip).toMatch(/"actions":\s*\[\s*"phone"\s*\],\s*"label":\s*"phone"/);
  });
});
