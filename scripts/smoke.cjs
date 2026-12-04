/*
 * Smoke test + screenshots. Builds must exist (npm run build).
 * Starts `vite preview`, opens the test room with ?debug=1&autostart=1,
 * checks for errors, data problems, movement and crouch, and saves
 * screenshots in test-results/.
 *   node scripts/smoke.cjs            -> checks + screenshots
 *   SHOTS_ONLY=1 node scripts/smoke.cjs
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const PORT = Number(process.env.PORT) || 4173;
const URL = `http://localhost:${PORT}/?debug=1&autostart=1`;
const OUT = path.join(__dirname, '..', 'test-results');

function waitForServer(proc) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('preview server did not start')), 20000);
    const onData = (d) => {
      if (String(d).includes(String(PORT))) {
        clearTimeout(t);
        resolve();
      }
    };
    proc.stdout.on('data', onData);
    proc.stderr.on('data', onData);
  });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { cwd: path.join(__dirname, '..'), stdio: 'pipe' });
  let failed = false;
  const fail = (msg) => {
    failed = true;
    console.error('FAIL:', msg);
  };
  try {
    await waitForServer(server);
    const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
    const page = await browser.newPage({ viewport: { width: 1280, height: 960 } });
    const errors = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(String(e)));

    await page.goto(URL);
    await page.waitForFunction(() => window.__game?.scenes.current?.id === 'test_room' && window.__game.state === 'playing', null, { timeout: 30000 });
    await page.waitForTimeout(800);

    const info = await page.evaluate(() => ({
      problems: window.__game.validate(),
      size: window.__game.renderer.internalSize,
    }));
    if (info.problems.length) fail('data problems:\n  ' + info.problems.join('\n  '));
    if (info.size.w !== 320 || info.size.h !== 240) fail('internal resolution is not 320x240');

    await page.screenshot({ path: path.join(OUT, 'test-room.png') });

    // Extra views for reviewers
    const look = async (x, y, z, yawDeg, pitchDeg, name) => {
      await page.evaluate(([x, y, z, yaw, pitch]) => {
        const p = window.__game.player;
        p.teleport([x, y, z], yaw);
        p.pitch = (pitch * Math.PI) / 180;
      }, [x, y, z, yawDeg, pitchDeg]);
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(OUT, name) });
    };
    await look(0, 0, -6.8, 0, 0, 'corridor.png');
    await look(-1.5, 0, 0.5, 90, -12, 'alcove-and-crate.png');
    await look(-1, 0, -1, -120, -15, 'checker-wall-and-platform.png');
    await look(-1.2, 0, 0.0, 180, -25, 'water-basin.png');

    if (!process.env.SHOTS_ONLY) {
      // movement
      await look(0, 0, 3, 0, 0, 'start-again.png');
      const z0 = await page.evaluate(() => window.__game.player.position.z);
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(1000);
      await page.keyboard.up('KeyW');
      const z1 = await page.evaluate(() => window.__game.player.position.z);
      if (!(z1 < z0 - 0.3)) fail(`W did not move the player forward (z ${z0} -> ${z1})`);
      // crouch
      const y0 = await page.evaluate(() => window.__game.player.camera.position.y);
      await page.keyboard.press('KeyC');
      await page.waitForTimeout(600);
      const y1 = await page.evaluate(() => window.__game.player.camera.position.y);
      if (!(y1 < y0 - 0.3)) fail(`C did not crouch (eye ${y0} -> ${y1})`);
      // walls hold
      await page.evaluate(() => window.__game.player.teleport([4, 0, 2.5], -90));
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(1500);
      await page.keyboard.up('KeyW');
      const x = await page.evaluate(() => window.__game.player.position.x);
      if (x > 5.0 - 0.29) fail(`player went through the east wall (x=${x})`);
    }

    const fps = await page.evaluate(() => document.getElementById('debug')?.textContent ?? '');
    console.log('debug overlay:', fps.replace(/\n/g, ' | '));
    if (errors.length) fail('console errors:\n  ' + errors.join('\n  '));
    await browser.close();
  } catch (e) {
    fail(e.stack || String(e));
  } finally {
    server.kill();
  }
  console.log(failed ? 'SMOKE FAILED' : `SMOKE PASSED — screenshots in ${OUT}`);
  process.exit(failed ? 1 : 0);
})();
