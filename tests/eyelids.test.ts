import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EyeLids } from '../src/scenes/shared/eyelids';

function rig(): { model: THREE.Group; l: THREE.Bone; r: THREE.Bone } {
  const model = new THREE.Group();
  const l = new THREE.Bone();
  l.name = 'eyelid_upper_l';
  const r = new THREE.Bone();
  r.name = 'eyelid_upper_r';
  model.add(l, r);
  // an idle that opens the lids to 0.11 and blinks once (scale y 1 = shut)
  const track = new THREE.VectorKeyframeTrack('eyelid_upper_l.scale', [0, 1, 1.1, 2], [1, 0.11, 1, 1, 1, 1, 1, 0.11, 1, 1, 0.11, 1]);
  model.userData.animations = [new THREE.AnimationClip('A_Test_Idle', 2, [track])];
  return { model, l, r };
}

describe('EyeLids', () => {
  it('reads the rest opening from the takes and is null without lid bones', () => {
    expect(EyeLids.for(new THREE.Group())).toBeNull();
    expect(EyeLids.for(rig().model)!.restScale).toBeCloseTo(0.11, 5);
  });

  it('holds the eyes open over a take blink, eases in, and hands back', () => {
    const { model, l, r } = rig();
    const lids = EyeLids.for(model)!;
    lids.hold(1);
    for (let i = 0; i < 20; i++) {
      // the take keys a blink every frame (shut)
      l.scale.y = r.scale.y = 1;
      lids.apply(1 / 60);
    }
    expect(l.scale.y).toBeCloseTo(0.11, 5);
    expect(r.scale.y).toBeCloseTo(0.11, 5);
    lids.hold(null);
    for (let i = 0; i < 20; i++) {
      l.scale.y = 1;
      lids.apply(1 / 60);
    }
    expect(l.scale.y).toBe(1);
  });

  it('blinks on demand while held, then opens again', () => {
    const { model, l } = rig();
    const lids = EyeLids.for(model)!;
    lids.hold(1);
    for (let i = 0; i < 10; i++) lids.apply(1 / 60);
    lids.blink();
    let most = 0;
    for (let i = 0; i < 30; i++) {
      l.scale.y = 0.11;
      lids.apply(1 / 60);
      most = Math.max(most, l.scale.y);
    }
    expect(most).toBeGreaterThan(0.95);
    expect(l.scale.y).toBeCloseTo(0.11, 5);
  });

  it('cancelBlink cuts a blink at once; hold with snap lands this frame', () => {
    const { model, l } = rig();
    const lids = EyeLids.for(model)!;
    lids.hold(1);
    for (let i = 0; i < 10; i++) lids.apply(1 / 60);
    lids.blink();
    for (let i = 0; i < 8; i++) {
      l.scale.y = 0.11;
      lids.apply(1 / 60);
    }
    expect(lids.blinking).toBe(true);
    expect(l.scale.y).toBeGreaterThan(0.9);
    lids.cancelBlink();
    expect(lids.blinking).toBe(false);
    l.scale.y = 0.11;
    lids.apply(1 / 60);
    expect(l.scale.y).toBeCloseTo(0.11, 5);

    // a fresh rig, the take shut (a baked blink), not held: snap opens it this frame
    const b = rig();
    const lids2 = EyeLids.for(b.model)!;
    lids2.blink();
    for (let i = 0; i < 5; i++) {
      b.l.scale.y = 1;
      lids2.apply(1 / 60);
    }
    lids2.hold(1, { snap: true });
    b.l.scale.y = 1;
    lids2.apply(1 / 60);
    expect(b.l.scale.y).toBeCloseTo(0.11, 5);
  });
});
