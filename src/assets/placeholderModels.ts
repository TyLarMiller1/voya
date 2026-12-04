import * as THREE from 'three';
import type { ModelPlaceholder } from '../data/schema';
import { createPS1Material } from '../rendering/ps1Material';

/** Low-poly greybox stand-ins, used until real GLB files are listed in assets.json. */
export function makePlaceholderModel(p: ModelPlaceholder): THREE.Object3D {
  const color = p.color ?? '#888888';
  const mat = createPS1Material({ color });
  const root = new THREE.Group();

  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m = mat) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    root.add(mesh);
    return mesh;
  };

  switch (p.shape) {
    case 'box': {
      const [w, h, d] = p.size ?? [0.5, 0.5, 0.5];
      box(w, h, d, 0, h / 2, 0);
      break;
    }
    case 'plane': {
      const [w, h] = p.size ?? [1, 1, 0];
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      m.position.y = h / 2;
      root.add(m);
      break;
    }
    case 'cylinder': {
      const [w, h] = p.size ?? [0.5, 1, 0.5];
      const m = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, h, 8), mat);
      m.position.y = h / 2;
      root.add(m);
      break;
    }
    case 'humanoid': {
      // Faceless, slightly too tall. Doubles as NPC, guard or scare stand-in.
      const H = p.height ?? 1.75;
      const s = H / 1.75;
      box(0.14 * s, 0.82 * s, 0.16 * s, -0.1 * s, 0.41 * s, 0); // legs
      box(0.14 * s, 0.82 * s, 0.16 * s, 0.1 * s, 0.41 * s, 0);
      box(0.42 * s, 0.6 * s, 0.24 * s, 0, 1.12 * s, 0); // torso
      box(0.1 * s, 0.62 * s, 0.12 * s, -0.27 * s, 1.1 * s, 0); // arms
      box(0.1 * s, 0.62 * s, 0.12 * s, 0.27 * s, 1.1 * s, 0);
      box(0.22 * s, 0.26 * s, 0.24 * s, 0, 1.58 * s, 0); // head
      // distortion suit screen on the chest
      const screen = createPS1Material({ color: '#1a1a1a', emissive: '#4a4a52' });
      box(0.34 * s, 0.3 * s, 0.04 * s, 0, 1.16 * s, 0.14 * s, screen);
      break;
    }
    case 'tv': {
      const [w, h, d] = p.size ?? [0.4, 0.32, 0.32];
      box(w, h, d, 0, h / 2, 0);
      const screen = createPS1Material({ color: '#111', emissive: '#5a6a70' });
      box(w * 0.75, h * 0.7, 0.01, 0, h / 2, d / 2 + 0.005, screen);
      break;
    }
    case 'door': {
      const [w, h, d] = p.size ?? [0.9, 2.05, 0.06];
      box(w, h, d, 0, h / 2, 0);
      const knob = createPS1Material({ color: '#9a8a5a' });
      box(0.06, 0.06, 0.06, w / 2 - 0.1, 1.0, d / 2 + 0.03, knob);
      break;
    }
  }
  return root;
}

/** Bright magenta box: an asset id that is missing from assets.json. */
export function makeMissingModel(): THREE.Object3D {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), createPS1Material({ color: '#ff00ff', emissive: '#550055' }));
  m.position.y = 0.2;
  const g = new THREE.Group();
  g.add(m);
  return g;
}
