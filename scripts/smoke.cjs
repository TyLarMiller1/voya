/*
 * Smoke test + screenshots. A build must exist (npm run build).
 *
 * Starts `vite preview` (port from PORT, default 4173) and runs headless Chrome:
 *   1. Test room with ?debug=1&autostart=1: console errors, data problems,
 *      320x240 internal size, movement, crouch, walls; scenery screenshots.
 *   2. Test room WITHOUT autostart: the title card, Enter to play, Esc to
 *      pause, the settings list (keyboard changes a setting, it persists
 *      across a reload), Resume; walking into the corridor-end trigger plays
 *      dialogue and the subtitles must appear; HUD screenshots over the
 *      bright bulb and the black corridor.
 *   3. Robustness: ?scene=p1 (no scene file yet) falls back to the test
 *      room; dialogue stop() + play() preempts; the debug overlay stays shut
 *      without ?debug; with WebGL disabled the boot screen explains why.
 * Prints a PASS/FAIL line per check and a summary. Exit code 1 on any FAIL.
 *
 *   node scripts/smoke.cjs                 checks + screenshots
 *   SHOTS_ONLY=1 node scripts/smoke.cjs    skip movement checks
 *   PORT=4184 node scripts/smoke.cjs       use another port
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const PORT = Number(process.env.PORT) || 4173;
const BASE = `http://localhost:${PORT}/`;
const OUT = path.join(__dirname, '..', 'test-results');

const results = [];
const warnings = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? `\n        ${String(detail).replace(/\n/g, '\n        ')}` : ''}`);
  return !!ok;
}

function waitForServer(proc) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('preview server did not start')), 20000);
    const onData = (d) => {
      const text = String(d);
      // Another server already on the port would otherwise be tested by mistake.
      if (/already in use/i.test(text)) {
        clearTimeout(t);
        reject(new Error(`port ${PORT} is busy (another preview server?): use PORT=<free port> npm run smoke`));
      } else if (text.includes(`localhost:${PORT}`)) {
        clearTimeout(t);
        resolve();
      }
    };
    proc.stdout.on('data', onData);
    proc.stderr.on('data', onData);
  });
}

async function newPage(browser, label) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 960 } });
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
    if (m.type() === 'warning' && m.text().startsWith('[data] warning')) warnings.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.label = label;
  page.errors = errors;
  return page;
}

/**
 * Screenshot. Card shots pass { still: true }: CSS animations are stopped at
 * their start (visible) frame, because headless software rendering does not
 * reliably repaint blinking elements (PRESS START, the pause glyph) between frames.
 */
const shot = (page, name, opts = {}) => page.screenshot({ path: path.join(OUT, name), animations: opts.still ? 'disabled' : 'allow' });

/** Teleport and look; pitch in degrees, positive looks up. */
async function look(page, x, y, z, yawDeg, pitchDeg) {
  await page.evaluate(
    ([x, y, z, yaw, pitch]) => {
      const p = window.__game.player;
      p.teleport([x, y, z], yaw);
      p.pitch = (pitch * Math.PI) / 180;
    },
    [x, y, z, yawDeg, pitchDeg],
  );
  await page.waitForTimeout(400);
}

