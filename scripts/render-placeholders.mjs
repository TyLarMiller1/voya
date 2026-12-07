#!/usr/bin/env node
/**
 * Render the procedural placeholder sounds to 48 kHz reference WAVs (the Unreal
 * handoff's SoundWave sources) and a list of what was rendered.
 *
 *   npm run audio:placeholders            redesigned foley/ambience synths -> art/audio/placeholders/
 *   npm run audio:placeholders -- --all   every synth asset in src/data/assets.json
 *   npm run audio:placeholders -- --list  only rewrite art/audio/placeholders/list.json (no WAVs)
 *   npm run audio:placeholders -- --check the renders still match list.json (determinism)
 *
 * The synths are deterministic (seeded), so a render is identical on every
 * machine: list.json keeps each one's SHA-1, length and K-weighted level, and the
 * WAVs themselves stay out of git (art/audio/placeholders/*.wav is ignored; the
 * full set is ~30 MB). One file per asset id: <asset id>.wav, mono, 16-bit PCM,
 * 48 kHz, exactly the samples the game plays (loops loop seamlessly).
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'art/audio/placeholders');
const SR = 48000;
const args = new Set(process.argv.slice(2));

const { module: pa } = await runnerImport(join(ROOT, 'src/audio/placeholderAudio.ts'), { configFile: false, logLevel: 'error' });
const { module: dsp } = await runnerImport(join(ROOT, 'src/audio/dsp.ts'), { configFile: false, logLevel: 'error' });
const manifest = JSON.parse(readFileSync(join(ROOT, 'src/data/assets.json'), 'utf8'));

/** The placeholders redesigned as modelled foley (foley.ts) plus the ones placeholderAudio renders for them. */
const REDESIGNED = new Set([...Object.keys(pa.SYNTH_LEVELS.foley), ...Object.keys(pa.SYNTH_LEVELS.night ?? {}), 'stepWood', 'tvProgramme', 'scream']);

function wav(x) {
  const n = x.length;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n * 2, 4);
  b.write('WAVE', 8);
  b.write('fmt ', 12);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); // PCM
  b.writeUInt16LE(1, 22); // mono
  b.writeUInt32LE(SR, 24);
  b.writeUInt32LE(SR * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(x[i] * 32767))), 44 + i * 2);
  return b;
}

const listPath = join(OUT, 'list.json');
const old = existsSync(listPath) ? JSON.parse(readFileSync(listPath, 'utf8')) : null;
const rows = [];
let bytes = 0;
let bad = 0;
mkdirSync(OUT, { recursive: true });
for (const [id, e] of Object.entries(manifest.assets)) {
  if (e.type !== 'audio' || e.placeholder?.kind !== 'synth') continue;
  const name = e.placeholder.synth;
  if (!args.has('--all') && !REDESIGNED.has(name)) continue;
  const x = pa.synthNamed(name, SR);
  if (!x) throw new Error(`${id}: synth "${name}" rendered nothing`);
  const sha1 = createHash('sha1').update(Buffer.from(x.buffer, x.byteOffset, x.byteLength)).digest('hex');
  let peak = 0;
  for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
  const M = dsp.kLoudness(x, SR, 0.4).M;
  const S = dsp.kLoudness(x, SR, 3).M;
  const row = { id, synth: name, loop: !!e.loop, seconds: +(x.length / SR).toFixed(3), lufsM: +M.toFixed(1), lufsS: +S.toFixed(1), peakDb: +(20 * Math.log10(peak)).toFixed(1), sha1 };
  rows.push(row);
  if (args.has('--check')) {
    const was = old?.sounds?.find((r) => r.id === id);
    if (!was || was.sha1 !== sha1) {
      bad++;
      console.error(`changed: ${id} (${name})`);
    }
    continue;
  }
  if (!args.has('--list')) {
    const w = wav(x);
    bytes += w.length;
    writeFileSync(join(OUT, `${id}.wav`), w);
  }
}
if (args.has('--check')) {
  console.log(bad ? `${bad} render(s) differ from list.json` : `${rows.length} renders match list.json`);
  process.exit(bad ? 1 : 0);
}
writeFileSync(listPath, JSON.stringify({ sampleRate: SR, format: 'mono 16-bit PCM WAV', note: 'Regenerate with npm run audio:placeholders; levels are K-weighted on the buffer (M 400 ms, S 3 s max).', sounds: rows }, null, 1) + '\n');
console.log(`${rows.length} placeholder sounds${args.has('--list') ? ' listed' : ` rendered to ${OUT} (${(bytes / 1e6).toFixed(1)} MB)`}`);
