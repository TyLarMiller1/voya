/** The recorded sounds (tools/sfx): every file the manifest names is there, and each is made only of credited CC0 recordings. */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type Audio = { type: string; src?: string | null; placeholder?: unknown };
const assets = (JSON.parse(readFileSync('src/data/assets.json', 'utf8')) as { assets: Record<string, Audio> }).assets;
const book = JSON.parse(readFileSync('tools/sfx/sources.json', 'utf8')) as {
  sounds: Record<string, { seconds: number; lufs: number; clips: number[] }>;
  clips: Record<string, { title: string; uploader: string; url: string; license: string }>;
};
const recorded = Object.entries(assets).filter(([, a]) => a.type === 'audio' && a.src);

describe('recorded sounds', () => {
  it('every sound file the manifest names exists, and keeps its placeholder', () => {
    expect(recorded.length).toBeGreaterThan(150);
    for (const [id, a] of recorded) {
      expect(existsSync(`public/assets/${a.src}`), id).toBe(true);
      expect(statSync(`public/assets/${a.src}`).size, id).toBeGreaterThan(500);
      expect(a.placeholder, id).toBeTruthy();
    }
  });

  it('every shipped file is used, and credited to CC0 recordings', () => {
    const files = readdirSync('public/assets/audio/sfx').filter((f) => f.endsWith('.ogg'));
    const named = new Set(recorded.map(([, a]) => a.src));
    for (const f of files) {
      const id = f.slice(0, -4);
      expect(named.has(`audio/sfx/${f}`), f).toBe(true);
      expect(book.sounds[id], id).toBeTruthy();
      for (const c of book.sounds[id].clips) expect(book.clips[String(c)]?.license, `${id}: clip ${c}`).toBe('CC0 1.0');
    }
  });

  it('each footstep surface has eight takes', () => {
    for (const s of ['concrete', 'wood', 'tile', 'water'])
      for (let i = 1; i <= 8; i++) expect(assets[`sfx.footstep.${s}${i > 1 ? `.${i}` : ''}`]?.src, `${s} ${i}`).toBeTruthy();
  });
});
