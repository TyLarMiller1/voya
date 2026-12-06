import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { prepareLoadedModel } from '../src/assets/placeholderModels';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { IdleAnimator, findIdleClip, poseAtIdle } from '../src/assets/modelAnimation';
import { createPS1Material } from '../src/rendering/ps1Material';

/** A tiny stand-in for an authored GLB: a spine_03 bone, a screen and a baked body mesh. */
function fakeCharacter(): { root: THREE.Group; head: THREE.Bone; screen: THREE.Mesh; body: THREE.Mesh } {
  const root = new THREE.Group();
  const spine = new THREE.Bone();
  spine.name = 'spine_03';
  spine.position.y = 1.3;
  const head = new THREE.Bone();
  head.name = 'head';
  head.position.y = 0.4;
  spine.add(head);
  root.add(spine);
  const sg = new THREE.PlaneGeometry(0.3, 0.2, 2, 2);
  sg.translate(0, 1.35, 0.24);
  const screen = new THREE.Mesh(sg, createPS1Material());
  screen.name = 'screen_front';
  const bg = new THREE.BoxGeometry(0.4, 1.8, 0.2);
  bg.setAttribute('_ps1baked', new THREE.BufferAttribute(new Float32Array(bg.getAttribute('position').count * 3), 3));
  const body = new THREE.Mesh(bg, createPS1Material({ vertexColors: true }));
  body.name = 'SK_Test';
  root.add(screen, body);
  return { root, head, screen, body };
}

describe('authored character models', () => {
  it('screens get the shared static, their UVs moved onto their quarter, and the halo/glint ride spine_03', () => {
    const { root, screen } = fakeCharacter();
    prepareLoadedModel(root);
    const m = screen.material as THREE.MeshLambertMaterial;
    expect(m.emissiveMap).toBeInstanceOf(THREE.DataTexture);
    const uv = screen.geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      expect(uv.getX(i)).toBeLessThanOrEqual(0.5);
      expect(uv.getY(i)).toBeLessThanOrEqual(0.5);
    }
    const spine = root.getObjectByName('spine_03')!;
    expect(spine.getObjectByName('halo')).toBeTruthy();
    expect(spine.getObjectByName('glint')).toBeTruthy();
    // the halo sits in front of the glass, in the model's frame
    const p = spine.getObjectByName('halo')!.getWorldPosition(new THREE.Vector3());
    expect(p.z).toBeGreaterThan(0.24);
    expect(p.y).toBeCloseTo(1.35, 2);
  });

  it('the halo and glint hide with their screen, in the original and in every clone on its own (1.4 Peter: suit off)', () => {
    const { root, screen } = fakeCharacter();
    prepareLoadedModel(root);
    const glint = root.getObjectByName('glint')!;
    const halo = root.getObjectByName('halo')!;
    expect(glint.visible).toBe(true);
    const copy = cloneSkinned(root);
    screen.visible = false;
    expect(glint.visible).toBe(false);
    expect(halo.visible).toBe(false);
    // the clone follows its own screen, not the original's
    expect(copy.getObjectByName('glint')!.visible).toBe(true);
    copy.getObjectByName('screen_front')!.visible = false;
    expect(copy.getObjectByName('glint')!.visible).toBe(false);
    expect(copy.getObjectByName('halo')!.visible).toBe(false);
    // a clone of a model whose screen is hidden still shows its glow once its own screen is back
    const copy2 = cloneSkinned(copy);
    copy2.getObjectByName('screen_front')!.visible = true;
    expect(copy2.getObjectByName('glint')!.visible).toBe(true);
    // the quad's own flag still works
    screen.visible = true;
    glint.visible = false;
    expect(glint.visible).toBe(false);
    expect(halo.visible).toBe(true);
  });

  it('a screenGain extra dims a screen (the kids\' suits) and drops its halo/glint', () => {
    const full = fakeCharacter();
    prepareLoadedModel(full.root);
    const g1 = (full.screen.material as THREE.MeshLambertMaterial).emissiveIntensity;
    const dim = fakeCharacter();
    dim.screen.userData.screenGain = 0.45;
    prepareLoadedModel(dim.root);
    const m = dim.screen.material as THREE.MeshLambertMaterial;
    expect(m.emissiveIntensity).toBeCloseTo(g1 * 0.45, 5);
    expect(dim.root.getObjectByName('halo')).toBeUndefined();
    expect(dim.root.getObjectByName('glint')).toBeUndefined();
    // out-of-range values are clamped to 0..1
    const loud = fakeCharacter();
    loud.screen.userData.screenGain = 7;
    prepareLoadedModel(loud.root);
    expect((loud.screen.material as THREE.MeshLambertMaterial).emissiveIntensity).toBeCloseTo(g1, 5);
  });

  it('a mesh with _ps1baked gets the baked PS1 material (setFigureGlow scales it)', () => {
    const { root, body } = fakeCharacter();
    prepareLoadedModel(root);
    expect(body.geometry.getAttribute('ps1Baked')).toBeTruthy();
    expect(body.geometry.getAttribute('_ps1baked')).toBeUndefined();
    const m = body.material as THREE.MeshLambertMaterial;
    expect(m.defines?.PS1_BAKED).toBe('');
    expect(m.vertexColors).toBe(true);
  });

  it('idle clips: found by name, posed at load, looped on game time, untouched bones left free', () => {
    const { root, head } = fakeCharacter();
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.2);
    const q2 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.4);
    const track = new THREE.QuaternionKeyframeTrack('spine_03.quaternion', [0, 1, 2], [...q.toArray(), ...q2.toArray(), ...q.toArray()]);
    const other = new THREE.AnimationClip('A_Test_Wave', 2, []);
    const idle = new THREE.AnimationClip('A_Test_Idle', 2, [track]);
    root.userData.animations = [other, idle];
    expect(findIdleClip(root)).toBe(idle);
    expect(findIdleClip(new THREE.Group())).toBeNull();

    const spine = root.getObjectByName('spine_03')!;
    poseAtIdle(root);
    expect(spine.quaternion.angleTo(q)).toBeLessThan(1e-4);

    const a = new IdleAnimator(root, idle);
    a.update(1);
    expect(spine.quaternion.angleTo(q2)).toBeLessThan(1e-3);
    head.rotation.set(0.1, 0.2, 0.3);
    a.update(0.5);
    expect(head.rotation.z).toBeCloseTo(0.3, 6);
    // hidden (an actor between shots): frozen
    const before = spine.quaternion.clone();
    root.visible = false;
    a.update(0.3);
    expect(spine.quaternion.angleTo(before)).toBe(0);
    a.dispose();
  });
});
