import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { InteractionSystem, INTERACT_LOOK_DOT, INTERACT_RANGE } from '../src/interaction/InteractionSystem';
import type { InteractableDef } from '../src/data/schema';

const photo: InteractableDef = { id: 'photo', pos: [0, 0.85, -1.5], radius: 0.35, prompt: 'Examine' };
const eye = new THREE.Vector3(0, 1.6, 0);
const look = (pitchDeg: number, yawDeg = 0) => {
  const p = THREE.MathUtils.degToRad(pitchDeg);
  const y = THREE.MathUtils.degToRad(yawDeg);
  return new THREE.Vector3(-Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p));
};

describe('InteractionSystem look cone', () => {
  it('offers the item only when looked at almost straight on (dot > 0.97) within 2 m', () => {
    // straight at the photo
    const at = new THREE.Vector3(0, 0.85 - 1.6, -1.5).normalize();
    expect(InteractionSystem.pick([photo], eye, at)?.id).toBe('photo');
    // looking at the ceiling light overhead: no prompt
    expect(InteractionSystem.pick([photo], eye, look(50))).toBeNull();
    // level gaze, 27 degrees above the photo: outside the cone
    expect(InteractionSystem.pick([photo], eye, look(0))).toBeNull();
    // 20 degrees to the side
    const side = at.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(20));
    expect(side.dot(at)).toBeLessThan(INTERACT_LOOK_DOT);
    expect(InteractionSystem.pick([photo], eye, side)).toBeNull();
  });

  it('ignores items beyond reach and respects conditions', () => {
    const far: InteractableDef = { ...photo, id: 'far', pos: [0, 1.6, -(INTERACT_RANGE + 0.2)] };
    expect(InteractionSystem.pick([far], eye, look(0))).toBeNull();
    const gated: InteractableDef = { ...photo, id: 'gated', pos: [0, 1.6, -1], if: { flag: 'x' } };
    const no = { test: () => false };
    expect(InteractionSystem.pick([gated], eye, look(0), no)).toBeNull();
    expect(InteractionSystem.pick([gated], eye, look(0), { test: () => true })?.id).toBe('gated');
  });
});
