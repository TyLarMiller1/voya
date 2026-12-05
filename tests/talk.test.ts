import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { JAW_OPEN_RAD, lipFlap, talk } from '../src/assets/modelAnimation';

/**
 * A minimal head rig like the exported characters: root -> head -> jaw (hinge in front of the
 * neck), one vertex at the chin skinned to the jaw. The character faces +Z (glTF from Blender's
 * -Y forward). `jawTwist` gives the jaw bone a rest orientation unlike the model's, as Blender's
 * bone rolls do, so the helper has to find the lateral axis in the bone's own frame.
 */
function rig(jawTwist = 0) {
  const root = new THREE.Bone();
  root.name = 'root';
  const head = new THREE.Bone();
  head.name = 'head';
  head.position.set(0, 1.5, 0);
  const jaw = new THREE.Bone();
  jaw.name = 'jaw';
  jaw.position.set(0, 0.05, 0.01);
  jaw.quaternion.setFromEuler(new THREE.Euler(jawTwist, jawTwist * 0.5, -jawTwist));
  root.add(head);
  head.add(jaw);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 1.47, 0.09], 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([2, 0, 0, 0], 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0], 4));
  const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshBasicMaterial());
  const model = new THREE.Group();
  model.add(root);
  model.add(mesh);
  model.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton([root, head, jaw]));
  return { model, mesh, jaw };
}

function chin(mesh: THREE.SkinnedMesh): THREE.Vector3 {
  mesh.parent!.updateMatrixWorld(true);
  mesh.skeleton.update();
  const v = new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position as THREE.BufferAttribute, 0);
  return mesh.applyBoneTransform(0, v);
}

describe('talk (jaw lip flap)', () => {
  for (const twist of [0, 0.7]) {
    it(`drops the chin down and back about the hinge (bone roll ${twist})`, () => {
      const { model, mesh } = rig(twist);
      const rest = chin(mesh).clone();
      talk(model, 1);
      const open = chin(mesh);
      expect(open.y).toBeLessThan(rest.y - 0.004);
      expect(Math.abs(open.x - rest.x)).toBeLessThan(1e-4);
      // a rotation about the hinge: the chin keeps its distance to it
      const hinge = new THREE.Vector3(0, 1.55, 0.01);
      expect(open.distanceTo(hinge)).toBeCloseTo(rest.distanceTo(hinge), 5);
      const ang = Math.acos(rest.clone().sub(hinge).normalize().dot(open.clone().sub(hinge).normalize()));
      expect(ang).toBeCloseTo(JAW_OPEN_RAD, 4);
      talk(model, 0);
      expect(chin(mesh).distanceTo(rest)).toBeLessThan(1e-6);
    });
  }

  it('clamps the amount and ignores a model without a jaw', () => {
    const { model, mesh } = rig();
    const rest = chin(mesh).clone();
    talk(model, 5);
    const full = chin(mesh).clone();
    talk(model, 1);
    expect(chin(mesh).distanceTo(full)).toBeLessThan(1e-6);
    talk(model, -3);
    expect(chin(mesh).distanceTo(rest)).toBeLessThan(1e-6);
    const box = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    expect(() => talk(box, 1)).not.toThrow();
  });

  it('allocates no new bone state after the first call', () => {
    const { model, jaw } = rig();
    talk(model, 0.5);
    const q = jaw.quaternion;
    for (let i = 0; i < 100; i++) talk(model, lipFlap(i / 60));
    expect(jaw.quaternion).toBe(q);
  });
});

describe('lipFlap', () => {
  it('stays in 0..1, rests shut part of the time and moves at speech rate', () => {
    let shut = 0;
    let max = 0;
    let crossings = 0;
    let prevOpen = false;
    const N = 6000; // 10 s at 600 Hz
    for (let i = 0; i < N; i++) {
      const a = lipFlap(i / 600, 1.3);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThanOrEqual(1);
      if (a === 0) shut++;
      max = Math.max(max, a);
      const open = a > 0;
      if (open && !prevOpen) crossings++;
      prevOpen = open;
    }
    expect(shut / N).toBeGreaterThan(0.25);
    expect(max).toBeGreaterThan(0.6);
    expect(crossings / 10).toBeGreaterThan(2.5);
    expect(crossings / 10).toBeLessThan(7);
  });

  it('differs by seed so two speakers do not flap in step', () => {
    let diff = 0;
    for (let i = 0; i < 200; i++) diff += Math.abs(lipFlap(i / 60, 0) - lipFlap(i / 60, 2.1));
    expect(diff).toBeGreaterThan(5);
  });
});