// ---------------------------------------------------------------- part 1
async function testRoomAutostart(browser) {
  const page = await newPage(browser, 'autostart');
  await page.goto(`${BASE}?debug=1&autostart=1`);
  await page.waitForFunction(() => window.__game?.scenes.current?.id === 'test_room' && window.__game.state === 'playing', null, { timeout: 30000 });
  await page.waitForTimeout(800);

  const info = await page.evaluate(() => ({ problems: window.__game.validate(), size: window.__game.renderer.internalSize }));
  check('data validates (no errors in /src/data)', info.problems.length === 0, info.problems.join('\n'));
  check('internal resolution is 320x240', info.size.w === 320 && info.size.h === 240, `${info.size.w}x${info.size.h}`);

  await shot(page, 'test-room.png');
  await look(page, 0, 0, -6.8, 0, 0);
  await shot(page, 'corridor.png');
  await look(page, -1.5, 0, 0.5, 90, -12);
  await shot(page, 'alcove-and-crate.png');
  await look(page, -1, 0, -1, -120, -15);
  await shot(page, 'checker-wall-and-platform.png');
  await look(page, -1.2, 0, 0.0, 180, -25);
  await shot(page, 'water-basin.png');

  if (!process.env.SHOTS_ONLY) {
    await look(page, 0, 0, 3, 0, 0);
    await shot(page, 'start-again.png');
    const z0 = await page.evaluate(() => window.__game.player.position.z);
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(1000);
    await page.keyboard.up('KeyW');
    const z1 = await page.evaluate(() => window.__game.player.position.z);
    check('W moves the player forward', z1 < z0 - 0.3, `z ${z0} -> ${z1}`);

    const y0 = await page.evaluate(() => window.__game.player.camera.position.y);
    await page.keyboard.press('KeyC');
    await page.waitForTimeout(600);
    const y1 = await page.evaluate(() => window.__game.player.camera.position.y);
    check('C crouches (eye height drops)', y1 < y0 - 0.3, `eye ${y0} -> ${y1}`);

    await page.evaluate(() => window.__game.player.teleport([4, 0, 2.5], -90));
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(1500);
    await page.keyboard.up('KeyW');
    const x = await page.evaluate(() => window.__game.player.position.x);
    check('walls hold (east wall)', x <= 5.0 - 0.29, `x=${x}`);
  }

  const dbg = await page.evaluate(() => document.getElementById('debug')?.innerText ?? '');
  console.log('      debug overlay:', dbg.replace(/\n/g, ' | '));
  const calls = Number((/calls\s+(\d+)/.exec(dbg) || [])[1]);
  check('debug overlay reports scene draw calls', calls > 1, dbg);
  check('no console errors (autostart run)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

// ---------------------------------------------------------------- part 2
async function menusAndSubtitles(browser) {
  const page = await newPage(browser, 'menus');
  await page.goto(`${BASE}?debug=1`);
  await page.waitForFunction(() => window.__game?.state === 'menu' && document.querySelector('#menu.show .screen.start'), null, { timeout: 30000 });
  const font = await page.evaluate(async () => {
    await document.fonts.ready;
    return document.documentElement.classList.contains('pixel-font') && document.fonts.check('10px "DL Pixel"');
  });
  check('built-in pixel font loads (no network fonts)', font);

  // Title card: hide the debug overlay for a clean shot, let the VHS lock-on settle.
  await page.keyboard.press('Backquote');
  await page.waitForTimeout(1300);
  const title = await page.evaluate(() => ({
    text: document.querySelector('#menu')?.innerText ?? '',
    focused: document.activeElement?.tagName === 'BUTTON' && document.querySelector('#menu')?.contains(document.activeElement),
  }));
  check('title card shows the Phase 1 test room line', /PHASE 1/.test(title.text) && /TEST ROOM/i.test(title.text), title.text);
  check('title card focuses its button (keyboard/gamepad ready)', title.focused);
  await shot(page, 'start-screen.png', { still: true });
  // Same card in a wide laptop window: the UI must scale with the letterboxed 4:3 view.
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.waitForTimeout(400);
  await shot(page, 'start-screen-1366x768.png', { still: true });
  await page.setViewportSize({ width: 1280, height: 960 });
  await page.waitForTimeout(200);

  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 5000 }).catch(() => {});
  const started = await page.evaluate(() => ({ state: window.__game.state, menu: document.querySelector('#menu')?.classList.contains('show') }));
  check('Enter on the title card starts play', started.state === 'playing' && !started.menu, JSON.stringify(started));

  // Pause card
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__game.state === 'paused', null, { timeout: 5000 }).catch(() => {});
  const paused = await page.evaluate(() => ({ state: window.__game.state, text: document.querySelector('#menu')?.innerText ?? '' }));
  check('Esc opens the pause card', paused.state === 'paused' && /PAUSED/.test(paused.text), JSON.stringify(paused));
  await page.waitForTimeout(1000);
  await shot(page, 'pause-screen.png', { still: true });

  // Settings: down to SETTINGS, Enter; then keyboard down to CAMERA MOTION and left = FULL -> HALF.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('#menu .screen.settings'), null, { timeout: 3000 }).catch(() => {});
  const rows = await page.evaluate(() => [...document.querySelectorAll('#menu .opts button')].map((b) => b.innerText.replace(/\s+/g, ' ').trim()));
  check(
    'pause menu opens the settings list (sensitivity, invert Y, camera motion, subtitles, size, PS1, brightness, volume)',
    ['MOUSE SENSITIVITY', 'INVERT Y', 'CAMERA MOTION', 'SUBTITLES', 'SUBTITLE SIZE', 'PS1 EFFECT', 'BRIGHTNESS', 'MASTER VOLUME'].every((l) => rows.some((r) => r.startsWith(l))),
    rows.join(' | '),
  );
  const before = await page.evaluate(() => window.__game.settings.get('cameraMotion'));
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(700); // let the card's VHS lock-on settle for the screenshot
  await shot(page, 'settings-screen.png', { still: true });
  await page.keyboard.press('ArrowLeft');
  const after = await page.evaluate(() => ({
    value: window.__game.settings.get('cameraMotion'),
    stored: JSON.parse(localStorage.getItem('distortedLight.settings.v1') || '{}').cameraMotion,
    row: document.activeElement?.innerText.replace(/\s+/g, ' ').trim(),
  }));
  check('keyboard Left on CAMERA MOTION changes it and saves it', before === 1 && after.value === 0.5 && after.stored === 0.5 && /HALF/.test(after.row), JSON.stringify({ before, ...after }));
  await shot(page, 'settings-changed.png', { still: true });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelector('#menu .screen.pause'), null, { timeout: 3000 }).catch(() => {});
  const back = await page.evaluate(() => ({ pause: !!document.querySelector('#menu .screen.pause'), focus: document.activeElement?.dataset?.action, state: window.__game.state }));
  check('Esc in settings returns to the pause card (SETTINGS focused, still paused)', back.pause && back.focus === 'settings' && back.state === 'paused', JSON.stringify(back));

  await page.click('#menu button');
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 5000 }).catch(() => {});
  check('Resume returns to play', (await page.evaluate(() => window.__game.state)) === 'playing');

  // Subtitles from real dialogue data: walk into the corridor-end trigger.
  const expected = await page.evaluate(() => {
    const g = window.__game;
    const seqId = g.data.scenes.scenes.test_room.triggers.find((t) => t.id === 'test_corridor_end').actions.find((a) => a.do === 'dialogue').sequence;
    const line = g.data.dialogue.sequences[seqId].lines[0];
    return { text: line.text.replace(/\*/g, ''), speaker: g.data.dialogue.speakers[line.speaker].name };
  });
  await page.evaluate(() => window.__game.player.teleport([0, 0, -15.6], 0));
  await page.waitForTimeout(150);
  await page.evaluate(() => window.__game.player.teleport([0, 0, -16], 0));
  const sub = await page
    .waitForFunction(() => document.querySelector('#subtitles .sub:not(.caption)')?.innerText, null, { timeout: 4000 })
    .then((h) => h.jsonValue())
    .catch(() => '');
  check('subtitles appear when the corridor trigger plays dialogue', sub.includes(expected.text) && sub.includes(expected.speaker), `got "${sub}", want "${expected.speaker}: ${expected.text}"`);
  const obj = await page.evaluate(() => ({ id: window.__game.objectives.current, shown: document.querySelector('#objective .o')?.classList.contains('show') }));
  check('trigger updates and shows the objective', obj.id === 'test_done' && obj.shown, JSON.stringify(obj));
  await page.waitForTimeout(500);
  await shot(page, 'subtitles-dark-corridor.png');

  // Captions follow the voice line. Dialogue runs on game time, and headless
  // software GL runs well under 20 fps (where the clamped step slows game time), so allow longer.
  const cap = await page
    .waitForFunction(() => [...document.querySelectorAll('#subtitles .caption')].map((e) => e.innerText).join(' '), null, { timeout: 15000 })
    .then((h) => h.jsonValue())
    .catch(() => '');
  check('sound captions appear ([A low electrical hum])', /\[.+\]/.test(cap), cap);

  // HUD kit over the brightest thing in the room: the bulb.
  await page.evaluate(() => {
    const g = window.__game;
    g.hud.clearSubtitles?.();
    g.player.teleport([0, 0, 0.9], 0);
    g.player.pitch = (52 * Math.PI) / 180;
    g.dialogue.play('test_examine_photo');
    g.hud.setPrompt('Examine', 'E');
    g.hud.showPhone?.('PETER', 'CONNECTED', performance.now() - 83000);
    g.objectives.show();
  });
  await page.waitForTimeout(700);
  const bright = await page.evaluate(() => document.querySelector('#subtitles .sub')?.innerText ?? '');
  check('subtitle shows over the bright bulb', bright.length > 0, bright);
  await shot(page, 'hud-over-bulb.png');
  await page.evaluate(() => {
    window.__game.hud.setPrompt(null);
    window.__game.hud.hidePhone?.();
  });

  check('no console errors (menus run)', page.errors.length === 0, page.errors.join('\n'));

  // The changed setting survives a reload.
  await page.reload();
  await page.waitForFunction(() => window.__game?.state === 'menu', null, { timeout: 30000 });
  const kept = await page.evaluate(() => window.__game.settings.get('cameraMotion'));
  check('settings persist across a reload', kept === 0.5, `cameraMotion=${kept}`);
  await page.close();
}

