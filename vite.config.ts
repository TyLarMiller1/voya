/// <reference types="node" />
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { checkData, type GameData } from './src/data/validate.js';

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
  };
}

/** Scene file names in src/scenes (what scenes.json "module" may name), as src/scenes/index.ts finds them. */
export function sceneModuleFiles(): string[] {
  return readdirSync(SCENES)
    .filter((f) => f.endsWith('.ts') && f !== 'index.ts' && !f.endsWith('.d.ts') && !f.endsWith('.test.ts'))
    .map((f) => f.slice(0, -3));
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
 * Runs the data validator (src/data/validate.ts) over src/data/*.json.
 * In `vite build` any error fails the build, so a broken JSON edit made on
 * GitHub never reaches GitHub Pages. In the dev server problems are printed
 * (and again whenever a data file changes).
 */
function validateData(): Plugin {
  let isBuild = false;
  const run = (fail: (msg: string) => void, warn: (msg: string) => void) => {
    let report;
    try {
      report = checkData(readGameData(), sceneModuleFiles());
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
      if (file.startsWith(DATA) && file.endsWith('.json')) run((m) => console.error(m), () => {});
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
  build: { target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 900 },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
