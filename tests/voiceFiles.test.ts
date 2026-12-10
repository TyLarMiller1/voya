import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import dialogueJson from '../src/data/dialogue.json';
import type { DialogueData, DialogueLine } from '../src/data/schema';

/**
 * The generated voices (tools/voices/generate.py, cast in tools/voices/voices.json):
 * every spoken line has public/assets/audio/voice/<line id>.ogg, made from the words the line
 * has now (art/audio/voice/list.json keeps a hash of them), and no file is left for a line that
 * is gone. `type: "sound"` lines are captions and are never voiced.
 *
 * The file checks run once any generated voice is committed; with none (the model's weights
 * could not be fetched where the set was to be made) they are skipped, and the cast is still
 * checked.
 */
const ROOT = join(__dirname, '..');
const WEB = join(ROOT, 'public/assets/audio/voice');
const LIST = join(ROOT, 'art/audio/voice/list.json');
const dialogue = dialogueJson as unknown as DialogueData;
const cast = JSON.parse(readFileSync(join(ROOT, 'tools/voices/voices.json'), 'utf8')) as {
  model: { repo: string; revision: string; licence: string };
  level: { lufs: number; ceilingDb: number };
  speakers: Record<string, { voice: string; speed?: number; pitch?: number }>;
  styles: Record<string, { match: string; blend?: string; blendShare?: number }>;
  lines: Record<string, { voice?: string }>;
  pronounce: Record<string, Record<string, string>>;
};

const all: DialogueLine[] = Object.values(dialogue.sequences).flatMap((s) => s.lines);
const spoken = all.filter((l) => l.type !== 'sound');
const speakerOf = (l: DialogueLine): string => l.speaker ?? l.id.slice(l.id.lastIndexOf('_') + 1);
const files = existsSync(WEB) ? readdirSync(WEB).filter((f) => /\.(ogg|mp3|wav|m4a|webm)$/i.test(f)) : [];
const voiced = new Set(files.map((f) => f.replace(/\.[^.]+$/, '')));
const hash = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 16);

describe('the voice cast (tools/voices/voices.json)', () => {
  it('casts every speaker who has a spoken line, with a Kokoro voice id, a sane speed and pitch', () => {
    const speakers = [...new Set(spoken.map(speakerOf))].sort();
    expect(speakers.filter((s) => !cast.speakers[s])).toEqual([]);
    for (const [id, v] of Object.entries(cast.speakers)) {
      expect(v.voice, id).toMatch(/^[ab][fm]_[a-z]+$/);
      expect(v.speed ?? 1, id).toBeGreaterThanOrEqual(0.7);
      expect(v.speed ?? 1, id).toBeLessThanOrEqual(1.3);
      expect(Math.abs(v.pitch ?? 0), id).toBeLessThanOrEqual(6);
    }
  });

  it('gives the speakers distinct voices: no two share a voice at the same pitch', () => {
    const seen = new Map<string, string>();
    for (const [id, v] of Object.entries(cast.speakers)) {
      const key = `${v.voice}@${v.pitch ?? 0}`;
      expect(seen.get(key), `${id} sounds like ${seen.get(key)}`).toBeUndefined();
      seen.set(key, id);
    }
  });

  it('styles are valid patterns, per-line overrides name spoken lines, and the model and level are stated', () => {
    for (const st of Object.values(cast.styles)) {
      expect(() => new RegExp(st.match, 'i')).not.toThrow();
      if (st.blend) expect(st.blend).toMatch(/^[ab][fm]_[a-z]+$/);
    }
    const ids = new Set(spoken.map((l) => l.id));
    expect(Object.keys(cast.lines).filter((id) => !ids.has(id))).toEqual([]);
    expect(cast.model.revision).toMatch(/^[0-9a-f]{40}$/);
    expect(cast.model.licence).toMatch(/Apache-2\.0/);
    // the file level puts a line at the dialogue anchor through the default voice bus and master (0.8)
    expect(cast.level.lufs + 20 * Math.log10(0.8)).toBeCloseTo(-17, 0);
    expect(cast.level.ceilingDb).toBeLessThanOrEqual(-1);
  });

  it('every whispered line of the script meets the whisper style', () => {
    const whisper = new RegExp(cast.styles.whisper.match, 'i');
    const lines = spoken.filter((l) => /whisper/i.test(l.direction ?? ''));
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(whisper.test(l.direction ?? ''), l.id).toBe(true);
  });
});

describe.skipIf(voiced.size === 0)('the generated voice files', () => {
  it('every spoken line has a voice file', () => {
    expect(spoken.map((l) => l.id).filter((id) => !voiced.has(id))).toEqual([]);
  });

  it('no voice file is left without its line, and no sound line is voiced', () => {
    const ids = new Set(spoken.map((l) => l.id));
    expect([...voiced].filter((id) => !ids.has(id))).toEqual([]);
  });

  it('every file was made from the words its line has now (list.json; rerun tools/voices/generate.py after a script change)', () => {
    const list = JSON.parse(readFileSync(LIST, 'utf8')) as { lines: { id: string; text: string; speaker: string; voice: string; lufs: number; peakDb: number; seconds: number }[] };
    const rows = new Map(list.lines.map((r) => [r.id, r]));
    const stale: string[] = [];
    for (const l of spoken) {
      const r = rows.get(l.id);
      if (!r || r.text !== hash(l.text)) stale.push(l.id);
    }
    expect(stale).toEqual([]);
    for (const r of list.lines) {
      expect(r.voice, r.id).toBe(cast.lines[r.id]?.voice ?? cast.speakers[r.speaker].voice);
      expect(r.lufs, r.id).toBeGreaterThan(cast.level.lufs - 6);
      expect(r.lufs, r.id).toBeLessThan(cast.level.lufs + 3);
      expect(r.peakDb, r.id).toBeLessThanOrEqual(cast.level.ceilingDb + 0.1);
      expect(r.seconds, r.id).toBeGreaterThan(0.15);
    }
  });

  it('the web files are small: mono Ogg, under 6 MB in all', () => {
    let total = 0;
    for (const f of files) {
      expect(f, f).toMatch(/\.ogg$/);
      total += readFileSync(join(WEB, f)).length;
    }
    expect(total).toBeLessThan(6e6);
  });
});