// ---------------------------------------------------------------- part 3
async function robustness(browser) {
  // ?scene=p1 exists in scenes.json but has no scene file yet: fall back, never a black screen.
  let page = await newPage(browser, 'fallback');
  const warns = [];
  page.on('console', (m) => m.type() === 'warning' && warns.push(m.text()));
  await page.goto(`${BASE}?debug=1&autostart=1&scene=p1`);
  const fellBack = await page
    .waitForFunction(() => window.__game?.scenes.current?.id === 'test_room' && window.__game.state === 'playing', null, { timeout: 30000 })
    .then(() => true)
    .catch(() => false);
  check('?scene=p1 (no scene file yet) falls back to the test room', fellBack && warns.some((w) => /scene=p1/.test(w)), warns.join('\n'));

  // Dialogue: stop(); play(b) must never let A continue.
  const pre = await page.evaluate(async () => {
    const g = window.__game;
    const lines = [];
    const off = g.events.on('dialogue:line', ({ id }) => lines.push(id));
    const a = g.dialogue.play('test_hello');
    g.dialogue.stop();
    const b = g.dialogue.play('test_examine_photo');
    const aResult = await a;
    const c = g.dialogue.play('test_hello'); // and play() alone preempts too
    await new Promise((r) => setTimeout(r, 300));
    const d = g.dialogue.play('test_examine_photo');
    const [bResult, cResult] = await Promise.all([b, c]);
    const dResult = await d;
    off();
    return { lines, aResult, bResult, cResult, dResult, subs: document.querySelector('#subtitles')?.innerText ?? '' };
  });
  check(
    'dialogue stop()+play() and play() preempt the running sequence',
    pre.aResult === false && pre.bResult === false && pre.cResult === false && pre.dResult === true &&
      JSON.stringify(pre.lines) === JSON.stringify(['test_010_leah', 'test_030_leah']),
    JSON.stringify(pre),
  );
  check('no console errors (fallback run)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();

  // Without ?debug the overlay never opens, even with the backtick key.
  page = await newPage(browser, 'nodebug');
  await page.goto(`${BASE}?autostart=1`);
  await page.waitForFunction(() => document.querySelector('#hud #subtitles'), null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.keyboard.press('Backquote');
  await page.waitForTimeout(300);
  const dbg = await page.evaluate(() => ({ shown: getComputedStyle(document.getElementById('debug')).display !== 'none', text: document.getElementById('debug').innerText, game: !!window.__game }));
  check('backtick does nothing without ?debug (and no window.__game)', !dbg.shown && !dbg.text && !dbg.game, JSON.stringify(dbg));
  check('no console errors (no-debug run)', page.errors.length === 0, page.errors.join('\n'));
  await page.close();
}

async function noWebGL() {
  // A browser with WebGL switched off: the boot screen must say so, not hang on LOADING.
  const browser = await chromium.launch({ args: ['--disable-3d-apis', '--disable-webgl', '--disable-gpu'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 960 } });
    await page.goto(BASE);
    const msg = await page
      .waitForFunction(() => document.getElementById('boot')?.dataset.error && document.getElementById('boot').innerText, null, { timeout: 15000 })
      .then((h) => h.jsonValue())
      .catch(() => page.evaluate(() => document.getElementById('boot')?.innerText ?? ''));
    check('without WebGL the boot screen explains it (no endless LOADING)', /WEBGL IS UNAVAILABLE/i.test(msg) && /hardware acceleration/i.test(msg), msg);
    await shot(page, 'boot-no-webgl.png');
  } finally {
    await browser.close();
  }
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  // Run vite's own entry with node (no npx wrapper) in its own process group,
  // so stopping it also stops every child and frees the port for the next run.
  const root = path.join(__dirname, '..');
  const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  const server = spawn(process.execPath, [viteBin, 'preview', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'pipe', detached: process.platform !== 'win32' });
  const stopServer = () => {
    try {
      if (process.platform !== 'win32') process.kill(-server.pid, 'SIGTERM');
      else server.kill();
    } catch {
      /* already gone */
    }
  };
  process.on('exit', stopServer);
  try {
    await waitForServer(server);
    const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
    try {
      await testRoomAutostart(browser);
      await menusAndSubtitles(browser);
      await robustness(browser);
    } finally {
      await browser.close();
    }
    await noWebGL();
  } catch (e) {
    check('smoke test ran to the end', false, e.stack || String(e));
  } finally {
    stopServer();
  }

  const failed = results.filter((r) => !r.ok);
  const uniqueWarnings = [...new Set(warnings)];
  console.log('\n' + '-'.repeat(60));
  for (const w of uniqueWarnings) console.log(`WARN  ${w}`);
  console.log(`${results.length - failed.length}/${results.length} checks passed${uniqueWarnings.length ? `, ${uniqueWarnings.length} data warning(s)` : ''}`);
  for (const f of failed) console.log(`  FAILED: ${f.name}`);
  console.log(failed.length ? 'SMOKE FAILED' : `SMOKE PASSED — screenshots in ${OUT}`);
  process.exit(failed.length ? 1 : 0);
})();
