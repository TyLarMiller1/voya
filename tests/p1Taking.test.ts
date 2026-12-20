/**
 * P.1's taking: the placeholder sounds (src/audio/takingFoley.ts) at their levels, the loops
 * seamless, the scene's rows in data; the root path and yaw helpers (src/scenes/flat/taking.ts).
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BREATH_LOOP_SEC, DRAG_LOOP_SEC, TAKING_LEVELS, synthTaking, type TakingName } from '../src/audio/takingFoley';
import { kLoudness } from '../src/audio/dsp';
import { RootPath, lerpYaw, yawTo } from '../src/scenes/flat/taking';
import { readGameData } from '../vite.config';

const data = readGameData();

describe('P.1 the taking: sounds', () => {
  it('every synth renders finite, at its level and under its ceiling', () => {
    const sr = 16000;
    for (const name of Object.keys(TAKING_LEVELS) as TakingName[]) {
      const x = synthTaking(name, sr)!;
      expect(x, name).not.toBeNull();
      let pk = 0;
      let bad = 0;
      for (let i = 0; i < x.length; i++) {
        if (!Number.isFinite(x[i])) bad++;
        else if (Math.abs(x[i]) > pk) pk = Math.abs(x[i]);
      }
      expect(bad, name).toBe(0);
      const [lufs, by, ceil] = TAKING_LEVELS[name];
      expect(20 * Math.log10(pk), name).toBeLessThanOrEqual(ceil + 0.6);
      expect(Math.abs(kLoudness(x, sr, by === 'S' ? 3 : 0.4).M - lufs), name).toBeLessThan(1);
    }
    expect(synthTaking('nothing', sr)).toBeNull();
  }, 60000);

  it('the loops are their own lengths and meet without a click', () => {
    const sr = 16000;
    for (const [name, sec] of [['dragBody', DRAG_LOOP_SEC], ['hushBreath', BREATH_LOOP_SEC]] as const) {
      const x = synthTaking(name, sr)!;
      expect(x.length, name).toBe(Math.round(sec * sr));
      let mean = 0;
      for (let i = 1; i < x.length; i++) mean += Math.abs(x[i] - x[i - 1]);
      mean /= x.length - 1;
      expect(Math.abs(x[0] - x[x.length - 1]), name).toBeLessThan(mean * 6 + 1e-4);
    }
  });

  it('the screams are sounds, captioned, never dialogue; no jump scare is added', () => {
    const a = data.assets.assets as unknown as Record<string, { placeholder?: { kind?: string } }>;
    const caps = data.subtitles.captions as unknown as Record<string, unknown>;
    for (const id of ['sfx.p1.mother.scream', 'sfx.p1.father.cry', 'sfx.p1.struggle', 'sfx.p1.nails', 'sfx.p1.drag', 'sfx.p1.slam', 'sfx.p1.fall', 'sfx.p1.breath']) {
      expect(a[id]?.placeholder?.kind, id).toBe('synth');
      expect(caps[id], id).toBeTruthy();
    }
    const scares = data.scares!.scares as unknown as Record<string, { scene: string; jump?: boolean }>;
    expect(Object.values(scares).filter((s) => s.scene === 'p1' && s.jump).length).toBe(0);
    // the beats of the hold are in time order and end on the closet climax, whose own timeline ends on the cutscene
    const beats = data.scenes.scenes.p1.beats!.hold_still;
    for (let i = 1; i < beats.length; i++) expect(beats[i].t, beats[i].id).toBeGreaterThanOrEqual(beats[i - 1].t);
    expect(beats[beats.length - 1].id).toBe('peer');
    const peer = data.scenes.scenes.p1.beats!.peer;
    for (let i = 1; i < peer.length; i++) expect(peer[i].t, peer[i].id).toBeGreaterThanOrEqual(peer[i - 1].t);
    expect(peer[peer.length - 1].id).toBe('after');
    // HOLD STILL is a stretch of the timeline: it stands at the doors, grips, opens, peers and withdraws, in that order
    const at = (id: string): number => peer.find((b) => b.id === id)!.t;
    expect(at('stand')).toBeLessThan(at('grip'));
    expect(at('grip')).toBeLessThan(at('open'));
    expect(at('open')).toBeLessThan(at('roll'));
    expect(at('roll')).toBeLessThan(at('loud'));
    expect(at('loud')).toBeLessThan(at('withdraw'));
    expect(data.cutscenes.cutscenes.p1_after.skippable).toBe(true);
    // the glimpse of its head opening comes while it is down at the gap, between the roll and the tilt
    expect(at('roll')).toBeLessThan(at('glimpse'));
    expect(at('glimpse')).toBeLessThan(at('tilt'));
  });

  it('the rebuild: the siege shown, the taking close, no dead air', () => {
    const p1 = data.scenes.scenes.p1;
    const a = data.assets.assets as unknown as Record<string, { placeholder?: { kind?: string } }>;
    const caps = data.subtitles.captions as unknown as Record<string, unknown>;
    // the chain tried between the lines and its breath at the doors: sounds of their own, captioned
    for (const id of ['sfx.p1.chain', 'sfx.p1.eater_breath']) {
      expect(a[id]?.placeholder?.kind, id).toBe('synth');
      expect(caps[id], id).toBeTruthy();
    }
    expect(p1.sounds?.chain?.sound).toBe('sfx.p1.chain');
    expect(p1.sounds?.peer_breath?.sound).toBe('sfx.p1.eater_breath');
    // the taking happens in her room, close to the crack (the closet's hinge line is z -7.6)
    const hinge = -7.6;
    const mark = (n: string): number[] => p1.marks![n].pos;
    expect(Math.abs(mark('mother_watch')[2] - hinge)).toBeLessThanOrEqual(1.7);
    // her father holds her shut door with his back (the owner: they bust through the door), and
    // is thrown into the room by the burst, nearer the crack
    expect(Math.abs(mark('father_guard')[2] - mark('door_leah')[2])).toBeLessThanOrEqual(0.3);
    expect(Math.abs(mark('father_seized')[2] - hinge)).toBeLessThanOrEqual(2.4);
    // each drag starts where its parent is (her mother where she stood; him where the burst threw him)
    expect(p1.paths!.mother_dragged.points[0][2]).toBeCloseTo(mark('mother_watch')[2], 5);
    expect(p1.paths!.father_dragged.points[0][2]).toBeCloseTo(mark('father_seized')[2], 5);
    // nothing on the hold's or the climax's clock waits more than ~2.5 s for the next beat (from
    // the end of whatever is still playing out: a beat's duration)
    for (const tl of [p1.beats!.hold_still, p1.beats!.peer]) {
      let busy = tl[0].t + (tl[0].duration ?? 0);
      for (let i = 1; i < tl.length; i++) {
        expect(tl[i].t - Math.max(busy, tl[i - 1].t), tl[i].id).toBeLessThanOrEqual(2.5);
        busy = Math.max(busy, tl[i].t + (tl[i].duration ?? 0));
      }
    }
    // the mother's close-up: her line, then a blink on it and the cut; not a held stare
    const ev = data.cutscenes.cutscenes.p1_closet.events;
    const single = ev.find((e) => (e as { name?: string }).name === 'single') as { t: number; duration: number };
    const blink = ev.find((e) => (e as { event?: string }).event === 'p1.mother_blink') as { t: number } | undefined;
    expect(single.duration).toBeLessThanOrEqual(2.2);
    expect(blink && blink.t > single.t && blink.t < single.t + single.duration).toBe(true);
    // the opening's chain rattles fall inside the family's talk, before the climb
    const tv = (k: string): number => {
      const v = p1.tuning![k] as number | { value: number };
      return typeof v === 'number' ? v : v.value;
    };
    expect(tv('rattleAt')).toBeLessThan(tv('rattleAgain'));
    expect(tv('fadeIn')).toBeLessThanOrEqual(2);
  });
});

describe('P.1 the taking: helpers', () => {
  it('yawTo faces a direction (+z at 0, +x at 90 deg); lerpYaw takes the short way round', () => {
    expect(yawTo(0, 1)).toBeCloseTo(0);
    expect(yawTo(1, 0)).toBeCloseTo(Math.PI / 2);
    const y = lerpYaw(Math.PI - 0.1, -Math.PI + 0.1, 0.5);
    expect(Math.abs(Math.atan2(Math.sin(y - Math.PI), Math.cos(y - Math.PI)))).toBeLessThan(1e-6);
  });

  it('a root path carries its object to the last point and stops there', () => {
    const o = new THREE.Object3D();
    const path = new RootPath();
    const pts: [number, number, number][] = [[0, 0, 0], [0, 0, 2], [2, 0, 2]];
    path.start(o, pts, 1.5, 3, 6);
    expect(path.running).toBe(true);
    for (let i = 0; i < 900 && path.running; i++) path.update(1 / 60);
    expect(path.running).toBe(false);
    expect(o.position.x).toBeCloseTo(2, 1);
    expect(o.position.z).toBeCloseTo(2, 1);
  });
});
