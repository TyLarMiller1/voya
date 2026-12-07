#!/usr/bin/env node
// npm run art:sources            check every committed model export against its sources
// npm run art:sources -- --stamp art/build_leah.py [more scripts]
//
// The check is tests/artSources.test.ts's (sources.mjs). Exports stamp themselves: every
// build script ends in glbkit.finish_glb, which records the outputs in art/export/sources.json
// when the script exits (art/lib/sourcestamp.py). --stamp re-records the entries a script owns
// from the files in the tree: use it only right after re-running that script in a Blender that
// did not record (e.g. a branch made before the stamp existed), never to quiet a stale check.

import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MANIFEST, ROOT, checkSources, entryFor, formatManifest, readManifest } from './sources.mjs';

const args = process.argv.slice(2);
if (args[0] === '--stamp') {
  const scripts = args.slice(1);
  if (!scripts.length) {
    console.error('usage: --stamp <build script> [...]');
    process.exit(2);
  }
  const outputs = readManifest();
  let n = 0;
  for (const s of scripts) {
    const by = s.replace(/\\/g, '/').replace(/^\.\//, '');
    if (!existsSync(join(ROOT, by))) {
      console.error(`no such script ${by}`);
      process.exit(2);
    }
    for (const [out, e] of Object.entries(outputs)) {
      if (e.by !== by || !existsSync(join(ROOT, out))) continue;
      outputs[out] = entryFor(join(ROOT, out), join(ROOT, by));
      n++;
    }
  }
  writeFileSync(MANIFEST, formatManifest(outputs));
  console.log(`[art:sources] ${n} output(s) restamped`);
}
const problems = checkSources();
for (const p of problems) console.log(`[art:sources] ${p.kind}: ${p.detail}`);
const scripts = [...new Set(problems.map((p) => p.by).filter(Boolean))];
if (problems.length) {
  if (scripts.length) console.log(`[art:sources] re-export: ${scripts.join(' ')}`);
  process.exit(1);
}
console.log('[art:sources] every model export matches its sources');
