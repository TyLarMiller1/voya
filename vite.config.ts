/// <reference types="node" />
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { checkData, checkScript, SCRIPT_PATHS, type GameData } from './src/data/validate.js';

const root = dirname(fileURLToPath(import.meta.url));
const DATA = join(root, 'src', 'data');
const SCENES = join(root, 'src', 'scenes');
const VOICE = join(root, 'public', 'assets', 'audio', 'voice');

/** Read the JSON in src/data the same way the game imports it. */
export function readGameData(): GameData {
  const read = (name: string) => {
    try {
      return JSON.parse(readFileSync(join(DATA, `${name}.json`), 'utf8'));
    } catch (e) {
      throw new Error(`src/data/${name}.json: ${(e as Error).message}`);
    }
  };
  return {
    assets: read('assets'),
    dialogue: read('dialogue'),
    subtitles: read('subtitles'),
    scenes: read('scenes'),
    objectives: read('objectives'),
    cutscenes: read('cutscenes'),
    links: read('links'),
    ui: read('ui'),
    tuning: read('tuning'),
    sets: read('sets'),
    scares: read('scares'),
    haunts: read('haunts'),
  };
}

/** Scene file names in src/scenes (what scenes.json "module" may name), as src/scenes/index.ts finds them. */
export function sceneModuleFiles(): string[] {
  return readdirSync(SCENES)
    .filter((f) => f.endsWith('.ts') && f !== 'index.ts' && !f.endsWith('.d.ts') && !f.endsWith('.test.ts'))
    .map((f) => f.slice(0, -3));
}

/**
 * script.md (the game script dialogue is copied from), from the first of
 * SCRIPT_PATHS that exists: { path, text }, or null when it is not in the
 * repository yet.
 */
export function readScript(): { path: string; text: string } | null {
  for (const rel of SCRIPT_PATHS) {
    const file = join(root, rel);
    if (existsSync(file)) return { path: rel, text: readFileSync(file, 'utf8') };
  }
  return null;
}

/** Voice files on disk by line id: public/assets/audio/voice/<line id>.<ext> -> "audio/voice/<file>". */
function voiceFiles(): Record<string, string> {
  if (!existsSync(VOICE)) return {};
  const out: Record<string, string> = {};
  for (const f of readdirSync(VOICE)) {
    const m = /^(.+)\.(ogg|mp3|wav|m4a|webm)$/i.exec(f);
    if (m && !out[m[1]]) out[m[1]] = `audio/voice/${f}`;
  }
  return out;
}

/**
 * Runs the data validator (src/data/validate.ts) over src/data/*.json, and
 * the word-for-word check of dialogue.json against script.md (repository
 * root, or src/data/script.md; skipped with one warning while it is absent).
 * In `vite build` any error fails the build, so a broken JSON edit made on
 * GitHub never reaches GitHub Pages. In the dev server problems are printed
 * (and again whenever a data file changes).
 */
function validateData(): Plugin {
  let isBuild = false;
  const run = (fail: (msg: string) => void, warn: (msg: string) => void) => {
    let report;
    try {
      const data = readGameData();
      report = checkData(data, sceneModuleFiles());
      // dialogue word for word: enforced once script.md is in the repository
      const script = readScript();
      const warnings = report.warnings;
      if (script) report.errors.push(...checkScript(data.dialogue, script.text, (w) => warnings.push(w)));
      else report.warnings.push(`script.md not found (looked for ${SCRIPT_PATHS.join(', ')}): the word-for-word dialogue check is skipped`);
    } catch (e) {
      fail(`[data] could not read src/data: ${(e as Error).message}`);
      return;
    }
    for (const w of report.warnings) warn(`[data] warning: ${w}`);
    if (report.errors.length) fail(`[data] ${report.errors.length} problem(s) in src/data:\n  - ${report.errors.join('\n  - ')}`);
  };
  return {
    name: 'distorted-light:validate-data',
    configResolved(c) {
      isBuild = c.command === 'build';
    },
    buildStart() {
      if (isBuild) run((m) => this.error(m), (m) => this.warn(m));
      else run((m) => console.error(m), (m) => console.warn(m));
    },
    handleHotUpdate({ file }) {
      if ((file.startsWith(DATA) && file.endsWith('.json')) || file.endsWith('script.md')) run((m) => console.error(m), () => {});
    },
  };
}

// Relative base: the build works at https://<user>.github.io/<repo>/ under any repo name.
export default defineConfig({
  base: './',
  plugins: [validateData()],
  define: {
    // Voice files present at build / dev-server start (DialogueSystem plays them by line id).
    __VOICE_FILES__: JSON.stringify(voiceFiles()),
  },
  // No source maps in the Pages build (they were 3.3 MB of the upload).
  // three (pinned, ~700 kB) is its own chunk: the game code stays small, and a
  // redeploy that changes only game code leaves three's file (and its cache
  // entry) as it was. The game chunk then sits well under the default 500 kB
  // limit; three alone is over it by nature, hence 800 (a warning means
  // something else grew, not three).
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 800,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'three', test: /[\\/]node_modules[\\/]three[\\/](build|src)[\\/]/ }],
        },
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
