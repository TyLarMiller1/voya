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
 * The 48 kHz WAV sources (art/audio/voice/*.wav) are gitignored: the generator makes them again.
 */
const ROOT = join(__dirname, '..');
const WEB = join(ROOT, 'public/assets/audio/voice');
const LIST = join(ROOT, 'art/audio/voice/list.json');
const dialogue = dialogueJson as unknown as DialogueData;
const cast = JSON.parse(readFileSync(join(ROOT, 'tools/voices/voices.json'), 'utf8')) as {
  model: { repo: string; revision: string; licence: string };
  level: { lufs: number; ceilingDb: number };
  verify: { asr: string; revision: string; tries: number };
  speakers: Record<string, { ref: string; exaggeration?: number; cfg?: number; pitch?: number; tempo?: number }>;
  styles: Record<string, { match: string; ref?: string; exaggeration?: number }>;
  lines: Record<string, { ref?: string; say?: string; exaggeration?: number; cfg?: number }>;
};

const all: DialogueLine[] = Object.values(dialogue.sequences).flatMap((s) => s.lines);
const spoken = all.filter((l) => l.type !== 'sound');
const speakerOf = (l: DialogueLine): string => l.speaker ?? l.id.slice(l.id.lastIndexOf('_') + 1);
const files = existsSync(WEB) ? readdirSync(WEB).filter((f) => /\.(ogg|mp3|wav|m4a|webm)$/i.test(f)) : [];
const voiced = new Set(files.map((f) => f.replace(/\.[^.]+$/, '')));
const hash = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 16);

describe('the voice cast (tools/voices/voices.json)', () => {
  const refOk = (ref: string): boolean => existsSync(join(ROOT, 'tools/voices/ref', `${ref}.flac`));
  const sane = (id: string, v: { exaggeration?: number; cfg?: number; pitch?: number; tempo?: number }): void => {
    expect(v.exaggeration ?? 0.5, id).toBeGreaterThanOrEqual(0.25);
    expect(v.exaggeration ?? 0.5, id).toBeLessThanOrEqual(2);
    expect(v.cfg ?? 0.5, id).toBeGreaterThanOrEqual(0);
    expect(v.cfg ?? 0.5, id).toBeLessThanOrEqual(1);
    expect(Math.abs(v.pitch ?? 0), id).toBeLessThanOrEqual(6);
    expect(v.tempo ?? 1, id).toBeGreaterThanOrEqual(0.7);
    expect(v.tempo ?? 1, id).toBeLessThanOrEqual(1.3);
  };

  it('casts every speaker who has a spoken line, with a reference clip on disk and sane emotion settings', () => {
    const speakers = [...new Set(spoken.map(speakerOf))].sort();
    expect(speakers.filter((s) => !cast.speakers[s])).toEqual([]);
    for (const [id, v] of Object.entries(cast.speakers)) {
      expect(refOk(v.ref), `${id}: tools/voices/ref/${v.ref}.flac`).toBe(true);
      sane(id, v);
    }
  });

  it('gives the speakers distinct voices: no two share a reference clip at the same pitch', () => {
    const seen = new Map<string, string>();
    for (const [id, v] of Object.entries(cast.speakers)) {
      const key = `${v.ref}@${v.pitch ?? 0}`;
      expect(seen.get(key), `${id} sounds like ${seen.get(key)}`).toBeUndefined();
      seen.set(key, id);
    }
  });

  it('styles are valid patterns, per-line notes name spoken lines and keep their words, and the model and level are stated', () => {
    for (const st of Object.values(cast.styles)) {
      expect(() => new RegExp(st.match, 'i')).not.toThrow();
      if (st.ref) expect(refOk(st.ref), st.ref).toBe(true);
    }
    const byId = new Map(spoken.map((l) => [l.id, l]));
    expect(Object.keys(cast.lines).filter((id) => !byId.has(id))).toEqual([]);
    // `say` steers the delivery with punctuation only: the same words as the script's line
    const words = (t: string): string => t.toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).map((w) => w.replace(/^'+|'+$/g, '')).filter(Boolean).join(' ');
    for (const [id, o] of Object.entries(cast.lines)) {
      sane(id, o);
      if (o.ref) expect(refOk(o.ref), id).toBe(true);
      if (o.say) expect(words(o.say), id).toBe(words(byId.get(id)!.text));
    }
    expect(cast.model.revision).toMatch(/^[0-9a-f]{40}$/);
    expect(cast.verify.revision).toMatch(/^[0-9a-f]{40}$/);
    expect(cast.model.licence).toMatch(/\bMIT\b/);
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

describe('the generated voice files', () => {
  it('every spoken line has a voice file', () => {
    expect(spoken.map((l) => l.id).filter((id) => !voiced.has(id))).toEqual([]);
  });

  it('no voice file is left without its line, and no sound line is voiced', () => {
    const ids = new Set(spoken.map((l) => l.id));
    expect([...voiced].filter((id) => !ids.has(id))).toEqual([]);
  });

  it('every file was made from the words its line has now (list.json; rerun tools/voices/generate.py after a script change)', () => {
    const list = JSON.parse(readFileSync(LIST, 'utf8')) as { lines: { id: string; text: string; speaker: string; ref: string; style: string; lufs: number; peakDb: number; seconds: number; wordErrors: number }[] };
    const rows = new Map(list.lines.map((r) => [r.id, r]));
    const stale: string[] = [];
    for (const l of spoken) {
      const r = rows.get(l.id);
      if (!r || r.text !== hash(l.text)) stale.push(l.id);
    }
    expect(stale).toEqual([]);
    for (const r of list.lines) {
      expect(r.ref, r.id).toBe(cast.lines[r.id]?.ref ?? (r.style ? cast.styles[r.style]?.ref : undefined) ?? cast.speakers[r.speaker].ref);
      // Whisper heard every word of the line in the take (tools/voices/generate.py retries other seeds)
      expect(r.wordErrors, `${r.id}: a word missing, wrong or added in the take`).toBe(0);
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
