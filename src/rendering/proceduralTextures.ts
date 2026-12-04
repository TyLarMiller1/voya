import * as THREE from 'three';
import type { TexturePlaceholder } from '../data/schema';
import { preparePS1Texture } from './ps1Material';

/** Seeded RNG so placeholder textures look the same every load. */
function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

function shade(hex: string, f: number): string {
  const c = new THREE.Color(hex);
  c.multiplyScalar(f);
  return `#${c.getHexString()}`;
}

/** Small canvas texture (64-128 px) drawn from a pattern description. */
export function makePlaceholderTexture(id: string, p: TexturePlaceholder): THREE.Texture {
  const size = p.size ?? 64;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d')!;
  const r = rng(hashString(id));
  const [a, b = a] = p.colors;

  const noise = (amount: number) => {
    const img = g.getImageData(0, 0, size, size);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (r() - 0.5) * amount;
      img.data[i] += n;
      img.data[i + 1] += n;
      img.data[i + 2] += n;
    }
    g.putImageData(img, 0, 0);
  };

  switch (p.pattern) {
    case 'solid':
      g.fillStyle = a;
      g.fillRect(0, 0, size, size);
      noise(10);
      break;
    case 'noise':
      g.fillStyle = a;
      g.fillRect(0, 0, size, size);
      for (let i = 0; i < size * 2; i++) {
        g.fillStyle = r() > 0.5 ? b : shade(a, 0.8);
        const s = 1 + Math.floor(r() * 3);
        g.fillRect(Math.floor(r() * size), Math.floor(r() * size), s, s);
      }
      // a few cracks
      g.strokeStyle = shade(a, 0.6);
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        let x = r() * size;
        let y = r() * size;
        g.moveTo(x, y);
        for (let k = 0; k < 5; k++) {
          x += (r() - 0.5) * 12;
          y += (r() - 0.5) * 12;
          g.lineTo(x, y);
        }
        g.stroke();
      }
      noise(18);
      break;
    case 'checker': {
      const n = 8;
      const s = size / n;
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          g.fillStyle = (x + y) % 2 ? a : b;
          g.fillRect(x * s, y * s, s, s);
        }
      noise(10);
      break;
    }
    case 'bricks': {
      g.fillStyle = b; // mortar
      g.fillRect(0, 0, size, size);
      const bh = size / 8;
      const bw = size / 4;
      for (let row = 0; row < 8; row++) {
        const off = row % 2 ? bw / 2 : 0;
        for (let col = -1; col < 5; col++) {
          g.fillStyle = shade(a, 0.8 + r() * 0.4);
          g.fillRect(col * bw + off + 1, row * bh + 1, bw - 2, bh - 2);
        }
      }
      noise(16);
      break;
    }
    case 'planks': {
      const ph = size / 4;
      for (let i = 0; i < 4; i++) {
        g.fillStyle = shade(i % 2 ? a : b, 0.9 + r() * 0.2);
        g.fillRect(0, i * ph, size, ph);
        g.fillStyle = shade(a, 0.55);
        g.fillRect(0, i * ph, size, 1);
        g.fillRect(Math.floor(r() * size), i * ph, 1, ph);
        // grain
        g.fillStyle = shade(a, 0.75);
        for (let k = 0; k < 6; k++) g.fillRect(Math.floor(r() * size), i * ph + 2 + Math.floor(r() * (ph - 4)), 6 + r() * 10, 1);
      }
      noise(12);
      break;
    }
    case 'water': {
      g.fillStyle = a;
      g.fillRect(0, 0, size, size);
      g.fillStyle = b;
      for (let i = 0; i < 24; i++) {
        g.fillRect(Math.floor(r() * size), Math.floor(r() * size), 4 + Math.floor(r() * 8), 1);
      }
      noise(8);
      break;
    }
  }

  const tex = new THREE.CanvasTexture(cv);
  return preparePS1Texture(tex);
}

/** Placeholder image (e.g. logo) as a data URL. */
export function makePlaceholderImage(text: string): string {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 128;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#d8d2c4';
  g.font = 'bold 54px "Courier New", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 64);
  return cv.toDataURL('image/png');
}
