#!/usr/bin/env node
// npm run export:unreal
//
// Converts the content database in src/data (dialogue, subtitles, objectives, scenes
// with their spawns / triggers / interactables / marks / paths / beats, cutscenes, the
// tuning puzzles, the level layouts of sets.json) into Unreal Engine 5
// DataTable sources: one JSON file (DataTable JSON import: an array of rows with a
// "Name" key) and one CSV file per table, in art/export/unreal/data/. Positions are
// converted to Unreal's frame (cm, Z up, X forward, left-handed): see convert.mjs.
// The row structs to create in Unreal are listed in docs/UNREAL_HANDOFF.md.

import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { convertAll, toCSV } from './convert.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DATA = join(root, 'src', 'data');
const OUT = join(root, 'art', 'export', 'unreal', 'data');

const read = (name) => JSON.parse(readFileSync(join(DATA, `${name}.json`), 'utf8'));
const data = {
  dialogue: read('dialogue'),
  subtitles: read('subtitles'),
  objectives: read('objectives'),
  scenes: read('scenes'),
  cutscenes: read('cutscenes'),
  tuning: read('tuning'),
  sets: read('sets'),
  assets: read('assets'),
  scares: read('scares'),
  haunts: read('haunts'),
  // the rendered placeholders' levels (npm run audio:placeholders), for DT_Sounds
  audioLevels: JSON.parse(readFileSync(join(root, 'art', 'audio', 'placeholders', 'list.json'), 'utf8')),
};

const tables = convertAll(data);
mkdirSync(OUT, { recursive: true });
// stale tables from an older export go
for (const f of readdirSync(OUT)) if (/^DT_.*\.(json|csv)$/.test(f)) rmSync(join(OUT, f));
for (const [name, rows] of Object.entries(tables)) {
  writeFileSync(join(OUT, `${name}.json`), JSON.stringify(rows, null, 2) + '\n');
  writeFileSync(join(OUT, `${name}.csv`), toCSV(rows));
  console.log(`[export-unreal] ${name}: ${rows.length} rows`);
}
console.log(`[export-unreal] wrote ${Object.keys(tables).length} tables to ${OUT}`);
